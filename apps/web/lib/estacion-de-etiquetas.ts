/**
 * La estación de etiquetas del almacén (2026-12-21, migración `20261221215000_cola_de_etiquetas.sql`): la computadora que imprime en la
 * Brother sin cuadro saca sola las tandas que el celular pidió con «Imprimir en el almacén» (`lib/etiquetas-en-el-almacen.ts`).
 *
 * Solo trabaja donde se imprime sin cuadro, como la estación de la caja (`lib/estacion-de-impresion.ts`): la ventana marcada como de
 * etiquetas (Windows con `--kiosk-printing`, abierta una vez con `?ventana=etiquetas`, ADR-0670) o la Mac cuyo ayudante ve la Brother
 * (ADR-0304). En cualquier otro equipo el cuadro de impresión se abriría solo cada vez. Nace encendida; lo que alguien apagó a mano
 * sigue apagado. La regla es pura; la estación solo la obedece.
 */
import { preferenciaLocal } from "./preferencia-local";
import type { Ventana } from "./ventana-de-impresion";

const VALORES = ["si", "no"] as const;

/** ¿Este equipo imprime las etiquetas que se piden desde el piso? Es del equipo y nace encendida: solo trabaja donde imprime sin cuadro. */
export const estacionDeEtiquetas = preferenciaLocal<(typeof VALORES)[number]>("cayla-estacion-de-etiquetas", VALORES, "si");

/** Cada cuánto la estación mira la cola. No hay tiempo real para esta tabla: una pregunta chica cada 5 s, solo en la computadora del almacén. */
export const REVISAR_ETIQUETAS_CADA_MS = 5000;

/** La estación imprime sin cuadro: en la ventana de etiquetas (Windows) o en la Mac cuyo ayudante ve la Brother. */
export function estacionDeEtiquetasActiva(ventana: Ventana, estacion: (typeof VALORES)[number], brotherPorAyudante = false): boolean {
  return (ventana === "etiquetas" || brotherPorAyudante) && estacion === "si";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Lo que la cola guardó (`{"<variante_id>": n}`) como el `?unidades=` que entiende `/api/etiquetas-de-precio/tanda`: «id:n,id:n». La base
 * ya lo validó, pero se vuelve a mirar: una prenda que no es un id o una cantidad que no es un entero de 1 a 999 no viaja.
 */
export function unidadesComoParametro(unidades: unknown): string {
  if (!unidades || typeof unidades !== "object" || Array.isArray(unidades)) return "";
  return Object.entries(unidades as Record<string, unknown>)
    .filter(([id, n]) => UUID.test(id) && Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 999)
    .map(([id, n]) => `${id}:${n}`)
    .join(",");
}

/** Lo que dice la insignia de la estación, abajo al centro de la pantalla del almacén. */
export function textoDeLaEstacion(pendientes: number, sinCola: boolean): string {
  if (sinCola) return "Etiquetas: sin conexión con la cola";
  if (pendientes > 0) return pendientes === 1 ? "Etiquetas: 1 tanda por imprimir" : `Etiquetas: ${pendientes} tandas por imprimir`;
  return "Imprime las etiquetas del piso";
}
