import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  activas,
  aprobadas,
  CATEGORIAS,
  COLORES,
  enSuOrden,
  formaDe,
  lugarDeDanadasDe,
  sedesActivasDe,
  sububicacionesDe,
  tallasPorCategoriaDe,
  VOCABULARIOS,
  type FilaSububicacion,
  type FilaTalla,
  type FilaUbicacion,
} from "./vocabularios-reglas";

// Los vocabularios guardados (ADR-0765). Aquí, lo que no necesita la base: que cada lista que una pantalla saca de la copia sea la
// misma que pedía antes con su consulta, y que ningún vocabulario se defina sobre una tabla que no sube la versión del catálogo.

describe("lo que cada pantalla saca de la lista guardada", () => {
  it("activas: lo mismo que `.eq(\"activo\", true)`, en el orden en que vinieron", () => {
    const filas = [
      { id: "a", activo: true },
      { id: "b", activo: false },
      { id: "c", activo: true },
    ];
    expect(activas(filas).map((f) => f.id)).toEqual(["a", "c"]);
  });

  it("enSuOrden: `order by orden, nombre` — lo que empata en `orden` conserva el orden por nombre que puso la base", () => {
    // Como llegan de la base: por nombre. «Ñandú» va antes que «Oso» porque así ordena la base, no JavaScript.
    const porNombre = [
      { nombre: "Azul", orden: 2000 },
      { nombre: "Blanco", orden: 10 },
      { nombre: "Ñandú", orden: 2000 },
      { nombre: "Negro", orden: 20 },
      { nombre: "Oso", orden: 2000 },
    ];
    expect(enSuOrden(porNombre).map((f) => f.nombre)).toEqual(["Blanco", "Negro", "Azul", "Ñandú", "Oso"]);
    // No toca la lista guardada (la comparte toda la petición).
    expect(porNombre[0]!.nombre).toBe("Azul");
  });

  it("aprobadas: activas Y aprobadas, como se ofrecen las tallas, los tejidos y los patrones", () => {
    const filas = [
      { id: "1", activo: true, estado: "aprobado" },
      { id: "2", activo: true, estado: "pendiente" },
      { id: "3", activo: false, estado: "aprobado" },
      { id: "4", activo: true, estado: "rechazado" },
    ];
    expect(aprobadas(filas).map((f) => f.id)).toEqual(["1"]);
  });

  const sede = (x: Partial<FilaUbicacion>): FilaUbicacion => ({
    id: "s1", nombre: "Tienda Lima", tipo: "tienda", activo: true, meta_venta_diaria: null, hora_cierre: null, whatsapp_numero: null, created_at: "2026-01-01T00:00:00Z", ...x,
  });

  it("sedesActivasDe: solo las activas, con la meta como número (o null si no tiene)", () => {
    const sedes = sedesActivasDe([
      sede({ id: "s1", nombre: "Almacén", tipo: "almacen" }),
      sede({ id: "s2", nombre: "Tienda cerrada", activo: false, meta_venta_diaria: 900 }),
      sede({ id: "s3", nombre: "Tienda Trujillo", meta_venta_diaria: 1500.5 }),
    ]);
    expect(sedes).toEqual([
      { id: "s1", nombre: "Almacén", tipo: "almacen", activo: true, metaVentaDiaria: null },
      { id: "s3", nombre: "Tienda Trujillo", tipo: "tienda", activo: true, metaVentaDiaria: 1500.5 },
    ]);
  });

  const sub = (x: Partial<FilaSububicacion>): FilaSububicacion => ({ id: "x", ubicacion_id: "s1", nombre: "Piso", tipo: "piso_venta", lugar: null, ...x });
  const SUBS = [
    sub({ id: "a", nombre: "Almacén", tipo: "almacen_tienda" }),
    sub({ id: "c", nombre: "Cuarentena", tipo: "cuarentena", lugar: "  perchero detrás de caja " }),
    sub({ id: "r", ubicacion_id: "taller", nombre: "Mesa de corte", tipo: null }),
    sub({ id: "p", nombre: "Piso", tipo: "piso_venta" }),
    sub({ id: "q", ubicacion_id: "s2", nombre: "Cuarentena", tipo: "cuarentena", lugar: "" }),
  ];

  it("sububicacionesDe: las de UNA sede, con sus tres campos y en el orden por nombre de la base", () => {
    expect(sububicacionesDe(SUBS, "s1")).toEqual([
      { id: "a", nombre: "Almacén", tipo: "almacen_tienda" },
      { id: "c", nombre: "Cuarentena", tipo: "cuarentena" },
      { id: "p", nombre: "Piso", tipo: "piso_venta" },
    ]);
    expect(sububicacionesDe(SUBS, "taller")).toEqual([{ id: "r", nombre: "Mesa de corte", tipo: null }]);
    expect(sububicacionesDe(SUBS, "otra")).toEqual([]);
  });

  it("lugarDeDanadasDe: el lugar de la cuarentena de esa sede, sin espacios; null si no lo marcó o no tiene cuarentena", () => {
    expect(lugarDeDanadasDe(SUBS, "s1")).toBe("perchero detrás de caja");
    expect(lugarDeDanadasDe(SUBS, "s2")).toBeNull();
    expect(lugarDeDanadasDe(SUBS, "taller")).toBeNull();
  });

  it("tallasPorCategoriaDe: lo que daba `getEjesPorCategoria()` en tallas y habituales (solo tallas activas y aprobadas)", () => {
    const talla = (id: string, valor: string, x: Partial<FilaTalla> = {}): FilaTalla => ({ id, valor, activo: true, estado: "aprobado", notas: null, ...x });
    const tallas = [talla("t-s", "S"), talla("t-m", "M"), talla("t-l", "L", { activo: false }), talla("t-xl", "XL", { estado: "pendiente" }), talla("t-28", "28")];
    const puente = [
      { categoria_id: "blusas", talla_id: "t-s", habitual: true },
      { categoria_id: "blusas", talla_id: "t-m", habitual: false },
      { categoria_id: "blusas", talla_id: "t-l", habitual: true }, // desactivada: no se ofrece ni cuenta como habitual
      { categoria_id: "blusas", talla_id: "t-xl", habitual: false }, // sin aprobar
      { categoria_id: "jeans", talla_id: "t-28", habitual: true },
      { categoria_id: "jeans", talla_id: "t-borrada", habitual: true }, // una talla que ya no está en la lista
      { categoria_id: "solo-apagadas", talla_id: "t-l", habitual: false },
    ];
    expect(tallasPorCategoriaDe(puente, tallas)).toEqual({
      tallas: { blusas: [{ id: "t-s", texto: "S" }, { id: "t-m", texto: "M" }], jeans: [{ id: "t-28", texto: "28" }] },
      habituales: { blusas: ["t-s"], jeans: ["t-28"] },
    });
  });
});

describe("la forma de lo guardado va en la llave", () => {
  it("cambia si cambia una columna o el orden, y no por otra cosa", () => {
    expect(formaDe(CATEGORIAS)).toBe("id,nombre,prefijo,familia,activo,categoria_padre_id,temporada,notas;nombre,id");
    expect(formaDe({ ...CATEGORIAS, columnas: [...CATEGORIAS.columnas, "otra"] })).not.toBe(formaDe(CATEGORIAS));
    expect(formaDe({ ...CATEGORIAS, orden: ["id"] })).not.toBe(formaDe(CATEGORIAS));
    expect(formaDe({ ...CATEGORIAS, que: "otro nombre" })).toBe(formaDe(CATEGORIAS));
  });

  it("cada vocabulario tiene su tabla, y dos no comparten llave", () => {
    const tablas = VOCABULARIOS.map((v) => v.tabla);
    expect(new Set(tablas).size).toBe(tablas.length);
  });

  it("el orden es de columnas que se leen y la lista por orden numérico trae `orden` (si no, `enSuOrden` no tendría con qué)", () => {
    for (const v of VOCABULARIOS) for (const c of v.orden) expect(v.columnas, `${v.tabla}: ordena por «${c}» sin leerla`).toContain(c);
    expect(COLORES.columnas).toContain("orden");
  });
});

// EL CANDADO. Un vocabulario guardado sobre una tabla que NO sube la versión del catálogo saldría viejo: alguien crea una fila y nadie
// la ve hasta que otra cosa mueva la versión (o pase una hora). Aquí se cruza cada definición con las migraciones que ponen el
// disparador `catalogo_version_cambio`. Lo que mide la base de verdad (que escribir suba la versión) lo prueba
// `scripts/pruebas/vocabularios_version.mjs`.
describe("ningún vocabulario se guarda sobre una tabla que no sube la versión", () => {
  const MIGRACIONES = join(__dirname, "..", "..", "..", "supabase", "migrations");
  const leer = (archivo: string) => readFileSync(join(MIGRACIONES, archivo), "utf8");

  it("cada tabla de `VOCABULARIOS` tiene el disparador en la migración del catálogo (20260923184300) o en la de los vocabularios (20261223035000)", () => {
    const primera = leer("20260923184300_version_del_catalogo.sql");
    const enArreglo = /foreach t in array array\[([^\]]+)\]/.exec(primera)?.[1] ?? "";
    const conDisparador = new Set([...enArreglo.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]));
    const segunda = leer("20261223035000_vocabularios_suben_la_version_del_catalogo.sql");
    for (const m of segunda.matchAll(/^create or replace trigger catalogo_version_cambio\n\s+after insert or update or delete or truncate on retail\.([a-z_]+)\n\s+for each statement execute function retail\.fn_catalogo_cambio\(\);/gm)) {
      conDisparador.add(m[1]);
    }
    // Que la lectura de las migraciones muerda: las ocho de la primera y las siete de la segunda.
    expect(conDisparador.size).toBe(15);
    const sinDisparador = VOCABULARIOS.map((v) => v.tabla).filter((t) => !conDisparador.has(t));
    expect(
      sinDisparador,
      `Estas tablas no suben la versión del catálogo: ${sinDisparador.join(", ")}. Su vocabulario saldría viejo. Súmales el disparador en una migración (y a esta prueba) o léelas en vivo.`,
    ).toEqual([]);
  });
});

// LA PUERTA. La copia se comparte entre cuentas, así que solo se toca después de `requirePersonaActualV2()`. Eso lo hace
// `lib/vocabularios.ts`; quien importara `lib/vocabularios-copia.ts` directo se la saltaría.
describe("nadie lee la copia sin pasar la puerta", () => {
  const WEB = join(__dirname, "..");
  const fuentes = (carpeta: string): string[] =>
    readdirSync(join(WEB, carpeta), { withFileTypes: true }).flatMap((e) => {
      const ruta = join(carpeta, e.name);
      if (e.isDirectory()) return e.name === "node_modules" ? [] : fuentes(ruta);
      return /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [ruta] : [];
    });

  it("`vocabularios-copia` solo lo importan `vocabularios.ts` (que pasa la puerta) y `persona-actual.ts` (que es la puerta)", () => {
    const quienes = ["lib", "app", "components"].flatMap(fuentes).filter((f) => /from "(@\/lib|\.)\/vocabularios-copia"/.test(readFileSync(join(WEB, f), "utf8")));
    expect(quienes).toContain("lib/vocabularios.ts");
    const deMas = quienes.filter((f) => f !== "lib/vocabularios.ts" && f !== "lib/persona-actual.ts");
    expect(deMas, `Leen la copia sin pasar la puerta: ${deMas.join(", ")}. Usa los lectores de lib/vocabularios.ts.`).toEqual([]);
  }, 60_000); // lee los ~4.000 archivos de la web: unos 2 s en una Mac, más con la máquina cargada

  it("cada lector de `vocabularios.ts` sale de `leer`, que espera la puerta antes de la copia", () => {
    const fuente = readFileSync(join(WEB, "lib", "vocabularios.ts"), "utf8");
    const lectores = [...fuente.matchAll(/^export const (\w+) = (.+);$/gm)];
    expect(lectores.length).toBe(VOCABULARIOS.length);
    for (const [, nombre, cuerpo] of lectores) expect(cuerpo, nombre).toMatch(/^cache\(\(\) => leer\([A-Z_]+\)\)$/);
    const leer = fuente.slice(fuente.indexOf("async function leer<"), fuente.indexOf("// Cada lector va con"));
    expect(leer.indexOf("await requirePersonaActualV2();")).toBeGreaterThan(0);
    expect(leer.indexOf("await requirePersonaActualV2();")).toBeLessThan(leer.indexOf("leerCopia(v)"));
  });
});
