// Rutas relativas (sin `@/`): lo prueba `transmitir-guia.test.ts` en vitest, que no tiene el alias.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@cayla-retail/database";
import type { GuiaRemision } from "./guias-remision-reglas";

// Las lecturas de la guía de remisión de un traslado (ADR-0745): lo que la pantalla pide a la base. La base decide quién ve qué: la sede
// que envía y los líderes leen la guía; la que recibe no (cuenta a ciegas, ADR-0239). Aquí no se reintenta nada ni se esconde un fallo:
// quien llama decide qué hacer con `error`.
//
// Los tipos generados todavía no conocen estas funciones (nacieron en 20261215200000): se llaman por `rpcLibre`. Cuando se regeneren, se quita.

export type Cliente = SupabaseClient<Database, "retail">;
export type ErrorRpc = { code?: string; hint?: string; message: string } | null;
type RpcLibre = (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: ErrorRpc }>;
export const rpcLibre = (c: Cliente): RpcLibre => c.rpc.bind(c) as unknown as RpcLibre;

/** La guía de un traslado tal como la ve quien la pide, o null si no tiene (o si esa cuenta no puede verla). */
export async function leerGuiaDelTraslado(supabase: Cliente, transferenciaId: string): Promise<{ guia: GuiaRemision | null; error: string | null }> {
  const { data, error } = await rpcLibre(supabase)("fn_guia_del_traslado", { p_transferencia_id: transferenciaId });
  if (error) return { guia: null, error: error.message };
  const filas = (data as GuiaRemision[] | null) ?? [];
  return { guia: filas[0] ?? null, error: null };
}

/** Una empresa de transporte que se ofrece en la hoja de la guía. */
export type TransportistaOpcion = {
  ruc: string;
  razon_social: string;
  numero_registro_mtc: string | null;
  numero_autorizacion: string | null;
  codigo_entidad_autorizadora: string | null;
  predeterminado: boolean;
};

/** Los transportistas activos, el predeterminado primero. Si la lectura falla, la lista llega vacía y `error` dice por qué. */
export async function leerTransportistas(supabase: Cliente): Promise<{ transportistas: TransportistaOpcion[]; error: string | null }> {
  const { data, error } = await rpcLibre(supabase)("fn_transportistas_para_guia");
  if (error) return { transportistas: [], error: error.message };
  return { transportistas: (data as TransportistaOpcion[] | null) ?? [], error: null };
}

/** Un traslado que salió y todavía no tiene guía. */
export type TrasladoSinGuia = { transferencia_id: string; numero: number; ubicacion_origen_id: string; ubicacion_destino_id: string; created_at: string };

export async function leerTrasladosSinGuia(supabase: Cliente): Promise<{ traslados: TrasladoSinGuia[]; error: string | null }> {
  const { data, error } = await rpcLibre(supabase)("fn_traslados_sin_guia");
  if (error) return { traslados: [], error: error.message };
  return { traslados: (data as TrasladoSinGuia[] | null) ?? [], error: null };
}
