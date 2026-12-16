import type { DatosGuia } from "./lucode";
import { diaLima } from "./fechas-lima";

// La guía de remisión electrónica de un traslado (ADR-0745): lo que no necesita red ni base, para que la pantalla y el servidor
// digan lo mismo. La base la reserva (`reservar_guia_traslado`), Lucode la transmite (`lib/lucode.ts`) y esto se queda con las
// reglas que se ven: el número que se lee, el estado en palabras, lo que se valida antes de gastar un número y cómo se pasa lo
// guardado a lo que Lucode pide.
//
// CONTRATO
//   PROMETE: `errorDeEmisionDeGuia` dice lo mismo que la base («La fecha… no puede ser anterior a hoy», peso, bultos, RUC), para que la
//            hoja frene antes de llamar. `datosDeGuiaParaLucode` solo traduce: nunca recalcula lo que la guía copió al emitirse.
//   NO HACE: no habla con Lucode ni con la base; no decide cuándo se emite.

/** El día de emisión y la hora en Lima salen del momento en que se reservó, no del reloj del que reenvía. */
const ZONA = "America/Lima";

export type EstadoGuia = "pendiente" | "enviado" | "aceptado" | "rechazado";

export type PuntoDeGuia = { sede: string; ubigeo: string; direccion: string; codigo_establecimiento: string };

export type ItemDeGuia = { codigo_interno: string; descripcion: string; unidad_de_medida: string; cantidad: number };

export type TransportistaDeGuia = {
  ruc: string;
  denominacion: string;
  numero_registro_mtc: string | null;
  numero_autorizacion: string | null;
  codigo_entidad_autorizadora: string | null;
};

/** La fila de `retail.guias_remision` tal como la devuelve `fn_guia_del_traslado` (lo que usa la web). */
export type GuiaRemision = {
  id: string;
  transferencia_id: string;
  ubicacion_origen_id: string;
  serie: string;
  numero: number;
  fecha_emision: string;
  fecha_entrega_transportista: string;
  transportista_ruc: string;
  transportista: TransportistaDeGuia;
  destinatario: { tipo_de_documento: string; numero_de_documento: string; denominacion: string; direccion: string };
  punto_partida: PuntoDeGuia;
  punto_llegada: PuntoDeGuia;
  items: ItemDeGuia[];
  peso_bruto_total: number;
  numero_bultos: number;
  observaciones: string | null;
  estado: EstadoGuia;
  entorno_transmision: "sandbox" | "produccion" | null;
  hash: string | null;
  xml_url: string | null;
  cdr_url: string | null;
  pdf_url: string | null;
  motivo_rechazo: string | null;
  intentos_transmision: number;
  ultimo_intento_en: string | null;
  ultimo_error: string | null;
  created_at: string;
};

/** «T001-12»: como se lee y se dicta una guía. */
export function numeroDeGuia(g: { serie: string; numero: number }): string {
  return `${g.serie}-${g.numero}`;
}

/** El estado en palabras de la colaboradora. «Enviada» es que Lucode la recibió y SUNAT todavía no contesta. */
export function textoEstadoGuia(estado: EstadoGuia): string {
  switch (estado) {
    case "aceptado":
      return "Aceptada por SUNAT";
    case "enviado":
      return "Enviada, SUNAT aún no contesta";
    case "rechazado":
      return "Rechazada";
    default:
      return "Falta enviarla a SUNAT";
  }
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];

/** El día como lo dice la gente: «15 dic» de `2026-12-15` (nunca la fecha ISO). Sin fecha o mal escrita, «—». */
export function diaDicho(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!m) return "—";
  return `${Number(m[3])} ${MESES[Number(m[2]) - 1] ?? ""}`.trim();
}

/** Una guía aceptada no se vuelve a enviar (el número ya es de SUNAT). Todo lo demás se puede intentar otra vez. */
export function puedeReintentarGuia(estado: EstadoGuia): boolean {
  return estado !== "aceptado";
}

/** Para confirmar con SUNAT: lo que Lucode ya recibió y aún no dice «aceptada». */
export function puedeConsultarGuia(estado: EstadoGuia): boolean {
  return estado === "enviado" || estado === "rechazado";
}

const RUC = /^[0-9]{11}$/;
export const esRucValido = (ruc: string | null | undefined): boolean => RUC.test((ruc ?? "").trim());

/** Cuánto pesa una prenda en una caja, para proponer el peso total. Es una sugerencia que se corrige: el catálogo no guarda peso. 0.3 (Felipe 2026-12-15, de la guía EG07-12:
 *  18 kg para 64 prendas, unos 0.28). */
export const PESO_SUGERIDO_POR_PRENDA_KG = 0.3;

/** El peso que se propone para una caja de `prendas` unidades: a décimas de kilo, nunca menos de 0.1. */
export function pesoSugeridoKg(prendas: number): number {
  if (!Number.isFinite(prendas) || prendas <= 0) return 0.1;
  return Math.max(0.1, Math.round(prendas * PESO_SUGERIDO_POR_PRENDA_KG * 10) / 10);
}

/** El peso tal como se escribió: kilos con hasta tres decimales, con coma o con punto («4,5», «12.25»). `null` si no lo es (ni un «-5» ni un «1e3»: no se corrige en silencio). */
export function leerPesoEscrito(texto: string): number | null {
  const t = texto.trim();
  if (!/^\d{1,5}([.,]\d{1,3})?$/.test(t)) return null;
  const n = Number(t.replace(",", "."));
  return n > 0 && n < 100000 ? n : null;
}

/** Lo que se dice de un peso mal escrito (vacío no se regaña: la guía ya dice que falta). */
export function problemaDePesoEscrito(texto: string): string | null {
  return texto.trim() !== "" && leerPesoEscrito(texto) === null ? "Escribe el peso con números, por ejemplo 4.5" : null;
}

/** Los bultos tal como se escribieron: un entero de 1 a 9999. `null` si no lo es. */
export function leerBultosEscritos(texto: string): number | null {
  const t = texto.trim();
  if (!/^\d{1,4}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 ? n : null;
}

export function problemaDeBultosEscritos(texto: string): string | null {
  return texto.trim() !== "" && leerBultosEscritos(texto) === null ? "Escribe los bultos con un número entero, por ejemplo 2" : null;
}

/** Lo que se pide al emitir, ya como valores. `hoy` es el día de Lima (`AAAA-MM-DD`). */
export type EntradaDeEmision = {
  fechaEntrega: string;
  hoy: string;
  pesoKg: number;
  bultos: number;
  rucTransportista: string;
};

/** Por qué todavía no se puede emitir, o null si se puede. Mismos textos que la base, para que nadie vea dos versiones. */
/**
 * Cuántos días adelante puede ser la fecha de entrega: hoy o mañana (Felipe 2026-12-16: la guía solo vale ese día y el siguiente). SUNAT pide
 * enviarla antes de que salga la caja, dentro del día de emisión o el siguiente (art. 34 de la RS 097-2012, texto de la RS 000123-2022).
 */
export const DIAS_MAXIMOS_PARA_ENTREGAR = 1;

/** `hoy` (`AAAA-MM-DD`) más `dias`, sin mirar relojes ni zonas: una cuenta de calendario. */
export function sumarDiasAFecha(hoy: string, dias: number): string {
  const [a, m, d] = hoy.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

/** La última fecha de entrega que se acepta, dado el día de hoy en Lima. */
export const fechaMaximaDeEntrega = (hoy: string): string => sumarDiasAFecha(hoy, DIAS_MAXIMOS_PARA_ENTREGAR);

/** Lo más largo que puede ser la nota de la guía (lo mismo que su candado en la base). */
export const MAX_NOTA_DE_GUIA = 250;

/**
 * La nota como la lee SUNAT: sin caracteres de control (el NUL tumba a la base y los de control invalidan el XML), sin los invisibles que
 * invierten o esconden el texto (U+202A a U+202E, U+2066 a U+2069, el ancho cero) y con los saltos de línea y los espacios repetidos
 * convertidos en uno solo. Vacía no es una nota: `null`.
 */
export function limpiarNotaDeGuia(nota: string | null | undefined): string | null {
  const limpia = (nota ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u2028\u2029\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return limpia === "" ? null : limpia;
}

/** La nota, ya limpia, cabe en la guía? Cuenta letras como las cuenta la base (un emoji es una). */
export function errorDeNotaDeGuia(nota: string | null): string | null {
  return nota !== null && [...nota].length > MAX_NOTA_DE_GUIA ? `La nota no puede pasar de ${MAX_NOTA_DE_GUIA} letras` : null;
}

export function errorDeEmisionDeGuia(e: EntradaDeEmision): string | null {
  if (!esRucValido(e.rucTransportista)) return "Elige la empresa que transporta la caja";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.fechaEntrega)) return "Indica cuándo se entrega la caja al transportista";
  if (e.fechaEntrega < e.hoy) return "La fecha en que se entrega la caja al transportista no puede ser anterior a hoy";
  if (e.fechaEntrega > fechaMaximaDeEntrega(e.hoy)) return "La caja se entrega hoy o mañana: la guía no vale para después";
  if (!Number.isFinite(e.pesoKg) || e.pesoKg <= 0) return "Falta el peso de la caja en kilos";
  if (e.pesoKg >= 100000) return "Ese peso no parece una caja";
  if (!Number.isInteger(e.bultos) || e.bultos < 1) return "Falta cuántos bultos van";
  if (e.bultos >= 10000) return "Esos bultos no parecen una caja";
  return null;
}

/**
 * Una guía que ya salió a SUNAT (enviada o aceptada) no se toca: quien la pide otra vez con otros datos recibe «ya salió». Esto dice con qué
 * datos SALIÓ, para decírselo, cuando lo escrito no es lo mismo (dos personas emitiendo la misma guía a la vez, cada una con su peso).
 * Una guía pendiente o rechazada se corrige con lo nuevo: ahí no hay diferencia que avisar.
 */
export function datosQueNoSalieron(
  guia: Pick<GuiaRemision, "estado" | "transportista_ruc" | "fecha_entrega_transportista" | "peso_bruto_total" | "numero_bultos">,
  pedido: { transportistaRuc: string; fechaEntrega: string; pesoKg: number; bultos: number },
): { pesoKg: number; bultos: number } | null {
  if (guia.estado !== "enviado" && guia.estado !== "aceptado") return null;
  const igual =
    guia.transportista_ruc === pedido.transportistaRuc &&
    guia.fecha_entrega_transportista === pedido.fechaEntrega &&
    Math.abs(Number(guia.peso_bruto_total) - pedido.pesoKg) < 0.0005 &&
    Number(guia.numero_bultos) === pedido.bultos;
  return igual ? null : { pesoKg: Number(guia.peso_bruto_total), bultos: Number(guia.numero_bultos) };
}

/** «0.3 kg y 1 bulto», para decir con qué salió una guía. */
export function fraseDeLoQueSalio(d: { pesoKg: number; bultos: number }): string {
  return `${Number(d.pesoKg.toFixed(3))} kg y ${d.bultos} ${d.bultos === 1 ? "bulto" : "bultos"}`;
}

/** `HH:mm` en Lima de un instante. */
export function horaDeLima(instante: Date | string): string {
  const d = typeof instante === "string" ? new Date(instante) : instante;
  return d.toLocaleTimeString("en-GB", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hour12: false });
}

/**
 * Una guía que todavía no está en SUNAT y se emitió otro día: antes de reenviarla hay que ponerle la fecha de hoy, porque Lucode rechaza
 * cualquier otra («El campo fecha de emisión debe ser la fecha de hoy», comprobado en su sandbox el 2026-12-16). Sin esto quedaría trabada.
 */
export function guiaEsDeOtroDia(g: Pick<GuiaRemision, "estado" | "fecha_emision">, hoy: string): boolean {
  return (g.estado === "pendiente" || g.estado === "rechazado") && g.fecha_emision !== hoy;
}

/** Por qué una guía de otro día no se puede reenviar tal cual (hay que corregirle la fecha de entrega), o null si se puede. */
export function errorDeReenvioDeGuia(g: Pick<GuiaRemision, "fecha_entrega_transportista">, hoy: string): string | null {
  const corrige = "Toca «Corregir y reenviar» y elige otra.";
  if (g.fecha_entrega_transportista < hoy) return `La fecha de entrega (${diaDicho(g.fecha_entrega_transportista)}) ya pasó. ${corrige}`;
  if (g.fecha_entrega_transportista > fechaMaximaDeEntrega(hoy)) return `La caja se entrega hoy o mañana. ${corrige}`;
  return null;
}

/**
 * Lo guardado en la guía, en la forma que pide el adaptador de Lucode. No recalcula nada: lo copiado al emitir es lo que se transmite. La hora
 * es la de la reserva; si la guía se fechó de nuevo otro día, la de ahora (no puede decir la hora de un día anterior).
 */
export function datosDeGuiaParaLucode(g: GuiaRemision, ahora: Date = new Date()): DatosGuia {
  const punto = (p: PuntoDeGuia) => ({ ubigeo: p.ubigeo, direccion: p.direccion, codigoEstablecimiento: p.codigo_establecimiento });
  return {
    serie: g.serie,
    numero: g.numero,
    fechaEmision: g.fecha_emision,
    horaEmision: horaDeLima(diaLima(g.created_at) === g.fecha_emision ? g.created_at : ahora),
    fechaEntregaATransportista: g.fecha_entrega_transportista,
    destinatario: {
      tipoDeDocumento: g.destinatario.tipo_de_documento,
      numeroDeDocumento: g.destinatario.numero_de_documento,
      denominacion: g.destinatario.denominacion,
      direccion: g.destinatario.direccion,
    },
    puntoDePartida: punto(g.punto_partida),
    puntoDeLlegada: punto(g.punto_llegada),
    pesoBrutoTotal: Number(g.peso_bruto_total),
    numeroDeBultos: g.numero_bultos,
    observaciones: g.observaciones,
    transportista: {
      ruc: g.transportista.ruc,
      denominacion: g.transportista.denominacion,
      numeroRegistroMtc: g.transportista.numero_registro_mtc,
      numeroAutorizacion: g.transportista.numero_autorizacion,
      codigoEntidadAutorizadora: g.transportista.codigo_entidad_autorizadora,
    },
    items: g.items.map((i) => ({
      codigoInterno: i.codigo_interno,
      descripcion: i.descripcion,
      unidadDeMedida: i.unidad_de_medida,
      cantidad: i.cantidad,
    })),
  };
}

/** Cuántas prendas lleva la guía (suma de sus líneas): para proponer el peso y para decir «12 prendas» en la hoja. */
export function prendasDeLaGuia(items: { cantidad: number }[]): number {
  return items.reduce((acc, i) => acc + i.cantidad, 0);
}
