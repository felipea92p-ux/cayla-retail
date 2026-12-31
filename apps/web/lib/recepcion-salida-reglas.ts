// Llevar al stock ahora (ADR-0393, act. 2026-11-03): un modelo sale a la venta sin cerrar todo el envío. Lógica pura: qué se manda a la base, cuándo se ofrece
// el botón y a dónde llevan las acciones de después. Las reglas de verdad viven en `llevar_al_stock_ahora` y `corregir_salida`.

import { lineasEnUrl, MAX_VARIANTES_EN_URL } from "./existencias-prendas";

export const RPC_LLEVAR_AL_STOCK = "llevar_al_stock_ahora";
/** Lo mismo y, en la misma transacción, el precio de venta nuevo (migración `20261230221000`): si el stock no entra, el precio no cambia. */
export const RPC_LLEVAR_CON_PRECIO = "llevar_al_stock_con_precio";
export const RPC_CORREGIR_SALIDA = "corregir_salida";
export const RPC_SALIDAS_DEL_ENVIO = "fn_salidas_del_envio";

export type LineaDeSalida = { varianteId: string; cantidad: number; talla?: string | null; color?: string | null };

export type SalidaDelEnvio = { id: string; productoId: string; prenda: string; unidades: number; quien: string | null; creadoEn: string; lineas: LineaDeSalida[] };

export type ResultadoDeSalida = {
  salidaId: string;
  /** Todo lo que salió del conteo, con lo dañado. */
  unidades: number;
  /** De esas, las dañadas: van a la cuarentena de la sede, no al almacén. */
  danadas?: number;
  /** Lo que se puede vender, por variante: es lo que lleva etiqueta y lo que se baja al piso. Lo dañado no está. */
  lineas: LineaDeSalida[];
  repetido: boolean;
  /** Entró en varias tandas de un solo toque, una por cada costo distinto (`unirSalidas`): `salidaId` es la última. */
  tandas?: number;
};

const lineasDe = (v: unknown): LineaDeSalida[] =>
  Array.isArray(v)
    ? v.flatMap((l: { variante_id?: unknown; cantidad?: unknown; talla?: unknown; color?: unknown }) =>
        typeof l?.variante_id === "string" && Number(l.cantidad) > 0
          ? [{ varianteId: l.variante_id, cantidad: Number(l.cantidad), ...(typeof l.talla === "string" ? { talla: l.talla } : {}), ...(typeof l.color === "string" ? { color: l.color } : {}) }]
          : [],
      )
    : [];

export function leerSalidas(data: unknown): SalidaDelEnvio[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((s: Record<string, unknown>) =>
    typeof s?.id === "string" && typeof s.prenda === "string" && Number(s.unidades) > 0
      ? [{ id: s.id, productoId: String(s.producto_id), prenda: s.prenda, unidades: Number(s.unidades), quien: typeof s.quien === "string" ? s.quien : null, creadoEn: String(s.creado_en), lineas: lineasDe(s.lineas) }]
      : [],
  );
}

export function leerResultadoDeSalida(data: unknown): ResultadoDeSalida | null {
  const d = data as Record<string, unknown> | null;
  if (!d || typeof d.salida_id !== "string" || !(Number(d.unidades) > 0)) return null;
  const crudas: Record<string, unknown>[] = Array.isArray(d.lineas) ? d.lineas : [];
  const danadasDe = (l: Record<string, unknown>) => Math.max(0, Number(l?.danadas) || 0);
  const danadas = crudas.reduce((a, l) => a + danadasDe(l), 0);
  const lineas = lineasDe(crudas.map((l) => ({ ...l, cantidad: Number(l?.cantidad) - danadasDe(l) })));
  return { salidaId: d.salida_id, unidades: Number(d.unidades), ...(danadas > 0 ? { danadas } : {}), lineas, repetido: d.repetido === true };
}

/** Cuántas salen, o por qué todavía no se ofrece. Lo que se reparte de más o mal escrito no sale: se corrige antes. */
export function loQueSale(s: { contado: number; invalidas: number; danadasInvalidas: number; danadasDeMas: readonly string[] }, contadas: number, faltaArreglo: boolean): number {
  if (s.invalidas > 0 || s.danadasInvalidas > 0 || s.danadasDeMas.length > 0 || faltaArreglo) return 0;
  if (s.contado <= 0 || s.contado > contadas) return 0;
  return s.contado;
}

export type ArgsLlevarAlStock = {
  p_despacho_id: string;
  p_despacho_item_id: string | null;
  p_extra_posicion: number | null;
  p_version_conteo: number;
  p_producto_id: string;
  p_variantes: { variante_id: string; cantidad: number; danadas: number; danada_solucion: string | null }[];
  p_costo: number | null;
  p_confirma: boolean;
  p_token: string;
};

/** Lo que esa llamada suma a la de siempre: el precio de cada combinación y para quién vale. */
export type ArgsLlevarConPrecio = ArgsLlevarAlStock & { p_precios: Readonly<Record<string, number>>; p_alcance: "todas" | "sede" };

/** ¿Lo rechazó la parte del precio? Todas sus pistas empiezan por `precio_`; las del stock, por `recepcion_`, `salida_`, `conteo_` o `envio_`. */
export const esRechazoDelPrecio = (error: { hint?: string | null } | null | undefined): boolean => typeof error?.hint === "string" && error.hint.startsWith("precio_");

/**
 * Con qué precio viajó un intento: si se repite con la misma marca y ya había entrado, la base no vuelve a tocar el precio. Sirve para saber si lo
 * que quedó guardado es lo que hoy está escrito.
 */
export const firmaDePrecios = (precios: Readonly<Record<string, number>>, alcance: "todas" | "sede"): string =>
  `${alcance}|${Object.keys(precios).sort().map((k) => `${k}=${precios[k]}`).join(",")}`;

export function argsLlevarAlStock(p: {
  despachoId: string;
  despachoItemId: string | null;
  extraPosicion: number | null;
  versionConteo: number;
  productoId: string;
  variantes: readonly { varianteId: string; cantidad: number; danadas: number; solucion: string | null }[];
  costo: number | null;
  confirma: boolean;
  token: string;
}): ArgsLlevarAlStock {
  return {
    p_despacho_id: p.despachoId,
    p_despacho_item_id: p.despachoItemId,
    p_extra_posicion: p.despachoItemId ? null : p.extraPosicion,
    p_version_conteo: p.versionConteo,
    p_producto_id: p.productoId,
    p_variantes: p.variantes.map((v) => ({ variante_id: v.varianteId, cantidad: v.cantidad, danadas: v.danadas, danada_solucion: v.danadas > 0 ? v.solucion : null })),
    p_costo: p.costo,
    p_confirma: p.confirma,
    p_token: p.token,
  };
}

/**
 * Las etiquetas de esa tanda y nada más: las del lote entero repetirían lo que salió antes. `envioId` hace que «Volver» de Etiquetas regrese a
 * ESE envío y no a Existencias (Felipe 2026-11-12: imprimía, volvía con la flecha y caía en Existencias, fuera de lo que estaba contando).
 */
export const urlEtiquetasDeLaTanda = (lineas: readonly LineaDeSalida[], envioId: string): string =>
  `/etiquetas-de-precio?unidades=${lineasEnUrl([...lineas])}&envio=${encodeURIComponent(envioId)}`;

/** De dónde la hoja «ya están en el stock» trae las etiquetas de su tanda para imprimirlas ahí mismo (tarea 6 de Recibir, 2026-11-14): la MISMA
 *  lectura de la pantalla de Etiquetas, pedida por GET (no abre el loader). */
export const urlApiEtiquetasDeLaTanda = (lineas: readonly LineaDeSalida[]): string => `/api/etiquetas-de-precio/tanda?unidades=${lineasEnUrl([...lineas])}`;

/** Lo que dice el botón que imprime la tanda. `listas`: cuántas etiquetas hay de verdad (una prenda sin código no lleva); mientras se preparan
 *  (`null`), las unidades que entraron. Con cero, lo dice: no hay nada que mandar a la impresora. */
export function textoDeImprimirTanda(unidades: number, listas: number | null, enElAlmacen = false): string {
  const n = listas ?? unidades;
  if (n <= 0) return "Nada que imprimir";
  // Desde el celular van a la Brother del almacén (`lib/etiquetas-en-el-almacen.ts`, 2026-12-21): el botón dice dónde salen.
  if (enElAlmacen) return n === 1 ? "Imprimir la etiqueta en el almacén" : `Imprimir ${n.toLocaleString("es-PE")} en el almacén`;
  return n === 1 ? "Imprimir la etiqueta" : `Imprimir ${n.toLocaleString("es-PE")} etiquetas`;
}

/** Bajar al piso lo de esa tanda; con `envioId`, su flecha vuelve al envío (como Etiquetas). */
export const urlBajarDeLaTanda = (lineas: readonly LineaDeSalida[], envioId: string): string => {
  const parametros = [lineas.length > 0 && lineas.length <= MAX_VARIANTES_EN_URL ? `lineas=${lineasEnUrl([...lineas])}` : null, `envio=${encodeURIComponent(envioId)}`];
  return `/inventario/bajar?${parametros.filter(Boolean).join("&")}`;
};

/** Lo último que salió de esa prenda y sigue vigente: es lo que se corrige. */
export const ultimaSalidaDe = (salidas: readonly SalidaDelEnvio[], prenda: string): SalidaDelEnvio | null =>
  [...salidas].reverse().find((s) => s.prenda.trim().toLocaleLowerCase("es") === prenda.trim().toLocaleLowerCase("es")) ?? null;

export const RPC_ENVIOS_A_MEDIAS = "fn_envios_a_medias";

/** A los 3 días, un envío a medias se resalta y también le aparece al líder. */
export const DIAS_PARA_RESALTAR = 3;

export type EnvioAMedias = { id: string; numero: string; sede: string; enStock: number; contadas: number; desde: string };

export function leerEnviosAMedias(data: unknown): EnvioAMedias[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((e: Record<string, unknown>) =>
    typeof e?.id === "string" && typeof e.numero === "string" && typeof e.desde === "string"
      ? [{ id: e.id, numero: e.numero, sede: String(e.sede ?? ""), enStock: Number(e.en_stock) || 0, contadas: Number(e.contadas) || 0, desde: e.desde }]
      : [],
  );
}

/**
 * Lo que ya entró al stock de un envío que se sigue recibiendo, bajo sus prendas en «Envíos por recibir» (Felipe 2026-11-12: ENV-000021 salía
 * arriba con «43 prendas» y abajo, en «Terminados», con lo ya contado, y parecía repetido). Corto: la columna de prendas mide 5 rem.
 * `null` si todavía no entró nada.
 */
export function textoYaEnStock(enStock: number, total: number): string | null {
  if (!(enStock > 0)) return null;
  if (total > 0 && enStock >= total) return "todas en stock";
  return `${enStock.toLocaleString("es-PE")} en stock`;
}

export const diasAMedias = (desde: string, ahora: number = Date.now()): number => Math.max(0, Math.floor((ahora - new Date(desde).getTime()) / 86_400_000));

/**
 * «ENV-000012: 12 de 70 ya en stock · se sigue recibiendo, desde hace 3 días». A los 3 días el líder también ve los envíos de OTRAS sedes: entonces
 * se nombra la sede («ENV-000012 · va a Tienda Arequipa: …»), o quien estaba en Trujillo tocaba el aviso y llegaba a «Este envío va a Arequipa»
 * (auditoría 2026-11-12). `sedeActual`: el nombre de la sede de la cabecera (`ubicaciones.nombre`, el mismo que manda la base).
 */
export function textoDeEnvioAMedias(e: EnvioAMedias, ahora: number = Date.now(), sedeActual: string | null = null): string {
  const dias = diasAMedias(e.desde, ahora);
  const otraSede = !!e.sede.trim() && !!sedeActual && e.sede.trim().toLowerCase() !== sedeActual.trim().toLowerCase();
  return `${e.numero}${otraSede ? ` · va a ${e.sede.trim()}` : ""}: ${e.enStock.toLocaleString("es-PE")} de ${e.contadas.toLocaleString("es-PE")} ya en stock · se sigue recibiendo${dias > 0 ? `, desde hace ${dias === 1 ? "1 día" : `${dias} días`}` : ""}`;
}
