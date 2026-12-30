import { useFirmaDeMitad } from "@/components/alta-producto/IdentidadAlta";
import type { TipoVocabulario } from "@/lib/alta-producto-ejes";
import type { OfrecidoEnCategoria } from "@/lib/recepcion-altas-reglas";
import { crearValorAlContar, ofrecerEnLaCategoria } from "@/lib/recepcion-categoria-cliente";

type Valores = Omit<OfrecidoEnCategoria, "categoriaId">;

/** Sumarle a la categoría una talla, un tejido o un patrón que no usaba, y crear el que no existe (ADR-0781). Lo firma quien recibe. */
export function useOfrecer(categoriaId: string | null, onOfrecido: (o: OfrecidoEnCategoria) => void) {
  const firma = useFirmaDeMitad("alta_producto_valor");

  async function ofrecer(v: Valores): Promise<string | null> {
    const ids = (xs: readonly { id: string }[] = []) => xs.map((x) => x.id);
    const suma = { tallaIds: ids(v.tallas), tejidoIds: ids(v.tejidos), patronIds: ids(v.patrones) };
    if (!categoriaId || Object.values(suma).every((x) => x.length === 0)) return null;
    if (!firma.listo) return firma.motivo ?? "Elige quién recibe.";
    const error = await ofrecerEnLaCategoria(categoriaId, suma, firma.encabezados());
    if (error === null) onOfrecido({ categoriaId, ...v });
    return error;
  }

  async function crear(tipo: TipoVocabulario, texto: string): Promise<{ valor: { id: string; texto: string }; error: null } | { valor: null; error: string }> {
    if (!firma.listo) return { valor: null, error: firma.motivo ?? "Elige quién recibe." };
    return crearValorAlContar(tipo, texto, firma.encabezados());
  }

  return { ofrecer, crear };
}
