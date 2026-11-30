import { createClient } from "@/lib/supabase/server";

/**
 * Cuántas ventas sin registrar siguen pendientes en una sede: el número del botón «Por regularizar» de la cabecera de Existencias
 * (ADR-0709, act. 2026-11-30). Cuenta con el MISMO alcance que la lista a la que lleva (`/inventario/por-regularizar?ubicacion=`): un
 * número que no coincide con la pantalla a la que lleva confunde más que no tener número.
 *
 * Solo cuenta (`head: true`): Existencias no necesita traer la cola entera para dibujar un botón. Devuelve `null` si no se pudo leer:
 * el botón se dibuja igual, sin número, y nunca afirma un 0 que no sabe.
 */
export async function contarPorRegularizar(ubicacionId: string): Promise<number | null> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("prendas_por_regularizar")
    .select("id", { count: "exact", head: true })
    .eq("estado", "pendiente")
    .eq("ubicacion_id", ubicacionId);
  if (error) return null;
  return count ?? 0;
}
