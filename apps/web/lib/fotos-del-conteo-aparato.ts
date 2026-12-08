"use client";

import { fotoGuardadaVieja, type FotoGuardadaDelConteo } from "@/lib/recepcion-foto-reglas";

/**
 * La foto que se toma al contar un modelo nuevo, guardada en ESTE aparato hasta que se crea su prenda (Felipe 2026-12-07: «que quede en el
 * aparato»). Antes vivía solo en la memoria de la pantalla: recargar, cerrar la pestaña o que el celular la descartara la perdía. Va en IndexedDB
 * (el navegador guarda un `File` tal cual), con su versión sin fondo si ya llegó (así no se vuelve a pagar la IA), por envío y por modelo. Lo
 * mismo que `lib/fotos-pendientes.ts` (las fotos de un alta sin conexión), en su propio almacén.
 *
 * Nada aquí lanza: un navegador sin IndexedDB (ventana privada, espacio lleno) degrada a «la foto vive mientras la pantalla esté abierta», como
 * antes. Lo que pasó 14 días sin tocarse (`fotoGuardadaVieja`) se borra al abrir cualquier envío: un envío que se cerró no deja fotos para siempre.
 */

const BASE = "cayla-recibir";
const ALMACEN = "fotos-contadas";

function abrir(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const pedido = indexedDB.open(BASE, 1);
      pedido.onupgradeneeded = () => pedido.result.createObjectStore(ALMACEN, { keyPath: "llave" });
      pedido.onsuccess = () => resolve(pedido.result);
      pedido.onerror = () => resolve(null);
    } catch {
      // relleno-a-proposito: sin IndexedDB la foto vive solo mientras la pantalla esté abierta, como antes.
      resolve(null);
    }
  });
}

async function conAlmacen<T>(modo: IDBTransactionMode, hacer: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | null> {
  const db = await abrir();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ALMACEN, modo);
      const req = hacer(tx.objectStore(ALMACEN));
      tx.oncomplete = () => resolve((req ? req.result : null) ?? null);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    } catch {
      // relleno-a-proposito: una escritura que el navegador no acepta deja la foto en la memoria de la pantalla, como antes.
      resolve(null);
    }
  });
}

const llaveDe = (despachoId: string, clave: string) => `${despachoId}|${clave}`;

/** Las fotos guardadas de este envío. */
export async function leerFotosDelConteo(despachoId: string): Promise<FotoGuardadaDelConteo[]> {
  const todas = (await conAlmacen<FotoGuardadaDelConteo[]>("readonly", (s) => s.getAll() as IDBRequest<FotoGuardadaDelConteo[]>)) ?? [];
  return todas.filter((g) => g.despachoId === despachoId);
}

export async function guardarFotoDelConteo(g: Omit<FotoGuardadaDelConteo, "llave">): Promise<void> {
  await conAlmacen("readwrite", (s) => s.put({ ...g, llave: llaveDe(g.despachoId, g.clave) }));
}

export async function soltarFotoDelConteo(despachoId: string, clave: string): Promise<void> {
  await conAlmacen("readwrite", (s) => s.delete(llaveDe(despachoId, clave)));
}

/** Borra las que nadie tocó en 14 días, de cualquier envío. */
export async function soltarFotosViejas(ahora: number): Promise<void> {
  const todas = (await conAlmacen<FotoGuardadaDelConteo[]>("readonly", (s) => s.getAll() as IDBRequest<FotoGuardadaDelConteo[]>)) ?? [];
  const viejas = todas.filter((g) => fotoGuardadaVieja(g, ahora));
  if (viejas.length) await conAlmacen("readwrite", (s) => viejas.forEach((g) => s.delete(g.llave)));
}
