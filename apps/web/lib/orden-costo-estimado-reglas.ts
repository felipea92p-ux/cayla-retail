import { soles } from "./compras-reglas";

// «Guardar con costo estimado» (ADR-0734, actividad 5a-1, decisiones 45 a 48). Sin React ni Supabase.
//
// EL PROBLEMA: una orden sin la tela anotada no podía entrar al almacén: su costo sale sin tela y solo un líder la dejaba pasar firmando un costo
// casi cero. Ahora la base estima el costo por prenda con lo que el Taller ya cosió (`fn_costo_estimado_de_la_orden`), la hoja lo muestra, y
// `cerrar_produccion_con_costo_estimado` la guarda a esa cifra y la deja «costo por completar».
//
// CONTRATO
//   PROMETE: leer la respuesta de la base sin inventar una cifra (sin estimado, `null`); decir de dónde sale el estimado en una línea; decir cuánto sale
//            la orden sin tela; y decidir cuándo la hoja ofrece el estimado: solo si la tela frena, nadie la dejó pasar sin tela, no es una muestra ni
//            una orden «ya estaban registradas», y la base trajo una cifra.
//   ASUME:   que la base calcula y comprueba la cifra: esto solo la muestra y la devuelve tal cual.
//   NO HACE: no calcula el estimado ni decide si la orden puede guardarse.

export const RPC_COSTO_ESTIMADO_DE_LA_ORDEN = "fn_costo_estimado_de_la_orden";
export const RPC_CERRAR_CON_COSTO_ESTIMADO = "cerrar_produccion_con_costo_estimado";

export type BaseDelEstimado = "modelo" | "categoria" | "taller";
export type CostoEstimado = { costo: number; base: BaseDelEstimado; ordenes: number; prendas: number };
/** Lo que dice la base: si a la orden le falta la tela y, si hay historia, cuánto saldría. */
export type LecturaDelEstimado = { haceFalta: boolean; estimado: CostoEstimado | null };

const BASES: readonly BaseDelEstimado[] = ["modelo", "categoria", "taller"];
const numero = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** La respuesta de `fn_costo_estimado_de_la_orden`. Algo que no se entiende se lee como «no hace falta»: la hoja sigue como antes. */
export function leerCostoEstimado(respuesta: unknown): LecturaDelEstimado {
  if (!respuesta || typeof respuesta !== "object") return { haceFalta: false, estimado: null };
  const r = respuesta as Record<string, unknown>;
  const haceFalta = r.hace_falta === true;
  const costo = numero(r.costo);
  const ordenes = numero(r.ordenes);
  const prendas = numero(r.prendas);
  const base = BASES.find((b) => b === r.base) ?? null;
  if (!haceFalta || costo === null || costo <= 0 || base === null || ordenes === null || prendas === null) return { haceFalta, estimado: null };
  return { haceFalta, estimado: { costo, base, ordenes, prendas } };
}

/** De dónde sale el estimado, en una línea: «Promedio de 4 órdenes del Taller». */
export function deDondeSaleElEstimado(e: CostoEstimado): string {
  const ordenes = e.ordenes === 1 ? "1 orden" : `${e.ordenes} órdenes`;
  if (e.base === "modelo") return `Promedio de ${ordenes} de este modelo`;
  if (e.base === "categoria") return `Promedio de ${ordenes} de su categoría`;
  return `Promedio de ${ordenes} del Taller`;
}

/** Cuánto sale la orden sin su tela: «Esta orden no tiene la tela anotada: su costo sale en S/ 0.00.». */
export function textoCostoSinTela(costoPorPrenda: number | null, salida: "anotar" | "declarar"): string {
  const que = salida === "declarar" ? "Esta orden no declaró su tela" : "Esta orden no tiene la tela anotada";
  if (costoPorPrenda === null) return `${que}: su costo saldría sin tela.`;
  return `${que}: su costo sale en ${soles(costoPorPrenda)} por prenda.`;
}

export const TEXTO_COSTO_POR_COMPLETAR = "Queda «costo por completar» hasta que se anote la tela.";

/** La hoja ofrece el estimado en vez del freno de la tela. */
export function usaElEstimado(e: { frenaLaTela: boolean; permisoSinTela: boolean; esMuestra: boolean; yaEstaba: boolean; estimado: CostoEstimado | null }): boolean {
  return e.frenaLaTela && !e.permisoSinTela && !e.esMuestra && !e.yaEstaba && e.estimado !== null;
}

/** Si la base frenó porque el estimado cambió mientras se miraba, la cifra nueva (de su `detail`). */
export function estimadoQueCambio(error: { hint?: string | null; details?: string | null } | null | undefined): { costo: number; base: BaseDelEstimado } | null {
  if (!error || error.hint !== "costo_estimado_cambio" || !error.details) return null;
  try {
    const d = JSON.parse(error.details) as Record<string, unknown>;
    const costo = numero(d.costo);
    const base = BASES.find((b) => b === d.base) ?? null;
    return costo !== null && costo > 0 && base !== null ? { costo, base } : null;
  } catch {
    // relleno-a-proposito: un detalle que no se entiende deja la hoja con la cifra de antes; el mensaje de la base igual se muestra.
    return null;
  }
}
