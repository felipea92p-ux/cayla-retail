// Las lecturas de la pantalla de control (ADR-0767), con las mismas piezas que usa una pantalla de verdad: el cliente de Supabase del
// servidor (`@/lib/supabase/server`, con su contador), `cache()` de React y la copia por versión.
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { conCopiaPorVersion } from "@/lib/copia-por-version";

/** Una vez por petición, la pida quien la pida. */
export const quienEs = cache(async () => {
  const supabase = await createClient();
  return supabase.rpc("fn_mi_sesion");
});

/** Se guarda entre visitas: con la copia llena no consulta nada. */
export function coloresDelCatalogo() {
  return conCopiaPorVersion(["control", "1"], (supabase, guardar) =>
    guardar(["colores"], async () => {
      const { data } = await supabase.from("colores").select("id, nombre");
      return data ?? [];
    }),
  );
}
