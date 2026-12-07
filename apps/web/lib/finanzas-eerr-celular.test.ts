import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Tarea 122: en el teléfono el cuadro por sede se desliza de lado y el nombre del concepto tiene que quedarse. Los fondos de la tabla son translúcidos: una celda fija con
// ellos dejaría ver los números que pasan por detrás. Y lo que se desplaza no se desenfoca (ADR-0623). Se mira a 375 px en el navegador; esto vigila lo que no debe volver.
// Desde el 2026-12-05 (Felipe, ADR-0611) también se queda CAYLA, a la derecha, pero solo con la caja de 480 px o más (a 1024 px con el lateral abierto, por ejemplo):
// en el teléfono, con las dos fijas, CAYLA tapaba parte del concepto y ninguna sede se veía. Se mide en el navegador a 1024, 768 y 375 px.
const css = readFileSync(new URL("../app/estilos/finanzas.css", import.meta.url), "utf8");
const bloque = css
  .slice(css.indexOf("/* El cuadro por sede se desliza"), css.indexOf("/* Fin del cuadro por sede en pantallas chicas */"))
  .replace(/\/\*[\s\S]*?\*\//g, "");
const panel = readFileSync(new URL("../components/finanzas/EstadoResultadosPanel.tsx", import.meta.url), "utf8");

/** El cuerpo de la primera regla cuyo selector cumple `selector` (una expresión regular sobre el texto antes de la llave). */
const cuerpo = (selector: RegExp) => {
  const m = bloque.match(new RegExp(`(?:^|[;{}])\\s*([^;{}@]*${selector.source}[^;{}]*)\\{([^}]*)\\}`));
  if (!m) throw new Error(`No encuentro la regla ${selector} en el bloque del cuadro que se desliza`);
  return { selector: m[1].trim(), reglas: m[2], donde: bloque.indexOf(m[0]) };
};
/** La consulta `@container` que envuelve a lo que está en la posición `donde` del bloque. */
const consultaDe = (donde: number) => {
  const antes = bloque.slice(0, donde);
  const i = antes.lastIndexOf("@container");
  const llave = antes.indexOf("{", i);
  return antes.slice(i, llave < 0 ? undefined : llave).trim();
};

describe("la primera columna del cuadro por sede", () => {
  it("se queda fija al deslizar", () => {
    expect(bloque).toMatch(/position:\s*sticky/);
    expect(bloque).toMatch(/left:\s*0/);
  });
  it("tiene un fondo opaco por cada tipo de fila, de los tokens", () => {
    expect(bloque).toContain("tr.fin-eerr-sub td:first-child");
    expect(bloque).toContain("th:first-child");
    expect(bloque).toContain("var(--color-papel)");
    expect(bloque).not.toContain("transparent");
  });
  it("no desenfoca", () => expect(bloque).not.toContain("backdrop-filter"));
  it("bajo 640 px el ancho lo dan sus columnas, no los 860 px", () => {
    expect(bloque).toMatch(/@media \(max-width: 639px\)[\s\S]*min-width:\s*100%/);
  });
});

describe("CAYLA, la última columna del cuadro por sede", () => {
  const fija = cuerpo(/\.fin-eerr-cons/);
  it("se queda fija a la derecha al deslizar, con el fondo macizo de lo pegado", () => {
    expect(fija.reglas).toMatch(/position:\s*sticky/);
    expect(fija.reglas).toMatch(/right:\s*0/);
    expect(fija.reglas).toMatch(/background:\s*color-mix\(in oklab, var\(--color-tinta\) \d+%, var\(--color-papel\)\)/);
  });
  it("solo con la caja de 480 px o más: en el teléfono taparía el concepto y a todas las sedes", () => {
    expect(consultaDe(fija.donde)).toBe("@container fin-eerr (min-width: 480px) and (max-width: 899px)");
  });
  it("las filas de subtotal también quedan macizas (su regla de fondo pesa más que la de la columna)", () => {
    expect(fija.selector).toContain("tr.fin-eerr-sub > .fin-eerr-cons");
  });
  it("al pasar el mouse, la gota va sobre el fondo macizo y no en su lugar", () => {
    const encima = cuerpo(/td\.fin-eerr-cons:has\(> button\.fin-eerr-celda\):hover\s*/);
    expect(encima.reglas).toMatch(/background-color:\s*color-mix\([^;]*var\(--color-papel\)\)/);
    expect(encima.reglas).toMatch(/background-image:\s*var\(--gota-fondo\)/);
  });
});

describe("el foco con Tab no queda debajo de una columna fija", () => {
  it("la caja que mide envuelve a la que se desliza: una caja no puede preguntar por su propio ancho", () => {
    expect(bloque).toMatch(/\.fin-eerr-marco\s*\{\s*container:\s*fin-eerr \/ inline-size;?\s*\}/);
    expect(panel).toMatch(/<div className="fin-eerr-marco">\s*<div className="fin-tabla-wrap"/);
  });
  it("la que se desliza descuenta lo que tapan el concepto y CAYLA", () => {
    const izquierda = cuerpo(/\.fin-eerr-marco > \.fin-tabla-wrap\s*/);
    expect(izquierda.reglas).toMatch(/scroll-padding-left:\s*11rem/);
    expect(consultaDe(izquierda.donde)).toBe("@container fin-eerr (max-width: 899px)");
    expect(bloque).toMatch(/@container fin-eerr \(min-width: 480px\) and \(max-width: 899px\)[\s\S]*scroll-padding-right:\s*10rem/);
    expect(bloque).toMatch(/@media \(max-width: 639px\)[\s\S]*scroll-padding-left:\s*9\.5rem/);
  });
});
