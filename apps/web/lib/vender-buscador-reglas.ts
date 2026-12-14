import { clave, filtrarPrendasV2, resolverCodigoV2, type PrendaBuscableV2 } from "./buscar-prenda-v2";
import { agruparPorPrenda, colorInicial, type PrendaCatalogo, type VarianteAgrupable } from "./catalogo-grupos";
import { guionDeLaPistola } from "./escaner-guion";
import { motivoNoCobrable } from "./vender-stock-local";

/**
 * El buscador de Vender filtra las tarjetas de la grilla (ADR-0744, Felipe 2026-12-14): escribir ya no abre una lista.
 *
 * Qué coincide, en qué orden y qué hace el Enter vive aquí, sin React. Lo que se puede cobrar va primero (spike del
 * Punto de venta, 2026-09-26, hallazgo 7): lo que hay en el piso de esta sede → lo que no se cobra todavía pero existe
 * aquí (el almacén de esta sede, D-40) → lo que no hay en ninguna parte de esta sede. Dentro de cada grupo se respeta
 * el orden en que llegó el catálogo: no se inventa relevancia.
 */
type Buscable = PrendaBuscableV2 & { stockAqui: number; almacenAqui?: number | null };

export type GrupoResultado = "aqui" | "guardada" | "sin_stock";

export function grupoDeResultado(v: { stockAqui: number; almacenAqui?: number | null }): GrupoResultado {
  const motivo = motivoNoCobrable(v);
  if (motivo === "cobrable") return "aqui";
  if (motivo === "agotada") return "sin_stock";
  return "guardada";
}

const ORDEN: Record<GrupoResultado, number> = { aqui: 0, guardada: 1, sin_stock: 2 };

const palabrasDe = (texto: string | null | undefined) => clave(guionDeLaPistola(texto ?? "")).split(/\s+/).filter(Boolean);

/**
 * Las variantes que coinciden con lo escrito. Vale lo de siempre (el texto seguido, `filtrarPrendasV2`) y además las
 * palabras sueltas en cualquier orden: «blusa cereza» no encontraba nada porque entre el nombre y el color va la talla.
 * Cada palabra debe EMPEZAR alguna palabra de la prenda; la que es una talla del catálogo («M», «30») tiene que ser la
 * talla, para que «alana m» no traiga también lo marfil o lo marino. Solo suma: nada de lo que antes salía deja de salir.
 */
function coinciden<T extends PrendaBuscableV2>(texto: string, variantes: T[]): T[] {
  const seguido = new Set(filtrarPrendasV2(texto, variantes, Number.POSITIVE_INFINITY));
  const buscadas = palabrasDe(texto);
  if (buscadas.length < 2) return variantes.filter((v) => seguido.has(v));
  const tallas = new Set(variantes.map((v) => clave(v.talla)));
  return variantes.filter((v) => {
    if (seguido.has(v)) return true;
    const suyas = palabrasDe(`${v.sku} ${v.referencia} ${v.color ?? ""} ${v.marca ?? ""} ${v.codigosBarras.join(" ")}`);
    return buscadas.every((b) => (tallas.has(b) ? clave(v.talla) === b : suyas.some((s) => s.startsWith(b))));
  });
}

/** Todo lo que coincide, con lo vendible arriba. Sin tope: la grilla ya se pinta por tandas. */
export function buscarVendiblePrimero<T extends Buscable>(texto: string, variantes: T[]): T[] {
  // `sort` es estable desde ES2019: dentro de cada grupo queda el orden del catálogo.
  return coinciden(texto, variantes).sort((a, b) => ORDEN[grupoDeResultado(a)] - ORDEN[grupoDeResultado(b)]);
}

export type PrendasDeLaBusqueda<T> = {
  /** Una tarjeta por prenda, con TODOS sus colores y tallas: la búsqueda elige la prenda, no la recorta. */
  prendas: PrendaCatalogo<T>[];
  /** Con qué color abre cada tarjeta (clave de la prenda → clave del color): uno de los que coinciden con lo escrito. */
  colorPedido: Record<string, string>;
};

/**
 * Las tarjetas de una búsqueda. `coincidencias` viene de `buscarVendiblePrimero` (lo vendible primero) y `variantes` es
 * el catálogo entero. Primero las prendas con algo vendible entre lo que coincide, después las que están en el almacén y
 * al final las que no tienen stock aquí; dentro de cada grupo, por nombre, como la grilla de siempre.
 */
export function prendasDeLaBusqueda<T extends VarianteAgrupable & Buscable>(coincidencias: T[], variantes: T[]): PrendasDeLaBusqueda<T> {
  const mejor = new Map<string, T>();
  const ids = new Set<string>();
  for (const v of coincidencias) {
    ids.add(v.varianteId);
    if (!mejor.has(v.referencia)) mejor.set(v.referencia, v);
  }
  const prendas = agruparPorPrenda(variantes.filter((v) => mejor.has(v.referencia)));
  const grupo = (p: PrendaCatalogo<T>) => ORDEN[grupoDeResultado(mejor.get(p.clave)!)];
  // `agruparPorPrenda` ya las dejó por nombre y `sort` es estable.
  prendas.sort((a, b) => grupo(a) - grupo(b));
  const colorPedido: Record<string, string> = {};
  for (const prenda of prendas) {
    const conCoincidencia = prenda.colores.filter((c) => c.tallas.some((t) => ids.has(t.variante.varianteId)));
    const inicial = colorInicial(prenda);
    const elMejor = mejor.get(prenda.clave)!.varianteId;
    // El color de siempre si coincide («blusa» no le cambia el color a nadie); si no, el de la mejor coincidencia.
    const elegido = conCoincidencia.find((c) => c.clave === inicial?.clave) ?? conCoincidencia.find((c) => c.tallas.some((t) => t.variante.varianteId === elMejor));
    if (elegido) colorPedido[prenda.clave] = elegido.clave;
  }
  return { prendas, colorPedido };
}

/**
 * Qué hace el Enter del campo de escaneo de Vender (la pistola remata cada código con Enter):
 * - `exacta`: el texto es el código de una prenda (`sku` o código de barras) → esa prenda.
 * - `unica`: lo tecleado a medias deja una sola variante, o una sola que se puede cobrar aquí → esa.
 * - `elegir`: quedan varias → no se adivina: la colaboradora toca la talla (antes entraba la primera fila de la lista).
 *   `conStock` dice si alguna se puede cobrar, para decirle qué hacer.
 * - `no-encontrada`: ni lo uno ni lo otro.
 * `null` = campo vacío: no hay nada que resolver ni que limpiar.
 *
 * Esta función solo ELIGE la prenda. Que entre o no al ticket lo decide `agregar` con el stock del piso
 * (`motivoNoCobrable`): una prenda sin piso no entra y el aviso dice por qué.
 */
export type AccionEnter<T> =
  | { tipo: "exacta"; variante: T }
  | { tipo: "unica"; variante: T }
  | { tipo: "elegir"; conStock: boolean }
  | { tipo: "no-encontrada"; texto: string };

export function accionDelEnter<T extends Buscable>(texto: string, variantes: T[], coincidencias: T[]): AccionEnter<T> | null {
  const limpio = texto.trim();
  if (!limpio) return null;
  const exacta = resolverCodigoV2(limpio, variantes);
  if (exacta) return { tipo: "exacta", variante: exacta };
  if (coincidencias.length === 0) return { tipo: "no-encontrada", texto: limpio };
  const cobrables = coincidencias.filter((v) => grupoDeResultado(v) === "aqui");
  const sola = coincidencias.length === 1 ? coincidencias[0] : cobrables.length === 1 ? cobrables[0] : undefined;
  return sola ? { tipo: "unica", variante: sola } : { tipo: "elegir", conStock: cobrables.length > 0 };
}
