// Prendas en consignación (ADR-0751): lo que la pantalla guarda desde el navegador.
import { createClient } from "@/lib/supabase/client";
import type { ErrorEscritura } from "@/lib/error-escritura";
import { firmar, type Firma } from "@/lib/responsable-reglas";
import { aPrendaConsignada, paraLaBase, type LineaTanda, type PrendaConsignada } from "@/lib/consignacion-reglas";

/**
 * Guarda una tanda (`etiquetar_prendas_consignadas`). El `token` es el de la tanda: con el mismo, la base devuelve lo que ya guardó y no
 * guarda dos veces (doble toque, reintento tras un corte). Devuelve las prendas guardadas, con sus códigos.
 */
export async function etiquetarPrendasConsignadas(
  { ubicacionId, consignanteId, tanda, token }: { ubicacionId: string; consignanteId: string; tanda: readonly LineaTanda[]; token: string },
  firma: Firma | null,
): Promise<{ prendas: PrendaConsignada[] | null; error: ErrorEscritura }> {
  const { data, error } = await firmar(
    createClient().rpc(
      "etiquetar_prendas_consignadas" as never,
      { p_ubicacion_id: ubicacionId, p_consignante_id: consignanteId, p_prendas: paraLaBase(tanda), p_token: token } as never,
    ),
    firma,
  );
  if (error) return { prendas: null, error };
  if (!Array.isArray(data)) return { prendas: null, error: { message: "La base no devolvió las prendas guardadas." } };
  return { prendas: (data as Record<string, unknown>[]).map(aPrendaConsignada), error: null };
}

/** Corrige lo que se etiquetó mal (`corregir_prenda_consignada`). Devuelve la prenda corregida, para reimprimir su etiqueta. */
export async function corregirPrendaConsignada(
  { prendaId, forma }: { prendaId: string; forma: { categoriaId: string; tallaId: string; colorCodigo: string; precio: number } },
  firma: Firma | null,
): Promise<{ prenda: PrendaConsignada | null; error: ErrorEscritura }> {
  const { data, error } = await firmar(
    createClient().rpc(
      "corregir_prenda_consignada" as never,
      { p_prenda_id: prendaId, p_categoria_id: forma.categoriaId, p_talla_id: forma.tallaId, p_color_codigo: forma.colorCodigo, p_precio: forma.precio } as never,
    ),
    firma,
  );
  if (error) return { prenda: null, error };
  if (!data || typeof data !== "object") return { prenda: null, error: { message: "La base no devolvió la prenda corregida." } };
  return { prenda: aPrendaConsignada(data as Record<string, unknown>), error: null };
}

/** Anula la etiqueta de una prenda hecha por error (`anular_prenda_consignada`), con su motivo. */
export async function anularPrendaConsignada({ prendaId, motivo }: { prendaId: string; motivo: string }, firma: Firma | null): Promise<{ error: ErrorEscritura }> {
  const { error } = await firmar(createClient().rpc("anular_prenda_consignada" as never, { p_prenda_id: prendaId, p_motivo: motivo } as never), firma);
  return { error };
}
