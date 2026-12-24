/**
 * «Bajar en tandas» sin salir de la cámara de Existencias (Felipe 2026-12-23): las reglas puras, sin React y sin navegador.
 *
 * EL PROBLEMA. Al tocar «Bajar en tandas» la cámara se cerraba, cargaba Bajar al piso y se abría OTRA cámara: con la prenda en la
 * mano, eso es esperar para volver a donde ya estabas. Ahora la misma cámara sigue leyendo y arma la tanda; «Listo» lleva a Bajar
 * al piso con lo escaneado ya en la lista. Lo único que toca la base sigue siendo «Confirmar» de esa pantalla.
 *
 * CÓMO VIAJA. La tanda es el MISMO borrador del aparato que usa Bajar al piso (`claveDeBorrador`): se escribe en cada lectura, así
 * que si se cierra la cámara o se apaga el celular no se pierde, y no hay dos listas que cuadrar. `?tanda=1` le dice a Bajar que
 * ese borrador lo acaba de armar la persona: lo sigue sin preguntar «¿sigues con ella?».
 */

import {
  formatearHoraLima,
  leerBorrador,
  leerCodigo,
  type BorradorDeBajada,
  type Lectura,
  type LineaBajada,
  type PrendaBajable,
} from "./bajada-reglas";
import { decidirLectura, type EstadoRepetida } from "./lectura-repetida";

export const RUTA_BAJAR = "/inventario/bajar";

/** Bajar al piso siguiendo la tanda recién escaneada. `enMano`: la prenda con el almacén en 0 que falta resolver allá. */
export function hrefDeTanda(enMano?: string): string {
  const q = new URLSearchParams({ tanda: "1" });
  if (enMano) q.set("en_mano", enMano);
  return `${RUTA_BAJAR}?${q}`;
}

/** Con qué lista arranca la cámara: vacía, la que quedó a medias, o ninguna (una enviada sin respuesta se comprueba primero). */
export type ComienzoDeTanda =
  | { tipo: "nueva" }
  | { tipo: "sigue"; borrador: BorradorDeBajada }
  | { tipo: "por_comprobar"; enviadoEn: string };

export function comienzoDeTanda(texto: string | null, ahora: Date, prendas: readonly PrendaBajable[]): ComienzoDeTanda {
  const b = leerBorrador(texto, ahora, prendas);
  if (!b) return { tipo: "nueva" };
  return b.enviadoEn ? { tipo: "por_comprobar", enviadoEn: b.enviadoEn } : { tipo: "sigue", borrador: b };
}

/** Qué hace la cámara con una lectura: la de Bajar al piso, más «ya está en la lista, ¿sumar otra?» (ADR-0562). */
export type PasoDeTanda =
  | { tipo: "lectura"; lectura: Lectura }
  | { tipo: "pregunta"; prenda: PrendaBajable; repetida: EstadoRepetida }
  | { tipo: "ignorada"; prenda: PrendaBajable; repetida: EstadoRepetida };

export function leerEnTanda(codigo: string, prendas: readonly PrendaBajable[], lineas: readonly LineaBajada[], repetida: EstadoRepetida): PasoDeTanda {
  const lectura = leerCodigo(codigo, prendas, lineas);
  if (!("prenda" in lectura)) return { tipo: "lectura", lectura };
  const { prenda } = lectura;
  const lleva = lineas.find((l) => l.varianteId === prenda.varianteId)?.cantidad ?? 0;
  const decision = decidirLectura(prenda.varianteId, lleva, lectura.tipo === "suma", repetida);
  if (decision.tipo === "sigue") return { tipo: "lectura", lectura };
  return { tipo: decision.tipo === "ignora" ? "ignorada" : "pregunta", prenda, repetida: { ...repetida, pregunta: decision.pregunta } };
}

const prendasDichas = (n: number) => `${n} ${n === 1 ? "prenda" : "prendas"}`;

/** El botón que termina: cuántas van se lee ahí mismo. */
export function textoDeListo(prendas: number): string {
  return prendas === 0 ? "Listo" : `Listo, ${prendasDichas(prendas)}`;
}

/** La tanda que quedó a medias, dicha antes de la primera lectura. */
export function textoDeTandaRetomada(b: BorradorDeBajada): string {
  return `Sigues la tanda de las ${formatearHoraLima(b.creadoEn)}, con ${prendasDichas(b.lineas.reduce((n, l) => n + l.cantidad, 0))}.`;
}

export function textoDeTandaPorComprobar(enviadoEn: string): string {
  return `La tanda de las ${formatearHoraLima(enviadoEn)} quedó sin respuesta. Compruébala primero.`;
}

/** Por qué una lectura no sumó, en una línea: en la cámara se lee de reojo. El detalle largo vive en Bajar al piso. */
export function textoDeNoSumo(l: Lectura, sede: string): string {
  switch (l.tipo) {
    case "desconocido":
      return `No encuentro «${l.codigo}» en ${sede}.`;
    case "sin_almacen":
      return "El almacén está en 0. ¿La tienes en la mano?";
    case "todo_apartado":
      return "Está apartada para un cliente: no se baja.";
    case "tope":
      return l.disponible === 1 ? "Solo hay 1 en el almacén y ya la tienes." : `Solo hay ${l.disponible} en el almacén y ya las tienes.`;
    case "vacio":
    case "suma":
      return "";
  }
}
