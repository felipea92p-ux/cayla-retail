import { guardarEjesCategoria, proponerValorVocabulario, type EjeIds, type TipoVocabulario } from "./alta-producto-ejes";
import { createClient } from "./supabase/client";

// Una categoría ofrece sus tallas, sus tejidos y sus patrones, y la base no crea una prenda con uno de afuera. Al recibir llega de todo: lo que falta se suma a la
// categoría ahí mismo (ADR-0781), con la misma función del catálogo.

const SIN_PERMISO = /solo un l[ií]der/i;

/**
 * Suma a la categoría lo que todavía no ofrece. Se lee lo que ofrece AHORA: la función reemplaza la lista entera, y con la de cuando se abrió la pantalla se perdería lo
 * que otra persona sumó mientras tanto. Devuelve qué pasó si no se pudo; no lanza.
 */
export async function ofrecerEnLaCategoria(categoriaId: string, suma: Partial<EjeIds>, encabezados: Record<string, string>): Promise<string | null> {
  const supabase = createClient();
  const [tallas, tejidos, patrones] = await Promise.all([
    supabase.from("categoria_tallas").select("talla_id").eq("categoria_id", categoriaId),
    supabase.from("categoria_tejidos").select("tejido_id").eq("categoria_id", categoriaId),
    supabase.from("categoria_patrones").select("patron_id").eq("categoria_id", categoriaId),
  ]);
  if (tallas.error || tejidos.error || patrones.error) return "No llegó la señal. Vuelve a intentarlo.";
  const con = (hay: readonly string[], mas: readonly string[] = []) => [...new Set([...hay, ...mas])];
  const ahora: EjeIds = { tallaIds: tallas.data.map((x) => x.talla_id), tejidoIds: tejidos.data.map((x) => x.tejido_id), patronIds: patrones.data.map((x) => x.patron_id) };
  const quedan: EjeIds = { tallaIds: con(ahora.tallaIds, suma.tallaIds), tejidoIds: con(ahora.tejidoIds, suma.tejidoIds), patronIds: con(ahora.patronIds, suma.patronIds) };
  // Otra persona ya las sumó.
  if ((Object.keys(quedan) as (keyof EjeIds)[]).every((k) => quedan[k].length === ahora[k].length)) return null;
  const error = await guardarEjesCategoria(categoriaId, quedan, encabezados);
  return error && SIN_PERMISO.test(error) ? "Esta categoría todavía no la usa. Pídele a un líder que la agregue en Catálogo." : error;
}

/** Crea una talla, un tejido o un patrón que no está en el catálogo. Lo que falte por aprobar no se puede usar todavía, y se dice. */
export async function crearValorAlContar(tipo: TipoVocabulario, texto: string, encabezados: Record<string, string>): Promise<{ valor: { id: string; texto: string }; error: null } | { valor: null; error: string }> {
  const { valor, error } = await proponerValorVocabulario(tipo, texto, encabezados);
  if (!valor) return { valor: null, error: error ?? "No se pudo crear. Vuelve a intentarlo." };
  if (!valor.aprobado) return { valor: null, error: `«${valor.texto}» quedó por aprobar en Catálogo ▸ Atributos.` };
  return { valor: { id: valor.id, texto: valor.texto }, error: null };
}
