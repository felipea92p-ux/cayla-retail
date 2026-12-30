"use client";

import { useState, type RefObject } from "react";
import { useFirmaDeMitad } from "@/components/alta-producto/IdentidadAlta";
import { Aviso } from "@/components/ui/Aviso";
import { Boton } from "@/components/ui/campos";
import { proponerEtiqueta } from "@/lib/alta-producto-ejes";
import type { EtiquetaAlta } from "@/lib/alta-producto-datos";
import { agruparEtiquetas, FRASE_ETIQUETA_INVALIDA, repartirEtiquetas, significadoDelTexto, textoDeDescuento } from "@/lib/etiquetas-alta-reglas";
import { cuantasHay, gruposAlEscribir, type GrupoDeCampo } from "@/lib/recepcion-campo-lista-reglas";
import { BuscarEnLaLista, CrearDeLaLista, OpcionesDeCampo } from "./OpcionesDeCampo";
import { PanelDeCampo } from "./PanelDeCampo";

/** Las insignias y las campañas de una prenda nueva, con las mismas reglas que Nuevo producto: la que la campaña ya pone sola en su categoría se ve y no se marca. */
export function ListaDeInsignias({
  control,
  insignias,
  categoriaId,
  elegidas,
  onElegidas,
  onCreada,
  onCerrar,
}: {
  control: RefObject<HTMLElement | null>;
  insignias: readonly EtiquetaAlta[];
  categoriaId: string;
  elegidas: readonly string[];
  onElegidas: (ids: string[]) => void;
  onCreada: (e: EtiquetaAlta) => void;
  onCerrar: () => void;
}) {
  const firma = useFirmaDeMitad("alta_producto_etiqueta");
  const [q, setQ] = useState("");
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reparto = repartirEtiquetas(insignias, { categoriaId });
  const cubiertas = new Set(reparto.cubiertas.map((e) => e.id));
  const grupos: GrupoDeCampo[] = agruparEtiquetas(insignias).map((g) => ({
    titulo: g.nombre,
    opciones: g.etiquetas.map((e) => ({ valor: e.id, texto: e.nombre, detalle: textoDeDescuento(e) ?? undefined, motivo: cubiertas.has(e.id) ? "Su campaña ya la pone sola" : undefined })),
  }));
  const filtrados = gruposAlEscribir(grupos, q);
  const escrito = significadoDelTexto(q, { todas: insignias, reparto, elegidas });
  const tocar = (id: string) => {
    onElegidas(elegidas.includes(id) ? elegidas.filter((x) => x !== id) : [...elegidas, id]);
    setQ("");
  };
  async function crear(nombre: string) {
    if (creando) return;
    if (!firma.listo) return setError(firma.motivo ?? "Elige quién recibe.");
    setCreando(true);
    setError(null);
    const { valor, error: fallo } = await proponerEtiqueta(nombre, firma.encabezados());
    setCreando(false);
    if (!valor) return setError(fallo ?? "No se pudo crear. Vuelve a intentarlo.");
    if (!valor.aprobado) return setError(`«${valor.texto}» quedó por aprobar en Catálogo ▸ Insignias.`);
    onCreada({ id: valor.id, nombre: valor.texto, estilo: "neutral", icono: null, imagen: null, imagenSilueta: false, descuentoPct: null, categoriaIds: [], vigenteDesde: null, vigenteHasta: null });
    onElegidas([...elegidas, valor.id]);
    setQ("");
  }
  return (
    <PanelDeCampo control={control} titulo="Insignias" ancho={290} bloqueado={creando} onCerrar={onCerrar}>
      {(listo) => (
        <>
          <BuscarEnLaLista total={cuantasHay(grupos)} q={q} onQ={setQ} onEnter={() => filtrados[0]?.opciones.find((o) => !o.motivo) && tocar(filtrados[0].opciones.find((o) => !o.motivo)!.valor)} />
          <OpcionesDeCampo varias grupos={filtrados} elegidos={elegidas} onTocar={tocar} nada={escrito.tipo === "invalida" ? FRASE_ETIQUETA_INVALIDA : ""}>
            {escrito.tipo === "nueva" && <CrearDeLaLista texto={`Crear «${escrito.nombre}»`} deshabilitado={creando} onClick={() => void crear(escrito.nombre)} />}
          </OpcionesDeCampo>
          {error && (
            <Aviso tono="error" chico className="mx-3 mb-2 flex-none">
              {error}
            </Aviso>
          )}
          <footer className="rf-pie pie-hoja-fijo">
            <Boton type="button" peso="primario" cargando={creando} onClick={listo}>
              Listo
            </Boton>
          </footer>
        </>
      )}
    </PanelDeCampo>
  );
}
