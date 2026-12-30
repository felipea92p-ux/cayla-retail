import { leerMontoPlata } from "./monto-plata-reglas";
import { MONTO_MAXIMO_PLATA, problemaDeMonto } from "./fondos-reglas";
import { type MedioPagoCompra, type PagoCompra, type TipoPapel } from "./compra-rapida-reglas";
import { soles } from "./compras-reglas";
import { fechaDelPapelParaBase, type FechaDelPapel } from "./fecha-del-papel-reglas";

// Compras por bolsa (ADR-0721): lo que «Anotar una compra» decide sin la base. La compradora anota, al pagar, lo mínimo de cada bolsa
// que sale de Lima: la foto del papel, la marca, el total, cuántas prendas, si pagó ahora (y cuánto y cómo) o se paga después, a qué
// tienda va, qué papel le dieron y el número del sticker que le pegó a la bolsa. No se escribe prenda por prenda ni el precio de venta:
// eso lo pone la tienda al contar. Qué falta y en qué orden lo pide la mesa: lib/mis-compras-mesa-reglas.ts (ADR-0782).

export const RPC_APUNTAR_BOLSAS = "apuntar_bolsas";

/** Los mismos topes que la base (`apuntar_bolsas`). */
export const STICKER_MAXIMO = 999_999;
export const PRENDAS_MAXIMAS = 2000;

/** La marca elegida, con el proveedor que la trae (la compra es con la razón social; la pantalla dice la marca). */
export type MarcaDeLaBolsa = { id: string | null; nombre: string; proveedorId: string; proveedorNombre: string };

export type ApunteBolsa = {
  conFoto: boolean;
  marca: MarcaDeLaBolsa | null;
  total: string;
  prendas: string;
  pago: PagoCompra;
  /** Una o varias (Felipe 2026-11-28). Con varias, cada una lleva su bolsa: sus prendas, su parte del papel y su sticker (`reparto`). */
  tiendaIds: string[];
  tipo: TipoPapel | null;
  /** El sticker de la bolsa cuando va a una sola tienda. */
  sticker: string;
  /** Lo que la persona escribió de cada bolsa cuando van a varias tiendas; lo que no escribió lo pone `repartoVigente`. */
  reparto: Reparto;
  /** El día de la compra, si la pantalla lo pregunta (`null` = hoy). Sin él no entra a la guía ni viaja. */
  fecha?: { valor: FechaDelPapel; hoy: string };
};

/** Una bolsa del reparto, como se ve en su fila. */
export type FilaReparto = { prendas: string; monto: string; sticker: string };
/** Lo que la persona escribió en cada fila del reparto, por tienda. */
export type Reparto = Record<string, Partial<FilaReparto>>;

const centimos = (n: number) => Math.round(n * 100);
const deCentimos = (c: number) => (c / 100).toFixed(2);

/**
 * El reparto que se ve: lo escrito por la persona y, donde no escribió, lo que se reparte solo (Felipe 2026-11-28). Las prendas, parejas
 * entre las tiendas (la primera se lleva lo que sobra); el monto, por prendas (la última se lleva el céntimo que sobra), para que la suma
 * dé el total del papel mientras nadie lo cambie. Uno con precios distintos se corrige a mano: la suma lo dice.
 */
export function repartoVigente(tiendaIds: readonly string[], prendasTotal: string, total: string, escrito: Reparto): Record<string, FilaReparto> {
  const totalPrendas = leerPrendas(prendasTotal);
  // Las prendas que nadie escribió salen de lo que queda: con 20 y dos tiendas, poner 12 en una deja 8 en la otra (ADR-0782).
  const sinEscribir = tiendaIds.filter((id) => escrito[id]?.prendas === undefined);
  const porRepartir = totalPrendas === null ? null : totalPrendas - tiendaIds.reduce((a, id) => a + (leerPrendas(escrito[id]?.prendas ?? "") ?? 0), 0);
  const prendasDe = (id: string): string => {
    const e = escrito[id]?.prendas;
    if (e !== undefined) return e;
    if (porRepartir === null || porRepartir < sinEscribir.length) return "";
    return String(Math.floor(porRepartir / sinEscribir.length) + (id === sinEscribir[0] ? porRepartir % sinEscribir.length : 0));
  };
  const prendas = tiendaIds.map(prendasDe);
  const totalCentimos = (() => {
    const t = leerMontoPlata(total);
    return t === null ? null : centimos(t);
  })();
  const cuenta = prendas.map((p) => leerPrendas(p));
  const sumaPrendas = cuenta.every((c) => c !== null) ? cuenta.reduce((a, c) => a + (c ?? 0), 0) : null;
  // Sin el total o sin las prendas de todas, el monto que no se escribió queda vacío: no se inventa.
  const repartibles = tiendaIds.map((id) => escrito[id]?.monto === undefined);
  const yaEscrito = tiendaIds.reduce((a, id) => {
    const m = escrito[id]?.monto;
    const v = m === undefined ? 0 : leerMontoPlata(m);
    return a + (v === null ? 0 : centimos(v));
  }, 0);
  const prendasRepartibles = tiendaIds.reduce((a, _, i) => a + (repartibles[i] ? (cuenta[i] ?? 0) : 0), 0);
  const quedan = totalCentimos === null ? null : totalCentimos - yaEscrito;
  const ultimaRepartible = repartibles.lastIndexOf(true);
  let asignado = 0;
  const filas: Record<string, FilaReparto> = {};
  tiendaIds.forEach((id, i) => {
    let monto = escrito[id]?.monto ?? "";
    if (repartibles[i]) {
      if (quedan === null || sumaPrendas === null || prendasRepartibles === 0 || quedan < 0) monto = "";
      else if (i === ultimaRepartible) monto = deCentimos(quedan - asignado);
      else {
        const parte = Math.round((quedan * (cuenta[i] ?? 0)) / prendasRepartibles);
        asignado += parte;
        monto = deCentimos(parte);
      }
    }
    filas[id] = { prendas: prendas[i], monto, sticker: escrito[id]?.sticker ?? "" };
  });
  return filas;
}

/** Lo que falta o está mal del reparto, en una frase. null si cada bolsa está completa y entre todas suman el papel. */
export function problemaReparto(tiendaIds: readonly string[], prendasTotal: string, total: string, filas: Record<string, FilaReparto>): string | null {
  const vistos = new Set<number>();
  let sumaPrendas = 0;
  let sumaMonto = 0;
  for (const id of tiendaIds) {
    const f = filas[id];
    const p = f ? leerPrendas(f.prendas) : null;
    const m = f ? leerMontoPlata(f.monto) : null;
    const s = f ? leerSticker(f.sticker) : null;
    if (p === null) return "Escribe cuántas prendas lleva cada bolsa.";
    if (m === null || m < 0) return "Escribe cuánto del papel va en cada bolsa.";
    // Una bolsa lleva prendas, así que cuesta algo: a S/ 0, la tienda recibiría prendas sin costo (caos semilla 721, Felipe 2026-11-28).
    if (m === 0) return "Ninguna bolsa va en S/\u00a00: cada una lleva su parte del papel.";
    if (s === null) return "Escribe el número del sticker de cada bolsa.";
    if (vistos.has(s)) return `Cada bolsa lleva su propio sticker: el ${textoSticker(s)} está dos veces.`;
    vistos.add(s);
    sumaPrendas += p;
    sumaMonto += centimos(m);
  }
  const tp = leerPrendas(prendasTotal);
  const tm = leerMontoPlata(total);
  if (tp !== null && sumaPrendas !== tp) return `Las bolsas suman ${sumaPrendas} prendas y el papel dice ${tp}.`;
  if (tm !== null && sumaMonto !== centimos(tm)) return `Las bolsas suman ${soles(sumaMonto / 100)} y el papel dice ${soles(tm)}.`;
  return null;
}

/** Lo que dice el sticker, como número: «0412» y «412» son el mismo. null si no es un número de 1 a 999 999. */
export function leerSticker(texto: string): number | null {
  const t = texto.trim();
  if (!/^\d{1,6}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= STICKER_MAXIMO ? n : null;
}

/** El número como va impreso en el rollo: al menos cuatro cifras («0412»). */
export const textoSticker = (n: number): string => String(n).padStart(4, "0");

/** Cuántas prendas, como número entero. null si no es un número de 1 a 2000. */
export function leerPrendas(texto: string): number | null {
  const t = texto.trim();
  if (!/^\d{1,4}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= PRENDAS_MAXIMAS ? n : null;
}

/** Lo pagado ahora, en número: 0 si se paga después; null si no se lee. */
export function pagadoDe(pago: PagoCompra): number | null {
  return pago.forma === "despues" ? 0 : leerMontoPlata(pago.pagado);
}

/** Lo que falta del sticker, en una frase. null si está bien. */
export function problemaSticker(texto: string): string | null {
  if (!texto.trim()) return "Escribe el número del sticker que pegaste en la bolsa.";
  return leerSticker(texto) === null ? "El sticker es un número de hasta 6 cifras, como 0412." : null;
}

/** Lo que falta de las prendas, en una frase. null si está bien. */
export function problemaPrendas(texto: string): string | null {
  if (!texto.trim()) return "Escribe cuántas prendas lleva la bolsa.";
  return leerPrendas(texto) === null ? `Cuántas prendas: un número de 1 a ${PRENDAS_MAXIMAS}.` : null;
}

/** Lo que va a la base: el pago y una bolsa por tienda. Supone el apunte completo (la guía no deja guardar sin él). */
export function apunteParaBase(v: ApunteBolsa): {
  p_proveedor_id: string;
  p_marca_id: string | null;
  p_tipo: TipoPapel;
  p_monto: number;
  p_pagado: number;
  p_medio: MedioPagoCompra | null;
  p_bolsas: { destino_id: string; prendas: number; monto: number; sticker: number }[];
  p_fecha?: string;
} {
  const total = leerMontoPlata(v.total) ?? 0;
  const pagado = pagadoDe(v.pago) ?? 0;
  return {
    ...(v.fecha ? fechaDelPapelParaBase(v.fecha.valor, v.fecha.hoy) : {}),
    p_proveedor_id: v.marca!.proveedorId,
    p_marca_id: v.marca!.id,
    p_tipo: v.tipo!,
    p_monto: total,
    p_pagado: pagado,
    p_medio: pagado > 0 ? v.pago.medio : null,
    p_bolsas:
      v.tiendaIds.length > 1
        ? (() => {
            const filas = repartoVigente(v.tiendaIds, v.prendas, v.total, v.reparto);
            return v.tiendaIds.map((id) => ({
              destino_id: id,
              prendas: leerPrendas(filas[id].prendas) ?? 0,
              monto: leerMontoPlata(filas[id].monto) ?? 0,
              sticker: leerSticker(filas[id].sticker) ?? 0,
            }));
          })()
        : [{ destino_id: v.tiendaIds[0], prendas: leerPrendas(v.prendas) ?? 0, monto: total, sticker: leerSticker(v.sticker) ?? 0 }],
  };
}

/** Una bolsa de un papel, como la manda la base (`fn_bolsas_del_papel`). */
export type BolsaDelPapel = { id: string; tienda: string; sticker: number; prendas: number; monto: number; marca: string | null; envio: string | null };

/** Las bolsas de un papel, en limpio. Lo que no se entiende se deja fuera (la fila del papel sigue sin ellas). */
export function leerBolsas(data: unknown): BolsaDelPapel[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((x): BolsaDelPapel[] => {
    if (!x || typeof x !== "object") return [];
    const o = x as Record<string, unknown>;
    const sticker = Number(o.sticker);
    const prendas = Number(o.prendas);
    const monto = Number(o.monto);
    if (typeof o.id !== "string" || typeof o.tienda !== "string" || !Number.isInteger(sticker) || !Number.isInteger(prendas) || !Number.isFinite(monto)) return [];
    return [{ id: o.id, tienda: o.tienda, sticker, prendas, monto, marca: typeof o.marca === "string" ? o.marca : null, envio: typeof o.envio === "string" ? o.envio : null }];
  });
}
