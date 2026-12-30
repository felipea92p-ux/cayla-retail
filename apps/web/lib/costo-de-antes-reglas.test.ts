import { describe, expect, it } from "vitest";
import { costoDeAntes, fraseDelCostoDeAntes, montoDeAntes, pagadoConFactura, ultimaCompraDe, type CostoDeAntes } from "./costo-de-antes-reglas";
import { leerCostoPrenda } from "./costo-prenda-reglas";

const compra = (fecha: string, costo: number, origen = "compra") => ({
  fecha, origen, llegaron: 4, costo_llegaron: costo, ya_habia: 3, costo_antes: 28, costo_despues: 32.25, documento: null, proveedor: null, persona: null,
});
const leida = (compras: unknown[]) => leerCostoPrenda({ compras, hoy: { stock: 3, costo: 32.25 }, inicio: { fecha: null, costo: null }, correcciones: [] });
const soles = (n: number) => `S/ ${n.toFixed(2)}`;
const frase = (a: CostoDeAntes, hoy = "2026-12-29") => {
  const f = fraseDelCostoDeAntes(a, hoy, soles);
  return `${f.antes} ${f.monto}${f.despues}`;
};

describe("ultimaCompraDe", () => {
  it("es lo que se pagó en la compra más reciente, no el promedio en que quedó la prenda", () => {
    const c = leida([compra("2026-12-03T20:06:20-05:00", 45), compra("2026-11-14T18:38:35-05:00", 28)]);
    expect(ultimaCompraDe(c)).toEqual({ costo: 45, fecha: "2026-12-03T20:06:20-05:00" });
  });
  it("lo que hizo el Taller no es una compra", () => {
    expect(ultimaCompraDe(leida([compra("2026-11-05T10:00:00-05:00", 31, "produccion")]))).toBeNull();
    expect(ultimaCompraDe(leida([compra("2026-10-05T10:00:00-05:00", 20), compra("2026-11-05T10:00:00-05:00", 31, "produccion")]))?.costo).toBe(20);
  });
  it("sin compras, con una en 0 o sin lectura: no se sabe", () => {
    expect(ultimaCompraDe(leida([]))).toBeNull();
    expect(ultimaCompraDe(leida([compra("2026-11-05T10:00:00-05:00", 0)]))).toBeNull();
    expect(ultimaCompraDe(null)).toBeNull();
  });
});

describe("costoDeAntes", () => {
  const FECHA = "2026-12-03T20:06:20-05:00";
  const refs = (...anterior: number[]) => ({ anterior: Object.fromEntries(anterior.map((n, i) => [`v${i}`, n])), tasaIgv: 0.18 });
  const V = ["v0", "v1", "v2"];
  it("la compra manda sobre la ficha", () => {
    expect(costoDeAntes({ costo: 45, fecha: FECHA }, V, refs(32.25, 40.75))).toEqual({ de: "compra", costo: 45, fecha: FECHA });
  });
  it("sin compra, la ficha de lo que entra; una talla sin costo no cuenta, y una que no entra tampoco", () => {
    expect(costoDeAntes(null, V, refs(20, 0, 20))).toEqual({ de: "ficha", desde: 20, hasta: 20 });
    expect(costoDeAntes(null, V, refs(20, 18))).toEqual({ de: "ficha", desde: 18, hasta: 20 });
    expect(costoDeAntes(null, ["v0"], refs(20, 18))).toEqual({ de: "ficha", desde: 20, hasta: 20 });
  });
  it("todo en 0 (Blusa Anémona): nada, nunca «S/ 0.00»", () => {
    expect(costoDeAntes(null, V, refs(0, 0))).toBeNull();
    expect(costoDeAntes(null, V, refs())).toBeNull();
  });
  it("con factura dice lo que se pagó, no lo guardado sin IGV (los cinco modelos de producción al 2026-12-29)", () => {
    for (const [guardado, papel, pagado] of [[22.03, 26, 26], [38.14, 45.01, 45], [9.32, 11, 11], [50.85, 60, 60]] as const) {
      expect(costoDeAntes({ costo: guardado, fecha: FECHA }, V, refs(papel, papel))).toMatchObject({ costo: pagado });
    }
  });
  it("sin factura el costo de hoy es el guardado, y no se le suma nada", () => {
    expect(costoDeAntes({ costo: 38.14, fecha: FECHA }, V, refs(38.14, 38.14))).toMatchObject({ costo: 38.14 });
  });
});

describe("pagadoConFactura", () => {
  it("PROPIEDAD: todo monto en soles enteros vuelve igual, y cualquier otro da el mismo neto", () => {
    for (let soles = 1; soles <= 500; soles++) expect(pagadoConFactura(Math.round((soles / 1.18) * 100) / 100, 0.18)).toBe(soles);
    for (let cts = 101; cts <= 20_000; cts += 7) {
      const neto = Math.round(cts / 1.18) / 100;
      expect(Math.round((pagadoConFactura(neto, 0.18) / 1.18) * 100) / 100).toBe(neto);
    }
  });
});

describe("montoDeAntes: lo que pone «Costó igual»", () => {
  it("el de la compra o el de la ficha; con dos costos distintos, ninguno", () => {
    expect(montoDeAntes({ de: "compra", costo: 45, fecha: "2026-12-03T20:06:20-05:00" })).toBe(45);
    expect(montoDeAntes({ de: "ficha", desde: 20, hasta: 20 })).toBe(20);
    expect(montoDeAntes({ de: "ficha", desde: 18, hasta: 20 })).toBeNull();
  });
});

describe("fraseDelCostoDeAntes", () => {
  const a = (fecha: string): CostoDeAntes => ({ de: "compra", costo: 45, fecha });
  it("dice cuándo, en palabras y en hora de Lima", () => {
    expect(frase(a("2026-12-03T20:06:20-05:00"))).toBe("La última vez costó S/ 45.00, el 3 de diciembre.");
    expect(frase(a("2026-12-29T09:00:00-05:00"))).toBe("La última vez costó S/ 45.00, hoy.");
    // 23:30 del 28 en Lima ya es el 29 en UTC: sigue siendo ayer.
    expect(frase(a("2026-12-29T04:30:00Z"))).toBe("La última vez costó S/ 45.00, ayer.");
  });
  it("con el año cuando es otro, también con el cambio de año en Lima", () => {
    expect(frase(a("2026-12-03T20:06:20-05:00"), "2027-01-10")).toBe("La última vez costó S/ 45.00, el 3 de diciembre de 2026.");
    expect(frase(a("2027-01-01T03:00:00Z"), "2027-01-10")).toBe("La última vez costó S/ 45.00, el 31 de diciembre de 2026.");
  });
  it("la ficha no dice «la última vez»: nadie registró esa compra", () => {
    expect(frase({ de: "ficha", desde: 20, hasta: 20 })).toBe("En su ficha cuesta S/ 20.00.");
    expect(frase({ de: "ficha", desde: 18, hasta: 20 })).toBe("En su ficha cuesta de S/ 18.00 a S/ 20.00.");
  });
});
