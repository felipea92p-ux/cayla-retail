// Conector con Lucode (app.apisunat.pe / sandbox.apisunat.pe) — el PSE
// (tercerización SUNAT, ADR-0005) elegido para transmitir los comprobantes
// que ya reserva `emitir_comprobante`/`emitir_nota` (ADR-0007, ADR-0009).
//
// CONTRATO
//   PROMETE: transmite un comprobante ya reservado en `comprobantes` a SUNAT
//            vía Lucode, y traduce su respuesta al mismo vocabulario de
//            estado que ya usa el esquema (pendiente/enviado/aceptado/
//            rechazado — ver `comprobantes.estado`, ADR-0007).
//   ASUME:   el comprobante ya existe con serie/número/ítems asignados — esto
//            NO reserva número ni valida reglas de negocio, eso ya lo hizo la
//            RPC. Solo transmite y traduce.
//   NO HACE: no decide CUÁNDO transmitir (eso es el route handler que llama a
//            esto) ni reintenta solo — reintentar un documento tributario es
//            una decisión de negocio, no de este adaptador. Si Lucode no
//            responde, el comprobante se queda en su estado real
//            ("pendiente"), nunca se le inventa un estado (principio 9,
//            "todo puede fallar").
//
// POR QUÉ ES UN ADAPTADOR Y NO UNA LLAMADA DIRECTA DESDE EL ROUTE HANDLER:
// Felipe ya cambió de proveedor una vez (Nubefact → Lucode, ver ADR-0005)
// antes de transmitir el primer comprobante real. El formato interno de
// `comprobantes.items` (ADR-0009) es deliberadamente más simple que el que
// pide cualquier PSE — la traducción a la forma exacta de Lucode vive aquí,
// aislada, con el mismo criterio que `padron.ts` aísla a RENIEC/SUNAT de sus
// proveedores: cambiar de PSE otra vez es cambiar este archivo, no una
// migración ni el esquema.
//
// LO VERIFICADO CONTRA LA DOCUMENTACIÓN PÚBLICA (docs.apisunat.pe) Y LO QUE
// FALTA CONFIRMAR EN SANDBOX REAL antes de dar esto por probado:
//   - Base URLs, endpoints, autenticación Bearer, forma de factura/boleta:
//     confirmado con la documentación pública.
//   - nota_credito: PROBADA contra el sandbox real el 2026-09-21 (BC01-1, que
//     corrige la boleta B001-21 por su total, motivo «06»): SUNAT la aceptó a
//     la primera, con una serie que nunca se dio de alta en ningún panel.
//   - nota_debito: PROBADA contra el sandbox real el 2026-09-23 (PL-117: BD01-1,
//     que sube en S/ 11.80 la boleta B001-923001, motivo «02»): SUNAT la aceptó.
//     La prueba encontró que la documentación mentía: la de débito NO reusa los
//     campos de la de crédito — lleva `nota_debito_codigo_tipo` y
//     `nota_debito_motivo` (con los de crédito, Lucode respondía `Undefined array
//     key "nota_debito_codigo_tipo"`). CAYLA no las emite hoy.
//   - Carné de extranjería («4») y pasaporte («7») en `cliente_tipo_de_documento`
//     (ADR-0288 D-3, tanda 1e, 2026-09-30): son los códigos del catálogo 06 de
//     SUNAT, el mismo catálogo del que ya salen «1» (DNI) y «6» (RUC). NO
//     VERIFICADO contra Lucode todavía: ninguna boleta a un carné o a un
//     pasaporte se transmitió aún, ni al sandbox. Lo confirma la boleta de
//     prueba real que pide el ADR antes de cerrar la tanda.
//   - Guía de remisión remitente, motivo 04 con transporte público (ADR-0745, `emitirGuiaLucode` abajo): armada con el ejemplo de
//     `POST /api/v3/dispatches` de la documentación pública. NO VERIFICADA contra el sandbox todavía, y esta documentación ya
//     mintió antes (ver notas y anulación): su tabla de campos dice `motivo_traslado` y `tipo_transporte`, su ejemplo
//     `motivo_de_traslado` y `modalidad_de_transporte`; aquí va el del ejemplo. Lo confirma la primera guía de prueba.
//   - El catálogo MOTIVO_NC/MOTIVO_ND de abajo solo cubre los motivos que
//     CAYLA puede llegar a usar en retail — no es el catálogo 09/10 completo.
//   - Anulación (paso c): PROBADA contra el sandbox real el 2026-09-09, y la
//     prueba encontró que la documentación pública miente en la forma del
//     cuerpo de los DOS endpoints. Lo que funciona de verdad está escrito en
//     cada función. Los dos caminos devuelven PENDIENTE, no ACEPTADO: SUNAT
//     procesa la baja después, para boletas Y para facturas.
//     El plazo sigue sin confirmarse: una página dice 3 días, otra 5, y SUNAT
//     habla de 7 — por eso el sistema no bloquea por fecha, deja que el
//     proveedor rechace y muestra su motivo.
//   - La forma de la RESPUESTA de /voided sigue sin entenderse del todo:
//     devuelve 200 con todo en null (sin hash, sin mensaje). `traducirEstado`
//     lo lee como PENDIENTE, que es la lectura conservadora — nunca da por
//     anulado lo que no le confirmaron.

import { clienteParaLucode, type TipoDocComprobante } from "./documento-comprobante-reglas";
import { capturarError } from "./errores";

export type EntornoLucode = "sandbox" | "produccion";

const BASE_URL: Record<EntornoLucode, string> = {
  sandbox: "https://sandbox.apisunat.pe",
  produccion: "https://app.apisunat.pe",
};

export type TipoDocumentoLucode = "boleta" | "factura" | "nota_credito" | "nota_debito";

export type ItemComprobante = {
  descripcion: string;
  cantidad: number;
  /** Sin IGV — mismo criterio que `comprobantes.subtotal` (ver ADR-0007). */
  precio_unitario: number;
};

export type DatosComprobante = {
  tipo: TipoDocumentoLucode;
  serie: string;
  numero: number;
  moneda: "PEN" | "USD";
  clienteTipoDoc: TipoDocComprobante;
  clienteNumDoc: string | null;
  clienteNombre: string | null;
  total: number;
  items: ItemComprobante[];
  /** Solo NC/ND: el comprobante que corrige. */
  original?: { tipo: "boleta" | "factura"; serie: string; numero: number } | null;
  /** Solo NC/ND: código del Catálogo 09 (crédito) o 10 (débito) de SUNAT —
   *  es lo que `comprobantes.motivo` ya guarda desde la Fase 0. */
  motivoCodigo?: string | null;
  /** Día de la venta en hora de Lima (`AAAA-MM-DD`). Sin él se usa el de hoy en Lima. Lucode acepta de hoy a 5 días atrás. */
  fechaEmision?: string;
};

/** Hoy en Lima como `AAAA-MM-DD`. NO `toISOString()`: es UTC, y desde las 19:00 de Lima ya es «mañana», que Lucode
 *  rechaza («puede ser hoy o hasta 5 días previos», visto en B002-8 a B002-14, 2026-10-01). */
export function fechaDeLima(d: Date = new Date()): string {
  return d.toLocaleDateString("en-CA", { timeZone: "America/Lima" });
}

export type MotivoErrorLucode = "sin_credenciales" | "sin_respuesta" | "credenciales_invalidas" | "rechazado_por_lucode";

export type ResultadoLucode =
  | {
      ok: true;
      estado: "ACEPTADO" | "PENDIENTE" | "RECHAZADO";
      /** Ambiente contra el que se transmitió. Viaja pegado al resultado y no
       *  se vuelve a leer del entorno más adelante: entre la llamada y el
       *  guardado nadie puede cambiar de ambiente sin que el dato mienta. */
      entorno: EntornoLucode;
      hash: string | null;
      xmlUrl: string | null;
      cdrUrl: string | null;
      pdfUrl: string | null;
      mensaje: string | null;
    }
  | { ok: false; motivo: MotivoErrorLucode; detalle: string };

// Catálogo 09 (Notas de Crédito) y 10 (Notas de Débito) de SUNAT — la
// descripción textual que Lucode exige además del código, para los motivos
// que CAYLA puede llegar a usar en un negocio de retail (devoluciones,
// anulaciones, descuentos). "10"/"Otros" cubre cualquier caso no listado.
const MOTIVO_NC: Record<string, string> = {
  "01": "Anulación de la operación",
  "02": "Anulación por error en el RUC",
  "03": "Corrección por error en la descripción",
  "04": "Descuento global",
  "05": "Descuento por ítem",
  "06": "Devolución total",
  "07": "Devolución por ítem",
  "08": "Bonificación",
  "09": "Disminución en el valor",
  "10": "Otros",
};
const MOTIVO_ND: Record<string, string> = {
  "01": "Intereses por mora",
  "02": "Aumento en el valor",
  "03": "Penalidades / otros conceptos",
  "10": "Otros",
};

function itemLucode(it: ItemComprobante) {
  return {
    unidad_de_medida: "NIU",
    descripcion: it.descripcion,
    cantidad: String(it.cantidad),
    valor_unitario: it.precio_unitario.toFixed(6),
    porcentaje_igv: "18",
    codigo_tipo_afectacion_igv: "10", // gravado — operación onerosa (el caso normal de CAYLA)
    nombre_tributo: "IGV",
  };
}

function payloadDe(c: DatosComprobante): Record<string, unknown> {
  // Catálogo 06 de SUNAT (`clienteParaLucode`): "1" DNI, "4" carné de
  // extranjería, "6" RUC, "7" pasaporte. Sin documento reusa "1" con el número
  // placeholder que el propio Lucode documenta para boletas sin identificar al
  // cliente — no es una convención inventada acá.
  const cliente = clienteParaLucode(c.clienteTipoDoc, c.clienteNumDoc);
  const base = {
    documento: c.tipo,
    serie: c.serie,
    numero: c.numero,
    fecha_de_emision: c.fechaEmision ?? fechaDeLima(),
    moneda: c.moneda,
    tipo_operacion: "0101",
    cliente_tipo_de_documento: cliente.codigo,
    cliente_numero_de_documento: cliente.numero,
    cliente_denominacion: c.clienteNombre?.trim() || "CLIENTE VARIOS",
    cliente_direccion: "-",
    items: c.items.map(itemLucode),
    total: c.total.toFixed(2),
  };

  if (c.tipo === "nota_credito" || c.tipo === "nota_debito") {
    if (!c.original || !c.motivoCodigo) {
      throw new Error(`${c.tipo} requiere comprobante original y código de motivo`);
    }
    const catalogo = c.tipo === "nota_credito" ? MOTIVO_NC : MOTIVO_ND;
    // Cada nota lleva SUS campos: `nota_credito_*` o `nota_debito_*`. Mandar los de crédito en una de débito
    // devuelve `Undefined array key "nota_debito_codigo_tipo"` (sandbox real, 2026-09-23, PL-117).
    return {
      ...base,
      [`${c.tipo}_codigo_tipo`]: c.motivoCodigo,
      [`${c.tipo}_motivo`]: catalogo[c.motivoCodigo] ?? "Otros",
      documento_afectado: { documento: c.original.tipo, serie: c.original.serie, numero: c.original.numero },
    };
  }

  return base;
}

/** Ambiente activo. `sandbox` es el default deliberado: si falta la variable,
 *  lo que se emite es una prueba, nunca un documento legal por accidente. */
export function entornoLucode(): EntornoLucode {
  return process.env.LUCODE_ENTORNO === "produccion" ? "produccion" : "sandbox";
}

/** Dónde está Lucode. `LUCODE_URL_LOCAL` apunta a un Lucode FALSO en esta máquina para probar de punta a punta
 *  (`scripts/pruebas/lucode_falso.mjs`, ADR-0378): solo vale con `next dev` (nunca en un build de producción, que es lo
 *  que corre en Vercel, también en las vistas previas) y solo hacia `localhost`/`127.0.0.1`. Así ni una variable mal
 *  puesta en Vercel puede desviar a otro lado un documento tributario. */
function baseUrl(): string {
  const local = process.env.LUCODE_URL_LOCAL;
  if (local && process.env.NODE_ENV === "development" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(local)) return local;
  return BASE_URL[entornoLucode()];
}

type LlamadaCruda = { ok: true; json: Record<string, unknown> } | { ok: false; motivo: MotivoErrorLucode; detalle: string };

/** `llave`: la de una empresa aliada (ADR-0683, del Vault); sin ella, la de CAYLA (`LUCODE_TOKEN`). */
async function llamar(ruta: string, body: unknown, llave?: string): Promise<LlamadaCruda> {
  const token = llave ?? process.env.LUCODE_TOKEN;
  if (!token) {
    return { ok: false, motivo: "sin_credenciales", detalle: "Falta LUCODE_TOKEN en el entorno" };
  }

  let respuesta: Response;
  try {
    // 15s: transmitir a SUNAT es más lento que consultar un padrón — no se
    // corta tan agresivo como padron.ts (5s), pero tampoco se deja colgado
    // indefinidamente a quien está cerrando una venta.
    respuesta = await fetch(`${baseUrl()}${ruta}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
  } catch (e) {
    // A la pantalla le basta «no respondió»; al log, el motivo real (vencido, DNS, certificado…).
    capturarError("lucode: sin respuesta", e, { ruta });
    return { ok: false, motivo: "sin_respuesta", detalle: "Lucode no respondió a tiempo" };
  }

  if (respuesta.status === 401 || respuesta.status === 403) {
    return { ok: false, motivo: "credenciales_invalidas", detalle: "Lucode rechazó el token" };
  }

  let json: Record<string, unknown>;
  try {
    json = (await respuesta.json()) as Record<string, unknown>;
  } catch (e) {
    capturarError("lucode: respuesta que no es JSON", e, { ruta, status: respuesta.status });
    return { ok: false, motivo: "sin_respuesta", detalle: "Lucode devolvió algo que no es JSON" };
  }

  if (!respuesta.ok) {
    return {
      ok: false,
      motivo: "rechazado_por_lucode",
      detalle: typeof json.message === "string" ? json.message : `Lucode respondió ${respuesta.status}`,
    };
  }
  return { ok: true, json };
}

function traducirEstado(json: Record<string, unknown>): ResultadoLucode {
  const payload = (json.payload as Record<string, unknown>) ?? {};
  const estadoCrudo = String(payload.estado ?? "").toUpperCase();
  const estado: "ACEPTADO" | "PENDIENTE" | "RECHAZADO" =
    estadoCrudo === "ACEPTADO" ? "ACEPTADO" : estadoCrudo === "RECHAZADO" ? "RECHAZADO" : "PENDIENTE";
  const pdf = (payload.pdf as Record<string, unknown>) ?? {};
  return {
    ok: true,
    estado,
    entorno: entornoLucode(),
    hash: typeof payload.hash === "string" ? payload.hash : null,
    xmlUrl: typeof payload.xml === "string" ? payload.xml : null,
    cdrUrl: typeof payload.cdr === "string" ? payload.cdr : null,
    pdfUrl: typeof pdf.a4 === "string" ? pdf.a4 : typeof pdf.ticket === "string" ? pdf.ticket : null,
    mensaje: typeof json.message === "string" ? json.message : null,
  };
}

/** Transmite un comprobante ya reservado. Devuelve el estado REAL que Lucode
 *  reporta — nunca asume "aceptado" solo porque la llamada respondió 200: la
 *  aceptación es de SUNAT, no de Lucode, y a veces llega como PENDIENTE para
 *  consultar después con `consultarEstadoLucode`. */
export async function emitirDocumentoLucode(c: DatosComprobante): Promise<ResultadoLucode> {
  const r = await llamar("/api/v3/documents", payloadDe(c));
  if (!r.ok) return r;
  return traducirEstado(r.json);
}

/** Estados de ANULACIÓN de Lucode. Son un vocabulario aparte del de emisión
 *  (ACEPTADO/PENDIENTE/RECHAZADO) y por eso NO se leen con `traducirEstado`:
 *  ese mapea a PENDIENTE todo lo que no reconoce, así que un "ANULADO" real
 *  se leería como "sigue en trámite" para siempre. */
export type EstadoAnulacion = "confirmada" | "en_tramite" | "no_anulado";

/** Traduce el `payload.estado` crudo de /status al vocabulario de anulación.
 *  Pura a propósito: es la única parte de esto que se puede probar sin red.
 *
 *  Solo `ANULADO` cuenta como confirmada — y de forma deliberada, cualquier
 *  cosa que no reconozcamos NO se da por anulada. Equivocarse hacia
 *  "todavía no" cuesta una consulta más; equivocarse hacia "ya está" deja un
 *  documento vivo ante SUNAT marcado como dado de baja.
 *
 *  Verificado contra producción el 2026-09-09: `ANULANDO` es el estado real
 *  que devuelve mientras SUNAT procesa el resumen diario. `ANULADO` es la
 *  contraparte esperada y todavía no se vio con los ojos. */
export function interpretarEstadoAnulacion(estadoCrudo: string | null | undefined): EstadoAnulacion {
  const e = String(estadoCrudo ?? "").trim().toUpperCase();
  if (e === "ANULADO") return "confirmada";
  if (e === "ANULANDO") return "en_tramite";
  return "no_anulado";
}

export type ResultadoAnulacionConsultada =
  | { ok: true; anulacion: EstadoAnulacion; estadoCrudo: string; mensaje: string | null }
  | { ok: false; motivo: MotivoErrorLucode; detalle: string };

/** Consulta si una baja ya pedida terminó. Solo lee: no vuelve a pedir la
 *  baja, porque reenviar un resumen diario ya enviado es otro documento
 *  tributario, no un reintento. */
export async function consultarAnulacionLucode(
  tipo: TipoDocumentoLucode,
  serie: string,
  numero: number
): Promise<ResultadoAnulacionConsultada> {
  const r = await llamar("/api/v3/status", { documento: tipo, serie, numero });
  if (!r.ok) return r;
  const payload = (r.json.payload as Record<string, unknown>) ?? {};
  const estadoCrudo = String(payload.estado ?? "");
  return {
    ok: true,
    anulacion: interpretarEstadoAnulacion(estadoCrudo),
    estadoCrudo,
    mensaje: typeof r.json.message === "string" ? r.json.message : null,
  };
}

export async function consultarEstadoLucode(tipo: TipoDocumentoLucode, serie: string, numero: number): Promise<ResultadoLucode> {
  const r = await llamar("/api/v3/status", { documento: tipo, serie, numero });
  if (!r.ok) return r;
  return traducirEstado(r.json);
}

// ---------------------------------------------------------------------------------------------------------------------
// Guía de remisión remitente (ADR-0745): el papel que viaja con una caja entre dos sedes de la MISMA empresa (motivo 04),
// llevada por una empresa de transporte público (modalidad 01) o en vehículo propio (modalidad 02, ADR-0748).
// ---------------------------------------------------------------------------------------------------------------------

export type PuntoDeGuiaLucode = { ubigeo: string; direccion: string; codigoEstablecimiento: string };

export type DatosGuia = {
  serie: string;
  numero: number;
  /** `AAAA-MM-DD`, el día de Lima en que se reservó. */
  fechaEmision: string;
  /** `HH:mm` en hora de Lima. */
  horaEmision: string;
  /** 01 transporte público (una empresa lleva la caja), 02 privado (vehículo propio). Sin dato, público. */
  modalidad?: "01" | "02";
  /** Público: `AAAA-MM-DD`, cuándo se entrega la caja al transportista. */
  fechaEntregaATransportista?: string | null;
  /** Privado: `AAAA-MM-DD`, cuándo sale la caja (art. 19, num. 6, de la RS 188-2010). */
  fechaInicioTraslado?: string | null;
  destinatario: { tipoDeDocumento: string; numeroDeDocumento: string; denominacion: string; direccion: string };
  puntoDePartida: PuntoDeGuiaLucode;
  puntoDeLlegada: PuntoDeGuiaLucode;
  pesoBrutoTotal: number;
  numeroDeBultos: number;
  observaciones?: string | null;
  transportista?: {
    ruc: string;
    denominacion: string;
    numeroRegistroMtc?: string | null;
    numeroAutorizacion?: string | null;
    codigoEntidadAutorizadora?: string | null;
  } | null;
  /** Privado: la placa del vehículo y quien maneja (art. 19, num. 8), y si es auto o moto (num. 10). */
  vehiculo?: { placa: string } | null;
  conductor?: { tipoDeDocumento: string; numeroDeDocumento: string; nombres: string; apellidos: string; licencia: string } | null;
  vehiculoM1L?: boolean;
  items: { codigoInterno: string; descripcion: string; unidadDeMedida: string; cantidad: number }[];
};

/** Lo que Lucode recibe en `POST /api/v3/dispatches`. Los datos opcionales del transportista solo viajan si se tienen. */
export function payloadGuiaDe(g: DatosGuia): Record<string, unknown> {
  const privado = g.modalidad === "02";
  const punto = (p: PuntoDeGuiaLucode) => ({ ubigeo: p.ubigeo, direccion: p.direccion, codigo_establecimiento: p.codigoEstablecimiento });
  const cuerpo: Record<string, unknown> = {
    documento: "guia_remision_remitente",
    serie: g.serie,
    numero: g.numero,
    fecha_de_emision: g.fechaEmision,
    hora_de_emision: `${g.horaEmision}:00`,
    motivo_de_traslado: "04", // traslado entre establecimientos de la misma empresa (catálogo 20)
    modalidad_de_transporte: privado ? "02" : "01", // catálogo 18: 01 público, 02 privado
    destinatario_tipo_de_documento: g.destinatario.tipoDeDocumento,
    destinatario_numero_de_documento: g.destinatario.numeroDeDocumento,
    destinatario_denominacion: g.destinatario.denominacion,
    destinatario_direccion: g.destinatario.direccion,
    punto_de_partida: punto(g.puntoDePartida),
    punto_de_llegada: punto(g.puntoDeLlegada),
    peso_bruto_total: g.pesoBrutoTotal.toFixed(3),
    peso_bruto_unidad_de_medida: "KGM",
    numero_de_bultos: g.numeroDeBultos,
    items: g.items.map((i) => ({
      codigo_interno: i.codigoInterno,
      descripcion: i.descripcion,
      unidad_de_medida: i.unidadDeMedida,
      cantidad: i.cantidad,
    })),
  };
  if (privado) {
    cuerpo.fecha_inicio_de_traslado = g.fechaInicioTraslado;
    const autoOMoto = Boolean(g.vehiculoM1L);
    cuerpo.indicador_vehiculo_m1_l = autoOMoto;
    // En un auto o una moto (categoría M1 o L) la guía lleva SOLO la marca: SUNAT rechaza el vehículo principal (error 3354) y el conductor
    // principal (3455) junto a ella. Le pasó a T003-1, la primera guía privada de producción (2026-12-17); el sandbox de Lucode lo aceptaba.
    // El ERP igual guarda la placa y quién maneja: son de CAYLA, no del papel.
    const c = autoOMoto ? null : g.conductor;
    if (c) {
      cuerpo.conductores = [
        {
          conductor: "principal",
          tipo_de_documento: c.tipoDeDocumento,
          numero_de_documento: c.numeroDeDocumento,
          nombres: c.nombres,
          apellidos: c.apellidos,
          numero_licencia_conducir: c.licencia,
        },
      ];
    }
    if (g.vehiculo && !autoOMoto) cuerpo.vehiculos = [{ vehiculo: "principal", numero_de_placa: g.vehiculo.placa }];
  } else {
    cuerpo.fecha_entrega_a_transportista = g.fechaEntregaATransportista;
    const t = g.transportista;
    if (t) {
      const transportista: Record<string, unknown> = { ruc: t.ruc, denominacion: t.denominacion };
      if (t.numeroRegistroMtc) transportista.numero_registro_MTC = t.numeroRegistroMtc;
      if (t.numeroAutorizacion) transportista.numero_autorizacion = t.numeroAutorizacion;
      if (t.codigoEntidadAutorizadora) transportista.codigo_entidad_autorizadora = t.codigoEntidadAutorizadora;
      cuerpo.transportista = transportista;
    }
  }
  if (g.observaciones?.trim()) cuerpo.observaciones = g.observaciones.trim();
  return cuerpo;
}

/** La respuesta de una guía se lee como la de un comprobante, y además acepta el PDF como un solo enlace. */
function traducirEstadoGuia(json: Record<string, unknown>): ResultadoLucode {
  const r = traducirEstado(json);
  if (r.ok && r.pdfUrl === null) {
    const pdf = ((json.payload as Record<string, unknown> | undefined) ?? {}).pdf;
    if (typeof pdf === "string" && pdf !== "") return { ...r, pdfUrl: pdf };
  }
  return r;
}

/** Transmite una guía ya reservada. Lucode puede contestar «generado» sin decir si SUNAT ya la aceptó: eso queda PENDIENTE y se
 *  confirma después con `consultarGuiaLucode`; nunca se da por aceptada una respuesta que no lo dice. */
export async function emitirGuiaLucode(g: DatosGuia): Promise<ResultadoLucode> {
  const r = await llamar("/api/v3/dispatches", payloadGuiaDe(g));
  if (!r.ok) return r;
  return traducirEstadoGuia(r.json);
}

/** Pregunta cómo va una guía que ya está en Lucode. */
export async function consultarGuiaLucode(serie: string, numero: number): Promise<ResultadoLucode> {
  const r = await llamar("/api/v3/status", { documento: "guia_remision_remitente", serie, numero });
  if (!r.ok) return r;
  return traducirEstadoGuia(r.json);
}

/** Prueba la llave de Lucode de una empresa aliada (ADR-0683) sin emitir nada: pregunta el estado de una boleta que no existe
 *  (B999-1). Lucode solo rechaza con 401/403 una llave mala; cualquier otra respuesta (aunque diga «no encontrado») prueba que la
 *  aceptó. Si no responde, no se sabe: `null`, y la conexión se queda como estaba (principio 9). */
export async function probarLlaveLucode(llave: string): Promise<{ aceptada: boolean | null; entorno: EntornoLucode }> {
  const r = await llamar("/api/v3/status", { documento: "boleta", serie: "B999", numero: 1 }, llave);
  const entorno = entornoLucode();
  if (r.ok) return { aceptada: true, entorno };
  if (r.motivo === "credenciales_invalidas") return { aceptada: false, entorno };
  if (r.motivo === "rechazado_por_lucode") return { aceptada: true, entorno };
  return { aceptada: null, entorno };
}

/** Si una dirección que vino en una respuesta de Lucode es de Lucode: `https` en `apisunat.pe` (así salen las de producción
 *  y del sandbox: `https://app.apisunat.pe/xml/…`), o el mismo origen que se está usando (el Lucode falso de las pruebas).
 *  Lo que no lo es no se descarga: el servidor no sale a una dirección que no conoce porque una respuesta la nombró. */
export function esDireccionDeLucode(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol === "https:" && (u.hostname === "apisunat.pe" || u.hostname.endsWith(".apisunat.pe"))) return true;
  return u.origin === new URL(baseUrl()).origin;
}

/** Baja el XML firmado de un comprobante (la dirección que devuelve `/api/v3/status`), para comparar lo que Lucode tiene
 *  con lo nuestro (ADR-0378). Solo lee. 10 s y 2 MB como techo: un XML de boleta pesa unos 8 KB. */
export async function descargarXmlLucode(url: string): Promise<{ ok: true; xml: string } | { ok: false; detalle: string }> {
  if (!esDireccionDeLucode(url)) return { ok: false, detalle: "la dirección del XML no es de Lucode" };
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000), cache: "no-store" });
    if (!r.ok) return { ok: false, detalle: `Lucode respondió ${r.status} al pedir el XML` };
    const xml = await r.text();
    if (xml.length > 2_000_000) return { ok: false, detalle: "el XML es demasiado grande" };
    return { ok: true, xml };
  } catch (e) {
    capturarError("lucode: no se pudo bajar el XML", e);
    return { ok: false, detalle: "Lucode no entregó el XML a tiempo" };
  }
}

/** Comunicación de Baja — el camino de SUNAT para anular facturas y notas.
 *  NO sirve para boletas: esas van por el resumen diario, ver
 *  `anularBoletaLucode`. El tipo lo hace imposible, no es una convención. */
export async function anularDocumentoLucode(
  tipo: Exclude<TipoDocumentoLucode, "boleta">,
  serie: string,
  numero: number,
  motivo: string
): Promise<ResultadoLucode> {
  // La forma NO es plana. El `documento` de la raíz es el tipo del documento
  // que se está EMITIENDO —una comunicación de baja es un documento tributario
  // propio— y el comprobante que se da de baja va anidado en
  // `documento_afectado` (singular, objeto; el resumen diario de boletas usa
  // una lista, este no). Mandarlo plano devuelve "El campo documento
  // seleccionado no es válido". Verificado contra el sandbox real el
  // 2026-09-09. El campo del motivo es `motivo` y va en la raíz, no adentro.
  const r = await llamar("/api/v3/voided", {
    documento: "comunicacion_baja",
    motivo,
    documento_afectado: { documento: tipo, serie, numero: String(numero) },
  });
  if (!r.ok) return r;
  return traducirEstado(r.json);
}

/** Resumen Diario — el ÚNICO camino para dar de baja una boleta. SUNAT no
 *  acepta comunicación de baja individual para boletas, y el resumen se
 *  procesa de forma diferida: por eso la respuesta puede volver PENDIENTE y
 *  quien llama no debe leer eso como "ya está anulada".
 *
 *  La forma del cuerpo NO es la de /voided: el resumen es un documento propio
 *  ("resumen_diario") que ENVUELVE una lista de documentos afectados. Mandarlo
 *  plano —serie/numero en la raíz, como hacía la primera versión de esto—
 *  devuelve `Undefined array key "documentos_afectados"`. Verificado contra el
 *  sandbox real el 2026-09-09, no solo contra la documentación.
 *
 *  Se manda UN documento por llamada aunque el campo sea una lista: agrupar
 *  varias bajas en un mismo resumen ataría el resultado de todas a una sola
 *  respuesta, y no se sabría cuál falló. */
export async function anularBoletaLucode(serie: string, numero: number): Promise<ResultadoLucode> {
  const r = await llamar("/api/v3/daily-summary", {
    documento: "resumen_diario",
    documentos_afectados: [
      { accion_resumen: "anular", documento: "boleta", serie, numero: String(numero) },
    ],
  });
  if (!r.ok) return r;
  return traducirEstado(r.json);
}
