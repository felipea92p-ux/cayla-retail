import { createClient } from "@/lib/supabase/client";
import { fotoPrincipal } from "@/lib/inventario-reglas";
import { leerPorTandasDeIds, tolerar } from "@/lib/resultado";

/**
 * La foto principal de cada prenda, por `producto_id`: la misma regla que Existencias (`fotoPrincipal`, la principal o, si no, la de menor orden).
 * La usan «Compré ropa» (las habituales del proveedor) y Recibir («Ya en stock», Felipe 2026-12-07). Es un dato secundario: si no se puede leer,
 * el mapa vuelve vacío y cada fila dibuja su categoría sobre su color (ADR-0333). Lee por tandas: una lista larga no rompe el largo de la URL.
 */
export async function leerFotosPrincipales(productoIds: readonly string[]): Promise<Map<string, string>> {
  if (productoIds.length === 0) return new Map();
  const { datos } = tolerar(
    await leerPorTandasDeIds(productoIds, (tanda) =>
      createClient().from("producto_fotos").select("producto_id, url, orden, es_principal").in("producto_id", tanda),
    ),
    "las fotos de las prendas",
  );
  const porProducto = new Map<string, { url: string; orden: number; es_principal: boolean }[]>();
  for (const f of datos ?? []) porProducto.set(f.producto_id, [...(porProducto.get(f.producto_id) ?? []), f]);
  const fotos = new Map<string, string>();
  for (const [id, lista] of porProducto) {
    const url = fotoPrincipal(lista);
    if (url) fotos.set(id, url);
  }
  return fotos;
}
