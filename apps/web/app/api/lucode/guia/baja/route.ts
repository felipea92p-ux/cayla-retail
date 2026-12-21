import { createClient } from "@/lib/supabase/server";
import { firmaDeEncabezados, mensajeErrorResponsable } from "@/lib/responsable-reglas";
import { rpcLibre } from "@/lib/guias-remision-lecturas";
import { registrarBajaDeGuia } from "@/lib/transmitir-guia";

// POST /api/lucode/guia/baja  { guia_id, motivo: "no_se_inicio" | "cambio_destinatario" }
//
// Anota que una guía ACEPTADA se dio de baja en SUNAT (20261217224000). La baja de una guía de remisión electrónica se hace SOLO en SUNAT
// Operaciones en Línea, con la clave SOL (RS 255-2015, art. 8): ni Lucode ni ningún servicio la mandan. El ERP la anota para que la guía deje
// de valer aquí y el traslado pueda sacar otra. No llama a Lucode ni usa la llave del servidor: escribe con la sesión de quien pide, firmada
// por su responsable, y la base decide si puede.
export async function POST(request: Request) {
  let body: { guia_id?: unknown; motivo?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Cuerpo inválido" }, { status: 400 });
  }
  const guiaId = typeof body?.guia_id === "string" && /^[0-9a-f-]{36}$/i.test(body.guia_id) ? body.guia_id : null;
  if (!guiaId) return Response.json({ error: "Falta la guía" }, { status: 400 });

  const supabase = await createClient({ firma: firmaDeEncabezados(request.headers) });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "No autorizado" }, { status: 401 });

  const { error: errResponsable } = await rpcLibre(supabase)("fn_actor_persona_id", { p_de_tienda: true });
  const porResponsable = mensajeErrorResponsable(errResponsable);
  if (porResponsable) return Response.json({ error: porResponsable }, { status: 403 });

  const r = await registrarBajaDeGuia(supabase, guiaId, typeof body.motivo === "string" ? body.motivo : "");
  return Response.json(r.body, { status: r.status });
}
