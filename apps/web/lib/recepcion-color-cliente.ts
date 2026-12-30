import type { ColorAlta } from "./alta-producto";
import { colorDeRespuesta } from "./color-alta-reglas";

/** Crea un color o arma una mezcla desde el conteo (`POST /api/productos/colores`). Si la mezcla ya existía, la base devuelve esa. Nunca lanza: el fallo vuelve dicho. */
export async function crearColorAlContar(
  pedido: { componentes: readonly string[] } | { nombre: string; codigo: string; familiaColor: string; hex: string },
  encabezados: Record<string, string>,
): Promise<{ color: ColorAlta; error: null } | { color: null; error: string }> {
  try {
    const res = await fetch("/api/productos/colores", { method: "POST", headers: { "Content-Type": "application/json", ...encabezados }, body: JSON.stringify("nombre" in pedido ? { ...pedido, tipo: "solido" } : pedido) });
    const datos: unknown = await res.json().catch(() => null); // relleno-a-proposito: una respuesta que no es JSON se dice abajo como «no se pudo»
    const leido = res.ok ? colorDeRespuesta(datos) : null;
    return leido ? { color: leido.color, error: null } : { color: null, error: (datos as { error?: string } | null)?.error ?? "No se pudo crear el color. Vuelve a intentarlo." };
  } catch {
    return { color: null, error: "Sin internet no se puede crear un color. Vuelve a intentarlo." };
  }
}
