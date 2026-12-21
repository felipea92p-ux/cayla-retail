/**
 * Cómo se lee el stock de un producto en `/productos` (Grilla y Tabla) — pantalla:productos,
 * tareas #1, #2 y #4 (docs/pantallas/productos.md).
 *
 * Tres decisiones de Felipe (2026-09-22) que viven aquí para que la tarjeta de la Grilla y la fila de
 * la Tabla no las repitan cada una a su manera:
 *
 *  1. Una prenda DESCONTINUADA no dispara alertas. Sigue listada y consultable, pero ni «Sin stock» ni
 *     «Stock bajo» le corresponden: no hay nada que reponer de algo que ya no se vende. La base aplica
 *     la misma regla a los contadores del subtítulo, al filtro y a «A quién pedirle» (migración
 *     20260922120000); esta función es la copia para lo que se pinta en cada fila. «Sin stock» y «Stock
 *     bajo» son EXCLUYENTES, igual que en la base: 0 unidades es «sin stock», no las dos cosas.
 *  2. (Reemplazada el 2026-09-28, ADR-0270, y otra vez el 2026-11-02.) Antes el número era el TOTAL de todas las
 *     sedes y el Taller, rotulado «Stock total»; del 28-09 al 02-11 la tarjeta dijo lo de la sede elegida arriba
 *     («7 aquí») y aparte el resto (`lineasDeStock`, que siguen usando la Tabla y la vista rápida). Desde la tarjeta
 *     «A · Catálogo de moda» (Felipe 2026-11-02, docs/maquetas/productos-vidrio-2026-11/) la Grilla dice el total, tenue
 *     («34 en stock»), y lo de cada sede va en la línea de abajo (`lugaresDeStock`, Felipe 2026-11-05). Las ALERTAS siguen mirando la red, porque
 *     de ellas sale qué pedirle al proveedor.
 *  3. «Sin stock» no es rojo: con 23 prendas en 0, más de la mitad de la grilla quedaba en rojo y el
 *     rojo dejaba de avisar (MAX_ROJO_POR_PANTALLA = 2). Se dice con la misma palabra que el subtítulo y
 *     el filtro («sin stock»), en un chip neutro. Una descontinuada en 0 dice «Stock total 0»: es un
 *     hecho, no una alerta, y así ninguna tarjeta dice «Sin stock» sin contar en el número de arriba.
 */

import { colorDeSede, type ColorSede } from "./finanzas-telar-reglas";

export type AlertaStock = "sin_stock" | "bajo" | null;

type ProductoConStock = { estado: string; stockTotal: number; stockMinimo: number | null };

/** Para el `title` (al pasar el mouse o dejar el dedo) y para la nota de la cabecera. */
export const EXPLICACION_STOCK_TOTAL =
  "«Aquí» es lo que se puede vender en la sede elegida arriba: sin las apartadas ni las dañadas, igual que en Existencias. " +
  "Las otras sedes, el Taller y lo que viene en camino van aparte. «Sin stock» y «Stock bajo» miran toda la empresa: de ahí " +
  "sale qué pedirle al proveedor.";

/**
 * ¿Esta prenda pide atención por su stock? Solo las activas. `sin_stock` = 0 unidades en toda la red;
 * `bajo` = quedan, pero menos que su mínimo (el mínimo se carga al editar el producto).
 */
export function alertaDeStock(p: ProductoConStock): AlertaStock {
  if (p.estado !== "activo") return null;
  if (p.stockTotal === 0) return "sin_stock";
  if (p.stockMinimo != null && p.stockTotal < p.stockMinimo) return "bajo";
  return null;
}


// ============================================================================
// La tarjeta por sede (ADR-0270, decisiones 1 a 5 de Felipe, 2026-09-28): lo de la sede elegida arriba, en grande; las
// otras sedes, el Taller y lo que viene en camino, aparte; apartadas, dañadas y tallas retiradas como avisos. Los números
// salen de `fn_existencias_productos`, la misma cifra que Existencias: esta parte solo los redacta.
// ============================================================================

export type OtraSede = { ubicacionId: string; sede: string; disponible: number };

export type ExistenciasProducto = {
  /** Lo que se puede vender HOY en la sede elegida: sin apartadas, sin dañadas, sin tallas retiradas. */
  aqui: number;
  apartadoAqui: number;
  danadoAqui: number;
  enCaminoAqui: number;
  /** Las otras tiendas activas (no el Taller), sede por sede, de más a menos. */
  enOtrasTiendas: number;
  otras: OtraSede[];
  /** Terminadas en el Taller: aparte, nunca sumadas a lo que se vende (decisión 4). */
  enTaller: number;
  /** Prendas físicas en tallas desactivadas, en toda la red: no se venden; se avisan. */
  enTallasRetiradas: number;
};

/** Un producto sin filas (nunca tuvo stock): todo en cero. */
export const SIN_EXISTENCIAS: ExistenciasProducto = {
  aqui: 0,
  apartadoAqui: 0,
  danadoAqui: 0,
  enCaminoAqui: 0,
  enOtrasTiendas: 0,
  otras: [],
  enTaller: 0,
  enTallasRetiradas: 0,
};

const entero = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

/**
 * Lo que devuelve `fn_existencias_productos`, por producto. Tolerante: una fila rara se salta, no tumba la grilla. Si la
 * lectura entera falló, quien llama recibe `null` y la tarjeta vuelve a «Stock total N» (se degrada así, no miente).
 */
export function leerExistenciasProductos(datos: unknown): Map<string, ExistenciasProducto> {
  const mapa = new Map<string, ExistenciasProducto>();
  if (!Array.isArray(datos)) return mapa;
  for (const fila of datos) {
    if (!fila || typeof fila !== "object") continue;
    const f = fila as Record<string, unknown>;
    if (typeof f.producto_id !== "string") continue;
    const otras = (Array.isArray(f.otras) ? f.otras : [])
      .map((o) => (o && typeof o === "object" ? (o as Record<string, unknown>) : null))
      .filter((o): o is Record<string, unknown> => !!o && typeof o.sede === "string")
      .map((o) => ({ ubicacionId: String(o.ubicacion_id ?? ""), sede: String(o.sede), disponible: entero(o.disponible) }))
      .filter((o) => o.disponible > 0);
    mapa.set(f.producto_id, {
      aqui: entero(f.aqui),
      apartadoAqui: entero(f.apartado_aqui),
      danadoAqui: entero(f.danado_aqui),
      enCaminoAqui: entero(f.en_camino_aqui),
      enOtrasTiendas: entero(f.en_otras_tiendas),
      otras,
      enTaller: entero(f.en_taller),
      enTallasRetiradas: entero(f.en_tallas_retiradas),
    });
  }
  return mapa;
}

/** «Tienda Trujillo» → «Trujillo» (el mismo criterio que «Dónde más hay», `stock-por-sede.ts`). */
export const corta = (sede: string) => sede.replace(/^tienda\s+/i, "").trim();
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Cuántas otras sedes se nombran una por una antes de agruparlas: en una tarjeta de teléfono no caben más. */
export const MAX_SEDES_NOMBRADAS = 2;

export type LineasStock = {
  /** «7 aquí» — el número grande. */
  principal: string;
  /** «+60 en LIM · 40 en taller · +6 en camino», o null si no hay nada fuera de la sede. */
  detalle: string | null;
  /** «1 apartada», «2 dañadas», «6 en tallas retiradas»: lo que está en la sede pero no se ofrece. */
  avisos: string[];
};

export function lineasDeStock(e: ExistenciasProducto): LineasStock {
  const partes: string[] = [];
  const otras = [...e.otras].sort((a, b) => b.disponible - a.disponible || a.sede.localeCompare(b.sede, "es"));
  if (otras.length > 0) {
    if (otras.length <= MAX_SEDES_NOMBRADAS) {
      for (const o of otras) partes.push(`+${o.disponible} en ${corta(o.sede)}`);
    } else {
      partes.push(`+${e.enOtrasTiendas || otras.reduce((t, o) => t + o.disponible, 0)} en ${otras.length} sedes más`);
    }
  }
  if (e.enTaller > 0) partes.push(`${e.enTaller} en taller`);
  if (e.enCaminoAqui > 0) partes.push(`+${e.enCaminoAqui} en camino`);

  const avisos: string[] = [];
  if (e.apartadoAqui > 0) avisos.push(plural(e.apartadoAqui, "apartada", "apartadas"));
  if (e.danadoAqui > 0) avisos.push(plural(e.danadoAqui, "dañada", "dañadas"));
  if (e.enTallasRetiradas > 0) avisos.push(`${e.enTallasRetiradas} en tallas retiradas`);

  return { principal: `${e.aqui} aquí`, detalle: partes.length > 0 ? partes.join(" · ") : null, avisos };
}

/**
 * «Ver en Existencias» (ADR-0270, decisión 9: el stock se ajusta solo en Inventario): abre la prenda en una talla del color
 * que se está mirando —la primera activa—, como el mismo enlace de Movimientos (`/inventario?variante=`, ADR-0241).
 */
export function hrefEnExistencias(
  variantes: readonly { varianteId: string; activo: boolean; color: string | null }[],
  color: string | null = null
): string {
  const v = variantes.find((x) => x.activo && x.color === color) ?? variantes.find((x) => x.activo) ?? variantes[0];
  return v ? `/inventario?variante=${v.varianteId}` : "/inventario";
}

/** El vacío de siempre. */
export const MENSAJE_SIN_RESULTADOS = "Ningún producto calza con esos filtros.";

/**
 * La lista abre solo con las activas (Felipe 2026-10-02), pero quien ESCRIBE algo busca esa prenda, no «lo que se vende»
 * (Felipe 2026-12-17: «CHA-0011-NEG-L no aparece», descontinuado y con 3 unidades en la tienda). Si ninguna activa calza
 * con lo escrito y sí hay descontinuadas, la página las muestra y el conteo lo dice. `porEstado` son los conteos de
 * «Estado» de `fn_productos_facetas`; sin ellos no se cambia nada.
 */
export function muestraDescontinuadas(filtros: { estado?: string; busqueda?: string }, porEstado: Partial<Record<string, number>> | undefined): boolean {
  return filtros.estado === "activo" && !!filtros.busqueda && !porEstado?.activo && (porEstado?.descontinuado ?? 0) > 0;
}

/**
 * Qué decir cuando no hay tarjetas. Pedir prendas descontinuadas Y una alerta de stock a la vez no puede
 * devolver nada (una descontinuada no es una alerta): se dice por qué, en vez del «no hay» genérico que
 * dejaría a una persona sin contexto pensando que el catálogo está vacío.
 */
export function mensajeSinResultados(filtros: { estado?: string; stock?: string }, { descontinuadas = 0 }: { descontinuadas?: number } = {}): string {
  // Solo las disponibilidades que exigen una prenda que se vende (sin stock aquí o en la red, bajo, pedir): «Hay en [sede]»
  // sí trae descontinuadas con stock.
  if (filtros.estado === "descontinuado" && filtros.stock && filtros.stock !== "en_sede") {
    return "Las prendas descontinuadas no cuentan como sin stock, con stock bajo ni para pedir. Quita el filtro de Disponibilidad para verlas.";
  }
  // Desde el 2026-10-02 la lista abre solo con las activas: si lo buscado está descontinuado, se dice, en vez de dejar creer
  // que la prenda no existe.
  if (descontinuadas > 0) {
    return descontinuadas === 1
      ? "Ninguna prenda activa calza con esos filtros, pero hay 1 descontinuada que sí. Elige «Estado: Todos» para verla."
      : `Ninguna prenda activa calza con esos filtros, pero hay ${descontinuadas} descontinuadas que sí. Elige «Estado: Todos» para verlas.`;
  }
  return MENSAJE_SIN_RESULTADOS;
}

// ============================================================================
// La tarjeta «A · Catálogo de moda» de la Grilla (Felipe 2026-11-02, docs/maquetas/productos-vidrio-2026-11/): bajo la foto, a la
// derecha de los puntos de color, el stock TENUE. Solo pesa si es poco («Quedan 8», ámbar) o nada («Sin stock», rojo): las mismas
// dos alertas de `alertaDeStock`, que miran la red y nunca a una descontinuada. Marca · proveedor y lo de la sede salieron de la
// tarjeta (están en la vista rápida) y quedan en el `title` del stock, una cosa por renglón.
// ============================================================================

export type TonoStockTarjeta = "tenue" | "poco" | "cero";

export type StockDeTarjeta = {
  /** «34 en stock» · «Quedan 8» · «Sin stock». */
  texto: string;
  tono: TonoStockTarjeta;
  /** El `title`: de quién es y quién lo trae, lo de la sede elegida y el resto. Renglones separados por «\n». */
  titulo: string;
};

/** Un lugar en la línea de la tarjeta: «Trujillo 3». `n` es lo que se puede vender ahí. */
type LugarDeStock = { lugar: string; n: number };

const CIUDAD_DE_SEDE: Partial<Record<ColorSede, string>> = { tru: "Trujillo", aqp: "Arequipa", lim: "Lima" };

/** La ciudad con todas sus letras: en producción las tiendas se llaman «Tienda TRU», «Tienda AQP» y «Tienda LIM», y Felipe pidió leer «Trujillo», «Arequipa» y «Lima». Reconoce la sigla con `colorDeSede`, la misma regla de Finanzas; una tienda de otra ciudad queda con su nombre. */
const lugarDeSede = (sede: string) => CIUDAD_DE_SEDE[colorDeSede({ nombre: sede })] ?? corta(sede);

/**
 * ¿Dónde está? La cuarta línea de la tarjeta, a la vista (Felipe 2026-11-05, «ya no me sale lo que está disponible en Trujillo o en
 * Arequipa», y «que especifique si es en Lima también»): el `title` no alcanza, porque en el celular no existe y con el mouse hay que
 * ir a buscarlo. La sede elegida arriba va primero aunque tenga 0 (es la respuesta a «¿la tengo aquí?»); después, TODA tienda que tenga,
 * de más a menos y siempre con su nombre (nunca «2 sedes más»), y al final el Taller, porque el total de la tarjeta también lo cuenta.
 * `null` si no se pudo leer lo de las sedes, o si no hay nada en ninguna parte (ya lo dice «Sin stock»).
 */
export function lugaresDeStock(existencias: ExistenciasProducto | null, sede: string, stockTotal: number): LugarDeStock[] | null {
  if (!existencias) return null;
  const otras = [...existencias.otras].sort((a, b) => b.disponible - a.disponible || a.sede.localeCompare(b.sede, "es"));
  if (stockTotal === 0 && existencias.aqui === 0 && otras.length === 0 && existencias.enTaller === 0) return null;
  const lugares: LugarDeStock[] = [{ lugar: lugarDeSede(sede) || "Aquí", n: existencias.aqui }];
  for (const o of otras) lugares.push({ lugar: lugarDeSede(o.sede), n: o.disponible });
  if (existencias.enTaller > 0) lugares.push({ lugar: "Taller", n: existencias.enTaller });
  return lugares;
}

/** «Marca · Proveedor», con lo que falta dicho con palabras (ADR-0283: un producto puede crearse sin los dos). */
function marcaYProveedor(marca: string | null, proveedor: string | null): string {
  if (!marca && !proveedor) return "Sin marca ni proveedor";
  return `${marca ?? "Sin marca"} · ${proveedor ?? "Sin proveedor"}`;
}

export function stockDeTarjeta(
  p: ProductoConStock & { marca: string | null; proveedor: string | null },
  {
    existencias,
    enSede,
    sede,
  }: {
    /** Lo de la sede por producto (`fn_existencias_productos`, ADR-0270); `null` si no se pudo leer. */
    existencias: ExistenciasProducto | null;
    /** Las unidades de la sede según `useStockEnSede` (el respaldo si `existencias` no llegó): `null` mientras lee. */
    enSede: number | null | "error";
    sede: string;
  }
): StockDeTarjeta {
  const alerta = alertaDeStock(p);
  const n = p.stockTotal.toLocaleString("es-PE");
  const texto = alerta === "sin_stock" ? "Sin stock" : alerta === "bajo" ? `Quedan ${n}` : `${n} en stock`;
  const tono: TonoStockTarjeta = alerta === "sin_stock" ? "cero" : alerta === "bajo" ? "poco" : "tenue";

  const donde = corta(sede) || "tu sede";
  const renglones = [marcaYProveedor(p.marca, p.proveedor)];
  if (existencias) {
    const lineas = lineasDeStock(existencias);
    renglones.push(`${existencias.aqui.toLocaleString("es-PE")} para vender en ${donde}`);
    const resto = [lineas.detalle, ...lineas.avisos].filter(Boolean).join(" · ");
    if (resto) renglones.push(resto);
  } else if (enSede === "error") {
    renglones.push(`No se pudo leer lo de ${donde}`);
  } else if (enSede !== null) {
    renglones.push(`${enSede.toLocaleString("es-PE")} en ${donde}`);
  }
  renglones.push("«En stock», «Quedan» y «Sin stock» cuentan todas las sedes y el Taller.");
  return { texto, tono, titulo: renglones.join("\n") };
}
