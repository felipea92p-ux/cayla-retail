import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// El cuadro por sede (Estados financieros ▸ Ganancias y pérdidas ▸ Ver más) entra entero a 1440 px con las tres tiendas, el Taller,
// «De la empresa» y CAYLA (2026-12-05, ADR-0611). Con todo en una línea, el concepto más largo y la nota «en parte provisionado» daban el
// ancho, y CAYLA, la columna que más importa, quedaba fuera de la vista. Se mide en el navegador a 1440, 1920 y 375 px; esto vigila que
// no vuelva lo que lo causaba.
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const css = readFileSync(new URL("../app/estilos/finanzas.css", import.meta.url), "utf8");
// Solo la parte del cuadro para pantallas anchas: lo de pantallas chicas lo vigila `finanzas-eerr-celular.test.ts`.
const cuadro = sinComentarios(
  css.slice(css.indexOf("/* El cuadro del estado de resultados"), css.indexOf("/* El cuadro por sede se desliza")),
);
const regla = (selector: string) => {
  const exacto = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = cuadro.match(new RegExp(`(?:^|\\n)\\s*${exacto}\\s*\\{([^}]*)\\}`));
  if (!m) throw new Error(`No encuentro la regla «${selector}» en el cuadro de finanzas.css`);
  return m[1];
};
const panel = readFileSync(new URL("../components/finanzas/EstadoResultadosPanel.tsx", import.meta.url), "utf8")
  .replace(/\{?\/\*[\s\S]*?\*\/\}?/g, "")
  .replace(/^\s*\/\/.*$/gm, "");

describe("el cuadro por sede entra a 1440 px", () => {
  it("el concepto parte su nombre en líneas", () => {
    expect(regla(".fin-eerr td:first-child")).toMatch(/white-space:\s*normal/);
  });
  it("las cifras no se parten y cuadran en columna", () => {
    expect(regla(".fin-eerr td")).toMatch(/white-space:\s*nowrap/);
    expect(regla(".fin-eerr td")).toMatch(/font-variant-numeric:\s*tabular-nums/);
  });
  it("la nota bajo una cifra se parte antes que ensanchar su columna", () => {
    expect(regla(".fin-eerr td .fin-delta")).toMatch(/white-space:\s*normal/);
  });
  it("la tabla no tiene un ancho mínimo fijo (el del spike era 860 px)", () => {
    expect(regla(".fin-eerr")).not.toMatch(/min-width/);
  });
  it("«% de la venta» se dice una vez, en la columna del concepto, y no en cada celda", () => {
    expect(panel.match(/de la venta/g)).toHaveLength(1);
    expect(panel).toContain("<td>% de la venta</td>");
  });
});

describe("las cifras de una fila quedan en el mismo renglón", () => {
  it("cada celda se alinea por su primera línea", () => {
    expect(regla(".fin-eerr td")).toMatch(/vertical-align:\s*baseline/);
  });
  it("la cifra que se toca es una columna flexible: su línea base es la cifra, no la nota de abajo", () => {
    const boton = regla(".fin-eerr button.fin-eerr-celda");
    expect(boton).toMatch(/display:\s*inline-flex/);
    expect(boton).toMatch(/flex-direction:\s*column/);
  });
});
