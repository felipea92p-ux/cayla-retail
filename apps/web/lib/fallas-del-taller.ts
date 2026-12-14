import { createClient } from "@/lib/supabase/server";
import { tolerar, type Tolerado } from "@/lib/resultado";
import { delTaller, leerFallas, type FallaDelTaller } from "@/lib/fallas-del-taller-reglas";

// Las prendas con falla que esperan en la cuarentena del Taller (ADR-0734, parte 3d), para la pantalla de órdenes. Solo lectura:
// se resuelven con `retail.resolver_falla_del_taller` desde la hoja «Prendas con falla». La función de la base pide el módulo
// Producción y devuelve solo los Talleres que la cuenta opera; aquí se deja el de la pantalla.
//
// Es un dato secundario de la pantalla: si no responde, las órdenes se ven igual y el lugar del aviso dice que no se pudo leer
// (nunca un silencio que parezca «no volvió ninguna»). La única excepción es la base sin la función (la web salió antes que la 3d,
// PGRST202, como en lib/proveedores.ts): sin la migración no hay cuarentena del Taller, así que «ninguna» es la verdad.

/** Todavía no está en los tipos generados de la base (`packages/database`): entra con `datos:generar:produccion` al pegarse la 3d. */
const RPC_FALLAS_DEL_TALLER = "fn_fallas_del_taller";

export async function getFallasDelTaller(tallerId: string): Promise<Tolerado<FallaDelTaller[]>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(RPC_FALLAS_DEL_TALLER as never);
  if (error?.code === "PGRST202") return { datos: [], fallo: null };
  const leido = tolerar<unknown>({ data: data as unknown, error }, "la lista de prendas con falla");
  return leido.fallo ? { datos: null, fallo: leido.fallo } : { datos: delTaller(leerFallas(leido.datos), tallerId), fallo: null };
}
