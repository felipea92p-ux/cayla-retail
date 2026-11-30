import { createClient } from "@/lib/supabase/server";
import { exigir } from "@/lib/resultado";
import { fotoPrincipal, sumarCantidades, type Cantidades, type FilaCantidadCruda } from "@/lib/inventario-reglas";
import { leerSaldos } from "@/lib/movimientos-saldo";
import type { ApartadoDeMovimiento } from "@/lib/movimientos-atajos";
import type { RegularizacionDeMovimiento } from "@/lib/movimientos-cajon";
import {
  leerCursorMovimientos,
  leerResumenTienda,
  type CategoriaFila,
  type CursorMovimientos,
  type FiltrosMovimientos,
  type Movimiento,
  type ParamsMovimientos,
  type PrendaDeMovimiento,
  type ResumenTienda,
  type TipoMovimiento,
} from "@/lib/movimientos-reglas";
import type { EstadoComprobante, TipoComprobante } from "@/lib/comprobantes-reglas";

// Las páginas (server) importan todo desde acá; los componentes cliente
// importan SOLO `movimientos-reglas.ts`.
export * from "@/lib/movimientos-reglas";

// Historial de `retail.movimientos` — la fuente de verdad única del stock
// (append-only; inmutable por trigger desde 20260914165703). Desde el
// 2026-09-15 se lee con `fn_movimientos` (20260915090000_movimientos_lectura.sql):
// una fila plana por movimiento con la referencia de su proceso ya resuelta,
// filtros en Postgres y paginado por cursor. Antes eran embeds de PostgREST
// sobre los últimos 100, filtrados en memoria — sin búsqueda, sin filtros y
// sin poder juntar el nombre de la persona (vive en otro schema). Este
// archivo solo LEE; no existe ninguna escritura de Movimientos desde la UI.

export type PaginaMovimientos = {
  filas: Movimiento[];
  /** Cursor para pedir la página siguiente; null si esta es la última. */
  siguiente: CursorMovimientos | null;
};

export const TAMANO_PAGINA = 50;

export function cursorDesdeParams(p: ParamsMovimientos): CursorMovimientos | null {
  return leerCursorMovimientos(p.cursor);
}

type FilaRpc = {
  id: string;
  created_at: string;
  fecha_lima: string;
  hora: string;
  tipo: string;
  categoria: string;
  motivo: string | null;
  cantidad: number;
  delta: number;
  es_sistema: boolean;
  nota: string | null;
  variante_id: string;
  sku: string;
  referencia: string;
  talla: string | null;
  color: string | null;
  ubicacion_id: string;
  ubicacion_nombre: string;
  ubicacion_destino_id: string | null;
  ubicacion_destino_nombre: string | null;
  sububicacion_id: string | null;
  sububicacion_nombre: string | null;
  sububicacion_tipo: string | null;
  sububicacion_destino_id: string | null;
  sububicacion_destino_nombre: string | null;
  sububicacion_destino_tipo: string | null;
  usuario_id: string | null;
  usuario_nombre: string | null;
  venta_id: string | null;
  venta_nota: string | null;
  comprobante_tipo: string | null;
  comprobante_numero: string | null;
  comprobante_estado: string | null;
  lote_id: string | null;
  lote_guia: string | null;
  lote_nota: string | null;
  proveedor_nombre: string | null;
  compra_id: string | null;
  compra_documento: string | null;
  transferencia_id: string | null;
  transferencia_estado: string | null;
  transferencia_nota: string | null;
  conteo_id: string | null;
  conteo_cantidad_sistema: number | null;
  conteo_cantidad_contada: number | null;
  devolucion_id: string | null;
  devolucion_motivo: string | null;
  devolucion_estado: string | null;
  cambio_id: string | null;
  cambio_diferencia: number | null;
  // 20260919155000. Opcionales a propósito: si el código sale antes que la migración, la pantalla
  // sigue andando y solo dice «Traslado» / «Conteo» sin el número.
  transferencia_numero?: number | null;
  conteo_numero?: number | null;
};

function aMovimiento(f: FilaRpc): Movimiento {
  return {
    id: f.id,
    creadoEn: f.created_at,
    fecha: f.fecha_lima,
    hora: f.hora,
    tipo: f.tipo as TipoMovimiento,
    categoria: f.categoria as CategoriaFila,
    motivo: f.motivo,
    cantidad: f.cantidad,
    delta: f.delta,
    esSistema: f.es_sistema,
    nota: f.nota,
    varianteId: f.variante_id,
    sku: f.sku,
    referencia: f.referencia,
    talla: f.talla,
    color: f.color,
    ubicacionId: f.ubicacion_id,
    ubicacion: f.ubicacion_nombre,
    ubicacionDestinoId: f.ubicacion_destino_id,
    ubicacionDestino: f.ubicacion_destino_nombre,
    sububicacion: f.sububicacion_id ? { id: f.sububicacion_id, nombre: f.sububicacion_nombre ?? "", tipo: f.sububicacion_tipo } : null,
    sububicacionDestino: f.sububicacion_destino_id
      ? { id: f.sububicacion_destino_id, nombre: f.sububicacion_destino_nombre ?? "", tipo: f.sububicacion_destino_tipo }
      : null,
    usuarioId: f.usuario_id,
    usuario: f.usuario_nombre,
    venta: f.venta_id
      ? {
          id: f.venta_id,
          nota: f.venta_nota,
          comprobante:
            f.comprobante_numero && f.comprobante_tipo && f.comprobante_estado
              ? { tipo: f.comprobante_tipo as TipoComprobante, numero: f.comprobante_numero, estado: f.comprobante_estado as EstadoComprobante }
              : null,
        }
      : null,
    lote: f.lote_id ? { id: f.lote_id, guia: f.lote_guia, nota: f.lote_nota, proveedor: f.proveedor_nombre } : null,
    compra: f.compra_id ? { id: f.compra_id, documento: f.compra_documento } : null,
    transferencia: f.transferencia_id
      ? { id: f.transferencia_id, estado: f.transferencia_estado, nota: f.transferencia_nota, numero: f.transferencia_numero ?? null }
      : null,
    conteo: f.conteo_id
      ? { id: f.conteo_id, sistema: f.conteo_cantidad_sistema, contado: f.conteo_cantidad_contada, numero: f.conteo_numero ?? null }
      : null,
    devolucion: f.devolucion_id ? { id: f.devolucion_id, motivo: f.devolucion_motivo, estado: f.devolucion_estado } : null,
    // `cambio_diferencia` es `numeric` en Postgres — PostgREST lo manda como
    // string ("0.00"), nunca como number, para no perder precisión decimal.
    // Sin este `Number(...)`, `diferencia !== 0` compara un string contra un
    // number y JS nunca los ve iguales: ningún cambio "sin diferencia" se
    // detectaba como tal.
    cambio: f.cambio_id ? { id: f.cambio_id, diferencia: f.cambio_diferencia !== null ? Number(f.cambio_diferencia) : null } : null,
  };
}

/** Los parámetros que comparten la lista y el resumen — un solo lugar para
 *  que los dos filtren igual. Solo se mandan los que tienen valor: la RPC
 *  tiene `default null` para todos. */
function paramsRpc(ubicacionId: string, filtros: FiltrosMovimientos) {
  return {
    p_ubicacion_id: ubicacionId,
    ...(filtros.desde ? { p_desde: filtros.desde } : {}),
    ...(filtros.hasta ? { p_hasta: filtros.hasta } : {}),
    ...(filtros.motivo ? { p_motivo: filtros.motivo } : {}),
    ...(filtros.busqueda ? { p_busqueda: filtros.busqueda } : {}),
    ...(filtros.sububicacionId ? { p_sububicacion_id: filtros.sububicacionId } : {}),
    ...(filtros.empresaId ? { p_empresa_id: filtros.empresaId } : {}),
  };
}

/** El tope de `fn_movimientos` por llamada (su `least(p_limite, 200)`). */
const LIMITE_RPC = 200;

export async function listarMovimientos(
  ubicacionId: string,
  filtros: FiltrosMovimientos = {},
  opciones: { cursor?: CursorMovimientos | null; limite?: number } = {}
): Promise<PaginaMovimientos> {
  const supabase = await createClient();
  const limite = opciones.limite ?? TAMANO_PAGINA;
  const llamar = (categoria: string | undefined, cursor: CursorMovimientos | null, cuantas: number) =>
    supabase.rpc("fn_movimientos", {
      ...paramsRpc(ubicacionId, filtros),
      ...(categoria ? { p_categoria: categoria } : {}),
      ...(cursor ? { p_cursor_creado_en: cursor.creadoEn, p_cursor_id: cursor.id } : {}),
      p_limite: cuantas,
    });
  const pedir = async (cursor: CursorMovimientos | null, cuantas: number): Promise<Movimiento[]> => {
    let respuesta = await llamar(filtros.categoria, cursor, cuantas);
    // ADR-0353: «colgada» y «guardada» las entiende la migración 20261005160000. Si la web sale antes que ella, la base
    // dice «Categoría de movimiento desconocida»: en vez de romper la pantalla, se piden las dos juntas (`interno`) y
    // cada fila se lee igual por su par. Se pierde el filtro fino, no la lista (principio 9).
    if ((filtros.categoria === "colgada" || filtros.categoria === "guardada") && respuesta.error?.message?.includes("Categoría de movimiento desconocida")) {
      respuesta = await llamar("interno", cursor, cuantas);
    }
    return exigir(respuesta, "los movimientos").map((f) => aMovimiento(f as FilaRpc));
  };

  // La función devuelve limite+1 filas a propósito: la de más solo dice "hay otra página".
  const filas = await pedir(opciones.cursor ?? null, limite);
  if (filas.length <= limite) return { filas, siguiente: null };

  // ADR-0234: la página nunca corta una operación a la mitad. Todo lo de una operación comparte la hora exacta de su
  // transacción: si la fila de más es de la misma hora que la última, se trae el resto de esa operación antes de cortar.
  // Pasa pocas veces (una recepción grande justo en el borde) y cuesta una llamada más, nunca una por fila.
  const pagina = filas.slice(0, limite);
  const borde = pagina[pagina.length - 1].creadoEn;
  let hayMas = true;
  if (filas[limite].creadoEn === borde) {
    for (let vuelta = 0; vuelta < 10; vuelta++) {
      const ultima = pagina[pagina.length - 1];
      const resto = await pedir({ creadoEn: ultima.creadoEn, id: ultima.id }, LIMITE_RPC);
      let i = 0;
      while (i < resto.length && resto[i].creadoEn === borde) i++;
      pagina.push(...resto.slice(0, i));
      if (i < resto.length) break; // después de la operación hay más filas: la página siguiente empieza ahí
      if (resto.length <= LIMITE_RPC) {
        hayMas = false; // la operación era lo último que había
        break;
      }
    }
  }
  const ultima = pagina[pagina.length - 1];
  return { filas: pagina, siguiente: hayMas ? { creadoEn: ultima.creadoEn, id: ultima.id } : null };
}

/** Las cifras de la pantalla leídas desde la tienda (ADR-0234, `fn_movimientos_resumen_procesos`): por grupo de filtro y
 *  proceso, operaciones y unidades que entraron, salieron o se movieron. Mismo filtro que la lista, sin tipo ni cursor:
 *  describe el período, no la página. Null si la base todavía no tiene la función (web publicada antes que la
 *  migración 20260927153000) o no respondió: la pantalla sigue con la lista y sin las cifras (principio 9). */
export async function getResumenTienda(ubicacionId: string, filtros: FiltrosMovimientos = {}): Promise<ResumenTienda | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_movimientos_resumen_procesos", paramsRpc(ubicacionId, filtros));
  if (error || !data) {
    console.error("Cifras de Movimientos:", error?.message);
    return null;
  }
  return leerResumenTienda(data);
}

const SIN_STOCK: Cantidades = { total: 0, piso: null, almacen: null, danado: null, apartado: 0, disponible: 0, pisoDisponible: null, almacenDisponible: null };

/** La foto, el producto y el stock de HOY de las prendas de una página (ADR-0234). Dos lecturas chicas —una por las
 *  variantes, otra por su stock en la sede— y las mismas reglas de Existencias (`fotoPrincipal`, `sumarCantidades`), para
 *  que una prenda diga lo mismo en las dos pantallas. Son ayuda, no la lista: si una lectura falla, falta ese dato y
 *  nada más. */
export async function getPrendasDeMovimientos(ubicacionId: string, filas: readonly Movimiento[]): Promise<Record<string, PrendaDeMovimiento>> {
  const ids = [...new Set(filas.map((f) => f.varianteId))];
  if (ids.length === 0) return {};
  const supabase = await createClient();
  const [variantes, stock] = await Promise.all([
    supabase.from("variantes").select("id, producto:productos ( id, producto_fotos ( url, orden, es_principal ) )").in("id", ids),
    supabase.from("stock").select("variante_id, cantidad, cantidad_apartada, sububicacion:sububicaciones ( tipo )").eq("ubicacion_id", ubicacionId).in("variante_id", ids),
  ]);
  if (variantes.error) console.error("Fotos de Movimientos:", variantes.error.message);
  if (stock.error) console.error("Stock de hoy en Movimientos:", stock.error.message);
  const cantidades = stock.error ? null : sumarCantidades((stock.data ?? []) as unknown as FilaCantidadCruda[]);

  type VarianteLeida = { id: string; producto: { id: string; producto_fotos: { url: string; orden: number; es_principal: boolean }[] | null } | null };
  const leidas = new Map(((variantes.data ?? []) as unknown as VarianteLeida[]).map((v) => [v.id, v]));
  return Object.fromEntries(
    ids.map((id) => {
      const v = leidas.get(id);
      return [id, { productoId: v?.producto?.id ?? "", fotoUrl: fotoPrincipal(v?.producto?.producto_fotos), stockHoy: cantidades ? (cantidades.get(id) ?? SIN_STOCK) : null }];
    })
  );
}

/** Cuántas quedaron en la tienda al terminar la operación de cada movimiento de la página (ADR-0234, saldo). Lo calcula
 *  la base desde el ledger único (`fn_movimientos_saldos` → `fn_ledger_puntos`); acá no se resta nada. Null si la base
 *  todavía no tiene la función (web publicada antes que la migración 20260927173000) o no respondió: la lista sigue sin
 *  el saldo (principio 9). */
export async function getSaldosDeMovimientos(ubicacionId: string, filas: readonly Movimiento[]): Promise<Record<string, number> | null> {
  if (filas.length === 0) return {};
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_movimientos_saldos", { p_ubicacion_id: ubicacionId, p_movimiento_ids: filas.map((f) => f.id) });
  if (error) {
    console.error("Saldo de Movimientos:", error.message);
    return null;
  }
  return leerSaldos(data);
}

/** Cuándo se regularizó cada movimiento de una venta sin registrar de la página (Felipe 2026-11-30): desde 20261130145000 la
 *  salida lleva la hora de la VENTA, y su detalle dice además el día y la hora en que alguien la regularizó
 *  (`prendas_por_regularizar.regularizado_en`). Por id de movimiento, el instante tal cual lo manda la base. Sin migración: dos
 *  lecturas con la RLS de siempre. Si falla, la lista sigue: el detalle sale sin esa línea (principio 9). */
export async function getRegularizacionesDeMovimientos(filas: readonly Movimiento[]): Promise<Record<string, RegularizacionDeMovimiento>> {
  const ids = filas.filter((f) => f.motivo === "venta" || f.motivo === "ingreso_regularizado").map((f) => f.id);
  if (ids.length === 0) return {};
  const supabase = await createClient();
  const { data: movs, error: errorMovs } = await supabase.from("movimientos").select("id, venta_item_id").in("id", ids).not("venta_item_id", "is", null);
  if (errorMovs) {
    console.error("Regularizaciones de Movimientos:", errorMovs.message);
    return {};
  }
  const items = [...new Set((movs ?? []).map((m) => m.venta_item_id as string))];
  if (items.length === 0) return {};
  const { data: prendas, error } = await supabase
    .from("prendas_por_regularizar")
    .select("venta_item_id, vendido_en, regularizado_en")
    .eq("estado", "regularizada")
    .in("venta_item_id", items);
  if (error) {
    console.error("Regularizaciones de Movimientos:", error.message);
    return {};
  }
  const porItem = new Map(
    (prendas ?? [])
      .filter((p) => p.regularizado_en)
      .map((p) => [p.venta_item_id as string, { vendidoEn: p.vendido_en as string, regularizadoEn: p.regularizado_en as string }])
  );
  const porMovimiento: Record<string, RegularizacionDeMovimiento> = {};
  for (const m of movs ?? []) {
    const cuando = porItem.get(m.venta_item_id as string);
    if (cuando) porMovimiento[m.id as string] = cuando;
  }
  return porMovimiento;
}

/** El apartado de cada movimiento de apartar o liberar de la página (ADR-0241), para que la fila diga su código y el
 *  detalle lleve a ESE apartado. Sin migración: `apartados` ya guarda qué movimiento lo creó (`movimiento_id`) y cuál
 *  lo cerró (`movimiento_cierre_id`), y su `separacion_id` lleva al código y la clienta (ADR-0166). La RLS es la de
 *  siempre (`fn_puede_operar_ubicacion`). Si falla, la lista sigue: el apartado sale sin código (principio 9). */
export async function getApartadosDeMovimientos(filas: readonly Movimiento[]): Promise<Record<string, ApartadoDeMovimiento>> {
  const ids = filas.filter((f) => f.categoria === "apartado" || f.categoria === "liberacion_apartado").map((f) => f.id);
  if (ids.length === 0) return {};
  const supabase = await createClient();
  const lista = ids.join(",");
  const { data, error } = await supabase
    .from("apartados")
    .select("movimiento_id, movimiento_cierre_id, separacion:separaciones ( id, codigo, clienta_nombres, clienta_apellidos, estado, vence_el )")
    .or(`movimiento_id.in.(${lista}),movimiento_cierre_id.in.(${lista})`);
  if (error) {
    console.error("Apartados de Movimientos:", error.message);
    return {};
  }
  type Leido = {
    movimiento_id: string;
    movimiento_cierre_id: string | null;
    separacion: { id: string; codigo: string; clienta_nombres: string; clienta_apellidos: string; estado: string; vence_el: string | null } | null;
  };
  const porMovimiento: Record<string, ApartadoDeMovimiento> = {};
  for (const a of (data ?? []) as unknown as Leido[]) {
    const s = a.separacion;
    if (!s) continue; // un apartado de antes de Apartados v2 (sin separación): sin código que mostrar
    const inicial = s.clienta_apellidos?.trim().charAt(0);
    const apartado: ApartadoDeMovimiento = {
      separacionId: s.id,
      codigo: s.codigo,
      clienta: [s.clienta_nombres?.trim().split(/\s+/)[0], inicial ? `${inicial.toUpperCase()}.` : null].filter(Boolean).join(" "),
      estado: s.estado,
      venceEl: s.vence_el,
    };
    porMovimiento[a.movimiento_id] = apartado;
    if (a.movimiento_cierre_id) porMovimiento[a.movimiento_cierre_id] = apartado;
  }
  return porMovimiento;
}
