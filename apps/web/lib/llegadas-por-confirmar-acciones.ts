import { createClient } from "@/lib/supabase/client";
import { firmar, type Firma } from "@/lib/responsable-reglas";
import type { ErrorDeBase } from "@/lib/ordenes-compra-acciones";
import { MOTIVO_POR_CONFIRMAR, RPC_CORREGIR_PROVEEDOR_DE_MARCA, yaQuedoAsi, type LlegadaPorConfirmar } from "@/lib/llegadas-por-confirmar-reglas";

/** De quién llegó lo de una marca (o lo sin marca) en un envío ya cerrado. Repetirlo con el mismo proveedor no es un error (`yaQuedoAsi`). */
export async function decirDeQuienLlego(l: LlegadaPorConfirmar, proveedorId: string, firma: Firma | null): Promise<{ error: ErrorDeBase }> {
  const { error } = await firmar(
    createClient().rpc(
      RPC_CORREGIR_PROVEEDOR_DE_MARCA as never,
      { p_despacho_id: l.despachoId, p_marca_id: l.marca?.id ?? null, p_proveedor_id: proveedorId, p_motivo: MOTIVO_POR_CONFIRMAR } as never,
    ),
    firma,
  );
  return { error: !error || yaQuedoAsi(error) ? null : error };
}
