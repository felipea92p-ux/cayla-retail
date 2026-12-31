"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { Aviso } from "@/components/ui/Aviso";
import { Boton } from "@/components/ui/campos";
import { PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos, type GuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import type { CampoDeGuia } from "@/lib/guia-campos";
import { DuenoDeLoQueEntra } from "./DuenoDeLoQueEntra";
import type { EmpresaElegible } from "@/lib/dueno-reglas";
import { BloquePrenda } from "@/components/recepcion-envio/BloquePrenda";
import type { ColorAlta } from "@/lib/alta-producto";
import { sumasDe, type CategoriaDeLinea, type Conteo, type PrendaRecepcion } from "@/lib/recepcion-envio-reglas";
import { conteoDeVariantes, ejesQuitables, variantesDeConteo, type VarianteSeparada } from "@/lib/recepcion-conteo-reglas";
import { PieAcciones } from "@/components/ui/PieAcciones";
import { AVISO_ETIQUETAS } from "@/lib/recepcion-correccion-reglas";

// «Tallas y colores» de una prenda separada (ADR-0393; decisión 1: solo lo que tiene talla y color entra al stock). Es la matriz de la
// recepción de la fase 4 —el mismo bloque: cuántas de cada talla y color, si llegó algo dañado y si tiene arreglo—, en una hoja. Sirve al
// contar (lo detallado queda en el borrador y entra al cerrar) y en «Hacer ahora» (entra al stock en el acto). Si al poner las tallas se ve
// que era otra prenda, se cambia aquí («Cambiar»), o se crea («Es nueva») o se le suma una talla o color («+ talla o color»).

const IDS = { prenda: "tallas-prenda", conteo: "tallas-cuantas", danadas: "tallas-danadas", arreglo: "tallas-arreglo" } as const;

export function HojaTallas({
  prenda: prendaInicial,
  categoria,
  marca,
  colores,
  variantes,
  sugeridas,
  maximo = null,
  textoListo,
  guardando = false,
  error = null,
  onListo,
  onAbrirHoja,
  costoYPrecio,
  dueno = null,
  quitar,
  vieneDeCorregir = false,
  onCerrar,
}: {
  /** Sin prenda, la hoja abre en «¿Qué prenda es?». */
  prenda: PrendaRecepcion | null;
  /** Lo que se muestra salió del stock porque era otra prenda: sus etiquetas ya no valen. */
  vieneDeCorregir?: boolean;
  categoria: CategoriaDeLinea;
  /** `id` vacío = sin marca (ADR-0393, 2026-10-14). */
  marca: { id: string | null; nombre: string };
  colores: readonly ColorAlta[];
  /** Lo ya detallado (para seguir corrigiéndolo). */
  variantes: readonly VarianteSeparada[] | null;
  /** Cuántas se contaron de esta prenda: «Contaste 12». */
  sugeridas: number | null;
  /** En «Hacer ahora», lo que queda del pendiente: la base no deja meter más (si llegaron más, se reabre el conteo). */
  maximo?: number | null;
  /** «Listo» al contar; «Meter al stock» en «Hacer ahora». */
  textoListo: string;
  guardando?: boolean;
  error?: string | null;
  onListo: (prenda: PrendaRecepcion, variantes: VarianteSeparada[]) => void;
  /** «Es nueva» o «+ talla o color»: la pantalla abre la hoja de la prenda y vuelve aquí con la que quedó. */
  onAbrirHoja: (modo: "nueva" | "agregar", prenda: PrendaRecepcion | null, escritas: VarianteSeparada[]) => void;
  /** El costo y el precio de venta de la prenda elegida: en «Hacer ahora» entra al stock en el acto, y sin los dos no entra (Felipe 2026-12-29). Siguen a «Cambiar». */
  costoYPrecio?: { campos: (prenda: PrendaRecepcion) => CampoDeGuia[]; dibujar: (prenda: PrendaRecepcion, guia: GuiaCampos) => ReactNode };
  /** Una sede con dos empresas (ADR-0542): de quién es lo que entra. Sin `empresas`, no se pregunta. */
  dueno?: { empresas: readonly EmpresaElegible[]; duenoId: string; onElegir: (id: string) => void } | null;
  /** Las tallas y colores agregados por error en este envío (Felipe 2026-11-07): cuáles se pueden quitar y cómo. `onQuitar` devuelve el error o `null`. */
  quitar?: { ids: ReadonlySet<string>; onQuitar: (ids: string[]) => Promise<string | null> };
  onCerrar: () => void;
}) {
  const [prenda, setPrenda] = useState<PrendaRecepcion | null>(prendaInicial);
  const [conteo, setConteo] = useState<Conteo>(() => conteoDeVariantes(variantes));
  // Quitar una talla o un color agregado por error: se pregunta antes, porque saca la combinación del catálogo de la prenda.
  const [porQuitar, setPorQuitar] = useState<{ tipo: "talla" | "color"; ids: string[]; nombre: string } | null>(null);
  const [quitando, setQuitando] = useState(false);
  const [errorQuitar, setErrorQuitar] = useState<string | null>(null);
  const ejes = prenda && quitar ? ejesQuitables(prenda, quitar.ids) : undefined;
  async function confirmarQuitar() {
    if (!porQuitar || !quitar || !prenda) return;
    setQuitando(true);
    setErrorQuitar(null);
    const e = await quitar.onQuitar(porQuitar.ids);
    setQuitando(false);
    if (e) {
      setErrorQuitar(e);
      return;
    }
    const fuera = new Set(porQuitar.ids);
    setPrenda({ ...prenda, variantes: prenda.variantes.filter((v) => !fuera.has(v.id)) });
    setConteo((c) => ({
      ...c,
      cantidades: Object.fromEntries(Object.entries(c.cantidades).filter(([id]) => !fuera.has(id))),
      danadas: Object.fromEntries(Object.entries(c.danadas).filter(([id]) => !fuera.has(id))),
    }));
    setPorQuitar(null);
  }
  const s = sumasDe(conteo, prenda);
  const campos = useMemo(
    () => [
      { id: IDS.prenda, nombre: "Qué prenda es", requerido: true, hecho: prenda !== null, pendiente: "Elige la prenda." },
      {
        id: IDS.conteo,
        nombre: "Tallas y colores",
        requerido: true,
        hecho: s.contado > 0 && s.invalidas === 0 && (maximo == null || s.contado <= maximo),
        pendiente:
          maximo != null && s.contado > maximo
            ? `Quedan ${maximo.toLocaleString("es-PE")} y pusiste ${s.contado.toLocaleString("es-PE")}. Si llegaron más, reabre el conteo.`
            : "Reparte cuántas llegaron de cada talla y color.",
      },
      ...(conteo.conDanadas
        ? [
            { id: IDS.danadas, nombre: "Dañadas", requerido: true, hecho: s.danadas > 0 && s.danadasDeMas.length === 0, pendiente: "Di cuántas llegaron dañadas, o cierra «¿Llegó algo dañado?»." },
            ...(s.danadas > 0 ? [{ id: IDS.arreglo, nombre: "Si tienen arreglo", requerido: true, hecho: conteo.arreglo !== null, pendiente: "Di si tienen arreglo." }] : []),
          ]
        : []),
    ],
    [prenda, s.contado, s.invalidas, s.danadas, s.danadasDeMas.length, conteo.conDanadas, conteo.arreglo, maximo],
  );
  const guia = useGuiaCampos([...campos, ...(prenda && costoYPrecio ? costoYPrecio.campos(prenda) : [])]);

  return (
    <Modal
      titulo={prenda ? `Tallas y colores de ${prenda.nombre}` : "¿Qué prenda es?"}
      subtitulo={
        sugeridas != null
          ? `Contaste ${sugeridas.toLocaleString("es-PE")}. Reparte cuántas llegaron de cada talla y color: con eso entran al stock del almacén.`
          : "Reparte cuántas llegaron de cada talla y color: con eso entran al stock del almacén."
      }
      tamano="ancha"
      bloqueado={guardando}
      onClose={onCerrar}
    >
      {(cerrar) => (
        <>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (prenda && guia.puedeConfirmar) onListo(prenda, variantesDeConteo(conteo, prenda));
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") e.preventDefault();
          }}
          className="space-y-4"
        >
          {vieneDeCorregir && <Aviso tono="atencion" chico titulo={AVISO_ETIQUETAS} />}
          <BloquePrenda
            ids={IDS}
            guia={guia}
            etiqueta={guia.etiqueta}
            conteo={conteo}
            prenda={prenda}
            categoria={categoria}
            marca={marca}
            colores={colores}
            enviado={sugeridas}
            antesDelConteo={dueno && <DuenoDeLoQueEntra {...dueno} deshabilitado={guardando} />}
            onPrenda={(p) => {
              setPrenda(p);
              setConteo(conteoDeVariantes(null));
            }}
            onConteo={(cambios) => setConteo((c) => ({ ...c, ...cambios }))}
            onAbrirHoja={(modo) => onAbrirHoja(modo, prenda, prenda ? variantesDeConteo(conteo, prenda) : [])}
            quitables={ejes}
            onQuitar={(tipo, ids, nombre) => {
              setErrorQuitar(null);
              setPorQuitar({ tipo, ids, nombre });
            }}
          />
          {prenda && costoYPrecio?.dibujar(prenda, guia)}
          {maximo == null && sugeridas != null && prenda && s.contado > 0 && s.contado !== sugeridas && (
            <p className="text-xs text-secundario">Contaste {sugeridas.toLocaleString("es-PE")} de esta prenda: al guardar, pasan a ser {s.contado.toLocaleString("es-PE")}.</p>
          )}
          {maximo != null && s.contado > maximo && (
            <Aviso tono="atencion" chico titulo={`Quedan ${maximo.toLocaleString("es-PE")} por meter y pusiste ${s.contado.toLocaleString("es-PE")}`}>
              Si llegaron más de las que se contaron, reabre el conteo del envío y corrígelo ahí.
            </Aviso>
          )}
          {error && (
            <Aviso tono="error" titulo="No se pudo guardar">
              {error}
            </Aviso>
          )}
          <div className="pie-hoja-fijo">
            <div className="space-y-3 border-t border-sand pt-3">
              <PieGuia guia={guia} listo="Todo listo." />
              <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
                <Boton type="button" onClick={cerrar} disabled={guardando}>
                  Dejar para después
                </Boton>
                <Boton type="submit" peso="primario" cargando={guardando} disabled={!!dueno && !dueno.duenoId} confirma={guia} title={guia.frase ?? (dueno && !dueno.duenoId ? "Elige de quién es la mercadería" : undefined)} className={guia.claseConfirmar}>
                  {textoListo}
                </Boton>
              </div>
            </div>
          </div>
        </form>
      {porQuitar && prenda && (
        <Modal
          titulo={porQuitar.tipo === "talla" ? `¿Quitar la talla ${porQuitar.nombre}?` : `¿Quitar ${porQuitar.nombre}?`}
          subtitulo={`${porQuitar.tipo === "talla" ? "La" : "Lo"} agregaste en este envío. Sale de ${prenda.nombre}: ya no se cuenta, no se vende ni se etiqueta. Si te equivocaste, se vuelve a agregar con «+ talla o color».`}
          bloqueado={quitando}
          onClose={() => setPorQuitar(null)}
        >
          {(cerrarla) => (
            <div className="space-y-4">
              {errorQuitar && (
                <Aviso tono="error" titulo="No se pudo quitar">
                  {errorQuitar}
                </Aviso>
              )}
              <PieAcciones>
                <Boton type="button" peso="fantasma" onClick={cerrarla} disabled={quitando}>
                  Cancelar
                </Boton>
                <Boton type="button" peso="primario" cargando={quitando} textoCargando="Quitando…" onClick={() => void confirmarQuitar()}>
                  {porQuitar.tipo === "talla" ? `Quitar la talla ${porQuitar.nombre}` : `Quitar ${porQuitar.nombre}`}
                </Boton>
              </PieAcciones>
            </div>
          )}
        </Modal>
      )}
        </>
      )}
    </Modal>
  );
}
