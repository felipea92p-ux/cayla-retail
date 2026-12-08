import { describe, expect, it } from "vitest";
import { camposDelSugerido, leerMargen, leerParametrosTaller, paraGuardar, problemaDelMargen, textoDeMargen, textoDeMesNormal, textoSugeridoGuardado } from "./parametros-taller-reglas";

// «Precio sugerido» del Taller (ADR-0739, 8d): leer, validar como la base, guiar y avisar.

describe("leer lo que da la base", () => {
  it("lee las dos cifras y quién las cambió", () => {
    expect(leerParametrosTaller({ prendas_mes_normal: 700, margen_pct: "12.50", actualizado_en: "2026-12-08T10:00:00Z", actualizado_por: "Felipe Alvarez" })).toEqual({
      prendasMesNormal: 700,
      margenPct: 12.5,
      actualizadoEn: "2026-12-08T10:00:00Z",
      actualizadoPor: "Felipe Alvarez",
    });
  });
  it("un Taller sin fila: margen de siempre y sin mes normal", () => {
    expect(leerParametrosTaller({ prendas_mes_normal: null, margen_pct: 10, actualizado_en: null, actualizado_por: null })).toMatchObject({ prendasMesNormal: null, margenPct: 10 });
  });
  it("lo que no tiene la forma esperada no se inventa", () => {
    expect(leerParametrosTaller(null)).toBeNull();
    expect(leerParametrosTaller([])).toBeNull();
    expect(leerParametrosTaller({ prendas_mes_normal: 700 })).toBeNull();
  });
});

describe("el margen, como lo acepta la base (de 0 a menos de 100, dos decimales)", () => {
  it("se entiende escrito de varias formas", () => {
    expect(leerMargen("12")).toBe(12);
    expect(leerMargen("12.5")).toBe(12.5);
    expect(leerMargen("12,5")).toBe(12.5);
    expect(leerMargen(" 10 %")).toBe(10);
    expect(leerMargen("0")).toBe(0);
    expect(leerMargen("99.99")).toBe(99.99);
  });
  it("lo que la base rechaza no pasa", () => {
    for (const t of ["", "100", "-1", "abc", "12.555", "1e1"]) expect(leerMargen(t)).toBeNull();
    expect(problemaDelMargen("")).toBe("Escribe el margen.");
    expect(problemaDelMargen("100")).toBe("El margen va de 0 a menos de 100.");
    expect(problemaDelMargen("12")).toBeNull();
  });
});

describe("la guía de foco y lo que va a la base", () => {
  it("el mes normal es opcional; el margen y quién, no", () => {
    const c = camposDelSugerido({ mes: "", margen: "", responsableListo: false });
    expect(c.map((x) => [x.id, x.requerido, x.hecho])).toEqual([
      ["mes", false, true],
      ["margen", true, false],
      ["quien", true, false],
    ]);
  });
  it("un mes normal mal escrito se marca, sin volverse obligatorio", () => {
    const [mes] = camposDelSugerido({ mes: "700 800", margen: "10", responsableListo: true });
    expect(mes).toMatchObject({ requerido: false, hecho: false, pendiente: "Escribe cuántas prendas, de 1 a 100,000." });
  });
  it("vacío deja el mes normal sin dato; mal escrito no llama a la base", () => {
    expect(paraGuardar({ mes: "", margen: "12" })).toEqual({ prendasMesNormal: null, margenPct: 12 });
    expect(paraGuardar({ mes: "1,200", margen: "12,5" })).toEqual({ prendasMesNormal: 1200, margenPct: 12.5 });
    expect(paraGuardar({ mes: "0", margen: "12" })).toBeNull();
    expect(paraGuardar({ mes: "700", margen: "100" })).toBeNull();
  });
  it("lo guardado vuelve a su campo como se escribe", () => {
    expect(textoDeMesNormal(null)).toBe("");
    expect(textoDeMesNormal(700)).toBe("700");
    expect(textoDeMargen(12.5)).toBe("12.5");
    expect(textoDeMargen(10)).toBe("10");
  });
  it("el aviso dice lo que quedó, o que no cambió nada", () => {
    expect(textoSugeridoGuardado({ prendasMesNormal: 1200, margenPct: 12.5 }, true)).toBe("Precio sugerido: 1,200 prendas al mes y 12.5 % de margen.");
    expect(textoSugeridoGuardado({ prendasMesNormal: null, margenPct: 10 }, true)).toBe("Precio sugerido: sin mes normal y 10 % de margen.");
    expect(textoSugeridoGuardado({ prendasMesNormal: 700, margenPct: 10 }, false)).toBe("No cambió nada.");
  });
});
