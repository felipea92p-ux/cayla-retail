// Las guías de remisión que ESTE aparato envió y SUNAT todavía no contesta (Felipe 2026-12-22). Antes la hoja se quedaba cargando hasta 45 s;
// medido con las primeras guías reales, SUNAT contesta en minutos (T002-2: 14 preguntas en 45 s sin respuesta, aceptada a los 5 min 22 s).
// Ahora la hoja se cierra y `<AvisoDeGuias />` (en el layout) pregunta cada tanto y avisa en la pantalla en la que la persona esté.
// La lista vive en el aparato: sobrevive a recargar y a cambiar de pantalla. Si se pierde, no se pierde nada: el barrido de cada 5 minutos
// guarda la respuesta y la pantalla de la guía la muestra (principio 9).
import { guardar, leer } from "./almacen-local";

export type GuiaEsperando = { guiaId: string; numero: string; desde: number };

const CLAVE = "cayla:guias-esperando-sunat";
const MINUTO = 60_000;
/** Cada cuánto mira la lista el vigilante: es también cada cuánto pregunta por una recién enviada. */
export const CADA_MS_MIRAR = 30_000;
/** Pasado este rato, SUNAT está demorada: se pregunta más espaciado, al ritmo del barrido. */
export const MS_RECIEN_ENVIADA = 15 * MINUTO;
export const CADA_MS_DEMORADA = 5 * MINUTO;
/** Los mismos dos días que pregunta el barrido (`DIAS_PREGUNTANDO`, `lib/transmitir-guia.ts`): después la mira una persona. */
export const MS_SE_DEJA = 2 * 24 * 60 * MINUTO;

/** SUNAT ya contestó: la guía no va a cambiar sola. */
export const sunatYaContesto = (estado: string | null | undefined): boolean => estado === "aceptado" || estado === "rechazado";

/** ¿Toca preguntar por esta guía ahora? `ultima`: cuándo se preguntó por última vez, o null. */
export function tocaPreguntarPorGuia(g: GuiaEsperando, ultima: number | null, ahora: number): boolean {
  if (ultima === null || ahora - g.desde < MS_RECIEN_ENVIADA) return true;
  return ahora - ultima >= CADA_MS_DEMORADA;
}

const esGuia = (g: unknown): g is GuiaEsperando => {
  const x = g as GuiaEsperando | null;
  return typeof x?.guiaId === "string" && typeof x.numero === "string" && typeof x.desde === "number";
};

/** Lo guardado, sin lo roto ni lo que ya pasó de los dos días. */
export function guiasVigentes(guardado: unknown, ahora: number): GuiaEsperando[] {
  return Array.isArray(guardado) ? guardado.filter(esGuia).filter((g) => ahora - g.desde < MS_SE_DEJA) : [];
}

// Si el navegador no deja guardar, la lista vive mientras dure la pestaña.
let enMemoria: GuiaEsperando[] | null = null;

export function guiasEsperando(ahora = Date.now()): GuiaEsperando[] {
  return guiasVigentes(enMemoria ?? leer<unknown>(CLAVE, []), ahora);
}

function escribir(lista: GuiaEsperando[]) {
  enMemoria = guardar(CLAVE, lista) ? null : lista;
}

/** Lucode recibió la guía y SUNAT no contesta: desde ahora se avisa cuando conteste. La misma guía otra vez reemplaza a la anterior. */
export function esperarRespuestaDeGuia(guia: { guiaId: string; numero: string }, ahora = Date.now()) {
  escribir([...guiasEsperando(ahora).filter((g) => g.guiaId !== guia.guiaId), { guiaId: guia.guiaId, numero: guia.numero, desde: ahora }]);
}

/** Ya no se espera. `true` si estaba en la lista: con dos pestañas abiertas, solo la que la quita lo avisa. */
export function dejarDeEsperarGuia(guiaId: string): boolean {
  const lista = guiasEsperando();
  if (!lista.some((g) => g.guiaId === guiaId)) return false;
  escribir(lista.filter((g) => g.guiaId !== guiaId));
  return true;
}

/** Lo que contestó SUNAT, para la pantalla que tenga la guía a la vista (`TrasladoEnviado`). */
export type GuiaContestada = { guiaId: string; estado: string; pdfUrl: string | null; entorno: string | null };
export const EVENTO_GUIA_CONTESTADA = "cayla:guia-contestada";
