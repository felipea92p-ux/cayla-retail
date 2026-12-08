// «Devolver al Taller» (ADR-0738, corte 7c; Felipe 2026-12-08): una tienda le devuelve al Taller lo que no vende, hasta 90 días desde que le llegó.
// Lo a prueba vuelve primero (solo se libera) y lo pagado deshace la venta del Taller; después de 90 días no se devuelve. Las reglas viven en la
// base (`devolver_al_taller`, `fn_por_devolver_al_taller`); aquí solo se lee lo que la base dice y se arma lo que se le manda.

import { prendaDicha } from "./lista-dicha";

/** La pantalla, dentro de Traslados (su módulo y su layout). */
export const RUTA_DEVOLVER_AL_TALLER = "/inventario/traslados/devolver";
export const RPC_POR_DEVOLVER_AL_TALLER = "fn_por_devolver_al_taller";
export const RPC_DEVOLVER_AL_TALLER = "devolver_al_taller";

/** Una prenda que la tienda puede devolver hoy. */
export type PorDevolver = {
  varianteId: string;
  productoId: string;
  referencia: string;
  talla: string | null;
  color: string | null;
  colorHex: string | null;
  taller: string;
  /** Lo que hay en el almacén de la tienda (de ahí sale toda caja). */
  almacen: number;
  /** Lo que se puede devolver hoy: lo menor entre el almacén y lo que llegó del Taller en los últimos 90 días y sigue por volver. */
  puede: number;
  /** De eso, cuánto está a prueba (vuelve primero y solo se libera). */
  aPrueba: number;
  /** El último día en que se pueden devolver las primeras que vencen (AAAA-MM-DD), y cuántas son. */
  vence: string;
  vencen: number;
};

/** Lo que responde la base, o `null` si no tiene la forma esperada (quien la pide dice «no se pudo leer»). */
export function leerPorDevolver(crudo: unknown): PorDevolver[] | null {
  if (!Array.isArray(crudo)) return null;
  return (crudo as Record<string, unknown>[]).map((x) => ({
    varianteId: String(x.variante_id),
    productoId: String(x.producto_id),
    referencia: String(x.referencia ?? ""),
    talla: (x.talla as string | null) ?? null,
    color: (x.color as string | null) ?? null,
    colorHex: (x.color_hex as string | null) ?? null,
    taller: String(x.taller ?? "El Taller"),
    almacen: Number(x.almacen) || 0,
    puede: Number(x.puede) || 0,
    aPrueba: Number(x.a_prueba) || 0,
    vence: String(x.vence ?? ""),
    vencen: Number(x.vencen) || 0,
  }));
}

/** Cómo se nombra una prenda en la lista: la pieza única de la casa («Blusa Aurora, rojo, talla M»; ADR-0716). */
export function nombreDePrenda(p: Pick<PorDevolver, "referencia" | "talla" | "color">): string {
  return prendaDicha({ nombre: p.referencia, color: p.color, talla: p.talla });
}

/** Lo que dice cada prenda debajo de su nombre, sin cifras de dinero: cuántas se pueden y hasta cuándo las primeras. */
export function detalleDePrenda(p: PorDevolver, diaMes: (iso: string) => string): string {
  const cuantas = p.puede === 1 ? "Puedes devolver 1" : `Puedes devolver ${p.puede}`;
  const vencen = p.vencen >= p.puede ? `hasta el ${diaMes(p.vence)}` : `${p.vencen} hasta el ${diaMes(p.vence)}`;
  return `${cuantas}, ${vencen}`;
}

/** Las líneas que viajan a `devolver_al_taller`: solo las que tienen una cantidad entera mayor que cero. */
export function lineasParaDevolver(cantidades: Record<string, string>): { variante_id: string; cantidad: number }[] {
  return Object.entries(cantidades)
    .map(([varianteId, texto]) => ({ variante_id: varianteId, cantidad: Number(texto) }))
    .filter((l) => Number.isInteger(l.cantidad) && l.cantidad > 0);
}

/** Lo que está mal en lo escrito, en palabras, o `null`: más de lo que se puede, o algo que no es un número entero. */
export function problemaDeCantidades(cantidades: Record<string, string>, lista: readonly PorDevolver[]): string | null {
  for (const p of lista) {
    const texto = (cantidades[p.varianteId] ?? "").trim();
    if (texto === "") continue;
    const n = Number(texto);
    if (!Number.isInteger(n) || n < 0) return `En ${nombreDePrenda(p)} escribe un número entero.`;
    if (n > p.puede) return `De ${nombreDePrenda(p)} puedes devolver ${p.puede}, no ${n}.`;
  }
  return null;
}

/** El botón: cuántas prendas se devuelven. */
export function textoDevolver(total: number): string {
  if (total <= 0) return "Devolver al Taller";
  return total === 1 ? "Devolver 1 prenda" : `Devolver ${total} prendas`;
}

/** A dónde puede ir una caja común: a cualquier otra sede, salvo que una tienda no le manda al Taller (eso es «Devolver al Taller»). */
export function destinosDeUnaCaja<T extends { id: string; tipo?: string | null }>(ubicaciones: readonly T[], origen: { id: string; tipo?: string | null }): T[] {
  const desdeTienda = origen.tipo !== "taller";
  return ubicaciones.filter((u) => u.id !== origen.id && !(desdeTienda && u.tipo === "taller"));
}

/** Las prendas de un mismo modelo, juntas: la tienda devuelve un modelo por caja, como el Taller le ofrece un modelo por oferta. */
export type ModeloPorDevolver = {
  productoId: string;
  referencia: string;
  taller: string;
  prendas: PorDevolver[];
  puede: number;
  aPrueba: number;
  /** El primer día en que vence algo de este modelo. */
  vence: string;
};

export function modelosPorDevolver(lista: readonly PorDevolver[]): ModeloPorDevolver[] {
  const porModelo = new Map<string, ModeloPorDevolver>();
  for (const p of lista) {
    const m = porModelo.get(p.productoId) ?? { productoId: p.productoId, referencia: p.referencia, taller: p.taller, prendas: [], puede: 0, aPrueba: 0, vence: p.vence };
    m.prendas.push(p);
    m.puede += p.puede;
    m.aPrueba += p.aPrueba;
    if (p.vence < m.vence) m.vence = p.vence;
    porModelo.set(p.productoId, m);
  }
  return [...porModelo.values()].sort((a, b) => a.vence.localeCompare(b.vence) || a.referencia.localeCompare(b.referencia, "es"));
}

/** Un intento de devolver: su marca (el token que frena el doble pedido) y la llegada de la caja (mañana), creadas JUNTAS. La base compara la
 *  llegada al reconocer un intento repetido: si un reintento la recalculara, lo tomaría por otro pedido con la misma marca (`token_reusado`),
 *  aunque la caja ya se haya creado (`/chaos`, RS-03, 2026-12-08). Se renuevan juntas, solo cuando el intento anterior no llegó a la base. */
export function intentoDeDevolucion(ahora: Date = new Date(), marca: () => string = () => crypto.randomUUID()): { token: string; llegada: string } {
  return { token: marca(), llegada: new Date(ahora.getTime() + 24 * 60 * 60 * 1000).toISOString() };
}
