import "server-only";
import { unstable_rethrow } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { RPC_POR_DEVOLVER_AL_TALLER, leerPorDevolver, type PorDevolver } from "@/lib/devolucion-taller-reglas";

type Respuesta = { data: unknown; error: { message: string; code?: string } | null };

/** Lo que una tienda le puede devolver hoy al Taller (ADR-0738, 7c). `null` = no se pudo leer: la página lo dice, nunca «nada que devolver». */
export async function getPorDevolverAlTaller(sedeId: string): Promise<PorDevolver[] | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await (supabase.rpc(RPC_POR_DEVOLVER_AL_TALLER as never, { p_tienda: sedeId } as never) as unknown as Respuesta);
    if (error) throw new Error(error.message);
    return leerPorDevolver(data);
  } catch (e) {
    unstable_rethrow(e);
    // relleno-a-proposito: sin la lectura se devuelve null y la página muestra «no se pudo leer».
    console.error(`${RPC_POR_DEVOLVER_AL_TALLER} de ${sedeId}: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}
