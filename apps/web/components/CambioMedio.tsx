"use client";

import type { RefObject } from "react";
import { FichasMedio } from "@/components/ui/FichasMedio";
import { metodosDiferencia, preguntaDelMedio, type MetodoDiferencia } from "@/lib/cambios-reglas";

/**
 * Con qué se paga o se devuelve la diferencia de un cambio: las fichas de la hoja de cobro de Vender (`<FichasMedio>`), todas a la vista,
 * en vez del combo que escondía las opciones (Felipe 2026-12-22: «más intuitivo, como en punto de venta»). Es UN medio para toda la
 * cuenta, como lo guarda la base (`cambios.metodo_pago_diferencia`). La usan el paso «Reemplazo» (una prenda) y la confirmación de una
 * tanda (varias).
 */
export function MedioDeLaDiferencia({
  diferencia,
  valor,
  onValor,
  aceptaQr,
  refMedio,
  deshabilitado = false,
}: {
  /** Con su signo: más de cero la paga el cliente, menos de cero se le devuelve. */
  diferencia: number;
  valor: MetodoDiferencia;
  onValor: (metodo: MetodoDiferencia) => void;
  /** La base ya acepta el QR en cambios (`fn_acepta_qr_en_cambios`): sin eso no se ofrece. */
  aceptaQr: boolean;
  /** La caja del bloque: Cambios lleva el foco a la ficha elegida si falta abrir la caja (`fichaConFoco`). */
  refMedio: RefObject<HTMLDivElement | null>;
  deshabilitado?: boolean;
}) {
  const pregunta = preguntaDelMedio(diferencia);
  return (
    <div ref={refMedio} data-guia="cambios.medio" className="space-y-2.5">
      <p className="text-sm font-semibold text-tinta">{pregunta}</p>
      <FichasMedio opciones={metodosDiferencia(aceptaQr)} valor={valor} onValor={onValor} etiqueta={pregunta} deshabilitado={deshabilitado} />
    </div>
  );
}

/** La ficha que recibe el foco dentro del bloque: la elegida, que es la única parada de Tab del grupo. */
export function fichaConFoco(caja: HTMLElement | null): HTMLElement | null {
  return caja?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]') ?? null;
}
