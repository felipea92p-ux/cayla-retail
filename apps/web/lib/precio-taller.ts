import "server-only";
import { unstable_rethrow } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  RPC_PRECIO_TALLER_CONTEXTO,
  RPC_TALLER_PRECIOS_PARA_ENVIAR,
  RPC_TRASLADO_PRECIOS_TALLER,
  leerContextoPrecioTaller,
  leerPreciosDelTraslado,
  leerPreciosParaEnviar,
  type ContextoPrecioTaller,
  type PreciosDelTraslado,
  type PreciosParaEnviar,
} from "@/lib/precio-taller-reglas";

type Respuesta = { data: unknown; error: { message: string } | null };

/**
 * El precio del Taller de la orden, para la tarjeta de su página (ADR-0733, actividad 1). Es dato secundario: si la base no responde, la página
 * se ve igual y la tarjeta dice que no pudo leerlo (`falla`), nunca «Sin precio» (que llevaría a fijar uno que quizá ya existe).
 */
export async function getPrecioDelTaller(produccionId: string): Promise<{ contexto: ContextoPrecioTaller | null; falla: boolean }> {
  try {
    const supabase = await createClient();
    // La RPC es nueva y los tipos generados todavía no la conocen: se llama por su constante y se valida en `leerContextoPrecioTaller`.
    const { data, error } = await (supabase.rpc(RPC_PRECIO_TALLER_CONTEXTO as never, { p_produccion_id: produccionId } as never) as unknown as Respuesta);
    if (error) throw new Error(error.message);
    const contexto = leerContextoPrecioTaller(data);
    if (!contexto) throw new Error("la respuesta no tiene la forma esperada");
    return { contexto, falla: false };
  } catch (e) {
    unstable_rethrow(e);
    console.error(`${RPC_PRECIO_TALLER_CONTEXTO} de ${produccionId}: ${e instanceof Error ? e.message : String(e)}`);
    return { contexto: null, falla: true };
  }
}

/**
 * Qué modelos del almacén del Taller tienen precio, para el formulario de traslado (ADR-0733, actividad 2). Si no se puede leer, `null`: el
 * formulario no avisa en la línea y la base frena igual la caja que lleva un modelo sin precio, con su mensaje.
 */
export async function getPreciosParaEnviar(ubicacionId: string): Promise<PreciosParaEnviar | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await (supabase.rpc(RPC_TALLER_PRECIOS_PARA_ENVIAR as never, { p_ubicacion_id: ubicacionId } as never) as unknown as Respuesta);
    if (error) throw new Error(error.message);
    return leerPreciosParaEnviar(data);
  } catch (e) {
    unstable_rethrow(e);
    console.error(`${RPC_TALLER_PRECIOS_PARA_ENVIAR} de ${ubicacionId}: ${e instanceof Error ? e.message : String(e)}`);
    // relleno-a-proposito: sin la lectura, el formulario no avisa el precio que falta; la base frena igual la caja sin precio.
    return null;
  }
}

/**
 * Lo que vale una caja al precio del Taller y lo que le costó (ADR-0733, actividad 2), para el detalle del traslado. Es dato de apoyo: si no se
 * puede leer, el pase se ve igual, sin esa línea.
 */
export async function getPreciosDelTraslado(trasladoId: string): Promise<PreciosDelTraslado | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await (supabase.rpc(RPC_TRASLADO_PRECIOS_TALLER as never, { p_transferencia_id: trasladoId } as never) as unknown as Respuesta);
    if (error) throw new Error(error.message);
    return leerPreciosDelTraslado(data);
  } catch (e) {
    unstable_rethrow(e);
    console.error(`${RPC_TRASLADO_PRECIOS_TALLER} de ${trasladoId}: ${e instanceof Error ? e.message : String(e)}`);
    // relleno-a-proposito: sin la lectura, el pase sale sin la línea del precio del Taller; el traslado se ve y se recibe igual.
    return null;
  }
}
