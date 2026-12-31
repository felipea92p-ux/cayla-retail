import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@cayla-retail/database";
import { fetchConPlazo } from "../lectura-ocupada";

// Los pedidos del navegador a la base (`/rest/v1/`) no esperan más de 20 s (ADR-0786): sin respuesta, se cortan y quien llamó recibe un
// `error` de supabase-js («AbortError: La base no respondió en 20 segundos»), que la web ya trata como una respuesta que no llegó. Storage
// y Auth van como siempre. Uno solo para todos los clientes; llama al `fetch` global del momento, así que el loader (`components/ui/Espera.tsx`,
// que lo envuelve) sigue viendo cada pedido.
const fetchDelNavegador = fetchConPlazo();

export function createClient() {
  return createBrowserClient<Database, "retail">(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { db: { schema: "retail" }, global: { fetch: fetchDelNavegador } }
  );
}
