import { createClient } from "@/lib/supabase/server";
import { crearClienteAdmin } from "@/lib/supabase-admin";
import { transmitirComprobante, type Cliente, type ClienteServidor } from "@/lib/transmitir-comprobante";
import { consultarComprobante } from "@/lib/consultar-comprobante";
import { consultarGuiasEnTramite } from "@/lib/transmitir-guia";
import { cronNoAutorizado } from "@/lib/transmision-reglas";
import { capturarError } from "@/lib/errores";

// Cada comprobante puede tardar hasta 15 s en Lucode (timeout de `lib/lucode.ts`).
export const maxDuration = 60;

// Toma lo vencido de la cola con `fn_tomar_comprobantes_para_reintento` —que lo reserva 5 minutos en la misma
// operación, así dos pasadas a la vez (el cron y una pantalla) nunca envían el mismo comprobante— y lo transmite
// de a uno. Hasta 3 por llamada: 3 × 15 s entra en `maxDuration`, y ninguna pantalla espera mucho.
//
// Un comprobante que Lucode ya tenía (ADR-0378) suma dos lecturas más (su estado y su XML): con Lucode lento, tres así
// podrían pasar de 60 s. Por eso, pasados `PRESUPUESTO_MS`, no se empieza otro: lo que quedó tomado espera su reserva de
// 5 minutos y lo recoge la próxima pasada. Cortar ENTRE comprobantes nunca deja uno a medias; cortar dentro de uno (lo
// que haría Vercel al llegar a `maxDuration`) podría dejar un envío hecho sin guardar.
const PRESUPUESTO_MS = 30_000;

// `supabase` decide qué se puede tomar (la sesión de quien barre, o la llave del cron); `servidor` es siempre la llave de
// servicio, la única que guarda lo que respondió SUNAT (ADR-0675).
async function barrer(supabase: Cliente, servidor: ClienteServidor, ubicacionId: string | null) {
  const inicio = Date.now();
  const resultados = [];
  // ADR-0671: primero las notas de crédito de cambios que esperaban a que SUNAT aceptara su original (las emite la base; esta
  // pasada o la próxima las transmite). Si falla o la base todavía no la tiene, no frena el reintento.
  const { error: errNotas } = await supabase.rpc("fn_emitir_notas_de_cambios_pendientes");
  if (errNotas && errNotas.code !== "PGRST202" && errNotas.code !== "42883") {
    capturarError("lucode/reintentar: no se pudieron emitir las notas de los cambios", errNotas);
  }
  const { data: ids, error } = await supabase.rpc("fn_tomar_comprobantes_para_reintento", {
    p_ubicacion_id: ubicacionId ?? undefined,
    p_limite: 3,
  });
  if (error) return { error: error.message };
  for (const id of ids ?? []) {
    if (Date.now() - inicio > PRESUPUESTO_MS) break;
    const r = await transmitirComprobante(supabase, { comprobanteId: id }, servidor);
    resultados.push({ id, status: r.status, estado: r.body.estado ?? null, motivo: r.body.motivo ?? null });
  }
  // Sin tiempo, la consulta espera a la próxima pasada (no reserva nada que no vaya a preguntar).
  const consultas =
    Date.now() - inicio > PRESUPUESTO_MS ? { consultados: 0, actualizados: 0 } : await consultarLoQueQuedoEnTramite(supabase, servidor, ubicacionId, inicio);
  return { tomados: resultados.length, resultados, ...consultas };
}

// Lo que quedó esperando a SUNAT —un envío que respondió PENDIENTE, una baja sin confirmar— se pregunta en la
// misma pasada (`20261007200000`): sin esto, B001-113…192 pasaron una semana «enviado» estando RECHAZADAS.
// Hasta 3 por pasada, como el reintento. Si la base todavía no tiene la función, no frena el reintento.
async function consultarLoQueQuedoEnTramite(supabase: Cliente, servidor: ClienteServidor, ubicacionId: string | null, inicio: number) {
  const rpcLibre = supabase.rpc.bind(supabase) as unknown as (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: string[] | null; error: { message: string } | null }>;
  const { data: ids, error } = await rpcLibre("fn_tomar_comprobantes_para_consultar", {
    p_ubicacion_id: ubicacionId ?? undefined,
    p_limite: 3,
  });
  if (error) {
    capturarError("lucode/reintentar: no se pudo tomar lo que espera a SUNAT", error);
    return { consultados: 0, actualizados: 0 };
  }
  let actualizados = 0;
  for (const id of ids ?? []) {
    if (Date.now() - inicio > PRESUPUESTO_MS) break;
    const r = await consultarComprobante(supabase, id, servidor);
    if (r.accion === "actualizar" || r.accion === "confirmar_baja") actualizados++;
  }
  return { consultados: (ids ?? []).length, actualizados };
}

// POST /api/lucode/reintentar  { ubicacion_id?: string }
//
// El barrido desde el navegador (D-60 paso 2): lo llaman Vender después de cada cobro (su sede) y Comprobantes
// al abrirse (todas, si es líder). Con la sesión de quien pide: la base decide qué sedes puede barrer.
export async function POST(request: Request) {
  let body: { ubicacion_id?: string | null } = {};
  try {
    body = await request.json();
  } catch {
    // sin cuerpo = todas las sedes (la base exige ser líder)
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "No autorizado" }, { status: 401 });

  // La llave se pide antes de tomar nada: sin ella no se transmite ni se reserva la cola (ADR-0675). El cron la necesita igual.
  let servidor: ClienteServidor;
  try {
    servidor = crearClienteAdmin();
  } catch (e) {
    capturarError("lucode/reintentar: sin llave de servicio", e);
    return Response.json({ error: "El servidor no puede guardar lo que responda SUNAT ahora." }, { status: 503 });
  }

  const r = await barrer(supabase, servidor, body.ubicacion_id ?? null);
  return Response.json(r, { status: "error" in r ? 403 : 200 });
}

// GET /api/lucode/reintentar — el trabajo programado de Vercel (PL-113, `vercel.json` → `crons`), cada 5 minutos,
// para que la cola avance aunque nadie tenga una pantalla abierta (una caída de Lucode de noche). Vercel manda
// `Authorization: Bearer $CRON_SECRET`; sin esa variable, o con otra clave, no pasa nadie. No trae sesión de
// persona: entra con la llave de servicio, que la base deja tomar la cola de todas las sedes pero solo lo emitido
// en las últimas 4 horas (`20260924113817`); lo más viejo lo avisa el Inicio del líder (PL-114). Transmite en el
// ambiente que tenga Lucode, también en producción (ADR-0165, «Actualización 2026-10-12»): ver `cronNoAutorizado`.
export async function GET(request: Request) {
  const no = cronNoAutorizado(request.headers.get("authorization"), process.env.CRON_SECRET);
  if (no) return Response.json(no.body, { status: no.status });

  let supabase: Cliente;
  try {
    supabase = crearClienteAdmin();
  } catch (e) {
    // La respuesta la recibe el cron de Vercel y nadie la lee: sin el log, la cola se queda quieta sin aviso.
    capturarError("lucode/reintentar (cron): sin llave de servicio", e);
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
  const inicio = Date.now();
  const r = await barrer(supabase, supabase, null);
  if ("error" in r) console.error("Cron de SUNAT: no se pudo tomar la cola:", r.error);
  // Las guías de remisión enviadas que SUNAT todavía no contesta (ADR-0748, act. 2026-12-17): sin esto una rechazada seguía «Enviada» hasta que
  // alguien apretaba «Preguntar». Después de los comprobantes y dentro del mismo presupuesto, para no pasar de `maxDuration`.
  const guias = await consultarGuiasEnTramite(supabase, { hasta: inicio + PRESUPUESTO_MS + 5_000 });
  return Response.json({ ...r, guias }, { status: "error" in r ? 500 : 200 });
}
