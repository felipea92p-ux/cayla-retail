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

// ---------------------------------------------------------------------------------------------------------------------------------
// «Completar el costo» (ADR-0734, actividad 5a-2, decisiones 49 a 51). Cuando el Taller sabe cuánta tela usó una orden que entró con costo
// estimado: la base valora la tela por sus lotes (`fn_completar_costo_vista_previa`), y `completar_costo_de_la_orden` la descuenta, deja el costo
// real y manda la diferencia al Taller ese mes. Esto lee lo que dice la base, valida lo escrito y dice la diferencia; no calcula ningún costo.

export const RPC_COSTO_POR_COMPLETAR = "fn_costo_por_completar_de_la_orden";
export const RPC_COMPLETAR_VISTA_PREVIA = "fn_completar_costo_vista_previa";
export const RPC_COMPLETAR_COSTO = "completar_costo_de_la_orden";

export type TelaDelEstante = { insumoId: string; nombre: string; saldo: number };
/** Lo que dice la base de una orden que entró con costo estimado (si ya se completó, su costo real y la diferencia). */
export type CostoPorCompletar = {
  porCompletar: boolean;
  costoPorPrenda: number;
  base: BaseDelEstimado;
  buenas: number;
  telas: TelaDelEstante[];
  costoRealPorPrenda: number | null;
  diferencia: number | null;
};

/** La respuesta de `fn_costo_por_completar_de_la_orden`; `null` si la orden no entró con costo estimado (o no se entiende). */
export function leerCostoPorCompletar(respuesta: unknown): CostoPorCompletar | null {
  if (!respuesta || typeof respuesta !== "object") return null;
  const r = respuesta as Record<string, unknown>;
  const costoPorPrenda = numero(r.costo_por_prenda);
  const buenas = numero(r.buenas);
  const base = BASES.find((b) => b === r.base) ?? null;
  if (costoPorPrenda === null || buenas === null || buenas <= 0 || base === null) return null;
  const telas = (Array.isArray(r.telas) ? r.telas : []).flatMap((t) => {
    const x = (t ?? {}) as Record<string, unknown>;
    const saldo = numero(x.saldo);
    return typeof x.insumo_id === "string" && typeof x.nombre === "string" && saldo !== null ? [{ insumoId: x.insumo_id, nombre: x.nombre, saldo }] : [];
  });
  return { porCompletar: r.por_completar === true, costoPorPrenda, base, buenas, telas, costoRealPorPrenda: numero(r.costo_real_por_prenda), diferencia: numero(r.diferencia) };
}

/** Una línea de la hoja: qué tela y cuántos metros (como se escribieron). */
export type LineaDeTela = { clave: string; insumoId: string; metros: string };

/** Los metros escritos, o `null` si todavía no son un número válido (mayor que cero, hasta tres decimales; la coma vale como punto). */
export function metrosEscritos(texto: string): number | null {
  const limpio = texto.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,3})?$/.test(limpio)) return null;
  const n = Number(limpio);
  return n > 0 ? n : null;
}

/** Lo que está mal en los metros de una línea, para su campo; `null` si está bien o todavía vacío. */
export function problemaDeMetros(texto: string, saldo: number | null): string | null {
  if (texto.trim() === "") return null;
  const n = metrosEscritos(texto);
  if (n === null) return "Escribe los metros con hasta tres decimales.";
  if (saldo !== null && n > saldo) return `En el estante hay ${saldo.toLocaleString("es-PE", { maximumFractionDigits: 3 })} m.`;
  return null;
}

/** Las líneas listas para mandar a la base: con tela y metros válidos. */
export function telasParaCompletar(lineas: readonly LineaDeTela[]): { insumo_id: string; usado: string }[] {
  return lineas.flatMap((l) => {
    const n = metrosEscritos(l.metros);
    return l.insumoId !== "" && n !== null ? [{ insumo_id: l.insumoId, usado: String(n) }] : [];
  });
}

/** Lo que falta para poder completar (lo mismo que rechaza la base): al menos una tela con sus metros, ninguna repetida ni de más. */
export function problemasDeCompletar(lineas: readonly LineaDeTela[], telas: readonly TelaDelEstante[]): string[] {
  const saldoDe = (id: string) => telas.find((t) => t.insumoId === id)?.saldo ?? null;
  const problemas: string[] = [];
  if (telasParaCompletar(lineas).length === 0) problemas.push("Elige la tela que se usó y escribe cuántos metros.");
  const elegidas = lineas.map((l) => l.insumoId).filter((id) => id !== "");
  if (new Set(elegidas).size !== elegidas.length) problemas.push("Cada tela va una sola vez: suma sus metros en una línea.");
  for (const l of lineas) {
    const p = problemaDeMetros(l.metros, l.insumoId === "" ? null : saldoDe(l.insumoId));
    if (p) problemas.push(p);
  }
  return problemas;
}

/** Lo que valora la base con lo escrito. */
export type VistaPreviaDelCosto = { tela: number; costoRealPorPrenda: number; diferencia: number; noAlcanza: string[] };
export function leerVistaPrevia(respuesta: unknown): VistaPreviaDelCosto | null {
  if (!respuesta || typeof respuesta !== "object") return null;
  const r = respuesta as Record<string, unknown>;
  const tela = numero(r.tela);
  const costoRealPorPrenda = numero(r.costo_real_por_prenda);
  const diferencia = numero(r.diferencia);
  if (r.por_completar !== true || tela === null || costoRealPorPrenda === null || diferencia === null) return null;
  return { tela, costoRealPorPrenda, diferencia, noAlcanza: Array.isArray(r.no_alcanza) ? r.no_alcanza.filter((x): x is string => typeof x === "string") : [] };
}

/** Qué pasa con la diferencia, en una línea: «S/ 530.00 más: van al costo del Taller en diciembre.». */
export function textoDiferencia(diferencia: number, mes: string): string {
  if (diferencia === 0) return "Igual que lo estimado: el Taller no cambia.";
  if (diferencia > 0) return `${soles(diferencia)} más: van al costo del Taller en ${mes}.`;
  return `${soles(-diferencia)} menos: bajan el costo del Taller en ${mes}.`;
}

/** Si la base frenó porque la diferencia cambió mientras se miraba, lo nuevo (de su `detail`). */
export function diferenciaQueCambio(error: { hint?: string | null; details?: string | null } | null | undefined): { diferencia: number; costoRealPorPrenda: number } | null {
  if (!error || error.hint !== "costo_completar_cambio" || !error.details) return null;
  try {
    const d = JSON.parse(error.details) as Record<string, unknown>;
    const diferencia = numero(d.diferencia);
    const costoRealPorPrenda = numero(d.costo_real_por_prenda);
    return diferencia !== null && costoRealPorPrenda !== null ? { diferencia, costoRealPorPrenda } : null;
  } catch {
    // relleno-a-proposito: un detalle que no se entiende deja la cifra de antes; el mensaje de la base igual se muestra y la vista previa se vuelve a pedir.
    return null;
  }
}
