// Reglas puras del cierre con traslado y de la apertura verificada (ADR-0186). Sin React ni Supabase: las usan
// `CerrarCajaModalV2`, `AbrirCajaFormV2`, el historial de cierres y sus pruebas. Los mismos candados viven en la base
// (`cerrar_caja`, `abrir_caja`, `caja_traslados`); aquí solo se adelantan para que la pantalla explique antes de enviar.

import { reglaDeEntero } from "./cantidad-escrita-reglas";
import { leerMontoPlata } from "./monto-plata-reglas";

export type DestinoTraslado = "caja_fuerte" | "banco" | "lider" | "claudia";

export const DESTINOS_TRASLADO: {
  valor: DestinoTraslado;
  etiqueta: string;
  /** Qué se pide para poder rastrear el efectivo después; `null` si no hace falta. */
  referencia: string | null;
  /** Si sin esa referencia no se puede cerrar. El n.º de operación del depósito es opcional (Felipe, 2026-09-23). */
  exigeReferencia: boolean;
}[] = [
  { valor: "caja_fuerte", etiqueta: "Caja fuerte de la sede", referencia: null, exigeReferencia: false },
  { valor: "banco", etiqueta: "Depósito bancario", referencia: "N.º de operación del voucher", exigeReferencia: false },
  { valor: "lider", etiqueta: "Entregado al líder de equipo", referencia: "¿A quién se lo entregaste?", exigeReferencia: true },
  // Solo donde opera CLAURE (ADR-0560, actividad 11): el efectivo de CAYLA que Claudia guarda sale del cajón y baja lo que se le debe.
  { valor: "claudia", etiqueta: "Se queda con Claudia", referencia: null, exigeReferencia: false },
];

/**
 * Los destinos que ofrece el cierre: «Se queda con …» una vez por cada empresa aliada de la tienda (ADR-0683; la base lo exige igual). Su valor es
 * `claudia:<id de la aliada>` (o `claudia` a secas si la base no dijo cuál): `destinoParaLaBase` lo parte en el destino y la aliada.
 */
export function destinosDelCierre(aliadas: readonly { id: string | null; duena: string }[]): { valor: string; etiqueta: string; referencia: string | null; exigeReferencia: boolean }[] {
  const base = DESTINOS_TRASLADO.filter((d) => d.valor !== "claudia");
  const claudia = DESTINOS_TRASLADO.find((d) => d.valor === "claudia")!;
  return [...base, ...aliadas.map((a) => ({ ...claudia, valor: a.id ? `claudia:${a.id}` : "claudia", etiqueta: `Se queda con ${a.duena}` }))];
}

/** Del valor elegido al destino de `cerrar_caja` y la aliada (`x-aliada`). */
export function destinoParaLaBase(valor: string): { destino: string; aliadaId: string | null } {
  return valor.startsWith("claudia:") ? { destino: "claudia", aliadaId: valor.slice("claudia:".length) } : { destino: valor, aliadaId: null };
}

export function etiquetaDestino(destino: string): string {
  return DESTINOS_TRASLADO.find((d) => d.valor === destinoParaLaBase(destino).destino)?.etiqueta ?? destino;
}

/** Un monto escrito por la persona («1,950.50», «1299,50», «1950», «»). Vacío o ilegible → null. Desde ADR-0419 (Felipe 2026-10-15) lee
 *  con la regla única de plata (`leerMontoPlata`): antes borraba todas las comas y «1299,50» se contaba como 129 950 en el arqueo. */
export function leerMonto(texto: string): number | null {
  return leerMontoPlata(texto);
}

/**
 * Lo que la persona escribe en «Queda en el cajón» (Felipe 2026-12-12, TRU: el cajón salía en S/ 300 y no se podía poner otro
 * monto a mano). A diferencia de `leerMonto`, el cero vale: dejar el cajón vacío es trasladarlo todo. `null` si no se entiende.
 */
export function leerQueda(texto: string): number | null {
  const t = texto.trim();
  if (t === "") return null;
  if (/^0+([.,]0{0,2})?$/.test(t)) return 0;
  return leerMonto(t);
}

/** El traslado que deja en el cajón lo escrito: `null` si lo escrito no se entiende o es más de lo contado. */
export function trasladoParaDejar(contado: number, quedaTexto: string): number | null {
  const queda = leerQueda(quedaTexto);
  if (queda === null || queda > contado + 0.001) return null;
  return Math.round((contado - queda) * 100) / 100;
}

/** Cuántos billetes o monedas de cada uno: cualquier entero, sin tope. Lo que no lo es no le llega a la suma, que lee con `parseInt` («2,5» sería 2, y «-5», -5): `useCantidadEscrita`. */
export const REGLA_BILLETES = reglaDeEntero();

export const cuadra = (a: number, b: number) => Math.abs(a - b) < 0.01;

/** Lo que queda en el cajón para el próximo turno: se calcula, nunca se escribe. */
export function fondoTrasCierre(contado: number, trasladado: number): number {
  return Math.round((contado - trasladado) * 100) / 100;
}

/**
 * Por qué no se puede cerrar todavía el paso de traslado, o `null` si se puede. Mismo orden y mismas palabras que
 * los `raise` de `cerrar_caja`, para que la pantalla y la base digan lo mismo.
 */
export function motivoTrasladoInvalido(p: {
  contado: number;
  trasladado: number;
  destino: DestinoTraslado | null;
  referencia: string;
}): string | null {
  if (p.trasladado < 0) return "El monto a trasladar no puede ser negativo.";
  if (p.trasladado > p.contado + 0.001) return `No puedes trasladar más de lo que contaste (S/\u00a0${p.contado.toFixed(2)}).`;
  if (p.trasladado === 0) return null;
  if (!p.destino) return "Elige a dónde va el efectivo que trasladas.";
  const elegido = DESTINOS_TRASLADO.find((d) => d.valor === p.destino);
  const pide = elegido?.exigeReferencia ? elegido.referencia : null;
  if (pide && p.referencia.trim().length < 2) return `Completa «${pide}»: es lo que permite rastrear el dinero después.`;
  return null;
}

/** Diferencia entre lo que hay al abrir y lo que quedó en el último cierre. `null` si no hay con qué comparar. */
export function diferenciaApertura(monto: number, esperado: number | null): number | null {
  if (esperado === null) return null;
  const d = Math.round((monto - esperado) * 100) / 100;
  return cuadra(d, 0) ? 0 : d;
}

/** El motivo que exige `abrir_caja` cuando la apertura no coincide (mínimo 3 letras, igual que el candado). */
export function motivoAperturaValido(motivo: string): boolean {
  return motivo.trim().length >= 3;
}
