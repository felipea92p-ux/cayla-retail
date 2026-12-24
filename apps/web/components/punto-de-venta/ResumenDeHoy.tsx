"use client";

import { useState, useSyncExternalStore } from "react";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { ChartNoAxesColumn, Clock, Eye, EyeOff, History, Wallet } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { VentasDeHoyLista } from "@/components/VentasDeHoy";
import type { VentaDeHoy } from "@/lib/useVentasDeHoy";
import { anchoBarraMeta, resumenDeHoy } from "@/lib/vender-hoy-reglas";
import { BotonVer } from "@/components/ui/BotonDescargar";
import { preferenciaLocal } from "@/lib/preferencia-local";

const soles = (n: number) => `S/${n.toFixed(2)}`;

/** Con miles y su espacio que no se corta: la fila del celular tiene ancho para leer «S/ 2,450.00». */
const solesDeLaFila = (n: number) => `S/\u00a0${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** El ojo de la fila (ADR-0773): tapa la cifra en ESTE equipo cuando el cliente mira la pantalla. Solo se ve; nada más cambia. */
const verVentaDeHoy = preferenciaLocal("cayla:vender:ver-venta-de-hoy", ["si", "no"], "si");

/**
 * «Hoy» en el Punto de venta (spike 2026-09-26, hallazgo 2; desde «el ticket a lo alto», en chico sobre el catálogo y arriba de «Más»): cuánto se vendió en la sede y
 * cuánto de la meta. Tocarla abre la lista de ventas del día, que antes vivía al fondo del catálogo. Los datos son
 * los de `useVentasDeHoy` (los mismos que la lista): no se consulta dos veces.
 */
export function ResumenDeHoy({
  ventas,
  fallo,
  meta,
  ubicacionEtiqueta,
  verCaja,
  verHistorial,
  forma,
}: {
  ventas: readonly VentaDeHoy[];
  fallo: string | null;
  meta: number | null;
  ubicacionEtiqueta: string;
  /** Solo si su rol abre esas pantallas (`accesosVisibles`). */
  verCaja: boolean;
  verHistorial: boolean;
  /** «texto»: una línea chica en la fila de arriba del catálogo; «bloque»: la cifra grande arriba de «Más». Las dos
   *  y «fila» (el celular: un renglón con su ojo para tapar la cifra) abren la misma lista (spike «el ticket a lo alto»: la píldora ya no ocupa un botón en la franja). */
  forma: "texto" | "bloque" | "fila";
}) {
  const [abierto, setAbierto] = useState(false);
  const r = resumenDeHoy(ventas, meta);
  const ancho = anchoBarraMeta(r.pctMeta);

  const aLaVista = useSyncExternalStore(verVentaDeHoy.suscribir, verVentaDeHoy.leer, verVentaDeHoy.leerEnServidor) === "si";

  const disparador =
    forma === "fila" ? (
      <div className="flex h-11 items-center border-b border-[var(--mv-linea)]">
        <button type="button" onClick={() => setAbierto(true)} aria-haspopup="dialog" className="flex h-11 min-w-0 flex-1 items-center gap-2.5 text-left text-sm">
          <ChartNoAxesColumn className="h-4 w-4 shrink-0 text-secundario" aria-hidden />
          <span className="text-secundario">Ventas de hoy</span>
          <span className="ml-auto font-semibold tabular-nums text-tinta">{fallo ? "No cargó" : aLaVista ? solesDeLaFila(r.total) : "S/\u00a0•••••"}</span>
        </button>
        <button
          type="button"
          onClick={() => verVentaDeHoy.fijar(aLaVista ? "no" : "si")}
          aria-label={aLaVista ? "Tapar la venta de hoy" : "Mostrar la venta de hoy"}
          className="-mr-3 grid h-11 w-11 shrink-0 place-items-center text-secundario"
        >
          {aLaVista ? <Eye className="h-5 w-5" aria-hidden /> : <EyeOff className="h-5 w-5" aria-hidden />}
        </button>
      </div>
    ) : forma === "texto" ? (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        aria-haspopup="dialog"
        title={r.pctMeta !== null ? `${r.pctMeta} % de la meta del día · ver las ventas` : "Ver las ventas de hoy"}
        className="area-dedo inline-flex h-9 items-center gap-1.5 rounded-md px-1.5 text-sm text-tinta/65 transition-colors hover:text-tinta"
      >
        <Clock className="h-3.5 w-3.5" aria-hidden />
        Hoy <b className="font-semibold text-tinta tabular-nums">{soles(r.total)}</b>
        {r.pctMeta !== null && <span className="font-semibold text-verde tabular-nums">· {r.pctMeta}%</span>}
      </button>
    ) : (
      <button
        type="button"
        onClick={() => setAbierto(true)}
        aria-haspopup="dialog"
        className="flex w-full items-center gap-3 rounded-xl vd-gota vd-pasa-gota px-4 py-3 text-left transition-colors"
      >
        <Clock className="h-5 w-5 shrink-0 text-tinta/60" aria-hidden />
        <span className="min-w-0">
          <span className="block font-display text-2xl leading-none text-tinta tabular-nums">{soles(r.total)}</span>
          <span className="mt-1 block text-sm text-tinta/60">
            Hoy · {r.ventas} {r.ventas === 1 ? "venta" : "ventas"}
            {meta ? ` · meta ${soles(meta)}` : ""} · ver la lista
          </span>
        </span>
        {r.pctMeta !== null && (
          <span className="ml-auto flex items-center gap-2">
            <BarraAvance pct={ancho} decorativa className="w-16" />
            <span className={`text-sm font-semibold tabular-nums ${r.pctMeta >= 100 ? "text-verde" : "text-tinta"}`}>{r.pctMeta}%</span>
          </span>
        )}
      </button>
    );

  return (
    <>
      {disparador}

      {abierto && (
        <Modal
          conCerrar
          titulo="Ventas de hoy"
          subtitulo={`${ubicacionEtiqueta} · ${r.ventas} ${r.ventas === 1 ? "venta" : "ventas"}${meta ? ` · meta ${soles(meta)}` : ""}`}
          variante="hoja"
          tamano="mediana"
          onClose={() => setAbierto(false)}
        >
          {(cerrar) => (
            <div>
              <p className="font-display text-4xl leading-none text-tinta tabular-nums">{soles(r.total)}</p>
              {r.pctMeta !== null && (
                <div className="mt-3 flex items-center gap-3">
                  <BarraAvance pct={ancho} decorativa className="min-w-0 flex-1" />
                  <span className={`text-sm font-semibold tabular-nums ${r.pctMeta >= 100 ? "text-verde" : "text-tinta"}`}>{r.pctMeta}% de la meta</span>
                </div>
              )}
              <div className="mt-5">
                <VentasDeHoyLista ventas={ventas} fallo={fallo} ubicacionEtiqueta={ubicacionEtiqueta} />
              </div>
              {(verHistorial || verCaja) && (
                <div className="mt-5 flex gap-2">
                  {verHistorial && (
                    <BotonVer href="/vender/historial" alNavegar={cerrar} className="h-10 flex-1">
                      <History className="h-4 w-4" aria-hidden />
                      Historial completo
                    </BotonVer>
                  )}
                  {verCaja && (
                    <BotonVer href="/caja" alNavegar={cerrar} className="h-10 flex-1">
                      <Wallet className="h-4 w-4" aria-hidden />
                      Ir a Caja
                    </BotonVer>
                  )}
                </div>
              )}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
