// «Precio sugerido» del Taller (ADR-0739, actividad 8d; ficha docs/milimetro/precio-del-taller.md, 2026-12-08). Las dos cifras con que se calcula el
// precio que el sistema le propone al Taller: cuántas prendas cose en un mes normal (su gasto fijo se reparte entre ellas) y el margen con que
// arranca. Lógica pura: leer lo que da la base, decir qué está mal escrito, la guía de foco y el aviso al guardar. La base lo vuelve a comprobar
// todo (`guardar_parametros_taller`: el rango de cada cifra, quién, solo un Taller).

import type { CampoDeGuia } from "./guia-campos";
import { leerMesNormal, problemaDelMesNormal } from "./precio-taller-reglas";

export const RPC_PARAMETROS_TALLER = "fn_parametros_taller";
export const RPC_GUARDAR_PARAMETROS_TALLER = "guardar_parametros_taller";

/** Lo que `fn_parametros_taller` dice de un Taller. Sin fila todavía, la base ya responde con el margen de siempre (10) y sin mes normal. */
export type ParametrosTaller = { prendasMesNormal: number | null; margenPct: number; actualizadoEn: string | null; actualizadoPor: string | null };

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

/** `null` si no tiene la forma esperada: la hoja dice que no pudo leerlo, no inventa un margen. */
export function leerParametrosTaller(crudo: unknown): ParametrosTaller | null {
  if (crudo === null || typeof crudo !== "object" || Array.isArray(crudo)) return null;
  const o = crudo as Record<string, unknown>;
  const margen = num(o.margen_pct);
  if (margen === null) return null;
  return {
    prendasMesNormal: num(o.prendas_mes_normal),
    margenPct: margen,
    actualizadoEn: typeof o.actualizado_en === "string" ? o.actualizado_en : null,
    actualizadoPor: typeof o.actualizado_por === "string" ? o.actualizado_por : null,
  };
}

/** El margen escrito como «12», «12.5» o «12,5» (hasta dos decimales). `null` si no se entiende o no va de 0 a menos de 100. */
export function leerMargen(texto: string): number | null {
  const t = texto.trim().replace(/\s*%$/, "");
  if (!/^\d{1,2}([.,]\d{1,2})?$/.test(t)) return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n < 100 ? n : null;
}

/** Lo que dice el campo del margen. `null` = la base lo aceptaría. */
export function problemaDelMargen(texto: string): string | null {
  if (texto.trim() === "") return "Escribe el margen.";
  return leerMargen(texto) === null ? "El margen va de 0 a menos de 100." : null;
}

/** Cómo se muestra una cifra guardada en su campo: «700», «12.5». */
export const textoDeMesNormal = (n: number | null) => (n === null ? "" : String(n));
export const textoDeMargen = (n: number) => String(Math.round(n * 100) / 100);

/** La guía de foco de la hoja (ADR-0284): el mes normal (opcional), el margen y quién lo cambia. Sale de lo mismo que la base rechaza. */
export function camposDelSugerido(e: { mes: string; margen: string; responsableListo: boolean }): CampoDeGuia[] {
  const problemaMes = problemaDelMesNormal(e.mes);
  const problemaMargen = problemaDelMargen(e.margen);
  // Lo mal escrito lo dice el campo, bajo él; la guía dice qué hacer, sin repetir la misma frase en el pie (/milimetro 2026-12-10).
  return [
    { id: "mes", nombre: "Prendas en un mes normal", requerido: false, hecho: problemaMes === null, pendiente: problemaMes ? "Corrige las prendas del mes, o déjalo vacío." : "Escribe cuántas prendas cose el Taller en un mes normal." },
    { id: "margen", nombre: "Margen", requerido: true, hecho: problemaMargen === null, pendiente: e.margen.trim() === "" ? "Escribe el margen." : "Corrige el margen." },
    { id: "quien", nombre: "Quién lo cambia", requerido: true, hecho: e.responsableListo, pendiente: "Elige quién lo cambia." },
  ];
}

/** Lo que va a la base: el mes normal vacío queda sin dato. `null` si algo no se entiende (la hoja no llama a la base). */
export function paraGuardar(e: { mes: string; margen: string }): { prendasMesNormal: number | null; margenPct: number } | null {
  const margen = leerMargen(e.margen);
  if (margen === null || problemaDelMesNormal(e.mes) !== null) return null;
  return { prendasMesNormal: e.mes.trim() === "" ? null : leerMesNormal(e.mes), margenPct: margen };
}

/** El aviso al guardar. */
export function textoSugeridoGuardado(p: { prendasMesNormal: number | null; margenPct: number }, cambio: boolean): string {
  if (!cambio) return "No cambió nada.";
  const mes = p.prendasMesNormal === null ? "sin mes normal" : `${p.prendasMesNormal.toLocaleString("en-US")} prendas al mes`;
  return `Precio sugerido: ${mes} y ${textoDeMargen(p.margenPct)} % de margen.`;
}

type Cifras = { prendasMesNormal: number | null; margenPct: number };
const iguales = (a: Cifras, b: Cifras) => a.prendasMesNormal === b.prendasMesNormal && Math.round(a.margenPct * 100) === Math.round(b.margenPct * 100);

/**
 * Si lo que se guarda es distinto de lo que la hoja leyó al abrirse. Decide el aviso: «No cambió nada» solo si de verdad se mandó lo mismo que había.
 * No sale de la respuesta de la base: tras una respuesta perdida, el reintento encuentra el cambio ya guardado y la base dice «sin cambio» (/chaos 2026-12-10).
 */
export const huboCambio = (leido: Cifras, valores: Cifras) => !iguales(leido, valores);

/**
 * Antes de guardar, la hoja vuelve a leer la base (/chaos 2026-12-10: con la hoja abierta en dos lugares, la segunda pisaba el margen de la primera).
 * Se guarda si nadie la tocó desde que se abrió la hoja, o si lo que hay es lo que esta misma hoja mandó en un intento cuya respuesta se perdió. Si otra
 * persona la cambió, no se guarda: lo que no tocaste toma lo de ahora, lo que cambiaste queda como lo escribiste, y la hoja lo dice para que revises.
 */
export function antesDeGuardar(e: {
  leido: ParametrosTaller;
  ahora: ParametrosTaller;
  escrito: { mes: string; margen: string };
  enviado: Cifras | null;
}): { tipo: "guardar" } | { tipo: "otro-cambio"; mes: string; margen: string; aviso: string } {
  if (iguales(e.ahora, e.leido) || (e.enviado !== null && iguales(e.ahora, e.enviado))) return { tipo: "guardar" };
  const tocoMes = e.escrito.mes !== textoDeMesNormal(e.leido.prendasMesNormal);
  const tocoMargen = e.escrito.margen !== textoDeMargen(e.leido.margenPct);
  const quien = e.ahora.actualizadoPor ? `${e.ahora.actualizadoPor} lo cambió` : "Alguien lo cambió";
  const mes = e.ahora.prendasMesNormal === null ? "sin mes normal" : `${e.ahora.prendasMesNormal.toLocaleString("en-US")} prendas al mes`;
  return {
    tipo: "otro-cambio",
    mes: tocoMes ? e.escrito.mes : textoDeMesNormal(e.ahora.prendasMesNormal),
    margen: tocoMargen ? e.escrito.margen : textoDeMargen(e.ahora.margenPct),
    aviso: `${quien} mientras tenías la hoja abierta: ahora dice ${mes} y ${textoDeMargen(e.ahora.margenPct)} % de margen. Revisa y vuelve a guardar.`,
  };
}
