// La página de Catálogo ▸ Productos en un viaje (ADR-0756, parte 2).
//
// EL PROBLEMA. La pantalla pedía `fn_productos_listado` y `fn_productos_facetas` con los mismos filtros, y cada una calculaba por dentro el
// mismo filtro del catálogo (lo más caro de las dos). `retail.fn_productos_pagina` (20261223005000) lo calcula UNA vez y devuelve las dos
// respuestas en un sobre: `{ listado: [las filas de fn_productos_listado], facetas: {lo de fn_productos_facetas} }`. Este archivo abre el
// sobre y arma con las filas la MISMA página que la pantalla ya sabía dibujar: nada de lo que reciben los componentes cambia.
//
// Lógica pura: la usan `productos-pagina.ts`, `catalogo-v2.ts` y su prueba (`productos-pagina-reglas.test.ts`).

import type { Database } from "@cayla-retail/database";
import type { PaginaProductos, ProductoListado } from "./catalogo-v2";

/** Una fila de `fn_productos_listado`: una por variante de cada prenda de la página, con el total repetido en todas. */
export type FilaListado = Database["retail"]["Functions"]["fn_productos_listado"]["Returns"][number];

/** Lo que se mira de la respuesta de `supabase.rpc("fn_productos_pagina")`. */
export type RespuestaDePagina = { data: unknown; error: { code?: string | null; message?: string | null } | null };

/** Las dos respuestas de antes, sacadas del sobre. Los conteos van crudos: los lee `leerFacetas`, como siempre. */
export type PartesDeLaPagina = { filas: FilaListado[]; facetas: unknown };

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Lo mínimo sin lo cual una fila no se puede agrupar ni contar. Lo demás se lee al armar la página, igual que cuando llegaba sola. */
const esFilaDelListado = (x: unknown): x is FilaListado =>
  esObjeto(x) && typeof x.producto_id === "string" && typeof x.variante_id === "string" && typeof x.total_productos === "number";

/**
 * Abre el sobre de `fn_productos_pagina`. Devuelve `null` cuando hay que pedir las dos de antes (`fn_productos_listado` y
 * `fn_productos_facetas`), que siguen existiendo:
 *   · la función todavía no está en esa base (web publicada antes de pegar la migración: PGRST202), se le quitó el permiso (así se
 *     vuelve atrás sin publicar nada) o falló por lo que sea: un tropiezo de la función nueva no deja a nadie sin catálogo (principio 9);
 *   · la respuesta no tiene la forma esperada: nunca se arma una lista a medias.
 * Con las dos de antes, la pantalla se porta exactamente como antes de esta función, también cuando fallan.
 */
export function partesDeLaPagina(respuesta: RespuestaDePagina): PartesDeLaPagina | null {
  const { data, error } = respuesta;
  if (error || !esObjeto(data) || !Array.isArray(data.listado) || !data.listado.every(esFilaDelListado)) return null;
  return { filas: data.listado, facetas: data.facetas ?? null };
}

/**
 * De las filas del listado (una por variante) a la página de productos, cada uno con sus variantes en el orden en que llegaron. El total
 * viene repetido en cada fila: una página sin filas no lo trae y vale 0 (por eso la pantalla, si le piden una página que ya no existe,
 * vuelve a la primera). Lo que el listado no trae (descripción, tejido, patrón, empresa, rasgos, la foto general) queda vacío: lo pega
 * después `completarProductos`.
 */
export function agruparFilasDelListado(filas: readonly FilaListado[], pagina: number, porPagina: number): PaginaProductos {
  const porProducto = new Map<string, ProductoListado>();
  let totalProductos = 0;
  for (const f of filas) {
    totalProductos = f.total_productos;
    let p = porProducto.get(f.producto_id);
    if (!p) {
      p = {
        productoId: f.producto_id,
        referencia: f.referencia,
        descripcion: null,
        tejido: null,
        patron: null,
        codigo: f.codigo,
        categoriaId: f.categoria_id,
        categoria: f.categoria_nombre,
        marca: f.marca_nombre,
        proveedor: f.proveedor_nombre,
        estado: f.estado,
        stockMinimo: f.stock_minimo,
        stockTotal: f.stock_total,
        demandaDiaria: Number(f.demanda_diaria),
        leadTimeDias: Number(f.lead_time_dias),
        puntoReorden: f.punto_reorden,
        reponerDeProveedor: f.reponer_de_proveedor,
        variantes: [],
      };
      porProducto.set(f.producto_id, p);
    }
    p.variantes.push({
      varianteId: f.variante_id,
      sku: f.sku,
      codigo: f.variante_codigo,
      talla: f.talla,
      color: f.color_nombre,
      colorHex: f.color_hex,
      fotoUrl: f.foto_url,
      precio: Number(f.precio),
      costo: f.costo === null ? null : Number(f.costo),
      activo: f.activo,
      productoId: f.producto_id,
      referencia: f.referencia,
      categoria: f.categoria_nombre,
      codigosBarras: f.codigos_barras ?? [],
    });
  }
  return {
    productos: [...porProducto.values()],
    totalProductos,
    totalPaginas: Math.max(1, Math.ceil(totalProductos / porPagina)),
    pagina,
  };
}
