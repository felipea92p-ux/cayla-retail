// Los vocabularios del ERP, leídos una vez y guardados entre visitas (ADR-0765). Solo servidor.
//
// PARA QUÉ. Una pantalla que necesita las categorías, las sedes, los colores, las familias, las marcas, los proveedores o las tallas
// llama a su lector de aquí en vez de hacer su `supabase.from("categorias")…`. Con la copia al día no le cuesta ninguna consulta: solo
// la versión del catálogo, que se pregunta una vez por petición (y que Vender, Existencias o Productos ya preguntaban).
//
// QUÉ ENTREGA. TODAS las filas de la tabla (activas o no), con las columnas de su definición y en el orden de la base
// (`lib/vocabularios-reglas.ts`, donde están también `activas`, `enSuOrden`, `aprobadas`…). Lanza si la lectura falla, como `exigir`:
// quien la quiere opcional la envuelve, igual que envolvía su consulta.
//
// LA PUERTA. La copia la llena la sesión de quien llega primero y la leen todos. Para que eso no le dé a nadie algo que no podía
// leer, cada lector espera a `requirePersonaActualV2()` ANTES de tocar la copia: quien no tiene acceso a Retail es redirigido ahí y
// nunca la lee ni la llena. Quien la pasa lee estas tablas enteras con su propia sesión (su política es `fn_tiene_acceso_retail()`,
// la misma para todos), así que la copia es exactamente lo que habría leído. En una pantalla la puerta no suma una consulta: va con
// `cache()` y la pantalla ya la pasó.
//
// FUERA DE UNA PANTALLA (una ruta `/api`, una acción) se lee en vivo con la sesión de quien pide, como siempre: ahí `cache()` no
// recuerda nada entre lecturas y la copia no ahorraría. NO es para una página pública ni para un trabajo programado: la puerta
// mandaría al login a quien no tiene sesión.

import { cache } from "react";
import { requirePersonaActualV2 } from "./persona-actual";
import { enRender, leerCopia, leerEnVivo } from "./vocabularios-copia";
import {
  CATEGORIA_TALLAS,
  CATEGORIAS,
  COLORES,
  FAMILIAS,
  MARCAS,
  PATRONES,
  PROVEEDORES,
  SUBUBICACIONES,
  TALLAS,
  TEJIDOS,
  UBICACIONES,
  type FilaDe,
  type Vocabulario,
} from "./vocabularios-reglas";

async function leer<V extends Vocabulario>(v: V): Promise<FilaDe<V>[]> {
  if (!enRender()) return leerEnVivo(v);
  await requirePersonaActualV2();
  return leerCopia(v);
}

// Cada lector va con `cache()`: dos partes de la misma pantalla que piden el mismo vocabulario comparten una sola lectura.

/** Las categorías y subcategorías, por nombre. */
export const leerCategorias = cache(() => leer(CATEGORIAS));

/** Las sedes (`ubicaciones`: tiendas, almacén y Taller), por nombre. Con el cierre de hoy de cada una: `getUbicaciones()`. */
export const leerSedes = cache(() => leer(UBICACIONES));

/** La carta de colores, por nombre. En el orden de la carta: `enSuOrden`. */
export const leerColores = cache(() => leer(COLORES));

/** Las familias, por nombre. En su orden: `enSuOrden`. */
export const leerFamilias = cache(() => leer(FAMILIAS));

/** @public Sin uso hasta que la integración de ADR-0765 convierta los 14 lugares que leen `marcas` (lista en el ADR). */
export const leerMarcas = cache(() => leer(MARCAS));

/** @public Sin uso hasta que la integración de ADR-0765 convierta los lugares que leen `proveedores` (lista en el ADR). Sin los datos bancarios. */
export const leerProveedores = cache(() => leer(PROVEEDORES));

/** Las tallas, por valor (alfabético de la base). En el orden de la tienda: `ordenTalla`. */
export const leerTallas = cache(() => leer(TALLAS));

/** @public Sin uso hasta que la integración de ADR-0765 convierta los 9 lugares que leen `tejidos` (lista en el ADR). */
export const leerTejidos = cache(() => leer(TEJIDOS));

/** @public Sin uso hasta que la integración de ADR-0765 convierta los 8 lugares que leen `patrones` (lista en el ADR). */
export const leerPatrones = cache(() => leer(PATRONES));

/** Las sububicaciones de TODAS las sedes (piso, almacén, cuarentena, racks), por nombre. Las de una: `sububicacionesDe`. */
export const leerSububicaciones = cache(() => leer(SUBUBICACIONES));

/** Qué tallas tiene cada categoría (`categoria_tallas`). Cruzadas con las tallas que se ofrecen: `tallasPorCategoriaDe`. */
export const leerTallasDeCategorias = cache(() => leer(CATEGORIA_TALLAS));
