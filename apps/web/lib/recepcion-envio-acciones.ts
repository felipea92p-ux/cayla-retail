import { RPC_DETALLE_ENVIO } from "@/lib/ordenes-compra-reglas";
import { galeriaDePrendas, RPC_RECIBIDAS_DEL_PROVEEDOR, leerRecibidasDelProveedor } from "@/lib/recepcion-galeria-reglas";
import { leerCatalogoParaRecibir, RPC_CATALOGO_PARA_RECIBIR, type CategoriaDeLaPrenda, type PrendaDelCatalogo } from "@/lib/recepcion-cual-es-reglas";
import { esFuncionAusente } from "@/lib/recordatorio-cierre-reglas";
import { leerPrendasCreadas, type PrendaCreada } from "@/lib/recepcion-igual-que-anterior";
import { createClient } from "@/lib/supabase/client";
import { firmar, type Firma } from "@/lib/responsable-reglas";
import { conDueno } from "@/lib/dueno-reglas";
import {
  leerDetalleEnvio,
  leerPrendaPreparada,
  leerPrendasParaRecibir,
  leerResultadoApertura,
  leerResultadoRecepcion,
  RPC_ABRIR_DESPACHO,
  rpcDePrepararPrenda,
  RPC_PRENDAS_PARA_RECIBIR,
  RPC_PARECIDAS_PARA_RECIBIR,
  leerParecidasParaRecibir,
  RPC_RECIBIR_DESPACHO,
  RPC_RECIBIR_SIN_ENVIO,
  RPC_ANOTAR_FOTOS,
  leerFotosAnotadas,
  type ArgsAnotarFotos,
  type ArgsPrepararPrenda,
  type DetalleEnvio,
  type ArgsRecibirDespacho,
  leerFichaParaRecibir,
  fotoDeCadaColor,
  type FichaParaRecibir,
  type PrendaRecepcion,
  type ResultadoApertura,
  type ResultadoRecepcion,
} from "@/lib/recepcion-envio-reglas";

// Recibir en la sede un envío de orden de compra (ADR-0362, fase 4): lo que la pantalla le pide a la base. Las reglas viven en cada función
// (el módulo Recibir, la sede del envío, «quien hizo la orden no la recibe», los candados de stock y de costo); aquí solo se arma la llamada
// con su firma. TODAS firman con el combo «Responsable» (`fn_actor_persona_id(true)`): en la tienda se elige quién recibe, también con la
// cuenta de una persona (sin clave en `acciones_sin_responsable`).

export type ErrorDeBase = { code?: string; message: string; hint?: string | null; details?: string | null } | null;

type Respuesta = { data: unknown; error: ErrorDeBase };

/** «Empezar a recibir»: el envío pasa de en camino a abierto (la compradora ya no lo puede anular). Si ya estaba abierto, no cambia nada. */
export async function abrirDespacho(args: { p_despacho_id: string; p_version: number }, firma: Firma | null): Promise<{ resultado: ResultadoApertura | null; error: ErrorDeBase }> {
  const { data, error } = (await firmar(createClient().rpc(RPC_ABRIR_DESPACHO as never, args as never), firma)) as Respuesta;
  return { resultado: error ? null : leerResultadoApertura(data), error: error ?? null };
}

/** «Recibir sin guía» (decisión 48): arma un envío con todo lo que le queda por enviar a la orden «directo» y lo deja abierto. El token hace
 *  seguro el reintento: la base devuelve el mismo envío. */
export async function recibirOrdenSinEnvio(args: { p_orden_id: string; p_token: string }, firma: Firma | null): Promise<{ resultado: ResultadoApertura | null; error: ErrorDeBase }> {
  const { data, error } = (await firmar(createClient().rpc(RPC_RECIBIR_SIN_ENVIO as never, args as never), firma)) as Respuesta;
  return { resultado: error ? null : leerResultadoApertura(data), error: error ?? null };
}

/**
 * «Es nueva» y «+ talla o color» (`preparar_prenda_al_recibir`): crea la prenda con las tallas y los colores que llegaron, o le suma a una que
 * ya existe las combinaciones que le faltan. `previa` es la prenda que ya existía: sus variantes se juntan con las que devuelve la base.
 */
export async function prepararPrendaAlRecibir(
  args: ArgsPrepararPrenda,
  firma: Firma | null,
  previa: PrendaRecepcion | null = null,
): Promise<{ prenda: PrendaRecepcion | null; error: ErrorDeBase }> {
  const { data, error } = (await firmar(createClient().rpc(rpcDePrepararPrenda(args) as never, args as never), firma)) as Respuesta;
  return { prenda: error ? null : leerPrendaPreparada(data, previa), error: error ?? null };
}

/**
 * Las fotos de la prenda que se recibe (`anotar_fotos_al_recibir`, ADR-0737): la base las anota en la prenda con quien recibe, aunque no edite
 * el catálogo. Va pedido por pedido (`pedidosDeFotos`, de a 20) y para en el primero que falla; un reintento no repite las que ya entraron.
 */
export async function anotarFotosAlRecibir(pedidos: readonly ArgsAnotarFotos[], firma: Firma | null): Promise<{ anotadas: number; error: ErrorDeBase }> {
  let anotadas = 0;
  for (const args of pedidos) {
    const { data, error } = (await firmar(createClient().rpc(RPC_ANOTAR_FOTOS as never, args as never), firma)) as Respuesta;
    if (error) return { anotadas, error };
    anotadas += leerFotosAnotadas(data);
  }
  return { anotadas, error: null };
}

/** Cierra la recepción (`recibir_despacho`): el stock entra, el costo se promedia y el envío queda cerrado. */
export async function recibirDespacho(args: ArgsRecibirDespacho, firma: Firma | null, dueno: string | null = null): Promise<{ resultado: ResultadoRecepcion | null; error: ErrorDeBase }> {
  // `dueno` (ADR-0542): de quién es lo que entra, donde operan dos empresas (Lima); `x-dueno` lo lee el disparador de movimientos.
  const { data, error } = (await firmar(conDueno(createClient().rpc(RPC_RECIBIR_DESPACHO as never, args as never), dueno), firma)) as Respuesta;
  return { resultado: error ? null : leerResultadoRecepcion(data), error: error ?? null };
}

/** «Ya la tengo»: las prendas activas de esa categoría y marca, las que coinciden con lo escrito primero. Es lectura (`fn_`): no abre el loader. */
export async function buscarPrendasParaRecibir(categoriaId: string, marcaId: string | null, busqueda: string): Promise<{ prendas: PrendaRecepcion[]; error: ErrorDeBase }> {
  const { data, error } = (await createClient().rpc(
    RPC_PRENDAS_PARA_RECIBIR as never,
    { p_categoria_id: categoriaId, p_marca_id: marcaId, p_busqueda: busqueda.trim() || null } as never,
  )) as unknown as Respuesta;
  return { prendas: error ? [] : leerPrendasParaRecibir(data), error: error ?? null };
}

/** La ficha de una prenda para reconocerla antes de asociarla. Es lectura y puede faltar: sin respuesta, la persona decide con la foto y el nombre. */
export async function leerFichaDePrenda(productoId: string): Promise<FichaParaRecibir | null> {
  const { data, error } = await createClient()
    .from("productos")
    .select("descripcion, categoria:categorias(nombre), marca:marcas(nombre), tejido:tejidos(nombre), patron:patrones(nombre)")
    .eq("id", productoId)
    .maybeSingle();
  return error ? null : leerFichaParaRecibir(data);
}

/** La foto que la prenda ya tiene de cada color (código → dirección), para verla junto a su color al sumarle tallas o colores. Es lectura y
 *  puede faltar: sin respuesta, cada color se dibuja con su ícono, como una prenda sin foto. */
export async function leerFotosPorColor(productoId: string): Promise<Map<string, string>> {
  const { data, error } = await createClient().from("producto_fotos").select("url, color_codigo, orden, es_principal").eq("producto_id", productoId).not("color_codigo", "is", null);
  return error ? new Map() : fotoDeCadaColor(data);
}

/** La última vez que llegó cada prenda de la categoría desde esos proveedores (`fn_recibidas_del_proveedor`): la galería pone eso primero.
 *  Es lectura y puede faltar: sin respuesta, la galería ordena sin ella. */
export async function leerRecibidasDelProveedorEnLaBase(categoriaId: string, proveedorIds: readonly string[]): Promise<Map<string, string>> {
  if (proveedorIds.length === 0) return new Map();
  const { data, error } = (await createClient().rpc(RPC_RECIBIDAS_DEL_PROVEEDOR as never, { p_categoria_id: categoriaId, p_proveedor_ids: proveedorIds } as never)) as unknown as Respuesta;
  return error ? new Map() : leerRecibidasDelProveedor(data);
}

/**
 * «Igual que la anterior» desde la base (innovar `recibir-crear-prenda#1`): las prendas del conteo creadas desde que se abrió el envío, con su
 * tejido, patrón y tallas. Es lectura (GET, sin loader) y puede faltar: sin respuesta, la ficha usa solo lo creado en esta pantalla.
 */
export async function leerPrendasCreadasDelEnvio(productoIds: readonly string[], desde: string | null): Promise<PrendaCreada[]> {
  if (productoIds.length === 0) return [];
  const { data, error } = await createClient()
    .from("productos")
    .select("id, nombre:referencia, categoria_id, marca_id, created_at, tejido:tejidos(id, nombre), patron:patrones(id, nombre), variantes(talla:tallas(id, valor))")
    .in("id", [...productoIds]);
  return error ? [] : leerPrendasCreadas(data, desde);
}

/**
 * Lo que se parece en TODAS las marcas de la categoría, CON su error: para la galería «¿Esta prenda ya existe?», donde «no respondió» y «no hay ninguna» no
 * son lo mismo. Sin el error, un corte se dibujaba como «Todavía no hay blusas en el catálogo» con el botón «Crearla como nueva» al lado: la puerta a una
 * prenda repetida (auditoría 2026-11-15).
 */
export async function buscarParecidasEnTodasLasMarcas(categoriaId: string, busqueda: string): Promise<{ prendas: PrendaRecepcion[]; error: ErrorDeBase }> {
  const { data, error } = (await createClient().rpc(RPC_PARECIDAS_PARA_RECIBIR as never, { p_categoria_id: categoriaId, p_busqueda: busqueda.trim() } as never)) as unknown as Respuesta;
  return { prendas: error ? [] : leerParecidasParaRecibir(data), error: error ?? null };
}

/** Lo mismo como PISTA mientras se escribe el nombre de un modelo nuevo: si no responde, se sigue sin ellas. */
export async function buscarParecidasParaRecibir(categoriaId: string, busqueda: string): Promise<PrendaRecepcion[]> {
  return (await buscarParecidasEnTodasLasMarcas(categoriaId, busqueda)).prendas;
}

/**
 * «¿Cuál es?» (ADR-0781): las prendas de todo el catálogo que calzan con lo escrito o con la etiqueta. Si la base todavía no tiene la función, busca como
 * antes dentro de la categoría; sin categoría no hay dónde buscar y `pideCategoria` lo dice.
 */
export async function buscarEnElCatalogo(q: { categoria: CategoriaDeLaPrenda | null; busqueda: string; marcas: readonly string[] }): Promise<{ prendas: PrendaDelCatalogo[]; error: ErrorDeBase; pideCategoria: boolean }> {
  const { data, error } = (await createClient().rpc(RPC_CATALOGO_PARA_RECIBIR as never, { p_categoria_id: q.categoria?.id ?? null, p_busqueda: q.busqueda.trim() || null, p_marcas: [...q.marcas] } as never)) as unknown as Respuesta;
  if (!error) return { prendas: leerCatalogoParaRecibir(data), error: null, pideCategoria: false };
  if (!esFuncionAusente(error)) return { prendas: [], error, pideCategoria: false };
  if (!q.categoria) return { prendas: [], error: null, pideCategoria: true };
  const antes = (await createClient().rpc(RPC_PARECIDAS_PARA_RECIBIR as never, { p_categoria_id: q.categoria.id, p_busqueda: q.busqueda.trim() } as never)) as unknown as Respuesta;
  const todas = antes.error ? [] : leerCatalogoParaRecibir(antes.data, q.categoria);
  return { prendas: galeriaDePrendas(todas, { busqueda: q.busqueda }) as PrendaDelCatalogo[], error: antes.error ?? null, pideCategoria: false };
}

/** El detalle de un envío (`fn_envio_detalle`) leído desde el navegador: lo que trae, para la hoja «Detalle» de la lista de Recibir. Solo lee. */
export async function leerDetalleDelEnvio(despachoId: string): Promise<{ detalle: DetalleEnvio | null; error: ErrorDeBase }> {
  const { data, error } = (await createClient().rpc(RPC_DETALLE_ENVIO as never, { p_despacho_id: despachoId } as never)) as Respuesta;
  return { detalle: error ? null : leerDetalleEnvio(data), error: error ?? null };
}
