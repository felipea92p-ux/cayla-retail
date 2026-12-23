import type { createClient } from "@/lib/supabase/server";
import { MIXTO, type PagoDeCambio } from "@/lib/cambio-pagos-reglas";

/**
 * Los medios de los cambios partidos de una lista (ADR-0753). Solo pregunta si hay alguno: un cambio de un medio ya trae el suyo, y así una base que
 * todavía no tiene `cambio_pagos` nunca recibe la pregunta (sin esa migración no existe ningún 'mixto').
 */
export async function leerPagosDeCambios(
  supabase: Awaited<ReturnType<typeof createClient>>,
  cambios: readonly { id: string; metodo_pago_diferencia: string | null }[],
): Promise<{ data: PagoDeCambio[]; error: { message: string } | null }> {
  const partidos = cambios.filter((c) => c.metodo_pago_diferencia === MIXTO).map((c) => c.id);
  if (partidos.length === 0) return { data: [], error: null };
  const { data, error } = await supabase.from("cambio_pagos").select("cambio_id, metodo, monto").in("cambio_id", partidos);
  return { data: data ?? [], error };
}
