"use client";

import type { RefObject } from "react";
import { iconoMetodo } from "@/components/punto-de-venta/iconoMetodo";
import { EntradaMonto } from "@/components/ui/CampoMonto";
import { FichasMedio, FichasMedioVarias } from "@/components/ui/FichasMedio";
import { soles } from "@/lib/compras-reglas";
import { editarMonto, pagosAlDia, problemaDePagos, tocarMedio, type PagoDiferencia } from "@/lib/cambio-pagos-reglas";
import { metodosDiferencia, preguntaDelMedio, type MetodoDiferencia } from "@/lib/cambios-reglas";
import { NOMBRE_METODO } from "@/lib/recibo-reglas";

/**
 * Con qué se paga o se devuelve la diferencia de un cambio: las fichas de la hoja de cobro de Vender, todas a la vista, en vez del combo que
 * escondía las opciones (Felipe 2026-12-22: «más intuitivo, como en punto de venta»). Y como allá: nada viene marcado, un toque cobra todo con ese
 * medio, tocar otro parte la cuenta y el que no se escribió se queda con el resto (ADR-0753; la regla vive en `lib/cambio-pagos-reglas.ts`).
 *
 * Es de TODA la cuenta. La usan el paso «Reemplazo» (una prenda) y la confirmación de una tanda (varias).
 */
export function MedioDeLaDiferencia({
  diferencia,
  pagos: elegidos,
  onPagos,
  aceptaQr,
  aceptaVarios,
  refMedio,
  deshabilitado = false,
}: {
  /** Con su signo: más de cero la paga el cliente, menos de cero se le devuelve. */
  diferencia: number;
  /** Lo elegido. Los montos se ponen al día aquí: la diferencia cambia con cada prenda. */
  pagos: readonly PagoDiferencia[];
  onPagos: (pagos: PagoDiferencia[]) => void;
  /** La base ya acepta el QR en cambios (`fn_acepta_qr_en_cambios`): sin eso no se ofrece. */
  aceptaQr: boolean;
  /** La base ya guarda varios medios (`fn_cambio_acepta_varios_medios`): sin eso, tocar otro medio reemplaza al que estaba. */
  aceptaVarios: boolean;
  /** La caja del bloque: Cambios lleva el foco a lo que falta (`destinoDelMedio`). */
  refMedio: RefObject<HTMLDivElement | null>;
  deshabilitado?: boolean;
}) {
  const pregunta = preguntaDelMedio(diferencia);
  const pagos = pagosAlDia(elegidos, diferencia);
  // Con el neto en cero no hay nada que partir: un medio.
  const varios = aceptaVarios && diferencia !== 0;
  const partida = pagos.length > 1;
  const problema = problemaDePagos(pagos, diferencia);
  const libre = pagos.findIndex((p) => !p.fijo);

  function tocar(metodo: MetodoDiferencia) {
    const entra = !pagos.some((p) => p.metodo === metodo);
    onPagos(tocarMedio(pagos, metodo, diferencia, varios));
    // El segundo medio (o más) se lleva el cursor a su monto, como en Vender: escribirlo es lo único que falta.
    if (entra && varios && pagos.length >= 1) {
      requestAnimationFrame(() => refMedio.current?.querySelector<HTMLInputElement>(`[data-monto-medio="${metodo}"]`)?.focus());
    }
  }

  return (
    <div ref={refMedio} data-guia="cambios.medio" className="space-y-2.5">
      <p className="text-sm font-semibold text-tinta">{pregunta}</p>
      {varios ? (
        <FichasMedioVarias opciones={metodosDiferencia(aceptaQr)} elegidas={pagos.map((p) => p.metodo)} onTocar={tocar} etiqueta={pregunta} deshabilitado={deshabilitado} />
      ) : (
        <FichasMedio opciones={metodosDiferencia(aceptaQr)} valor={pagos[0]?.metodo ?? null} onValor={tocar} etiqueta={pregunta} deshabilitado={deshabilitado} />
      )}
      {varios && !partida && <p className="text-detalle text-secundario">¿Con dos medios? Toca los dos.</p>}
      {partida && (
        <div className="anim-revelar space-y-2.5 pt-1">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {pagos.map((p, i) => (
              <label key={p.metodo} data-falta={p.monto <= 0 ? "" : undefined} className="block min-w-0">
                <span className="flex items-center gap-1.5 text-detalle font-semibold text-tinta">
                  {iconoMetodo(p.metodo, "h-4 w-4 shrink-0")}
                  <span className="truncate">{NOMBRE_METODO[p.metodo]}</span>
                  {i === libre && <span className="shrink-0 font-normal text-tenue">(resto)</span>}
                </span>
                <span className="caja-cayla caja-campo caja-campo-alta mt-1">
                  <span aria-hidden className="select-none font-display text-base leading-none text-tenue">
                    S/
                  </span>
                  <EntradaMonto
                    aria-label={`Monto en ${NOMBRE_METODO[p.metodo]}`}
                    data-monto-medio={p.metodo}
                    valor={p.monto}
                    onCambio={(monto) => onPagos(editarMonto(pagos, i, monto, diferencia))}
                    disabled={deshabilitado}
                    className="w-full min-w-0 self-stretch bg-transparent py-0 font-display text-2xl leading-none tabular-nums text-tinta outline-none"
                  />
                </span>
              </label>
            ))}
          </div>
          <p role="status" className={`text-detalle ${problema ? "font-semibold text-ambar-profundo" : "text-verde-profundo"}`}>
            {problema ?? `Suman ${soles(Math.abs(diferencia))}`}
          </p>
        </div>
      )}
    </div>
  );
}

/** A dónde va el foco cuando algo del medio frena: con la caja cerrada, a la ficha «Efectivo»; si no, al monto que falta o a las fichas. */
export function destinoDelMedio(caja: HTMLElement | null, clave: string): HTMLElement | null {
  if (!caja) return null;
  if (clave === "caja") return caja.querySelector<HTMLElement>(".metodo-efectivo");
  return caja.querySelector<HTMLElement>("[data-falta] input") ?? caja.querySelector<HTMLElement>("[data-monto-medio]") ?? caja.querySelector<HTMLElement>('[role="radio"][tabindex="0"], button');
}
