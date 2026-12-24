import { crearClienteAdmin } from "@/lib/supabase-admin";
import { cronAutorizado } from "@/lib/rutas-cron";
import { capturarError } from "@/lib/errores";
import { avisoDeVigiaDetenido, contextoParaSentry, hayQueAvisar, leerEstadoVigia } from "@/lib/vigia-invariantes-reglas";
import { correrRondaPorPasos, type LlamarALaBase } from "@/lib/vigia-invariantes-ronda";

// GET /api/salud/invariantes — el vigía diario de invariantes (ADR-0632). El trabajo programado de Vercel (`vercel.json` → `crons`) la
// llama cada madrugada a las 3:30 de Lima (08:30 UTC), cuando ninguna tienda vende. Mira, con la llave de servicio, los estados
// imposibles de `/chaos` (stock que no cuadra con sus movimientos, una venta cuyos pagos no suman…) en producción, comparados con lo
// que ya se sabía.
//
// POR PASOS (ADR-0757). Antes llamaba a `retail.fn_correr_invariantes()`: todas en una sola sentencia, que PostgREST corta a los 8 s.
// En 40 días se cortó unas 9 veces y esa madrugada no quedó mirada ninguna. Ahora abre una ronda y mira UNA invariante por llamada
// (`lib/vigia-invariantes-ronda.ts`): una lenta no tumba a las demás, queda escrito cuánto tardó cada una y cuál no terminó.
//
// Vercel manda `Authorization: Bearer $CRON_SECRET`; sin esa variable, o con otra clave, no pasa nadie (la ruta lo comprueba aunque
// `proxy.ts` también lo haga). No trae sesión de persona.
//
// SE DEGRADA ASÍ: si la base no responde, 500 y `capturarError` (la respuesta la recibe el cron y nadie la lee). Si la base todavía no
// tiene la ronda por pasos (20261223010000 sin pegar), corre como antes, en una llamada. Nada se pierde: la próxima ronda recalcula todo
// desde los datos de verdad. Si encuentra algo NUEVO roto o algo que no pudo mirar (incluye lo que se cortó por tiempo), avisa a Sentry
// con conteos e ids de invariante (nunca una fila); el detalle lo ve el Admin en el Observatorio. Y si la última ronda COMPLETA tiene
// más de 26 h, lo avisa aparte: aquí, y cada hora en `/api/salud/rendimiento` (por si esta ruta ni siquiera llega a correr). Correrla
// dos veces el mismo día es inofensivo: la segunda vuelve a mirar.
export const dynamic = "force-dynamic";
// Una ronda sana tarda segundos. El techo es para la que no: cada paso tiene hasta 60 s en la base y la ronda se da 240 s en total.
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!cronAutorizado(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return Response.json({ error: "No autorizado" }, { status: 401 });
  }

  let supabase: ReturnType<typeof crearClienteAdmin>;
  try {
    supabase = crearClienteAdmin();
  } catch (e) {
    capturarError("salud/invariantes (cron): sin llave de servicio", e);
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }

  // Las funciones son nuevas y los tipos generados todavía no las traen: se llaman por nombre. Cada llamada lleva su tope: si la base
  // no contesta, se corta aquí y la ronda sigue con la siguiente.
  const llamar: LlamarALaBase = async (funcion, argumentos, topeMs) => {
    const { data, error } = await supabase.rpc(funcion as never, argumentos as never).abortSignal(AbortSignal.timeout(topeMs));
    return { data, error };
  };

  const ronda = await correrRondaPorPasos(llamar);
  if (ronda.tipo === "ya_corriendo") return Response.json({ corrio: false, motivo: "ya_corriendo" });
  if (ronda.tipo === "fallo") {
    capturarError(`salud/invariantes (cron): ${ronda.donde} falló`, ronda.error);
    return Response.json({ error: ronda.error.message }, { status: 500 });
  }

  let datos: unknown;
  if (ronda.tipo === "sin_migracion") {
    // La base todavía no tiene la ronda por pasos: la corrida de siempre, en una sola llamada (la que se corta si pasa de 8 s).
    const { data, error } = await llamar("fn_correr_invariantes", {}, 60_000);
    if (error) {
      capturarError("salud/invariantes (cron): fn_correr_invariantes falló", error);
      return Response.json({ error: error.message }, { status: 500 });
    }
    const crudo = data as { ok?: boolean; motivo?: string } | null;
    if (crudo?.ok === false && crudo.motivo === "ya_corriendo") {
      return Response.json({ corrio: false, motivo: "ya_corriendo" });
    }
    datos = data;
  } else {
    datos = ronda.datos;
  }

  const estado = leerEstadoVigia(datos);
  // Con un `Error` que dice qué pasó: con `null`, Sentry titula el aviso «Error: null» y quien lo lee no sabe de qué se trata.
  if (!estado) {
    capturarError("salud/invariantes (cron): la base respondió con otra forma", new Error("El vigía de invariantes devolvió una forma inesperada"));
    return Response.json({ error: "Respuesta inesperada del vigía de invariantes" }, { status: 500 });
  }
  if (hayQueAvisar(estado)) {
    capturarError(
      "salud/invariantes (cron): estados imposibles nuevos o sin mirar",
      new Error("El vigía encontró estados imposibles nuevos o reglas que no pudo mirar: el detalle está en el Observatorio del Admin"),
      contextoParaSentry(estado),
    );
  }
  // Dos madrugadas seguidas sin completar la ronda: ya no es «esta noche se cortó una», es que el vigía no está revisando.
  const detenido = avisoDeVigiaDetenido(estado, new Date());
  if (detenido) capturarError(detenido.donde, new Error(detenido.mensaje), detenido.contexto);
  return Response.json({
    ...contextoParaSentry(estado),
    ...(ronda.tipo === "cerrada" ? { pasos: ronda.pasos, ms: ronda.ms } : {}),
  });
}
