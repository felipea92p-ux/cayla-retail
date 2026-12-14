import { describe, expect, it } from "vitest";
import { antesDeGuardar, camposDelSugerido, huboCambio, leerMargen, leerParametrosTaller, paraGuardar, problemaDelMargen, textoDeMargen, textoDeMesNormal, textoSugeridoGuardado } from "./parametros-taller-reglas";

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
    expect(mes).toMatchObject({ requerido: false, hecho: false, pendiente: "Corrige las prendas del mes, o déjalo vacío." });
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

describe("guardar sin pisar a nadie (/chaos 2026-12-10)", () => {
  const base = { prendasMesNormal: 700, margenPct: 10, actualizadoEn: null, actualizadoPor: null };
  it("el pie no repite la frase de error del campo", () => {
    const [mes, margen] = camposDelSugerido({ mes: "0", margen: "100", responsableListo: true });
    expect(mes.pendiente).toBe("Corrige las prendas del mes, o déjalo vacío.");
    expect(margen.pendiente).toBe("Corrige el margen.");
    expect(camposDelSugerido({ mes: "", margen: "", responsableListo: true })[1].pendiente).toBe("Escribe el margen.");
  });
  it("«No cambió nada» solo si se mandó lo mismo que la hoja leyó, diga lo que diga la base", () => {
    expect(huboCambio(base, { prendasMesNormal: 700, margenPct: 10 })).toBe(false);
    expect(huboCambio(base, { prendasMesNormal: 700, margenPct: 12.5 })).toBe(true);
    expect(huboCambio(base, { prendasMesNormal: null, margenPct: 10 })).toBe(true);
  });
  it("nadie la tocó: se guarda", () => {
    expect(antesDeGuardar({ leido: base, ahora: { ...base }, escrito: { mes: "700", margen: "15" }, enviado: null })).toEqual({ tipo: "guardar" });
  });
  it("lo que hay es lo que esta hoja mandó y se perdió la respuesta: se guarda (el reintento)", () => {
    const ahora = { ...base, margenPct: 15, actualizadoPor: "Rosa Pérez" };
    expect(antesDeGuardar({ leido: base, ahora, escrito: { mes: "700", margen: "15" }, enviado: { prendasMesNormal: 700, margenPct: 15 } })).toEqual({ tipo: "guardar" });
  });
  it("otra persona cambió el margen y tú el mes: no se guarda; queda tu mes y su margen, y se dice quién", () => {
    const ahora = { ...base, margenPct: 30, actualizadoPor: "Rosa Pérez" };
    const r = antesDeGuardar({ leido: base, ahora, escrito: { mes: "800", margen: "10" }, enviado: null });
    expect(r).toEqual({
      tipo: "otro-cambio",
      mes: "800",
      margen: "30",
      aviso: "Rosa Pérez lo cambió mientras tenías la hoja abierta: ahora dice 700 prendas al mes y 30 % de margen. Revisa y vuelve a guardar.",
    });
  });
  it("los dos cambiaron el margen: queda el tuyo escrito, para que decidas con el aviso a la vista", () => {
    const ahora = { ...base, margenPct: 30, actualizadoPor: null };
    const r = antesDeGuardar({ leido: base, ahora, escrito: { mes: "700", margen: "21" }, enviado: null });
    expect(r).toMatchObject({ tipo: "otro-cambio", mes: "700", margen: "21" });
    expect(r.tipo === "otro-cambio" && r.aviso.startsWith("Alguien lo cambió")).toBe(true);
  });
});
