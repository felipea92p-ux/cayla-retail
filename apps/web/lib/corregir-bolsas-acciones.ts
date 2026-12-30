import { createClient } from "@/lib/supabase/client";
import { firmar } from "@/lib/responsable-reglas";
import { firmaOmitida } from "@/lib/responsable-omitido";
import type { ErrorDeBase } from "@/lib/ordenes-compra-acciones";
import { RPC_COMPRA_PARA_CORREGIR } from "@/lib/corregir-compra-reglas";
import { RPC_CORREGIR_POR_BOLSAS, leerCompraPorBolsas, type CompraPorBolsas, type correccionParaBase } from "@/lib/corregir-bolsas-reglas";

// Corregir una compra anotada por bolsa (ADR-0782, parte 5): lo que la mesa le pide a la base. Solo con la cuenta de una persona: firma ella, o la persona
// por la que se anota. `p_lote` nace con lo que se manda: el mismo guardado otra vez (doble toque, corte) devuelve lo que ya quedó.

/** La compra como está hoy. `compra: null` y sin error = la base respondió algo que no se entiende. */
export async function cargarCompraPorBolsas(papelId: string, porCuentaDe?: string | null): Promise<{ compra: CompraPorBolsas | null; error: ErrorDeBase }> {
  const { data, error } = (await firmar(
    createClient().rpc(RPC_COMPRA_PARA_CORREGIR as never, { p_papel_id: papelId } as never),
    firmaOmitida("compra_corregir", porCuentaDe),
  )) as unknown as { data: unknown; error: ErrorDeBase };
  return error ? { compra: null, error } : { compra: leerCompraPorBolsas(data), error: null };
}

export async function corregirPorBolsas(
  args: ReturnType<typeof correccionParaBase> & { p_lote: string; p_foto_ruta: string | null },
  porCuentaDe?: string | null,
): Promise<{ error: ErrorDeBase }> {
  const { error } = await firmar(createClient().rpc(RPC_CORREGIR_POR_BOLSAS as never, args as never), firmaOmitida("compra_corregir", porCuentaDe));
  return { error: error ?? null };
}
