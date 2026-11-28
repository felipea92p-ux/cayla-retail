import { createClient } from "@/lib/supabase/client";
import { firmar, type Firma } from "@/lib/responsable-reglas";
import type { FirmaOmitida } from "@/lib/responsable-omitido";
import type { ErrorDeBase } from "@/lib/ordenes-compra-acciones";
import { RPC_APUNTAR_BOLSAS, leerBolsas, type BolsaDelPapel, type apunteParaBase } from "@/lib/compra-bolsas-reglas";

// Compras por bolsa (ADR-0721): «Apuntar una bolsa» guarda el papel y sus bolsas en una llamada. Lleva el identificador del papel, que
// nace al abrir la pantalla: un doble toque o un reintento tras un corte devuelve lo que ya quedó (con otros datos, la base dice
// `compra_rapida_otros_datos`). Con la cuenta de una persona firma ella (`firmaOmitida("compra_rapida")`); desde una terminal, el combo.

export async function apuntarBolsas(
  args: ReturnType<typeof apunteParaBase> & { p_id: string; p_foto_ruta: string | null },
  firma: Firma | FirmaOmitida | null,
): Promise<{ bolsas: BolsaDelPapel[]; error: ErrorDeBase }> {
  const { data, error } = (await firmar(createClient().rpc(RPC_APUNTAR_BOLSAS as never, args as never), firma)) as unknown as {
    data: { bolsas?: unknown } | null;
    error: ErrorDeBase;
  };
  return { bolsas: leerBolsas(data?.bolsas), error: error ?? null };
}
