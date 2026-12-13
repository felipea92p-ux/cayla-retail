// «Anotar por otra persona» (ADR-0741): un Propietario entra en Mis compras de alguien y lo que guarda queda a nombre de esa
// persona, con constancia de quién lo tecleó. La base decide (`retail.fn_por_cuenta_de`, y solo en las funciones de Mis compras);
// aquí vive lo que la web necesita para pedirlo: la cookie que recuerda a quién se está mirando y el encabezado que viaja.

import type { Persona } from "./propietarios-reglas";

/** La cookie que recuerda por quién se anota. La ven las páginas de Mis compras (`path=/compras`). */
export const COOKIE_POR_OTRA = "cayla_por_otra_persona";
/** Dos horas: pasado ese rato, Mis compras vuelve a mostrar lo propio sin que nadie tenga que acordarse de salir. */
export const DURACION_POR_OTRA_S = 2 * 60 * 60;
/** El encabezado que lee la base. */
export const ENCABEZADO_POR_CUENTA = "x-por-cuenta-de";

export const RPC_POR_QUIEN = "fn_por_quien_anotar";
export const RPC_ANOTACIONES = "fn_anotaciones_por_otra_persona";
export const RPC_ANOTAR_PLATA_POR_OTRA = "anotar_plata_por_otra_persona";

/** Lo que se recuerda: quién anota y por quién. Así otra cuenta en la misma computadora no hereda el modo. */
export function valorPorOtra(yo: string, personaId: string): string {
  return `${yo}:${personaId}`;
}

/** Por quién anotaba `yo`, leído de lo recordado; `null` si no hay nada o es de otra cuenta. */
export function leerValorPorOtra(valor: string | null | undefined, yo: string | null): string | null {
  if (!valor || !yo) return null;
  const [de, por] = valor.split(":");
  return de === yo && por ? por : null;
}

/** El texto de `document.cookie` para entrar (o salir, con `null`) del modo. */
export function cookiePorOtra(yo: string, personaId: string | null): string {
  const valor = personaId === null ? "" : valorPorOtra(yo, personaId);
  const dura = personaId === null ? 0 : DURACION_POR_OTRA_S;
  return `${COOKIE_POR_OTRA}=${valor}; path=/compras; max-age=${dura}; samesite=lax`;
}

/**
 * La pestaña anotaba por `recordada` y la página volvió con otra persona (o con ninguna): pasaron las dos horas, se cambió en otra
 * pestaña o ya no se le puede anotar. Devuelve esa persona para avisar antes de dejar guardar nada; `null` si todo cuadra.
 */
export function personaPerdida(recordada: string | null, actual: string | null): string | null {
  return recordada && recordada !== actual ? recordada : null;
}

/** Lo que devuelve `fn_por_quien_anotar`. `null` si quien mira no es Propietario o la respuesta no tiene la forma esperada. */
export function leerPorQuien(v: unknown): Persona[] | null {
  if (!Array.isArray(v)) return null;
  const salida: Persona[] = [];
  for (const x of v) {
    const f = x as { persona_id?: unknown; nombre?: unknown } | null;
    if (!f || typeof f.persona_id !== "string" || typeof f.nombre !== "string" || f.persona_id === "" || f.nombre === "") return null;
    salida.push({ personaId: f.persona_id, nombre: f.nombre });
  }
  return salida;
}

/** La persona elegida: la de la cookie de `yo`, solo si sigue en la lista de por quién se puede anotar. */
export function personaElegida(cookie: string | null | undefined, candidatos: readonly Persona[] | null, yo: string | null): Persona | null {
  const por = leerValorPorOtra(cookie, yo);
  if (!por || !candidatos) return null;
  return candidatos.find((c) => c.personaId === por) ?? null;
}

/** «Catherine» de «Catherine Ramos Díaz». */
export function primerNombreDe(nombre: string): string {
  return nombre.trim().split(/\s+/)[0] ?? nombre;
}

/** «Queda como de Catherine, anotado por ti.» — para las hojas que guardan. `null` en lo propio. */
export function quedaComoDe(por: Persona | null): string | null {
  return por ? `Queda como de ${primerNombreDe(por.nombre)}, anotado por ti.` : null;
}

/** `fn_anotaciones_por_otra_persona`: fila → quién la anotó. Lo ilegible se descarta (la marca es un dato de más, no la fila). */
export function leerAnotaciones(v: unknown): Map<string, string> {
  const salida = new Map<string, string>();
  if (!v || typeof v !== "object" || Array.isArray(v)) return salida;
  for (const [fila, nombre] of Object.entries(v as Record<string, unknown>)) {
    if (typeof nombre === "string" && nombre.trim() !== "") salida.set(fila, nombre);
  }
  return salida;
}
