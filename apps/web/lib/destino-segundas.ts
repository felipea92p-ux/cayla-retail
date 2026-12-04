import "server-only";
import { createClient } from "@/lib/supabase/server";
import { RPC_SEGUNDAS_DE_ORDEN, leerSegundasDeOrden, type SegundasDeOrden } from "@/lib/destino-segundas-reglas";

// Las segundas de una orden y su destino (ADR-0732, decisión 5): lectura del servidor, para la página de la orden. La hoja «Destino de las segundas»
// las recibe ya leídas y, al anotar o deshacer, se queda con lo que devuelve la base (las dos funciones que escriben responden lo mismo que esta).
// Escribir NO pasa por aquí: va desde el navegador con la firma del responsable (`firmar`), como toda hoja de la orden.

type Respuesta = PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

/**
 * Lo que la orden tiene de segundas. `segundas: null` y `falla: null` = la cuenta no lee esa orden (la base responde igual que si no existiera);
 * `falla` = la base no respondió o respondió algo que no se entiende (principio 9: nunca «0 segundas» por un error).
 */
export async function getSegundasDeOrden(produccionId: string): Promise<{ segundas: SegundasDeOrden | null; falla: string | null }> {
  const supabase = await createClient();
  // La RPC es nueva y los tipos generados todavía no la conocen: se llama por su constante y se valida en `leerSegundasDeOrden`.
  const { data, error } = await (supabase.rpc(RPC_SEGUNDAS_DE_ORDEN as never, { p_produccion_id: produccionId } as never) as unknown as Respuesta);
  if (error) {
    console.error(`${RPC_SEGUNDAS_DE_ORDEN}: ${error.message}`);
    return { segundas: null, falla: "No se pudieron leer las segundas de la orden." };
  }
  if (data === null) return { segundas: null, falla: null };
  const segundas = leerSegundasDeOrden(data);
  return segundas ? { segundas, falla: null } : { segundas: null, falla: "No se pudieron leer las segundas de la orden." };
}
