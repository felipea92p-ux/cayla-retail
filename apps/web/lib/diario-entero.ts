// El libro diario de un rango, leído en UNA petición (ADR-0761; `fn_diario_entero`, migración 20261223025000).
//
// POR QUÉ. `fn_diario` devuelve una fila por línea de asiento y PostgREST corta en 1.000 sin avisar, así que se leía por páginas
// (`leerRpcPorPaginas`). Cada página vuelve a calcular la función ENTERA: un mes de unas 12.000 líneas eran trece cálculos del diario, de a
// tres a la vez. `fn_diario_entero` lo calcula una vez y lo devuelve en un solo valor `json`, que PostgREST no corta.
//
// CONTRATO
//   PROMETE: las mismas filas que `fn_diario`, con las mismas columnas y en el orden de `ORDEN_DIARIO`, para la cuenta que pregunta (los
//            permisos los decide `fn_diario`, que la puerta nueva llama por dentro).
//   SE DEGRADA: si la base todavía no tiene `fn_diario_entero` (la migración sin pegar), lee por páginas como antes; nadie se queda sin su
//            diario por el orden en que se publican la web y la migración. Cualquier otro error se devuelve tal cual: nunca media lista.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@cayla-retail/database";
import { LECTURA_GRANDE } from "./resultado";
import { ORDEN_DIARIO } from "./resultados-reglas";
import { leerRpcPorPaginas } from "./rpc-por-paginas";

type Fila = Record<string, unknown>;
type Falla = { message: string; code?: string };
type ArgumentosDiario = { p_desde: string; p_hasta: string; p_ubicacion_id: string | null };

/** La base no conoce la función: PostgREST no la encuentra en su caché (PGRST202) o Postgres dice que no existe (42883). */
const noExisteLaFuncion = (e: Falla) => e.code === "PGRST202" || e.code === "42883";

/** Lo que devolvió `fn_diario_entero`, si tiene la forma esperada: un arreglo de filas. Cualquier otra cosa no es un diario. */
function filasDelDiarioEntero(data: unknown): Fila[] | null {
  if (!Array.isArray(data)) return null;
  return data.every((f) => typeof f === "object" && f !== null && !Array.isArray(f)) ? (data as Fila[]) : null;
}

export async function leerDiario(
  supabase: Pick<SupabaseClient<Database, "retail">, "rpc">,
  argumentos: ArgumentosDiario,
): Promise<{ data: Fila[] | null; error: Falla | null }> {
  const entero = (await supabase.rpc("fn_diario_entero" as never, argumentos as never)) as { data: unknown; error: Falla | null };
  if (entero.error) {
    if (noExisteLaFuncion(entero.error)) return leerRpcPorPaginas(supabase, "fn_diario", argumentos, ORDEN_DIARIO, LECTURA_GRANDE);
    return { data: null, error: entero.error };
  }
  const filas = filasDelDiarioEntero(entero.data);
  if (!filas) return { data: null, error: { message: "La base respondió el libro diario con una forma que no se esperaba." } };
  return { data: filas, error: null };
}
