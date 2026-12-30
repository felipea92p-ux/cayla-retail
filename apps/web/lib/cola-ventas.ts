/**
 * Dónde vive en el navegador la cola de ventas sin conexión: UNA VENTA, UNA LLAVE (ADR-0780).
 *
 * EL PROBLEMA. La cola era una sola lista (`cayla:vender:<sede>:cola`) y cada escritura la reemplazaba entera. Con Vender abierto en dos
 * pestañas que cobran a la vez, las dos leían la misma lista, cada una le sumaba SU venta y la última en escribir borraba la otra: una
 * venta ya cobrada desaparecía sin aviso (auditoría del 2026-12-29: 3 de 3 rondas). Un candado entre pestañas no alcanza: cada pestaña lee
 * una copia de `localStorage` que el navegador pone al día un instante después, así que con el candado en la mano todavía se puede leer lo viejo.
 *
 * LA REGLA. Cada venta se guarda bajo su propia llave, `cayla:vender:<sede>:cola:<token>`. Encolar solo escribe la suya y sacar solo borra la
 * suya: ninguna pestaña puede pisar a otra porque ya no hay nada que compartir. Un texto roto daña una venta, no la cola entera.
 *
 * LA LISTA DE ANTES. Un equipo puede tener ventas guardadas con el formato viejo. `leerColaVentas` las suma y `mudarColaVieja` las pasa a su
 * llave; la lista se borra solo cuando todas quedaron escritas. Si una pestaña con la versión anterior vuelve a escribirla, se muda otra vez:
 * repetir una venta no la duplica (mismo token, la base devuelve la que ya guardó).
 *
 * Puro, sin React: el almacén entra por parámetro y así se prueba sin navegador. Nunca lanza (misma promesa que `lib/almacen-local.ts`).
 */
import { claveLocal } from "./almacen-local";
import type { VentaEncolada } from "./ventas-offline";

/** Lo que se usa de `localStorage`. */
export type AlmacenVentas = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

/** La lista de antes del ADR-0780, y también el nombre con el que se avisa y se bloquea la cola de una sede. */
export const claveColaVentas = (ubicacionId: string) => claveLocal(ubicacionId, "cola");
const prefijo = (ubicacionId: string) => `${claveColaVentas(ubicacionId)}:`;
const claveVenta = (ubicacionId: string, token: string) => `${prefijo(ubicacionId)}${token}`;

/** ¿Este cambio del navegador (evento `storage`) toca la cola de esta sede? `null` = se borró todo el almacén. */
export function esDeLaColaVentas(ubicacionId: string, clave: string | null): boolean {
  return clave === null || clave === claveColaVentas(ubicacionId) || clave.startsWith(prefijo(ubicacionId));
}

function almacenDelNavegador(): AlmacenVentas | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    // relleno-a-proposito: algunos navegadores lanzan al solo tocar el almacén (cookies bloqueadas); sin él no hay cola que leer.
    return null;
  }
}

/** Lo guardado en el navegador es dato, no instrucción: sin token, sin sede o sin el pedido a la base, no es una venta que se pueda subir. */
export function esVentaEncolada(x: unknown): x is VentaEncolada {
  if (!x || typeof x !== "object") return false;
  const v = x as Record<string, unknown>;
  return (
    typeof v.token === "string" &&
    v.token.length > 0 &&
    typeof v.ubicacionId === "string" &&
    typeof v.creadoEn === "string" &&
    Array.isArray(v.items) &&
    !!v.params &&
    typeof v.params === "object" &&
    (v.rechazo === null || typeof v.rechazo === "string")
  );
}

function interpretar(crudo: string | null): unknown {
  if (crudo === null) return null;
  try {
    return JSON.parse(crudo);
  } catch {
    // relleno-a-proposito: un texto roto no es una venta; se deja donde está (nadie lo pisa) y las demás se leen igual.
    return null;
  }
}

function listaVieja(s: AlmacenVentas, ubicacionId: string): VentaEncolada[] | null {
  const lista = interpretar(s.getItem(claveColaVentas(ubicacionId)));
  return Array.isArray(lista) ? lista.filter(esVentaEncolada) : null;
}

/** Las ventas de esta sede que esperan (o que la base rechazó), de la más vieja a la más nueva: en ese orden suben. */
export function leerColaVentas(ubicacionId: string, s: AlmacenVentas | null = almacenDelNavegador()): VentaEncolada[] {
  if (!s) return [];
  try {
    const porToken = new Map<string, VentaEncolada>();
    for (const v of listaVieja(s, ubicacionId) ?? []) porToken.set(v.token, v);
    const inicio = prefijo(ubicacionId);
    for (let i = 0; i < s.length; i++) {
      const clave = s.key(i);
      if (!clave?.startsWith(inicio)) continue;
      const v = interpretar(s.getItem(clave));
      if (esVentaEncolada(v)) porToken.set(v.token, v); // su propia llave manda sobre la lista vieja
    }
    return [...porToken.values()].sort((a, b) => a.creadoEn.localeCompare(b.creadoEn) || a.token.localeCompare(b.token));
  } catch {
    // relleno-a-proposito: el navegador no deja leer el almacén (bloqueado a mitad de sesión): no hay cola que mostrar.
    return [];
  }
}

/** Guarda (o reemplaza) UNA venta. `false` si el navegador no pudo: cuota llena, modo privado. */
export function guardarVentaEncolada(venta: VentaEncolada, s: AlmacenVentas | null = almacenDelNavegador()): boolean {
  if (!s) return false;
  try {
    s.setItem(claveVenta(venta.ubicacionId, venta.token), JSON.stringify(venta));
    return true;
  } catch {
    // relleno-a-proposito: `false` le dice a la caja que no se guardó, y ella no vacía el ticket.
    return false;
  }
}

/** Saca UNA venta de la cola: ya está en la base, o alguien la descartó. */
export function quitarVentaEncolada(ubicacionId: string, token: string, s: AlmacenVentas | null = almacenDelNavegador()): void {
  if (!s) return;
  try {
    s.removeItem(claveVenta(ubicacionId, token));
    const vieja = listaVieja(s, ubicacionId);
    if (!vieja?.some((v) => v.token === token)) return;
    const resto = vieja.filter((v) => v.token !== token);
    if (resto.length === 0) s.removeItem(claveColaVentas(ubicacionId));
    else s.setItem(claveColaVentas(ubicacionId), JSON.stringify(resto));
  } catch {
    // Si no se puede borrar, la venta vuelve a subir con su mismo token: la base devuelve la que ya guardó.
  }
}

/** Pasa la lista de antes del ADR-0780 a una llave por venta. La lista se borra solo si TODAS quedaron escritas. */
export function mudarColaVieja(ubicacionId: string, s: AlmacenVentas | null = almacenDelNavegador()): void {
  if (!s) return;
  try {
    const vieja = listaVieja(s, ubicacionId);
    if (!vieja) return; // no hay, o está rota: se deja donde está
    const todas = vieja.every((v) => s.getItem(claveVenta(ubicacionId, v.token)) !== null || guardarVentaEncolada({ ...v, ubicacionId }, s));
    if (todas) s.removeItem(claveColaVentas(ubicacionId));
  } catch {
    // Sin poder leer o escribir, la lista vieja se sigue leyendo tal cual en `leerColaVentas`.
  }
}
