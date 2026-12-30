import type { CategoriaParaRecibir, PrendaRecepcion } from "./recepcion-envio-reglas";
import { leerParecidasParaRecibir } from "./recepcion-envio-reglas";
import type { GrupoDeCampo, OpcionDeCampo } from "./recepcion-campo-lista-reglas";
import { losQueMasLlegan } from "./recepcion-campo-lista-reglas";
import { conMiles } from "./recepcion-modelos-reglas";
import { prendaDeLaCategoria } from "./sugerencias-alta-producto";

// «¿Cuál es?» de Recibir (ADR-0781): la prenda se busca en todo el catálogo por su nombre, su color o su etiqueta, y se reconoce por su foto.
// Lógica pura: qué se lee de la base, qué se dice arriba y qué se ofrece en sus campos.

/** La función de solo lectura que busca en todas las categorías (migración 20261229233000). */
export const RPC_CATALOGO_PARA_RECIBIR = "fn_catalogo_para_recibir";

export type CategoriaDeLaPrenda = Pick<CategoriaParaRecibir, "id" | "nombre" | "prefijo" | "familia">;
/** `exacta`: lo que se leyó es, entero, su código o el de una de sus tallas. */
export type PrendaDelCatalogo = PrendaRecepcion & { categoria: CategoriaDeLaPrenda | null; exacta: boolean };

const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

/** Lee `fn_catalogo_para_recibir`; con la función de antes (`fn_parecidas_para_recibir`) la categoría es la que se pidió. */
export function leerCatalogoParaRecibir(data: unknown, pedida: CategoriaDeLaPrenda | null = null): PrendaDelCatalogo[] {
  const crudas = new Map<string, Record<string, unknown>>();
  for (const f of Array.isArray(data) ? data : []) {
    const id = txt((f as Record<string, unknown> | null)?.id);
    if (id) crudas.set(id, f as Record<string, unknown>);
  }
  return leerParecidasParaRecibir(data).map((p) => {
    const r = crudas.get(p.productoId);
    const c = r?.categoria as Record<string, unknown> | null | undefined;
    const id = txt(c?.id);
    const nombre = txt(c?.nombre);
    return { ...p, categoria: id && nombre ? { id, nombre, prefijo: txt(c?.prefijo), familia: txt(c?.familia) } : pedida, exacta: r?.exacta === true };
  });
}

/** La etiqueta leída es de UNA sola prenda: se elige sin preguntar. Con dos, o ninguna, la persona mira. */
export function laDeLaEtiqueta<P extends Pick<PrendaDelCatalogo, "exacta">>(prendas: readonly P[]): P | null {
  const exactas = prendas.filter((p) => p.exacta);
  return exactas.length === 1 ? exactas[0] : null;
}

/** Lo que se pregunta arriba: «12 faldas. ¿Cuál es?», o qué hay en la caja. */
export function preguntaDeCualEs({ cuantas, categoria, hayAlgo }: { cuantas: number; categoria: { nombre: string; prefijo?: string | null; familia?: string | null } | null; hayAlgo: boolean }): string {
  if (categoria) return cuantas > 0 ? `${conMiles(cuantas)} ${cuantas === 1 ? prendaDeLaCategoria(categoria).toLocaleLowerCase("es") : categoria.nombre.toLocaleLowerCase("es")}. ¿Cuál es?` : `${categoria.nombre}. ¿Cuál es?`;
  return hayAlgo ? "¿Qué más hay en la caja?" : "¿Qué hay en la caja?";
}

const opcion = (x: { id: string; nombre: string }): OpcionDeCampo => ({ valor: x.id, texto: x.nombre });
const porNombre = (a: { nombre: string }, b: { nombre: string }) => a.nombre.localeCompare(b.nombre, "es");

function conLasDeSiempre<T extends { id: string; nombre: string }>(items: readonly T[], uso: Readonly<Record<string, number>>, arriba: string, abajo: string): GrupoDeCampo[] {
  const primero = losQueMasLlegan(items, uso, (x) => x.id);
  const ya = new Set(primero.map((x) => x.id));
  const resto = items.filter((x) => !ya.has(x.id)).sort(porNombre);
  return [
    { titulo: primero.length > 0 ? arriba : "", opciones: primero.map(opcion) },
    { titulo: primero.length > 0 ? abajo : "", opciones: resto.map(opcion) },
  ].filter((g) => g.opciones.length > 0);
}

/** Las categorías de un campo: las que más llegan primero. */
export const gruposDeCategorias = (categorias: readonly { id: string; nombre: string }[], uso: Readonly<Record<string, number>> = {}): GrupoDeCampo[] => conLasDeSiempre(categorias, uso, "Las que más llegan", "Todas");

/** El valor de «Sin marca»: una prenda puede no tener ninguna. */
export const SIN_MARCA = "sin-marca";

/** Las marcas de un campo: las de este envío, las de sus proveedores, las que más llegan y todas. Una marca sale una sola vez. */
export function gruposDeMarcas(
  marcas: readonly { id: string; nombre: string }[],
  { enElEnvio = [], delProveedor = [], uso = {} }: { enElEnvio?: readonly string[]; delProveedor?: readonly string[]; uso?: Readonly<Record<string, number>> },
): GrupoDeCampo[] {
  const cercanas = new Set([...enElEnvio, ...delProveedor]);
  const deAqui = marcas.filter((m) => cercanas.has(m.id)).sort((a, b) => Number(enElEnvio.includes(b.id)) - Number(enElEnvio.includes(a.id)) || porNombre(a, b));
  return [
    ...(deAqui.length > 0 ? [{ titulo: "De este envío", opciones: deAqui.map(opcion) }] : []),
    ...conLasDeSiempre(marcas.filter((m) => !cercanas.has(m.id)), uso, "Las que más llegan", deAqui.length > 0 ? "Las demás" : "Todas").map((g) => (g.titulo || deAqui.length === 0 ? g : { ...g, titulo: "Las demás" })),
    { titulo: "", opciones: [{ valor: SIN_MARCA, texto: "Sin marca" }] },
  ];
}

/**
 * De qué proveedor de la guía es una marca. Con uno solo en el envío, o sin guía, no se pregunta (`null`). Con dos o más, el que la trae si es uno
 * solo; si la traen varios o ninguno, `"preguntar"`: no se adivina.
 */
export function proveedorDeLaMarca(
  marcaId: string | null,
  proveedores: readonly { id: string }[],
  vinculos: readonly { marcaId: string; proveedorId: string }[],
  sinAviso: boolean,
): string | null | "preguntar" {
  if (sinAviso || proveedores.length < 2) return null;
  const suyos = marcaId ? proveedores.filter((p) => vinculos.some((v) => v.marcaId === marcaId && v.proveedorId === p.id)) : [];
  return suyos.length === 1 ? suyos[0].id : "preguntar";
}
