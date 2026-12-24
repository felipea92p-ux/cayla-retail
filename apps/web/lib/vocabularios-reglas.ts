// Los vocabularios del ERP que se guardan entre visitas (ADR-0765): qué se lee de cada tabla, en qué orden y cómo se sacan de ahí las
// listas que las pantallas pedían una por una. Lógica pura: la lectura (la puerta y la copia) vive en `lib/vocabularios.ts`.
//
// EL PROBLEMA (medido en producción el 2026-12-22, hallazgo H5). Cada pantalla le hace decenas de consultas a una base de 2 núcleos, y
// varias son siempre las mismas listas chicas: las categorías se leían en 28 lugares del código, las sedes en 26, los colores en 19,
// las familias en 16. Solas tardan menos de 1 ms; en producción su media es de 34 ms, casi todo espera de turno.
//
// CÓMO SE GUARDA. De cada tabla se guardan TODAS las filas (activas o no) con las columnas de su definición, en el orden que pone la
// base. Cada pantalla saca lo suyo de ahí (las activas, las de una sede, las aprobadas) con las funciones de abajo. Lo guardado son las
// filas tal como las devuelve la base: nada se transforma antes de guardar, así que la forma de la copia la dicen las columnas y el
// orden, y los dos van en la llave (`formaDe`). Cambiar una columna cambia la llave sola: nadie lee una copia armada con la forma vieja.
//
// QUÉ PUEDE SER UN VOCABULARIO (la regla de `lib/copia-por-version.ts`). Solo una tabla que:
//   1. sube la versión del catálogo al escribirse (el disparador `catalogo_version_cambio`: 20260923184300 y 20261223035000), y
//   2. toda cuenta con acceso a Retail lee igual (su política de lectura es `fn_tiene_acceso_retail()`, sin mirar la fila).
// Una tabla que una venta escribe, o cuya política depende de la cuenta o de la sede, NO entra. Lo vigilan
// `lib/vocabularios-reglas.test.ts` (la migración) y `scripts/pruebas/vocabularios_version.mjs` (la base).

import type { Database } from "@cayla-retail/database";

type Tablas = Database["retail"]["Tables"];

/** Las tablas que se guardan. */
export type TablaDeVocabulario =
  | "categorias"
  | "ubicaciones"
  | "colores"
  | "familias"
  | "marcas"
  | "proveedores"
  | "tallas"
  | "tejidos"
  | "patrones"
  | "sububicaciones"
  | "categoria_tallas";

/** Qué se lee de una tabla: sus columnas y el orden, que lo pone la BASE (un texto ordenado aquí no saldría igual: la base ordena «Ñ» y las tildes a su manera). */
export type Vocabulario<T extends TablaDeVocabulario = TablaDeVocabulario, C extends string = string> = {
  tabla: T;
  /** Cómo se nombra en un error («las categorías»): termina en un registro que alguien lee con prisa. */
  que: string;
  columnas: readonly C[];
  /** Único y total (termina en la llave de la tabla): la lectura va por páginas y dos páginas no pueden repetir ni saltarse filas. */
  orden: readonly C[];
};

/** Una fila de un vocabulario: las columnas de su definición, con los tipos de la base. */
export type FilaDe<V> = V extends Vocabulario<infer T, infer C> ? Pick<Tablas[T]["Row"], C & keyof Tablas[T]["Row"]> : never;

function definir<T extends TablaDeVocabulario, const C extends keyof Tablas[T]["Row"] & string>(
  tabla: T,
  que: string,
  columnas: readonly C[],
  orden: readonly NoInfer<C>[],
): Vocabulario<T, C> {
  return { tabla, que, columnas, orden };
}

// Las definiciones. La prueba de la base (`scripts/pruebas/vocabularios_version.mjs`) las importa de aquí para pedir las mismas
// columnas con una cuenta de líder, una integrante y una terminal, y comprobar que las tres reciben lo mismo.
export const CATEGORIAS = definir("categorias", "las categorías", ["id", "nombre", "prefijo", "familia", "activo", "categoria_padre_id", "temporada", "notas"], ["nombre", "id"]);
export const UBICACIONES = definir("ubicaciones", "las ubicaciones", ["id", "nombre", "tipo", "activo", "meta_venta_diaria", "hora_cierre", "whatsapp_numero", "created_at"], ["nombre", "id"]);
export const COLORES = definir("colores", "los colores", ["codigo", "nombre", "hex", "familia_color", "tipo", "componentes", "activo", "orden", "sinonimos", "pantone_tcx", "descripcion", "estado", "notas"], ["nombre", "codigo"]);
export const FAMILIAS = definir("familias", "las familias", ["codigo", "nombre", "activo", "orden", "exige_tejido_patron", "entra_a_motores"], ["nombre", "codigo"]);
export const MARCAS = definir("marcas", "las marcas", ["id", "nombre", "activo"], ["nombre", "id"]);
export const PROVEEDORES = definir("proveedores", "los proveedores", ["id", "nombre", "ruc", "rubros", "tipo", "activo", "contacto", "telefono", "forma_pago_preferida", "plazo_credito_dias"], ["nombre", "id"]);
export const TALLAS = definir("tallas", "las tallas", ["id", "valor", "activo", "estado", "notas"], ["valor", "id"]);
export const TEJIDOS = definir("tejidos", "los tejidos", ["id", "nombre", "activo", "estado", "notas", "imagen_muestra_url", "descripcion_dibujo"], ["nombre", "id"]);
export const PATRONES = definir("patrones", "los patrones", ["id", "nombre", "activo", "estado", "notas", "imagen_muestra_url", "descripcion_dibujo"], ["nombre", "id"]);
export const SUBUBICACIONES = definir("sububicaciones", "las sububicaciones", ["id", "ubicacion_id", "nombre", "tipo", "lugar"], ["nombre", "id"]);
export const CATEGORIA_TALLAS = definir("categoria_tallas", "las tallas de cada categoría", ["categoria_id", "talla_id", "habitual"], ["categoria_id", "talla_id"]);

/** @internal Todas las definiciones: las pruebas las recorren para cruzarlas con la migración y con los tipos de la base. */
export const VOCABULARIOS: readonly Vocabulario[] = [CATEGORIAS, UBICACIONES, COLORES, FAMILIAS, MARCAS, PROVEEDORES, TALLAS, TEJIDOS, PATRONES, SUBUBICACIONES, CATEGORIA_TALLAS];

export type FilaUbicacion = FilaDe<typeof UBICACIONES>;
export type FilaTalla = FilaDe<typeof TALLAS>;
export type FilaSububicacion = FilaDe<typeof SUBUBICACIONES>;
export type FilaCategoriaTalla = FilaDe<typeof CATEGORIA_TALLAS>;

/** La forma de lo guardado, para la llave de la copia: las columnas y el orden. Si cambia cualquiera de los dos, la llave es otra. */
export function formaDe(v: Vocabulario): string {
  return `${v.columnas.join(",")};${v.orden.join(",")}`;
}

// ── Lo que cada pantalla saca de la lista guardada ────────────────────────────────────────────────────────────────────────────────
// Cada función dice a qué consulta de antes equivale. Ninguna vuelve a ordenar un TEXTO: conservan el orden de la base.

/** `.eq("activo", true)`. */
export function activas<T extends { activo: boolean }>(filas: readonly T[]): T[] {
  return filas.filter((f) => f.activo);
}

/**
 * `.order("orden").order("nombre")`, exacto: las filas ya vienen por nombre en el orden de la base, y ordenar por un NÚMERO es
 * estable (lo que empata en `orden` conserva su lugar).
 */
export function enSuOrden<T extends { orden: number }>(filas: readonly T[]): T[] {
  return [...filas].sort((a, b) => a.orden - b.orden);
}

/** Lo que se ofrece para elegir de un vocabulario con aprobación (tallas, tejidos, patrones): `.eq("activo", true).eq("estado", "aprobado")`. */
export function aprobadas<T extends { activo: boolean; estado: string }>(filas: readonly T[]): T[] {
  return filas.filter((f) => f.activo && f.estado === "aprobado");
}

/** Una sede activa, con lo que casi toda pantalla usa de ella. `getUbicaciones()` le suma a qué hora cierra hoy. */
export type SedeActiva = {
  id: string;
  nombre: string;
  tipo: "tienda" | "almacen" | "taller";
  activo: boolean;
  /** Meta de venta del día, en soles. Null = sin meta configurada (20260918080000). */
  metaVentaDiaria: number | null;
};

/** Las sedes activas, por nombre: `.eq("activo", true).order("nombre")` de `ubicaciones`. */
export function sedesActivasDe(filas: readonly FilaUbicacion[]): SedeActiva[] {
  return activas(filas).map((u) => ({
    id: u.id,
    nombre: u.nombre,
    tipo: u.tipo as SedeActiva["tipo"],
    activo: u.activo,
    metaVentaDiaria: u.meta_venta_diaria === null ? null : Number(u.meta_venta_diaria),
  }));
}

/** Las sububicaciones de UNA sede, por nombre: `.eq("ubicacion_id", id).order("nombre")`. */
export function sububicacionesDe(todas: readonly FilaSububicacion[], ubicacionId: string): { id: string; nombre: string; tipo: string | null }[] {
  return todas.filter((s) => s.ubicacion_id === ubicacionId).map(({ id, nombre, tipo }) => ({ id, nombre, tipo }));
}

/** Dónde deja la sede sus prendas dañadas (`sububicaciones.lugar` de su cuarentena, ADR-0564); `null` si no lo marcó o no separa dañadas. */
export function lugarDeDanadasDe(todas: readonly FilaSububicacion[], ubicacionId: string): string | null {
  return todas.find((s) => s.ubicacion_id === ubicacionId && s.tipo === "cuarentena")?.lugar?.trim() || null;
}

/** Las tallas que ofrece cada categoría y cuáles vienen marcadas: lo que daba `getEjesPorCategoria()` en `tallas` y `habituales`. */
export type TallasPorCategoria = {
  tallas: Record<string, { id: string; texto: string }[]>;
  /** Siempre un subconjunto de `tallas`. */
  habituales: Record<string, string[]>;
};

/**
 * Cruza `categoria_tallas` con las tallas que se ofrecen (activas y aprobadas): lo mismo que
 * `categoria_tallas ( categoria_id, habitual, talla:tallas!inner ( id, valor ) )` con `tallas.activo` y `tallas.estado = 'aprobado'`.
 * Una talla desactivada o sin aprobar no se ofrece aunque la categoría la tenga.
 */
export function tallasPorCategoriaDe(puente: readonly FilaCategoriaTalla[], tallas: readonly FilaTalla[]): TallasPorCategoria {
  const valorDe = new Map(aprobadas(tallas).map((t) => [t.id, t.valor]));
  const res: TallasPorCategoria = { tallas: {}, habituales: {} };
  for (const f of puente) {
    const valor = valorDe.get(f.talla_id);
    if (valor === undefined) continue;
    (res.tallas[f.categoria_id] ??= []).push({ id: f.talla_id, texto: valor });
    if (f.habitual) (res.habituales[f.categoria_id] ??= []).push(f.talla_id);
  }
  return res;
}
