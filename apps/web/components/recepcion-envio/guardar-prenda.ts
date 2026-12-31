import { avisar } from "@/components/ui/Avisos";
import { leerErrorAlta } from "@/lib/alta-producto";
import { esFuncionAusente } from "@/lib/compras-reglas";
import { esFalloDeRed, traducirError } from "@/lib/error-escritura";
import { lugarDeLasFotosNuevas } from "@/lib/fotos-y-colores-reglas";
import { subirFotoProducto, subirParDeCatalogo } from "@/lib/producto-fotos";
import { anotarFotosAlRecibir, prepararPrendaAlRecibir } from "@/lib/recepcion-envio-acciones";
import { AVISO_DE_CORTE_PRENDA, detalleDeFotosQueFallaron, mensajeDeLaRecepcion, pedidosDeFotos, type FotoParaAnotar, type PrendaRecepcion } from "@/lib/recepcion-envio-reglas";
import { createClient } from "@/lib/supabase/client";
import type { ControlResponsable } from "@/lib/useResponsable";

// Guardar la prenda que llegó: lo comparten la hoja de la prenda (`HojaPrenda`) y «Prenda nueva» de la mesa de Recibir (ADR-0781). Un solo lugar dice qué pasó cuando
// la base no quiso, y uno solo sube y anota las fotos.

export type AlGuardarPrenda =
  | { tipo: "ok"; prenda: PrendaRecepcion }
  /** El nombre ya existe (o se escribe casi igual) en la marca: se ofrece usar esa prenda, o crear la nueva igual (si es casi igual). */
  | { tipo: "parecida"; causa: "nombre_duplicado" | "nombre_casi_igual"; productoId: string | null; mensaje: string }
  | { tipo: "error"; mensaje: string };

/** Crea la prenda, o le suma tallas y colores. Un rechazo por el responsable vacía el combo; el éxito no (se sigue recibiendo con la misma persona). */
export async function guardarPrenda(args: Parameters<typeof prepararPrendaAlRecibir>[0], responsable: ControlResponsable, previa: PrendaRecepcion | null, que: string): Promise<AlGuardarPrenda> {
  const { prenda, error } = await prepararPrendaAlRecibir(args, responsable.firma(), previa);
  if (error) {
    responsable.despues(error);
    const alta = leerErrorAlta(error);
    if (alta.tipo === "nombre_duplicado" || alta.tipo === "nombre_casi_igual") return { tipo: "parecida", causa: alta.tipo, productoId: alta.existenteId, mensaje: alta.mensaje };
    return { tipo: "error", mensaje: esFalloDeRed(error) ? AVISO_DE_CORTE_PRENDA : (mensajeDeLaRecepcion(error) ?? traducirError(error, que)) };
  }
  if (!prenda || prenda.variantes.length === 0) return { tipo: "error", mensaje: "La base respondió, pero no pudimos leer la prenda. Búscala en el catálogo: puede que ya esté creada." };
  return { tipo: "ok", prenda };
}

/** `png`: su versión sin fondo, si se eligió esa. */
export type FotoPorSubir = { archivo: File; png: Blob | null; colorCodigo: string | null };

/**
 * Sube las fotos de una prenda y las anota en ella, en su orden: van detrás de las que ya tiene, y la primera es la principal solo si no tenía una. Una que falle no
 * deshace la prenda: se avisa cuál.
 */
export async function subirFotosDeLaPrenda({ despachoId, productoId, fotos, nueva, responsable }: { despachoId: string; productoId: string; fotos: readonly FotoPorSubir[]; nueva: boolean; responsable: ControlResponsable }): Promise<void> {
  if (fotos.length === 0) return;
  const supabase = createClient();
  const subidas: FotoParaAnotar[] = [];
  const fallidas: string[] = [];
  for (const f of fotos) {
    const r = f.png ? await subirParDeCatalogo(supabase, f.archivo, f.png) : await subirFotoProducto(supabase, f.archivo);
    if ("error" in r) fallidas.push(`${f.archivo.name}: ${r.error}`);
    else subidas.push({ url: r.url, color_codigo: f.colorCodigo });
  }
  if (subidas.length > 0) {
    // Las anota la base, firmadas por quien recibe, aunque no edite el catálogo (ADR-0737). Sin esa función en la base (la migración sin
    // pegar), como antes: directo a `producto_fotos`, que solo deja a quien edita el catálogo (a los demás la hoja ni se las pidió).
    const { error: errFotos } = await anotarFotosAlRecibir(pedidosDeFotos(despachoId, productoId, subidas), responsable.firma());
    if (esFuncionAusente(errFotos)) {
      const { data: yaTenia } = nueva ? { data: [] } : await supabase.from("producto_fotos").select("orden, es_principal").eq("producto_id", productoId);
      const lugar = lugarDeLasFotosNuevas(yaTenia ?? []);
      const filas = subidas.map((s, i) => ({ producto_id: productoId, ...s, orden: lugar.desde + i, es_principal: lugar.primeraEsPrincipal && i === 0 }));
      const { error: errDirecto } = await supabase.from("producto_fotos").insert(filas);
      if (errDirecto) fallidas.push(traducirError(errDirecto, "guardar las fotos"));
    } else if (errFotos) fallidas.push(mensajeDeLaRecepcion(errFotos) ?? traducirError(errFotos, "guardar las fotos"));
  }
  if (fallidas.length > 0)
    avisar.aviso(nueva ? "La prenda se creó, pero no todas sus fotos subieron." : "Se sumó lo que llegó, pero no todas las fotos subieron.", {
      detalle: detalleDeFotosQueFallaron(fallidas),
    });
}
