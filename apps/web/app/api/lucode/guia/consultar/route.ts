import { createClient } from "@/lib/supabase/server";
import { crearClienteAdmin } from "@/lib/supabase-admin";
import { consultarGuia } from "@/lib/transmitir-guia";
import { capturarError } from "@/lib/errores";

// POST /api/lucode/guia/consultar  { guia_id }
//
// Pregunta a Lucode cómo va una guía ENVIADA y guarda lo que contestó SUNAT (aceptada o rechazada). No envía nada a SUNAT, así que no pide
// responsable: es leer, como el barrido programado. La pantalla de la guía lo llama sola al abrirse una enviada, y su botón «Preguntar»
// también (T003-1, 2026-12-17: SUNAT la rechazó y el ERP siguió diciendo «Enviada»). Quién puede verla lo decide la base con la sesión.
export async function POST(request: Request) {
  let body: { guia_id?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Cuerpo inválido" }, { status: 400 });
  }
  const guiaId = typeof body?.guia_id === "string" && /^[0-9a-f-]{36}$/i.test(body.guia_id) ? body.guia_id : null;
  if (!guiaId) return Response.json({ error: "Falta la guía" }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "No autorizado" }, { status: 401 });

  let servidor: ReturnType<typeof crearClienteAdmin>;
  try {
    servidor = crearClienteAdmin();
  } catch (e) {
    capturarError("lucode/guia/consultar: sin llave de servicio", e);
    return Response.json({ error: "El servidor no puede guardar lo que responda SUNAT ahora." }, { status: 503 });
  }

  const r = await consultarGuia(supabase, servidor, guiaId);
  return Response.json(r.body, { status: r.status });
}
