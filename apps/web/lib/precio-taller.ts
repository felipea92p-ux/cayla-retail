import "server-only";
import { unstable_rethrow } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { RPC_PRECIO_TALLER_CONTEXTO, leerContextoPrecioTaller, type ContextoPrecioTaller } from "@/lib/precio-taller-reglas";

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
