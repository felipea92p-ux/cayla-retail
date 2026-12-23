// Con qué se paga (o se devuelve) la diferencia de un cambio, con uno o varios medios (ADR-0753, Felipe 2026-12-22) — puro, sin React ni Supabase.
//
// EL PROBLEMA. Un cambio guardaba UN medio: quien pagaba S/ 40 en efectivo y S/ 35 por Yape quedaba anotado con uno solo y el cajón no cuadraba.
//
// LA REGLA ES LA DE VENDER (la hoja de cobro): nada viene marcado (Felipe 2026-09-14), tocar un medio cobra todo con él, tocar un segundo parte la
// cuenta, y el que no se escribió a mano se queda con «el resto». Aquí no se vuelve a inventar: se usan sus mismas funciones. Lo único propio es que
// la cuenta puede CAMBIAR después de elegir el medio (se escanea otra prenda), así que los montos se ponen al día con cada diferencia.
//
// PROMETE: si `problemaDePagos` es null, los pagos suman exacto la diferencia (lo que la base exige). NO PROMETE: que la diferencia sea la de la
// base; si un precio cambió mientras tanto, `registrar_cambio_con_pagos` lo rechaza con su cifra.

import type { MetodoDiferencia } from "./cambios-reglas";
import { soles } from "./compras-reglas";
import { listaDicha } from "./lista-dicha";
import { medioEnFrase } from "./recibo-reglas";
import { pagosTrasEditarMonto, quitarPagoTraspasando, restanteDePagos } from "./vender-reglas";

/** Un medio con lo que va por él, siempre en positivo (el sentido lo dice la diferencia). `fijo`: la persona escribió ese monto. */
export type PagoDiferencia = { metodo: MetodoDiferencia; monto: number; fijo?: boolean };

const totalDe = (diferencia: number) => Math.round(Math.abs(diferencia) * 100) / 100;

/** Los pagos elegidos con sus montos puestos para ESTA diferencia: con uno, todo; con varios, el que no se escribió a mano toma lo que falta. */
export function pagosAlDia(pagos: readonly PagoDiferencia[], diferencia: number): PagoDiferencia[] {
  const total = totalDe(diferencia);
  const [primero] = pagos;
  if (!primero) return [];
  // Con uno solo va todo. Y si la cuenta quedó en cero no hay nada que partir: queda el primero (una tanda que sube y baja lo mismo pide un medio).
  if (pagos.length === 1 || total === 0) return [{ metodo: primero.metodo, monto: total }];
  const libre = pagos.findIndex((p) => !p.fijo);
  if (libre === -1) return pagos.map((p) => ({ ...p }));
  const ajenos = pagos.reduce((suma, p, i) => (i === libre ? suma : suma + p.monto), 0);
  return pagos.map((p, i) => (i === libre ? { ...p, monto: Math.max(0, Math.round((total - ajenos) * 100) / 100) } : { ...p }));
}

/** Tocar una ficha: si el medio está, sale (y su monto pasa al siguiente); si no, entra con lo que falta. Sin `varios`, el nuevo reemplaza al que estaba. */
export function tocarMedio(pagos: readonly PagoDiferencia[], metodo: MetodoDiferencia, diferencia: number, varios: boolean): PagoDiferencia[] {
  const actuales = pagosAlDia(pagos, diferencia);
  const total = totalDe(diferencia);
  const i = actuales.findIndex((p) => p.metodo === metodo);
  if (!varios || total === 0) return [{ metodo, monto: total }];
  if (i !== -1) return pagosAlDia(quitarPagoTraspasando(actuales, i) as PagoDiferencia[], diferencia);
  return [...actuales, { metodo, monto: Math.max(0, restanteDePagos(total, actuales)) }];
}

/** Escribir cuánto va con un medio. Con dos, el otro se queda con el resto, aunque antes se hubiera escrito a mano. */
export function editarMonto(pagos: readonly PagoDiferencia[], indice: number, monto: number, diferencia: number): PagoDiferencia[] {
  const editados = pagosTrasEditarMonto(pagosAlDia(pagos, diferencia), indice, monto, totalDe(diferencia)) as PagoDiferencia[];
  return editados.length === 2 ? editados.map((p, i) => (i === indice ? p : { metodo: p.metodo, monto: p.monto })) : editados;
}

/** Qué falta para poder registrar, dicho en una frase; `null` si los pagos ya cubren la diferencia. `mueve`: alguna prenda mueve plata aunque el neto
 *  sea cero (una tanda): la base pide un medio igual. */
export function problemaDePagos(pagos: readonly PagoDiferencia[], diferencia: number, mueve: boolean = diferencia !== 0): string | null {
  if (!mueve) return null;
  if (pagos.length === 0) return diferencia > 0 ? "Falta elegir con qué paga" : diferencia < 0 ? "Falta elegir cómo se le devuelve" : "Falta elegir con qué medio se mueve la plata";
  if (pagos.length === 1) return null;
  const falta = restanteDePagos(totalDe(diferencia), pagos);
  if (falta > 0) return `Faltan ${soles(falta)} por repartir`;
  if (falta < 0) return `Te pasas por ${soles(-falta)}`;
  const vacio = pagos.find((p) => p.monto <= 0);
  return vacio ? `Falta escribir cuánto va con ${medioEnFrase(vacio.metodo)}` : null;
}

/** ¿Algo de esto pasa por el cajón? (La base pide la caja abierta.) */
export function usaEfectivo(pagos: readonly PagoDiferencia[]): boolean {
  return pagos.some((p) => p.metodo === "efectivo");
}

/** «efectivo y Yape»: los medios como se dicen dentro de una frase. */
export function mediosDichos(pagos: readonly Pick<PagoDiferencia, "metodo">[]): string {
  return listaDicha(pagos.map((p) => medioEnFrase(p.metodo)));
}

/** Lo que pasa en la caja, para «Impacto en caja»: qué entra al cajón y qué no. */
export function textoDeLaCaja(pagos: readonly PagoDiferencia[], diferencia: number): string {
  const entra = diferencia > 0;
  const problema = problemaDePagos(pagos, diferencia);
  if (problema) return `${problema}.`;
  const efectivo = pagos.find((p) => p.metodo === "efectivo");
  const otros = pagos.filter((p) => p.metodo !== "efectivo");
  if (otros.length === 0) return entra ? "En efectivo: entra al cajón y se suma al cierre de caja." : "En efectivo: sale del cajón y se resta al cierre de caja.";
  const preposicion = entra ? "Con" : "Por";
  if (!efectivo) return `${preposicion} ${mediosDichos(otros)}: no pasa por el cajón.`;
  const resto = otros.reduce((suma, p) => suma + p.monto, 0);
  return `${soles(efectivo.monto)} en efectivo ${entra ? "entran al" : "salen del"} cajón; ${soles(resto)} ${preposicion.toLowerCase()} ${mediosDichos(otros)} no ${entra ? "pasan por él" : "salen de él"}.`;
}

/** Los pagos como los recibe `registrar_cambio_con_pagos`. */
export function pagosParaBase(pagos: readonly PagoDiferencia[]): { metodo: MetodoDiferencia; monto: number }[] {
  return pagos.map(({ metodo, monto }) => ({ metodo, monto }));
}

// ============================================================================
// Lo que se lee: un cambio partido se guarda como 'mixto' y sus medios, en `cambio_pagos`.
// ============================================================================

/** Lo que dice la base de un cambio partido (`cambios.metodo_pago_diferencia`). */
export const MIXTO = "mixto";
/** Un pago de un cambio partido, con el signo de la diferencia. */
export type PagoDeCambio = { cambio_id: string; metodo: string; monto: number | string };

/** Con qué se pagó un cambio y cuánto de eso movió el cajón (con su signo). Los medios van como en una venta mixta: «efectivo + yape». */
export function plataDelCambio(
  c: { id: string; diferencia: number | string; metodo_pago_diferencia: string | null },
  pagos: readonly PagoDeCambio[],
): { metodo: string | null; efectivo: number } {
  const diferencia = Number(c.diferencia);
  if (diferencia === 0) return { metodo: null, efectivo: 0 };
  if (c.metodo_pago_diferencia !== MIXTO) return { metodo: c.metodo_pago_diferencia, efectivo: c.metodo_pago_diferencia === "efectivo" ? diferencia : 0 };
  const suyos = pagos.filter((p) => p.cambio_id === c.id);
  return {
    metodo: suyos.length ? suyos.map((p) => p.metodo).sort().join(" + ") : MIXTO,
    efectivo: suyos.reduce((suma, p) => (p.metodo === "efectivo" ? suma + Number(p.monto) : suma), 0),
  };
}

/** Los medios de un texto «efectivo + yape», separados. */
export function mediosDelTexto(metodo: string | null): string[] {
  return metodo ? metodo.split(" + ") : [];
}
