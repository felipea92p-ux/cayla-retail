/**
 * «Imprimir en el almacén» (2026-12-21, migración `20261221215000_cola_de_etiquetas.sql`): el celular no puede imprimir en la Brother
 * (su Bluetooth es solo de las apps de Brother, y por Wi-Fi no sabe cortar el rollo de 62 mm cada 40,1 mm), así que manda la tanda a
 * la cola de su sede y la computadora del almacén, que ya imprime sin cuadro (ADR-0670), la saca sola.
 *
 * Lo que viaja es QUÉ imprimir —qué prendas, cuántas de cada una, «sin el descuento» y «con rótulo»—, nunca el precio: el almacén lo
 * vuelve a leer de la base al imprimir, con su sede.
 *
 * Es una preferencia de ESTE equipo, como «Imprimir en la caja» (`lib/imprimir-al-cobrar.ts`): arranca ENCENDIDA en el celular y la
 * tablet (el aparato sin mouse, `MQ_SIN_IMPRESORA`) y APAGADA en la computadora, que imprime donde está. Lo elegido a mano se respeta.
 * La regla es pura; la pantalla solo la obedece.
 */
import { MQ_SIN_IMPRESORA } from "./imprimir-al-cobrar";
import { preferenciaLocal } from "./preferencia-local";

const VALORES = ["si", "no"] as const;
export type SiNo = (typeof VALORES)[number];

/** Lo que la base acepta por prenda (`pedir_etiquetas`, y `MAX_POR_PRENDA` de la pantalla). */
export const MAX_POR_PRENDA_EN_EL_ALMACEN = 999;
/** Lo que la base acepta por tanda: un rollo DK-22205 rinde unas 700, así que 2000 de una vez es un error de dedo. */
export const MAX_POR_TANDA_EN_EL_ALMACEN = 2000;
/** Las prendas distintas de una tanda: la estación las vuelve a leer por la dirección (`?unidades=`), y 250 son unos 10 KB. */
export const MAX_PRENDAS_EN_EL_ALMACEN = 250;
/** Los rótulos distintos de una tanda (`pedir_rotulos`). */
export const MAX_ROTULOS_EN_EL_ALMACEN = 100;

/** Cómo arranca «Imprimir en el almacén» donde nadie lo tocó: encendido sin mouse (celular, tablet), apagado en la computadora. */
export function enElAlmacenDeFabrica(sinMouse: boolean): SiNo {
  return sinMouse ? "si" : "no";
}

/** La preferencia del equipo (`localStorage`). Úsala con `useSyncExternalStore(p.suscribir, p.leer, p.leerEnServidor)`. */
export const imprimirEnElAlmacen = preferenciaLocal<SiNo>("cayla-etiquetas-en-el-almacen", VALORES, "no", () =>
  enElAlmacenDeFabrica(window.matchMedia?.(MQ_SIN_IMPRESORA).matches === true),
);

/**
 * El interruptor se ve donde puede servir: en el aparato sin mouse (donde nace encendido) y donde alguien ya lo encendió (para poder
 * apagarlo). En la computadora de siempre no estorba: ahí se imprime donde se está.
 */
export function muestraElInterruptor(sinMouse: boolean, valor: SiNo): boolean {
  return sinMouse || valor === "si";
}

/**
 * La hoja que se imprimiría (una etiqueta por unidad, `expandir`) contada por prenda: lo que viaja a la base. Las cantidades se topan
 * como las topa la base, y una prenda que no lleva ninguna no viaja.
 */
export function unidadesDeLaHoja(hoja: readonly { varianteId: string }[]): Record<string, number> {
  const unidades: Record<string, number> = {};
  for (const e of hoja) unidades[e.varianteId] = Math.min(MAX_POR_PRENDA_EN_EL_ALMACEN, (unidades[e.varianteId] ?? 0) + 1);
  return unidades;
}

/** Cuántas etiquetas lleva la tanda (lo que la base va a sumar). */
export const totalDeUnidades = (unidades: Readonly<Record<string, number>>) => Object.values(unidades).reduce((a, n) => a + n, 0);

/** Por qué no se puede mandar esta tanda, en palabras; `null` si se puede. La base dice lo mismo, pero así no se gasta el viaje. */
export function frenoDelPedido(unidades: Readonly<Record<string, number>>): string | null {
  const total = totalDeUnidades(unidades);
  if (total === 0) return "No hay etiquetas que imprimir.";
  if (total > MAX_POR_TANDA_EN_EL_ALMACEN) return `Son ${total.toLocaleString("es-PE")} etiquetas: al almacén van hasta ${MAX_POR_TANDA_EN_EL_ALMACEN.toLocaleString("es-PE")} por vez.`;
  const prendas = Object.keys(unidades).length;
  if (prendas > MAX_PRENDAS_EN_EL_ALMACEN) return `Son ${prendas} prendas distintas: al almacén van hasta ${MAX_PRENDAS_EN_EL_ALMACEN} por vez.`;
  return null;
}

/** Cómo va una tanda pedida desde este equipo. */
export type FaseDelPedido = "mandando" | "en-cola" | "impresa" | "error";

/** Lo que se manda: etiquetas de precio (con o sin el rótulo de cada prenda) o rótulos de anaquel sueltos. */
export type PiezaDelAlmacen = "etiqueta" | "rotulo";

/** Lo que dice la pantalla de esa tanda: una frase corta y el tono de su insignia. */
export function caraDelPedido(fase: FaseDelPedido, total: number, pieza: PiezaDelAlmacen = "etiqueta"): { texto: string; tono: "pizarra" | "verde" | "ambar" } {
  const [una, varias, impresa, impresas] = pieza === "rotulo" ? ["rótulo", "rótulos", "impreso", "impresos"] : ["etiqueta", "etiquetas", "impresa", "impresas"];
  const cuantas = total === 1 ? `1 ${una}` : `${total.toLocaleString("es-PE")} ${varias}`;
  switch (fase) {
    case "mandando":
      return { texto: "Mandando al almacén", tono: "pizarra" };
    case "en-cola":
      return { texto: `${cuantas} en la cola del almacén`, tono: "pizarra" };
    case "impresa":
      return { texto: `${cuantas} ${total === 1 ? impresa : impresas} en el almacén`, tono: "verde" };
    case "error":
      return { texto: "No se pudo mandar al almacén", tono: "ambar" };
  }
}

/** Lo que responde la base (`fn_etiquetas_estado`) traducido a la fase de la pantalla. `null` (sin permiso, o borrada) sigue en la cola. */
export function faseDeLaBase(estado: unknown): FaseDelPedido {
  return estado === "impresa" ? "impresa" : "en-cola";
}

/**
 * Los rótulos que pide la pantalla de Rótulos, como viajan a la base (`pedir_rotulos`): cada uno por su clave con sus copias, los que
 * salen (al menos una copia), en el orden de la tira. Las copias se topan como las topa la pantalla (`MAX_COPIAS`, 20).
 */
export function rotulosDelPedido(rotulos: readonly { clave: string }[], copias: Readonly<Record<string, number>>): { clave: string; copias: number }[] {
  return rotulos.flatMap((r) => {
    const n = Math.min(20, Math.max(0, Math.trunc(copias[r.clave] ?? 0)));
    return n > 0 ? [{ clave: r.clave, copias: n }] : [];
  });
}

/** Por qué no se puede mandar esta tanda de rótulos, en palabras; `null` si se puede. */
export function frenoDeLosRotulos(pedidos: readonly { copias: number }[]): string | null {
  if (pedidos.length === 0) return "No hay rótulos que imprimir.";
  if (pedidos.length > MAX_ROTULOS_EN_EL_ALMACEN) return `Son ${pedidos.length} rótulos: al almacén van hasta ${MAX_ROTULOS_EN_EL_ALMACEN} por vez.`;
  return null;
}
