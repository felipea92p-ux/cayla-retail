// La prenda en la mesa de Recibir (ADR-0781): sus tallas, su costo y su precio en una sola vista, con un botón que la lleva al stock.
//
// CONTRATO
//   PROMETE: dice cuántas quedan contadas al escribir en una talla, qué suma cada toque, qué le falta a la prenda para entrar al stock (en el orden en
//            que se ve) y qué dice el botón.
//   ASUME:   `suma` son las prendas repartidas en sus tallas, buenas y dañadas juntas (`sumasDe(…).contado`).
//   NO HACE: no guarda ni habla con la base. Que lo repartido se pueda guardar lo dice `tallasListas`; que el costo o el precio estén bien,
//            `costo-y-precio-al-recibir`.
//
// Por qué la suma manda: contar y repartir eran dos vueltas a la misma pila (primero «12», después cuántas de cada talla). Tocando la talla se hace las
// dos. Un conteo viejo que solo tiene su número no se pierde: ese número queda hasta que las tallas lo alcancen.

import type { EstadoCombo } from "./responsable-reglas";
import { leerCantidad } from "./alta-producto";

/** Lo más que cabe en una talla: tres cifras, como su casilla. */
export const TOPE_POR_TALLA = 999;

/** Lo que suma cada toque. El −1 quita (en el celular, la talla no tiene su propio «−»). */
export const PASOS_DEL_TOQUE = [-1, 1, 6, 12] as const;

/**
 * Cuántas quedan contadas de la prenda cuando sus tallas pasan a sumar `suma`.
 *
 * `contadas` y `sumaAntes`: cómo estaba. Si se contó el número sin repartirlo (o se repartió una parte), el número queda hasta que las tallas lo pasen:
 * nadie dijo que llegaron menos. Si ya eran lo mismo, lo contado es lo que suman. `soloMover`: volvió de corregir la talla o el color, y ahí nada cambia
 * de cantidad.
 */
export function contadasAlRepartir({ contadas, sumaAntes, suma, soloMover = false }: { contadas: number; sumaAntes: number; suma: number; soloMover?: boolean }): number {
  if (soloMover) return contadas;
  return contadas > sumaAntes ? Math.max(contadas, suma) : suma;
}

/** Un toque en una talla: lo que queda escrito. En cero queda vacía, y lo que no era un número se cuenta como cero. */
export function alTocar(texto: string | undefined, paso: number): string {
  const n = Math.min(TOPE_POR_TALLA, Math.max(0, (leerCantidad(texto ?? "") ?? 0) + paso));
  return n === 0 ? "" : String(n);
}

/** Con más de cuatro tallas la foto grande le quita ancho al tablero: pasa a una chica junto al nombre. */
export const esDensa = (tallas: number): boolean => tallas > 4;

/** Cómo va lo contado contra lo que dijeron. `null`: no hay con qué comparar, o todavía no se cuenta. */
export function contraLoQueDijeron(contadas: number, dijeron: number | null): { cuadra: boolean; texto: string } | null {
  if (!dijeron || contadas === 0) return null;
  if (contadas === dijeron) return { cuadra: true, texto: "Cuadra" };
  const d = Math.abs(contadas - dijeron).toLocaleString("es-PE");
  return { cuadra: false, texto: contadas < dijeron ? `Faltan ${d}` : `Sobran ${d}` };
}

/** Lo que le falta a la prenda para entrar al stock, en el orden en que se ve. `null`: lista. */
export type FaltaDeLaPrenda = "tallas" | "danadas" | "costo" | "duda" | "precio" | null;

export function faltaDeLaPrenda(p: { sale: number; danadasPorDecir: boolean; costo: string | null; enDuda: boolean; precio: string | null }): FaltaDeLaPrenda {
  if (p.danadasPorDecir) return "danadas";
  if (p.sale === 0) return "tallas";
  if (p.enDuda) return "duda";
  if (p.costo !== null) return "costo";
  return p.precio !== null ? "precio" : null;
}

const DICE: Record<Exclude<FaltaDeLaPrenda, null>, string> = {
  tallas: "Cuenta las tallas",
  danadas: "Di si tienen arreglo",
  costo: "Falta el costo",
  duda: "Revisa el costo",
  precio: "Falta el precio",
};

/** Lo que dice el botón: lo que falta o, lista, cuántas entran. Las dañadas no entran a la venta: si son todas, se guardan aparte. */
export function textoDeLlevar(falta: FaltaDeLaPrenda, sale: number, danadas: number): string {
  if (falta) return DICE[falta];
  const buenas = sale - danadas;
  if (buenas <= 0) return `Guardar ${danadas.toLocaleString("es-PE")} ${danadas === 1 ? "dañada" : "dañadas"}`;
  return `Llevar ${buenas.toLocaleString("es-PE")} al stock`;
}

/** Los colores de la prenda que no salieron de esta caja: los primeros a la vista, con su foto, y cuántos más hay. */
export function otrosColores<T>(colores: readonly T[], visibles: ReadonlySet<string>, clave: (c: T) => string, tope = 5): { aLaVista: T[]; mas: number } {
  const fuera = colores.filter((c) => !visibles.has(clave(c)));
  return { aLaVista: fuera.slice(0, tope), mas: Math.max(0, fuera.length - tope) };
}

/** El título de la mesa: «Envío de hoy» o «Envío del 23 de diciembre», partido para que en angosto el mes quede en tres letras. */
export function tituloDelEnvio(fecha: string | null, hoy: string, diaLargo: (f: string) => string): { antes: string; resto: string } {
  if (!fecha) return { antes: "Envío", resto: "" };
  if (fecha === hoy) return { antes: "Envío de hoy", resto: "" };
  const m = /^(.*\s)(\p{L}{3})(\p{L}*)$/u.exec(diaLargo(fecha));
  return m ? { antes: `Envío del ${m[1]}${m[2]}`, resto: m[3] } : { antes: `Envío del ${diaLargo(fecha)}`, resto: "" };
}

/** El mismo título en una sola frase: el subtítulo de la hoja que cierra. */
export function tituloDicho(fecha: string | null, hoy: string, diaLargo: (f: string, hoy: string) => string): string {
  const { antes, resto } = tituloDelEnvio(fecha, hoy, (f) => diaLargo(f, hoy));
  return `${antes}${resto}`;
}

/** Nadie marcó entrada hoy, o no se pudo leer quién está de turno: no hay a quién elegir y nada se guarda. El aviso, con sus pasos, va arriba de las dos mitades. */
export const sinTurno = (estado: EstadoCombo): boolean => estado === "nadie" || estado === "sin_lectura";
