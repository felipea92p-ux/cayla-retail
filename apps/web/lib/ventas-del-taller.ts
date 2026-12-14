import "server-only";
import { createClient } from "@/lib/supabase/server";
import { RPC_VENTAS_DEL_TALLER, leerVentasDelTaller, type VentasDelTaller } from "@/lib/ventas-del-taller-reglas";

// Producción ▸ Ventas (ADR-0739, actividad 9): lo que el Taller les vendió a las tiendas en un mes. Solo LEE: la cuenta la hace Postgres
// (`fn_ventas_del_taller`, migración 20261208234000), con el permiso de Producción. Si la lectura falla, la pantalla lo dice y no muestra ceros.

export async function getVentasDelTaller(tallerId: string, mes: string): Promise<{ datos: VentasDelTaller | null; falla: string | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(RPC_VENTAS_DEL_TALLER as never, { p_taller: tallerId, p_mes: mes } as never);
  if (error) return { datos: null, falla: `No se pudieron leer las ventas del Taller: ${error.message}` };
  const datos = leerVentasDelTaller(data);
  return datos ? { datos, falla: null } : { datos: null, falla: "La base respondió algo que no se entiende." };
}
