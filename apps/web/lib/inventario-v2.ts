import { unstable_rethrow } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigir, leerPorTandasDeIds, leerTodas, LECTURA_GRANDE } from "@/lib/resultado";
import { leerSububicaciones } from "@/lib/vocabularios";
import { lugarDeDanadasDe } from "@/lib/vocabularios-reglas";
import { ID_CARGO_ESPECIAL } from "@/lib/cargo-especial";
import { sumarCantidades, type Cantidades, type FilaCantidadCruda } from "@/lib/inventario-reglas";
import { fotoDeLaFila } from "@/lib/color-estampado-reglas";
import type { FotoCruda } from "@/lib/producto-fotos-reglas";
import { agruparStockPorSede, type FilaStock as FilaStockSede, type SedeConStockId } from "@/lib/stock-por-sede";
import type { DuenoDeStock } from "@/lib/stock-por-dueno-reglas";
import { codigoDeEtiqueta } from "@/lib/prenda-reglas";
import { COLUMNAS_FILA_EN_CERO, filaEnCero } from "@/lib/existencias-fila-en-cero";
import { getPreciosPorSede } from "@/lib/precios-sede-datos";
import { getCatalogo } from "@/lib/catalogo-v2";
import { armarFilasStock, detallesDesdeCatalogo, type DetalleDeFila } from "@/lib/stock-de-sede-reglas";
import { precioEnLaSede } from "@/lib/precio-sede-reglas";
import { leerEnArreglo, type EnArreglo, type NoSePudo } from "@/lib/danadas-arreglo";
import { BUCKET_FOTOS_DANADAS, leerRutasDeFotos, RPC_FOTOS_DE_DANADAS } from "@/lib/danadas-foto";
import {
  leerDanadasAlTaller,
  leerDevolvibles,
  leerTipoDano,
  origenDeDanada,
  RPC_DANADAS_AL_TALLER,
  RPC_DANADAS_DEVOLVIBLES,
  type DesdeDanada,
  type DevolucionPosible,
  type OrigenDanada,
  type TipoDano,
} from "@/lib/danadas-reglas";
import { desdeDeLaEntrada } from "@/lib/danadas-correccion";
import type { CoberturaPiso, RitmoReciente } from "@/lib/existencias-ritmo";
import type { PisoDeTalla } from "@/lib/piso-plan";

// Las páginas (server) importan todo desde acá; los componentes cliente
// importan SOLO `inventario-reglas.ts`.
export * from "@/lib/inventario-reglas";

// Stock por ubicación para la pantalla de Inventario. `retail.stock` es un
// snapshot derivado de `movimientos` (nunca se edita a mano) — acá solo se
// LEE. Desde 20260914210000_inventario_piso_almacen.sql, `stock` tiene una
// fila por (variante, sububicación) cuando la ubicación separa piso de
// venta y almacén de tienda (las 2 tiendas) — Taller sigue con una sola
// fila por variante (`sububicacion_id` null), y `piso`/`almacen`/`danado`
// quedan en `null` para esa ubicación: "no aplica" nunca se disfraza de 0.
export type FilaStock = {
  varianteId: string;
  /** Para abrir `AjustarInventarioModal` desde la fila (es por producto). */
  productoId: string;
  /** Lo que se MUESTRA, se busca y se exporta como código de la prenda: `variantes.codigo` (el de la
   *  etiqueta) y, solo si falta, el `sku` legado (`codigoDeEtiqueta`). El nombre quedó del legado: el `sku`
   *  real es NULL en casi todas las variantes (ADR-0058). */
  sku: string;
  talla: string | null;
  color: string | null;
  /** `#rrggbb` de `colores.hex`; null en los colores que no son un color
   *  (Estampado, Multicolor, Animal print) — la pantalla los dibuja distinto. */
  colorHex: string | null;
  /** El color es un estampado (ADR-0634): se reconoce por su foto. Ausente = se dibuja como cualquier color. */
  colorEstampado?: boolean;
  referencia: string;
  /** El precio de catálogo de la variante (`variantes.precio`), para la tarjeta de Existencias (2026-10-05). Opcional: una fila armada por
   *  una prueba o por otra lectura no lo trae, y la tarjeta simplemente no lo dibuja. */
  precio?: number | null;
  /** El precio de arriba es el de ESTA sede (precio propio, Felipe 2026-10-09): la tarjeta dice «Precio de esta tienda». */
  precioDeSede?: boolean;
  categoria: string | null;
  /** `categorias.prefijo` y `categorias.familia`: de ahí sale el ícono de la prenda sin foto (`MosaicoPrenda`, 2026-10-04).
   *  Opcionales: una fila armada por una prueba o por una lista que no los pidió dibuja la percha, no se cae. */
  categoriaPrefijo?: string | null;
  categoriaFamilia?: string | null;
  codigosBarras: string[];
  /** La foto principal del PRODUCTO (`producto_fotos.es_principal`; si
   *  ninguna está marcada, la de menor `orden`). Null si el producto no
   *  tiene fotos todavía — la fila dibuja un marcador, no un roto. */
  fotoUrl: string | null;
  /** NUNCA incluye lo que está en `cuarentena` (20260917100000): dañado no
   *  es stock vendible, no puede sumar acá. */
  total: number;
  piso: number | null;
  almacen: number | null;
  /** Unidades de esta variante hoy en `cuarentena`, pendientes de resolver
   *  (Liquidada/Se botó/Donada). `null` en ubicaciones que no separan piso
   *  de almacén (Taller) — mismo criterio que `piso`/`almacen`. */
  danado: number | null;
  /** Unidades APARTADAS para clientas (`stock.cantidad_apartada`, ADR-0141). Siguen físicamente en
   *  la tienda — por eso cuentan en `total`/`piso`/`almacen`, y el conteo físico no cambia — pero NO
   *  se pueden vender ni mover: la base rechaza esas operaciones. */
  apartado: number;
  /** `total - apartado`: lo que de verdad se puede vender o mover ahora. */
  disponible: number;
  /** Lo mismo, por lugar (`piso - apartado del piso`). `null` donde no se separa piso/almacén. */
  pisoDisponible: number | null;
  almacenDisponible: number | null;
};

export type ResumenInventario = {
  total: number;
  /** Apartadas para clientas (incluidas en `total`) y lo que queda para vender: `total - apartado`. */
  apartado: number;
  disponible: number;
  piso: number | null;
  almacen: number | null;
  separaPisoAlmacen: boolean;
};

// `42703` = undefined_column: PostgREST lo devuelve cuando el `select` nombra una columna que la base no tiene.
const COLUMNA_INEXISTENTE = "42703";

/**
 * El stock de una sede, fila por prenda, con lo que la fila dice de la prenda (foto, talla, color, códigos, precio). Lo usan Existencias,
 * Traslados ▸ Nuevo, Bajar al piso, Cuadrar y el conteo.
 *
 * En dos lecturas que corren juntas (2026-11-13, `docs/innovacion/2026-11-13-cambiar-de-modulo.md` #4): las cantidades, frescas y
 * delgadas, y la copia guardada del catálogo para el detalle. Antes se pedía todo embebido en la lectura del stock: 716 ms de media en
 * producción, lo más pesado de Existencias. Si alguna prenda con stock no está en la copia, se hace la lectura completa de antes: nunca
 * falta una fila (una prenda que no sale parece sin stock).
 */
export async function getStockPorUbicacion(ubicacionId: string, cantidades?: Promise<CantidadesDeSede>): Promise<FilaStock[]> {
  const supabase = await createClient();
  const [filas, catalogo, precios] = await Promise.all([
    // Existencias ya las pidió para arrancar el ritmo con ellas (`getCantidadesDeSede`): se usan esas, sin volver a leer.
    cantidades ?? leerCantidadesDeSede(supabase, ubicacionId),
    getCatalogo(),
    // El precio de ESTA sede (precio propio, Felipe 2026-10-09). Si no se puede leer, el general: nunca se cae por esto.
    getPreciosPorSede([ubicacionId]),
  ]);
  const { detalles, faltan } = detallesDesdeCatalogo(filas, catalogo, precios[ubicacionId] ?? {});
  if (faltan.length > 0) {
    console.warn(JSON.stringify({ evento: "stock_sede_fuera_de_la_copia", ubicacionId, faltan: faltan.length }));
    return getStockPorUbicacionCompleto(ubicacionId);
  }
  return armarFilasStock(filas, detalles);
}

/** Lo que trae la lectura de respaldo: una prenda con sus filas de `stock` en la ubicación. */
type PrendaConStock = {
  id: string;
  sku: string | null;
  codigo: string | null;
  precio: number | null;
  talla: { valor: string } | null;
  color: { codigo: string; nombre: string; hex: string | null; tipo: string | null } | null;
  producto: { id: string; referencia: string; categoria: { nombre: string; prefijo: string | null; familia: string | null } | null } | null;
  codigos_barras: { codigo: string }[] | null;
  stock: { cantidad: number; cantidad_apartada?: number; sububicacion: { tipo: string | null } | null }[];
};

/**
 * El respaldo de `getStockPorUbicacion` cuando una prenda no está en la copia del catálogo: la lee de la base, con su detalle.
 *
 * UNA fila por prenda, con sus filas de `stock` adentro, y las fotos una vez por producto en una lectura aparte (2026-11-13). Antes se leía
 * `stock` primero y cada fila traía la prenda entera: en una tienda la prenda viajaba dos veces (piso y almacén) y, con ella, TODAS las fotos
 * de su producto, repetidas en cada talla. En TRU eran 3.477 filas y 3,8 MB, 1,7 MB de ellos enlaces de fotos repetidos (medido en producción
 * el 2026-11-13: los picos de «Network out» de la base). Así son ~1,25 MB, con la misma salida.
 */
async function getStockPorUbicacionCompleto(ubicacionId: string): Promise<FilaStock[]> {
  const supabase = await createClient();

  // Pide también `cantidad_apartada` (ADR-0141). TEMPORAL — mientras `20260920160000_apartar_stock.sql` no esté
  // pegada en producción: sin la columna se reintenta sin ella y todo queda como antes (apartado = 0); la base
  // seguiría rechazando lo no disponible. Retirar el reintento cuando la migración esté aplicada (BACKLOG).
  // Por páginas (`leerTodas`): TRU pasa de 1.900 prendas y PostgREST corta en 1.000 (las filas de `stock` de adentro
  // no cuentan para ese tope). `id` desempata: una fila por prenda.
  const leerPrendas = (conApartada: boolean) =>
    leerTodas((desde, hasta) => supabase
      .from("variantes")
      .select(
        `id, sku, codigo, precio, talla:tallas ( valor ),
         color:colores ( codigo, nombre, hex, tipo ),
         producto:productos ( id, referencia, categoria:categorias ( nombre, prefijo, familia ) ),
         codigos_barras ( codigo ),
         stock!inner ( cantidad, ${conApartada ? "cantidad_apartada, " : ""}sububicacion:sububicaciones ( tipo ) )`
      )
      // `!inner` + este filtro: solo las prendas con alguna fila de `stock` en ESTA ubicación, y adentro solo esas
      // filas (una fila en 0 también cuenta: es el SIN STOCK que una tienda quiere ver).
      .eq("stock.ubicacion_id", ubicacionId)
      // La variante centinela del «Monto manual» tiene 999.999 unidades por ubicación (`lib/cargo-especial.ts`).
      .neq("id", ID_CARGO_ESPECIAL)
      // Una variante descontinuada no reaparece con stock (6 productos de prueba archivados el 2026-09-16 dejaron
      // ~1.600 unidades fantasma).
      .eq("activo", true)
      .order("id")
      .range(desde, hasta), LECTURA_GRANDE);

  const conColumna = await leerPrendas(true);
  const prendas = (
    conColumna.error?.code === COLUMNA_INEXISTENTE
      ? exigir(await leerPrendas(false), "el inventario de esta ubicación")
      : exigir(conColumna, "el inventario de esta ubicación")
  ) as unknown as PrendaConStock[];

  // Las filas de `stock` sueltas, como las espera la regla única de cantidades.
  const filas: FilaCantidadCruda[] = prendas.flatMap((p) =>
    p.stock.map((s) => ({ variante_id: p.id, cantidad: s.cantidad, cantidad_apartada: s.cantidad_apartada ?? 0, sububicacion: s.sububicacion }))
  );

  const productoIds = [...new Set(prendas.map((p) => p.producto?.id).filter((id): id is string => !!id))];
  const [fotosRes, preciosPorSede] = await Promise.all([
    // Las fotos, una vez por producto (no una vez por talla). Por tandas de ids: 350 productos no caben en una URL.
    leerPorTandasDeIds(productoIds, (tanda) =>
      leerTodas((desde, hasta) =>
        supabase.from("producto_fotos").select("id, producto_id, url, orden, es_principal, color_codigo").in("producto_id", tanda).order("id").range(desde, hasta)
      )
    ),
    // El precio de ESTA sede (precio propio, Felipe 2026-10-09). Si no se puede leer, el general: nunca se cae por esto.
    getPreciosPorSede([ubicacionId]),
  ]);
  const fotosPorProducto = new Map<string, FotoCruda[]>();
  for (const f of exigir(fotosRes, "las fotos del inventario")) {
    const lista = fotosPorProducto.get(f.producto_id);
    if (lista) lista.push(f);
    else fotosPorProducto.set(f.producto_id, [f]);
  }
  const propios = preciosPorSede[ubicacionId] ?? {};

  const porVariante = new Map<string, DetalleDeFila>();
  for (const p of prendas) {
    porVariante.set(p.id, {
      varianteId: p.id,
      productoId: p.producto?.id ?? "",
      sku: codigoDeEtiqueta(p),
      talla: p.talla?.valor ?? null,
      color: p.color?.nombre ?? null,
      colorHex: p.color?.hex ?? null,
      referencia: p.producto?.referencia ?? "",
      categoria: p.producto?.categoria?.nombre ?? null,
      categoriaPrefijo: p.producto?.categoria?.prefijo ?? null,
      categoriaFamilia: p.producto?.categoria?.familia ?? null,
      codigosBarras: (p.codigos_barras ?? []).map((c) => c.codigo),
      fotoUrl: fotoDeLaFila(p.color, p.producto ? fotosPorProducto.get(p.producto.id) : null),
      colorEstampado: p.color?.tipo === "estampado",
      precio: propios[p.id] ?? p.precio ?? null,
      ...(propios[p.id] !== undefined ? { precioDeSede: true } : {}),
    });
  }
  return armarFilasStock(filas, porVariante);
}

/**
 * Solo las cantidades de cada prenda en una sede, para la caja (Vender, Apartados, Cambios): el detalle (foto,
 * talla, códigos) ya lo trae el catálogo. Sin los 5 joins de `getStockPorUbicacion` la lectura de TRU (2.348
 * filas) baja de ~0,9 s a ~0,2 s (medido 2026-09-23). Mismas reglas: `sumarCantidades`.
 */
export async function getDisponibleEnSede(ubicacionId: string): Promise<Map<string, Cantidades>> {
  return sumarCantidades(await leerCantidadesDeSede(await createClient(), ubicacionId));
}

/** Las filas de stock de una sede, solo con sus cantidades: lo que leen la caja (`getDisponibleEnSede`) y `getStockPorUbicacion`. Sin la
 *  variante centinela del «Monto manual» ni las variantes descontinuadas; por páginas, en el orden de la fila (variante, sububicación). */
/** Las cantidades de la sede, delgadas y frescas: una fila por talla y lugar (piso, almacén, cuarentena), sin el detalle de la prenda. */
export type CantidadesDeSede = Awaited<ReturnType<typeof leerCantidadesDeSede>>;

/**
 * Las cantidades de la sede, para pedirlas UNA vez y usarlas en dos lados (Existencias, 2026-11-14): el ritmo reciente arranca apenas
 * llegan —solo necesita qué tallas hay y cuántas cuelgan (`pisoDeCadaTalla`)— y la lista las reutiliza (`getExistencias(…, { cantidades })`).
 * Antes el ritmo esperaba a la lista entera (la red de las otras sedes, lo que viene en camino, el catálogo). Lanza si no se pueden leer,
 * como la lista: sin cantidades no hay pantalla.
 */
export async function getCantidadesDeSede(ubicacionId: string): Promise<CantidadesDeSede> {
  return leerCantidadesDeSede(await createClient(), ubicacionId);
}

async function leerCantidadesDeSede(supabase: Awaited<ReturnType<typeof createClient>>, ubicacionId: string) {
  return exigir(
    await leerTodas((desde, hasta) =>
      supabase
        .from("stock")
        .select("variante_id, cantidad, cantidad_apartada, sububicacion:sububicaciones ( tipo ), variante:variantes!inner ( activo )")
        .eq("ubicacion_id", ubicacionId)
        .neq("variante_id", ID_CARGO_ESPECIAL)
        .eq("variante.activo", true)
        .order("variante_id")
        .order("sububicacion_id")
        .range(desde, hasta),
      LECTURA_GRANDE,
    ),
    "el stock de esta ubicación"
  );
}

export function resumirInventario(filas: FilaStock[]): ResumenInventario {
  const separaPisoAlmacen = filas.some((f) => f.piso !== null);
  return {
    total: filas.reduce((acc, f) => acc + f.total, 0),
    apartado: filas.reduce((acc, f) => acc + f.apartado, 0),
    disponible: filas.reduce((acc, f) => acc + f.disponible, 0),
    piso: separaPisoAlmacen ? filas.reduce((acc, f) => acc + (f.piso ?? 0), 0) : null,
    almacen: separaPisoAlmacen ? filas.reduce((acc, f) => acc + (f.almacen ?? 0), 0) : null,
    separaPisoAlmacen,
  };
}

// ============================================================================
// Existencias (2026-09-16): la pantalla de stock con la estructura de los
// diseños de Felipe — cada prenda trae, además de lo que hay AQUÍ, lo que
// viene en camino hacia acá y lo que hay en las otras sedes. Las dos columnas
// nuevas salen de lo que ya existe: `transferencias`/`transferencia_items`
// (traslados en dos fases, ADR-0068) y `fn_stock_por_sede()` (la misma que
// usa Vender para «no hay tu talla aquí, pero sí en Trujillo»). Nada nuevo
// en la base para esto.
// ============================================================================

export type FilaExistencias = FilaStock & {
  /** Unidades de esta prenda en traslados que vienen HACIA esta ubicación y
   *  todavía no llegaron (`en_transito`; un traslado con diferencia ya entró al stock, ADR-0239). */
  enTransito: number;
  /** Dónde más hay, de más a menos. Vacío si en ninguna otra sede. */
  enRed: SedeConStockId[];
  /** Ritmo reciente (7 días, ledger único — `existencias-ritmo.ts`, 2026-09-25). Solo tiendas;
   *  ausente o null = no se pudo calcular (falló la RPC; ver `coberturaFallo` en el panel). */
  ritmoReciente?: RitmoReciente | null;
  /** Cuánto dura el piso de hoy al Ritmo reciente (`existencias-ritmo.ts`). Solo tiendas;
   *  ausente o null = no se pudo calcular. */
  coberturaPiso?: CoberturaPiso | null;
  /** Lo que el piso pide hoy de esta talla: la decisión del motor del piso (`lib/piso-plan.ts`, ADR-0328 act. 7) — MISMA
   *  fuente que «Hoy» en el filtro, la tabla, la tarjeta, el cajón y el Inicio. La pone la página. Ausente o null = la sede no
   *  separa piso y almacén (Taller) o el motor no pudo leer: no se inventa una acción. */
  planPiso?: PisoDeTalla | null;
  /** Producto marcado `es_prueba` (D-54, ADR-0159): solo llega con `incluirPrueba`. */
  esPrueba?: boolean;
  /** La marca comercial del producto. NO la trae `getExistencias` (su `select` de stock lo comparte la caja): la pone la
   *  página con `conMarca` (`existencias-catalogo-reglas.ts`) desde una lectura aparte y tolerante. Ausente o null = no se
   *  pudo leer. */
  marca?: string | null;
  /** `productos.estado` («activo»/«descontinuado»), para la ventana «Eliminar» (ADR-0252). Lo pone la página con
   *  `conEstadoProducto`, de la misma lectura que la marca. Ausente o null = no se pudo leer. */
  estadoProducto?: string | null;
  /** `productos.descripcion`, para la cabecera del panel de la talla. La pone la página con `conDescripcion`, de la misma lectura
   *  que la marca. Ausente o null = no tiene, o no se pudo leer. */
  descripcion?: string | null;
  /** La familia del color (`colores.familia_color`), para el filtro «Color» agrupado por familia (2026-10-03). La pone la
   *  página con `conFamiliaDeColor`, de una lectura aparte y tolerante. Ausente o null = sin familia o no se pudo leer. */
  colorFamilia?: string | null;
  /** Si el color es una mezcla («Hueso con azul», ADR-0643): sus tonos para partir el punto (`fondoDelPunto`). Lo pone `conFamiliaDeColor`. */
  colorTonos?: readonly string[] | null;
  /** De quién son las unidades de esta talla en esta sede (ADR-0542), solo donde conviven dos empresas y solo si alguien que no es la casa
   *  tiene unidades. La pone la página con `conDuenos`, de una lectura aparte y tolerante. Ausente = nada que decir, o no se pudo leer. */
  duenos?: DuenoDeStock[];
};

/** `fn_stock_por_sede()` entera: ~2.900 filas (variante × sede) y PostgREST corta en 1.000 — «¿dónde más hay?» decía
 *  «en ninguna otra sede» para las que quedaban fuera (medido 2026-09-23). `fn_stock_por_sede_json` (20260923171700)
 *  la devuelve en UNA fila jsonb: un solo cálculo, sin páginas. La usan Vender, Apartados, Cambios y Existencias.
 *  Devuelve la forma de supabase-js: cada pantalla elige exigir o tolerar. */
export async function leerStockDeLasSedes(): Promise<{ data: FilaStockSede[] | null; error: { message: string } | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_stock_por_sede_json");
  return { data: error ? null : (data as unknown as FilaStockSede[]), error };
}

export async function getExistencias(
  ubicacionId: string,
  ubicaciones: { id: string; nombre: string }[],
  // `cantidades`: las que la página ya pidió con `getCantidadesDeSede` (para el ritmo). Sin ellas, se leen aquí, como siempre.
  opciones: { incluirPrueba?: boolean; cantidades?: Promise<CantidadesDeSede> } = {}
): Promise<FilaExistencias[]> {
  const supabase = await createClient();
  const [stock, redRes, transitoRes, pruebaRes] = await Promise.all([
    getStockPorUbicacion(ubicacionId, opciones.cantidades),
    leerStockDeLasSedes(),
    // Solo los traslados cuyo destino es ESTA ubicación: lo que sale de acá ya
    // se descontó del stock al enviarse y no es «en camino» para esta pantalla.
    // RLS (transferencia_items_select) es bilateral, así que una integrante
    // de la sede destino ve estas filas sin ser líder.
    // Por páginas (análisis de Existencias, tarea #8): PostgREST corta en 1.000 filas sin avisar, y en semana de campaña
    // lo que viene en camino (unos 40 ítems por traslado, varios a la vez) se acerca a eso. Cortado, «En camino» mentía.
    leerTodas((desde, hasta) =>
      supabase
        .from("transferencia_items")
        .select(
          `id, variante_id, cantidad,
           transferencia:transferencias!inner ( estado, ubicacion_destino_id ),
           variante:variantes (
             sku, codigo, talla:tallas ( valor ),
             color:colores ( codigo, nombre, hex, tipo ),
             producto:productos ( id, referencia, categoria:categorias ( nombre, prefijo, familia ), producto_fotos ( url, orden, es_principal, color_codigo ) ),
             codigos_barras ( codigo )
           )`
        )
        .eq("transferencia.ubicacion_destino_id", ubicacionId)
        // Solo `en_transito` (ADR-0270, tarea #5): desde ADR-0239 lo que coincidió en un traslado recibido con diferencia
        // YA entró al stock del destino, y lo que no coincidió espera al líder en el destino, no en el camino. Contarlo acá
        // lo sumaba dos veces: en «Disponible» y en «En camino». Es la misma regla que `fn_existencias` y que Traslados.
        .eq("transferencia.estado", "en_transito")
        .order("id")
        .range(desde, hasta)
    ),
    // D-54 (ADR-0159): qué productos están marcados `es_prueba`, para sacarlos de la lista por
    // defecto (Existencias no llama `getStockPorUbicacion` con un filtro propio — Vender, Cambios
    // y Traslados comparten esa misma función y NO estaban en el alcance de D-54, así que se
    // filtra acá, después, solo para esta pantalla). Aparte del `stock` para no tocar el `select`
    // que comparten esas otras pantallas: si la columna todavía no existe en producción, esta
    // consulta es la única que falla (código `42703`) y se trata como "ningún producto de prueba
    // conocido" en vez de tumbar toda la pantalla.
    supabase.from("productos").select("id").eq("es_prueba", true),
  ]);
  const red = agruparStockPorSede(exigir(redRes, "el stock de las otras sedes"), ubicaciones, ubicacionId);
  const enCamino = exigir(transitoRes, "lo que viene en camino");
  const transito = new Map<string, number>();
  for (const item of enCamino) transito.set(item.variante_id, (transito.get(item.variante_id) ?? 0) + item.cantidad);
  const idsPrueba = new Set((pruebaRes.error ? [] : (pruebaRes.data ?? [])).map((p) => p.id as string));

  const incluirPrueba = opciones.incluirPrueba ?? false;
  const filas: FilaExistencias[] = stock
    .filter((f) => incluirPrueba || !idsPrueba.has(f.productoId))
    .map((f) => ({
      ...f,
      enTransito: transito.get(f.varianteId) ?? 0,
      enRed: red.get(f.varianteId)?.otrasSedes ?? [],
      esPrueba: idsPrueba.has(f.productoId),
    }));

  // Una prenda que viene en camino y que ESTA tienda nunca tuvo no existe en
  // `stock` — y sin fila, la encargada no la vería llegar. Se le arma una
  // fila en cero con lo que trae el traslado (visto probando: Blusa Emma
  // viajando a Trujillo, que solo vendía Blusa Valentina, no aparecía).
  // En Taller (`separaPisoAlmacen` falso) piso/almacén quedan null como en
  // cualquier fila suya.
  const separa = stock.some((f) => f.piso !== null);
  const yaListadas = new Set(filas.map((f) => f.varianteId));
  for (const item of enCamino) {
    if (yaListadas.has(item.variante_id) || item.variante_id === ID_CARGO_ESPECIAL) continue;
    const productoEsPrueba = !!item.variante?.producto?.id && idsPrueba.has(item.variante.producto.id);
    if (productoEsPrueba && !incluirPrueba) continue;
    yaListadas.add(item.variante_id);
    filas.push({
      varianteId: item.variante_id,
      productoId: item.variante?.producto?.id ?? "",
      sku: item.variante ? codigoDeEtiqueta(item.variante) : "",
      talla: item.variante?.talla?.valor ?? null,
      color: item.variante?.color?.nombre ?? null,
      colorHex: item.variante?.color?.hex ?? null,
      referencia: item.variante?.producto?.referencia ?? "",
      categoria: item.variante?.producto?.categoria?.nombre ?? null,
      categoriaPrefijo: item.variante?.producto?.categoria?.prefijo ?? null,
      categoriaFamilia: item.variante?.producto?.categoria?.familia ?? null,
      codigosBarras: (item.variante?.codigos_barras ?? []).map((c) => c.codigo),
      fotoUrl: fotoDeLaFila(item.variante?.color, item.variante?.producto?.producto_fotos),
      colorEstampado: item.variante?.color?.tipo === "estampado",
      total: 0,
      piso: separa ? 0 : null,
      almacen: separa ? 0 : null,
      danado: separa ? 0 : null,
      apartado: 0,
      disponible: 0,
      pisoDisponible: separa ? 0 : null,
      almacenDisponible: separa ? 0 : null,
      enTransito: transito.get(item.variante_id) ?? 0,
      enRed: red.get(item.variante_id)?.otrasSedes ?? [],
      esPrueba: productoEsPrueba,
    });
  }
  return filas.sort((a, b) => a.referencia.localeCompare(b.referencia, "es") || (a.sku ?? "").localeCompare(b.sku ?? "", "es"));
}

/**
 * La fila en cero de UNA talla que esta sede nunca tuvo (ni una fila de `stock`), para abrir «Ajustar stock» en ella.
 *
 * Existencias arma sus filas desde `stock`, y una fila de `stock` nace de un movimiento: una prenda recién creada (o una talla que nunca llegó a
 * esta tienda) no tiene ninguna, así que `?variante=<id>&ajustar=1` —el candado de Editar producto, ADR-0494— no encontraba nada y la pantalla
 * no abría nada: justo la prenda a la que hay que cargarle su primer stock. El ajuste no necesita la fila (`AjustarInventarioModal` lee las
 * tallas del producto de la base y marca «sin historia» la que nunca se movió, ADR-0235): solo necesita saber de qué prenda se habla.
 * `null` si la variante no existe o está apagada. Mismo cuerpo que la fila «en camino» de `getExistencias`.
 */
export async function getFilaSinStockDeVariante(varianteId: string, separaPisoAlmacen: boolean): Promise<FilaExistencias | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("variantes").select(COLUMNAS_FILA_EN_CERO).eq("id", varianteId).eq("activo", true).maybeSingle();
  if (error || !data || varianteId === ID_CARGO_ESPECIAL) return null;
  return filaEnCero(data, separaPisoAlmacen);
}

export type ResumenExistencias = ResumenInventario & {
  /** Unidades en camino hacia esta ubicación, sumando todas las prendas. */
  enTransito: number;
};

/** Solo cantidades. Lo que pide cada talla no se cuenta aquí: lo cuenta `hoyDeTalla` (rediseño 2026-10-04; antes este resumen
 *  llevaba `requierenReposicion` para una tarjeta que ya no existe, y no lo pintaba nadie). */
export function resumirExistencias(filas: FilaExistencias[]): ResumenExistencias {
  return {
    ...resumirInventario(filas),
    enTransito: filas.reduce((acc, f) => acc + f.enTransito, 0),
  };
}

// ============================================================================
// "Dañado" (2026-09-17, ADR-0071): la cola de prendas en cuarentena
// esperando que se decida Liquidada / Se botó / Donada (quien ve Existencias en su sede, ADR-0534)
// (`retail.resolver_prenda_danada`). Consulta aparte de `getStockPorUbicacion`
// porque acá SÍ hace falta historial (desde cuándo, resuelta por quién) —
// `retail.stock` (de donde sale `FilaStock.danado`) es solo el snapshot de
// cuánto hay ahora, sin esos datos.
// ============================================================================

export type PrendaDanada = {
  id: string;
  varianteId: string;
  sku: string;
  talla: string | null;
  color: string | null;
  referencia: string;
  cantidad: number;
  creadoEn: string;
  /** El precio al que esta tienda vende la prenda (su precio propio, si lo tiene; si no, el de la prenda: `fn_precio_en_sede`) —
   *  solo un punto de partida para que el líder no escriba el precio de liquidación desde cero; el precio final es el que él
   *  decide, `liquidar_prenda_danada` no aplica ningún piso ni lo valida contra este número. La liquidación se cobra en la caja
   *  de esta misma tienda, así que el punto de partida es el de su caja (Felipe 2026-10-10). */
  precioReferencia: number;
  /** De dónde llegó (ADR-0328 act. 10): reportada en la tienda, una devolución o un cambio (`origenDeDanada`). */
  origen: OrigenDanada;
  /** Qué tiene, según quien la reportó desde Existencias. Null si llegó por una devolución o un cambio. */
  motivoReporte: string | null;
  /** Qué tiene, de la lista corta (ADR-0564). Null si llegó por una devolución, un cambio o una recepción, o si es de antes de los tipos. */
  tipoDano: TipoDano | null;
  /** ADR-0564: si ya salió de la tienda a arreglarse (cuándo y hacia dónde), o null si sigue en la tienda. */
  enArreglo: EnArreglo | null;
  /** ADR-0564: si volvió de arreglarse SIN arreglo (con su motivo), o null. Sigue en cuarentena, esperando que se decida su destino. */
  noSePudo: NoSePudo | null;
  /** ADR-0564: los enlaces (válidos 1 hora) a las fotos del daño que subió quien la reportó; vacío si no hay o no se pudieron leer. */
  fotos: string[];
  /** Si llegó dañada en una recepción, a qué proveedor se devuelve (ADR-0362, fase 5b, actividad 6a); si no, null (sin el botón). */
  devolucion: DevolucionPosible | null;
  /** ADR-0734 (3c): si llegó del Taller con precio y puede volver a él por falla («Devolver al Taller»); si no, false (sin el botón). */
  alTaller: boolean;
  /** ADR-0640: de dónde salió si se reportó en la tienda (el piso o el almacén, leído de su movimiento de entrada). Es a donde vuelve con
   *  «Me equivoqué de prenda» o «No estaba dañada»; null si llegó de una devolución, un cambio o una recepción (esas no se corrigen). */
  desde: DesdeDanada | null;
  /** ADR-0640: qué prenda decía antes de su última corrección («antes decía talla 28»), o null si nunca se corrigió. */
  corregidaDe: { talla: string | null; color: string | null } | null;
};

export async function getPrendasDanadasPendientes(ubicacionId: string): Promise<PrendaDanada[]> {
  const supabase = await createClient();
  // Por páginas (tarea #8): sin eso, pasado el tope de 1.000 filas de PostgREST las que sobran no aparecían, sin aviso.
  const conTipo = await leerTodas((desde, hasta) =>
    supabase
      .from("prendas_danadas")
      .select(
        `id, cantidad, created_at, motivo_reporte, tipo_dano, cambio_id,
         variante:variantes!prendas_danadas_variante_id_fkey ( id, sku, codigo, talla:tallas ( valor ), precio, color:colores ( nombre ), producto:productos ( referencia ) )`
      )
      .eq("ubicacion_id", ubicacionId)
      .eq("estado", "en_cuarentena")
      .order("created_at")
      .order("id")
      .range(desde, hasta)
  );
  // TEMPORAL — mientras `20261005140000_danadas_reportar_y_se_arreglo.sql` no esté pegada en producción: esta lectura va en el
  // `Promise.all` de /inventario y `exigir` lanza, así que una web publicada antes que el SQL tumbaría Existencias ENTERA, no solo
  // la lista de Dañadas (pasó con #730: la web salió por auto-merge antes que su SQL). Sin la columna se relee sin ella y todo
  // queda como antes (ninguna dañada viene de un reporte); «Reportar dañada» y «Se arregló» solo fallan al usarse. Mismo patrón
  // que `getStockPorUbicacion` con `cantidad_apartada`. Retirar el reintento cuando la migración esté aplicada.
  // Lo mismo con `tipo_dano` (20261029024000, ADR-0564): sin la columna se relee con el motivo y sin el tipo.
  const conMotivo =
    conTipo.error?.code === COLUMNA_INEXISTENTE
      ? await leerTodas((desde, hasta) =>
          supabase
            .from("prendas_danadas")
            .select(
              `id, cantidad, created_at, motivo_reporte, cambio_id,
               variante:variantes!prendas_danadas_variante_id_fkey ( id, sku, codigo, talla:tallas ( valor ), precio, color:colores ( nombre ), producto:productos ( referencia ) )`
            )
            .eq("ubicacion_id", ubicacionId)
            .eq("estado", "en_cuarentena")
            .order("created_at")
            .order("id")
            .range(desde, hasta)
        ).then((r) => ({ ...r, data: r.data?.map((f) => ({ ...f, tipo_dano: null as string | null })) ?? null }))
      : conTipo;
  const filas =
    conMotivo.error?.code === COLUMNA_INEXISTENTE
      ? exigir(
          await leerTodas((desde, hasta) =>
            supabase
              .from("prendas_danadas")
              .select(
                `id, cantidad, created_at, cambio_id,
                 variante:variantes!prendas_danadas_variante_id_fkey ( id, sku, codigo, talla:tallas ( valor ), precio, color:colores ( nombre ), producto:productos ( referencia ) )`
              )
              .eq("ubicacion_id", ubicacionId)
              .eq("estado", "en_cuarentena")
              .order("created_at")
              .order("id")
              .range(desde, hasta)
          ),
          "las prendas dañadas pendientes"
        ).map((f) => ({ ...f, motivo_reporte: null as string | null, tipo_dano: null as string | null }))
      : exigir(conMotivo, "las prendas dañadas pendientes");
  // Lo que acompaña a cada dañada sale de cinco lecturas que no dependen entre sí, así que van A LA VEZ (2026-11-14): una detrás de otra
  // eran seis viajes a la base en fila y Existencias esperaba 0,5–0,8 s por esta lista (`existencias_tramos`), aunque la base tardaba
  // ~50 ms en cada una. Solo si hay algo que pintar; cada una, opcional como antes:
  //   · los precios propios de ESTA tienda (si la lectura falla, el precio de la prenda);
  //   · «Devolver al proveedor» (ADR-0362, fase 5b, actividad 6a): cuáles llegaron dañadas en una recepción y a quién vuelven (sin la
  //     función o sin respuesta, la lista sale sin ese botón);
  //   · cuáles ya salieron a arreglarse (ADR-0564; sin las columnas de `20261029032000` o sin respuesta, ninguna sale marcada);
  //   · las fotos del daño (ADR-0564; sin la función de `20261029034000` o sin respuesta, sin fotos);
  //   · de dónde salió y si se corrigió (ADR-0640; sin respuesta, ninguna se ofrece para corregir);
  //   · «Devolver al Taller» (ADR-0734, 3c): cuáles llegaron del Taller con precio y pueden volver por falla (sin la función o sin respuesta,
  //     la lista sale sin ese botón).
  const hay = filas.length > 0;
  const [propios, devolvibles, salidas, fotos, correcciones, alTaller] = await Promise.all([
    hay ? getPreciosPorSede([ubicacionId]).then((p) => p[ubicacionId] ?? {}) : Promise.resolve({} as Record<string, number>),
    hay ? leerDevolviblesDeSede(supabase, ubicacionId) : Promise.resolve(new Map<string, DevolucionPosible>()),
    hay ? leerEnArregloDeSede(supabase, ubicacionId) : Promise.resolve(new Map<string, SalidaDeArreglo>()),
    hay ? leerFotosDeDanadas(supabase, filas.map((f) => f.id)) : Promise.resolve(new Map<string, string[]>()),
    hay ? leerCorreccionesDeSede(supabase, ubicacionId) : Promise.resolve(new Map<string, CorreccionDeDanada>()),
    hay ? leerAlTallerDeSede(supabase, ubicacionId) : Promise.resolve(new Set<string>()),
  ]);
  return filas.map((f) => ({
    id: f.id,
    varianteId: f.variante?.id ?? "",
    sku: f.variante ? codigoDeEtiqueta(f.variante) : "",
    talla: f.variante?.talla?.valor ?? null,
    color: f.variante?.color?.nombre ?? null,
    referencia: f.variante?.producto?.referencia ?? "",
    cantidad: f.cantidad,
    creadoEn: f.created_at,
    precioReferencia: precioEnLaSede(propios, f.variante?.id, f.variante?.precio) ?? 0,
    origen: origenDeDanada({ motivoReporte: f.motivo_reporte, cambioId: f.cambio_id, tipoDano: f.tipo_dano }),
    motivoReporte: f.motivo_reporte,
    tipoDano: leerTipoDano(f.tipo_dano),
    enArreglo: salidas.get(f.id)?.enArreglo ?? null,
    noSePudo: salidas.get(f.id)?.noSePudo ?? null,
    fotos: fotos.get(f.id) ?? [],
    devolucion: devolvibles.get(f.id) ?? null,
    alTaller: alTaller.has(f.id),
    desde: correcciones.get(f.id)?.desde ?? null,
    corregidaDe: correcciones.get(f.id)?.corregidaDe ?? null,
  }));
}

/**
 * Dónde deja la tienda las prendas dañadas (ADR-0564, `sububicaciones.lugar` de la cuarentena), o null si aún no lo marcó. Dato
 * secundario: NUNCA lanza. Sin la columna (la web salió antes que `20261029031000`) o sin respuesta, no hay lugar y la pantalla sigue como antes.
 */
export async function getLugarDeDanadas(ubicacionId: string): Promise<string | null> {
  // Sale del vocabulario de sububicaciones guardado (ADR-0765), el mismo que lee `getSububicaciones`: una lectura para los dos.
  try {
    return lugarDeDanadasDe(await leerSububicaciones(), ubicacionId);
  } catch (error) {
    // relleno-a-proposito: sin el lugar de las dañadas la pantalla sigue como antes; lo de Next (redirección, pantalla dinámica) sigue su camino
    unstable_rethrow(error);
    return null;
  }
}

/** Los enlaces firmados (1 hora) a las fotos del daño de esas dañadas. Nunca lanza: cualquier fallo es «sin fotos». */
async function leerFotosDeDanadas(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[]): Promise<Map<string, string[]>> {
  const enlaces = new Map<string, string[]>();
  const { data, error } = await supabase.rpc(RPC_FOTOS_DE_DANADAS, { p_ids: ids });
  if (error) return enlaces;
  const rutas = leerRutasDeFotos(data);
  const todas = [...rutas.values()].flat();
  if (todas.length === 0) return enlaces;
  const firmadas = await supabase.storage.from(BUCKET_FOTOS_DANADAS).createSignedUrls(todas, 3600);
  const urlDe = new Map((firmadas.data ?? []).map((f) => [f.path, f.signedUrl] as const));
  for (const [id, lista] of rutas) {
    const urls = lista.map((r) => urlDe.get(r)).filter((u): u is string => typeof u === "string");
    if (urls.length > 0) enlaces.set(id, urls);
  }
  return enlaces;
}

type CorreccionDeDanada = { desde: DesdeDanada | null; corregidaDe: { talla: string | null; color: string | null } | null };

/**
 * ADR-0640: de dónde salió cada dañada de la sede (su movimiento de entrada) y, si se corrigió, qué decía antes. Dos lecturas que NUNCA
 * lanzan: sin respuesta, ninguna se ofrece para corregir; sin la columna de la corrección (la web salió antes que `20261110172000`), sin
 * la marca «antes decía».
 */
async function leerCorreccionesDeSede(supabase: Awaited<ReturnType<typeof createClient>>, ubicacionId: string): Promise<Map<string, CorreccionDeDanada>> {
  const res = new Map<string, CorreccionDeDanada>();
  const entradas = await supabase
    .from("prendas_danadas")
    .select(
      `id, entrada:movimientos!prendas_danadas_movimiento_entrada_id_fkey ( tipo,
         origen:sububicaciones!movimientos_sububicacion_pertenece_fk ( tipo ), destino:sububicaciones!movimientos_sububicacion_destino_pertenece_fk ( tipo ) )`
    )
    .eq("ubicacion_id", ubicacionId)
    .eq("estado", "en_cuarentena");
  if (entradas.error) return res;
  for (const f of entradas.data ?? []) {
    res.set(f.id, { desde: desdeDeLaEntrada(f.entrada?.tipo, f.entrada?.origen?.tipo, f.entrada?.destino?.tipo), corregidaDe: null });
  }
  const corregidas = await supabase
    .from("prendas_danadas" as never)
    .select("id, antes:variantes!prendas_danadas_corregida_de_variante_id_fkey ( talla:tallas ( valor ), color:colores ( nombre ) )" as never)
    .eq("ubicacion_id" as never, ubicacionId as never)
    .eq("estado" as never, "en_cuarentena" as never)
    .not("corregida_de_variante_id" as never, "is", null);
  if (corregidas.error) return res;
  for (const f of (corregidas.data ?? []) as unknown as { id: string; antes: { talla: { valor: string } | null; color: { nombre: string } | null } | null }[]) {
    if (!f.antes) continue;
    const previo = res.get(f.id) ?? { desde: null, corregidaDe: null };
    res.set(f.id, { ...previo, corregidaDe: { talla: f.antes.talla?.valor ?? null, color: f.antes.color?.nombre ?? null } });
  }
  return res;
}

type SalidaDeArreglo = { enArreglo: EnArreglo | null; noSePudo: NoSePudo | null };

async function leerEnArregloDeSede(supabase: Awaited<ReturnType<typeof createClient>>, ubicacionId: string): Promise<Map<string, SalidaDeArreglo>> {
  const { data, error } = await supabase
    .from("prendas_danadas")
    .select("id, en_arreglo_desde, ruta_arreglo, arreglo_volvio_en, arreglo_resultado, arreglo_no_se_pudo_motivo")
    .eq("ubicacion_id", ubicacionId)
    .eq("estado", "en_cuarentena")
    .not("en_arreglo_desde", "is", null);
  const salidas = new Map<string, SalidaDeArreglo>();
  if (error) return salidas;
  for (const f of data ?? []) {
    // Fuera de la tienda: salió y todavía no volvió. Volvió sin arreglo: lo dice su resultado (y su motivo, si lo hay).
    if (f.arreglo_volvio_en === null) {
      const e = leerEnArreglo(f.en_arreglo_desde, f.ruta_arreglo);
      if (e) salidas.set(f.id, { enArreglo: e, noSePudo: null });
    } else if (f.arreglo_resultado === "no_se_pudo") {
      salidas.set(f.id, { enArreglo: null, noSePudo: { motivo: f.arreglo_no_se_pudo_motivo?.trim() || null } });
    }
  }
  return salidas;
}

/** ADR-0734 (3c): las dañadas de la sede que pueden volver al Taller por falla. Nunca lanza. */
async function leerAlTallerDeSede(supabase: Awaited<ReturnType<typeof createClient>>, ubicacionId: string): Promise<Set<string>> {
  const { data, error } = await supabase.rpc(RPC_DANADAS_AL_TALLER as never, { p_ubicacion_id: ubicacionId } as never);
  // relleno-a-proposito: sin la función (la web salió antes que la 3c) o sin respuesta, la lista sale sin «Devolver al Taller».
  return error ? new Set() : leerDanadasAlTaller(data);
}

async function leerDevolviblesDeSede(supabase: Awaited<ReturnType<typeof createClient>>, ubicacionId: string): Promise<Map<string, DevolucionPosible>> {
  try {
    const { data, error } = await supabase.rpc(RPC_DANADAS_DEVOLVIBLES as never, { p_ubicacion_id: ubicacionId } as never);
    return error ? new Map() : leerDevolvibles(data);
  } catch {
    return new Map();
  }
}
