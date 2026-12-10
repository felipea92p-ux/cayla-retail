"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton, CampoTexto } from "@/components/ui/campos";
import { ComboBuscable } from "@/components/ui/ComboBuscable";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Modal, campoEtiqueta } from "@/components/ui/Modal";
import { useSalidaSinGuardar } from "@/components/ui/useSalidaSinGuardar";
import { soles } from "@/lib/compras-reglas";
import { traducirError } from "@/lib/error-escritura";
import {
  RPC_COMPLETAR_COSTO,
  RPC_COMPLETAR_VISTA_PREVIA,
  diferenciaQueCambio,
  leerVistaPrevia,
  problemaDeMetros,
  problemasDeCompletar,
  telasParaCompletar,
  textoDiferencia,
  type CostoPorCompletar,
  type LineaDeTela,
  type VistaPreviaDelCosto,
} from "@/lib/orden-costo-estimado-reglas";
import { firmar } from "@/lib/responsable-reglas";
import { fotoFormulario } from "@/lib/salida-sin-guardar";
import { createClient } from "@/lib/supabase/client";
import { useResponsable } from "@/lib/useResponsable";

// «Completar el costo» (ADR-0734, actividad 5a-2, decisiones 49 a 51; Felipe 2026-12-07: «Una hoja nueva»). Una orden que entró al almacén con costo
// estimado dice aquí qué tela usó y cuántos metros. La base valora esa tela por sus lotes mientras se escribe (`fn_completar_costo_vista_previa`) y la
// hoja muestra el costo real, a cuánto entraron y qué pasa con la diferencia. «Completar el costo» lo hace todo de una vez
// (`completar_costo_de_la_orden`): descuenta la tela del estante, la declara si la orden no la tenía, deja el costo real y manda la diferencia al
// Taller este mes. Si la diferencia cambió desde que se mostró, la base no hace nada y la hoja dice la nueva. Un doble clic no completa dos veces: una
// marca síncrona corta la segunda llamada y la base ya rechaza un costo completado.

const nuevaLinea = (n: number): LineaDeTela => ({ clave: `l${n}`, insumoId: "", metros: "" });
// El mes en minúscula, como se escribe en una frase: con «es-PE» algunos navegadores lo dan con mayúscula («Diciembre»).
const MES = () => new Intl.DateTimeFormat("es-PE", { month: "long", timeZone: "America/Lima" }).format(new Date()).toLocaleLowerCase("es-PE");
const metrosDichos = (n: number) => `${n.toLocaleString("es-PE", { maximumFractionDigits: 3 })} m`;

export function CompletarCostoModal({
  produccionId,
  ubicacionId,
  ubicacionNombre,
  referencia,
  costo,
  onClose,
}: {
  produccionId: string;
  ubicacionId: string;
  ubicacionNombre: string;
  referencia: string;
  costo: CostoPorCompletar;
  onClose: () => void;
}) {
  const router = useRouter();
  const responsable = useResponsable({ ubicacionId, etiqueta: ubicacionNombre });
  const [lineas, setLineas] = useState<LineaDeTela[]>(() => [nuevaLinea(1)]);
  const siguiente = useRef(2);
  // La vista previa recuerda para qué tela y metros se calculó: solo vale si es lo que está escrito ahora.
  const [calculada, setCalculada] = useState<{ clave: string; vista: VistaPreviaDelCosto } | null>(null);
  const [cargando, setCargando] = useState(false);
  const enVuelo = useRef(false);
  const mes = MES();

  const problemas = problemasDeCompletar(lineas, costo.telas);
  const paraMandar = telasParaCompletar(lineas);
  const claveDeLoQueSeManda = JSON.stringify(paraMandar);
  const leida = calculada && calculada.clave === claveDeLoQueSeManda ? calculada.vista : null;
  // Mientras se recalcula, la última cifra se queda a la vista (atenuada), para que el bloque no salte; confirmar espera la de ahora.
  const vista = paraMandar.length === 0 ? null : (leida ?? calculada?.vista ?? null);
  const recalculando = vista !== null && leida === null;

  // La vista previa: la base valora la tela por sus lotes un momento después de escribir (la misma pausa de los buscadores).
  // `claveDeLoQueSeManda` es su texto: un arreglo nuevo con lo mismo no vuelve a preguntar.
  useEffect(() => {
    if (claveDeLoQueSeManda === "[]") return;
    let vigente = true;
    const espera = setTimeout(() => {
      void createClient()
        .rpc(RPC_COMPLETAR_VISTA_PREVIA as never, { p_produccion_id: produccionId, p_telas: JSON.parse(claveDeLoQueSeManda) } as never)
        .then(({ data, error }) => {
          // relleno-a-proposito: sin la vista previa, la hoja no muestra la diferencia y «Completar el costo» pide esperarla; nada se guarda.
          if (!vigente || error) return;
          const lectura = leerVistaPrevia(data);
          if (lectura) setCalculada({ clave: claveDeLoQueSeManda, vista: lectura });
        });
    }, 350);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [claveDeLoQueSeManda, produccionId]);

  const guia = useGuiaCampos([
    { id: "telas", nombre: "La tela que se usó", requerido: true, hecho: problemas.length === 0, pendiente: problemas[0] ?? "Elige la tela y escribe los metros." },
    { id: "quien", nombre: "Quién lo anota", requerido: true, hecho: responsable.listo, pendiente: "Elige quién anota la tela." },
  ]);

  const fotoActual = fotoFormulario({ lineas });
  const [fotoAlAbrir] = useState(fotoActual);
  const avisoSalida = useSalidaSinGuardar(fotoActual !== fotoAlAbrir, "Escribiste la tela y todavía no se completó el costo. Si cierras ahora, se pierde.");

  function cambiar(clave: string, cambio: Partial<LineaDeTela>) {
    setLineas((ls) => ls.map((l) => (l.clave === clave ? { ...l, ...cambio } : l)));
  }

  async function completar() {
    if (enVuelo.current) return;
    if (problemas.length > 0) {
      avisar.error(problemas[0]);
      return;
    }
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    if (leida === null) {
      avisar.error("Espera un momento: se está calculando la diferencia.");
      return;
    }
    if (leida.noAlcanza.length > 0) {
      avisar.error(`No alcanza en el estante: ${leida.noAlcanza.join(", ")}.`);
      return;
    }
    enVuelo.current = true;
    setCargando(true);
    let resultado;
    try {
      resultado = await firmar(
        createClient().rpc(RPC_COMPLETAR_COSTO as never, { p_produccion_id: produccionId, p_telas: paraMandar, p_diferencia_vista: leida.diferencia } as never),
        responsable.firma()
      );
    } finally {
      enVuelo.current = false;
    }
    const { error } = resultado;
    responsable.despues(error);
    setCargando(false);
    if (error) {
      // La diferencia cambió mientras se miraba (entró o salió tela del estante): la hoja muestra la nueva; nada se guardó.
      const cambio = diferenciaQueCambio(error);
      if (cambio) {
        setCalculada({ clave: claveDeLoQueSeManda, vista: { ...leida, ...cambio } });
        avisar.error(error.message);
        return;
      }
      avisar.error(traducirError(error, "completar el costo", { confirmarAntesDeRepetir: true }));
      return;
    }
    avisar.exito(`Costo completado: ${soles(leida.costoRealPorPrenda)} por prenda`, { detalle: textoDiferencia(leida.diferencia, mes), duracion: 9000 });
    const guardiaFuera = avisoSalida.retirarYa();
    onClose();
    void guardiaFuera.then(() => router.refresh());
  }

  const opciones = costo.telas.map((t) => ({ valor: t.insumoId, texto: t.nombre, detalle: `hay ${metrosDichos(t.saldo)}` }));

  return (
    <Modal
      titulo="Completar el costo"
      subtitulo={`${referencia}: ${costo.buenas} prendas entraron a ${soles(costo.costoPorPrenda)} por prenda. Anota la tela que se usó.`}
      variante="hoja"
      tamano="mediana"
      onClose={onClose}
      bloqueado={cargando}
      antesDeCerrar={avisoSalida.pedirAccion}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void completar();
        }}
        // Completar descuenta tela del estante: es un acto explícito, un Enter en los metros no lo dispara.
        onKeyDown={enterNoGuarda}
        className="mt-3.5 space-y-5"
      >
        <div>
          <CampoGuiado id="telas" guia={guia} className="space-y-3">
            <span className={campoEtiqueta}>{guia.etiqueta("telas", "La tela que se usó")}</span>
            {costo.telas.length === 0 ? (
              <Aviso tono="atencion">El estante del Taller no tiene tela. Anota primero la tela que llegó, desde Insumos.</Aviso>
            ) : (
              lineas.map((l) => {
                const saldo = costo.telas.find((t) => t.insumoId === l.insumoId)?.saldo ?? null;
                const problema = problemaDeMetros(l.metros, saldo);
                return (
                  <div key={l.clave} className="grid grid-cols-[minmax(0,1fr)_7.5rem_auto] items-start gap-2">
                    <ComboBuscable valor={l.insumoId} onValor={(v) => cambiar(l.clave, { insumoId: v })} opciones={opciones} marcador="Elige la tela" etiquetaAccesible="Tela que se usó" />
                    <CampoTexto
                      etiqueta="Metros"
                      caja
                      inputMode="decimal"
                      value={l.metros}
                      onChange={(e) => cambiar(l.clave, { metros: e.target.value })}
                      tono={problema ? "error" : undefined}
                      pie={problema ?? undefined}
                      aria-label="Metros que se usaron"
                    />
                    {lineas.length > 1 ? (
                      <button type="button" className="btn-cayla btn-sutil btn-chico area-dedo mt-1" aria-label="Quitar esta tela" onClick={() => setLineas((ls) => ls.filter((x) => x.clave !== l.clave))}>
                        <X className="h-4 w-4" aria-hidden />
                      </button>
                    ) : (
                      <span aria-hidden />
                    )}
                  </div>
                );
              })
            )}
            {costo.telas.length > 1 && lineas.length < costo.telas.length && (
              <button
                type="button"
                className="btn-cayla btn-sutil btn-chico"
                onClick={() => {
                  setLineas((ls) => [...ls, nuevaLinea(siguiente.current)]);
                  siguiente.current += 1;
                }}
              >
                <Plus className="h-4 w-4" aria-hidden />
                Otra tela
              </button>
            )}
          </CampoGuiado>
        </div>

        {vista && (
          <div className={`space-y-1 rounded-campo vd-placa px-4 py-3 ${recalculando ? "opacity-60" : ""}`} aria-live="polite" aria-busy={recalculando || undefined}>
            <p className="flex items-baseline justify-between gap-3">
              <span className="text-sm text-tinta">Costo real</span>
              <span className="shrink-0 whitespace-nowrap font-display text-lg tabular-nums text-tinta">{soles(vista.costoRealPorPrenda)} / prenda</span>
            </p>
            <p className="flex items-baseline justify-between gap-3 text-sm text-secundario">
              <span>Entraron a</span>
              <span className="shrink-0 whitespace-nowrap tabular-nums">{soles(costo.costoPorPrenda)} / prenda</span>
            </p>
            <p className="text-sm text-tinta">{textoDiferencia(vista.diferencia, mes)}</p>
            {vista.noAlcanza.length > 0 && <p className="text-sm text-secundario">No alcanza en el estante: {vista.noAlcanza.join(", ")}.</p>}
          </div>
        )}

        <div className="space-y-3">
          <CampoGuiado id="quien" guia={guia}>
            <ComboResponsable control={responsable} deshabilitado={cargando} compacto />
          </CampoGuiado>
          <PieGuia guia={guia} listo="Todo listo para completar el costo." conFrase />
        </div>

        <div className="pie-hoja-fijo">
          <div className="pie-acciones border-t border-sand pt-3">
            <Boton type="button" onClick={() => avisoSalida.pedirAccion(onClose)} disabled={cargando}>
              Cancelar
            </Boton>
            <Boton type="submit" peso="primario" cargando={cargando} textoCargando="Completando…" confirma={guia} title={guia.frase ?? responsable.motivo ?? undefined} className={guia.claseConfirmar}>
              Completar el costo
            </Boton>
          </div>
        </div>
      </form>
      {avisoSalida.aviso}
    </Modal>
  );
}
