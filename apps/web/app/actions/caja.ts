"use server";

import { createClient } from "@/lib/supabase/server";
import { exigir } from "@/lib/resultado";
import { getCierresDelMes, getMovimientosCaja, type CierreCaja } from "@/lib/caja";
import { leerPagosDeCambios } from "@/lib/cambio-pagos";
import { plataDelCambio } from "@/lib/cambio-pagos-reglas";
import { cobrosPorMedio, type CobroMedio } from "@/lib/historial-cierres-reglas";
import { getEmpresasAqui } from "@/lib/empresas-de-sede";
import { getVendidoPorEmpresaDeCajas } from "@/lib/vendido-por-empresa";
import { repartoDeEmpresas, type RepartoEmpresas } from "@/lib/vendido-por-empresa-reglas";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Los cierres de una sede en un mes, para el modal «Historial de cierres» al cambiar de mes (Felipe 2026-10-12). Solo
 * lee: la base decide qué cajas ve la cuenta (`cajas_select`); aquí solo se revisa que lo pedido tenga forma.
 */
export async function leerCierresDelMes(ubicacionId: string, anio: number, mes: number): Promise<CierreCaja[]> {
  if (!UUID.test(ubicacionId) || !Number.isInteger(anio) || anio < 2000 || anio > 2100 || !Number.isInteger(mes) || mes < 1 || mes > 12) {
    throw new Error("Mes o sede no válidos");
  }
  return getCierresDelMes(ubicacionId, { anio, mes });
}

export type EventoCaja =
  /** `subidaEn`: cuándo entró a la base una venta hecha sin conexión (`null` en línea). Con `efectivo`, dice si explica el sobrante (ADR-0780). */
  | { tipo: "venta"; id: string; hora: string; total: number; efectivo: number; subidaEn: string | null; unidades: number; metodos: string[]; anulada: boolean; colaboradorNombre: string | null }
  | { tipo: "movimiento"; id: string; hora: string; direccion: "ingreso" | "egreso"; monto: number; motivo: string; nota: string | null; esAjuste: boolean; colaboradorNombre: string | null }
  | { tipo: "devolucion"; id: string; hora: string; monto: number; metodo: string | null }
  | { tipo: "cambio"; id: string; hora: string; diferencia: number; metodo: string | null };

/** Lo que trae el detalle de un cierre: el flujo de la caja y lo cobrado por medio de pago (sin ventas anuladas). */
export type DetalleCierre = {
  eventos: EventoCaja[];
  cobros: { total: number; anticipo: number; medios: CobroMedio[] };
  /** De quién fue lo vendido en ese turno (ADR-0532): solo en Lima, donde CAYLA y CLAURE comparten la caja. `null` en las demás o sin lectura. */
  reparto: RepartoEmpresas | null;
};

/**
 * Todo lo que pasó por una caja ya cerrada, en orden cronológico — para el botón "ver
 * detalle" del historial de cierres (`/caja/historial`). Se pide bajo demanda, no se
 * precarga junto con las 60 filas del historial: una caja de un día ocupado puede tener
 * decenas de ventas, y la lista completa rara vez se abre fila por fila. Apertura y
 * cierre NO viajan acá — `getHistorialCierres()` ya los trae con la fila, y volver a
 * pedirlos sería la misma consulta dos veces.
 *
 * Mismas cuatro fuentes que suma `fn_calcular_esperado_caja` (misma regla del cuadre, ver
 * `lib/caja.ts:5-13`), pero fila por fila en vez de sumadas: `venta_pagos`/`venta_items`
 * para cada venta, `caja_movimientos` (reusa `getMovimientosCaja`, no se duplica la
 * consulta), `devoluciones` y `cambios`. `caja_id` en devoluciones/cambios solo se fija
 * cuando el movimiento de plata es real (`aprobar_devolucion`/`registrar_cambio`) — un
 * `where caja_id = $1` ya excluye devoluciones pendientes/rechazadas sin un filtro aparte.
 */
export async function getDetalleCierre(cajaId: string): Promise<DetalleCierre> {
  const supabase = await createClient();

  const [ventasRes, movimientos, devolucionesRes, cambiosRes, reparto] = await Promise.all([
    supabase.from("ventas").select("id, created_at, subida_en, estado, usuario_id, asesora_id").eq("caja_id", cajaId),
    getMovimientosCaja(cajaId),
    supabase.from("devoluciones").select("id, aprobado_en, reembolso_monto, reembolso_metodo").eq("caja_id", cajaId),
    supabase.from("cambios").select("id, created_at, diferencia, metodo_pago_diferencia").eq("caja_id", cajaId),
    repartoDelTurno(cajaId),
  ]);

  const filasVentas = exigir(ventasRes, "las ventas de esta caja");

  // Nombres de quién registró cada venta/movimiento — mismo patrón que
  // getCajaAbierta()/getHistorialCierres() (personas vive en public, Dynamic;
  // PostgREST no embebe entre schemas). Un solo lote para las dos fuentes.
  const idsColaboradores = Array.from(
    new Set([...filasVentas.map((v) => v.asesora_id ?? v.usuario_id), ...movimientos.map((m) => m.usuarioId)].filter((v): v is string => v !== null))
  );
  const nombresColaboradores =
    idsColaboradores.length === 0
      ? []
      : exigir(await supabase.rpc("fn_nombres_personas", { p_ids: idsColaboradores }), "quién registró cada evento de esta caja");
  const nombreColaborador = new Map(nombresColaboradores.map((n) => [n.id, n.nombre]));
  const ventaIds = filasVentas.map((v) => v.id);
  const [pagosRes, itemsRes] = await Promise.all([
    ventaIds.length
      ? supabase.from("venta_pagos").select("venta_id, metodo, monto").in("venta_id", ventaIds)
      : Promise.resolve({ data: [], error: null }),
    ventaIds.length
      ? supabase.from("venta_items").select("venta_id, cantidad").in("venta_id", ventaIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const filasPagos = exigir(pagosRes, "los pagos de las ventas de esta caja");
  const filasItems = exigir(itemsRes, "las líneas de las ventas de esta caja");

  const eventos: EventoCaja[] = [];

  for (const v of filasVentas) {
    const pagos = filasPagos.filter((p) => p.venta_id === v.id);
    const items = filasItems.filter((i) => i.venta_id === v.id);
    eventos.push({
      tipo: "venta",
      id: v.id,
      hora: v.created_at,
      total: pagos.reduce((a, p) => a + Number(p.monto), 0),
      efectivo: pagos.filter((p) => p.metodo === "efectivo").reduce((a, p) => a + Number(p.monto), 0),
      subidaEn: v.subida_en,
      unidades: items.reduce((a, i) => a + i.cantidad, 0),
      metodos: [...new Set(pagos.map((p) => p.metodo))],
      anulada: v.estado === "anulada",
      colaboradorNombre: nombreColaborador.get(v.asesora_id ?? v.usuario_id ?? "") ?? null,
    });
  }

  for (const m of movimientos) {
    eventos.push({
      tipo: "movimiento",
      id: m.id,
      hora: m.creadoEn,
      direccion: m.tipo,
      monto: m.monto,
      motivo: m.motivo,
      nota: m.nota,
      esAjuste: m.esAjuste,
      colaboradorNombre: m.usuarioId ? (nombreColaborador.get(m.usuarioId) ?? null) : null,
    });
  }

  const filasDevoluciones = exigir(devolucionesRes, "las devoluciones de esta caja");
  for (const d of filasDevoluciones) {
    eventos.push({
      tipo: "devolucion",
      id: d.id,
      hora: d.aprobado_en ?? "",
      monto: Number(d.reembolso_monto ?? 0),
      metodo: d.reembolso_metodo,
    });
  }

  const filasCambios = exigir(cambiosRes, "los cambios de esta caja");
  const pagosCambios = exigir(await leerPagosDeCambios(supabase, filasCambios), "con qué se pagaron los cambios de esta caja");
  for (const c of filasCambios) {
    eventos.push({
      tipo: "cambio",
      id: c.id,
      hora: c.created_at,
      diferencia: Number(c.diferencia),
      metodo: plataDelCambio(c, pagosCambios).metodo,
    });
  }

  // Lo cobrado por medio: solo ventas que siguen en pie (una anulada no cobró nada) — mismo criterio que `fn_calcular_esperado_caja`.
  const enPie = new Set(filasVentas.filter((v) => v.estado !== "anulada").map((v) => v.id));
  const cobros = cobrosPorMedio(filasPagos.filter((p) => enPie.has(p.venta_id)).map((p) => ({ ventaId: p.venta_id, metodo: p.metodo, monto: Number(p.monto) })));

  return { eventos: eventos.sort((a, b) => a.hora.localeCompare(b.hora)), cobros, reparto };
}

/** Lo vendido del turno por empresa (ADR-0532). Es un dato de más: si algo no se puede leer, `null` y el detalle sale como antes. */
async function repartoDelTurno(cajaId: string): Promise<RepartoEmpresas | null> {
  const supabase = await createClient();
  const { data: caja } = await supabase.from("cajas").select("ubicacion_id").eq("id", cajaId).maybeSingle();
  if (!caja) return null;
  const [empresas, porCaja] = await Promise.all([getEmpresasAqui(caja.ubicacion_id), getVendidoPorEmpresaDeCajas([cajaId])]);
  return repartoDeEmpresas(porCaja ? (porCaja.get(cajaId) ?? []) : null, empresas);
}
