// La lectura de Catálogo ▸ Productos en un viaje, con su respaldo (ADR-0756, parte 2). Recibe el cliente de Supabase en vez de crearlo:
// así la prueba (`productos-pagina.test.ts`) le pasa uno de mentira y compara los dos caminos.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@cayla-retail/database";
import { leerFacetas, type FacetasProductos } from "./productos-facetas";
import { partesDeLaPagina, type FilaListado } from "./productos-pagina-reglas";
import { exigir } from "./resultado";

/** Los filtros como los piden las tres funciones (`p_busqueda`, `p_categoria_id`…): los arma `paramsListado` (catalogo-v2.ts). */
type FiltrosDeLaBase = Database["retail"]["Functions"]["fn_productos_facetas"]["Args"];

/** Lo que solo entiende la lista (los conteos no paginan ni ordenan). */
type Paginado = { orden?: string; pagina: number; porPagina: number };

/**
 * Las filas de la página y los conteos de sus filtros, con los MISMOS filtros.
 *
 * Un viaje: `fn_productos_pagina` calcula el filtro del catálogo una vez y devuelve las dos respuestas. Si no la entrega bien formada (la
 * base todavía no la tiene, se le quitó el permiso, falló), se piden las dos de antes a la vez, que es lo que la pantalla hacía: las
 * filas son obligatorias (sin ellas la pantalla no se dibuja, `exigir`) y los conteos no (`null`: las opciones salen sin número).
 * Por los dos caminos se devuelve lo mismo, porque `fn_productos_pagina` arma cada parte con la regla de su función
 * (`pnpm pruebas:productos-pagina` las compara en la base).
 */
export async function leerFilasYFacetas(
  supabase: Pick<SupabaseClient<Database, "retail">, "rpc">,
  filtros: FiltrosDeLaBase,
  { orden, pagina, porPagina }: Paginado,
): Promise<{ filas: FilaListado[]; facetas: FacetasProductos | null }> {
  const deLaLista = { ...filtros, ...(orden ? { p_orden: orden } : {}), p_pagina: pagina, p_por_pagina: porPagina };
  // Los tipos generados todavía no traen la función: la llamada va con `as never` y la respuesta se valida a mano (`partesDeLaPagina`).
  const partes = partesDeLaPagina(await supabase.rpc("fn_productos_pagina" as never, deLaLista as never));
  if (partes) return { filas: partes.filas, facetas: leerFacetas(partes.facetas) };

  const [listado, facetas] = await Promise.all([supabase.rpc("fn_productos_listado", deLaLista), supabase.rpc("fn_productos_facetas", filtros)]);
  return { filas: exigir(listado, "el catálogo de productos"), facetas: facetas.error ? null : leerFacetas(facetas.data) };
}
