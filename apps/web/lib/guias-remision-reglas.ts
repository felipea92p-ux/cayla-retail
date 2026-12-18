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

/** «anulado» es una guía aceptada que se dio de baja en SUNAT Operaciones en Línea y el ERP lo anotó (20261217224000). */
export type EstadoGuia = "pendiente" | "enviado" | "aceptado" | "rechazado" | "anulado";

export type PuntoDeGuia = { sede: string; ubigeo: string; direccion: string; codigo_establecimiento: string };

/** Una línea de la guía. La de una guía sin traslado trae su categoría (para corregirla). */
export type ItemDeGuia = { codigo_interno: string; descripcion: string; unidad_de_medida: string; cantidad: number; categoria_id?: string };

export type TransportistaDeGuia = {
  ruc: string;
  denominacion: string;
  numero_registro_mtc: string | null;
  numero_autorizacion: string | null;
  codigo_entidad_autorizadora: string | null;
};

/** La fila de `retail.guias_remision` tal como la devuelve `fn_guia_del_traslado` (lo que usa la web). */
/** 01 transporte público (una empresa de transporte lleva la caja), 02 privado (vehículo propio). Catálogo 18 de SUNAT. */
export type Modalidad = "01" | "02";

export type VehiculoDeGuia = { placa: string };

/**
 * Cómo viaja la caja, como lo elige la persona (Felipe 2026-12-17: «debería poder elegirse qué tipo de transporte propio es»): con una empresa
 * de transporte (01), en un auto o una moto propios (02, sin placa ni conductor: SUNAT los rechaza junto a la marca M1 o L, T003-1) o en una
 * camioneta o un camión propios (02, con placa y conductor).
 */
export type Transporte = "publico" | "auto" | "carga";

export const modalidadDeTransporte = (t: Transporte): Modalidad => (t === "publico" ? "01" : "02");

/** El transporte de una guía guardada: privada y marcada M1 o L, auto o moto (también las de antes, que guardaban la placa). */
export function transporteDeGuia(g: { modalidad: Modalidad; autoOMoto: boolean }): Transporte {
  return g.modalidad === "01" ? "publico" : g.autoOMoto ? "auto" : "carga";
}

/**
 * El nombre de una empresa en su tarjeta: el padrón la trae como «RAZÓN SOCIAL - NOMBRE COMERCIAL» y en una tarjeta cabe el más corto
 * («EMPRESA DE TRANSPORTES MARAVILLAS DEL NORTE S.A.C. - MARAVILLAS DEL NORTE S.A.C.» → «MARAVILLAS DEL NORTE S.A.C.»). La guía y el borrador
 * siguen diciendo la razón social entera.
 */
export function nombreCortoDeEmpresa(razonSocial: string): string {
  const partes = razonSocial
    .split(" - ")
    .map((p) => p.trim())
    .filter(Boolean);
  if (partes.length === 0) return razonSocial.trim();
  return partes.reduce((corto, p) => (p.length < corto.length ? p : corto));
}

export type ConductorDeGuia = { tipo_documento: string; numero_documento: string; nombres: string; apellidos: string; licencia: string };

export type GuiaRemision = {
  id: string;
  /** El traslado del que sale, o null si es una guía sin traslado (ADR-0748: no mueve stock). */
  transferencia_id: string | null;
  ubicacion_origen_id: string;
  ubicacion_destino_id: string;
  serie: string;
  numero: number;
  fecha_emision: string;
  modalidad_transporte: Modalidad;
  /** Público: cuándo se entrega la caja al transportista. */
  fecha_entrega_transportista: string | null;
  /** Privado: cuándo sale la caja. */
  fecha_inicio_traslado: string | null;
  transportista_ruc: string | null;
  transportista: TransportistaDeGuia | null;
  vehiculo: VehiculoDeGuia | null;
  conductor: ConductorDeGuia | null;
  vehiculo_m1_l: boolean;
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
  /** Los números con que salió y SUNAT rechazó (20261217201000), o que se dieron de baja (20261217224000). Sin dato si la base todavía no
   *  tiene la columna. */
  rechazos?: RechazoDeGuia[] | null;
  /** Dada de baja en SUNAT: por qué, cuándo y quién lo anotó (20261217224000). */
  baja_motivo?: string | null;
  baja_en?: string | null;
};

/** Un número que SUNAT rechazó o que se dio de baja: la guía nueva salió con otro (20261217201000, 20261217224000). */
export type RechazoDeGuia = {
  /** Sin dato en las de antes de la baja: eran rechazos. */
  tipo?: "rechazo" | "baja";
  serie: string;
  numero: number;
  fecha_emision: string | null;
  motivo: string | null;
  entorno: string | null;
  rechazada_en: string | null;
};

/** «T001-12»: como se lee y se dicta una guía. */
export function numeroDeGuia(g: { serie: string; numero: number }): string {
  return `${g.serie}-${g.numero}`;
}

/** Los números con que esta guía salió antes, del más viejo al más nuevo: «T003-1 (rechazada)», «T003-2 (dada de baja)». */
export function numerosRechazados(g: Pick<GuiaRemision, "rechazos">): string[] {
  return (g.rechazos ?? []).map((r) => `${numeroDeGuia(r)} (${r.tipo === "baja" ? "dada de baja" : "rechazada"})`);
}

/** Una guía rechazada o dada de baja se vuelve a emitir con el siguiente número de su serie: SUNAT ya conoce el anterior y Lucode no recibe
 *  otro igual (20261217201000, 20261217224000). */
export function corrigeConOtroNumero(estado: EstadoGuia): boolean {
  return estado === "rechazado" || estado === "anulado";
}

/** Los dos casos en que SUNAT deja dar de baja una guía (RS 255-2015, art. 8, texto de la RS 000123-2022): la clave que guarda la base y cómo se
 *  dice. */
export const MOTIVOS_DE_BAJA = [
  { clave: "no_se_inicio", texto: "No se inició el traslado", linea: "La caja todavía no sale" },
  { clave: "cambio_destinatario", texto: "Cambió el destinatario", linea: "Ya salió, pero va a otro lado" },
] as const;
export type MotivoDeBaja = (typeof MOTIVOS_DE_BAJA)[number]["clave"];

/** Solo una guía que SUNAT aceptó se da de baja: lo demás no es un documento todavía. */
export function puedeDarseDeBaja(estado: EstadoGuia): boolean {
  return estado === "aceptado";
}

/** Donde se da de baja una guía: SUNAT Operaciones en Línea, con la clave SOL (no hay servicio para hacerlo desde el ERP). */
export const URL_SUNAT_OPERACIONES_EN_LINEA = "https://e-menu.sunat.gob.pe/cl-ti-itmenu/MenuInternet.htm";

/** Los únicos lugares de donde el servidor baja algo de una guía (su PDF, su XML, la constancia de SUNAT): Lucode, y el Lucode falso de esta
 *  máquina (solo en desarrollo). */
const PDF_DE_LUCODE = new Set(["https://app.apisunat.pe", "https://sandbox.apisunat.pe"]);

/** Si una dirección que guardó la base es de Lucode. Cualquier otra se rechaza: el servidor no baja nada de otro lado. */
export function urlDeLucodePermitida(url: string | null | undefined, lucodeLocal: string | null = null): boolean {
  let u: URL;
  try {
    u = new URL(url ?? "");
  } catch {
    // relleno-a-proposito: una dirección que no se puede leer no es de Lucode; la descarga dice que no hay PDF
    return false;
  }
  if (u.username || u.password) return false;
  return PDF_DE_LUCODE.has(u.origin) || (lucodeLocal !== null && u.origin === lucodeLocal);
}

/** El nombre del archivo que se descarga: «Guia-de-remision-T003-2.pdf». */
export function nombreDelPdfDeGuia(g: { serie: string; numero: number }): string {
  return `Guia-de-remision-${numeroDeGuia(g)}.pdf`;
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
    case "anulado":
      return "Dada de baja";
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

/** Una guía aceptada no se vuelve a enviar (el número ya es de SUNAT), ni una dada de baja. Todo lo demás se puede intentar otra vez. */
export function puedeReintentarGuia(estado: EstadoGuia): boolean {
  return estado !== "aceptado" && estado !== "anulado";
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

/** Lo que se pide al emitir, ya como valores. `hoy` es el día de Lima (`AAAA-MM-DD`). `fechaEntrega` es la fecha del traslado: la de
 *  entrega al transportista (público) o la de salida (privado). Sin `modalidad`, público. */
export type EntradaDeEmision = {
  modalidad?: Modalidad;
  fechaEntrega: string;
  hoy: string;
  pesoKg: number;
  bultos: number;
  rucTransportista?: string;
  /** Privado en un auto o una moto: la guía no lleva placa ni conductor (20261217224000). */
  autoOMoto?: boolean;
  placa?: string;
  conductorDocumento?: string;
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
  const privado = e.modalidad === "02";
  if (privado && !e.autoOMoto) {
    if (!esPlacaValida(e.placa)) return "Elige el vehículo en que va la caja";
    if (!(e.conductorDocumento ?? "").trim()) return "Elige quién maneja";
  } else if (!privado && !esRucValido(e.rucTransportista)) return "Elige la empresa que transporta la caja";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.fechaEntrega)) return privado ? "Indica cuándo sale la caja" : "Indica cuándo se entrega la caja al transportista";
  if (e.fechaEntrega < e.hoy)
    return privado ? "La fecha en que sale la caja no puede ser anterior a hoy" : "La fecha en que se entrega la caja al transportista no puede ser anterior a hoy";
  if (e.fechaEntrega > fechaMaximaDeEntrega(e.hoy))
    return privado ? "La caja sale hoy o mañana: la guía no vale para después" : "La caja se entrega hoy o mañana: la guía no vale para después";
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
  guia: Pick<GuiaRemision, "estado" | "transportista_ruc" | "fecha_entrega_transportista" | "peso_bruto_total" | "numero_bultos"> &
    Partial<Pick<GuiaRemision, "modalidad_transporte" | "fecha_inicio_traslado" | "vehiculo" | "conductor">>,
  pedido: {
    modalidad?: Modalidad;
    transportistaRuc?: string;
    autoOMoto?: boolean;
    placa?: string;
    conductorDocumento?: string;
    fechaEntrega: string;
    pesoKg: number;
    bultos: number;
  },
): { pesoKg: number; bultos: number } | null {
  if (guia.estado !== "enviado" && guia.estado !== "aceptado") return null;
  const privado = (pedido.modalidad ?? "01") === "02";
  const mismoTransporte =
    (guia.modalidad_transporte ?? "01") === (pedido.modalidad ?? "01") &&
    (privado
      ? pedido.autoOMoto
        ? !guia.vehiculo && !guia.conductor
        : guia.vehiculo?.placa === normalizarPlaca(pedido.placa) && guia.conductor?.numero_documento === (pedido.conductorDocumento ?? "").trim().toUpperCase()
      : guia.transportista_ruc === pedido.transportistaRuc);
  const igual =
    mismoTransporte &&
    fechaDelTraslado(guia) === pedido.fechaEntrega &&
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

/** Por qué una guía de otro día no se puede reenviar tal cual (hay que corregirle la fecha), o null si se puede. */
export function errorDeReenvioDeGuia(
  g: Pick<GuiaRemision, "fecha_entrega_transportista"> & Partial<Pick<GuiaRemision, "modalidad_transporte" | "fecha_inicio_traslado">>,
  hoy: string,
): string | null {
  const corrige = "Toca «Corregir y reenviar» y elige otra.";
  const fecha = fechaDelTraslado(g) ?? "";
  const privado = g.modalidad_transporte === "02";
  if (fecha < hoy) return `La fecha ${privado ? "de salida" : "de entrega"} (${diaDicho(fecha)}) ya pasó. ${corrige}`;
  if (fecha > fechaMaximaDeEntrega(hoy)) return `La caja ${privado ? "sale" : "se entrega"} hoy o mañana. ${corrige}`;
  return null;
}

/** La fecha del traslado de una guía: la de entrega al transportista (público) o la de salida (privado). */
export function fechaDelTraslado(g: Pick<GuiaRemision, "fecha_entrega_transportista"> & Partial<Pick<GuiaRemision, "fecha_inicio_traslado">>): string | null {
  return g.fecha_entrega_transportista ?? g.fecha_inicio_traslado ?? null;
}

/** La placa como la guarda la base: mayúsculas, sin espacios ni guiones («abc-123» → «ABC123»). */
export function normalizarPlaca(placa: string | null | undefined): string {
  return (placa ?? "").replace(/[\s-]/g, "").toUpperCase(); // blanco-fijo: una placa no es una cifra (la base la guarda así)
}

/** Una placa peruana: 6 a 8 letras o números (como la pide la base). */
export const esPlacaValida = (placa: string | null | undefined): boolean => /^[A-Z0-9]{6,8}$/.test(normalizarPlaca(placa));

/** Lo que se dice de una placa mal escrita (vacía no se regaña). Mismo texto que la base. */
export function problemaDePlaca(placa: string): string | null {
  return placa.trim() !== "" && !esPlacaValida(placa) ? "La placa son 6 letras o números, como ABC123" : null;
}

/** La licencia de conducir como la guarda la base: mayúsculas, sin espacios ni guiones. */
export const normalizarLicencia = (licencia: string | null | undefined): string => (licencia ?? "").replace(/[\s-]/g, "").toUpperCase(); // blanco-fijo: una licencia no es una cifra

export function problemaDeLicencia(licencia: string): string | null {
  return licencia.trim() !== "" && !/^[A-Z0-9]{5,12}$/.test(normalizarLicencia(licencia)) ? "La licencia de conducir son letras y números, como Q43101919" : null;
}

/** Un DNI: 8 números. */
export const esDniValido = (dni: string | null | undefined): boolean => /^[0-9]{8}$/.test((dni ?? "").trim());

export function problemaDeDni(dni: string): string | null {
  return dni.trim() !== "" && !esDniValido(dni) ? "El DNI son 8 números" : null;
}

/** Quien maneja, como se lee: «Juan Gonzales». */
export function nombreDelConductor(c: Pick<ConductorDeGuia, "nombres" | "apellidos">): string {
  const primero = (t: string) => t.trim().split(/\s+/)[0] ?? "";
  return `${primero(c.nombres)} ${primero(c.apellidos)}`.trim();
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
    modalidad: g.modalidad_transporte ?? "01",
    fechaEntregaATransportista: g.fecha_entrega_transportista,
    fechaInicioTraslado: g.fecha_inicio_traslado ?? null,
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
    transportista: g.transportista
      ? {
          ruc: g.transportista.ruc,
          denominacion: g.transportista.denominacion,
          numeroRegistroMtc: g.transportista.numero_registro_mtc,
          numeroAutorizacion: g.transportista.numero_autorizacion,
          codigoEntidadAutorizadora: g.transportista.codigo_entidad_autorizadora,
        }
      : null,
    vehiculo: g.vehiculo ? { placa: g.vehiculo.placa } : null,
    conductor: g.conductor
      ? {
          tipoDeDocumento: g.conductor.tipo_documento,
          numeroDeDocumento: g.conductor.numero_documento,
          nombres: g.conductor.nombres,
          apellidos: g.conductor.apellidos,
          licencia: g.conductor.licencia,
        }
      : null,
    vehiculoM1L: Boolean(g.vehiculo_m1_l),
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
