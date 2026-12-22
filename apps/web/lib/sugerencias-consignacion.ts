// Las sugerencias de «Prendas de BHKM» (`/recibir/consignacion`, ADR-0751; regla «Sugerencias coherentes», ADR-0290). Sin React ni red.
//
// Los precios que se ofrecen como chips bajo el precio salen de lo que la persona YA eligió: la categoría. Son los precios que esa misma
// categoría lleva en esta tanda (lo último primero) y después los de sus prendas en tienda (la más nueva primero). Nunca el precio de otra
// categoría (una blusa no sugiere lo de un abrigo) y, sin categoría, ninguno: no hay nada que sugerir que no sea inventado.

/** Cuántos chips de precio, como mucho: más que eso ya es una lista que hay que leer. */
export const MAX_PRECIOS_SUGERIDOS = 4;

type ConPrecio = { categoriaId: string; precio: number };

/**
 * Los precios que ya se usaron en la categoría elegida, sin repetir: primero los de la tanda (de la última línea a la primera) y después
 * los de las prendas en tienda (vienen de la más nueva a la más vieja). Sin categoría, ninguno.
 */
export function preciosSugeridos(categoriaId: string | null, tanda: readonly ConPrecio[], enTienda: readonly ConPrecio[]): number[] {
  if (!categoriaId) return [];
  const vistos = new Set<string>();
  const salida: number[] = [];
  for (const p of [...[...tanda].reverse(), ...enTienda]) {
    if (p.categoriaId !== categoriaId || !Number.isFinite(p.precio) || p.precio <= 0) continue;
    const clave = p.precio.toFixed(2);
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    salida.push(p.precio);
    if (salida.length === MAX_PRECIOS_SUGERIDOS) break;
  }
  return salida;
}

/** Cómo se escribe un precio en su chip y en el campo: «59.90». */
export const precioEnTexto = (n: number) => n.toFixed(2);
