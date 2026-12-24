// Las listas cerradas de la hoja «Prenda sin registrar» (ADR-0179): categorías, tallas, colores y las tallas de cada categoría.
// Las piden tres pantallas con la MISMA hoja: Vender (al anotar la prenda), Ventas sin registrar (al corregir lo anotado, ADR-0369) y
// Recibir ▸ Consignación. Una sola lectura para todas: si una ofreciera otra lista, lo corregido podría ser algo que la caja nunca ofrece.
//
// Salen de los vocabularios guardados (ADR-0765, `lib/vocabularios.ts`): con la copia al día, ninguna consulta. Hasta el 2026-12-22 eran
// seis en cada apertura de la caja (categorías, tallas, colores y las tallas, los tejidos y los patrones de cada categoría, estas tres
// una detrás de otra), y la hoja solo usa las tallas.
import { ordenTalla } from "./catalogo-grupos";
import { usoDeColores, type ListasPrendaLibre } from "./prenda-sin-registrar-reglas";
import { leerCategorias, leerColores, leerTallas, leerTallasDeCategorias } from "./vocabularios";
import { activas, aprobadas, enSuOrden, tallasPorCategoriaDe } from "./vocabularios-reglas";

/** Lo leído de la base, antes de cruzarlo con el catálogo. Si una lista no carga, sale vacía: la pantalla no se cae por esto. */
export type ListasPrendaLibreLeidas = Omit<ListasPrendaLibre, "usoColores">;

export async function leerListasPrendaLibre(): Promise<ListasPrendaLibreLeidas> {
  // Cada lista falla por separado, como cuando cada una era su consulta: la que no carga sale vacía y el modal no deja agregar la prenda.
  const [categorias, tallas, colores, tallasDeCategorias] = await Promise.all([
    // relleno-a-proposito: sin las categorías la lista sale vacía y la hoja no deja agregar la prenda; la caja sigue vendiendo
    leerCategorias().catch(() => null),
    // relleno-a-proposito: sin las tallas la lista sale vacía y la hoja no deja agregar la prenda; la caja sigue vendiendo
    leerTallas().catch(() => null),
    // relleno-a-proposito: sin los colores la lista sale vacía y la hoja no deja agregar la prenda; la caja sigue vendiendo
    leerColores().catch(() => null),
    // relleno-a-proposito: Las tallas de cada categoría (`categoria_tallas`) y sus habituales. Si no cargan, la hoja ofrece todas.
    leerTallasDeCategorias().catch(() => null),
  ]);
  // Las tallas que cada categoría ofrece se cruzan con las tallas vigentes: sin cualquiera de las dos listas, no hay cruce que ofrecer.
  const ejes = tallas && tallasDeCategorias ? tallasPorCategoriaDe(tallasDeCategorias, tallas) : null;
  return {
    categorias: activas(categorias ?? []).map(({ id, nombre, prefijo, familia }) => ({ id, nombre, prefijo, familia })),
    tallas: aprobadas(tallas ?? [])
      .map(({ id, valor }) => ({ id, valor }))
      .sort((a, b) => ordenTalla(a.valor, b.valor)),
    tallasPorCategoria: ejes?.tallas ?? null,
    habitualesPorCategoria: ejes?.habituales ?? {},
    colores: enSuOrden(activas(colores ?? [])).map((c) => ({ codigo: c.codigo, nombre: c.nombre, hex: c.hex, familiaColor: c.familia_color ?? "", sinonimos: c.sinonimos ?? [] })),
  };
}

/** Suma el uso de colores por categoría, que sale del catálogo que la pantalla ya cargó (sin otra consulta). */
export function armarListasPrendaLibre(leidas: ListasPrendaLibreLeidas, variantes: readonly { categoria: string | null; color: string | null }[]): ListasPrendaLibre {
  return { ...leidas, usoColores: usoDeColores(variantes, leidas.categorias, leidas.colores) };
}
