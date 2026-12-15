// Rutas relativas (sin `@/`): lo prueba `transmitir-guia.test.ts` en vitest, que no tiene el alias.
import { consultarGuiaLucode, emitirGuiaLucode, fechaDeLima, type ResultadoLucode } from "./lucode";
import { capturarError } from "./errores";
import { esYaEmitido } from "./ya-emitido-reglas";
import { leerGuiaDelTraslado, rpcLibre, type Cliente, type ErrorRpc } from "./guias-remision-lecturas";
import {
  datosDeGuiaParaLucode,
  datosQueNoSalieron,
  errorDeEmisionDeGuia,
  errorDeNotaDeGuia,
  limpiarNotaDeGuia,
  numeroDeGuia,
  type EstadoGuia,
} from "./guias-remision-reglas";

// Reservar y transmitir la guía de remisión de un traslado (ADR-0745). Solo servidor: llama a Lucode con el token. Lo usa
// `POST /api/lucode/guia` (emitir, corregir y reintentar desde la hoja del traslado). Devuelve el status HTTP y el cuerpo.
//
// CONTRATO
//   PROMETE: la guía se reserva en la base ANTES de llamar a Lucode (el número ya es de ese traslado) y lo que responde SUNAT queda
//            guardado con su ambiente, por la llave de servicio (ADR-0675). Una guía aceptada no se vuelve a enviar; una ya enviada se
//            CONSULTA, no se reenvía (reenviar el mismo número es lo que Lucode contesta con «fue emitido anteriormente»). Si Lucode no
//            responde, la guía queda pendiente con su intento y su motivo anotados, y el traslado no se entera: la caja ya salió.
//   ASUME:   `supabase` trae la sesión de quien pide (la base decide si puede: solo la sede que envía y los líderes); `servidor` es la
//            llave de servicio, creada por quien llama ANTES de transmitir, para no mandar a SUNAT lo que después no se pueda guardar.
//   NO HACE: no frena ni cambia el traslado; no anula guías (se emite otra, BACKLOG); no maneja vehículo propio.
//
export type { Cliente } from "./guias-remision-lecturas";
export type Respuesta = { status: number; body: Record<string, unknown> };

/** Lo que pide la hoja para emitir una guía nueva. */
export type PedidoDeGuia = {
  transferenciaId: string;
  transportistaRuc: string;
  /** `AAAA-MM-DD`. */
  fechaEntrega: string;
  pesoKg: number;
  bultos: number;
  observaciones?: string | null;
};

/** Un error de la base como respuesta: sus textos ya están en palabras de tienda. 42501 es «no puedes»; lo demás, un pedido que no se pudo atender. */
function errorDeBase(e: NonNullable<ErrorRpc>): Respuesta {
  const status = e.code === "42501" ? 403 : 400;
  return { status, body: { error: e.message, pista: e.hint ?? null } };
}

/** Reserva la guía del traslado (o la corrige, si todavía no salió a SUNAT) y la transmite. */
export async function emitirGuiaDelTraslado(supabase: Cliente, servidor: Cliente, pedido: PedidoDeGuia): Promise<Respuesta> {
  const invalido = errorDeEmisionDeGuia({
    fechaEntrega: pedido.fechaEntrega,
    hoy: fechaDeLima(),
    pesoKg: pedido.pesoKg,
    bultos: pedido.bultos,
    rucTransportista: pedido.transportistaRuc,
  });
  if (invalido) return { status: 400, body: { error: invalido } };
  // La nota se limpia ANTES de la base: un carácter nulo o una nota larga no deben llegar como texto crudo de Postgres, y los de control
  // invalidarían el XML que sale a SUNAT.
  const observaciones = limpiarNotaDeGuia(pedido.observaciones);
  const notaMala = errorDeNotaDeGuia(observaciones);
  if (notaMala) return { status: 400, body: { error: notaMala } };

  const { data, error } = await rpcLibre(supabase)("reservar_guia_traslado", {
    p_transferencia_id: pedido.transferenciaId,
    p_transportista_ruc: pedido.transportistaRuc,
    p_fecha_entrega: pedido.fechaEntrega,
    p_peso_bruto: pedido.pesoKg,
    p_bultos: pedido.bultos,
    p_observaciones: observaciones,
  });
  if (error) return errorDeBase(error);
  if (typeof data !== "string") return { status: 500, body: { error: "La base no devolvió la guía que reservó." } };

  // Si la guía YA había salido (otra persona la emitió antes, o en otra pestaña), la base la devolvió tal como estaba: los datos de ESTE
  // pedido no se aplicaron, y quien lo hizo debe saberlo (si no, cree que declaró un peso que el papel legal no dice).
  const previa = await leerGuiaDelTraslado(supabase, pedido.transferenciaId);
  const salioCon = previa.guia ? datosQueNoSalieron(previa.guia, pedido) : null;
  const r = await transmitirGuiaDelTraslado(supabase, servidor, pedido.transferenciaId);
  return salioCon && r.status === 200 ? { ...r, body: { ...r.body, salioCon } } : r;
}

/** Lo de SUNAT al vocabulario de la guía: `PENDIENTE` es «Lucode la recibió y SUNAT aún no contesta». */
export function estadoDeGuiaSegunLucode(estado: "ACEPTADO" | "PENDIENTE" | "RECHAZADO"): Exclude<EstadoGuia, "pendiente"> {
  return estado === "ACEPTADO" ? "aceptado" : estado === "RECHAZADO" ? "rechazado" : "enviado";
}

/** Transmite (o, si ya está en Lucode, consulta) la guía de un traslado. */
export async function transmitirGuiaDelTraslado(supabase: Cliente, servidor: Cliente, transferenciaId: string): Promise<Respuesta> {
  const { guia, error } = await leerGuiaDelTraslado(supabase, transferenciaId);
  if (error) return { status: 503, body: { error: "No se pudo leer la guía del traslado. Reintenta." } };
  if (!guia) return { status: 404, body: { error: "Este traslado todavía no tiene guía, o no tienes permiso para verla" } };

  if (guia.estado === "aceptado") {
    return { status: 200, body: cuerpoDe(guia.estado, guia.entorno_transmision, guia, true) };
  }

  const numero = numeroDeGuia(guia);
  // Una guía que Lucode ya recibió se pregunta, no se reenvía: el mismo número otra vez es «fue emitido anteriormente».
  let resultado: ResultadoLucode =
    guia.estado === "enviado" ? await consultarGuiaLucode(guia.serie, guia.numero) : await emitirGuiaLucode(datosDeGuiaParaLucode(guia));

  // «Ese número ya fue emitido» no es un rechazo (ADR-0378, igual que los comprobantes): un envío anterior que el ERP dio por perdido sí
  // llegó. Se le pregunta a Lucode qué tiene y se guarda lo que dice SUNAT.
  if (!resultado.ok && resultado.motivo === "rechazado_por_lucode" && esYaEmitido(resultado.detalle, guia.serie, guia.numero)) {
    resultado = await consultarGuiaLucode(guia.serie, guia.numero);
  }

  if (!resultado.ok) {
    // Un problema de red, de credenciales o un «JSON mal armado» de Lucode no es un rechazo de SUNAT: la guía sigue como estaba, con el
    // intento y el motivo anotados, y se puede volver a intentar.
    // Se anota el detalle en palabras de tienda (la guía lo muestra tal cual); el motivo técnico viaja en la respuesta.
    const { error: errFallo } = await rpcLibre(servidor)("registrar_fallo_transmision_guia", { p_guia_id: guia.id, p_error: resultado.detalle });
    if (errFallo) capturarError("lucode/guia: no se pudo anotar el fallo", new Error(errFallo.message), { guia: numero });
    return { status: 502, body: { error: resultado.detalle, motivo: resultado.motivo } };
  }

  const nuevoEstado = estadoDeGuiaSegunLucode(resultado.estado);
  // Lo escribe el servidor, no la sesión (ADR-0675): la base solo le acepta este estado a la llave de servicio.
  const { error: errGuardar } = await rpcLibre(servidor)("actualizar_transmision_guia", {
    p_guia_id: guia.id,
    p_estado: nuevoEstado,
    // El ambiente de la llamada, no el de ahora: atado al resultado es imposible guardar «aceptada en producción» de algo del sandbox.
    p_entorno: resultado.entorno,
    p_respuesta: resultado,
    p_hash: resultado.hash ?? undefined,
    p_xml_url: resultado.xmlUrl ?? undefined,
    p_cdr_url: resultado.cdrUrl ?? undefined,
    p_pdf_url: resultado.pdfUrl ?? undefined,
    p_motivo_rechazo: resultado.estado === "RECHAZADO" ? (resultado.mensaje ?? undefined) : undefined,
  });
  if (errGuardar) {
    // Lucode SÍ la recibió: perder este registro sería peor que un error de pantalla. Se avisa con el detalle para reintentar solo el
    // guardado (volver a pedir la guía la CONSULTA, no la reenvía).
    capturarError("lucode/guia: transmitida pero sin guardar", new Error(errGuardar.message), {
      guia: numero,
      estado_sunat: resultado.estado,
      entorno: resultado.entorno,
    });
    return { status: 500, body: { error: `Lucode la recibió (${resultado.estado}) pero no se pudo guardar el resultado: ${errGuardar.message}` } };
  }

  return {
    status: 200,
    body: cuerpoDe(nuevoEstado, resultado.entorno, {
      serie: guia.serie,
      numero: guia.numero,
      xml_url: resultado.xmlUrl,
      cdr_url: resultado.cdrUrl,
      pdf_url: resultado.pdfUrl,
      motivo_rechazo: resultado.estado === "RECHAZADO" ? resultado.mensaje : null,
    }),
  };
}

function cuerpoDe(
  estado: EstadoGuia,
  entorno: string | null,
  g: { serie: string; numero: number; xml_url: string | null; cdr_url: string | null; pdf_url: string | null; motivo_rechazo: string | null },
  yaAceptada = false,
): Record<string, unknown> {
  return {
    estado,
    entorno,
    numero: numeroDeGuia(g),
    xmlUrl: g.xml_url,
    cdrUrl: g.cdr_url,
    pdfUrl: g.pdf_url,
    motivoRechazo: g.motivo_rechazo,
    yaAceptada,
  };
}
