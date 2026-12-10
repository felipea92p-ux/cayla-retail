import "server-only";
import { unstable_rethrow } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { RPC_COSTO_POR_COMPLETAR, leerCostoPorCompletar, type CostoPorCompletar } from "@/lib/orden-costo-estimado-reglas";

type Respuesta = { data: unknown; error: { message: string } | null };

/**
 * Si una orden guardada entró con costo estimado (ADR-0734, 5a): su estimado, si ya se completó, y las telas del estante de su Taller, para el aviso
 * «Costo por completar» y la hoja «Completar el costo». Es dato secundario: si la base no responde (o la migración no está pegada), la página se ve
 * igual y no ofrece completar.
 */
export async function getCostoPorCompletar(produccionId: string): Promise<CostoPorCompletar | null> {
  try {
    const supabase = await createClient();
    // La RPC es nueva y los tipos generados todavía no la conocen: se llama por su constante y se valida en `leerCostoPorCompletar`.
    const { data, error } = await (supabase.rpc(RPC_COSTO_POR_COMPLETAR as never, { p_produccion_id: produccionId } as never) as unknown as Respuesta);
    if (error) throw new Error(error.message);
    return leerCostoPorCompletar(data);
  } catch (e) {
    unstable_rethrow(e);
    console.error(`${RPC_COSTO_POR_COMPLETAR} de ${produccionId}: ${e instanceof Error ? e.message : String(e)}`);
    // relleno-a-proposito: sin la lectura, la página no ofrece «Completar el costo»; la orden sigue igual y se puede completar al volver.
    return null;
  }
}
