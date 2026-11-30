import { describe, expect, it } from "vitest";
import { desvioDelAzar, medirAcierto, MINIMO_UNIDADES, type ParAcierto } from "./acierto-pronostico-reglas";

const par = (clave: string, pronostico: number, real: number, censurada = false): ParAcierto => ({ clave, pronostico, real, censurada });

describe("el desvío que pone el azar (Poisson)", () => {
  it("sin nada esperado, ningún desvío", () => {
    expect(desvioDelAzar(0)).toBe(0);
  });
  it("los valores exactos con pocas unidades: con 1 esperada, el azar ya se aleja 0,74 en promedio", () => {
    expect(desvioDelAzar(0.5)).toBeCloseTo(2 * Math.exp(-0.5) * 0.5, 10);
    expect(desvioDelAzar(1)).toBeCloseTo(2 * Math.exp(-1), 10);
    expect(desvioDelAzar(2)).toBeCloseTo(8 * Math.exp(-2), 10);
    expect(desvioDelAzar(10)).toBeCloseTo(2.5022, 3);
  });
  it("con muchas unidades se acerca a √(2λ/π) y no se desborda", () => {
    for (const l of [80, 500, 5_000, 100_000]) expect(desvioDelAzar(l) / Math.sqrt((2 * l) / Math.PI)).toBeCloseTo(1, 2);
  });
  it("por prenda (1 o 2 vendidas) el azar solo ya falla más de la mitad: por eso nunca se mide por prenda", () => {
    expect(desvioDelAzar(1) / 1).toBeGreaterThan(0.7);
    expect(desvioDelAzar(2) / 2).toBeGreaterThan(0.5);
  });
});

describe("cuánto acertó un pronóstico", () => {
  it("el sesgo tiene signo: pidió más de lo que se vendió = se pasó", () => {
    const a = medirAcierto([par("polos", 600, 500), par("jeans", 600, 500)]);
    expect(a.sesgo).toBeCloseTo(0.2, 10);
    expect(a.veredicto).toBe("se-paso");
    const b = medirAcierto([par("polos", 400, 500), par("jeans", 400, 500)]);
    expect(b.sesgo).toBeCloseTo(-0.2, 10);
    expect(b.veredicto).toBe("se-quedo-corto");
  });

  it("el error suma lo que se alejó cada uno, para arriba o para abajo, sobre todo lo vendido (WMAPE)", () => {
    // Uno se pasa 10, el otro se queda corto 10: sin sesgo, pero se equivocó 20 de 40.
    const a = medirAcierto([par("a", 10, 20), par("b", 30, 20)]);
    expect(a.sesgo).toBe(0);
    expect(a.error).toBeCloseTo(0.5, 10);
  });

  it("nunca MAPE: lo que vendió poco pesa poco y no hace explotar la cifra", () => {
    // MAPE daría (900 % + 0 %) / 2 = 450 %; ponderado por lo vendido, 9 de 101.
    const a = medirAcierto([par("chica", 10, 1), par("grande", 100, 100)]);
    expect(a.error).toBeCloseTo(9 / 101, 10);
  });

  it("lo que no se vendió nada también cuenta: se pasó entero", () => {
    const a = medirAcierto([par("a", 20, 0), par("b", 40, 40)]);
    expect(a.error).toBeCloseTo(20 / 40, 10);
    expect(a.sesgo).toBeCloseTo(20 / 40, 10);
  });

  it("las agotadas van aparte: no entran a la cuenta y dicen si el pronóstico ya se había quedado corto", () => {
    const a = medirAcierto([par("a", 50, 50), par("b", 30, 45, true), par("c", 80, 20, true)]);
    expect(a.unidades).toBe(50);
    expect(a.pronosticado).toBe(50);
    expect(a.medidas).toBe(1);
    expect(a.error).toBe(0);
    expect(a.censuradas).toEqual([
      { clave: "b", pronostico: 30, real: 45, cortoSeguro: true },
      { clave: "c", pronostico: 80, real: 20, cortoSeguro: false },
    ]);
  });

  it("al lado del error, lo que fallaría un pronóstico perfecto con esas mismas cantidades", () => {
    const a = medirAcierto([par("a", 1, 2), par("b", 100, 90)]);
    expect(a.pisoDelAzar).toBeCloseTo((desvioDelAzar(1) + desvioDelAzar(100)) / 101, 10);
  });

  it(`con menos de ${MINIMO_UNIDADES} vendidas sin agotarse, la cifra no habla`, () => {
    expect(medirAcierto([par("a", 20, MINIMO_UNIDADES - 1)]).habla).toBe(false);
    expect(medirAcierto([par("a", 20, MINIMO_UNIDADES - 1)]).veredicto).toBeNull();
    expect(medirAcierto([par("a", 20, MINIMO_UNIDADES)]).habla).toBe(true);
    // Lo agotado no suma a la muestra.
    expect(medirAcierto([par("a", 20, 20), par("b", 20, 40, true)]).habla).toBe(false);
  });

  it("una diferencia que cabe en el azar no se cuenta como «se pasó»", () => {
    // 1.030 pedidas, 1.000 vendidas: 30 de diferencia, menos que 2·√1.030 ≈ 64.
    expect(medirAcierto([par("a", 1_030, 1_000)]).veredicto).toBe("dentro-del-azar");
    // 1.100 pedidas: 100 de diferencia, más que 2·√1.100 ≈ 66.
    expect(medirAcierto([par("a", 1_100, 1_000)]).veredicto).toBe("se-paso");
  });

  it("sin nada medido no inventa cifras", () => {
    const a = medirAcierto([]);
    expect(a).toMatchObject({ habla: false, sesgo: null, error: null, pisoDelAzar: null, veredicto: null, unidades: 0, medidas: 0 });
    expect(medirAcierto([par("a", 10, 0)]).sesgo).toBeNull();
  });

  it("no le cree a un número roto: negativo o no finito cuenta como cero", () => {
    const a = medirAcierto([par("a", Number.NaN, 40), par("b", -5, 10), par("c", 50, Number.POSITIVE_INFINITY)]);
    expect(a.pronosticado).toBe(50);
    expect(a.unidades).toBe(50);
  });
});
