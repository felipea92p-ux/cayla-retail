// Los precios propios de una o varias tiendas (Felipe 2026-10-09; base: `fn_precios_en_sede`), para las pantallas que arman sus
// precios desde el catálogo (Apartados, Cambios, Proformas, Ventas sin registrar). Vender lee los suyos aparte, con su sondeo.
//
// CONTRATO
//   PROMETE: `ubicacion_id → (variante_id → precio de esa tienda)`. Solo las excepciones: una prenda que no está en el mapa se
//            vende al general (`variantes.precio`). Una tienda cuya lectura falló NO aparece.
//   SE DEGRADA: nunca lanza. Sin la lectura, la pantalla muestra el general, y la base —que calcula con `fn_precio_en_sede`— cobra
//            o rechaza igual: el precio que vale lo decide la base, no esta lectura.
import { cache } from "react";
import { createClient } from "./supabase/server";
import { leerPreciosEnSede } from "./precio-sede-reglas";
import { leerPreciosPropiosDeSede } from "./precios-propios-de-sede";
import { leerSedes } from "./vocabularios";
import { activas } from "./vocabularios-reglas";
import { unstable_rethrow } from "next/navigation";

/**
 * Los precios propios de UNA tienda, o `null` si no se pudieron leer. Con `cache()`: dos partes de la misma pantalla que los piden para
 * la misma sede comparten una sola lectura (Existencias los pedía dos veces: para la lista y para las dañadas; ADR-0765). Es la misma
 * lectura: misma función, misma sede y misma sesión. Lo leído es de solo lectura: quien lo recibe arma su propio mapa.
 */
const preciosDeUnaSede = cache(async (sede: string): Promise<Readonly<Record<string, number>> | null> => {
  const supabase = await createClient();
  try {
    const { data, error } = await leerPreciosPropiosDeSede(supabase, sede);
    if (error) return null;
    return Object.fromEntries(leerPreciosEnSede(data));
  } catch {
    return null;
  }
});

export async function getPreciosPorSede(ubicacionIds: readonly string[]): Promise<Record<string, Record<string, number>>> {
  const sedes = [...new Set(ubicacionIds.filter(Boolean))];
  if (sedes.length === 0) return {};
  const lecturas = await Promise.all(sedes.map(async (sede) => [sede, await preciosDeUnaSede(sede)] as const));
  // Una copia por llamada: quien recibe el mapa puede tocarlo sin cambiarle la lectura a otra parte de la pantalla.
  return Object.fromEntries(lecturas.flatMap(([sede, precios]) => (precios ? [[sede, { ...precios }] as const] : [])));
}

/** Las tiendas abiertas y sus precios propios, para las pantallas que miran todas las sedes (Catálogo ▸ Productos). */
export async function getPreciosDeLasTiendas(): Promise<{ nombres: Map<string, string>; porSede: Record<string, Record<string, number>> }> {
  try {
    // Las tiendas, de la copia guardada de las sedes (ADR-0765).
    const tiendas = activas(await leerSedes()).filter((u) => u.tipo === "tienda");
    return { nombres: new Map(tiendas.map((u) => [u.id, u.nombre])), porSede: await getPreciosPorSede(tiendas.map((u) => u.id)) };
  } catch (e) {
    unstable_rethrow(e);
    return { nombres: new Map(), porSede: {} };
  }
}
