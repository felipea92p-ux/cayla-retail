import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { textoErrorDeResolucion } from "./danadas-reglas";

/**
 * El desenlace de una prenda dañada se dice en palabras en UN lugar de la base: `retail.fn_estado_danada_en_palabras`
 * (`20261205145000_danadas_estado_en_palabras.sql`, ADR-0640 act. 2026-12-05). La usan los avisos «Esta prenda ya se resolvió como
 * «…»» de «Se arregló» y «Devolver al proveedor»; antes cada una traía su propio `case` y a ninguna le llegó 'no_estaba_danada'.
 *
 * Aquí se lee lo VIGENTE en las migraciones (la última que recrea la regla de estados y la última que define la traducción), así
 * que un desenlace nuevo, venga de la rama que venga, se revisa solo. Lo que la base hace de verdad (los avisos ya parchados, la
 * guarda) lo prueba `scripts/pruebas/danadas_estado_en_palabras.mjs` contra Postgres.
 */

const CARPETA = join(__dirname, "..", "..", "..", "supabase", "migrations");
const MIGRACIONES = readdirSync(CARPETA).filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort();
const leer = (archivo: string) => readFileSync(join(CARPETA, archivo), "utf8").replace(/--[^\n]*/g, "");

/** La última coincidencia de `patron` en las migraciones, en el orden en que corren: lo vigente. */
function vigente(patron: RegExp): { archivo: string; texto: string } | null {
  let ultima: { archivo: string; texto: string } | null = null;
  for (const archivo of MIGRACIONES) for (const m of leer(archivo).matchAll(patron)) ultima = { archivo, texto: m[1] };
  return ultima;
}

/** Los estados que acepta `prendas_danadas_estado_check`, en sus dos formas (`estado in ('a', …)` y `estado = any (array['a'::text, …])`). */
function estadosDeLaRegla(): { archivo: string; estados: string[] } {
  const regla = vigente(/add\s+constraint\s+prendas_danadas_estado_check\s+check\s*\(([^;]*);/gi);
  if (!regla) throw new Error("ninguna migración recrea prendas_danadas_estado_check");
  return { archivo: regla.archivo, estados: [...regla.texto.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]) };
}

/** Las palabras de cada estado en la traducción vigente de la base: los `when 'estado' then 'Palabras'` de su cuerpo. */
function palabrasDeLaBase(): { archivo: string; palabras: Map<string, string> } {
  // El cuerpo entero, de la firma al `$etiqueta$` que lo cierra.
  const fn = vigente(/create\s+or\s+replace\s+function\s+retail\.fn_estado_danada_en_palabras\s*\(\s*p_estado\s+text\s*\)([^$]*\$(\w*)\$[\s\S]*?\$\2\$)/gi);
  if (!fn) throw new Error("ninguna migración define retail.fn_estado_danada_en_palabras(p_estado text)");
  return { archivo: fn.archivo, palabras: new Map([...fn.texto.matchAll(/when\s+'([a-z_]+)'\s+then\s+'([^']+)'/g)].map((m) => [m[1], m[2]])) };
}

describe("el desenlace de una dañada en palabras, en la base", () => {
  it("la lectura trae la regla y la traducción de hoy (no salió vacía ni a medias)", () => {
    const { archivo: deLaRegla, estados } = estadosDeLaRegla();
    const { archivo: deLaTraduccion, palabras } = palabrasDeLaBase();
    expect(estados, deLaRegla).toEqual(expect.arrayContaining(["en_cuarentena", "se_arreglo", "no_estaba_danada", "liquidada", "se_boto", "donada", "devuelta_proveedor"]));
    expect([...palabras.keys()], deLaTraduccion).toEqual(expect.arrayContaining(["se_arreglo", "no_estaba_danada", "liquidada", "se_boto", "donada", "devuelta_proveedor"]));
  });

  it("cada desenlace que la base acepta tiene sus palabras (si se agrega uno, la prueba avisa)", () => {
    const { archivo: deLaRegla, estados } = estadosDeLaRegla();
    const { archivo: deLaTraduccion, palabras } = palabrasDeLaBase();
    // 'en_cuarentena' es la espera, no un desenlace: ningún aviso de «ya se resolvió» la nombra.
    for (const estado of estados.filter((e) => e !== "en_cuarentena")) {
      const dicho = palabras.get(estado);
      expect(dicho, `${estado} está en la regla (${deLaRegla}) y no en fn_estado_danada_en_palabras (${deLaTraduccion})`).toBeTruthy();
      expect(dicho, estado).not.toContain("_");
    }
  });

  it("dice lo mismo que la pantalla en cada desenlace que la pantalla traduce", () => {
    const { estados } = estadosDeLaRegla();
    const { palabras } = palabrasDeLaBase();
    for (const estado of estados.filter((e) => e !== "en_cuarentena")) {
      // `textoErrorDeResolucion` traduce el estado crudo de «Se botó», «Donada» y «Liquidada». Si todavía no conoce un desenlace,
      // lo devuelve crudo: eso lo vigila «traduce TODOS los desenlaces que la base acepta» (`danadas-reglas.test.ts`), no esta.
      const web = textoErrorDeResolucion({ code: "P0001", message: `Esta prenda ya se resolvió como ${estado}` }, "x").mensaje;
      if (web.includes(`«${estado}»`)) continue;
      expect(web, `${estado}: la base dice «${palabras.get(estado)}»`).toContain(`«${palabras.get(estado)}»`);
    }
  });
});
