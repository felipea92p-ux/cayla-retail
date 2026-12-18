import { createClient } from "@/lib/supabase/server";
import { crearClienteAdmin } from "@/lib/supabase-admin";
import { firmaDeEncabezados, mensajeErrorResponsable } from "@/lib/responsable-reglas";
import { emitirGuia, transmitirGuia, transmitirGuiaDelTraslado } from "@/lib/transmitir-guia";
import { capturarError } from "@/lib/errores";

// POST /api/lucode/guia
//   { guia_id } o { transferencia_id }                                  → «Enviar a SUNAT» o «Preguntar»: transmite la guía que ya existe
//   { transferencia_id | guia_id | (ubicacion_origen_id, ubicacion_destino_id, lineas), modalidad, transportista_ruc | auto_o_moto |
//     (placa, conductor_documento), fecha_entrega, peso_kg, bultos, observaciones? }  → «Emitir» o «Corregir»: reserva (o corrige) y transmite
//
// La guía de remisión electrónica entre sedes (ADR-0745; privada y sin traslado, ADR-0748). La lógica y su contrato viven en
// `lib/transmitir-guia.ts`; aquí solo se reconoce a quien pide, se frena lo que no tiene sentido y se crea la llave del servidor ANTES de
// llamar a Lucode: lo que llega a SUNAT no se deshace, y sin esa llave no habría dónde guardar su respuesta.
export async function POST(request: Request) {
  let body: {
    guia_id?: string;
    transferencia_id?: string;
    ubicacion_origen_id?: string;
    ubicacion_destino_id?: string;
    lineas?: { categoria_id?: string; cantidad?: number }[] | null;
    modalidad?: string;
    transportista_ruc?: string;
    auto_o_moto?: boolean;
    placa?: string;
    conductor_documento?: string;
    fecha_entrega?: string;
    peso_kg?: number;
    bultos?: number;
    observaciones?: string | null;
    clave?: string | null;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Cuerpo inválido" }, { status: 400 });
  }
  if (!body || typeof body !== "object") return Response.json({ error: "Cuerpo inválido" }, { status: 400 });
  const emite = body.fecha_entrega !== undefined || body.peso_kg !== undefined || body.bultos !== undefined || body.modalidad !== undefined;
  const nueva = !body.guia_id && !body.transferencia_id;
  if (nueva && !emite) return Response.json({ error: "Falta la guía" }, { status: 400 });
  if (body.modalidad !== undefined && body.modalidad !== "01" && body.modalidad !== "02") {
    return Response.json({ error: "Elige cómo viaja la caja: con una empresa de transporte o en vehículo propio" }, { status: 400 });
  }

  // La firma del combo «Responsable» (ADR-0161) que mandó la pantalla viaja en cada consulta de este cliente.
  const supabase = await createClient({ firma: firmaDeEncabezados(request.headers) });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "No autorizado" }, { status: 401 });

  // Emitir, corregir o reintentar una guía es una acción de una persona: el responsable se valida ANTES de llamar a Lucode.
  const rpcLibre = supabase.rpc.bind(supabase) as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ error: { code?: string; hint?: string; message: string } | null }>;
  const { error: errResponsable } = await rpcLibre("fn_actor_persona_id", { p_de_tienda: true });
  const porResponsable = mensajeErrorResponsable(errResponsable);
  if (porResponsable) return Response.json({ error: porResponsable }, { status: 403 });

  let servidor: ReturnType<typeof crearClienteAdmin>;
  try {
    servidor = crearClienteAdmin();
  } catch (e) {
    capturarError("lucode/guia: sin llave de servicio", e);
    return Response.json({ error: "No se envió a SUNAT: el servidor no puede guardar la respuesta ahora. La guía sigue pendiente." }, { status: 503 });
  }

  const lineas = Array.isArray(body.lineas)
    ? body.lineas.map((l) => ({ categoriaId: String(l?.categoria_id ?? ""), cantidad: Number(l?.cantidad) }))
    : null;
  const r = emite
    ? await emitirGuia(supabase, servidor, {
        transferenciaId: body.transferencia_id ?? null,
        guiaId: body.guia_id ?? null,
        origenId: body.ubicacion_origen_id ?? null,
        destinoId: body.ubicacion_destino_id ?? null,
        lineas,
        modalidad: body.modalidad === "02" ? "02" : "01",
        transportistaRuc: String(body.transportista_ruc ?? ""),
        autoOMoto: body.auto_o_moto === true,
        placa: String(body.placa ?? ""),
        conductorDocumento: String(body.conductor_documento ?? ""),
        fechaEntrega: String(body.fecha_entrega ?? ""),
        pesoKg: Number(body.peso_kg),
        bultos: Number(body.bultos),
        observaciones: body.observaciones ?? null,
        clave: typeof body.clave === "string" && /^[0-9a-f-]{36}$/i.test(body.clave) ? body.clave : null,
      })
    : body.guia_id
      ? await transmitirGuia(supabase, servidor, body.guia_id)
      : await transmitirGuiaDelTraslado(supabase, servidor, String(body.transferencia_id));
  return Response.json(r.body, { status: r.status });
}
