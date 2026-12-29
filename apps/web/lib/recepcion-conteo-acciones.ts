import { conDueno } from "@/lib/dueno-reglas";
import { leerReferencias, RPC_PRECIO_REFERENCIA, type ReferenciasDeCosto } from "@/lib/referencia-de-costo";
import { createClient } from "@/lib/supabase/client";
import { firmar, type Firma } from "@/lib/responsable-reglas";
import type { ErrorDeBase } from "@/lib/recepcion-envio-acciones";
import { ultimaCompraDe, type UltimaCompra } from "@/lib/costo-de-antes-reglas";
import { leerCostoPrenda } from "@/lib/costo-prenda-reglas";
import { leerResultadoDeSalida, leerSalidas, RPC_CORREGIR_SALIDA, RPC_LLEVAR_AL_STOCK, RPC_SALIDAS_DEL_ENVIO, type ArgsLlevarAlStock, type ResultadoDeSalida, type SalidaDelEnvio } from "@/lib/recepcion-salida-reglas";
import {
  leerConteosDelEnvio,
  leerCostoAnotado,
  leerEnvioAbierto,
  leerGuardado,
  leerMovido,
  RPC_MOVER_MODELO,
  type ArgsMoverModelo,
  leerResuelto,
  leerValidacionDePrecio,
  RPC_ANOTAR_COSTO,
  RPC_CERRAR_CONTEO,
  RPC_COMBINACIONES_QUITABLES,
  RPC_QUITAR_COMBINACIONES,
  leerQuitables,
  RPC_CONTEOS_ENVIO,
  RPC_CORREGIR_GUIA,
  RPC_FOTO_PAPEL,
  RPC_PRECIO_RECEPCION,
  RPC_PRECIOS_RECEPCION,
  RPC_VALIDAR_PRECIOS,
  resultadoDeLigar,
  RPC_GUARDAR_CONTEO,
  RPC_CAMBIAR_LINEA,
  RPC_CORREGIR_LINEA_AL_CONTAR,
  RPC_LIGAR_PRENDA,
  RPC_PONER_PROVEEDOR,
  RPC_PONER_PROVEEDOR_DE_MARCA,
  RPC_CANCELAR_RECEPCION,
  RPC_COSTOS_DE_HOY,
  RPC_CORREGIR_PROVEEDOR,
  RPC_REABRIR_ENVIO,
  RPC_RESOLVER_PENDIENTE,
  RPC_SIN_AVISO,
  RPC_VALIDAR_PRECIO,
  type ArgsAnotarCosto,
  type ArgsGuardarConteo,
  type CostosAnotados,
  type ArgsLigarPrenda,
  type ArgsResolverPendiente,
  type ConteosDelEnvio,
  type LineaParaCerrar,
  type RangoDePrecio,
  type ResultadoDeLigar,
  type ResultadoDeValidar,
} from "@/lib/recepcion-conteo-reglas";
import { conPreciosDeSede, leerPreciosEnSede } from "@/lib/precio-sede-reglas";
import { leerPreciosPropiosDeVariantes } from "@/lib/precios-propios-de-sede";
import {
  leerObservacion,
  leerObservaciones,
  RPC_OBSERVACIONES_ENVIO,
  RPC_REGISTRAR_OBSERVACION,
  type ObservacionDeEnvio,
} from "@/lib/observaciones-envio-reglas";
import { leerResultadoRecepcion, type ResultadoRecepcion } from "@/lib/recepcion-envio-reglas";
import type { PrecioDeHoy } from "@/lib/recepcion-combinaciones-reglas";

// Recibir contando primero (ADR-0393): lo que la cara A le pide a la base. Las reglas viven en cada función (el módulo Recibir, la sede, quien
// hizo la orden no cuenta ni cierra, los candados de stock); aquí solo se arma la llamada con su firma. TODAS las que escriben firman con el
// combo «Responsable» (`fn_actor_persona_id(true)`).

type Respuesta = { data: unknown; error: ErrorDeBase };

/**
 * Guarda lo contado de una línea. Va con `x-espera: no`: contar es de cada toque, y el loader a pantalla completa (ADR-0149) taparía la caja
 * donde se está escribiendo. La pantalla dice «Guardando…» al lado del número.
 */
export async function guardarConteo(args: ArgsGuardarConteo, firma: Firma | null): Promise<{ guardado: ReturnType<typeof leerGuardado>; error: ErrorDeBase }> {
  const { data, error } = (await firmar(createClient().rpc(RPC_GUARDAR_CONTEO as never, args as never), firma).setHeader("x-espera", "no")) as Respuesta;
  return { guardado: error ? null : leerGuardado(data), error: error ?? null };
}

/** Pasa un modelo agregado al contar a otra categoría o marca, en una sola transacción. Con el loader: es lo que guarda la hoja «Editar». */
export async function moverModeloAlContar(args: ArgsMoverModelo, firma: Firma | null): Promise<{ movido: ReturnType<typeof leerMovido>; error: ErrorDeBase }> {
  const { data, error } = (await firmar(createClient().rpc(RPC_MOVER_MODELO as never, args as never), firma)) as Respuesta;
  return { movido: error ? null : leerMovido(data), error: error ?? null };
}

/**
 * Guarda en el envío el costo que se escribió al crear una prenda (ADR-0737): lo leen «Llevar al stock» y el cierre, en este aparato o en otro.
 * Con `x-espera: no`, como contar: la hoja de la prenda ya se cerró y el conteo sigue. Si falla, la pantalla lo deja anotado en el aparato.
 */
export async function anotarCosto(args: ArgsAnotarCosto, firma: Firma | null): Promise<{ anotado: CostosAnotados | null; error: ErrorDeBase }> {
  const { data, error } = (await firmar(createClient().rpc(RPC_ANOTAR_COSTO as never, args as never), firma).setHeader("x-espera", "no")) as Respuesta;
  return { anotado: error ? null : leerCostoAnotado(data), error: error ?? null };
}

/** Vuelve a leer lo contado (después de cerrar, reabrir o «Hacer ahora»). Lectura: no abre el loader. */
export async function leerConteos(despachoId: string): Promise<{ conteos: ConteosDelEnvio | null; error: ErrorDeBase }> {
  const { data, error } = (await createClient().rpc(RPC_CONTEOS_ENVIO as never, { p_despacho_id: despachoId } as never)) as unknown as Respuesta;
  return { conteos: error ? null : leerConteosDelEnvio(data), error: error ?? null };
}

/** Cierra lo contado: lo detallado entra al stock, lo demás queda pendiente. */
export async function cerrarConteo(
  args: { p_despacho_id: string; p_version: number; p_lineas: LineaParaCerrar[]; p_nota: string | null; p_token: string },
  firma: Firma | null,
  duenoId: string | null = null,
): Promise<{ resultado: ResultadoRecepcion | null; error: ErrorDeBase }> {
  const { data, error } = (await firmar(conDueno(createClient().rpc(RPC_CERRAR_CONTEO as never, args as never), duenoId), firma)) as Respuesta;
  return { resultado: error ? null : leerResultadoRecepcion(data), error: error ?? null };
}

/** Cambia el precio de venta de una prenda de este envío: de todas las sedes o solo de la sede que recibe. Rige hacia adelante; lo vendido no se toca. */
export async function cambiarPrecioEnRecepcion(
  args: { p_despacho_id: string; p_producto_id: string; p_precio: number; p_alcance: "todas" | "sede" },
  firma: Firma | null,
): Promise<{ error: ErrorDeBase }> {
  const { error } = (await firmar(createClient().rpc(RPC_PRECIO_RECEPCION as never, args as never), firma)) as Respuesta;
  return { error: error ?? null };
}

/**
 * El precio de venta de una prenda hoy, para mostrarlo junto al campo: el general (el de sus tallas activas, de menor a mayor) y el de ESTA sede (el
 * propio de la tienda si lo tiene encima del general: `fn_precios_en_sede`, la misma regla que la caja; `undefined` si no se pudo leer, y entonces
 * vale el general). Sin costo: esa columna es de otro permiso.
 */
export async function leerPreciosDePrenda(productoId: string, ubicacionId: string | null): Promise<{ general: RangoDePrecio | null; enSede: RangoDePrecio | null | undefined }> {
  const supabase = createClient();
  const { data, error } = await supabase.from("variantes").select("id, precio").eq("producto_id", productoId).eq("activo", true);
  const filas = (data ?? []).map((v) => ({ id: (v as { id: string }).id, precio: Number((v as { precio: number | string }).precio) })).filter((f) => Number.isFinite(f.precio));
  if (error || filas.length === 0) return { general: null, enSede: ubicacionId ? null : undefined };
  const rango = (precios: readonly number[]): RangoDePrecio => ({ desde: Math.min(...precios), hasta: Math.max(...precios) });
  const general = rango(filas.map((f) => f.precio));
  if (!ubicacionId) return { general, enSede: undefined };
  const { data: propios, error: ep } = await leerPreciosPropiosDeVariantes(supabase, ubicacionId, filas.map((f) => f.id));
  if (ep) return { general, enSede: undefined };
  const efectivos = conPreciosDeSede(new Map(filas.map((f) => [f.id, f.precio])), leerPreciosEnSede(propios));
  return { general, enSede: rango([...efectivos.values()]) };
}

/** ¿Se podría guardar este precio? Con el motivo si no, sin guardar nada: la pantalla lo pregunta antes de pedir la confirmación. Lectura. */
export async function validarPrecioEnRecepcion(
  args: { p_despacho_id: string; p_producto_id: string; p_precio: number; p_alcance: "todas" | "sede" },
  firma: Firma | null,
): Promise<ResultadoDeValidar> {
  const { data, error } = (await firmar(createClient().rpc(RPC_VALIDAR_PRECIO as never, args as never), firma)) as Respuesta;
  return leerValidacionDePrecio(data, error);
}

/** El precio de varias combinaciones (color y talla) de una prenda de este envío, todo o nada: `todas` = el general de cada una, `sede` = el de la tienda
 *  que recibe (toda la prenda si se eligieron todas sus tallas al mismo precio; si no, una excepción por combinación). Con el envío abierto. */
export async function cambiarPreciosEnRecepcion(
  args: { p_despacho_id: string; p_producto_id: string; p_precios: Record<string, number>; p_alcance: "todas" | "sede" },
  firma: Firma | null,
): Promise<{ error: ErrorDeBase }> {
  const { error } = (await firmar(createClient().rpc(RPC_PRECIOS_RECEPCION as never, args as never), firma)) as Respuesta;
  return { error: error ?? null };
}

/** ¿Se podrían guardar esos precios por combinación? Con el motivo si no, sin guardar nada. Lectura. */
export async function validarPreciosEnRecepcion(
  args: { p_despacho_id: string; p_producto_id: string; p_precios: Record<string, number>; p_alcance: "todas" | "sede" },
  firma: Firma | null,
): Promise<ResultadoDeValidar> {
  const { data, error } = (await firmar(createClient().rpc(RPC_VALIDAR_PRECIOS as never, args as never), firma)) as Respuesta;
  return leerValidacionDePrecio(data, error);
}

/**
 * Lo que valen hoy las combinaciones de estas prendas: el precio general de cada variante y el que se cobra en ESTA tienda (su excepción, el precio de la
 * prenda aquí o el general: `fn_precios_en_sede`, la misma regla que la caja), y cuántas tallas activas tiene cada prenda (para saber si «solo esta tienda»
 * con todas queda como el precio de la prenda). Sin el costo: esa columna es de otro permiso. Si no se pudo leer, `null` y la pantalla sigue sin precios de hoy.
 */
/** Lo que cuesta hoy cada combinación, para quien ve el dinero de Compras. Si la base no responde, vacío: la hoja dice «sin costo» y el cierre sigue igual. */
/** Lo que la hoja de Recibir necesita para avisar de un costo dudoso antes de guardar (ADR-0668, A4). `null` si la base no respondió o la
 *  cuenta no ve el costo: la hoja no inventa una duda y la base sigue revisando al cerrar. */
export async function leerReferenciasDeCosto(pide: { variantes: readonly string[]; categorias: readonly string[]; lineasDelEnvio: readonly string[] }): Promise<ReferenciasDeCosto | null> {
  const { data, error } = (await createClient().rpc(RPC_PRECIO_REFERENCIA as never, {
    p_variantes: [...new Set(pide.variantes)],
    p_categorias: [...new Set(pide.categorias)],
    p_despacho_items: [...new Set(pide.lineasDelEnvio)],
  } as never)) as unknown as { data: unknown; error: unknown };
  return error ? null : leerReferencias(data);
}

/** La última compra de la prenda y a cuánto (la misma lectura de Historial ▸ Costo). Sin respuesta, `null`: la caja del costo sale sin referencia. */
export async function leerUltimaCompra(productoId: string): Promise<UltimaCompra | null> {
  const { data, error } = (await createClient().rpc("fn_costo_de_la_prenda" as never, { p_producto_id: productoId } as never)) as unknown as { data: unknown; error: unknown };
  return error ? null : ultimaCompraDe(leerCostoPrenda(data));
}

export async function leerCostosDeHoy(varianteIds: readonly string[]): Promise<Record<string, number>> {
  if (varianteIds.length === 0) return {};
  const { data, error } = (await createClient().rpc(RPC_COSTOS_DE_HOY as never, { p_variantes: [...varianteIds] } as never)) as unknown as Respuesta;
  if (error || !data) return {};
  return Object.fromEntries(
    Object.entries(data as Record<string, number | string>)
      .map(([id, costo]) => [id, Number(costo)] as const)
      .filter(([, costo]) => Number.isFinite(costo)),
  );
}

export async function leerPreciosDeCombinaciones(
  productoIds: readonly string[],
  ubicacionId: string | null,
): Promise<{ porVariante: Record<string, PrecioDeHoy>; activasPorPrenda: Record<string, number> } | null> {
  if (productoIds.length === 0) return { porVariante: {}, activasPorPrenda: {} };
  const supabase = createClient();
  const { data, error } = await supabase.from("variantes").select("id, producto_id, precio, activo").in("producto_id", [...productoIds]);
  if (error) return null;
  const filas = (data ?? []).map((v) => {
    const f = v as { id: string; producto_id: string; precio: number | string; activo: boolean };
    return { id: f.id, productoId: f.producto_id, precio: Number(f.precio), activo: f.activo };
  });
  let propios = new Map<string, number>();
  if (ubicacionId && filas.length > 0) {
    const { data: ps, error: ep } = await leerPreciosPropiosDeVariantes(supabase, ubicacionId, filas.map((f) => f.id));
    if (!ep) propios = leerPreciosEnSede(ps);
  }
  const porVariante: Record<string, PrecioDeHoy> = {};
  const activasPorPrenda: Record<string, number> = {};
  for (const f of filas) {
    if (!Number.isFinite(f.precio)) continue;
    porVariante[f.id] = { general: f.precio, sede: propios.get(f.id) ?? f.precio };
    // Las tallas activas con precio: la de obsequio (S/ 0) no cuenta (es lo que decide la base para «toda la prenda»).
    if (f.activo && f.precio > 0) activasPorPrenda[f.productoId] = (activasPorPrenda[f.productoId] ?? 0) + 1;
  }
  return { porVariante, activasPorPrenda };
}

/** «Hacer ahora»: termina un pendiente o separa lo que quedó sin separar. */
export async function resolverPendiente(args: ArgsResolverPendiente, firma: Firma | null, duenoId: string | null = null): Promise<{ resuelto: ReturnType<typeof leerResuelto>; error: ErrorDeBase }> {
  // En una sede con dos empresas, lo que entra al stock lleva su dueño (ADR-0542); en las demás, `null` no manda nada.
  const { data, error } = (await firmar(conDueno(createClient().rpc(RPC_RESOLVER_PENDIENTE as never, args as never), duenoId), firma)) as Respuesta;
  return { resuelto: error ? null : leerResuelto(data), error: error ?? null };
}

/**
 * «Crear ahora» ya creó la prenda: el pendiente «por crear» pasa a «sin tallas» de esa prenda y «Para después» deja de mentir si la persona
 * deja las tallas para más tarde (ADR-0393, 2026-10-26). No mete nada al stock: eso es `resolverPendiente`.
 */
export async function ligarPrendaAPendiente(args: ArgsLigarPrenda, firma: Firma | null): Promise<{ resultado: ResultadoDeLigar; error: ErrorDeBase }> {
  const { data, error } = (await firmar(createClient().rpc(RPC_LIGAR_PRENDA as never, args as never), firma)) as Respuesta;
  return { resultado: resultadoDeLigar(data, error), error: error ?? null };
}

/** Pasa un «por crear» a su categoría y su marca de verdad, con lo contado (Felipe 2026-11-06 y 2026-11-07). `p_marca_id` nulo = sin marca; sin cambio, no hace nada. */
export async function cambiarLineaDePendiente(
  args: { p_despacho_id: string; p_pendiente_id: string; p_categoria_id: string; p_marca_id: string | null },
  firma: Firma | null,
): Promise<{ error: ErrorDeBase }> {
  const { error } = (await firmar(createClient().rpc(RPC_CAMBIAR_LINEA as never, args as never), firma)) as Respuesta;
  return { error: error ?? null };
}

/**
 * Mientras se cuenta: pasa las líneas de la compra de un modelo «por crear» a su categoría y su marca de verdad, con lo contado (Felipe 2026-11-12,
 * 20261112162000). `p_marca_id` nulo = sin marca (Felipe 2026-11-14, 20261114205000). Con el envío cerrado es `cambiarLineaDePendiente`. No toca la orden,
 * la factura, el proveedor, el stock ni los costos.
 */
export async function corregirLineaAlContar(
  args: { p_despacho_id: string; p_despacho_item_ids: string[]; p_categoria_id: string; p_marca_id: string | null },
  firma: Firma | null,
): Promise<{ error: ErrorDeBase }> {
  const { error } = (await firmar(createClient().rpc(RPC_CORREGIR_LINEA_AL_CONTAR as never, args as never), firma)) as Respuesta;
  return { error: error ?? null };
}

/** Las tallas y colores que nacieron en este envío y se pueden quitar. Es lectura: sin respuesta, ninguno (no se ofrece la ×). */
export async function leerCombinacionesQuitables(despachoId: string): Promise<Set<string>> {
  const { data, error } = (await createClient().rpc(RPC_COMBINACIONES_QUITABLES as never, { p_despacho_id: despachoId } as never)) as Respuesta;
  return error ? new Set() : leerQuitables(data);
}

/** Quita (archiva) las tallas o colores agregados por error en este envío. Todo o nada. */
export async function quitarCombinaciones(args: { p_despacho_id: string; p_variante_ids: string[] }, firma: Firma | null): Promise<{ error: ErrorDeBase }> {
  const { error } = (await firmar(createClient().rpc(RPC_QUITAR_COMBINACIONES as never, args as never), firma)) as Respuesta;
  return { error: error ?? null };
}

/** Reabre un envío cerrado para cuadrarlo (decisión 5). */
export async function reabrirEnvio(
  args: { p_despacho_id: string; p_version: number; p_motivo: string; p_token: string },
  firma: Firma | null,
): Promise<{ abierto: ReturnType<typeof leerEnvioAbierto>; error: ErrorDeBase }> {
  const { data, error } = (await firmar(createClient().rpc(RPC_REABRIR_ENVIO as never, args as never), firma)) as Respuesta;
  return { abierto: error ? null : leerEnvioAbierto(data), error: error ?? null };
}

/** Cancela la recepción de un envío que llegó sin aviso y se abrió (ADR-0605): queda anulado, con quién, cuándo y por qué. */
export async function cancelarRecepcion(args: { p_despacho_id: string; p_version: number; p_motivo: string }, firma: Firma | null): Promise<{ error: ErrorDeBase }> {
  const { error } = (await firmar(createClient().rpc(RPC_CANCELAR_RECEPCION as never, args as never), firma)) as Respuesta;
  return { error: error ?? null };
}

/** Corrige de quién llegó un envío sin aviso (quien ve el dinero de Compras), con su motivo. */
export async function corregirProveedorEnvio(args: { p_despacho_id: string; p_proveedor_id: string; p_motivo: string }, firma: Firma | null): Promise<{ error: ErrorDeBase }> {
  const { error } = (await firmar(createClient().rpc(RPC_CORREGIR_PROVEEDOR as never, args as never), firma)) as Respuesta;
  return { error: error ?? null };
}

/** «Llegó sin aviso»: abre en la sede un envío sin guía de ese proveedor, o sin proveedor (`null`: por confirmar, Felipe 2026-10-14). */
export async function abrirEnvioSinAviso(
  args: { p_ubicacion_id: string; p_proveedor_id: string | null; p_numero_guia: string | null; p_nota: string | null; p_token: string },
  firma: Firma | null,
): Promise<{ abierto: ReturnType<typeof leerEnvioAbierto>; error: ErrorDeBase }> {
  const { data, error } = (await firmar(createClient().rpc(RPC_SIN_AVISO as never, args as never), firma)) as Respuesta;
  return { abierto: error ? null : leerEnvioAbierto(data), error: error ?? null };
}

/** El proveedor de todo lo de una marca en un envío sin aviso abierto (`p_marca_id` nulo = sin marca; Felipe 2026-11-07). Antes de cerrar. */
export async function ponerProveedorDeMarca(args: { p_despacho_id: string; p_marca_id: string | null; p_proveedor_id: string }, firma: Firma | null): Promise<{ error: ErrorDeBase }> {
  const { error } = (await firmar(createClient().rpc(RPC_PONER_PROVEEDOR_DE_MARCA as never, args as never), firma)) as Respuesta;
  return { error: error ?? null };
}

/**
 * Pone el proveedor de un envío sin aviso que se abrió sin saberlo (una sola vez; el mismo otra vez no hace nada). Antes de cerrar.
 * @public Sin uso desde 2026-11-07: el cierre pone el proveedor marca por marca (`ponerProveedorDeMarca`). Se queda mientras la web publicada llame a
 * `poner_proveedor_envio`; se quita junto con esa función de la base cuando ninguna web la use.
 */
export async function ponerProveedorEnvio(
  args: { p_despacho_id: string; p_proveedor_id: string },
  firma: Firma | null,
): Promise<{ ok: boolean; error: ErrorDeBase }> {
  const { error } = (await firmar(createClient().rpc(RPC_PONER_PROVEEDOR as never, args as never), firma)) as Respuesta;
  return { ok: !error, error: error ?? null };
}

/** Escribe o corrige el número de guía de un envío abierto (al cerrar). Devuelve la versión nueva del envío: es la que se pasa al cerrar. */
export async function corregirGuiaEnvio(
  args: { p_despacho_id: string; p_numero_guia: string },
  firma: Firma | null,
): Promise<{ version: number | null; error: ErrorDeBase }> {
  const { data, error } = (await firmar(createClient().rpc(RPC_CORREGIR_GUIA as never, args as never), firma)) as Respuesta;
  const r = !error && data && typeof data === "object" ? (data as { version?: unknown }) : null;
  return { version: r && typeof r.version === "number" ? r.version : null, error: error ?? null };
}

/** Las observaciones de un envío (ADR-0507). Lectura: no abre el loader. Sin la base al día devuelve una lista vacía y el error. */
export async function leerObservacionesDelEnvio(despachoId: string): Promise<{ observaciones: ObservacionDeEnvio[]; error: ErrorDeBase }> {
  const { data, error } = (await createClient().rpc(RPC_OBSERVACIONES_ENVIO as never, { p_despacho_id: despachoId } as never)) as unknown as Respuesta;
  return { observaciones: error ? [] : leerObservaciones(data), error: error ?? null };
}

/** Anota una observación (tipo + mensaje) de una línea del envío o del envío entero. El token hace seguro el doble clic y el reintento. */
export async function registrarObservacion(
  args: { p_despacho_id: string; p_despacho_item_id: string | null; p_tipo: string; p_mensaje: string; p_token: string },
  firma: Firma | null,
): Promise<{ observacion: ObservacionDeEnvio | null; error: ErrorDeBase }> {
  const { data, error } = (await firmar(createClient().rpc(RPC_REGISTRAR_OBSERVACION as never, args as never), firma)) as Respuesta;
  return { observacion: error ? null : leerObservacion(data), error: error ?? null };
}

/** Pone la foto (ya subida al depósito) de un papel de la compra que llegó sin ella. Solo agrega: un papel con foto no la cambia. */
export async function agregarFotoPapel(args: { p_despacho_id: string; p_papel_id: string; p_foto_ruta: string }, firma: Firma | null): Promise<{ error: ErrorDeBase }> {
  const { error } = (await firmar(createClient().rpc(RPC_FOTO_PAPEL as never, args as never), firma)) as Respuesta;
  return { error: error ?? null };
}

/** Mete al stock lo repartido de una prenda sin cerrar el envío. */
export async function llevarAlStock(args: ArgsLlevarAlStock, firma: Firma | null, duenoId: string | null = null): Promise<{ resultado: ResultadoDeSalida | null; error: ErrorDeBase }> {
  const { data, error } = (await firmar(conDueno(createClient().rpc(RPC_LLEVAR_AL_STOCK as never, args as never), duenoId), firma)) as Respuesta;
  return { resultado: error ? null : leerResultadoDeSalida(data), error: error ?? null };
}

/** Deshace una tanda, mientras siga en el almacén. */
export async function corregirSalida(args: { p_salida_id: string; p_motivo: string; p_token: string }, firma: Firma | null): Promise<{ ok: boolean; error: ErrorDeBase }> {
  const { error } = (await firmar(createClient().rpc(RPC_CORREGIR_SALIDA as never, args as never), firma)) as Respuesta;
  return { ok: !error, error: error ?? null };
}

/** Lo que salió de este envío y sigue vigente. Si no se pudo leer, nada: el botón «Corregir» no sale y lo demás sigue igual. */
export async function leerSalidasDelEnvio(despachoId: string): Promise<SalidaDelEnvio[]> {
  const { data, error } = (await createClient().rpc(RPC_SALIDAS_DEL_ENVIO as never, { p_despacho_id: despachoId } as never)) as Respuesta;
  return error ? [] : leerSalidas(data);
}
