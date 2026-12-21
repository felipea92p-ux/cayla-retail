// Rutas relativas (sin `@/`): lo prueba `transmitir-guia.test.ts` en vitest, que no tiene el alias.
import { consultarGuiaLucode, emitirGuiaLucode, fechaDeLima, type ResultadoLucode } from "./lucode";
import { capturarError } from "./errores";
import { esYaEmitido } from "./ya-emitido-reglas";
import { leerGuia, leerGuiaDelTraslado, rpcLibre, type Cliente, type ErrorRpc } from "./guias-remision-lecturas";
import {
  corrigeConOtroNumero,
  datosDeGuiaParaLucode,
  datosQueNoSalieron,
  errorDeEmisionDeGuia,
  errorDeNotaDeGuia,
  errorDeReenvioDeGuia,
  fechaDelTraslado,
  guiaEsDeOtroDia,
  limpiarNotaDeGuia,
  MOTIVOS_DE_BAJA,
  numeroDeGuia,
  type EstadoGuia,
  type GuiaRemision,
  type Modalidad,
} from "./guias-remision-reglas";

// Reservar y transmitir la guía de remisión de un traslado (ADR-0745). Solo servidor: llama a Lucode con el token. Lo usa
// `POST /api/lucode/guia` (emitir, corregir y reintentar desde la hoja del traslado). Devuelve el status HTTP y el cuerpo.
//
// CONTRATO
//   PROMETE: la guía se reserva en la base ANTES de llamar a Lucode (el número ya es de ese traslado) y lo que responde SUNAT queda
//            guardado con su ambiente, por la llave de servicio (ADR-0675). Una guía aceptada no se vuelve a enviar; una ya enviada se
//            CONSULTA, no se reenvía (reenviar el mismo número es lo que Lucode contesta con «fue emitido anteriormente»). Si Lucode no
//            responde, la guía queda pendiente con su intento y su motivo anotados, y el traslado no se entera: la caja ya salió. Una guía
//            que no llegó a SUNAT y es de otro día se fecha de hoy antes de reenviarla (Lucode no acepta otra); si Lucode ya la tenía de
//            un envío que se creyó perdido, se guarda lo que diga SUNAT y no se toca su fecha.
//   ASUME:   `supabase` trae la sesión de quien pide (la base decide si puede: solo la sede que envía y los líderes); `servidor` es la
//            llave de servicio, creada por quien llama ANTES de transmitir, para no mandar a SUNAT lo que después no se pueda guardar.
//            Desde ADR-0748 también la guía sin traslado (categorías y cantidades, sin tocar el stock) y el transporte privado.
//   NO HACE: no frena ni cambia el traslado. No da de baja una guía en SUNAT: eso se hace en SUNAT Operaciones en Línea con la clave SOL
//            (RS 255-2015, art. 8; no hay servicio para hacerlo desde aquí); el ERP solo lo ANOTA (`registrarBajaDeGuia`, 20261217224000).
//
export type { Cliente } from "./guias-remision-lecturas";
export type Respuesta = { status: number; body: Record<string, unknown> };

/** Lo que pide la hoja para emitir (o corregir) una guía. Con `transferenciaId`, la de un traslado; con `guiaId`, corrige una ya guardada;
 *  sin ninguno, una guía nueva sin traslado entre `origenId` y `destinoId`, con sus `lineas` por categoría (ADR-0748). */
export type PedidoDeGuia = {
  transferenciaId?: string | null;
  guiaId?: string | null;
  origenId?: string | null;
  destinoId?: string | null;
  lineas?: { categoriaId: string; cantidad: number }[] | null;
  /** Sin dato, público (lo de ADR-0745). */
  modalidad?: Modalidad;
  transportistaRuc?: string;
  /** Privado en un auto o una moto: sin placa ni conductor (20261217224000). */
  autoOMoto?: boolean;
  placa?: string;
  conductorDocumento?: string;
  /** `AAAA-MM-DD`: la entrega al transportista (público) o la salida (privado). */
  fechaEntrega: string;
  pesoKg: number;
  bultos: number;
  observaciones?: string | null;
  /** La clave con que la hoja pidió una guía sin traslado: la misma clave dos veces es la misma guía (doble clic, reintento). */
  clave?: string | null;
};

/** Un error de la base como respuesta: sus textos ya están en palabras de tienda. 42501 es «no puedes»; lo demás, un pedido que no se pudo atender. */
function errorDeBase(e: NonNullable<ErrorRpc>): Respuesta {
  const status = e.code === "42501" ? 403 : 400;
  return { status, body: { error: e.message, pista: e.hint ?? null } };
}

/** Reserva la guía (o la corrige, si todavía no salió a SUNAT) y la transmite. */
export async function emitirGuia(supabase: Cliente, servidor: Cliente, pedido: PedidoDeGuia): Promise<Respuesta> {
  const modalidad: Modalidad = pedido.modalidad ?? "01";
  const invalido = errorDeEmisionDeGuia({
    modalidad,
    fechaEntrega: pedido.fechaEntrega,
    hoy: fechaDeLima(),
    pesoKg: pedido.pesoKg,
    bultos: pedido.bultos,
    rucTransportista: pedido.transportistaRuc,
    autoOMoto: pedido.autoOMoto,
    placa: pedido.placa,
    conductorDocumento: pedido.conductorDocumento,
  });
  if (invalido) return { status: 400, body: { error: invalido } };
  // La nota se limpia ANTES de la base: un carácter nulo o una nota larga no deben llegar como texto crudo de Postgres, y los de control
  // invalidarían el XML que sale a SUNAT.
  const observaciones = limpiarNotaDeGuia(pedido.observaciones);
  const notaMala = errorDeNotaDeGuia(observaciones);
  if (notaMala) return { status: 400, body: { error: notaMala } };

  // Un envío anterior que el ERP dio por perdido pudo llegar: se pregunta ANTES de corregir, para no escribir encima de lo que SUNAT ya tiene.
  const antes = pedido.guiaId
    ? await leerGuia(supabase, pedido.guiaId)
    : pedido.transferenciaId
      ? await leerGuiaDelTraslado(supabase, pedido.transferenciaId)
      : { guia: null, error: null };
  if (antes.guia?.estado === "pendiente" && antes.guia.intentos_transmision > 0) {
    const enLucode = await consultarGuiaLucode(antes.guia.serie, antes.guia.numero);
    if (enLucode.ok) {
      const guardado = await guardarResultado(servidor, antes.guia, enLucode);
      if (guardado.status !== 200) return guardado;
    }
  }

  const privado = modalidad === "02";
  const autoOMoto = privado && Boolean(pedido.autoOMoto);
  const { data, error } = await reservar(supabase, {
    p_transferencia_id: pedido.transferenciaId ?? null,
    p_guia_id: pedido.guiaId ?? null,
    p_ubicacion_origen_id: pedido.origenId ?? null,
    p_ubicacion_destino_id: pedido.destinoId ?? null,
    p_lineas: pedido.lineas ? pedido.lineas.map((l) => ({ categoria_id: l.categoriaId, cantidad: l.cantidad })) : null,
    p_modalidad: modalidad,
    p_transportista_ruc: privado ? null : (pedido.transportistaRuc ?? null),
    p_placa: privado && !autoOMoto ? (pedido.placa ?? null) : null,
    p_conductor_documento: privado && !autoOMoto ? (pedido.conductorDocumento ?? null) : null,
    // Solo se manda si es verdad: la base publicada antes de 20261217224000 no conoce el argumento y una guía sin él sigue andando.
    ...(autoOMoto ? { p_auto_o_moto: true } : {}),
    p_fecha: pedido.fechaEntrega,
    p_peso_bruto: pedido.pesoKg,
    p_bultos: pedido.bultos,
    p_observaciones: observaciones,
    p_clave: pedido.clave ?? null,
  });
  if (error) return errorDeBase(error);
  if (typeof data !== "string") return { status: 500, body: { error: "La base no devolvió la guía que reservó." } };

  // Si la guía YA había salido (otra persona la emitió antes, o en otra pestaña), la base la devolvió tal como estaba: los datos de ESTE
  // pedido no se aplicaron, y quien lo hizo debe saberlo (si no, cree que declaró un peso que el papel legal no dice).
  const previa = await leerGuia(supabase, data);
  const salioCon = previa.guia ? datosQueNoSalieron(previa.guia, { ...pedido, modalidad, autoOMoto }) : null;
  const r = await transmitirGuia(supabase, servidor, data);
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
  return transmitirGuia(supabase, servidor, guia.id, guia);
}

/** Transmite (o, si ya está en Lucode, consulta) una guía por su id, con traslado o sin él. */
export async function transmitirGuia(supabase: Cliente, servidor: Cliente, guiaId: string, leida?: GuiaRemision): Promise<Respuesta> {
  let guia: GuiaRemision | null = leida ?? null;
  let error: string | null = null;
  if (!guia) ({ guia, error } = await leerGuia(supabase, guiaId));
  if (error) return { status: 503, body: { error: "No se pudo leer la guía. Reintenta." } };
  if (!guia) return { status: 404, body: { error: "No encontramos esa guía, o no tienes permiso para verla" } };

  // Una dada de baja no vuelve a salir con su número: SUNAT ya la tiene de baja. Se emite otra, con el número siguiente (20261217224000).
  if (guia.estado === "anulado") {
    return { status: 409, body: { error: `La guía ${numeroDeGuia(guia)} se dio de baja. Emite otra: sale con el número siguiente.` } };
  }
  // Una rechazada no se reenvía tal cual: Lucode ya tiene ese número, y los mismos datos volverían a ser rechazados. Se corrige (la base le da
  // el número siguiente, 20261217201000) y recién ahí sale.
  if (corrigeConOtroNumero(guia.estado)) {
    return { status: 409, body: { error: `SUNAT rechazó la guía ${numeroDeGuia(guia)}. Corrígela: sale con el número siguiente.` } };
  }

  if (guiaEsDeOtroDia(guia, fechaDeLima())) {
    // Si el envío que se creyó perdido sí llegó, se guarda lo que diga SUNAT: esa guía ya tiene su fecha y no se toca.
    if (guia.estado === "pendiente" && guia.intentos_transmision > 0) {
      const enLucode = await consultarGuiaLucode(guia.serie, guia.numero);
      if (enLucode.ok) return guardarResultado(servidor, guia, enLucode);
      // «No existe en nuestros registros» es un rechazo de Lucode: entonces sí se fecha de hoy. Cualquier otro tropiezo no dice si la tiene.
      if (enLucode.motivo !== "rechazado_por_lucode") return anotarFallo(servidor, guia, enLucode);
    }
    const vieja = errorDeReenvioDeGuia(guia, fechaDeLima());
    if (vieja) return { status: 409, body: { error: vieja } };
    // La misma corrección que hace «Corregir y reenviar», con los datos que ya tiene: la base le pone la fecha de hoy.
    // Sin líneas: la base conserva las que tenía (las del traslado, o las categorías de una guía sin traslado).
    const refechada = await reservar(supabase, {
      p_guia_id: guia.id,
      p_modalidad: guia.modalidad_transporte ?? "01",
      p_transportista_ruc: guia.transportista_ruc,
      p_placa: guia.vehiculo?.placa ?? null,
      p_conductor_documento: guia.conductor?.numero_documento ?? null,
      // Una privada sin vehículo es de auto o moto: se vuelve a fechar igual.
      ...(guia.modalidad_transporte === "02" && !guia.vehiculo ? { p_auto_o_moto: true } : {}),
      p_fecha: fechaDelTraslado(guia),
      p_peso_bruto: Number(guia.peso_bruto_total),
      p_bultos: guia.numero_bultos,
      p_observaciones: guia.observaciones,
    });
    if (refechada.error) return errorDeBase(refechada.error);
    ({ guia, error } = await leerGuia(supabase, guia.id));
    if (error || !guia) return { status: 503, body: { error: "No se pudo leer la guía. Reintenta." } };
  }

  if (guia.estado === "aceptado") {
    return { status: 200, body: cuerpoDe(guia.estado, guia.entorno_transmision, guia, true) };
  }

  // Una guía que Lucode ya recibió se pregunta, no se reenvía: el mismo número otra vez es «fue emitido anteriormente».
  let resultado: ResultadoLucode =
    guia.estado === "enviado" ? await consultarGuiaLucode(guia.serie, guia.numero) : await emitirGuiaLucode(datosDeGuiaParaLucode(guia));

  // «Ese número ya fue emitido» no es un rechazo (ADR-0378, igual que los comprobantes): un envío anterior que el ERP dio por perdido sí
  // llegó. Se le pregunta a Lucode qué tiene y se guarda lo que dice SUNAT.
  if (!resultado.ok && resultado.motivo === "rechazado_por_lucode" && esYaEmitido(resultado.detalle, guia.serie, guia.numero)) {
    resultado = await consultarGuiaLucode(guia.serie, guia.numero);
  }

  return resultado.ok ? guardarResultado(servidor, guia, resultado) : anotarFallo(servidor, guia, resultado);
}

/** Pregunta a Lucode cómo va una guía ENVIADA y guarda lo que diga SUNAT. Nunca envía nada: si la guía no está enviada, devuelve su estado tal
 *  cual. La pide la pantalla de la guía al abrirse y su botón «Preguntar»; leerla con la sesión de quien pide es lo que decide si puede. */
export async function consultarGuia(supabase: Cliente, servidor: Cliente, guiaId: string): Promise<Respuesta> {
  const { guia, error } = await leerGuia(supabase, guiaId);
  if (error) return { status: 503, body: { error: "No se pudo leer la guía. Reintenta." } };
  if (!guia) return { status: 404, body: { error: "No encontramos esa guía, o no tienes permiso para verla" } };
  if (guia.estado !== "enviado") return { status: 200, body: cuerpoDe(guia.estado, guia.entorno_transmision, guia) };
  const r = await consultarGuiaLucode(guia.serie, guia.numero);
  // Una consulta que no llegó no cambia nada de la guía (no es un intento de envío): se dice y se vuelve a preguntar después.
  if (!r.ok) return { status: 502, body: { error: r.detalle, motivo: r.motivo } };
  return guardarResultado(servidor, guia, r);
}

/** Cuánto tiempo se sigue preguntando por una guía enviada: SUNAT contesta en minutos; una que no contesta en dos días la mira una persona. */
const DIAS_PREGUNTANDO = 2;

/** Lo que hace el trabajo programado cada 5 minutos (`GET /api/lucode/reintentar`): pregunta por las guías enviadas que SUNAT todavía no
 *  contesta, las más olvidadas primero, para que una rechazada no siga diciendo «Enviada» (T003-1, 2026-12-17: rechazada en Lucode y
 *  «enviada» en el ERP). Solo con la llave de servicio: no hay sesión de persona. `hasta` corta antes de empezar otra (el tope de Vercel). */
export async function consultarGuiasEnTramite(
  servidor: Cliente,
  { limite = 3, hasta = Number.POSITIVE_INFINITY }: { limite?: number; hasta?: number } = {},
): Promise<{ consultadas: number; actualizadas: number; error?: string }> {
  const desde = new Date(Date.now() - DIAS_PREGUNTANDO * 24 * 60 * 60 * 1000).toISOString();
  const tabla = servidor.from.bind(servidor) as unknown as (t: string) => {
    select: (c: string) => {
      eq: (c: string, v: string) => {
        gte: (c: string, v: string) => {
          order: (c: string, o: { ascending: boolean; nullsFirst: boolean }) => {
            limit: (n: number) => PromiseLike<{ data: Pick<GuiaRemision, "id" | "serie" | "numero">[] | null; error: { message: string } | null }>;
          };
        };
      };
    };
  };
  const { data, error } = await tabla("guias_remision")
    .select("id, serie, numero")
    .eq("estado", "enviado")
    .gte("created_at", desde)
    .order("ultimo_intento_en", { ascending: true, nullsFirst: true })
    .limit(limite);
  if (error) {
    capturarError("lucode/guia: no se pudo leer las guías en trámite", new Error(error.message));
    return { consultadas: 0, actualizadas: 0, error: error.message };
  }
  let consultadas = 0;
  let actualizadas = 0;
  for (const guia of data ?? []) {
    if (Date.now() > hasta) break;
    consultadas++;
    const r = await consultarGuiaLucode(guia.serie, guia.numero);
    if (!r.ok) continue;
    const guardado = await guardarResultado(servidor, guia, r);
    if (guardado.status === 200 && r.estado !== "PENDIENTE") actualizadas++;
  }
  return { consultadas, actualizadas };
}

/**
 * Anota que una guía ACEPTADA se dio de baja en SUNAT Operaciones en Línea (RS 255-2015, art. 8). No manda nada a SUNAT: no hay servicio para
 * eso, y la baja la hace quien tiene la clave SOL. La base decide si se puede (la sede que la envió o un líder, una guía aceptada) y firma con
 * el responsable; la misma baja dos veces devuelve la guía sin cambiarla.
 */
export async function registrarBajaDeGuia(supabase: Cliente, guiaId: string, motivo: string): Promise<Respuesta> {
  if (!MOTIVOS_DE_BAJA.some((m) => m.clave === motivo)) {
    return { status: 400, body: { error: "Elige por qué se dio de baja: no se inició el traslado, o cambió el destinatario" } };
  }
  const { data, error } = await rpcLibre(supabase)("registrar_baja_guia_remision", { p_guia_id: guiaId, p_motivo: motivo });
  if (error) return errorDeBase(error);
  const { guia } = await leerGuia(supabase, typeof data === "string" ? data : guiaId);
  return { status: 200, body: { guiaId, estado: guia?.estado ?? "anulado", numero: guia ? numeroDeGuia(guia) : null } };
}

function reservar(supabase: Cliente, datos: Record<string, unknown>) {
  return rpcLibre(supabase)("reservar_guia_remision", datos);
}

/** Un problema de red, de credenciales o un «JSON mal armado» de Lucode no es un rechazo de SUNAT: la guía sigue como estaba, con el intento
 *  y el motivo anotados, y se puede volver a intentar. */
async function anotarFallo(servidor: Cliente, guia: GuiaRemision, fallo: Extract<ResultadoLucode, { ok: false }>): Promise<Respuesta> {
  // Se anota el detalle en palabras de tienda (la guía lo muestra tal cual); el motivo técnico viaja en la respuesta.
  const { error } = await rpcLibre(servidor)("registrar_fallo_transmision_guia", { p_guia_id: guia.id, p_error: fallo.detalle });
  if (error) capturarError("lucode/guia: no se pudo anotar el fallo", new Error(error.message), { guia: numeroDeGuia(guia) });
  return { status: 502, body: { error: fallo.detalle, motivo: fallo.motivo } };
}

/** Guarda lo que SUNAT contestó (por Lucode) y arma la respuesta para la pantalla. */
async function guardarResultado(
  servidor: Cliente,
  guia: Pick<GuiaRemision, "id" | "serie" | "numero">,
  resultado: Extract<ResultadoLucode, { ok: true }>,
): Promise<Respuesta> {
  const numero = numeroDeGuia(guia);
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
      id: guia.id,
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
  g: { id: string; serie: string; numero: number; xml_url: string | null; cdr_url: string | null; pdf_url: string | null; motivo_rechazo: string | null },
  yaAceptada = false,
): Record<string, unknown> {
  return {
    guiaId: g.id,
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
