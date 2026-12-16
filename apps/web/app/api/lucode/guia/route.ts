import { createClient } from "@/lib/supabase/server";
import { crearClienteAdmin } from "@/lib/supabase-admin";
import { firmaDeEncabezados, mensajeErrorResponsable } from "@/lib/responsable-reglas";
import { emitirGuiaDelTraslado, transmitirGuiaDelTraslado } from "@/lib/transmitir-guia";
import { capturarError } from "@/lib/errores";

// POST /api/lucode/guia
//   { transferencia_id }                                                          → «Reintentar» o «Consultar»: transmite la guía que ya tiene el traslado
//   { transferencia_id, transportista_ruc, fecha_entrega, peso_kg, bultos, observaciones? } → «Emitir»: reserva la guía (o la corrige, si aún no salió) y la transmite
//
// La guía de remisión electrónica de un traslado entre sedes (ADR-0745). La lógica y su contrato viven en `lib/transmitir-guia.ts`; aquí solo
// se reconoce a quien pide, se frena lo que no tiene sentido y se crea la llave del servidor ANTES de llamar a Lucode: lo que llega a SUNAT
// no se deshace, y sin esa llave no habría dónde guardar su respuesta.
export async function POST(request: Request) {
  let body: {
    transferencia_id?: string;
    transportista_ruc?: string;
    fecha_entrega?: string;
    peso_kg?: number;
    bultos?: number;
    observaciones?: string | null;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Cuerpo inválido" }, { status: 400 });
  }
  if (!body.transferencia_id) return Response.json({ error: "Falta transferencia_id" }, { status: 400 });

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

  const emite = body.transportista_ruc !== undefined || body.fecha_entrega !== undefined || body.peso_kg !== undefined || body.bultos !== undefined;
  const r = emite
    ? await emitirGuiaDelTraslado(supabase, servidor, {
        transferenciaId: body.transferencia_id,
        transportistaRuc: String(body.transportista_ruc ?? ""),
        fechaEntrega: String(body.fecha_entrega ?? ""),
        pesoKg: Number(body.peso_kg),
        bultos: Number(body.bultos),
        observaciones: body.observaciones ?? null,
      })
    : await transmitirGuiaDelTraslado(supabase, servidor, body.transferencia_id);
  return Response.json(r.body, { status: r.status });
}
