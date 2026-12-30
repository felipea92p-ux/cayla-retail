import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ALCANCE_DE_LA_LUZ, laLuzAlcanza } from "./luz-del-mouse";

const caja = { left: 100, top: 100, right: 300, bottom: 200 };

describe("a qué bloques llega la luz del mouse", () => {
  it("adentro y en el borde, sí", () => {
    expect(laLuzAlcanza(caja, 200, 150)).toBe(true);
    expect(laLuzAlcanza(caja, 100, 100)).toBe(true);
  });

  it("afuera, hasta donde llega el círculo, medido desde el borde más cercano", () => {
    expect(laLuzAlcanza(caja, 300 + ALCANCE_DE_LA_LUZ, 150)).toBe(true);
    expect(laLuzAlcanza(caja, 300 + ALCANCE_DE_LA_LUZ + 1, 150)).toBe(false);
    expect(laLuzAlcanza(caja, 200, 100 - ALCANCE_DE_LA_LUZ - 1)).toBe(false);
    // En diagonal cuenta la distancia a la esquina: 200 y 200 son 283 px.
    expect(laLuzAlcanza(caja, 500, 400)).toBe(false);
  });

  // Si alguien agranda el círculo en el CSS y no el alcance, la luz se cortaría en el borde de un bloque vecino.
  it("el alcance cubre todo círculo que el CSS dibuja alrededor del mouse", () => {
    const css = readFileSync(join(__dirname, "../app/estilos/vidrio/vitrinas-sedes.css"), "utf8");
    const circulos = [...css.matchAll(/radial-gradient\((\d+)px circle at var\(--mx\) var\(--my\),.*?, transparent (\d+)%\)/g)].map((m) => (Number(m[1]) * Number(m[2])) / 100);
    expect(circulos).toHaveLength(css.split("circle at var(--mx)").length - 1);
    expect(circulos.length).toBeGreaterThan(0);
    for (const llega of circulos) expect(ALCANCE_DE_LA_LUZ).toBeGreaterThanOrEqual(llega);
  });
});

describe("useLuzDelMouse", () => {
  const gancho = readFileSync(join(__dirname, "../components/vitrinas-sedes/useLuzDelMouse.ts"), "utf8");

  it("primero mide todos los bloques y después escribe", () => {
    expect(gancho.match(/getBoundingClientRect/g)).toHaveLength(1);
    expect(gancho.indexOf("getBoundingClientRect")).toBeLessThan(gancho.indexOf("setProperty"));
    expect(gancho).toMatch(/if \(!alcanza && apagados\.has\(el\)\) continue;/);
  });
});
