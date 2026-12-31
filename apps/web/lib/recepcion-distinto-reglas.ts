// «Distinto por color o talla» (ADR-0781): cuando no todas las de una prenda cuestan o se venden igual. Reglas puras, sin red.
//
// CONTRATO
//   PROMETE: arma las filas de la hoja (los colores o las tallas que de verdad salen), dice qué falta llenar, y reparte lo escrito en lo que pide la base:
//            un precio por combinación y UNA tanda por cada costo distinto.
//   ASUME:   que `variantes` son las de la prenda con su talla y su color, y que `salen` son las contadas que se van a llevar.
//   NO HACE: no guarda ni pregunta a la base si acepta un precio; tampoco promedia nada.
//
// Por qué una tanda por costo: `llevar_al_stock_ahora` recibe un solo costo por llamada y lo pone en todas las tallas que lleva. Dos costos son dos tandas, y
// cada una queda completa por sí sola: si la segunda no entra, lo que falta sigue contado y se vuelve a intentar.

import { leerCostoCierre, leerPrecioNuevo, type PrecioDeHoy, type PrecioEditado, type RangoDePrecio } from "./recepcion-conteo-reglas";
import type { VarianteRecepcion } from "./recepcion-envio-reglas";
import type { ResultadoDeSalida } from "./recepcion-salida-reglas";

export type ModoDistinto = "color" | "talla";
/** Lo escrito en una fila de la hoja, tal cual. */
export type ValorDeFila = { costo: string; precio: string };
export type Distinto = { modo: ModoDistinto; valores: Readonly<Record<string, ValorDeFila>> };
export type FilaDistinta = { clave: string; nombre: string; hex: string | null; varianteIds: string[] };
export type AlcanceDePrecio = "todas" | "sede";

type DeLaPrenda = Pick<VarianteRecepcion, "id" | "tallaId" | "talla" | "colorCodigo" | "color">;
const VACIO: ValorDeFila = { costo: "", precio: "" };

/**
 * Una fila por color o por talla, en el orden del tablero. Solo lo que sale: pedir el costo de un color del que no llegó ninguna frenaría por nada. Con nada
 * contado todavía, las del tablero.
 */
export function filasDistintas(
  modo: ModoDistinto,
  variantes: readonly DeLaPrenda[],
  salen: readonly { varianteId: string; cantidad: number }[],
  orden: { tallas: readonly string[]; colores: readonly string[] },
  hexDe: (codigo: string) => string | null,
): FilaDistinta[] {
  const contadas = new Set(salen.filter((v) => v.cantidad > 0).map((v) => v.varianteId));
  const delTablero = (v: DeLaPrenda) => orden.tallas.includes(v.tallaId ?? "") && orden.colores.includes(v.colorCodigo ?? "");
  const cuentan = variantes.filter((v) => (contadas.size > 0 ? contadas.has(v.id) : delTablero(v)));
  const filas = new Map<string, FilaDistinta>();
  for (const v of cuentan) {
    const eje = (modo === "color" ? v.colorCodigo : v.tallaId) ?? "";
    // Con su modo adelante: lo escrito por color y lo escrito por talla conviven sin pisarse.
    const clave = `${modo}:${eje}`;
    const nombre = (modo === "color" ? v.color : v.talla)?.trim() || (modo === "color" ? "Sin color" : "Única");
    const fila = filas.get(clave) ?? { clave, nombre, hex: modo === "color" && eje ? hexDe(eje) : null, varianteIds: [] };
    fila.varianteIds.push(v.id);
    filas.set(clave, fila);
  }
  const lista = (modo === "color" ? orden.colores : orden.tallas).map((eje) => `${modo}:${eje}`);
  const lugar = (f: FilaDistinta) => {
    const i = lista.indexOf(f.clave);
    return i < 0 ? lista.length : i;
  };
  return [...filas.values()].sort((a, b) => lugar(a) - lugar(b));
}

export const valorDeFila = (d: Distinto, clave: string): ValorDeFila => d.valores[clave] ?? VACIO;

/** Una sola fila no puede ser distinta de nada: la prenda llegó en un color, o en una talla. */
export const puedeSerDistinto = (porColor: readonly FilaDistinta[], porTalla: readonly FilaDistinta[]): boolean => porColor.length > 1 || porTalla.length > 1;

/** Con qué se abre la hoja: lo que ya se había puesto o, la primera vez, el costo y el precio del pie en cada fila. */
export const abrirDistinto = (antes: Distinto | null, delPie: ValorDeFila, filas: Readonly<Record<ModoDistinto, readonly FilaDistinta[]>>): Distinto => {
  if (antes) return antes;
  const modo: ModoDistinto = filas.color.length > 1 ? "color" : "talla";
  return { modo, valores: Object.fromEntries([...filas.color, ...filas.talla].map((f) => [f.clave, delPie])) };
};

/** Qué está mal en una casilla. Un costo en cero tampoco pasa, como en el pie (`faltaDelCosto`). */
export function problemaDeCasilla(que: keyof ValorDeFila, texto: string): string | null {
  if (que === "precio") return leerPrecioNuevo(texto).problema;
  const { valor, problema } = leerCostoCierre(texto);
  return problema ?? (valor !== null && valor <= 0 ? "El costo tiene que ser mayor que cero" : null);
}
const casillaLista = (que: keyof ValorDeFila, texto: string) => texto.trim() !== "" && problemaDeCasilla(que, texto) === null;

/** Cuántas casillas faltan o están mal: el botón dice «Falta llenar 3». */
export const casillasPorLlenar = (filas: readonly FilaDistinta[], d: Distinto): number =>
  filas.reduce((a, f) => a + (["costo", "precio"] as const).filter((q) => !casillaLista(q, valorDeFila(d, f.clave)[q])).length, 0);

/** La primera fila a la que le falta su costo o su precio: el pie la nombra. */
export const filaSinSuDato = (que: keyof ValorDeFila, filas: readonly FilaDistinta[], d: Distinto): FilaDistinta | null => filas.find((f) => !casillaLista(que, valorDeFila(d, f.clave)[que])) ?? null;

/** Lo que se guarda de la hoja: solo las filas del modo elegido. */
export const guardarDistinto = (filas: readonly FilaDistinta[], d: Distinto): Distinto => ({ modo: d.modo, valores: Object.fromEntries(filas.map((f) => [f.clave, valorDeFila(d, f.clave)])) });

/** Lo que sale, en una tanda por cada costo distinto y en el orden de las filas. Lo que no tiene costo no sale: se dice antes (`filaSinSuDato`). */
export function tandasPorCosto<V extends { varianteId: string; cantidad: number }>(filas: readonly FilaDistinta[], d: Distinto, salen: readonly V[]): { costo: number; filas: FilaDistinta[]; variantes: V[] }[] {
  const tandas = new Map<number, { costo: number; filas: FilaDistinta[]; variantes: V[] }>();
  for (const f of filas) {
    const costo = leerCostoCierre(valorDeFila(d, f.clave).costo).valor;
    const suyas = salen.filter((v) => v.cantidad > 0 && f.varianteIds.includes(v.varianteId));
    if (costo === null || suyas.length === 0) continue;
    const t = tandas.get(costo) ?? { costo, filas: [], variantes: [] };
    t.filas.push(f);
    t.variantes.push(...suyas);
    tandas.set(costo, t);
  }
  return [...tandas.values()];
}

/** El precio escrito de cada combinación que sale. */
export function preciosDistintos(filas: readonly FilaDistinta[], d: Distinto, salen: readonly { varianteId: string; cantidad: number }[]): Record<string, number> {
  const contadas = new Set(salen.filter((v) => v.cantidad > 0).map((v) => v.varianteId));
  const r: Record<string, number> = {};
  for (const f of filas) {
    const precio = leerPrecioNuevo(valorDeFila(d, f.clave).precio).valor;
    if (precio === null) continue;
    for (const id of f.varianteIds) if (contadas.size === 0 || contadas.has(id)) r[id] = precio;
  }
  return r;
}

/** ¿Alguno de esos precios cambia lo que hoy se cobra? Sin saber el de hoy se da por cambiado: la base decide. */
export const cambiaAlgunPrecio = (precios: Readonly<Record<string, number>>, hoy: Readonly<Record<string, PrecioDeHoy>> | null, alcance: AlcanceDePrecio): boolean =>
  Object.entries(precios).some(([id, p]) => (alcance === "sede" ? hoy?.[id]?.sede : hoy?.[id]?.general) !== p);

/** Lo que hoy se cobra por una fila, si todas las suyas valen lo mismo. */
export function hoyDeLaFila(f: FilaDistinta, hoy: Readonly<Record<string, PrecioDeHoy>> | null, alcance: AlcanceDePrecio): number | null {
  const de = f.varianteIds.map((id) => (alcance === "sede" ? hoy?.[id]?.sede : hoy?.[id]?.general) ?? 0);
  return de.length > 0 && de[0] > 0 && de.every((p) => p === de[0]) ? de[0] : null;
}

/** De cuánto a cuánto va lo escrito: lo que muestra la caja del pie cuando no es un solo número. */
export function rangoDeLoEscrito(que: keyof ValorDeFila, filas: readonly FilaDistinta[], d: Distinto): RangoDePrecio | null {
  const n = filas.flatMap((f) => {
    const v = leerCostoCierre(valorDeFila(d, f.clave)[que]).valor;
    return v === null ? [] : [v];
  });
  return n.length > 0 ? { desde: Math.min(...n), hasta: Math.max(...n) } : null;
}

/** Cambia el costo de esas filas: «Usar S/ 44» cuando el escrito parece otro. */
export const conCostoEnFilas = (d: Distinto, claves: readonly string[], costo: string): Distinto => ({
  ...d,
  valores: { ...d.valores, ...Object.fromEntries(claves.map((k) => [k, { ...valorDeFila(d, k), costo }])) },
});

/**
 * El precio de hoy después de guardar los nuevos: cada combinación con el suyo, y de ahí el rango de la prenda. El general solo mueve el de la sede donde
 * la sede no tenía uno propio. Sin saber los de antes, el rango es el de lo guardado.
 */
export function conPreciosGuardados(e: PrecioEditado, precios: Readonly<Record<string, number>>, alcance: AlcanceDePrecio): PrecioEditado {
  const porVariante = { ...e.porVariante };
  for (const [id, p] of Object.entries(precios)) {
    const hoy = porVariante[id];
    if (hoy) porVariante[id] = alcance === "sede" ? { ...hoy, sede: p } : { general: p, sede: hoy.sede === hoy.general ? p : hoy.sede };
  }
  const rango = (n: readonly number[]): RangoDePrecio => ({ desde: Math.min(...n), hasta: Math.max(...n) });
  const guardados = Object.values(precios);
  if (guardados.length === 0) return e;
  const todos = Object.values(porVariante);
  const sede = todos.length > 0 ? rango(todos.map((p) => p.sede)) : rango(guardados);
  if (alcance === "sede") return { ...e, porVariante, actualSede: sede, rechazo: null };
  const general = todos.length > 0 ? rango(todos.map((p) => p.general)) : rango(guardados);
  return { ...e, porVariante, actual: general, ...(e.actualSede === undefined ? {} : { actualSede: todos.length > 0 ? sede : e.actualSede }), rechazo: null };
}

/** Las tandas que entraron de un solo «Llevar», contadas como una: es lo que se dice y lo que se etiqueta. */
export const unirSalidas = (r: readonly ResultadoDeSalida[]): ResultadoDeSalida => ({
  salidaId: r[r.length - 1].salidaId,
  unidades: r.reduce((a, x) => a + x.unidades, 0),
  lineas: r.flatMap((x) => x.lineas),
  repetido: r.every((x) => x.repetido),
  ...(r.some((x) => x.danadas) ? { danadas: r.reduce((a, x) => a + (x.danadas ?? 0), 0) } : {}),
  ...(r.length > 1 ? { tandas: r.length } : {}),
});
