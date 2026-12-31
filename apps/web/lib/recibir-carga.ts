import "server-only";
import { getCatalogoDeLaSede } from "@/lib/catalogo-v2";
import { getLineasCompra, getProveedoresActivos, getRecepcionesRecientes, listarPorRecibir, type Cursor, type FiltrosCompras } from "@/lib/compras";
import type { CompraResumen } from "@/lib/compras-reglas";
import type { CompraPagada } from "@/lib/compras-pagadas-reglas";
import { getResumenRecepciones, listarRecepcionesCompras, listarRecepcionesSinComprobante } from "@/lib/compras-indicadores";
import { getConsignantes } from "@/lib/consignacion";
import { getEnviosDeLotes } from "@/lib/envio";
import { hoyLima, sumarDias } from "@/lib/fechas-lima";
import { TERMINADOS_MAXIMO } from "@/lib/por-terminar-reglas";
import { getMarcasPorProveedor, getRubrosEnUso } from "@/lib/proveedores";
import { getConteosDelEnvio, recibirContandoDisponible } from "@/lib/recepcion-conteo";
import { esEnvioSinAviso } from "@/lib/recepcion-conteo-reglas";
import { getComprasPagadasHacia, getEnviosAMedias, getPorRecibirEnLaSede, getPortadaDeRecibir } from "@/lib/recepcion-envio";
import type { EnvioAMedias } from "@/lib/recepcion-salida-reglas";
import type { FiltrosRecibidas } from "@/lib/recibidas-filtros-reglas";
import { getComprasConNotaFaltante } from "@/lib/saldo-favor";
import { getTrasladosEnCurso, type TrasladoResumen } from "@/lib/traslados";

// Lo que `/recibir` le pide a la base al abrirse (ADR-0764), una función por vista. Vive aquí y no en `page.tsx` para poder CONTARLO:
// la prueba (`recibir-carga.test.ts`) corre estas funciones contra una base de mentira y falla si la pantalla vuelve a pedir de más.
//
// LO QUE CAMBIÓ en «Llegó mercadería», la vista que abre. Medido con esa prueba, para un líder en una tienda: de 26 consultas en 8
// rondas a 17 en 2.
//  · La puerta de hoy (la base que cuenta primero, ADR-0393) no dibuja el catálogo, ni «Llegó esta semana», ni los rubros: son de la
//    puerta de antes (`LlegoMercaderia`). Se leían igual y se tiraban: el catálogo entero de la sede, siete consultas de lotes y una de
//    proveedores. Ahora se piden solo si la base todavía no cuenta primero, que es cuando se dibujan.
//  · Los dueños en consignación ya no se esperan solos antes de empezar: salen con el resto. Las otras dos vistas no los usan y ya no
//    los piden.
//  · Los envíos a medias y las compras pagadas salen apenas la base dice que cuenta primero, las dos a la vez (antes, una ronda cada
//    una después de toda la tanda). Lo contado de cada envío sin aviso sale en esa misma ronda.
//  · Cada lista de lo recibido (`getRecepcionesRecientes`) pasó de cinco consultas en cuatro rondas a cuatro en dos.
//
// LO QUE NO CAMBIA: qué lectura tumba la pantalla y cuál no. El directorio de proveedores se sigue exigiendo; los traslados en camino,
// las facturas pendientes, lo recibido, los costos, los envíos y la consignación siguen siendo secundarios: si fallan, esa parte no sale.
// Una diferencia a propósito: en la puerta de hoy, un catálogo que no se puede leer ya no tumba Recibir, porque ya no se lee ahí.

/**
 * El costo de cada llegada sin factura, solo para quien ve el dinero de Compras (ADR-0126): una prenda que entra sin costo deja el
 * margen sin dato hasta que llegue su factura (ADR-0330, fase 2), y quien paga tiene que verlo. A los demás, ni la columna
 * (`undefined`). Secundario: si no se puede leer, la lista sale igual, sin costos.
 */
async function costosDeLotes(verMontos: boolean, ubicacionId: string, limite = 30): Promise<Record<string, { costo: number | null; sinCosto: boolean }> | undefined> {
  if (!verMontos) return undefined;
  try {
    const filas = await listarRecepcionesSinComprobante({ ubicacionId, limite });
    return Object.fromEntries(filas.map((r) => [r.loteId, { costo: r.costoUnitarioPromedio, sinCosto: r.sinCosto }]));
  } catch (e) {
    console.error("Costos de las llegadas sin factura:", e);
    return undefined;
  }
}

/** El aviso de traslados es secundario: si esta lectura falla, Recibir sigue funcionando sin el aviso (nunca se cae por él). */
const trasladosEnCamino = (ubicacionId: string): Promise<TrasladoResumen[]> =>
  getTrasladosEnCurso(ubicacionId).catch((e: unknown) => {
    console.error("Aviso de traslados en Recibir mercadería:", e);
    return [] as TrasladoResumen[];
  });

type QuienRecibe = {
  ubicacionId: string;
  /** ¿La sede es una tienda? Las prendas en consignación (ADR-0751) solo se etiquetan en una tienda. */
  enTienda: boolean;
  /** Ve el dinero de Compras (`verDineroCompras`, ADR-0161 P2). */
  verMontos: boolean;
};

/** «Llegó mercadería» (ADR-0330), la vista que abre `/recibir`. */
export async function cargarLlegada(q: QuienRecibe & { puedeAgregarProveedor: boolean }) {
  const { ubicacionId } = q;
  // Todo lo de aquí abajo sale en la MISMA ronda, salvo lo que espera a `contando` o a los envíos (se dice en su línea). Las promesas se
  // crean juntas y se esperan juntas en el `Promise.all` del final: ningún `await` en medio.

  // ADR-0393: si la base ya cuenta primero (llega con sus migraciones), la puerta es «Llegó sin aviso» y avisa lo que quedó por terminar.
  const contandoP = recibirContandoDisponible(ubicacionId);
  // Lo que viene de una orden de compra (ADR-0362, fase 4). Secundario: si falla, la tarjeta no sale y la puerta recibe igual.
  const deOrdenesP = getPorRecibirEnLaSede(ubicacionId).catch((e: unknown) => {
    console.error("Envíos de órdenes de compra en Recibir mercadería:", e);
    return null;
  });

  // Cuánto falta en cada envío, con sus fotos (ADR-0781): una sola lectura para todos, en la primera ronda. `null` con una base que todavía
  // no la tiene.
  const portadaP = getPortadaDeRecibir(ubicacionId);

  // Solo con la base que cuenta primero, y apenas lo dice: los envíos a medias (el líder también ve los viejos de OTRA sede) y las compras ya
  // pagadas que vienen a esta sede (ADR-0636): la puerta «sin aviso» las nombra antes de abrir, para que no entren dos veces.
  const deLaPuertaDeHoyP = contandoP.then((contando) =>
    contando.disponible ? Promise.all([getEnviosAMedias(ubicacionId), getComprasPagadasHacia(ubicacionId)]) : ([[], []] as [EnvioAMedias[], CompraPagada[]]),
  );
  // Lo ya contado de cada envío sin aviso abierto, UNA llamada por envío: solo si la portada no lo trajo (la web publicada antes que su
  // migración). El 2026-12-29 una tienda tenía 18 abiertos: eran 18 llamadas para saber sus marcas.
  const conteosSinAvisoP = Promise.all([contandoP, deOrdenesP, portadaP]).then(async ([contando, deOrdenes, portada]) => {
    const sinAvisoAbiertos = contando.disponible && !portada ? (deOrdenes?.envios ?? []).filter(esEnvioSinAviso) : [];
    return new Map(await Promise.all(sinAvisoAbiertos.map(async (e) => [e.id, (await getConteosDelEnvio(e.id)).conteos] as const)));
  });

  // Solo con la puerta DE ANTES (`LlegoMercaderia`, cuando la base todavía no cuenta primero): es la única que dibuja esto.
  const deLaPuertaDeAntesP = contandoP.then((contando) => {
    if (contando.disponible) return null;
    // «Llegó esta semana»: lo recibido en ESTA sede los últimos 7 días (hoy incluido, en días de Lima), con o sin factura.
    const haceUnaSemana = sumarDias(hoyLima(), -6);
    return Promise.all([
      // Lo que se puede recibir AQUÍ (ADR-0505): en Trujillo no se sugiere la blusa de CLAURE que se parece a la de CAYLA.
      getCatalogoDeLaSede(ubicacionId),
      // Secundaria: sin ella la puerta recibe igual, sin la lista ni el aviso de la misma caja.
      getRecepcionesRecientes({ ubicacionId, desde: haceUnaSemana, limite: 20 }).catch((e: unknown) => {
        console.error("Llegó esta semana en Recibir mercadería:", e);
        return [];
      }),
      // Los rubros que ya usan los proveedores: los botones de «Agregar proveedor». Solo si la cuenta puede agregar; secundaria.
      q.puedeAgregarProveedor ? getRubrosEnUso() : Promise.resolve([] as string[]),
    ]).then(([catalogo, recientes, rubrosEnUso]) => ({ catalogo, recientes, rubrosEnUso }));
  });

  const [consignantes, proveedores, marcas, trasladosDeLaSede, porRecibir, costos, deOrdenes, contando, recibidos, [aMedias, comprasPagadas], conteosSinAviso, portada, deLaPuertaDeAntes] = await Promise.all([
    // ADR-0751: las prendas de un dueño en consignación (hoy BHKM) se etiquetan en `/recibir/consignacion`, solo en una tienda. Es secundario.
    // relleno-a-proposito: si la base no responde (o todavía no tiene la consignación), Recibir sigue igual, sin el botón «Prendas de BHKM».
    q.enTienda ? getConsignantes().catch(() => null) : Promise.resolve(null),
    getProveedoresActivos(),
    // Las marcas de cada proveedor ordenan las sugerencias del buscador; si no se pudieron leer, la puerta funciona igual.
    getMarcasPorProveedor(),
    trasladosEnCamino(ubicacionId),
    // Las facturas que le faltan a ESTA sede: si el proveedor elegido tiene, la puerta pregunta si viene con una (ADR-0330).
    // Es secundaria: si la lectura falla, la puerta recibe igual, sin la pregunta.
    listarPorRecibir({}, null, { sinMontos: true, ubicacionId }).catch((e: unknown) => {
      console.error("Facturas pendientes en Llegó mercadería:", e);
      return { filas: [] as CompraResumen[], siguiente: null };
    }),
    costosDeLotes(q.verMontos, ubicacionId, TERMINADOS_MAXIMO),
    deOrdenesP,
    contandoP,
    // «Lo recibido» (Terminados): lo que ya entró a esta sede, lo más reciente primero y paginado de 10 en 10 sobre las últimas 50 (Felipe
    // 2026-10-28); lo demás, en «Ver todo lo recibido».
    getRecepcionesRecientes({ ubicacionId, limite: TERMINADOS_MAXIMO }).catch((e: unknown) => {
      console.error("Lo recibido en Recibir mercadería:", e);
      return [];
    }),
    deLaPuertaDeHoyP,
    conteosSinAvisoP,
    portadaP,
    deLaPuertaDeAntesP,
  ]);
  return { consignantes, proveedores, marcas, trasladosDeLaSede, porRecibir, costos, deOrdenes, contando, recibidos, aMedias, comprasPagadas, conteosSinAviso, portada, deLaPuertaDeAntes };
}

/** `?vista=recibidas`: lo que ya se recibió, sin factura y contra factura. */
export async function cargarRecibidas(q: QuienRecibe & { filtros: FiltrosRecibidas; limite: number }) {
  const [resumen, recepciones, recientes, proveedores, sinFactura, costosSinFactura] = await Promise.all([
    getResumenRecepciones(),
    listarRecepcionesCompras({ busqueda: q.filtros.busqueda, proveedorId: q.filtros.proveedorId, desde: q.filtros.desde, hasta: q.filtros.hasta, limite: q.limite }),
    getRecepcionesRecientes({ conFactura: true, limite: 40 }),
    getProveedoresActivos(),
    // ADR-0330: lo que entra por «Llegó mercadería» sin factura (antes, la lista de «Ingreso sin comprobante»), de esta sede.
    getRecepcionesRecientes({ conFactura: false, ubicacionId: q.ubicacionId, limite: 30 }),
    costosDeLotes(q.verMontos, q.ubicacionId),
  ]);
  // A qué envío pertenece cada guía: las filas de una misma llegada de varios proveedores salen bajo una cabecera.
  const envios = await getEnviosDeLotes(recepciones.map((r) => r.loteId));
  return { resumen, recepciones, recientes, proveedores, sinFactura, costosSinFactura, envios };
}

/** `?vista=factura`: recibir contra una factura ya registrada (ADR-0113). */
export async function cargarContraFactura(q: QuienRecibe & { filtros: FiltrosCompras; cursor: Cursor | null; puedeReclamar: boolean }) {
  const [{ filas: comprasCompletas, siguiente }, catalogo, proveedores] = await Promise.all([
    // ADR-0126: quien no ve el dinero lee los comprobantes por `listar_compras_operativo`, que no trae un solo monto (las
    // tablas de dinero quedan cerradas para él en la base). Quien lo ve (P2) recibe además los montos de `compras_resumen`.
    // ADR-0139: solo los comprobantes que aún le faltan a ESTA tienda, con las cifras de ella.
    listarPorRecibir(q.filtros, q.cursor, { sinMontos: !q.verMontos, ubicacionId: q.ubicacionId }),
    // Lo que se ofrece AQUÍ (ADR-0505): sin las prendas de CLAURE fuera de Lima.
    getCatalogoDeLaSede(q.ubicacionId),
    getProveedoresActivos(),
  ]);
  const compraIds = comprasCompletas.map((c) => c.id);
  // Las líneas se traen solo para los comprobantes de ESTA página (≤ 50).
  const [lineasCompletas, comprasConNotaFaltante, trasladosDeLaSede] = await Promise.all([
    getLineasCompra(compraIds, { sinMontos: !q.verMontos, ubicacionId: q.ubicacionId }),
    q.puedeReclamar ? getComprasConNotaFaltante(compraIds) : Promise.resolve([] as string[]),
    trasladosEnCamino(q.ubicacionId),
  ]);
  return { comprasCompletas, siguiente, catalogo, proveedores, lineasCompletas, comprasConNotaFaltante, trasladosDeLaSede };
}
