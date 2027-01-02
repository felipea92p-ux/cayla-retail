import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@cayla-retail/database";
import { encabezadosResponsable, type Firma } from "@/lib/responsable-reglas";
import type { FirmaOmitida } from "@/lib/responsable-omitido";
import { ENCABEZADO_POR_CUENTA } from "@/lib/por-otra-persona-reglas";
import { fetchQueCuenta } from "@/lib/consultas-por-peticion-servidor";

/**
 * @param opciones.firma — solo en rutas `/api/*` que guardan una operación de tienda: la firma del combo «Responsable»
 *   que mandó la pantalla (`firmaDeEncabezados(request.headers)`, ADR-0161/0162). Viaja en cada consulta de este
 *   cliente como `x-responsable`/`x-ubicacion` (o, en una acción soltada del combo, `x-responsable-omitido`), que la base lee en
 *   `fn_actor_persona_id`. Sin firma, igual que antes.
 */
export async function createClient(opciones: { firma?: Firma | FirmaOmitida | null; porCuentaDe?: string | null } = {}) {
  // ADR-0741: las lecturas de Mis compras cuando un Propietario mira las de otra persona.
  const encabezados = {
    ...(opciones.firma ? encabezadosResponsable(opciones.firma) : {}),
    ...(opciones.porCuentaDe ? { [ENCABEZADO_POR_CUENTA]: opciones.porCuentaDe } : {}),
  };
  const cookieStore = await cookies();
  // El `fetch` de esta petición. Cuenta sus consultas (ADR-0767) y, siempre, hace fila con las lecturas que la base rechaza por ocupada
  // y corta a los 20 s el pedido a la base que no tiene respuesta (ADR-0786, `lib/lectura-ocupada.ts`). `undefined` solo si algo falló
  // al armarlo: ahí el cliente se crea como antes.
  const fetchDeEstaPeticion = fetchQueCuenta(cookieStore);
  const global = {
    ...(fetchDeEstaPeticion ? { fetch: fetchDeEstaPeticion } : {}),
    ...(Object.keys(encabezados).length > 0 ? { headers: encabezados } : {}),
  };
  return createServerClient<Database, "retail">(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      db: { schema: "retail" },
      ...(Object.keys(global).length > 0 ? { global } : {}),
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // se llama desde un Server Component — proxy.ts refresca la sesión.
          }
        },
      },
    }
  );
}

/**
 * El `fetch` de la petición en curso (el que cuenta, ADR-0767, y el que hace fila y corta a los 20 s, ADR-0786), para un cliente de
 * Supabase que no nace en `createClient` pero trabaja para la misma petición: el de la copia por versión (`lib/copia-por-version.ts`),
 * que va con token y sin cookies. `undefined` solo si algo falló al armarlo.
 */
export async function fetchDeLaPeticion(): Promise<typeof fetch | undefined> {
  return fetchQueCuenta(await cookies());
}
