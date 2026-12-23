// Recibir contando primero (ADR-0393, la cara A): la lógica pura del conteo de un envío. Sin React ni red: se importa desde el servidor y
// desde el cliente, y se prueba sola (`recepcion-conteo-reglas.test.ts`).
//
//   PROMETE: leer lo que contestan `fn_envio_conteos`, `guardar_conteo_envio`, `cerrar_conteo_envio`, `resolver_pendiente_envio`,
//   `reabrir_envio`, `abrir_envio_sin_aviso` y `fn_recepcion_pendientes` sin confiar en su forma (la web puede publicarse antes que la
//   migración: lo que falta toma un valor neutro); llevar el borrador de «¿Qué blusas son?» (prendas conocidas con o sin tallas, nuevas por
//   cantidad) y armar lo que guarda cada línea; decir qué le falta al cierre con las MISMAS reglas que `cerrar_conteo_envio` (de aquí sale la
//   guía de foco); armar `p_lineas`; y los textos de lo que quedó («12 en el stock · 8 para después»).
//   NO HACE: no habla con la base ni decide permisos (el módulo Recibir, la sede, quién compró y quién ve el dinero los decide la función).
//
// El vocabulario (ADR-0393): ENVÍO es lo que se cuenta y se cierra; PENDIENTE es lo contado que todavía no está en el stock —sin separar
// (no se sabe qué prendas son), detalle (se sabe la prenda, faltan tallas y colores) o crear (es nueva)—.

import { montosConfirmados } from "./referencia-de-costo";
import { leerCantidad } from "./alta-producto";
import { diaLima, diasEntreFechas, hoyLima } from "./fechas-lima";
import { sinBlancosDeMiles } from "./numero-escrito";
import { esFalloDeRed, traducirError } from "./error-escritura";
import type { CampoDeGuia } from "./guia-campos";
import { leerNumero, aTexto } from "./orden-compra-alta";
import {
  CAUSAS_FALTANTE,
  CAUSAS_SOBRANTE,
  OPCION_OTRO,
  OPCION_OTRO_FALTANTE,
  VALOR_OTRO,
  type CausaFaltante,
  type CausaSobrante,
  type Conteo,
  type DetalleEnvio,
  type DiferenciaEnvio,
  type LineaEnvio,
  type PrendaRecepcion,
  type RecibidoEnvio,
  type SolucionDanada,
  mensajeDeLaRecepcion,
} from "./recepcion-envio-reglas";
import { opcionReposicion, type PrendaDebida } from "./nos-debe-reglas";
import { ordenTalla } from "./catalogo-grupos";
import { listaDicha } from "./lista-dicha";

// ---------------------------------------------------------------------------------------------------------------------------------
// Nombres de la base
// ---------------------------------------------------------------------------------------------------------------------------------

/** Lecturas (empiezan con `fn_`: el loader no bloquea mientras se buscan, `espera-reglas.ts`). */
export const RPC_CONTEOS_ENVIO = "fn_envio_conteos";
export const RPC_PENDIENTES_SEDE = "fn_recepcion_pendientes";
/** Escrituras. `guardar_conteo_envio` se llama con `x-espera: no`: contar una línea no tapa la pantalla. */
export const RPC_GUARDAR_CONTEO = "guardar_conteo_envio";
export const RPC_CERRAR_CONTEO = "cerrar_conteo_envio";
/** El costo que se escribe al crear una prenda queda en el envío, no en el aparato (ADR-0737, `20261207224000`). También con `x-espera: no`. */
export const RPC_ANOTAR_COSTO = "anotar_costo_al_recibir";
/** Cambiar el precio de venta de una prenda de este envío, desde la recepción (20261024225000). */
export const RPC_PRECIO_RECEPCION = "cambiar_precio_en_recepcion";
/** ¿Se podría guardar este precio?, con el motivo si no: la misma regla que `cambiar_precio_en_recepcion`, sin guardar nada (`20261026180000`). Lectura. */
export const RPC_VALIDAR_PRECIO = "validar_precio_en_recepcion";
/** El precio de varias combinaciones (color y talla) de una prenda del envío, todo o nada (20261028234000). */
export const RPC_PRECIOS_RECEPCION = "cambiar_precios_en_recepcion";
export const RPC_VALIDAR_PRECIOS = "validar_precios_en_recepcion";
export const RPC_RESOLVER_PENDIENTE = "resolver_pendiente_envio";
/** «Crear ahora» deja la prenda creada en «Para después» (ADR-0393, 2026-10-26; migración `20261026163000`). */
export const RPC_LIGAR_PRENDA = "ligar_prenda_a_pendiente";
/** Felipe 2026-11-06 y 2026-11-07: lo contado como nuevo en una categoría o una marca que no era pasa a la suya, con el envío cerrado. */
export const RPC_CAMBIAR_LINEA = "cambiar_linea_de_pendiente";
export const RPC_CORREGIR_LINEA_AL_CONTAR = "corregir_linea_al_contar";
/** Las tallas y colores que nacieron al recibir este envío y todavía se pueden quitar (Felipe 2026-11-07). Solo lectura. */
export const RPC_COMBINACIONES_QUITABLES = "fn_combinaciones_quitables";
/** Archiva lo agregado por error al recibir: solo lo que nació en este envío y nadie usó (`quitar_combinaciones_al_recibir`). */
export const RPC_QUITAR_COMBINACIONES = "quitar_combinaciones_al_recibir";

/** Los ids de las combinaciones que se pueden quitar (`fn_combinaciones_quitables`). Sin respuesta, ninguna: la pantalla simplemente no ofrece la ×. */
export function leerQuitables(data: unknown): Set<string> {
  const ids = new Set<string>();
  for (const f of Array.isArray(data) ? data : []) {
    const id = f && typeof f === "object" ? (f as Record<string, unknown>).variante_id : null;
    if (typeof id === "string") ids.add(id);
  }
  return ids;
}

/**
 * Qué color (fila) y qué talla (columna) de una prenda se puede quitar entero: todas sus combinaciones nacieron en este envío y se pueden quitar, y a la
 * prenda le queda al menos otra combinación. La clave es la de la matriz: el código del color o el id de la talla («» = sin color / talla única).
 * Lo que la prenda ya tenía no lleva la × (Felipe 2026-11-07: «solo los colores que agregué se deberían quitar, al igual que las tallas»).
 */
export function ejesQuitables(
  prenda: Pick<PrendaRecepcion, "variantes">,
  quitables: ReadonlySet<string>,
): { colores: Map<string, string[]>; tallas: Map<string, string[]> } {
  const porColor = new Map<string, string[]>();
  const porTalla = new Map<string, string[]>();
  for (const v of prenda.variantes) {
    porColor.set(v.colorCodigo ?? "", [...(porColor.get(v.colorCodigo ?? "") ?? []), v.id]);
    porTalla.set(v.tallaId ?? "", [...(porTalla.get(v.tallaId ?? "") ?? []), v.id]);
  }
  const total = prenda.variantes.length;
  const filtrar = (m: Map<string, string[]>) => new Map([...m].filter(([, ids]) => ids.length < total && ids.every((id) => quitables.has(id))));
  return { colores: filtrar(porColor), tallas: filtrar(porTalla) };
}
export const RPC_REABRIR_ENVIO = "reabrir_envio";
/** ADR-0605: cancelar la recepción de un envío sin aviso (abierto → anulado, con su motivo). */
export const RPC_CANCELAR_RECEPCION = "cancelar_recepcion_envio";
export const RPC_COSTOS_DE_HOY = "fn_costos_de_hoy";
export const RPC_CORREGIR_PROVEEDOR = "corregir_proveedor_envio";
export const RPC_SIN_AVISO = "abrir_envio_sin_aviso";
/** Felipe 2026-10-14: el proveedor de un envío sin aviso que se abrió sin saberlo. */
export const RPC_PONER_PROVEEDOR = "poner_proveedor_envio";
/** Felipe 2026-10-14: el número de guía se escribe o corrige al cerrar (`20261014205000`). */
export const RPC_CORREGIR_GUIA = "corregir_guia_envio";
/** Felipe 2026-10-27: la foto de un papel de la compra que llegó sin ella, desde «Los papeles de la compra» (`20261027210000`). Solo agrega. */
export const RPC_FOTO_PAPEL = "agregar_foto_papel";

export const TOPES_CONTEO = { contadas: 99999, descripcionNueva: 200, nota: 300, notaEnvio: 500, motivo: 300, guia: 40 } as const;

/** Pistas que la pantalla trata distinto del mensaje de la base (que ya viene en palabras de tienda). */
export const HINT_CONTEO_CAMBIADO = "conteo_cambiado";

// ---------------------------------------------------------------------------------------------------------------------------------
// Lectores tolerantes
// ---------------------------------------------------------------------------------------------------------------------------------

const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const cifra = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const entero = (v: unknown): number => Math.max(0, Math.trunc(cifra(v) ?? 0));
const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const booleano = (v: unknown): boolean | null => (v === true || v === "true" ? true : v === false || v === "false" ? false : null);

export type Persona = { id: string; nombre: string | null };
function persona(v: unknown): Persona | null {
  const r = objeto(v);
  const id = r ? texto(r.id) : null;
  return id ? { id, nombre: r ? texto(r.nombre) : null } : null;
}
function idNombre(v: unknown): { id: string; nombre: string } | null {
  const r = objeto(v);
  const id = r ? texto(r.id) : null;
  const nombre = r ? texto(r.nombre) : null;
  return id && nombre ? { id, nombre } : null;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Lo separado: el borrador de «¿Qué blusas son?»
// ---------------------------------------------------------------------------------------------------------------------------------

/** Una talla y color de una prenda separada, con lo que llegó y cuántas de esas vinieron dañadas. */
export type VarianteSeparada = {
  varianteId: string;
  cantidad: number;
  danadas: number;
  solucion: SolucionDanada | null;
  /** Lo que la base dice de la variante (para mostrarla): talla, color y su código. */
  talla: string | null;
  color: string | null;
  codigo: string | null;
};

/** Una prenda conocida: cuántas eran y, si se detallaron, sus tallas y colores (con eso entran al stock al cerrar). */
export type PrendaSeparada = {
  productoId: string;
  nombre: string | null;
  codigo: string | null;
  cantidad: number;
  variantes: VarianteSeparada[] | null;
};

/** Lo nuevo: solo cuántas (decisión 8); describirlas es parte del pendiente «crear». */
export type NuevaSeparada = {
  cantidad: number;
  /** El nombre con que se anotó; null = «llegaron N y aún no sé cuáles». Con nombre puede estar en 0: es un modelo que todavía no se cuenta. */
  descripcion: string | null;
  /** Lo que describe al modelo, para no confundirlo con otro parecido (opcional). */
  nota?: string | null;
  /** Su nombre es provisional («Blusa 1»): no se cierra el envío hasta cambiarlo (`recepcion_modelo_sin_nombre`). */
  porDefecto?: boolean;
};

export type Separado = { prendas: PrendaSeparada[]; nuevas: NuevaSeparada[] };

export const SEPARADO_VACIO: Separado = { prendas: [], nuevas: [] };

function leerVarianteSeparada(v: unknown): VarianteSeparada | null {
  const r = objeto(v);
  const varianteId = r ? texto(r.variante_id) : null;
  if (!r || !varianteId) return null;
  const sol = texto(r.danada_solucion) ?? texto(r.solucion);
  return {
    varianteId,
    cantidad: entero(r.cantidad),
    danadas: entero(r.danadas),
    solucion: sol === "pendiente" || sol === "sin_solucion" ? sol : null,
    talla: texto(r.talla),
    color: texto(r.color),
    codigo: texto(r.codigo),
  };
}

export function leerSeparado(v: unknown): Separado {
  const r = objeto(v);
  if (!r) return SEPARADO_VACIO;
  const prendas = lista(r.prendas)
    .map((p): PrendaSeparada | null => {
      const o = objeto(p);
      const productoId = o ? texto(o.producto_id) : null;
      if (!o || !productoId) return null;
      const vars = Array.isArray(o.variantes) ? o.variantes.map(leerVarianteSeparada).filter((x): x is VarianteSeparada => x !== null) : null;
      return { productoId, nombre: texto(o.nombre), codigo: texto(o.codigo), cantidad: entero(o.cantidad), variantes: vars };
    })
    .filter((p): p is PrendaSeparada => p !== null);
  const nuevas = lista(r.nuevas)
    .map((n): NuevaSeparada | null => {
      const o = objeto(n);
      if (!o) return null;
      const cantidad = entero(o.cantidad);
      const descripcion = texto(o.descripcion);
      // En 0 solo existe un modelo con nombre.
      if (cantidad <= 0 && !descripcion) return null;
      return { cantidad, descripcion, ...(texto(o.nota) ? { nota: texto(o.nota) } : {}), ...(o.por_defecto === true ? { porDefecto: true } : {}) };
    })
    .filter((n): n is NuevaSeparada => n !== null);
  return { prendas, nuevas };
}

/** Cuántas se separaron (prendas conocidas + nuevas). */
export const totalSeparado = (s: Separado): number => s.prendas.reduce((a, p) => a + p.cantidad, 0) + s.nuevas.reduce((a, n) => a + n.cantidad, 0);

/** Cuántas de lo separado ya tienen tallas y colores (entran al stock al cerrar). */
export const detalladas = (s: Separado): number => s.prendas.filter((p) => p.variantes !== null).reduce((a, p) => a + p.cantidad, 0);

/** Lo separado en la forma que guarda la base (`p_separado`): sin los nombres, con las tallas en 0 fuera. */
export function separadoParaBase(s: Separado): {
  prendas: { producto_id: string; cantidad: number; variantes: { variante_id: string; cantidad: number; danadas: number; danada_solucion: SolucionDanada | null }[] | null }[];
  nuevas: { cantidad: number; descripcion: string | null; nota?: string; por_defecto?: true }[];
} {
  return {
    prendas: s.prendas
      .map((p) => ({
        producto_id: p.productoId,
        cantidad: p.cantidad,
        variantes:
          p.variantes === null
            ? null
            : p.variantes
                .filter((v) => v.cantidad > 0)
                .map((v) => ({ variante_id: v.varianteId, cantidad: v.cantidad, danadas: v.danadas, danada_solucion: v.danadas > 0 ? v.solucion : null })),
      })),
    // En 0 solo se guarda un modelo con nombre (`fn_envio_leer_separado`).
    nuevas: s.nuevas
      .filter((n) => n.cantidad > 0 || n.descripcion?.trim())
      .map((n) => ({
        cantidad: n.cantidad,
        descripcion: n.descripcion?.trim() || null,
        ...(n.nota?.trim() ? { nota: n.nota.trim() } : {}),
        ...(n.porDefecto ? { por_defecto: true as const } : {}),
      })),
  };
}

/** Un modelo más para contar aparte, en 0 (el «+» de la categoría). Con su nombre ya en la lista, no se repite. */
export function agregarModeloEnCero(s: Separado, m: { nombre: string; nota?: string | null; porDefecto?: boolean }): Separado {
  const nombre = limpiarDescripcion(m.nombre);
  const clave = nombre.toLocaleLowerCase("es");
  if (!nombre || s.nuevas.some((n) => n.descripcion?.toLocaleLowerCase("es") === clave)) return s;
  const nota = m.nota?.trim();
  return { ...s, nuevas: [...s.nuevas, { cantidad: 0, descripcion: nombre, ...(nota ? { nota } : {}), ...(m.porDefecto ? { porDefecto: true } : {}) }] };
}

/** Ponerle su nombre a un modelo agregado al contar, o cambiárselo. Lo contado no cambia, y deja de ser un nombre por defecto. */
export function renombrarModelo(s: Separado, nombre: string, cambio: { nombre: string; nota: string | null }): Separado {
  const clave = nombre.toLocaleLowerCase("es");
  const nota = cambio.nota?.trim();
  return {
    ...s,
    nuevas: s.nuevas.map((n) =>
      n.descripcion?.toLocaleLowerCase("es") === clave ? { cantidad: n.cantidad, descripcion: limpiarDescripcion(cambio.nombre), ...(nota ? { nota } : {}) } : n,
    ),
  };
}

/**
 * Las líneas como las ve Cerrar: sin los modelos que quedaron en 0, que no se guardan (la base hace lo mismo, `fn_envio_sin_ceros`). Lo de fuera de la guía que se queda sin nada desaparece.
 */
export function lineasSinModelosEnCero<T extends Pick<LineaParaContar, "conteo">>(lineas: readonly T[]): T[] {
  return lineas.map((l) =>
    l.conteo
      ? { ...l, conteo: { ...l.conteo, separado: { prendas: l.conteo.separado.prendas.filter((p) => p.cantidad > 0), nuevas: l.conteo.separado.nuevas.filter((n) => n.cantidad > 0) } } }
      : l,
  );
}

/** Lo que quien cuenta agregó y dejó en 0: al cerrar se avisa y se descarta (Felipe 2026-11-03). */
export function modelosEnCeroDe(lineas: readonly Pick<LineaParaContar, "conteo">[]): string[] {
  return lineas.flatMap((l) => {
    const s = l.conteo?.separado;
    if (!s) return [];
    return [...s.prendas.filter((p) => p.cantidad <= 0).map((p) => p.nombre ?? p.codigo ?? "Prenda"), ...s.nuevas.filter((n) => n.cantidad <= 0 && n.descripcion).map((n) => n.descripcion as string)];
  });
}

/** «Blusa 2 quedó en 0: no se guarda.» */
export const textoModelosEnCero = (nombres: readonly string[]): string =>
  `${listaDicha(nombres)} ${nombres.length === 1 ? "quedó en 0: no se guarda." : "quedaron en 0: no se guardan."}`;

/** El tacho: el modelo sale de lo separado, con lo que se había contado de él. */
export function quitarModelo(s: Separado, m: { productoId: string | null; nombre: string }): Separado {
  if (m.productoId) return quitarPrenda(s, m.productoId);
  const clave = m.nombre.toLocaleLowerCase("es");
  return { ...s, nuevas: s.nuevas.filter((n) => n.descripcion?.toLocaleLowerCase("es") !== clave) };
}

/** «Deshacer» del tacho: vuelve SOLO ese modelo, sobre lo que hay ahora. Si se restaurara todo lo de antes, revivirían los que se quitaron después. */
export function devolverModelo(s: Separado, antes: Separado, m: { productoId: string | null; nombre: string }): Separado {
  const clave = m.nombre.toLocaleLowerCase("es");
  const prenda = m.productoId ? antes.prendas.find((p) => p.productoId === m.productoId) : undefined;
  const nueva = m.productoId ? undefined : antes.nuevas.find((n) => n.descripcion?.toLocaleLowerCase("es") === clave);
  if (prenda && !s.prendas.some((p) => p.productoId === prenda.productoId)) return { ...s, prendas: [...s.prendas, prenda] };
  if (nueva && !s.nuevas.some((n) => n.descripcion?.toLocaleLowerCase("es") === clave)) return { ...s, nuevas: [...s.nuevas, nueva] };
  return s;
}

/** Una prenda del catálogo para contar aparte, en 0. Si ya estaba, queda como está. */
export function agregarPrendaEnCero(s: Separado, p: { productoId: string; nombre: string | null; codigo: string | null }): Separado {
  if (s.prendas.some((x) => x.productoId === p.productoId)) return s;
  return { ...s, prendas: [...s.prendas, { ...p, cantidad: 0, variantes: null }] };
}

/** Una prenda conocida más (si ya estaba, suma una). */
export function sumarPrenda(s: Separado, p: { productoId: string; nombre: string | null; codigo: string | null }, n = 1): Separado {
  const ya = s.prendas.find((x) => x.productoId === p.productoId);
  if (ya) return cambiarCantidadPrenda(s, p.productoId, ya.cantidad + n);
  return { ...s, prendas: [...s.prendas, { productoId: p.productoId, nombre: p.nombre, codigo: p.codigo, cantidad: Math.max(1, n), variantes: null }] };
}

/** Cambia cuántas eran de una prenda. En 0 se quita. Si estaba detallada y el número ya no coincide, el detalle se suelta (vuelve a «sin tallas»). */
export function cambiarCantidadPrenda(s: Separado, productoId: string, cantidad: number): Separado {
  const n = Math.max(0, Math.min(TOPES_CONTEO.contadas, Math.trunc(cantidad)));
  if (n === 0) return quitarPrenda(s, productoId);
  return {
    ...s,
    prendas: s.prendas.map((p) =>
      p.productoId !== productoId ? p : { ...p, cantidad: n, variantes: p.variantes && sumaVariantes(p.variantes) === n ? p.variantes : null },
    ),
  };
}

export const quitarPrenda = (s: Separado, productoId: string): Separado => ({ ...s, prendas: s.prendas.filter((p) => p.productoId !== productoId) });

const sumaVariantes = (vs: readonly VarianteSeparada[]): number => vs.reduce((a, v) => a + v.cantidad, 0);

/** Las tallas y colores de una prenda separada (la matriz): su cantidad pasa a ser la suma (perdonar antes que preguntar, ley 7). Sin nada,
 *  vuelve a «sin tallas». */
export function detallarPrenda(s: Separado, productoId: string, variantes: readonly VarianteSeparada[]): Separado {
  const vs = variantes.filter((v) => v.cantidad > 0).map((v) => ({ ...v, danadas: Math.min(v.danadas, v.cantidad) }));
  return {
    ...s,
    prendas: s.prendas.map((p) => (p.productoId !== productoId ? p : vs.length ? { ...p, cantidad: sumaVariantes(vs), variantes: vs } : { ...p, variantes: null })),
  };
}

/**
 * Las tallas y colores de una prenda separada, desde la hoja de tallas. Si al detallar se vio que era OTRA prenda («Cambiar», o la que se
 * creó con «Es nueva»), la fila pasa a ser la nueva; si esa ya estaba separada, se juntan (una prenda va una sola vez, como pide la base).
 */
export function ponerTallas(
  s: Separado,
  productoIdOriginal: string,
  prenda: { productoId: string; nombre: string | null; codigo: string | null },
  variantes: readonly VarianteSeparada[],
): Separado {
  const vs = variantes.filter((v) => v.cantidad > 0);
  if (prenda.productoId === productoIdOriginal) return detallarPrenda(s, productoIdOriginal, vs);
  const sinLaOriginal = quitarPrenda(s, productoIdOriginal);
  const ya = sinLaOriginal.prendas.find((p) => p.productoId === prenda.productoId);
  if (!ya) {
    return {
      ...sinLaOriginal,
      prendas: [...sinLaOriginal.prendas, { productoId: prenda.productoId, nombre: prenda.nombre, codigo: prenda.codigo, cantidad: sumaVariantes(vs), variantes: vs.length ? vs : null }],
    };
  }
  const juntas = new Map((ya.variantes ?? []).map((v) => [v.varianteId, { ...v }] as const));
  for (const v of vs) {
    const e = juntas.get(v.varianteId);
    juntas.set(v.varianteId, e ? { ...e, cantidad: e.cantidad + v.cantidad, danadas: e.danadas + v.danadas, solucion: e.solucion ?? v.solucion } : { ...v });
  }
  const todas = [...juntas.values()];
  return {
    ...sinLaOriginal,
    prendas: sinLaOriginal.prendas.map((p) =>
      p.productoId !== prenda.productoId ? p : ya.variantes ? { ...p, cantidad: sumaVariantes(todas), variantes: todas } : { ...p, cantidad: p.cantidad + sumaVariantes(vs), variantes: null },
    ),
  };
}

/** De la matriz contada (el texto de cada celda, como en la recepción de la fase 4) a las tallas y colores de la prenda separada. */
export function variantesDeConteo(c: Conteo, prenda: Pick<PrendaRecepcion, "variantes">): VarianteSeparada[] {
  const r: VarianteSeparada[] = [];
  for (const v of prenda.variantes) {
    const n = leerCantidad(c.cantidades[v.id] ?? "") ?? 0;
    if (n <= 0) continue;
    const d = c.conDanadas ? Math.min(n, leerCantidad(c.danadas[v.id] ?? "") ?? 0) : 0;
    r.push({ varianteId: v.id, cantidad: n, danadas: d, solucion: d > 0 ? c.arreglo : null, talla: v.talla, color: v.color, codigo: v.codigo });
  }
  return r;
}

/** Al revés: las tallas ya separadas como la matriz las muestra (para seguir corrigiéndolas). */
export function conteoDeVariantes(vs: readonly VarianteSeparada[] | null): Conteo {
  const cantidades: Record<string, string> = {};
  const danadas: Record<string, string> = {};
  let arreglo: SolucionDanada | null = null;
  for (const v of vs ?? []) {
    cantidades[v.varianteId] = String(v.cantidad);
    if (v.danadas > 0) {
      danadas[v.varianteId] = String(v.danadas);
      arreglo = arreglo ?? v.solucion;
    }
  }
  return { cantidades, danadas, conDanadas: Object.keys(danadas).length > 0, arreglo };
}

/** Lo que se escribe de una nueva, como se guarda: sin espacios de más y con el tope. Dos escrituras iguales dan la misma. */
const limpiarDescripcion = (d: string): string => d.trim().replace(/\s+/g, " ").slice(0, TOPES_CONTEO.descripcionNueva);

/** Cuántas nuevas sin describir (las que no tienen descripción se juntan en una sola fila «Nuevas»). */
export const nuevasSinDescribir = (s: Separado): number => s.nuevas.filter((n) => !n.descripcion).reduce((a, n) => a + n.cantidad, 0);

/** Pone cuántas nuevas sin describir hay (la fila «Nuevas, no están en el catálogo»). Las descritas no se tocan. */
export function cambiarNuevasSinDescribir(s: Separado, cantidad: number): Separado {
  const n = Math.max(0, Math.min(TOPES_CONTEO.contadas, Math.trunc(cantidad)));
  const descritas = s.nuevas.filter((x) => x.descripcion);
  return { ...s, nuevas: n > 0 ? [...descritas, { cantidad: n, descripcion: null }] : descritas };
}

/**
 * «Describir ahora» (maqueta A): de las nuevas sin describir, `cantidad` pasan a llevar lo que son («Blusa con lazo, rosada, S y M»).
 * Siguen siendo nuevas «por crear» (se crean después, en «Hacer ahora»), pero quien las crea ya sabe qué son. La misma descripción se
 * junta; no se describen más de las que hay sin describir.
 */
export function describirNuevas(s: Separado, descripcion: string, cantidad: number): Separado {
  const texto = limpiarDescripcion(descripcion);
  const sin = nuevasSinDescribir(s);
  const n = Math.min(sin, Math.max(0, Math.trunc(cantidad)));
  if (!texto || n === 0) return s;
  const clave = texto.toLocaleLowerCase("es");
  const ya = s.nuevas.some((x) => x.descripcion?.toLocaleLowerCase("es") === clave);
  const descritas = ya
    ? s.nuevas.filter((x) => x.descripcion).map((x) => (x.descripcion?.toLocaleLowerCase("es") === clave ? { ...x, cantidad: x.cantidad + n } : x))
    : [...s.nuevas.filter((x) => x.descripcion), { cantidad: n, descripcion: texto }];
  return cambiarNuevasSinDescribir({ ...s, nuevas: descritas }, sin - n);
}

/** Quita una descripción: esas nuevas vuelven a «sin describir» (no se pierden de lo contado). */
export function quitarNuevaDescrita(s: Separado, descripcion: string): Separado {
  const quitada = s.nuevas.find((x) => x.descripcion === descripcion);
  if (!quitada) return s;
  const sin = nuevasSinDescribir(s);
  return cambiarNuevasSinDescribir({ ...s, nuevas: s.nuevas.filter((x) => x.descripcion !== descripcion) }, sin + quitada.cantidad);
}

/** Cuántas son de una nueva ya descrita (al menos 1: para que sean 0, se quita). */
export function cambiarCantidadNuevaDescrita(s: Separado, descripcion: string, cantidad: number): Separado {
  const n = Math.max(1, Math.min(TOPES_CONTEO.contadas, Math.trunc(cantidad)));
  return { ...s, nuevas: s.nuevas.map((x) => (x.descripcion === descripcion ? { ...x, cantidad: n } : x)) };
}

/**
 * «Crear ahora» de una nueva ya descrita: la prenda ya existe en el catálogo, así que esas nuevas dejan de estar «por crear» y pasan a ser una
 * prenda conocida, todavía sin tallas ni colores (de ahí en adelante le toca «Tallas y colores ahora»). Cuántas eran se conserva: lo
 * contado no cambia ni se pierde. Si esa prenda ya estaba separada (se creó una que ya existía, «Usar esa prenda»), se juntan: una prenda va
 * una sola vez, como pide la base. Sin esa descripción en lo separado, no toca nada.
 */
export function prendaCreadaDeNueva(s: Separado, descripcion: string, prenda: { productoId: string; nombre: string | null; codigo: string | null }): Separado {
  const nueva = s.nuevas.find((x) => x.descripcion === descripcion);
  if (!nueva) return s;
  return sumarPrenda({ ...s, nuevas: s.nuevas.filter((x) => x !== nueva) }, prenda, nueva.cantidad);
}

/**
 * Lo que se guarda de una línea: si lo separado pasa de lo contado, el número sube (perdonar antes que preguntar, ley 7 de /formidable): la
 * pantalla lo dice («Separaste más de lo que contaste: el conteo pasa a 12»). En un envío reabierto lo contado no baja de lo que ya entró.
 */
export function contadasParaGuardar(contadas: number, s: Separado, enStock = 0): { contadas: number; subio: boolean } {
  const base = Math.max(0, Math.min(TOPES_CONTEO.contadas, Math.trunc(contadas)));
  const minimo = enStock + totalSeparado(s);
  return base >= minimo ? { contadas: base, subio: false } : { contadas: minimo, subio: true };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Lo contado de un envío (`fn_envio_conteos`)
// ---------------------------------------------------------------------------------------------------------------------------------

export type PendienteDeLinea = {
  id: string;
  tipo: "detalle" | "crear";
  cantidad: number;
  /** Lo que todavía no entró de él. */
  quedan: number;
  producto: { id: string; nombre: string | null; codigo: string | null } | null;
  descripcion: string | null;
  estado: "pendiente" | "resuelto" | "anulado";
  anotadoPor: Persona | null;
  anotadoEn: string | null;
};

export type ConteoDeLinea = {
  /** La línea del envío; null si es algo que no estaba en la guía (`extraPosicion`). */
  despachoItemId: string | null;
  extraPosicion: number | null;
  /** Solo lo de fuera de la guía trae de quién, qué categoría y qué marca (una línea lo saca de su orden). */
  proveedor: { id: string; nombre: string } | null;
  categoria: { id: string; nombre: string; prefijo: string | null; familia: string | null } | null;
  marca: { id: string; nombre: string } | null;
  contadas: number;
  separado: Separado;
  costoUnitario: number | null;
  /** ADR-0519: el costo propio de las prendas separadas de esta línea que no cuestan lo que la línea ({producto: costo}); las demás, el de la línea. */
  costosPrendas: Readonly<Record<string, number>>;
  /** Lo de esta línea que YA entró al stock y a qué costo (`en_stock_costo`, 2026-11-08); `null` con la base de antes. */
  costoEnStock?: CostoEnStock | null;
  version: number;
  contadoPor: Persona | null;
  contadoEn: string | null;
  enStock: number;
  /** Con el envío cerrado: lo que nadie dijo qué es. Abierto: lo contado que el borrador no separó. */
  sinSeparar: number;
  pendientes: PendienteDeLinea[];
  /** Los nombres de las prendas que ya entraron al stock por esta línea (de los recibidos del envío): unen la fila anotada por nombre con la prenda creada con otro. */
  prendasEnStock?: string[];
};

/** A qué costo entró lo que ya está en el stock: cuántas con costo y sin él, cuánto suman y entre qué costos. */
export type CostoEnStock = { conCosto: number; sinCosto: number; monto: number; minimo: number | null; maximo: number | null };

/** Lee `en_stock_costo` del conteo. `null` si la base todavía no lo manda. */
export function leerCostoEnStock(v: unknown): CostoEnStock | null {
  const o = objeto(v);
  if (!o) return null;
  return { conCosto: entero(o.con_costo), sinCosto: entero(o.sin_costo), monto: cifra(o.monto) ?? 0, minimo: cifra(o.minimo), maximo: cifra(o.maximo) };
}

/** Suma lo ya entrado de varias líneas (la categoría vista como una sola en el cierre). `null` si ninguna lo trae. */
export function sumarCostoEnStock(cs: readonly (CostoEnStock | null | undefined)[]): CostoEnStock | null {
  const hay = cs.filter((c): c is CostoEnStock => !!c);
  if (hay.length === 0) return null;
  const minimos = hay.map((c) => c.minimo).filter((n): n is number => n != null);
  const maximos = hay.map((c) => c.maximo).filter((n): n is number => n != null);
  return {
    conCosto: hay.reduce((a, c) => a + c.conCosto, 0),
    sinCosto: hay.reduce((a, c) => a + c.sinCosto, 0),
    monto: Math.round(hay.reduce((a, c) => a + c.monto, 0) * 100) / 100,
    minimo: minimos.length ? Math.min(...minimos) : null,
    maximo: maximos.length ? Math.max(...maximos) : null,
  };
}

/**
 * Las filas de costo de lo que ya entró al stock (para `costoDelGrupo`): lo que entró con costo, con su monto exacto, y lo que entró sin él.
 * Con la base de antes (sin `en_stock_costo`) no se sabe: todo lo ya entrado cuenta como sin costo, como antes.
 */
export function filasDeCostoEnStock(enStock: number, c: CostoEnStock | null | undefined): { unidades: number; costo: number | null; monto?: number }[] {
  if (enStock <= 0) return [];
  if (!c) return [{ unidades: enStock, costo: null }];
  const filas: { unidades: number; costo: number | null; monto?: number }[] = [];
  if (c.conCosto > 0) filas.push({ unidades: c.conCosto, costo: c.monto / c.conCosto, monto: c.monto });
  const sin = Math.max(0, enStock - c.conCosto);
  if (sin > 0) filas.push({ unidades: sin, costo: null });
  return filas;
}

/** El costo de lo ya entrado, para la fila de «Revisa y cierra»: «S/ 40.68» o «S/ 15.00 a S/ 39.00». `null` si nada entró con costo. */
export function textoCostoEnStock(c: CostoEnStock | null | undefined): string | null {
  if (!c || c.conCosto === 0 || c.minimo == null || c.maximo == null) return null;
  const s = (n: number) => `S/\u00a0${n.toFixed(2)}`;
  return c.minimo === c.maximo ? s(c.minimo) : `${s(c.minimo)} a ${s(c.maximo)}`;
}

export type CierreDelEnvio = { tipo: "cierre" | "reapertura"; motivo: string | null; hechoPor: Persona | null; hechoEn: string | null; porDetallar: number | null; faltan: number | null };

export type ConteosDelEnvio = {
  despachoId: string;
  estado: string | null;
  origen: "compra" | "sin_aviso";
  /** Un envío sin aviso que se abrió sin saber de quién es (Felipe 2026-10-14): se cuenta igual y el proveedor se pone antes de cerrar. */
  proveedorPorConfirmar: boolean;
  /** ADR-0752: de quién sería cada marca que todavía no tiene proveedor, por id de marca. Es una propuesta: se guarda al cerrar. */
  sugeridos: Readonly<Record<string, { id: string; nombre: string }>>;
  proveedores: { id: string; nombre: string }[];
  conteos: ConteoDeLinea[];
  cierres: CierreDelEnvio[];
  /** Solo con el envío cerrado. */
  reabrir: { sePuede: boolean; porQueNo: string | null } | null;
};

/**
 * ¿Hace falta el vocabulario (categorías, tallas, colores) con el envío ya cerrado? Solo si quedan pendientes: «Hacer ahora» separa, pone
 * tallas o crea la prenda, y para eso necesita el catálogo. Un envío cerrado sin pendientes no lo lee (una lectura menos por pantalla).
 */
/**
 * Un envío abierto en la lista de la puerta que llegó sin aviso: no trae ni órdenes ni líneas (uno de Compras siempre trae al menos una).
 * Solo vale con la base de ADR-0393 (`fn_envios_por_recibir` manda las líneas siempre); la puerta lo pregunta solo entonces.
 */
export function esEnvioSinAviso(e: { lineas: number; ordenes: readonly string[]; bolsas?: number }): boolean {
  // ADR-0721: un fardo de bolsas tampoco trae líneas, pero llegó avisado: la lista lo dice con sus bolsas, no como «sin aviso».
  return e.lineas === 0 && e.ordenes.length === 0 && !(e.bolsas && e.bolsas > 0);
}

/**
 * De quién es un envío sin aviso, para la lista de Recibir: los nombres de sus proveedores, más «Proveedor por confirmar» si a lo contado le falta
 * el suyo; `[]` si todavía no se sabe nada (Felipe 2026-11-07: casi nunca llega de uno solo). Son nombres sueltos, no una frase: la fila
 * decide cómo decirlo (uno solo, su nombre; más de uno, «Proveedores varios», Felipe 2026-11-17).
 */
export function proveedoresDelSinAviso(c: ConteosDelEnvio | null): string[] {
  if (!c) return [];
  return [...c.proveedores.map((p) => p.nombre), ...(c.proveedorPorConfirmar ? ["Proveedor por confirmar"] : [])];
}

/** Las marcas de un envío sin aviso, para la puerta: las de lo que ya se contó (sin repetir, en orden alfabético); `[]` si no se sabe. */
export function marcasDelSinAviso(c: ConteosDelEnvio | null): string[] {
  const nombres = (c?.conteos ?? []).map((k) => k.marca?.nombre).filter((n): n is string => !!n);
  return [...new Set(nombres)].sort((a, b) => a.localeCompare(b, "es"));
}

export function necesitaCatalogoAlCerrar(conteos: ConteosDelEnvio | null): boolean {
  return !!conteos && conteos.estado === "cerrado" && conteos.conteos.some((c) => c.pendientes.some((p) => p.estado === "pendiente"));
}

function leerPendiente(v: unknown): PendienteDeLinea | null {
  const r = objeto(v);
  const id = r ? texto(r.id) : null;
  const tipo = r ? texto(r.tipo) : null;
  const estado = r ? texto(r.estado) : null;
  if (!r || !id || (tipo !== "detalle" && tipo !== "crear") || (estado !== "pendiente" && estado !== "resuelto" && estado !== "anulado")) return null;
  const p = objeto(r.producto);
  return {
    id,
    tipo,
    cantidad: entero(r.cantidad),
    quedan: entero(r.quedan),
    producto: p && texto(p.id) ? { id: texto(p.id) as string, nombre: texto(p.nombre), codigo: texto(p.codigo) } : null,
    descripcion: texto(r.descripcion),
    estado,
    anotadoPor: persona(r.anotado_por),
    anotadoEn: texto(r.anotado_en),
  };
}

/** `costos_prendas` del conteo: `{ producto: costo }`. Lo que no es un monto se descarta (la base lo valida al escribirlo). */
function leerCostosPrendas(v: unknown): Record<string, number> {
  const o = objeto(v);
  const r: Record<string, number> = {};
  if (!o) return r;
  for (const [producto, costo] of Object.entries(o)) {
    const n = cifra(costo);
    if (producto && n != null && n >= 0) r[producto] = n;
  }
  return r;
}

function leerConteoDeLinea(v: unknown): ConteoDeLinea | null {
  const r = objeto(v);
  if (!r) return null;
  const despachoItemId = texto(r.despacho_item_id);
  const extra = cifra(r.extra_posicion);
  if (!despachoItemId && extra == null) return null;
  const cat = objeto(r.categoria);
  return {
    despachoItemId,
    extraPosicion: despachoItemId ? null : extra,
    proveedor: idNombre(r.proveedor),
    categoria: cat && texto(cat.id) && texto(cat.nombre) ? { id: texto(cat.id) as string, nombre: texto(cat.nombre) as string, prefijo: texto(cat.prefijo), familia: texto(cat.familia) } : null,
    marca: idNombre(r.marca),
    contadas: entero(r.contadas),
    separado: leerSeparado(r.separado),
    costoUnitario: cifra(r.costo_unitario),
    costosPrendas: leerCostosPrendas(r.costos_prendas),
    costoEnStock: leerCostoEnStock(r.en_stock_costo),
    version: Math.max(1, entero(r.version)),
    contadoPor: persona(r.contado_por),
    contadoEn: texto(r.contado_en),
    enStock: entero(r.en_stock),
    sinSeparar: entero(r.sin_separar),
    pendientes: lista(r.pendientes).map(leerPendiente).filter((p): p is PendienteDeLinea => p !== null),
  };
}

/** Lee `fn_envio_conteos`. `null` si la base no lo dice (envío que no existe, o la base todavía sin la migración). */
export function leerConteosDelEnvio(data: unknown): ConteosDelEnvio | null {
  const r = objeto(Array.isArray(data) ? data[0] : data);
  const despachoId = r ? texto(r.despacho_id) : null;
  if (!r || !despachoId) return null;
  const reabrir = objeto(r.reabrir);
  return {
    despachoId,
    estado: texto(r.estado),
    origen: texto(r.origen) === "sin_aviso" ? "sin_aviso" : "compra",
    proveedorPorConfirmar: booleano(r.proveedor_por_confirmar) ?? false,
    // Una base sin ADR-0752 no lo manda: sin sugerencias, la pantalla pregunta como siempre.
    sugeridos: Object.fromEntries(
      lista(r.sugeridos).flatMap((x) => {
        const o = objeto(x);
        const marcaId = o ? texto(o.marca_id) : null;
        const prov = o ? idNombre(o.proveedor) : null;
        return marcaId && prov ? [[marcaId, prov] as const] : [];
      }),
    ),
    proveedores: lista(r.proveedores).map(idNombre).filter((p): p is { id: string; nombre: string } => p !== null),
    conteos: lista(r.conteos).map(leerConteoDeLinea).filter((c): c is ConteoDeLinea => c !== null),
    cierres: lista(r.cierres)
      .map((c): CierreDelEnvio | null => {
        const o = objeto(c);
        const tipo = o ? texto(o.tipo) : null;
        if (!o || (tipo !== "cierre" && tipo !== "reapertura")) return null;
        const res = objeto(o.resultado);
        return { tipo, motivo: texto(o.motivo), hechoPor: persona(o.hecho_por), hechoEn: texto(o.hecho_en), porDetallar: res ? cifra(res.por_detallar) : null, faltan: res ? cifra(res.faltan) : null };
      })
      .filter((c): c is CierreDelEnvio => c !== null),
    reabrir: reabrir ? { sePuede: booleano(reabrir.se_puede) ?? false, porQueNo: texto(reabrir.por_que_no) } : null,
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Las líneas que se cuentan: las de la guía y lo que no estaba en ella
// ---------------------------------------------------------------------------------------------------------------------------------

/** La clave de una línea en la pantalla: «item:<id>» o «extra:<n>». */
export type ClaveLinea = `item:${string}` | `extra:${number}`;
export const claveDe = (c: Pick<ConteoDeLinea, "despachoItemId" | "extraPosicion">): ClaveLinea =>
  c.despachoItemId ? `item:${c.despachoItemId}` : `extra:${c.extraPosicion ?? 0}`;

/** Una línea para contar: lo que viene de la guía (si viene) y lo contado (si ya se contó). */
export type LineaParaContar = {
  clave: ClaveLinea;
  /** La línea del envío; null en lo de fuera de la guía. */
  linea: LineaEnvio | null;
  conteo: ConteoDeLinea | null;
  categoria: { id: string; nombre: string; prefijo: string | null; familia: string | null } | null;
  marca: { id: string; nombre: string } | null;
  proveedor: { id: string; nombre: string } | null;
  /** «Dijeron»: lo que salió en el envío. null = sin guía (fuera de la guía o sin aviso): nada con qué comparar. */
  dijeron: number | null;
};

/**
 * El proveedor que la hoja de la prenda le manda a la base (`preparar_prenda_al_recibir`). Lo de fuera de la guía lleva el de SU línea cuando el envío trae dos o
 * más, o llegó sin aviso (cada línea es de su proveedor, Felipe 2026-11-07); con uno solo y en una línea de la guía, la base ya sabe cuál es. Es una sola regla
 * para Contar y para «Crear ahora» de Para después: la segunda mandaba siempre `null` y, con varios proveedores, la base respondía «elige de cuál es esta prenda»
 * en una hoja que no tiene dónde elegirlo; sin aviso, la prenda nacía sin proveedor aunque su línea ya lo decía (auditoría 2026-11-15).
 */
export function proveedorDeLaHoja(l: Pick<LineaParaContar, "linea" | "proveedor">, nProveedores: number, sinAviso: boolean): string | null {
  return !l.linea && (nProveedores >= 2 || sinAviso) ? (l.proveedor?.id ?? null) : null;
}

/** Cuántos proveedores distintos traen las líneas de un envío (para `proveedorDeLaHoja`, donde no llega la lista de proveedores). */
export function proveedoresDeLasLineas(lineas: readonly Pick<LineaParaContar, "proveedor">[]): number {
  return new Set(lineas.map((l) => l.proveedor?.id).filter((id): id is string => !!id)).size;
}

/** Las líneas en el orden del envío (las de la guía primero) y después lo de fuera de la guía, por su posición. */
export function lineasParaContar(d: Pick<DetalleEnvio, "lineas"> & Partial<Pick<DetalleEnvio, "recibidos">>, c: Pick<ConteosDelEnvio, "conteos"> | null): LineaParaContar[] {
  // Qué prendas entraron por cada línea: el conteo solo trae cuántas.
  const entraron = new Map<string, string[]>();
  for (const r of d.recibidos ?? []) {
    const k = r.despachoItemId ? `item:${r.despachoItemId}` : r.extra != null ? `extra:${r.extra}` : null;
    if (!k || !r.prenda || r.cantidad <= 0) continue;
    const ya = entraron.get(k) ?? [];
    if (!ya.includes(r.prenda)) ya.push(r.prenda);
    entraron.set(k, ya);
  }
  const conLoQueEntro = (k: ConteoDeLinea): ConteoDeLinea => (entraron.has(claveDe(k)) ? { ...k, prendasEnStock: entraron.get(claveDe(k)) } : k);
  const porClave = new Map((c?.conteos ?? []).map((k) => [claveDe(k), conLoQueEntro(k)] as const));
  const deLaGuia: LineaParaContar[] = d.lineas.map((l) => ({
    clave: `item:${l.id}` as ClaveLinea,
    linea: l,
    conteo: porClave.get(`item:${l.id}`) ?? null,
    categoria: l.categoria,
    marca: l.marca,
    proveedor: l.proveedor,
    dijeron: l.enviado,
  }));
  const fuera: LineaParaContar[] = (c?.conteos ?? [])
    .filter((k) => k.extraPosicion != null)
    .sort((a, b) => (a.extraPosicion ?? 0) - (b.extraPosicion ?? 0))
    .map((k) => ({ clave: claveDe(k), linea: null, conteo: conLoQueEntro(k), categoria: k.categoria, marca: k.marca, proveedor: k.proveedor, dijeron: null }));
  return [...deLaGuia, ...fuera];
}

/** Lo de fuera de la guía que quedó en 0 se quitó al contar: no se muestra ni se cierra. */
export const lineaVisible = (l: LineaParaContar): boolean =>
  // Lo de fuera de la guía en 0 es lo quitado, salvo que tenga un modelo que todavía no se cuenta (ADR-0604, act. 2026-11-03).
  l.linea !== null || (l.conteo?.contadas ?? 0) > 0 || (l.conteo?.separado.prendas.length ?? 0) + (l.conteo?.separado.nuevas.length ?? 0) > 0;

/** Lo contado de una línea (0 si nadie la contó). */
export const contadasDe = (l: LineaParaContar): number => l.conteo?.contadas ?? 0;

/** Lo contado contra lo que dijeron: negativo, faltan; positivo, sobran; null, sin guía (nada con qué comparar). */
export const diferenciaDe = (l: LineaParaContar): number | null => (l.dijeron == null ? null : contadasDe(l) - l.dijeron);

export const textoPrendas = (n: number): string => `${n.toLocaleString("es-PE")} ${n === 1 ? "prenda" : "prendas"}`;

// ---------------------------------------------------------------------------------------------------------------------------------
// Guardar una línea (`guardar_conteo_envio`)
// ---------------------------------------------------------------------------------------------------------------------------------

export type ArgsGuardarConteo = {
  p_despacho_id: string;
  p_despacho_item_id: string | null;
  p_contadas: number;
  p_separado: ReturnType<typeof separadoParaBase>;
  p_version: number | null;
  p_extra_posicion: number | null;
  p_proveedor_id: string | null;
  p_categoria_id: string | null;
  p_marca_id: string | null;
};

/** Lo que guarda una línea: la de la guía por su id; lo de fuera de la guía por su posición (o, nuevo, por su categoría y marca). */
export function argsGuardarConteo(p: {
  despachoId: string;
  linea: Pick<LineaParaContar, "linea" | "conteo">;
  contadas: number;
  separado: Separado;
  nuevo?: { proveedorId: string | null; categoriaId: string; marcaId: string | null };
}): ArgsGuardarConteo {
  const extra = p.linea.linea ? null : (p.linea.conteo?.extraPosicion ?? null);
  return {
    p_despacho_id: p.despachoId,
    p_despacho_item_id: p.linea.linea?.id ?? null,
    p_contadas: p.contadas,
    p_separado: separadoParaBase(p.separado),
    // Una línea que todavía no llegó a la base (versión 0, la que se ve mientras se escribe) no dice versión.
    p_version: p.linea.conteo && p.linea.conteo.version > 0 ? p.linea.conteo.version : null,
    p_extra_posicion: extra,
    p_proveedor_id: extra == null && !p.linea.linea ? (p.nuevo?.proveedorId ?? null) : null,
    p_categoria_id: extra == null && !p.linea.linea ? (p.nuevo?.categoriaId ?? null) : null,
    p_marca_id: extra == null && !p.linea.linea ? (p.nuevo?.marcaId ?? null) : null,
  };
}

/** Lo que contesta `guardar_conteo_envio`: la línea guardada y, si pisaste lo de otra persona, qué tenía. */
export function leerGuardado(data: unknown): { conteo: ConteoDeLinea; pisaste: { contadas: number; quien: string | null } | null } | null {
  const r = objeto(Array.isArray(data) ? data[0] : data);
  const conteo = leerConteoDeLinea(r);
  if (!r || !conteo) return null;
  const p = objeto(r.pisaste);
  return { conteo, pisaste: p ? { contadas: entero(p.contadas), quien: persona(p.contado_por)?.nombre ?? null } : null };
}

/**
 * «Editar» un modelo agregado al contar, con otra categoría o marca (Felipe 2026-12-21): es pasarlo, con lo contado, a otra línea del envío. La base
 * lo hace en UNA transacción (`mover_modelo_al_contar`, 20261221224000): elige el destino, entra a él y sale del origen, y si se pide dos veces
 * responde `ya_estaba` sin escribir. Con dos guardados sueltos, /chaos lo perdió con un corte de red y lo contó dos veces al reintentar.
 */
export const RPC_MOVER_MODELO = "mover_modelo_al_contar";
export type ArgsMoverModelo = {
  p_despacho_id: string;
  p_origen_item_id: string | null;
  p_origen_extra: number | null;
  p_nombre: string;
  p_nombre_nuevo: string;
  p_nota: string | null;
  p_categoria_id: string;
  p_marca_id: string | null;
};

/** De qué línea sale (la de la guía por su id; la de fuera de la guía por su posición) y cómo queda el modelo. */
export function argsMoverModelo(p: {
  despachoId: string;
  linea: Pick<LineaParaContar, "linea" | "conteo">;
  nombre: string;
  nombreNuevo: string;
  nota: string | null;
  categoriaId: string;
  marcaId: string | null;
}): ArgsMoverModelo {
  return {
    p_despacho_id: p.despachoId,
    p_origen_item_id: p.linea.linea?.id ?? null,
    p_origen_extra: p.linea.linea ? null : (p.linea.conteo?.extraPosicion ?? null),
    p_nombre: p.nombre,
    p_nombre_nuevo: p.nombreNuevo.trim(),
    p_nota: p.nota?.trim() || null,
    p_categoria_id: p.categoriaId,
    p_marca_id: p.marcaId,
  };
}

/** Las dos líneas como quedaron (cada una como la devuelve `guardar_conteo_envio`), y si ya estaba movido. */
export function leerMovido(data: unknown): { origen: ConteoDeLinea; destino: ConteoDeLinea; yaEstaba: boolean } | null {
  const r = objeto(Array.isArray(data) ? data[0] : data);
  const origen = r ? leerGuardado(r.origen)?.conteo : null;
  const destino = r ? leerGuardado(r.destino)?.conteo : null;
  if (!r || !origen || !destino) return null;
  return { origen, destino, yaEstaba: r.ya_estaba === true };
}

/** «Lucía había puesto 38: quedó tu 40». */
export const textoPisaste = (p: { contadas: number; quien: string | null }, ahora: number): string =>
  `${p.quien ? primerNombre(p.quien) : "Otra persona"} había puesto ${p.contadas}: quedó tu ${ahora}`;

export const primerNombre = (n: string | null | undefined): string => (n ?? "").trim().split(/\s+/)[0] ?? "";

// ---------------------------------------------------------------------------------------------------------------------------------
// El costo de una prenda creada al contar (`anotar_costo_al_recibir`, ADR-0737)
// ---------------------------------------------------------------------------------------------------------------------------------

export type ArgsAnotarCosto = {
  p_despacho_id: string;
  p_despacho_item_id: string | null;
  p_extra_posicion: number | null;
  p_producto_id: string;
  p_costo: number;
};

/**
 * El costo que se escribió al crear una prenda, para guardarlo en el envío. La línea va como la conoce la base: la de la guía por su id, la de fuera
 * de la guía por su posición. `null` si la línea todavía no llegó a la base o el costo no es un monto: entonces queda anotado en el aparato, como
 * antes (`anotarCostoParaElCierre`), y el cierre lo trae de ahí.
 */
export function argsAnotarCosto(p: {
  despachoId: string;
  linea: Pick<LineaParaContar, "linea" | "conteo">;
  productoId: string;
  costo: number;
}): ArgsAnotarCosto | null {
  const item = p.linea.linea?.id ?? null;
  const extra = item ? null : (p.linea.conteo?.extraPosicion ?? null);
  if (item == null && extra == null) return null;
  if (!p.productoId || !Number.isFinite(p.costo) || p.costo < 0) return null;
  return { p_despacho_id: p.despachoId, p_despacho_item_id: item, p_extra_posicion: extra, p_producto_id: p.productoId, p_costo: Math.round(p.costo * 100) / 100 };
}

/** Los costos de una línea tal como quedaron en la base, con la versión de la línea en ese momento (anotar no la sube). */
export type CostosAnotados = { costosPrendas: Readonly<Record<string, number>>; version: number };

/** Lo que contesta `anotar_costo_al_recibir`. `null` si no se entiende: la pantalla lo toma como no guardado. */
export function leerCostoAnotado(data: unknown): CostosAnotados | null {
  const r = objeto(Array.isArray(data) ? data[0] : data);
  if (!r || typeof r.version !== "number" || !Number.isInteger(r.version) || r.version < 1) return null;
  return { costosPrendas: leerCostosPrendas(r.costos_prendas), version: r.version };
}

/**
 * Lo anotado, encima de lo contado. Vale mientras la línea siga en la versión con que se anotó: anotar no la sube, y cuando la línea se vuelve a
 * guardar (otro número, «Llevar al stock») o se relee, lo que trae la base ya incluye el costo. Así un costo recién anotado se ve al instante en
 * «Llevar al stock» y en el cierre, y uno más nuevo de la base nunca queda tapado por uno viejo de la pantalla.
 */
export function conCostosAnotados<T extends Pick<LineaParaContar, "clave" | "conteo">>(lineas: readonly T[], anotados: Readonly<Record<string, CostosAnotados>>): T[] {
  return lineas.map((l) => {
    const a = anotados[l.clave];
    if (!a || !l.conteo || l.conteo.version !== a.version) return l;
    return { ...l, conteo: { ...l.conteo, costosPrendas: { ...l.conteo.costosPrendas, ...a.costosPrendas } } };
  });
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Cerrar (`cerrar_conteo_envio`)
// ---------------------------------------------------------------------------------------------------------------------------------

/** Lo que decide quien cierra por cada línea: el costo (decisión 6), qué pasó con lo que no cuadró y una nota. */
export type DecisionCierre = {
  costo: string;
  confirmaCosto: boolean;
  faltanteCausa: CausaFaltante | null;
  sobranteCausa: CausaSobrante | null;
  nota: string;
};

export const DECISION_VACIA: DecisionCierre = { costo: "", confirmaCosto: false, faltanteCausa: null, sobranteCausa: null, nota: "" };

/** El costo como se escribe: 25 → «25.00». */
export const costoComoTexto = (n: number | null): string => (n == null ? "" : aTexto(Math.round(n * 100), 2));

/**
 * El costo de una línea de fuera de la guía que YA entró entera al stock, y toda con costo: el costo con que entró (2026-11-15, ENV-000023).
 * «Revisa y cierra» no dibuja la caja del costo de una línea que no tiene nada por entrar (2026-11-08), pero `cerrar_conteo_envio` sigue
 * pidiendo el costo de lo de fuera de la guía: «Falta: costo» sin dónde escribirlo, y el envío no cerraba. Ese costo ya está en el stock
 * (`despacho_recibidos`, «llevar al stock ahora»): con un solo costo es ese; con varios, el promedio por prenda (lo que entró ÷ cuántas),
 * que es lo que vale cada una al medir lo que no venía. `null` si queda algo por entrar (la caja lo pide), si algo entró sin costo o con la
 * base de antes (sin `en_stock_costo`): ahí no se inventa nada.
 */
export function costoDeLoQueYaEntro(l: LineaParaContar): number | null {
  const c = l.conteo;
  if (l.linea || !c || c.contadas <= 0 || c.enStock < c.contadas) return null;
  const s = c.costoEnStock;
  if (!s || s.conCosto !== c.enStock || s.minimo == null || s.maximo == null) return null;
  return s.minimo === s.maximo ? s.minimo : Math.round((s.monto / s.conCosto) * 100) / 100;
}

/**
 * La decisión inicial de una línea: el costo del envío (o el que ya quedó en el conteo), sin causas. Lo de fuera de la guía que ya entró
 * entero al stock arranca con el costo con que entró (`costoDeLoQueYaEntro`), salvo sin aviso: ahí el costo es opcional y solo lo pone quien
 * ve el dinero de Compras (la base rechaza uno mandado por quien no lo ve).
 */
export function decisionInicial(l: LineaParaContar, sinAviso = false): DecisionCierre {
  return { ...DECISION_VACIA, costo: costoComoTexto(l.conteo?.costoUnitario ?? l.linea?.costoUnitario ?? (sinAviso ? null : costoDeLoQueYaEntro(l))) };
}

/** Lee el costo escrito: vacío es «sin costo» (null); algo que no es un monto, un problema. */
export function leerCostoCierre(t: string): { valor: number | null; problema: string | null } {
  const l = leerNumero(t, 2);
  if (l.tipo === "vacio") return { valor: null, problema: null };
  if (l.tipo === "mal") return { valor: null, problema: l.motivo === "negativo" ? "El costo no puede ser negativo" : "Escribe el costo solo con números (ej. 25.50)" };
  if (l.escalado > 9999999) return { valor: null, problema: "El costo va de S/\u00a00 a S/\u00a099 999.99" };
  return { valor: l.escalado / 100, problema: null };
}

/** Lee el precio de venta escrito: obligatorio, mayor que cero y hasta S/ 5 000 (el tope de la base). Vacío no es un problema todavía: aún no se pidió. */
export function leerPrecioNuevo(t: string): { valor: number | null; problema: string | null } {
  const l = leerNumero(t, 2);
  if (l.tipo === "vacio") return { valor: null, problema: null };
  if (l.tipo === "mal") return { valor: null, problema: "Escribe el precio solo con números (ej. 79.90)" };
  if (l.escalado <= 0) return { valor: null, problema: "El precio tiene que ser mayor que cero" };
  if (l.escalado > 500000) return { valor: null, problema: "El precio va hasta S/\u00a05\u00a0000" };
  return { valor: l.escalado / 100, problema: null };
}

/** Un cambio de precio que quien cierra va a confirmar: de compra (la línea) o de venta (la prenda). */
export type CambioDePrecio = {
  tipo: "compra" | "venta";
  nombre: string;
  antes: number | null;
  despues: number;
  alcance: "todas" | "sede" | null;
  /** Solo en una venta: las tallas de la prenda valían distinto (del más barato al más caro). Entonces `antes` no existe y el precio nuevo las iguala. */
  rango?: RangoDePrecio;
};

/** «Precio de compra · Camisas y Blusas · S/ 18.50 → S/ 19.80» o, de venta, con dónde vale. Con tallas de precios distintos, el rango («S/ 69.90 a S/ 79.90 → …»). */
export function textoCambioDePrecio(c: CambioDePrecio, sede: string): string {
  const monto = (n: number) => `S/\u00a0${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const donde = c.tipo === "venta" ? (c.alcance === "sede" ? ` · solo ${sede}` : " · todas las sedes") : "";
  const antes = c.rango ? `${monto(c.rango.desde)} a ${monto(c.rango.hasta)} → ` : c.antes != null ? `${monto(c.antes)} → ` : c.tipo === "compra" ? "sin costo → " : "sin precio → ";
  return `${antes}${monto(c.despues)}${donde}`;
}

/**
 * Lo que hay que saber cuando un precio de venta pasa por encima de tallas que valían distinto: todas quedan al mismo precio (en la sede, si
 * el precio vale solo para ella). `null` si las tallas valían lo mismo o no es un precio de venta.
 */
export function textoIgualaTallas(c: CambioDePrecio, sede: string): string | null {
  if (c.tipo !== "venta" || !c.rango) return null;
  return c.alcance === "sede" ? `Hoy las tallas valen distinto: en ${sede} todas pasan a venderse a este precio.` : "Hoy las tallas valen distinto: todas pasan a valer este precio.";
}

/** El precio de compra de una línea cambió: lo escrito (válido) contra lo que traía. Sin cambio, o con algo mal escrito (eso lo dice el campo), `null`. */
export function cambioDePrecioDeCompra(nombre: string, antes: string, ahora: string): CambioDePrecio | null {
  const nuevo = leerCostoCierre(ahora);
  if (nuevo.problema || nuevo.valor == null) return null;
  const previo = leerCostoCierre(antes).valor;
  return previo === nuevo.valor ? null : { tipo: "compra", nombre, antes: previo, despues: nuevo.valor, alcance: null };
}

/**
 * Un costo sin nada escrito antes (lo de fuera de la guía) se compara con lo que cuesta hoy la prenda: si no, un S/ 9 999 sobre una prenda de S/ 58
 * se leía «sin costo → S/ 9,999.00» (`/flujo-de-negocio`, 2026-11-03). Con costos distintos entre tallas, el rango; sin ningún costo conocido, igual que
 * antes. Devuelve `null` si queda en lo mismo que ya cuesta: no hay nada que confirmar.
 */
export function conCostoDeHoy(c: CambioDePrecio, varianteIds: readonly string[], costosDeHoy: Readonly<Record<string, number>>): CambioDePrecio | null {
  if (c.tipo !== "compra" || c.antes != null) return c;
  const costos = varianteIds.map((id) => costosDeHoy[id]).filter((n): n is number => n !== undefined);
  if (costos.length === 0) return c;
  const desde = Math.min(...costos);
  const hasta = Math.max(...costos);
  if (desde !== hasta) return { ...c, rango: { desde, hasta } };
  return desde === c.despues ? null : { ...c, antes: desde };
}

/** El precio de venta de una prenda cambió: lo escrito (válido) contra su precio de hoy. Con precios distintos entre tallas (un rango) cualquier
 *  precio escrito es un cambio; vacío o igual al de hoy, no. */
export function cambioDePrecioDeVenta(nombre: string, actual: { desde: number; hasta: number } | null | undefined, escrito: string, alcance: "todas" | "sede"): CambioDePrecio | null {
  const nuevo = leerPrecioNuevo(escrito);
  if (nuevo.problema || nuevo.valor == null || actual === undefined) return null;
  const hoy = actual && actual.desde === actual.hasta ? actual.desde : null;
  const tallasDistintas = actual && actual.desde !== actual.hasta ? { rango: { desde: actual.desde, hasta: actual.hasta } } : {};
  return hoy === nuevo.valor ? null : { tipo: "venta", nombre, antes: hoy, despues: nuevo.valor, alcance, ...tallasDistintas };
}

/** Un precio de hoy: uno solo, o de el más barato al más caro cuando las tallas valen distinto. */
export type RangoDePrecio = { desde: number; hasta: number };

/** Con qué alcance nace el precio de venta de una prenda (Felipe 2026-10-26): la sede donde se recibe. «Todas las sedes» se elige a propósito. */
export const ALCANCE_DE_FABRICA = "sede" as const;

/** Lo que la pantalla sabe del precio de venta de una prenda: su precio de hoy, lo escrito, dónde vale y por qué la base no lo aceptaría. */
export type PrecioEditado = {
  /** El precio general de hoy (`undefined` mientras se lee, `null` si no hay). */
  actual: RangoDePrecio | null | undefined;
  /** El de ESTA sede hoy: el propio de la tienda si lo tiene y, si no, el general. `undefined` si no se pudo leer (entonces vale el general). */
  actualSede?: RangoDePrecio | null | undefined;
  valor: string;
  alcance: "todas" | "sede";
  /** Por qué la base no guardaría lo escrito (`validar_precio_en_recepcion`): sale junto al campo y se borra al cambiar el precio o el alcance. */
  rechazo?: string | null;
};

/** El precio de hoy contra el que se compara lo escrito: el de la sede si el precio vale solo para ella, si no el general. */
export function hoyDelPrecio(e: Pick<PrecioEditado, "actual" | "actualSede" | "alcance">): RangoDePrecio | null | undefined {
  return e.alcance === "sede" && e.actualSede !== undefined ? e.actualSede : e.actual;
}

/** El precio de hoy como se escribe en el campo («79.90»); vacío si no hay uno solo (un rango, o nada). */
export function precioComoTexto(r: RangoDePrecio | null | undefined): string {
  return r && r.desde === r.hasta ? r.desde.toFixed(2) : "";
}

/**
 * Los cambios de precio de venta de estas prendas, una vez por prenda (aunque esté dos veces), con su nombre: lo escrito contra su precio de
 * hoy (el de la sede o el general, según dónde valga). Lo usan el cierre (las prendas separadas al contar) y «Hacer ahora» (las que se acaban
 * de identificar en «Para después»).
 */
export function cambiosDeVentaDe(
  prendas: readonly { productoId: string; nombre: string | null; codigo: string | null }[],
  ventas: Readonly<Record<string, PrecioEditado>>,
): (CambioDePrecio & { productoId: string })[] {
  const r: (CambioDePrecio & { productoId: string })[] = [];
  for (const p of prendas) {
    const e = ventas[p.productoId];
    if (!e || r.some((x) => x.productoId === p.productoId)) continue;
    const c = cambioDePrecioDeVenta(p.nombre ?? p.codigo ?? "La prenda", hoyDelPrecio(e), e.valor, e.alcance);
    if (c) r.push({ ...c, productoId: p.productoId });
  }
  return r;
}

/**
 * Los precios escritos que no se pueden guardar (no es un número, es cero o pasa de S/ 5 000). Un precio escrito mal NO se ignora al guardar:
 * se dice cuál y por qué, y se lleva al campo. Vacío no es un problema (es «no lo cambio»).
 */
export function problemasDePrecio(
  prendas: readonly { productoId: string; nombre: string | null; codigo: string | null }[],
  ventas: Readonly<Record<string, PrecioEditado>>,
): { productoId: string; nombre: string; texto: string }[] {
  const r: { productoId: string; nombre: string; texto: string }[] = [];
  for (const p of prendas) {
    const e = ventas[p.productoId];
    if (!e || r.some((x) => x.productoId === p.productoId)) continue;
    const { problema } = leerPrecioNuevo(e.valor);
    if (problema) r.push({ productoId: p.productoId, nombre: p.nombre ?? p.codigo ?? "La prenda", texto: problema });
  }
  return r;
}

/** El aviso de un precio que no se puede guardar: «Revisa el precio de venta de Blusa Emma: <motivo>. No se guardó nada.» (con el punto que el motivo no traiga). */
export function avisoDePrecioRechazado(nombre: string, motivo: string, consecuencia: string): string {
  const m = motivo.trim().replace(/[\s.]+$/, "");
  return `Revisa el precio de venta de ${nombre}: ${m}. ${consecuencia}`;
}

/**
 * Lo que contestó `validar_precio_en_recepcion`: «ok»; «rechazado» con el motivo en palabras de tienda (el de la base, que no dice cuánto cuesta
 * la prenda: el costo es dato con permiso); o «sin_respuesta» si no se pudo preguntar (la función todavía no está en la base, un corte de red):
 * entonces se sigue y la base decide al guardar, como antes.
 */
export type ResultadoDeValidar = { estado: "ok" } | { estado: "rechazado"; texto: string } | { estado: "sin_respuesta" };

export function leerValidacionDePrecio(data: unknown, error: { message?: string | null; hint?: string | null; code?: string | null } | null | undefined): ResultadoDeValidar {
  if (error) return { estado: "sin_respuesta" };
  const r = objeto(Array.isArray(data) ? data[0] : data);
  const ok = r ? booleano(r.ok) : null;
  if (!r || ok === null) return { estado: "sin_respuesta" };
  if (ok) return { estado: "ok" };
  const motivo = texto(r.motivo);
  const veredicto = resultadoDelPrecio({ hint: texto(r.hint), message: motivo, code: texto(r.codigo) });
  return { estado: "rechazado", texto: typeof veredicto === "object" ? veredicto.texto : (motivo ?? "No se puede guardar ese precio.") };
}

/**
 * Qué dice la base al cambiar el precio de venta desde «Hacer ahora» (`cambiar_precio_en_recepcion` con el envío cerrado): «ok»; «ajena» —la
 * prenda todavía no es de este envío (se acaba de identificar y aún no entró ni quedó pendiente): se vuelve a intentar con la prenda
 * adentro—; o el texto de por qué no se pudo. Sin la migración pegada, la base sigue diciendo «solo con el envío abierto»: se avisa con
 * palabras de tienda, no con el mensaje de la base («antes de cerrarlo»), que aquí confundiría.
 */
export function resultadoDelPrecio(error: { message?: string | null; hint?: string | null; code?: string | null; details?: string | null } | null | undefined): "ok" | "ajena" | { texto: string } {
  if (!error) return "ok";
  if (error.hint === "precio_prenda_ajena") return "ajena";
  if (error.hint === "precio_envio_no_abierto") return { texto: "Todavía no se puede cambiar el precio desde aquí. Déjalo como estaba o cámbialo en Catálogo ▸ Productos." };
  return { texto: mensajeAlGuardar(error, "cambiar el precio de venta") };
}

/** Un regalo de FUERA de la guía entra a S/ 0 (obsequio, Felipe 2026-10-28): no se pide ni se lee su costo, ni el de sus prendas. Lo que sobra de una línea
 *  de la guía como regalo sigue con el costo de su orden. Es la regla de `cerrar_conteo_envio` (migración 20261028182000). */
export const esRegaloFuera = (l: Pick<LineaParaContar, "linea">, d: Pick<DecisionCierre, "sobranteCausa">): boolean => !l.linea && d.sobranteCausa === "regalo";

export type FaltaCierre = { clave: "contar" | "causa" | "costo" | "responsable"; linea: ClaveLinea | null; texto: string };

/**
 * Lo que frena «Cerrar», con las MISMAS reglas que `cerrar_conteo_envio`: toda línea de la guía contada (aunque sea en 0), la causa de lo
 * que no cuadró, el costo de lo de fuera de la guía (salvo un envío sin aviso) y quién cierra. Separar y detallar NO frenan: son pendientes.
 */
export function faltaParaCerrar(p: {
  lineas: readonly LineaParaContar[];
  decisiones: Readonly<Record<string, DecisionCierre>>;
  sinAviso: boolean;
  responsable: boolean;
}): FaltaCierre[] {
  const f: FaltaCierre[] = [];
  for (const l of p.lineas) {
    if (!lineaVisible(l)) continue;
    const nombre = nombreDeLinea(l);
    if (l.linea && !l.conteo) {
      f.push({ clave: "contar", linea: l.clave, texto: `Cuenta ${nombre} (aunque no haya llegado nada)` });
      continue;
    }
    const d = p.decisiones[l.clave] ?? DECISION_VACIA;
    const dif = diferenciaDe(l);
    if (dif != null && dif < 0 && !d.faltanteCausa) f.push({ clave: "causa", linea: l.clave, texto: `Di por qué faltan ${-dif} de ${nombre}` });
    if (dif != null && dif > 0 && !d.sobranteCausa) f.push({ clave: "causa", linea: l.clave, texto: `Di qué pasa con las ${dif} de más de ${nombre}` });
    const sobra = (dif != null && dif > 0) || (!l.linea && !p.sinAviso && contadasDe(l) > 0);
    // «Otro» se cuenta en una línea (la nota de la línea): sin ella la base no cierra (`recepcion_sobrante_otro`).
    if (sobra && d.sobranteCausa === VALOR_OTRO && !d.nota.trim()) f.push({ clave: "causa", linea: l.clave, texto: `Cuenta qué fue lo de más de ${nombre}` });
    // Lo mismo con lo que falta (Felipe 2026-11-16): sin su línea la base no cierra (`recepcion_faltante_otro`).
    if (dif != null && dif < 0 && d.faltanteCausa === VALOR_OTRO && !d.nota.trim()) f.push({ clave: "causa", linea: l.clave, texto: `Cuenta qué pasó con lo que falta de ${nombre}` });
    const regalo = esRegaloFuera(l, d);
    if (!l.linea && !p.sinAviso && contadasDe(l) > 0) {
      if (!d.sobranteCausa) f.push({ clave: "causa", linea: l.clave, texto: `Di qué pasa con ${nombre} (no estaba en la guía)` });
      if (!regalo && leerCostoCierre(d.costo).valor == null) f.push({ clave: "costo", linea: l.clave, texto: `Escribe el costo de ${nombre}` });
    }
    if (!regalo && leerCostoCierre(d.costo).problema) f.push({ clave: "costo", linea: l.clave, texto: `Corrige el costo de ${nombre}` });
  }
  if (!p.responsable) f.push({ clave: "responsable", linea: null, texto: "Elige quién cierra" });
  return f;
}

/** Los campos de la guía de foco del cierre (ADR-0284): los mismos que `faltaParaCerrar`, también los ya hechos (llevan su ✓). */
export function camposDelCierre(
  p: Parameters<typeof faltaParaCerrar>[0] & {
    /** Sin aviso (Felipe 2026-11-07): las marcas cuyo proveedor falta; `cerrar_conteo_envio` no cierra sin él (`envio_sin_proveedor`). Lo sin marca es opcional: entra
     *  «Por confirmar» y lo completa Compras (ADR-0752). Ver `deQuienLlego`. */
    deQuien?: readonly FilaDeQuien[];
    /** Lo escrito en «Número de guía» (Felipe 2026-10-14): opcional, se corrige si el papel dice otra cosa. */
    guia?: string;
  },
): CampoDeGuia[] {
  const falta = faltaParaCerrar(p);
  const campos: CampoDeGuia[] = [];
  for (const l of p.lineas) {
    if (!lineaVisible(l)) continue;
    const nombre = nombreDeLinea(l);
    const dif = diferenciaDe(l);
    const pideCausa = (dif != null && dif !== 0 && l.conteo) || (!l.linea && !p.sinAviso && contadasDe(l) > 0);
    if (l.linea && !l.conteo) {
      // La fila ya dice cuál: el error solo dice qué hacer (Felipe 2026-11-12).
      campos.push({ id: idCampoCierre("contar", l.clave), nombre, requerido: true, hecho: false, pendiente: "Cuéntala, aunque no haya llegado nada." });
      continue;
    }
    if (pideCausa) {
      const f = falta.find((x) => x.clave === "causa" && x.linea === l.clave);
      campos.push({ id: idCampoCierre("causa", l.clave), nombre: `Qué pasó · ${nombre}`, requerido: true, hecho: !f, pendiente: f ? `${f.texto}.` : "" });
    }
    // Sin aviso, lo que ya entró entero al stock no tiene caja de costo («Revisa y cierra» solo la dibuja por lo que falta entrar) y su costo
    // es opcional: la guía no lo sugiere, porque no habría adónde llevar a la persona.
    // (Uno mal escrito que quedó de antes sí se lista: frena el cierre.)
    const sinCaja = p.sinAviso && (l.conteo?.enStock ?? 0) >= contadasDe(l) && !leerCostoCierre((p.decisiones[l.clave] ?? DECISION_VACIA).costo).problema;
    if (!l.linea && contadasDe(l) > 0 && !esRegaloFuera(l, p.decisiones[l.clave] ?? DECISION_VACIA) && !sinCaja) {
      const f = falta.find((x) => x.clave === "costo" && x.linea === l.clave);
      campos.push({
        id: idCampoCierre("costo", l.clave),
        nombre: `Costo · ${nombre}`,
        // Sin aviso el costo es opcional, pero uno mal escrito frena: si no, se descartaría en silencio y la persona creería que lo puso.
        requerido: !p.sinAviso || leerCostoCierre((p.decisiones[l.clave] ?? DECISION_VACIA).costo).problema !== null,
        hecho: !f && (p.sinAviso ? leerCostoCierre((p.decisiones[l.clave] ?? DECISION_VACIA).costo).valor != null : true),
        pendiente: f ? `${f.texto}.` : "Sin costo entra igual: llega con la factura.",
      });
    }
  }
  if (p.guia !== undefined) {
    campos.push({ id: "guia", nombre: "Número de guía", requerido: false, hecho: p.guia.trim() !== "", pendiente: "Si el papel de la guía dice otra cosa, corrígela." });
  }
  for (const f of p.deQuien ?? []) {
    campos.push({
      id: idCampoProveedor(f.clave),
      nombre: `De quién llegó · ${f.marca?.nombre ?? "Sin marca"}`,
      requerido: f.marca !== null,
      hecho: f.proveedor !== null,
      pendiente: f.marca ? `Elige de quién llegó ${f.marca.nombre}: pregúntale a Compras.` : PIE_SIN_MARCA,
    });
  }
  campos.push({ id: "responsable", nombre: "Quién cierra", requerido: true, hecho: p.responsable, pendiente: "Elige quién cierra." });
  return campos;
}

/**
 * «De quién llegó», en un envío sin aviso (Felipe 2026-11-07: «casi nunca llega de uno solo»): una fila por marca de lo contado, con su proveedor. La base
 * ya lo puso solo cuando la marca tiene un único proveedor; si no se puede saber (dos proveedores, o «Sin marca»), la fila lo pide. `puestos` es lo que la
 * persona eligió en esta pantalla y la base ya guardó (`poner_proveedor_de_marca`): manda sobre lo que trajo la lectura. Si las líneas de una marca tienen
 * proveedores distintos, la fila muestra el primero y `varios` lo dice. De la marca con más prendas a la de menos.
 *
 * `sugeridos` (ADR-0752): el que la base propone para una marca sin proveedor (el único que tiene, o el que la trajo la última vez). La fila lo muestra ya
 * elegido y lo marca `sugerido`: falta guardarlo, y eso se hace al tocar «Cerrar». Si las líneas ya dicen otra cosa, no se propone: guardarlo pisaría lo
 * que alguien eligió.
 */
export type FilaDeQuien = {
  clave: string;
  marca: { id: string; nombre: string } | null;
  prendas: number;
  proveedor: { id: string; nombre: string } | null;
  /** El proveedor todavía no está guardado en la base: es la propuesta. */
  sugerido: boolean;
  varios: boolean;
};
export function deQuienLlego(
  lineas: readonly LineaParaContar[],
  puestos: Readonly<Record<string, { id: string; nombre: string }>> = {},
  sugeridos: ConteosDelEnvio["sugeridos"] = {},
): FilaDeQuien[] {
  const filas = new Map<string, { marca: FilaDeQuien["marca"]; prendas: number; proveedores: (FilaDeQuien["proveedor"])[] }>();
  for (const l of lineas) {
    if (l.linea || contadasDe(l) <= 0) continue;
    const clave = l.marca?.id ?? "";
    const f = filas.get(clave) ?? { marca: l.marca, prendas: 0, proveedores: [] };
    f.prendas += contadasDe(l);
    f.proveedores.push(l.proveedor);
    filas.set(clave, f);
  }
  return [...filas.entries()]
    .map(([clave, f]) => {
      const puesto = puestos[clave];
      const conocidos = f.proveedores.filter((x): x is { id: string; nombre: string } => x !== null);
      // Basta una línea sin proveedor para que la marca lo pida: la base no cierra sin él.
      const guardado = puesto ?? (conocidos.length === f.proveedores.length ? (conocidos[0] ?? null) : null);
      const propuesta = guardado ? null : (sugeridos[clave] ?? null);
      const sugerido = propuesta !== null && conocidos.every((x) => x.id === propuesta.id);
      return { clave, marca: f.marca, prendas: f.prendas, proveedor: guardado ?? (sugerido ? propuesta : null), sugerido, varios: !puesto && new Set(conocidos.map((x) => x.id)).size > 1 };
    })
    .sort((a, b) => b.prendas - a.prendas || (a.marca?.nombre ?? "~").localeCompare(b.marca?.nombre ?? "~", "es"));
}

/** El id del campo de proveedor de una marca en la guía y en el DOM. */
export const idCampoProveedor = (claveMarca: string): string => `proveedor-${claveMarca || "sin-marca"}`;

/** Lo sin marca no frena el cierre (ADR-0752): la tienda no puede saber de quién es. */
export const PIE_SIN_MARCA = "Si no lo sabes, déjalo así: lo completa Compras.";

/** Pone el proveedor de todo lo de una marca en un envío sin aviso abierto (`null` = sin marca). */
export const RPC_PONER_PROVEEDOR_DE_MARCA = "poner_proveedor_de_marca";

/** El id de un campo del cierre en la guía y en el DOM (`data-campo`). */
export const idCampoCierre = (tipo: "contar" | "causa" | "costo", clave: ClaveLinea): string => `${tipo}-${clave.replace(":", "-")}`;

/** El botón «+ Agregar lo que llegó», cuando la lista está vacía. */
export const ID_CAMPO_AGREGAR = "contar-agregar";

export type LineaParaCerrar = {
  despacho_item_id?: string;
  extra_posicion?: number;
  version: number;
  costo_unitario: number | null;
  confirma_costo: boolean;
  faltante_causa: CausaFaltante | null;
  sobrante_causa: CausaSobrante | null;
  nota: string | null;
  /** ADR-0519: el costo propio de las prendas (o, desde 2026-10-28, de las combinaciones) separadas de esta línea que cuestan distinto de la línea ({producto | variante: costo}). Sin nada propio, no va. */
  costos_prendas?: Record<string, number>;
  /** ADR-0668 (A4): los montos que la persona confirmó con «Sí, pagué» (en la hoja o en el aviso de la base). Sin ninguno, no va. */
  confirma_montos?: number[];
};

/** El costo propio de cada prenda de una línea, como se escribe: `{ clave: "55.50" }`. Solo lo que quien cierra tocó. La clave es el producto de la
 *  prenda ya identificada, o `nueva:<descripción>` para una prenda nueva descrita que todavía no se crea (la base la nombra igual). */
export type CostosDePrendas = Readonly<Record<string, string>>;

/** La clave del costo de una prenda nueva descrita (ADR-0519): su descripción tal cual quedó en el conteo. */
export const claveCostoDeNueva = (descripcion: string): string => `nueva:${descripcion}`;

/** Lo que dice el campo de costo de una prenda: lo suyo si lo tocó (aunque lo haya dejado vacío); si no, el costo de su línea. */
export const costoDePrendaTexto = (textoLinea: string, propios: CostosDePrendas | undefined, clave: string): string =>
  propios && Object.hasOwn(propios, clave) ? (propios[clave] ?? "") : textoLinea;

/** Cada prenda de una línea que se puede costear: las identificadas (con producto) y las nuevas ya descritas. Lo que no tiene nombre todavía no
 *  está aquí (Felipe 2026-10-26: no se cambia el costo de algo que no se sabe qué es). */
export type PrendaConCosto = { clave: string; nombre: string; unidades: number; nueva: boolean; producto: PrendaSeparada | null };

export function prendasConCosto(l: Pick<LineaParaContar, "conteo">): PrendaConCosto[] {
  const sep = l.conteo?.separado;
  if (!sep) return [];
  return [
    ...sep.prendas.map((p): PrendaConCosto => ({ clave: p.productoId, nombre: p.nombre ?? p.codigo ?? "la prenda", unidades: p.cantidad, nueva: false, producto: p })),
    ...sep.nuevas.flatMap((n): PrendaConCosto[] =>
      n.descripcion ? [{ clave: claveCostoDeNueva(n.descripcion), nombre: n.descripcion, unidades: n.cantidad, nueva: true, producto: null }] : [],
    ),
  ];
}

/**
 * Lo que se sabe de un modelo para su «Ver detalle» en «Revisa y cierra» (Felipe 2026-11-07: «ver el detalle que se le puso para diferenciar esa prenda de
 * las demás»): lo que se escribió al agregarlo («para no confundirlo con otro»), si su nombre es provisional («Blusa 1»), quién lo contó y cuándo (lo más
 * reciente de las líneas donde vive). Una prenda ya existente no trae nota: su ficha la lee la pantalla.
 */
export function detalleDelModelo(
  lineas: readonly Pick<LineaParaContar, "conteo">[],
  m: Pick<PrendaConCosto, "nueva" | "nombre" | "clave">,
): { nota: string | null; provisional: boolean; contaron: string[]; contadoEn: string | null } {
  const nueva = m.nueva ? lineas.flatMap((l) => l.conteo?.separado.nuevas ?? []).find((n) => n.descripcion === m.nombre) : undefined;
  const conEsto = lineas.filter((l) => (m.nueva ? (l.conteo?.separado.nuevas ?? []).some((n) => n.descripcion === m.nombre) : (l.conteo?.separado.prendas ?? []).some((p) => p.productoId === m.clave)));
  const contaron = [...new Set(conEsto.map((l) => l.conteo?.contadoPor?.nombre ?? null).filter((n): n is string => !!n))];
  const contadoEn = conEsto.map((l) => l.conteo?.contadoEn ?? null).filter((x): x is string => !!x).sort().at(-1) ?? null;
  return { nota: nueva?.nota?.trim() || null, provisional: nueva?.porDefecto === true, contaron, contadoEn };
}

/** El costo de un grupo de «Revisa y cierra», al pie de su tarjeta: lo que suma lo que ya tiene costo y cuántas prendas entran sin él. */
export function costoDelGrupo(filas: readonly { unidades: number; costo: number | null; monto?: number }[]): { total: number; conCosto: number; sinCosto: number } {
  let total = 0;
  let conCosto = 0;
  let sinCosto = 0;
  for (const f of filas) {
    if (f.costo == null) sinCosto += f.unidades;
    else {
      // `monto`: lo que ya entró al stock, sumado talla por talla en la base (sin redondear un promedio).
      total += f.monto ?? f.costo * f.unidades;
      conCosto += f.unidades;
    }
  }
  return { total: Math.round(total * 100) / 100, conCosto, sinCosto };
}

/**
 * Cuántas unidades contadas de la línea todavía no son una prenda con nombre (ni identificada ni descrita): entran con el costo de la línea.
 * Lo que ya entró al stock está identificado (salió de `separado` al entrar), como en `sinIdentificarDelGrupo` (2026-11-08).
 */
export function unidadesSinIdentificar(l: Pick<LineaParaContar, "conteo">): number {
  const contadas = l.conteo?.contadas ?? 0;
  return Math.max(0, contadas - (l.conteo?.enStock ?? 0) - prendasConCosto(l).reduce((a, p) => a + p.unidades, 0));
}

/** Lo que cada prenda cuesta de verdad al cerrar: su costo propio si es un monto y distinto del de la línea; vacío o igual al de la línea, el de la línea. */
export function costosPropiosParaCerrar(l: LineaParaContar, textoLinea: string, propios: CostosDePrendas | undefined): Record<string, number> {
  const r: Record<string, number> = {};
  if (!propios) return r;
  const deLinea = leerCostoCierre(textoLinea).valor;
  for (const p of prendasConCosto(l)) {
    if (!Object.hasOwn(propios, p.clave)) continue;
    const c = leerCostoCierre(propios[p.clave] ?? "");
    if (c.problema || c.valor == null || c.valor === deLinea) continue;
    r[p.clave] = c.valor;
  }
  return r;
}

/** Los costos propios que están mal escritos, para frenar «Cerrar» antes de ir a la base (la base los rechaza con las mismas reglas). */
export function costosDePrendaConProblema(
  lineas: readonly LineaParaContar[],
  propios: Readonly<Record<string, CostosDePrendas>>,
): { linea: ClaveLinea; productoId: string; nombre: string; problema: string }[] {
  const r: { linea: ClaveLinea; productoId: string; nombre: string; problema: string }[] = [];
  for (const l of lineas) {
    const t = propios[l.clave];
    if (!t) continue;
    for (const p of prendasConCosto(l)) {
      if (!Object.hasOwn(t, p.clave)) continue;
      const c = leerCostoCierre(t[p.clave] ?? "");
      if (c.problema) r.push({ linea: l.clave, productoId: p.clave, nombre: p.nombre, problema: c.problema });
    }
  }
  return r;
}

/** `p_lineas` de `cerrar_conteo_envio`: una por conteo, con la versión que se vio. Las causas que ya no aplican se sueltan (la base las
 *  rechaza: «De … no falta nada»). */
export function lineasParaCerrar(
  lineas: readonly LineaParaContar[],
  decisiones: Readonly<Record<string, DecisionCierre>>,
  sinAviso: boolean,
  costosPrendas: Readonly<Record<string, CostosDePrendas>> = {},
  /** El costo propio de combinaciones (color y talla), por línea: `{ clave de línea: { variante_id | producto_id: costo } }` (`costosParaLinea`). */
  costosCombinaciones: Readonly<Record<string, Readonly<Record<string, number>>>> = {},
  /** ADR-0668 (A4): por línea, los montos que la persona confirmó en la hoja antes de cerrar. */
  confirmadosEnLaHoja: Readonly<Record<string, readonly number[]>> = {},
): LineaParaCerrar[] {
  return lineas
    .filter((l) => l.conteo !== null)
    .map((l) => {
      const c = l.conteo as ConteoDeLinea;
      const d = decisiones[l.clave] ?? DECISION_VACIA;
      const dif = diferenciaDe(l);
      const fuera = !l.linea;
      const sobrante = (dif != null && dif > 0) || (fuera && !sinAviso && c.contadas > 0) ? d.sobranteCausa : null;
      const faltante = dif != null && dif < 0 ? d.faltanteCausa : null;
      // Lo que llega sin aviso no pregunta la causa (`sobrante` null): ahí no hay regalo que valga.
      const regalo = !l.linea && sobrante === "regalo";
      // Un regalo de fuera de la guía entra a S/ 0: se manda 0 y ningún costo propio (la base los ignora igual).
      const costo = regalo ? 0 : leerCostoCierre(d.costo).valor;
      const propios = regalo ? {} : { ...costosPropiosParaCerrar(l, d.costo, costosPrendas[l.clave]), ...(costosCombinaciones[l.clave] ?? {}) };
      return {
        ...(l.linea ? { despacho_item_id: l.linea.id } : { extra_posicion: c.extraPosicion ?? 0 }),
        version: c.version,
        costo_unitario: fuera && sinAviso && costo == null ? null : costo,
        confirma_costo: regalo ? false : d.confirmaCosto,
        faltante_causa: faltante,
        sobrante_causa: sobrante,
        // La nota de la línea solo es «lo que pasó» de un «Otro» (de más o, desde el 2026-11-16, de menos): con otra causa no hay dónde escribirla y lo que quedó
        // escrito antes no viaja.
        nota: (sobrante === VALOR_OTRO || faltante === VALOR_OTRO) && d.nota.trim() ? d.nota.trim().slice(0, TOPES_CONTEO.nota) : null,
        ...(Object.keys(propios).length > 0 ? { costos_prendas: propios } : {}),
        ...confirmaMontosDeLinea(regalo, d.confirmaCosto, costo, propios, confirmadosEnLaHoja[l.clave] ?? []),
      };
    });
}

/**
 * Los montos confirmados de una línea (ADR-0668, A4). El «sí» del aviso de la base se da y se manda en el mismo instante: confirma los montos
 * que la línea tiene en ese momento (los que la persona acaba de ver). Lo confirmado en la hoja se suma tal cual.
 */
function confirmaMontosDeLinea(
  regalo: boolean,
  confirma: boolean,
  costo: number | null,
  propios: Readonly<Record<string, number>>,
  enLaHoja: readonly number[],
): { confirma_montos?: number[] } {
  if (regalo) return {};
  const montos = montosConfirmados([...(confirma ? [costo ?? 0, ...Object.values(propios)] : []), ...enLaHoja]);
  return montos.length > 0 ? { confirma_montos: montos } : {};
}

/** Las causas que se ofrecen para una línea: faltante o sobrante (lo de fuera de la guía siempre es sobrante). «Es la reposición de lo que
 *  faltó» solo si el proveedor debe algo de esa categoría y marca (`deudaPendiente`, fase 5a: `fn_envio_detalle`). */
export function causasDe(
  l: LineaParaContar,
  deudaPendiente = 0,
  sinAviso = false,
  prendasDebidas: readonly PrendaDebida[] = [],
): { tipo: "faltante" | "sobrante"; opciones: { valor: string; texto: string; ayuda: string; aviso?: string }[] } | null {
  // Lo que llega sin aviso no tiene con qué compararse: nada sobra ni falta, y no se pregunta qué pasó (igual que `faltaParaCerrar`).
  if (sinAviso && !l.linea) return null;
  const dif = diferenciaDe(l);
  // «Otro» también en lo que falta (Felipe 2026-11-16): con su explicación, y lo asume CAYLA (no es deuda del proveedor).
  if (dif != null && dif < 0) return { tipo: "faltante", opciones: [...CAUSAS_FALTANTE, { ...OPCION_OTRO_FALTANTE }] };
  if ((dif != null && dif > 0) || (!l.linea && contadasDe(l) > 0)) {
    const opciones: { valor: string; texto: string; ayuda: string; aviso?: string }[] = [...CAUSAS_SOBRANTE];
    if (deudaPendiente > 0) {
      const r = opcionReposicion(deudaPendiente, l.proveedor?.nombre ?? null, { categoria: l.categoria?.nombre, marca: l.marca?.nombre, prendas: prendasDebidas });
      opciones.push({ valor: r.valor, texto: r.texto, ayuda: r.ayuda, aviso: r.aviso });
    }
    opciones.push({ ...OPCION_OTRO });
    return { tipo: "sobrante", opciones };
  }
  return null;
}

/** La marca de una línea (Felipe 2026-10-14: lo que no estaba en la guía puede no tenerla): la suya o «Sin marca» (`id` vacío). */
export type MarcaDeLinea = { id: string | null; nombre: string };
/** El valor de «Sin marca» en un combo (la base recibe `null`). */
export const SIN_MARCA = "sin-marca";
export function marcaDeLinea(l: { marca: { id: string; nombre: string } | null }): MarcaDeLinea {
  return l.marca ?? { id: null, nombre: "Sin marca" };
}

/** La opción de anotar lo que no se encontró. Si la búsqueda falló no se sabe si está en el catálogo, y decir que no invitaría a duplicar una prenda (`/chaos`, 2026-11-03). */
export function textoAnotarNueva(texto: string, r: { halladas: number; fallo: boolean }): string {
  if (r.fallo) return `No pudimos revisar el catálogo: anotar «${texto}» de todas formas`;
  return `${r.halladas === 0 ? "No está en el catálogo:" : "No es ninguna de estas:"} anotar «${texto}» como nueva`;
}

export function nombreDeLinea(l: Pick<LineaParaContar, "categoria" | "marca" | "linea">): string {
  const base = [l.categoria?.nombre, l.categoria ? marcaDeLinea(l).nombre : null].filter(Boolean).join(" · ") || "esta línea";
  return l.linea?.descripcion ? `${base} · ${l.linea.descripcion}` : base;
}

// ---- Lo que anotó la compra: las prendas exactas de una línea, de un toque a «¿Qué blusas son?» ---------------------------------------

/**
 * Una prenda que se anotó al comprar, tal como la trae la línea del envío: la del catálogo que se eligió (`prendaElegida`) o, si se anotó
 * «algo nuevo», la que se escribió por su nombre (`descripcion`). Cada línea del envío sale de UNA línea de la compra, así que trae una;
 * la lista deja lugar para más sin cambiar a quien la dibuja.
 */
export type PrendaAnotada = {
  /** La del catálogo; `null` si se anotó solo por su nombre (no está en el catálogo: pasa como «nueva»). */
  productoId: string | null;
  nombre: string;
  codigo: string | null;
  /** Cuántas dijeron que venían de esta prenda. */
  cantidad: number;
};

/** Las prendas exactas que se anotaron al comprar para esta línea, con cuántas eran. Nada de lo que no venía en la guía. */
export function prendasAnotadasDe(l: Pick<LineaParaContar, "linea" | "dijeron">): PrendaAnotada[] {
  if (!l.linea || l.dijeron == null || l.dijeron <= 0) return [];
  const elegida = l.linea.prendaElegida;
  if (elegida) return [{ productoId: elegida.productoId, nombre: elegida.nombre ?? l.linea.descripcion ?? "Prenda del catálogo", codigo: elegida.codigo, cantidad: l.dijeron }];
  const nombre = limpiarDescripcion(l.linea.descripcion ?? "");
  return nombre ? [{ productoId: null, nombre, codigo: null, cantidad: l.dijeron }] : [];
}

/**
 * Pasa una anotada a lo separado, como si se hubiera elegido desde el buscador: la del catálogo, como prenda conocida (sin tallas: queda por
 * detallar); la que solo tiene nombre, como nueva ya descrita («por crear»). Una nueva sale primero de las «nuevas sin describir» que ya había
 * (quitar una descrita las devuelve ahí): solo se suman las que faltan, así sacarla y volver a pasarla no duplica nada.
 */
export function separarAnotada(s: Separado, p: PrendaAnotada, cantidad: number): Separado {
  const n = Math.max(1, Math.min(TOPES_CONTEO.contadas, Math.trunc(cantidad)));
  if (p.productoId) return sumarPrenda(s, { productoId: p.productoId, nombre: p.nombre, codigo: p.codigo }, n);
  const sinDescribir = nuevasSinDescribir(s);
  return describirNuevas(cambiarNuevasSinDescribir(s, Math.max(sinDescribir, n)), p.nombre, n);
}

/** El texto del botón principal: «Cerrar el envío · 40 contadas en Tienda TRU». */
export function textoBotonCerrar(contadas: number, sede: string | null, reabierto: boolean): string {
  return `${reabierto ? "Cerrar de nuevo" : "Cerrar el envío"} · ${contadas.toLocaleString("es-PE")} ${contadas === 1 ? "contada" : "contadas"}${sede ? ` en ${sede}` : ""}`;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Lo que queda para después (el envío cerrado)
// ---------------------------------------------------------------------------------------------------------------------------------

export type ParaDespues =
  | { tipo: "separar"; linea: ClaveLinea; cantidad: number; titulo: string; sub: string }
  | { tipo: "detalle"; linea: ClaveLinea; pendiente: PendienteDeLinea; cantidad: number; titulo: string; sub: string }
  | { tipo: "crear"; linea: ClaveLinea; pendiente: PendienteDeLinea; cantidad: number; titulo: string; sub: string };

/**
 * Lo que dice el botón de cada fila de «Para después»: lo que hace, con las mismas palabras que «¿Qué … son?» al contar («+ Crear ahora»,
 * «Tallas y colores ahora»). Un pendiente «detalle» —una prenda que ya existe y espera sus tallas y colores, sea porque se separó sin
 * ellas o porque se acaba de crear— dice lo que le falta, no el genérico «Hacer ahora» de «Separar».
 */
export const BOTON_DE_PENDIENTE: Record<ParaDespues["tipo"], string> = {
  separar: "Hacer ahora",
  detalle: "Tallas y colores ahora",
  crear: "Crear o asociar",
};

/** Lo que queda por terminar, línea por línea: lo sin separar, cada «detalle» y cada «crear» con lo que todavía no entró. */
export function paraDespues(lineas: readonly LineaParaContar[]): ParaDespues[] {
  const r: ParaDespues[] = [];
  for (const l of lineas) {
    const c = l.conteo;
    if (!c) continue;
    const nombre = nombreDeLinea(l);
    if (c.sinSeparar > 0) r.push({ tipo: "separar", linea: l.clave, cantidad: c.sinSeparar, titulo: `Separar ${textoPrendas(c.sinSeparar)}`, sub: `${nombre} · no se sabe qué prendas son` });
    for (const p of c.pendientes) {
      if (p.estado !== "pendiente" || p.quedan <= 0) continue;
      if (p.tipo === "detalle") r.push({ tipo: "detalle", linea: l.clave, pendiente: p, cantidad: p.quedan, titulo: `${p.producto?.nombre ?? "Prenda"} · ${p.quedan} sin tallas`, sub: `${nombre} · faltan tallas y colores` });
      else r.push({ tipo: "crear", linea: l.clave, pendiente: p, cantidad: p.quedan, titulo: `${p.quedan === 1 ? "1 prenda nueva" : `${p.quedan} prendas nuevas`}${p.descripcion ? ` · ${p.descripcion}` : ""}`, sub: `${nombre} · por crear en el catálogo` });
    }
  }
  return r;
}

/**
 * Lo que pasa al cerrar, en dos cifras (formidable 2026-10-13, cambio 3): cuántas se pueden vender ya (lo que entra al stock: lo que ya
 * estaba y lo que el borrador trae con tallas y colores) y cuántas quedan guardadas en el almacén para terminar después. La prueba
 * ciega leyó «Al stock 0 · 5 para después» como «no quedaron registradas»: se dice qué significa para la tienda.
 */
export function resumenDelCierre(lineas: readonly LineaParaContar[]): { sePuedenVender: number; guardadas: number } {
  let sePuedenVender = 0;
  let guardadas = 0;
  for (const l of lineas) {
    if (!lineaVisible(l)) continue;
    const entra = (l.conteo?.enStock ?? 0) + detalladas(l.conteo?.separado ?? SEPARADO_VACIO);
    sePuedenVender += entra;
    guardadas += Math.max(0, contadasDe(l) - entra);
  }
  return { sePuedenVender, guardadas };
}

/**
 * La línea bajo «ENV-… recibido» en el aviso al cerrar (Felipe 2026-11-16, maqueta `recibir-cierre-recibo-2026-11`): qué entró y qué no cuadró, en pocas
 * palabras. Reemplaza al aviso de esquina «ENV-… cerrado» (`textoDelEnvioCerrado`): el aviso nuevo ya dice lo mismo y ofrece qué hacer después.
 * Sin guía (llegó sin aviso) no hay con qué compararse: nunca dice «llegó completo».
 */
export function lineaDelAviso(c: { alAlmacen: number; paraDespues: number; sobran: number; faltan: number; conGuia: boolean }): string {
  const n = (x: number) => x.toLocaleString("es-PE");
  const partes: string[] = [];
  if (c.alAlmacen > 0) partes.push(`${n(c.alAlmacen)} al almacén`);
  if (c.paraDespues > 0) partes.push(`${n(c.paraDespues)} para después`);
  if (c.sobran > 0) partes.push(`${n(c.sobran)} de más a Compras`);
  if (c.faltan > 0) partes.push(c.faltan === 1 ? "falta 1" : `faltan ${n(c.faltan)}`);
  if (c.conGuia && c.sobran === 0 && c.faltan === 0) partes.push("llegó completo");
  return partes.join(" · ") || "Nada entró al almacén";
}

/** La línea sobre el botón de cerrar: «Al cerrar: 0 se pueden vender ya · 5 quedan guardadas para terminar después.» */
export function textoResumenDelCierre(r: { sePuedenVender: number; guardadas: number }): string {
  // Al cerrar entran al almacén, no al piso: para venderlas todavía hay que bajarlas (prueba ciega, 2026-11-03).
  const entran = `${r.sePuedenVender.toLocaleString("es-PE")} ${r.sePuedenVender === 1 ? "queda en el almacén; bájala al piso para venderla" : "quedan en el almacén; bájalas al piso para venderlas"}`;
  const guardadas = `${r.guardadas.toLocaleString("es-PE")} ${r.guardadas === 1 ? "queda guardada" : "quedan guardadas"} para terminar después`;
  if (r.sePuedenVender === 0) return r.guardadas === 0 ? "Al cerrar: todavía no hay nada contado." : `Al cerrar: ${guardadas}.`;
  return r.guardadas === 0 ? `Al cerrar: ${entran}.` : `Al cerrar: ${entran} · ${guardadas}.`;
}

/** Una fila del resumen que se firma al cerrar: una palabra y su cifra. `ambar` es lo que no cuadró con la guía. */
export type FilaDeLaFirma = { texto: string; cifra: string; tono: "neutro" | "ambar" };

/**
 * La firma del cierre aparece solo si algo no cuadró con la guía (Felipe 2026-11-16, maqueta `recibir-cierre-recibo-2026-11`): lo normal —5 de cada 6
 * envíos con guía llegan exactos— se cierra de un toque, como antes. Lo que llegó sin aviso no tiene con qué compararse y nunca cuenta como «de más».
 */
export const pideFirmaAlCerrar = (c: { faltan: number; sobran: number }): boolean => c.faltan > 0 || c.sobran > 0;

/** Lo que pasa al cerrar, una palabra y un número por fila (Felipe 2026-11-16: «hay mucho texto»). Solo van las filas con cifra, salvo «Al almacén». */
export function filasDeLaFirma(c: { alAlmacen: number; sobran: number; faltan: number; paraDespues: number }): FilaDeLaFirma[] {
  const n = (x: number) => x.toLocaleString("es-PE");
  const filas: FilaDeLaFirma[] = [{ texto: "Al almacén", cifra: n(c.alAlmacen), tono: "neutro" }];
  if (c.sobran > 0) filas.push({ texto: "De más · a Compras", cifra: `+${n(c.sobran)}`, tono: "ambar" });
  if (c.faltan > 0) filas.push({ texto: "Faltan · a Compras", cifra: `−${n(c.faltan)}`, tono: "ambar" });
  if (c.paraDespues > 0) filas.push({ texto: "Para después", cifra: n(c.paraDespues), tono: "neutro" });
  return filas;
}

/** Lo que no cuadró de un envío cerrado, una fila por respuesta. */
export type NoCuadro = {
  tipo: "faltante" | "sobrante";
  causa: string | null;
  nota: string | null;
  cantidad: number;
  /** De qué es: las prendas que entraron por esas líneas o, si ninguna entró, su categoría y marca. */
  que: string[];
};

/**
 * Lo que no cuadró, juntando lo que tuvo la misma respuesta (Felipe 2026-11-16, maqueta `recibir-cierre-recibo-2026-11`): en ENV-000023 eran tres
 * filas iguales —«+138 Polos · Otro», «+58 Pantalones · Otro», «+7 Vestidos · Otro»— que dicen menos que una sola con las tres prendas. Se juntan las de
 * la misma clase (falta o sobra), la misma causa y la misma nota, en el orden en que llegan.
 */
export function noCuadroAgrupado(
  diferencias: readonly DiferenciaEnvio[],
  lineas: readonly { clave: ClaveLinea; conteo: { prendasEnStock?: string[] } | null }[],
): NoCuadro[] {
  const grupos = new Map<string, NoCuadro>();
  for (const d of diferencias) {
    if (d.cantidad <= 0) continue;
    const clave: ClaveLinea = d.despachoItemId ? `item:${d.despachoItemId}` : `extra:${d.extra ?? 0}`;
    const prendas = lineas.find((l) => l.clave === clave)?.conteo?.prendasEnStock ?? [];
    const que = prendas.length > 0 ? prendas : [[d.categoria, d.marca].filter(Boolean).join(" · ") || "Sin categoría"];
    const llave = [d.tipo, d.causa ?? "", d.nota ?? ""].join("|");
    const g = grupos.get(llave) ?? { tipo: d.tipo, causa: d.causa, nota: d.nota, cantidad: 0, que: [] };
    g.cantidad += d.cantidad;
    for (const q of que) if (!g.que.includes(q)) g.que.push(q);
    grupos.set(llave, g);
  }
  return [...grupos.values()];
}

export type VeredictoDelCerrado = {
  titulo: string;
  texto: string;
  /** La insignia al lado del título; `null` si el botón ya dice lo que sigue. */
  chip: { tono: "verde" | "neutro"; texto: string } | null;
  /** El botón que lleva a terminar lo primero de «Para después»; `null` si no hay nada pendiente o ya hay prendas para etiquetar. */
  accion: string | null;
};

/**
 * Qué dice el envío cerrado sobre el stock (formidable 2026-10-13, cambio 1). Con algo adentro: listas para etiquetar. Sin nada adentro y
 * con pendientes: un veredicto —están guardadas pero todavía no se pueden vender— y la acción que lo resuelve. La prueba ciega esperaba ver
 * sus prendas en el inventario y no leyó «Todavía nada entró al stock» como «falta esto». Siempre «prendas» (no la categoría: «las 5
 * polos» no concuerda).
 */
export function veredictoDelCerrado(lineas: readonly LineaParaContar[], pendientes: readonly ParaDespues[]): VeredictoDelCerrado {
  const { enStock } = cifrasDelEnvio(lineas);
  if (enStock > 0) {
    return {
      titulo: `${textoPrendas(enStock)} ya ${enStock === 1 ? "está" : "están"} en el stock del almacén`,
      texto: `${enStock === 1 ? "Es la que ya tiene" : "Son las que ya tienen"} tallas y colores. Todo llegó sin etiqueta: lo que sigue es imprimir la etiqueta de precio y colgarlas.`,
      chip: { tono: "verde", texto: "Listas para etiquetar" },
      accion: null,
    };
  }
  const guardadas = pendientes.reduce((a, p) => a + p.cantidad, 0);
  if (guardadas === 0) {
    return { titulo: "Nada entró al stock", texto: "En este envío no se contó ninguna prenda.", chip: { tono: "neutro", texto: "Sin prendas" }, accion: null };
  }
  const una = guardadas === 1;
  const tipos = new Set(pendientes.map((p) => p.tipo));
  const solo = tipos.size === 1 ? pendientes[0].tipo : null;
  const falta =
    solo === "separar"
      ? una ? "decir qué modelo es, con su talla y su color" : "decir qué modelo es cada una, con su talla y su color"
      : solo === "detalle"
        ? una ? "ponerle su talla y su color" : "ponerles su talla y su color"
        : solo === "crear"
          ? una ? "crearla en el catálogo, con su talla y su color" : "crearlas en el catálogo, con su talla y su color"
          : "terminar lo de abajo: qué modelo es cada una, su talla y su color";
  const primera = pendientes[0].tipo;
  // Con un solo pendiente, su «Hacer ahora» está justo abajo: un segundo botón que hace lo mismo hizo dudar a la prueba ciega
  // (formidable, lista aparte del 2026-10-14; Felipe mandó resolverla). Con dos o más, el botón lleva al primero.
  const unSoloPendiente = pendientes.length === 1;
  return {
    titulo: una ? "La prenda está guardada, pero todavía no se puede vender" : `Las ${guardadas.toLocaleString("es-PE")} prendas están guardadas, pero todavía no se pueden vender`,
    texto: `${una ? "Está" : "Están"} en el almacén. Para ${una ? "venderla" : "venderlas"} falta ${falta}.${unSoloPendiente ? " Se hace abajo, con «Hacer ahora»." : ""}`,
    chip: null,
    accion: unSoloPendiente
      ? null
      : primera === "separar" ? (una ? "Separarla ahora" : "Separarlas ahora") : primera === "detalle" ? (una ? "Ponerle tallas ahora" : "Ponerles tallas ahora") : una ? "Crearla ahora" : "Crearlas ahora",
  };
}

/** La insignia de la cabecera (maqueta A: «1 fardo en camino», «6 pendientes del fardo»): en qué está el envío, en una línea. */
export function insigniaDelEnvio(estado: string, pendientes: number): { tono: "pizarra" | "ambar" | "verde" | "neutro"; texto: string } {
  if (estado === "en_camino") return { tono: "pizarra", texto: "En camino" };
  if (estado === "abierto") return { tono: "ambar", texto: "Contando" };
  if (estado === "cerrado") return pendientes > 0 ? { tono: "pizarra", texto: `${pendientes} ${pendientes === 1 ? "pendiente" : "pendientes"} del envío` } : { tono: "verde", texto: "Recibido" };
  return { tono: "neutro", texto: "Anulado" };
}

/**
 * La columna «Para después» del cierre (maqueta A): qué queda guardado de una línea y por qué, una frase por cosa —una prenda sin tallas,
 * las nuevas (descritas o no) y lo que nadie separó—. Vacía si todo entra al stock.
 */
export function detalleParaDespues(l: LineaParaContar): string[] {
  const c = l.conteo;
  if (!c) return [];
  const cat = (l.categoria?.nombre ?? "prendas").toLowerCase();
  const r: string[] = [];
  for (const p of c.separado.prendas) if (p.variantes === null && p.cantidad > 0) r.push(`${p.nombre ?? "Prenda"} · ${p.cantidad} sin tallas ni colores`);
  for (const n of c.separado.nuevas) {
    if (n.cantidad <= 0) continue;
    r.push(n.descripcion ? `${n.descripcion} · ${n.cantidad} por crear` : `${n.cantidad} ${cat} ${n.cantidad === 1 ? "nueva" : "nuevas"} por crear`);
  }
  const sinSeparar = Math.max(0, contadasDe(l) - (c.enStock ?? 0) - totalSeparado(c.separado));
  if (sinSeparar > 0) r.push(`${sinSeparar} ${cat} sin separar`);
  return r;
}

/** Una combinación que entró al stock de un envío, con lo bueno (lo dañado queda en cuarentena y no se etiqueta). */
export type CombinacionQueEntro = { varianteId: string; talla: string | null; color: string | null; cantidad: number };
export type PrendaQueEntro = { nombre: string; cantidad: number; combinaciones: CombinacionQueEntro[] };

/**
 * Lo que entró al stock de un envío, prenda por prenda y talla por talla (Felipe 2026-11-07: «ahí debe salir el detalle»), para elegir de cuáles
 * imprimir la etiqueta. Junta las varias entradas de una misma combinación (se pudo recibir en dos veces) y deja fuera lo que no tiene combinación.
 * Las prendas van de la que más entró a la que menos; las combinaciones, por color y talla.
 */
export function loQueEntroPorPrenda(recibidos: readonly Pick<RecibidoEnvio, "varianteId" | "prenda" | "talla" | "color" | "cantidad" | "danadas">[] | null): PrendaQueEntro[] {
  const prendas = new Map<string, Map<string, CombinacionQueEntro>>();
  for (const r of recibidos ?? []) {
    const buenas = r.cantidad - r.danadas;
    if (!r.varianteId || buenas <= 0) continue;
    const nombre = r.prenda ?? "Prenda";
    const combos = prendas.get(nombre) ?? new Map<string, CombinacionQueEntro>();
    const ya = combos.get(r.varianteId);
    combos.set(r.varianteId, { varianteId: r.varianteId, talla: r.talla, color: r.color, cantidad: (ya?.cantidad ?? 0) + buenas });
    prendas.set(nombre, combos);
  }
  return [...prendas.entries()]
    .map(([nombre, combos]) => {
      // Por color y, dentro de cada color, las tallas como se leen en tienda (S, M, L), igual que las etiquetas.
      const combinaciones = [...combos.values()].sort((a, b) => (a.color ?? "").localeCompare(b.color ?? "", "es") || ordenTalla(a.talla ?? "", b.talla ?? ""));
      return { nombre, cantidad: combinaciones.reduce((s, c) => s + c.cantidad, 0), combinaciones };
    })
    .sort((a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre, "es"));
}

/** Lo que entró de UNA prenda, en tabla: un color por fila y una talla por columna (Felipe 2026-11-16, maqueta `recibir-cierre-recibo-2026-11`). Con 70 casillas
 *  sueltas no se veía lo raro —un polo con «Estándar» además de S, M y L, un color sin su L—; en tabla salta a la vista. Cada celda lleva su variante,
 *  para elegir de cuáles imprimir la etiqueta. Sin talla es «Única»; sin color, «Sin color». */
export type MatrizQueEntro = {
  tallas: string[];
  filas: { color: string; celdas: Record<string, { varianteId: string; cantidad: number }>; total: number }[];
};
export function matrizDeLoQueEntro(p: Pick<PrendaQueEntro, "combinaciones">): MatrizQueEntro {
  const tallas = [...new Set(p.combinaciones.map((c) => c.talla?.trim() || "Única"))].sort(ordenTalla);
  const filas = new Map<string, MatrizQueEntro["filas"][number]>();
  for (const c of p.combinaciones) {
    const color = c.color?.trim() || "Sin color";
    const talla = c.talla?.trim() || "Única";
    const f = filas.get(color) ?? { color, celdas: {}, total: 0 };
    const ya = f.celdas[talla];
    f.celdas[talla] = ya ? { varianteId: ya.varianteId, cantidad: ya.cantidad + c.cantidad } : { varianteId: c.varianteId, cantidad: c.cantidad };
    f.total += c.cantidad;
    filas.set(color, f);
  }
  return { tallas, filas: [...filas.values()] };
}

/** Las etiquetas de lo elegido: una por prenda buena de cada combinación marcada (`/etiquetas-de-precio?unidades=…&envio=…`). Sin nada marcado, `null`. */
export function urlEtiquetasDeLoQueEntro(despachoId: string, prendas: readonly PrendaQueEntro[], marcadas: ReadonlySet<string>): { href: string; etiquetas: number } | null {
  const elegidas = prendas.flatMap((p) => p.combinaciones).filter((c) => marcadas.has(c.varianteId));
  if (elegidas.length === 0) return null;
  return {
    href: `/etiquetas-de-precio?unidades=${elegidas.map((c) => `${c.varianteId}:${c.cantidad}`).join(",")}&envio=${despachoId}`,
    etiquetas: elegidas.reduce((s, c) => s + c.cantidad, 0),
  };
}

/** Lo que entró al stock del envío y lo que falta: las dos cifras del cierre. */
export function cifrasDelEnvio(lineas: readonly LineaParaContar[]): { contadas: number; enStock: number; porDetallar: number; dijeron: number | null } {
  let contadas = 0;
  let enStock = 0;
  let dijeron = 0;
  let conGuia = false;
  for (const l of lineas) {
    contadas += contadasDe(l);
    enStock += l.conteo?.enStock ?? 0;
    if (l.dijeron != null) {
      dijeron += l.dijeron;
      conGuia = true;
    }
  }
  return { contadas, enStock, porDetallar: Math.max(0, contadas - enStock), dijeron: conGuia ? dijeron : null };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// «Hacer ahora» (`resolver_pendiente_envio`), reabrir y sin aviso
// ---------------------------------------------------------------------------------------------------------------------------------

export type ArgsResolverPendiente = {
  p_despacho_id: string;
  p_despacho_item_id: string | null;
  p_extra_posicion: number | null;
  p_pendiente_id: string | null;
  /** Lo separado y, si quien termina lo pendiente cambió el costo de alguna prenda (ADR-0519), `costos`: `{ producto: costo }` de esas prendas. */
  p_separado: ReturnType<typeof separadoParaBase> & { costos?: Record<string, number>; confirma_montos?: number[] };
  p_confirma_costo: boolean;
  p_token: string;
};

export function argsResolverPendiente(p: {
  despachoId: string;
  linea: Pick<LineaParaContar, "linea" | "conteo">;
  pendienteId: string | null;
  separado: Separado;
  /** El costo propio de las prendas que se identifican ahora (`costosDeHacerAhora`); sin nada, no va y la base hace lo de siempre. */
  costos?: Readonly<Record<string, number>>;
  confirmaCosto?: boolean;
  /** ADR-0668 (A4): los montos que la persona confirmó con «Sí, pagué»; la base acepta un costo dudoso solo si es uno de ellos. */
  confirmaMontos?: readonly number[];
  token: string;
}): ArgsResolverPendiente {
  return {
    p_despacho_id: p.despachoId,
    p_despacho_item_id: p.linea.linea?.id ?? null,
    p_extra_posicion: p.linea.linea ? null : (p.linea.conteo?.extraPosicion ?? null),
    p_pendiente_id: p.pendienteId,
    p_separado: {
      ...separadoParaBase(p.separado),
      ...(p.costos && Object.keys(p.costos).length > 0 ? { costos: { ...p.costos } } : {}),
      ...(p.confirmaMontos && p.confirmaMontos.length > 0 ? { confirma_montos: [...p.confirmaMontos] } : {}),
    },
    p_confirma_costo: p.confirmaCosto ?? false,
    p_token: p.token,
  };
}

// ---- El costo de cada prenda en «Hacer ahora» (ADR-0519 sobre ADR-0393, Felipe 2026-10-27) -----------------------------------------

/**
 * El costo con el que una prenda entra en «Hacer ahora» si nadie lo toca, como se escribe en el campo: el suyo propio que ya quedó en el conteo
 * (o el que se le puso por su descripción cuando era una prenda nueva todavía sin crear: `descripcionNueva`), y si no, el de su línea.
 */
export function costoInicialDePrenda(
  l: Pick<LineaParaContar, "linea" | "conteo"> | null,
  productoId: string,
  descripcionNueva: string | null = null,
): string {
  return costoComoTexto(costoDePrendaEnLinea(l, productoId, descripcionNueva));
}

/** Lo que cuesta una prenda en su línea, como número: el suyo propio que ya quedó en el conteo (`productoId`, o `descripcionNueva` si todavía no se crea) o, si no tiene, el de la línea. */
export function costoDePrendaEnLinea(l: Pick<LineaParaContar, "linea" | "conteo"> | null, productoId: string | null, descripcionNueva: string | null = null): number | null {
  const propios = l?.conteo?.costosPrendas ?? {};
  const propio = productoId && Object.hasOwn(propios, productoId) ? propios[productoId] : descripcionNueva ? propios[claveCostoDeNueva(descripcionNueva)] : undefined;
  return propio ?? l?.conteo?.costoUnitario ?? l?.linea?.costoUnitario ?? null;
}

/**
 * Los costos que se escribieron para las prendas que se identifican ahora (una vez por prenda): cuáles se mandan a la base (un monto válido y
 * distinto de lo que la prenda ya costaba; vacío o igual, no), cuáles son un cambio que se confirma, y cuáles están mal escritos (se dicen junto
 * al campo y frenan el guardado). `escritos` trae solo lo que la persona tocó; `inicial` es lo que dice el campo sin tocarlo.
 */
export function costosDeHacerAhora(
  prendas: readonly { productoId: string; nombre: string | null; codigo: string | null }[],
  escritos: Readonly<Record<string, string>>,
  inicial: (productoId: string) => string,
): { costos: Record<string, number>; cambios: (CambioDePrecio & { productoId: string })[]; problemas: { productoId: string; nombre: string; texto: string }[] } {
  const costos: Record<string, number> = {};
  const cambios: (CambioDePrecio & { productoId: string })[] = [];
  const problemas: { productoId: string; nombre: string; texto: string }[] = [];
  const vistos = new Set<string>();
  for (const p of prendas) {
    if (vistos.has(p.productoId) || !Object.hasOwn(escritos, p.productoId)) continue;
    vistos.add(p.productoId);
    const nombre = p.nombre ?? p.codigo ?? "La prenda";
    const lectura = leerCostoCierre(escritos[p.productoId] ?? "");
    if (lectura.problema) {
      problemas.push({ productoId: p.productoId, nombre, texto: lectura.problema });
      continue;
    }
    const cambio = cambioDePrecioDeCompra(nombre, inicial(p.productoId), escritos[p.productoId] ?? "");
    if (!cambio) continue;
    costos[p.productoId] = cambio.despues;
    cambios.push({ ...cambio, productoId: p.productoId });
  }
  return { costos, cambios, problemas };
}

/**
 * El costo que una prenda ya tiene en el catálogo (Felipe 2026-11-07: «el costo y el precio siempre deben salir juntos»): el que más se repite
 * entre sus combinaciones activas, como el precio de hoy. Un 0 no cuenta: es la combinación que nació sin costo, no un costo. Sin ninguno, `null`.
 */
export function costoDeCatalogo(prenda: Pick<PrendaRecepcion, "variantes"> | null | undefined): number | null {
  const cuenta = new Map<number, number>();
  for (const v of prenda?.variantes ?? []) if (v.costo != null && v.costo > 0) cuenta.set(v.costo, (cuenta.get(v.costo) ?? 0) + 1);
  let mejor: number | null = null;
  let veces = 0;
  // Si empatan, el menor: el mismo criterio que el precio «normal» de una prenda.
  for (const [v, n] of [...cuenta.entries()].sort((x, y) => x[0] - y[0])) {
    if (n > veces) {
      mejor = v;
      veces = n;
    }
  }
  return mejor;
}

/**
 * Lo que dice cada campo de costo sin que la persona lo toque, en «Hacer ahora»: el costo que la prenda ya tiene en este conteo o en su línea y, si
 * no tiene ninguno, el de su catálogo. Ese costo de catálogo se guarda con lo que entra, porque se ve en el campo: quien lo deja así lo está aceptando
 * (si no se mandara, entraría sin costo mostrando uno). No se confirma como un cambio, porque no cambia nada de la prenda.
 * Devuelve lo escrito más los costos de catálogo de las prendas que nadie tocó y no tenían costo.
 */
export function costosConCatalogo(
  prendas: readonly { productoId: string }[],
  escritos: Readonly<Record<string, string>>,
  inicial: (productoId: string) => string,
  deCatalogo: (productoId: string) => number | null,
): Record<string, string> {
  const efectivos: Record<string, string> = { ...escritos };
  for (const p of prendas) {
    if (Object.hasOwn(efectivos, p.productoId) || inicial(p.productoId).trim()) continue;
    const c = deCatalogo(p.productoId);
    if (c !== null) efectivos[p.productoId] = costoComoTexto(c);
  }
  return efectivos;
}

/**
 * Los cambios de costo que la base NO dejó anotados: la respuesta trae el conteo de la línea con el costo de cada prenda, y si lo que se mandó no
 * está ahí es que la base todavía no acepta el costo desde «Hacer ahora» (la migración sin pegar la deja pasar sin error y sin hacer nada). Sin
 * respuesta no se puede saber: no se alarma.
 */
export function costosSinGuardar<T extends { productoId: string; despues: number }>(cambios: readonly T[], conteo: Pick<ConteoDeLinea, "costosPrendas"> | null): T[] {
  if (!conteo) return [];
  return cambios.filter((c) => conteo.costosPrendas[c.productoId] !== c.despues);
}

/** Lo que hay que saber del dinero antes de confirmar en «Hacer ahora»: el costo (si cambia) y el precio de venta (si cambia). */
export function avisoDeConfirmarHacerAhora(cambios: readonly CambioDePrecio[]): string {
  const costo = "El costo cambia lo que cuesta lo que entra ahora, y queda para lo que falte de esa prenda; lo ya recibido no se toca.";
  const venta = "El precio de venta rige desde ahora: lo ya vendido no cambia. Queda en el historial de la prenda.";
  const partes = [cambios.some((c) => c.tipo === "compra") ? costo : null, cambios.some((c) => c.tipo === "venta") ? venta : null].filter((t): t is string => t !== null);
  return partes.join(" ");
}

export function leerResuelto(data: unknown): { entraron: number; quedaronPendientes: number; repetido: boolean; conteo: ConteoDeLinea | null } | null {
  const r = objeto(Array.isArray(data) ? data[0] : data);
  if (!r) return null;
  return { entraron: entero(r.entraron), quedaronPendientes: entero(r.quedaron_pendientes), repetido: booleano(r.repetido) ?? false, conteo: leerConteoDeLinea(r.linea) };
}

/**
 * ¿Se puede corregir la categoría o la marca de este «por crear»? Sí, con y sin aviso. Fuera de la guía el modelo pasa a otra línea; en una línea del aviso se
 * corrige la línea entera (llegaron shorts y el aviso decía jeans, Felipe 2026-11-07): `cambiar_linea_de_pendiente` lo niega si algo de ella ya entró al stock.
 */
export function sePuedeCambiarCategoria(item: Pick<ParaDespues, "tipo">, linea: { linea: unknown } | null): boolean {
  return item.tipo === "crear" && !!linea;
}

export type ArgsLigarPrenda = { p_despacho_id: string; p_pendiente_id: string; p_producto_id: string };

/**
 * «Crear ahora» crea la prenda en el catálogo antes de pedir sus tallas. Si la persona deja las tallas «para después», el pendiente tiene que
 * decirlo: pasa de «por crear» a «sin tallas» de esa prenda (`ligar_prenda_a_pendiente`). Solo un pendiente «crear» espera una prenda; un
 * «detalle» ya la tiene y lo sin separar no es un pendiente: ahí no hay nada que ligar (`null`).
 */
export function argsLigarPrenda(despachoId: string, item: ParaDespues, productoId: string): ArgsLigarPrenda | null {
  return item.tipo === "crear" ? { p_despacho_id: despachoId, p_pendiente_id: item.pendiente.id, p_producto_id: productoId } : null;
}

/**
 * Qué pasó al ligar: «ligado» (el pendiente pasó a «sin tallas»), «sin_cambio» (ya tenía su prenda, o ya se terminó mientras tanto),
 * «no_disponible» (la base todavía no tiene la función: la web se publica antes de pegar la migración, y entonces todo sigue como antes)
 * o «fallo» (cualquier otra cosa: la prenda quedó creada igual, pero «Para después» seguirá diciendo «por crear»).
 */
export type ResultadoDeLigar = "ligado" | "sin_cambio" | "no_disponible" | "fallo";

export function resultadoDeLigar(data: unknown, error: { code?: string | null; hint?: string | null } | null | undefined): ResultadoDeLigar {
  if (error) {
    // PGRST202 (PostgREST) y 42883 (Postgres): la función no existe todavía.
    if (error.code === "PGRST202" || error.code === "42883") return "no_disponible";
    return error.hint === "pendiente_ya_resuelto" ? "sin_cambio" : "fallo";
  }
  const r = objeto(Array.isArray(data) ? data[0] : data);
  const ligado = r ? booleano(r.ligado) : null;
  return ligado === null ? "fallo" : ligado ? "ligado" : "sin_cambio";
}

/** El aviso cuando no se pudo dejar la prenda en «Para después»: la prenda existe, y cómo se arregla. */
export const AVISO_PRENDA_SIN_LIGAR = {
  titulo: "La prenda se creó, pero «Para después» todavía la muestra como por crear",
  detalle: "Se arregla al ponerle tallas y colores. La encuentras también en Catálogo ▸ Productos.",
} as const;

/** «4 prendas entraron al stock» / «2 quedaron por crear». */
export function textoResuelto(r: { entraron: number; quedaronPendientes: number }): string {
  const partes = [];
  if (r.entraron) partes.push(`${textoPrendas(r.entraron)} ${r.entraron === 1 ? "entró" : "entraron"} al stock`);
  if (r.quedaronPendientes) partes.push(`${r.quedaronPendientes} ${r.quedaronPendientes === 1 ? "quedó" : "quedaron"} para después`);
  return partes.join(" · ") || "Listo";
}

/** Por qué no se puede reabrir, en palabras de tienda (la pista de `fn_envio_reabrir_bloqueo`). */
export function textoNoSeReabre(porQueNo: string | null): string {
  if (porQueNo === "reabrir_deuda_resuelta") return "Compras ya resolvió parte de lo que faltó: la corrección la hace Compras";
  if (porQueNo === "reabrir_reposicion_saldo") return "Lo de más de este envío ya saldó lo que el proveedor debía: la corrección la hace Compras";
  // ADR-0480 (actividad 7): lo recibido ya es del comprobante de la compra.
  // Una compra de «Mis compras» pasa sola a los libros al cerrar el conteo (ADR-0574): nadie de Compras hizo nada, así que no se le culpa.
  // Felipe 2026-11-13: un envío se deshace solo mientras va «En camino» (lo anula quien compró, en Mis envíos); recibido, ya no se reabre.
  if (porQueNo === "reabrir_papel_completado") return "Esta compra pasó a los libros al cerrar el conteo, así que este envío ya no se reabre. Si algo quedó mal, avísale a Compras";
  return "Ya no se puede reabrir";
}

export const leerEnvioAbierto = (data: unknown): { despachoId: string; numero: string | null; version: number | null; repetido: boolean } | null => {
  const r = objeto(Array.isArray(data) ? data[0] : data);
  const id = r ? texto(r.despacho_id) : null;
  return r && id ? { despachoId: id, numero: texto(r.numero), version: cifra(r.version), repetido: booleano(r.repetido) ?? false } : null;
};

// ---------------------------------------------------------------------------------------------------------------------------------
// El aviso de la sede (decisión 4: Inicio, la cabecera de Recibir y Catálogo ▸ Productos ▸ Por crear)
// ---------------------------------------------------------------------------------------------------------------------------------

export type PendientesDeLaSede = {
  porSeparar: number;
  porDetallar: number;
  porCrear: number;
  total: number;
  desde: string | null;
  envios: { despachoId: string; numero: string | null; cerradoEn: string | null; porSeparar: number; porDetallar: number; porCrear: number }[];
};

export const SIN_PENDIENTES: PendientesDeLaSede = { porSeparar: 0, porDetallar: 0, porCrear: 0, total: 0, desde: null, envios: [] };

export function leerPendientesDeLaSede(data: unknown): PendientesDeLaSede {
  const r = objeto(Array.isArray(data) ? data[0] : data);
  if (!r) return SIN_PENDIENTES;
  return {
    porSeparar: entero(r.por_separar),
    porDetallar: entero(r.por_detallar),
    porCrear: entero(r.por_crear),
    total: entero(r.total),
    desde: texto(r.desde),
    envios: lista(r.envios)
      .map((e) => {
        const o = objeto(e);
        const id = o ? texto(o.despacho_id) : null;
        return o && id
          ? { despachoId: id, numero: texto(o.numero), cerradoEn: texto(o.cerrado_en), porSeparar: entero(o.por_separar), porDetallar: entero(o.por_detallar), porCrear: entero(o.por_crear) }
          : null;
      })
      .filter((e): e is PendientesDeLaSede["envios"][number] => e !== null),
  };
}

/**
 * Cuántos días lleva lo más antiguo (para el tono del aviso: más de 7 días es lo que ADR-0393 vigila). Días de CALENDARIO de Lima, no bloques de 24 h
 * (auditoría 2026-11-12): un envío cerrado ayer a las 18:00 y mirado hoy a las 09:00 decía «11/11» y «hoy» en la misma celda.
 */
export function diasDesde(desde: string | null, hoy: Date = new Date()): number | null {
  const dia = diaLima(desde);
  return dia ? Math.max(0, diasEntreFechas(dia, hoyLima(hoy))) : null;
}

/**
 * Lo que se escribe en la caja del contador. Vacío NO es 0: es «todavía escribiendo», y no se guarda nada (chaos 2026-10-13: borrar para
 * reescribir guardaba un 0, y una categoría de fuera de la guía en 0 desaparecía de la lista con la persona escribiendo).
 *
 * Se cuentan prendas enteras: «1.5» y «-5» no son una cantidad, y lo que no se entiende no se arregla por su cuenta (Felipe 2026-11-03; /chaos: borrarle a «1.5» el punto al teclearlo guardaba 15, «1e3»
 * daba 13 y «99999999» se cortaba en 99,999, todo sin que nadie lo notara). Todo se queda en la caja como se escribió, `contadas` es `null` y `problema` dice por qué. Una coma o un punto seguidos de
 * tres cifras son un millar («12,000», como se lee en pantalla). Hasta 5 cifras, lo que la base acepta (`TOPES_CONTEO`): un modelo puede llegar por miles.
 */
export function leerContadas(t: string): { texto: string; contadas: number | null; problema: string | null } {
  // «1 200» son miles; «12 34» son dos celdas pegadas de una hoja de cálculo, y no se adivina.
  const sinMiles = sinBlancosDeMiles(t);
  const escrito = (sinMiles ?? t.trim()).slice(0, 16);
  if (escrito === "") return { texto: "", contadas: null, problema: null };
  if (sinMiles === null || !/^(\d+|\d{1,3}([.,]\d{3})+)$/.test(escrito)) return { texto: escrito, contadas: null, problema: "Solo números enteros" };
  const texto = escrito.replace(/[.,]/g, "");
  const contadas = Number(texto);
  return contadas > TOPES_CONTEO.contadas ? { texto: escrito, contadas: null, problema: `Hasta ${TOPES_CONTEO.contadas.toLocaleString("es-PE")} por modelo` } : { texto, contadas, problema: null };
}

/**
 * Las categorías que se ven en la lista del conteo: las de la guía, lo de fuera de la guía con algo contado, lo agregado en esta visita
 * (aunque esté en 0) y la que se está contando (aunque la persona la haya bajado a 0: si se va de la lista, no la puede volver a subir).
 */
export function lineasALaVista(lineas: readonly LineaParaContar[], agregados: ReadonlySet<string>, foco: ClaveLinea | null): LineaParaContar[] {
  return lineas.filter((l) => lineaVisible(l) || agregados.has(l.clave) || l.clave === foco);
}

/**
 * El error de un guardado de la recepción en palabras de tienda. La base ya habla castellano (sus pistas `recepcion_*`); la red caída no
 * se muestra cruda. Se puede decir que vuelva a intentar sin miedo aunque no se sepa si llegó a guardarse: los guardados de una sola vez llevan
 * su token y un conteo se escribe sobre su propia línea, así que un reintento no repite nada. Lo único sin token es ANOTAR algo nuevo fuera de la
 * guía (`guardar_conteo_envio` sin posición): un reintento deja otra línea en 0, que no se ve y el cierre ignora, y su hoja no usa este mensaje.
 */
export function mensajeAlGuardar(error: { message?: string | null; hint?: string | null; code?: string | null; details?: string | null } | null | undefined, contexto: string): string {
  const deLaRecepcion = mensajeDeLaRecepcion(error);
  if (deLaRecepcion) return deLaRecepcion;
  const e = error ? { message: error.message ?? "", code: error.code ?? null, details: error.details ?? null, hint: error.hint ?? null } : null;
  if (e && esFalloDeRed(e)) {
    return `Se cortó la conexión al ${contexto}: no sabemos si llegó a guardarse. Revisa el internet y vuelve a intentarlo: si ya se guardó, no se repite.`;
  }
  return traducirError(e, contexto);
}
