import "server-only";
import { unstable_rethrow } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { leerProveedores, leerSedes } from "@/lib/vocabularios";
import { activas } from "@/lib/vocabularios-reglas";
import { leerRpcPorPaginas } from "@/lib/rpc-por-paginas";
import { hoyLima } from "@/lib/fechas-lima";
import {
  type ProveedorGasto,
  conIgvPerdido,
  leerActivo,
  leerEgreso,
  leerFijoMes,
  leerGasto,
  leerMarca,
  leerPanel,
  leerSugerido,
  leerTipoActivo,
  type ActivoFila,
  type CategoriaGasto,
  type FijoSugerido,
  type GastoFijoMes,
  type TipoActivo,
  type EgresoPorClasificar,
  type GastoFila,
  type MarcaNoGasto,
  type PanelGastos,
  type UbicacionGastos,
  type Ver,
} from "@/lib/gastos-reglas";
import { leerResumenFicha, type ResumenFicha } from "@/lib/gasto-fijo-ficha-reglas";
import { dentroDeVer, juntarPaneles, juntarRecientes, partesDeVer } from "@/lib/gastos-varias-sedes";
import { conNoEmite, leerNoEmiten, conPapelTardio, leerPapelesTardios } from "@/lib/gastos-no-emite-reglas";
import { fallaDeLectura } from "./lectura-ocupada";

/** Todo lo que la cuenta ve: con varias sedes, lo que trae su sede en cada fila se lee así y se filtra con `dentroDeVer`. */
const TODO: Ver = { clave: "todas", ubicacionId: null, soloEmpresa: false };

// Finanzas ▸ Gastos (ADR-0195 F2, 20260924235100). Todo sale de funciones que ya miran solo lo que la cuenta ve
// (`fn_gastos_ubicaciones`): el líder, todas y «la empresa»; con el módulo Gastos, su tienda. Si una lectura falla, la
// pantalla se dibuja igual y lo dice (principio 9): nunca muestra ceros como si fueran datos.

type Lectura<T> = { datos: T; falla: string | null };
/** Una lista secundaria que no se pudo leer sale vacía; un corte de navegación de Next (la puerta manda al login) sigue su camino. */
const vacioSalvoNavegacion = (e: unknown): never[] => {
  unstable_rethrow(e);
  return [];
};

// Con la base ocupada (PT429), la falla es «Finanzas está ocupada…» (ADR-0786); si no, «No se pudo leer <qué>: <lo que dijo la base>».
const falla = fallaDeLectura;

export async function getCategoriasGasto(): Promise<CategoriaGasto[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("fn_categorias_gasto" as never);
  return ((data ?? []) as Record<string, unknown>[]).map((c) => ({
    codigo: String(c.codigo),
    nombre: String(c.nombre),
    ejemplos: String(c.ejemplos ?? ""),
    cuenta: String(c.cuenta),
    cuentaNombre: String(c.cuenta_nombre),
  }));
}

/** Las ubicaciones cuyos gastos ve la cuenta, con su nombre, y las cajas abiertas de ellas (para «efectivo del cajón»). */
export async function getContextoGastos(): Promise<{ ubicaciones: UbicacionGastos[]; cajasAbiertas: { id: string; ubicacionId: string }[] }> {
  const supabase = await createClient();
  const { data: ids } = await supabase.rpc("fn_gastos_ubicaciones" as never);
  const lista = ((ids ?? []) as string[]).filter(Boolean);
  if (!lista.length) return { ubicaciones: [], cajasAbiertas: [] };
  const [sedes, { data: cajas }] = await Promise.all([
    // De la copia guardada de las sedes (ADR-0765), también las que ya cerraron: un gasto viejo puede ser de una.
    // relleno-a-proposito: sin las sedes, el formulario del gasto sale sin ellas; ni Caja ni Gastos se caen por esto.
    leerSedes().catch(vacioSalvoNavegacion),
    supabase.from("cajas").select("id, ubicacion_id").eq("estado", "abierta").in("ubicacion_id", lista),
  ]);
  const orden = { tienda: 0, taller: 1, almacen: 2 } as Record<string, number>;
  return {
    ubicaciones: sedes
      .filter((u) => lista.includes(u.id))
      .sort((a, b) => (orden[a.tipo] ?? 9) - (orden[b.tipo] ?? 9) || a.nombre.localeCompare(b.nombre))
      .map((u) => ({ id: u.id, nombre: u.nombre })),
    cajasAbiertas: ((cajas ?? []) as { id: string; ubicacion_id: string }[]).map((c) => ({ id: c.id, ubicacionId: c.ubicacion_id })),
  };
}

/** `fn_gastos_lista` corta en `p_limite` (la función no tiene tope propio): alto a propósito, y la lista se lee por páginas (`rpc-por-paginas.ts`: PostgREST
 *  corta en 1.000). Con 500 de antes, un mes de más de 500 gastos perdía los más viejos y la lista no cuadraba con el total del panel. */
const LIMITE_LISTA_GASTOS = 50_000;
/** El orden de la lista (`fecha desc, created_at desc`) con `id` al final, para que dos gastos nunca empaten entre una página y la siguiente. */
const ORDEN_GASTOS = ["fecha desc", "creado_en desc", "id"] as const;

export async function getPanelGastos(desde: string, hasta: string, ver: Ver): Promise<Lectura<PanelGastos | null>> {
  // Varias sedes (Felipe 2026-10-24): la base suma una sede (o la empresa) a la vez; se pide cada parte y se juntan.
  if (ver.varias) {
    const partes = await Promise.all(partesDeVer(ver).map((p) => getPanelGastos(desde, hasta, p)));
    const falla = partes.find((x) => x.falla)?.falla;
    if (falla) return { datos: null, falla };
    return { datos: juntarPaneles(partes.flatMap((x) => (x.datos ? [x.datos] : []))), falla: null };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_gastos_panel" as never, { p_desde: desde, p_hasta: hasta, p_ubicacion_id: ver.ubicacionId, p_solo_empresa: ver.soloEmpresa } as never);
  if (error) return { datos: null, falla: falla("el resumen de gastos", error) };
  return { datos: leerPanel(data), falla: null };
}

export async function getGastos(desde: string, hasta: string, ver: Ver): Promise<Lectura<GastoFila[]>> {
  if (ver.varias) {
    const todo = await getGastos(desde, hasta, TODO);
    return { ...todo, datos: todo.datos.filter((g) => dentroDeVer(ver, g.ubicacionId)) };
  }
  const supabase = await createClient();
  const rango = { p_desde: desde, p_hasta: hasta, p_ubicacion_id: ver.ubicacionId, p_solo_empresa: ver.soloEmpresa };
  const [lista, perdido, noEmiten, tardios] = await Promise.all([
    // Por páginas y sin el tope de 500 de antes: la lista del mes y el panel (`fn_gastos_panel`, que suma todo) deben cuadrar (~280 gastos al mes hoy).
    leerRpcPorPaginas(supabase, "fn_gastos_lista", { ...rango, p_limite: LIMITE_LISTA_GASTOS }, ORDEN_GASTOS, { enParalelo: 1 }),
    // ADR-0362, fase 6 (decisión 76): qué gasto perdió IGV por pagarse sin banco. Si no se puede leer, la lista sale igual y lo dice.
    supabase.rpc("fn_gastos_igv_perdido" as never, rango as never),
    // ADR-0588: lo marcado «no emite comprobante», que ya no pide nada. Sin esta lectura, siguen pidiendo comprobante (lo seguro) y se dice.
    supabase.rpc("fn_gastos_no_emiten" as never, rango as never),
    // Tarea 20: el papel que llegó con el mes del gasto cerrado. Sin esta lectura, ese gasto sigue pidiendo comprobante (lo seguro) y se dice.
    supabase.rpc("fn_gastos_papeles_tardios" as never, rango as never),
  ]);
  if (lista.error) return { datos: [], falla: falla("los gastos", lista.error) };
  const gastos = conNoEmite(conPapelTardio((lista.data ?? []).map(leerGasto), leerPapelesTardios(tardios.data)), leerNoEmiten(noEmiten.data));
  if (perdido.error) return { datos: gastos, falla: falla("el IGV perdido por pagar sin banco", perdido.error) };
  const conPerdido = conIgvPerdido(gastos, (perdido.data ?? []) as Record<string, unknown>[]);
  if (noEmiten.error) return { datos: conPerdido, falla: falla("los gastos marcados «no emite comprobante»", noEmiten.error) };
  if (tardios.error) return { datos: conPerdido, falla: falla("los comprobantes que llegaron con el mes cerrado", tardios.error) };
  return { datos: conPerdido, falla: null };
}

export async function getEgresosPorClasificar(ver: Ver): Promise<Lectura<EgresoPorClasificar[]>> {
  // La base corta en 300 por pedido: con varias sedes, cada una trae las suyas y se juntan con el mismo tope.
  if (ver.varias) {
    const partes = await Promise.all(partesDeVer(ver).map((p) => getEgresosPorClasificar(p)));
    return { datos: juntarRecientes(partes.map((x) => x.datos), (e) => e.creadoEn, 300), falla: partes.find((x) => x.falla)?.falla ?? null };
  }
  if (ver.soloEmpresa) return { datos: [], falla: null }; // la empresa no tiene cajón
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_egresos_sin_clasificar" as never, { p_ubicacion_id: ver.ubicacionId, p_limite: 300 } as never);
  if (error) return { datos: [], falla: falla("los egresos de caja", error) };
  return { datos: ((data ?? []) as Record<string, unknown>[]).map(leerEgreso), falla: null };
}

export async function getMarcasNoGasto(ver: Ver): Promise<MarcaNoGasto[]> {
  // La fila no trae su sede: con varias, se pide cada una y se juntan con el mismo tope.
  if (ver.varias) return juntarRecientes(await Promise.all(partesDeVer(ver).map((p) => getMarcasNoGasto(p))), (m) => m.revisadoEn, 100);
  if (ver.soloEmpresa) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_egresos_no_gasto_lista" as never, { p_ubicacion_id: ver.ubicacionId, p_limite: 100 } as never);
  if (error) return [];
  return ((data ?? []) as Record<string, unknown>[]).map(leerMarca);
}

/** Los proveedores activos, para elegir el del comprobante (el directorio lo lee cualquier cuenta con acceso). */
export async function getProveedoresParaGasto(): Promise<ProveedorGasto[]> {
  // De la copia guardada (ADR-0765), con su contacto (ADR-0440). Lo bancario NO está ahí: la pantalla lo pide al elegir (`fn_proveedor_datos_bancarios`).
  // relleno-a-proposito: sin los proveedores, el del comprobante se escribe a mano; ni Caja ni Gastos se caen por esto.
  const proveedores = await leerProveedores().catch(vacioSalvoNavegacion);
  return activas(proveedores).map((p) => ({
    id: p.id,
    nombre: p.nombre,
    ruc: p.ruc,
    contacto: p.contacto ?? null,
    telefono: p.telefono ?? null,
    forma_pago_preferida: p.forma_pago_preferida ?? null,
    plazo_credito_dias: p.plazo_credito_dias ?? null,
    rubros: p.rubros ?? [],
  }));
}

/**
 * Lo que se sabe de cada gasto fijo para poder pagarlo (ADR-0452), por id. `disponible: false` si la base todavía no tiene la
 * ficha (la migración 20261018003000 no está pegada): la pantalla se dibuja como antes, sin la columna ni el aviso.
 */
export async function getFichasDeFijos(): Promise<{ porFijo: Record<string, ResumenFicha>; disponible: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_gastos_fijos_fichas" as never);
  if (error) return { porFijo: {}, disponible: false };
  const porFijo: Record<string, ResumenFicha> = {};
  for (const fila of (data ?? []) as Record<string, unknown>[]) {
    const { gastoFijoId, resumen } = leerResumenFicha(fila);
    porFijo[gastoFijoId] = resumen;
  }
  return { porFijo, disponible: true };
}

/** Los gastos de una ubicación en un rango (Producción ▸ Eficiencia lee los del Taller). Vacío si la cuenta no los ve. */
export async function getGastosDeUbicacion(ubicacionId: string, desde: string, hasta: string): Promise<GastoFila[]> {
  const supabase = await createClient();
  const { data, error } = await leerRpcPorPaginas(supabase, "fn_gastos_lista", { p_desde: desde, p_hasta: hasta, p_ubicacion_id: ubicacionId, p_limite: LIMITE_LISTA_GASTOS }, ORDEN_GASTOS, { enParalelo: 1 });
  if (error) return [];
  return (data ?? []).map(leerGasto).filter((g) => g.estado === "vigente");
}

/** Lo que Caja necesita de un gasto: la tarjeta «Gastos del turno» y la ★ del mosaico del gasto rápido. */
export type GastoDeCaja = Pick<GastoFila, "id" | "descripcion" | "categoria" | "categoriaNombre" | "fecha" | "montoTotal" | "medioPago" | "cajaMovimientoId" | "comprobanteTipo" | "creadoEn">;

/**
 * Los gastos vigentes de la tienda de `desde` a hoy (90 días como mucho), para Caja (ADR-0491, `fn_gastos_de_caja`). Los lee también quien
 * maneja la caja sin el módulo Gastos: a esa cuenta la base solo le muestra los que pasaron por la caja o por el Yape o el Plin de la tienda.
 * `null` si no se pudo leer (la tarjeta lo dice; el mosaico sale en su orden de fábrica).
 */
export async function getGastosDeCaja(ubicacionId: string, desde: string): Promise<GastoDeCaja[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_gastos_de_caja" as never, { p_ubicacion_id: ubicacionId, p_desde: desde } as never);
  // La web se publica ANTES de pegar 20261023212000: mientras la función no exista (PGRST202), la lectura de antes, que solo
  // responde a quien tiene el módulo Gastos.
  if (error?.code === "PGRST202") return getGastosDeUbicacion(ubicacionId, desde, hoyLima());
  if (error) return null;
  return ((data ?? []) as Record<string, unknown>[]).map((g) => {
    const fila = leerGasto(g);
    return {
      id: fila.id,
      descripcion: fila.descripcion,
      categoria: fila.categoria,
      categoriaNombre: fila.categoriaNombre,
      fecha: fila.fecha,
      montoTotal: fila.montoTotal,
      medioPago: fila.medioPago,
      cajaMovimientoId: fila.cajaMovimientoId,
      comprobanteTipo: fila.comprobanteTipo,
      creadoEn: fila.creadoEn,
    };
  });
}

// ---- F2b (20260925000000): activos fijos y gastos fijos del mes ---------------------------------------------------------

export async function getTiposActivo(): Promise<TipoActivo[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("fn_tipos_activo" as never);
  return ((data ?? []) as Record<string, unknown>[]).map(leerTipoActivo);
}

/** Los activos de lo que se mira, con su depreciación a hoy. La empresa no tiene activos (cada uno está en un lugar). */
export async function getActivos(ver: Ver): Promise<Lectura<ActivoFila[]>> {
  if (ver.varias) {
    const todo = await getActivos(TODO);
    return { ...todo, datos: todo.datos.filter((a) => dentroDeVer(ver, a.ubicacionId)) };
  }
  if (ver.soloEmpresa) return { datos: [], falla: null };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_activos_lista" as never, { p_ubicacion_id: ver.ubicacionId } as never);
  if (error) return { datos: [], falla: falla("los activos fijos", error) };
  return { datos: ((data ?? []) as Record<string, unknown>[]).map(leerActivo), falla: null };
}

/** Los gastos fijos de un mes: registrado, viene o falta. */
export async function getFijosMes(desde: string, ver: Ver): Promise<Lectura<GastoFijoMes[]>> {
  if (ver.varias) {
    const todo = await getFijosMes(desde, TODO);
    return { ...todo, datos: todo.datos.filter((f) => dentroDeVer(ver, f.ubicacionId)) };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_gastos_fijos_mes" as never, { p_mes: desde, p_ubicacion_id: ver.ubicacionId, p_solo_empresa: ver.soloEmpresa } as never);
  if (error) return { datos: [], falla: falla("los gastos fijos", error) };
  return { datos: ((data ?? []) as Record<string, unknown>[]).map(leerFijoMes), falla: null };
}

/** Lo que se repite y todavía no es un fijo (de lo que la cuenta ve), filtrado por lo que se mira. */
export async function getFijosSugeridos(ver: Ver): Promise<FijoSugerido[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_gastos_fijos_sugeridos" as never);
  if (error) return [];
  return ((data ?? []) as Record<string, unknown>[])
    .map(leerSugerido)
    .filter((f) => dentroDeVer(ver, f.ubicacionId));
}

