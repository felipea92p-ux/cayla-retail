import type { DatosGuia } from "./lucode";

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
export function errorDeEmisionDeGuia(e: EntradaDeEmision): string | null {
  if (!esRucValido(e.rucTransportista)) return "Elige la empresa que transporta la caja";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.fechaEntrega)) return "Indica cuándo se entrega la caja al transportista";
  if (e.fechaEntrega < e.hoy) return "La fecha en que se entrega la caja al transportista no puede ser anterior a hoy";
  if (!Number.isFinite(e.pesoKg) || e.pesoKg <= 0) return "Falta el peso de la caja en kilos";
  if (e.pesoKg >= 100000) return "Ese peso no parece una caja";
  if (!Number.isInteger(e.bultos) || e.bultos < 1) return "Falta cuántos bultos van";
  if (e.bultos >= 10000) return "Esos bultos no parecen una caja";
  return null;
}

/** `HH:mm` en Lima de un instante. */
export function horaDeLima(instante: Date | string): string {
  const d = typeof instante === "string" ? new Date(instante) : instante;
  return d.toLocaleTimeString("en-GB", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hour12: false });
}

/** Lo guardado en la guía, en la forma que pide el adaptador de Lucode. No recalcula nada: lo copiado al emitir es lo que se transmite. */
export function datosDeGuiaParaLucode(g: GuiaRemision): DatosGuia {
  const punto = (p: PuntoDeGuia) => ({ ubigeo: p.ubigeo, direccion: p.direccion, codigoEstablecimiento: p.codigo_establecimiento });
  return {
    serie: g.serie,
    numero: g.numero,
    fechaEmision: g.fecha_emision,
    horaEmision: horaDeLima(g.created_at),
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
