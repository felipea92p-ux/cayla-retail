import { createClient } from "@/lib/supabase/server";
import { leerPropietarios, type Propietarios } from "./propietarios-reglas";

/**
 * La lista de Propietarios. `datos: null` sin `falla` = quien mira no es Propietario (no se dibuja nada); con `falla` = no se pudo leer
 * y la pantalla lo dice.
 */
export async function getPropietarios(): Promise<{ datos: Propietarios | null; falla: boolean }> {
  const supabase = await createClient();
  const r = (await supabase.rpc("fn_propietarios" as never)) as unknown as { data: unknown; error: { message: string } | null };
  if (r.error) {
    console.error(`propietarios: ${r.error.message}`);
    return { datos: null, falla: true };
  }
  if (r.data === null) return { datos: null, falla: false };
  const datos = leerPropietarios(r.data);
  return { datos, falla: datos === null };
}
