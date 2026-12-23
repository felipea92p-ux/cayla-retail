import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aGuardar, comparar, deMas, FRENA, HOLGURA, informe, layoutsDe, PANTALLAS } from "../../../scripts/rendimiento/consultas.mjs";
import { formasDeUnSql } from "../../../scripts/rendimiento/consultas/base.mjs";

// El presupuesto de consultas por pantalla (ADR-0767, `scripts/rendimiento/consultas.mjs`), gemelo del de bloques de ADR-0656: la parte
// que no necesita medir nada. La medida de verdad (cargar cada pantalla y contar las consultas que le hace a una base de mentira) corre
// en su propio paso del CI, `node --test scripts/rendimiento/consultas.test.mjs`: carga unos 500 archivos y ocupa unos 400 MB, y esta
// suite no puede cargar con eso. Aquí se prueba qué frena y qué no, qué dice el mensaje y que el archivo de números esté entero,
// para que un cambio en la regla no deje pasar una pantalla que pide más (o no frene por nada).

type Cuenta = Record<string, number>;
type Fila = { clave: string; veredicto: string; detalle?: string };
type Aceptada = { total: number; con_la_copia_vacia: number; consultas: Cuenta; al_llenar_la_copia: Cuenta };

const suma = (cuenta: Cuenta) => Object.values(cuenta).reduce((a, b) => a + b, 0);

/** Una medida como la que da el medidor: la visita de siempre (`tibia`) y la visita con la copia del catálogo vacía (`fria`). */
function medida(consultas: Cuenta, alLlenarLaCopia: Cuenta = {}) {
  const fria = { ...consultas };
  for (const [nombre, veces] of Object.entries(alLlenarLaCopia)) fria[nombre] = (fria[nombre] ?? 0) + veces;
  const una = (cuenta: Cuenta): { total: number; identicas: number; consultas: Cuenta; recibidas: number; ruta: string; error?: string } => ({
    total: suma(cuenta),
    identicas: 0,
    consultas: cuenta,
    recibidas: suma(cuenta),
    ruta: "/x",
  });
  return { tibia: una(consultas), fria: una(fria) };
}

const veredicto = (filas: Fila[], clave: string) => filas.find((f) => f.clave === clave)?.veredicto;

describe("comparar: qué frena y qué no", () => {
  const aceptada: Aceptada = aGuardar(medida({ cajas: 2, fn_mi_sesion: 1 }, { variantes: 3 }));

  it("lo que se guarda de una medida: la visita de siempre y lo que se suma al llenar la copia del catálogo", () => {
    expect(aceptada).toEqual({ total: 3, con_la_copia_vacia: 6, consultas: { cajas: 2, fn_mi_sesion: 1 }, al_llenar_la_copia: { variantes: 3 } });
  });

  it("lo mismo que lo aceptado, pasa", () => {
    expect(veredicto(comparar({ a: medida({ cajas: 2, fn_mi_sesion: 1 }, { variantes: 3 }) }, { a: aceptada }, ["a"]), "a")).toBe("ok");
  });

  it("UNA consulta de más frena (no hay holgura: la cuenta es exacta), y el mensaje dice cuál", () => {
    expect(HOLGURA).toBe(0);
    const nueva: Fila[] = comparar({ a: medida({ cajas: 2, fn_mi_sesion: 1, fn_x: 1 }, { variantes: 3 }) }, { a: aceptada }, ["a"]);
    expect(nueva[0]).toMatchObject({ veredicto: "excede", detalle: "4 consultas (aceptadas 3); de más: fn_x" });

    const repetida: Fila[] = comparar({ a: medida({ cajas: 4, fn_mi_sesion: 1 }, { variantes: 3 }) }, { a: aceptada }, ["a"]);
    expect(repetida[0]).toMatchObject({ veredicto: "excede", detalle: "5 consultas (aceptadas 3); de más: cajas ×2" });
  });

  it("si lo que crece es lo que se pide al llenar la copia del catálogo, también frena y lo dice aparte", () => {
    const filas: Fila[] = comparar({ a: medida({ cajas: 2, fn_mi_sesion: 1 }, { variantes: 3, producto_fotos: 3 }) }, { a: aceptada }, ["a"]);
    expect(filas[0]).toMatchObject({ veredicto: "excede", detalle: "9 con la copia del catálogo vacía (aceptadas 6); de más: producto_fotos ×3" });
  });

  it("pedir menos no frena: avisa para aceptar el número nuevo", () => {
    const filas: Fila[] = comparar({ a: medida({ cajas: 1, fn_mi_sesion: 1 }, { variantes: 3 }) }, { a: aceptada }, ["a"]);
    expect(filas[0]).toMatchObject({ veredicto: "baja", detalle: "2 consultas (aceptadas 3) y 5 con la copia vacía (aceptadas 6)" });
    expect(FRENA.has("baja")).toBe(false);
    expect(informe(filas).join("\n")).toContain("piden menos que lo aceptado");
  });

  it("cambiar una consulta por otra sin pasar del número no frena: el presupuesto es de cuántas", () => {
    expect(veredicto(comparar({ a: medida({ cajas: 2, fn_otra: 1 }, { variantes: 3 }) }, { a: aceptada }, ["a"]), "a")).toBe("ok");
  });

  it("una pantalla que no se pudo armar, una sin número, una que no se midió y un número que sobra, frenan", () => {
    const rota = medida({ fn_mi_sesion: 1 });
    rota.fria.error = "La pantalla redirigió a /login?error=sin_persona";
    const filas: Fila[] = comparar({ a: rota, b: medida({ fn_mi_sesion: 1 }) }, { a: aceptada, z: aceptada }, ["a", "b", "c"]);
    expect(filas.map((f) => `${f.clave}:${f.veredicto}`)).toEqual(["a:error", "b:sin-presupuesto", "c:error", "z:sobra"]);
    expect(filas[0].detalle).toContain("redirigió a /login");
    for (const f of filas) expect(FRENA.has(f.veredicto), f.clave).toBe(true);
  });

  it("deMas: solo lo que sobra, por nombre", () => {
    expect(deMas({ a: 3, b: 1, c: 1 }, { a: 1, b: 1, d: 5 })).toEqual({ a: 2, c: 1 });
  });
});

describe("el informe: lo que se lee en el CI", () => {
  const aceptadas = { "/caja": aGuardar(medida({ cajas: 2, fn_mi_sesion: 1 })), "/vender": aGuardar(medida({ colores: 1, fn_mi_sesion: 1 }, { variantes: 3 })) };

  it("en rojo dice qué pantalla, cuánto, qué consultas son las nuevas y qué hacer", () => {
    const filas: Fila[] = comparar(
      { "/caja": medida({ cajas: 3, fn_gastos_de_caja: 2, fn_mi_sesion: 1 }), "/vender": medida({ colores: 1, fn_mi_sesion: 1 }, { variantes: 3 }) },
      aceptadas,
      ["/caja", "/vender"],
    );
    const texto = informe(filas).join("\n");
    expect(texto).toContain("✗ /caja: 6 consultas (aceptadas 3); de más: cajas, fn_gastos_de_caja ×2 → excede");
    expect(texto).toContain("✓ /vender: 2 consultas, 5 con la copia vacía");
    expect(texto).toContain("✗ 1 fuera de presupuesto: /caja.");
    expect(texto).toContain("node scripts/rendimiento/consultas.mjs --ver <pantalla>");
    expect(texto).toContain("node scripts/rendimiento/consultas.mjs --aceptar");
  });

  it("en verde lo dice en una línea", () => {
    const filas: Fila[] = comparar({ "/caja": medida({ cajas: 2, fn_mi_sesion: 1 }), "/vender": medida({ colores: 1, fn_mi_sesion: 1 }, { variantes: 3 }) }, aceptadas, ["/caja", "/vender"]);
    expect(informe(filas).at(-1)).toBe("✓ Las 2 pantallas están dentro de su presupuesto de consultas.");
  });
});

describe("lo que se mide", () => {
  const archivosDe = Object.fromEntries(PANTALLAS.map((p: { clave: string; archivos: string[] }) => [p.clave, p.archivos]));

  it("el marco y las siete pantallas más pesadas del informe del 2026-12-22", () => {
    expect(PANTALLAS.map((p: { clave: string }) => p.clave)).toEqual(["marco", "/", "/caja", "/vender", "/inventario", "/recibir", "/productos", "/inventario/traslados"]);
  });

  it("cada pantalla se mide SIN el marco (Next no lo vuelve a armar al cambiar de pantalla) y CON los layouts de su módulo", () => {
    expect(archivosDe.marco).toEqual(["app/(app)/layout.tsx"]);
    expect(archivosDe["/"]).toEqual(["app/(app)/page.tsx"]);
    expect(archivosDe["/caja"]).toEqual(["app/(app)/caja/layout.tsx", "app/(app)/caja/page.tsx"]);
    expect(archivosDe["/inventario/traslados"]).toEqual([
      "app/(app)/inventario/layout.tsx",
      "app/(app)/inventario/traslados/layout.tsx",
      "app/(app)/inventario/traslados/(billetera)/layout.tsx",
      "app/(app)/inventario/traslados/(billetera)/page.tsx",
    ]);
  });

  it("todos los archivos que se miden existen (si una pantalla se muda, aquí se nota antes que en el CI)", () => {
    for (const [clave, archivos] of Object.entries(archivosDe)) {
      for (const archivo of archivos as string[]) expect(existsSync(new URL(`../${archivo}`, import.meta.url)), `${clave}: ${archivo}`).toBe(true);
    }
  });

  it("layoutsDe: de afuera hacia adentro, solo los que existen, sin el marco", () => {
    const existen = new Set(["app/(app)/layout.tsx", "app/(app)/a/layout.tsx", "app/(app)/a/b/c/layout.tsx"]);
    expect(layoutsDe("app/(app)/a/b/c/page.tsx", (f: string) => existen.has(f))).toEqual(["app/(app)/a/layout.tsx", "app/(app)/a/b/c/layout.tsx"]);
    expect(layoutsDe("app/(app)/page.tsx", (f: string) => existen.has(f))).toEqual([]);
  });

  it("consultas.json tiene un número por cada pantalla que se mide, en el mismo orden, y sus cuentas cuadran", () => {
    const json = JSON.parse(readFileSync(new URL("../../../scripts/rendimiento/consultas.json", import.meta.url), "utf8")) as { pantallas: Record<string, Aceptada> };
    expect(Object.keys(json.pantallas)).toEqual(PANTALLAS.map((p: { clave: string }) => p.clave));
    for (const [clave, p] of Object.entries(json.pantallas)) {
      expect(suma(p.consultas), clave).toBe(p.total);
      expect(p.total + suma(p.al_llenar_la_copia), clave).toBe(p.con_la_copia_vacia);
      for (const n of [...Object.values(p.consultas), ...Object.values(p.al_llenar_la_copia)]) expect(Number.isInteger(n) && n > 0, clave).toBe(true);
      // Toda pantalla pregunta quién es la cuenta, una sola vez.
      expect(p.consultas.fn_mi_sesion, clave).toBe(1);
    }
  });
});

describe("formasDeUnSql: qué devuelve cada función, leído de su migración", () => {
  it("`returns table` y `returns setof` son listas; lo demás, un valor; un comentario no es una función", () => {
    const sql = `
      create or replace function retail.fn_lista(p_id uuid, p_tope numeric(10,2) default round(1.5), p_texto text default 'a) returns setof')
      returns table (id uuid, nombre text) language sql as $$ select 1 $$;
      create function retail.fn_filas() returns setof retail.cajas language sql as $$ select 1 $$;
      CREATE OR REPLACE FUNCTION fn_sin_esquema(p jsonb)
        RETURNS jsonb LANGUAGE plpgsql AS $$ begin return p; end $$;
      create or replace function retail."fn_numero"() returns integer language sql as $$ select 1 $$;
      -- create or replace function retail.fn_en_un_comentario() returns table (x int)
    `;
    expect(formasDeUnSql(sql)).toEqual([
      ["fn_lista", "lista"],
      ["fn_filas", "lista"],
      ["fn_sin_esquema", "valor"],
      ["fn_numero", "valor"],
    ]);
  });
});
