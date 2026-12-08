import "server-only";
import { unstable_rethrow } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  RPC_OFERTAS_DE_LA_SEDE,
  RPC_REPARTO_DEL_TALLER,
  leerOfertasDeLaSede,
  leerRepartoDelTaller,
  type OfertaDeLaSede,
  type RepartoDelTaller,
} from "@/lib/reparto-taller-reglas";

type Respuesta = { data: unknown; error: { message: string; code?: string } | null };

/**
 * El reparto de un modelo del almacén del Taller, para la tarjeta de la orden (ADR-0738, 7a). Es dato secundario: si la base no responde (o la
 * migración no está), la página se ve igual y la tarjeta no aparece; la base vuelve a comprobar todo al ofrecer.
 */
export async function getRepartoDelTaller(tallerId: string, productoId: string): Promise<RepartoDelTaller | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await (supabase.rpc(RPC_REPARTO_DEL_TALLER as never, { p_taller_id: tallerId, p_producto_id: productoId } as never) as unknown as Respuesta);
    if (error) throw new Error(error.message);
    const r = leerRepartoDelTaller(data);
    if (!r) throw new Error("la respuesta no tiene la forma esperada");
    return r;
  } catch (e) {
    unstable_rethrow(e);
    // relleno-a-proposito: sin la lectura, la tarjeta del reparto no se dibuja y la orden se ve como antes.
    console.error(`${RPC_REPARTO_DEL_TALLER} de ${productoId}: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

/** Lo que el Taller le ofrece a una tienda y espera respuesta. `null` = no se pudo leer: quien la pide lo dice, nunca «nada que responder». */
export async function getOfertasDelTaller(sedeId: string): Promise<OfertaDeLaSede[] | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await (supabase.rpc(RPC_OFERTAS_DE_LA_SEDE as never, { p_ubicacion_id: sedeId } as never) as unknown as Respuesta);
    if (error) throw new Error(error.message);
    return leerOfertasDeLaSede(data);
  } catch (e) {
    unstable_rethrow(e);
    // relleno-a-proposito: sin la lectura se devuelve null y quien la pide muestra «no se pudo leer».
    console.error(`${RPC_OFERTAS_DE_LA_SEDE} de ${sedeId}: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}
