import { describe, expect, it } from "vitest";
import { soles } from "./compras-reglas";
import { deDondeSaleElEstimado, estimadoQueCambio, leerCostoEstimado, textoCostoSinTela, usaElEstimado, type CostoEstimado } from "./orden-costo-estimado-reglas";

const ESTIMADO: CostoEstimado = { costo: 10.9, base: "taller", ordenes: 4, prendas: 196 };

describe("leerCostoEstimado", () => {
  it("lee la respuesta de la base, también con números como texto", () => {
    expect(leerCostoEstimado({ hace_falta: true, costo: 10.9, base: "taller", ordenes: 4, prendas: 196 })).toEqual({ haceFalta: true, estimado: ESTIMADO });
    expect(leerCostoEstimado({ hace_falta: true, costo: "16.70", base: "categoria", ordenes: "1", prendas: "16" }).estimado).toEqual({ costo: 16.7, base: "categoria", ordenes: 1, prendas: 16 });
  });
  it("sin historia hace falta pero no hay cifra; sin falta de tela no hay nada", () => {
    expect(leerCostoEstimado({ hace_falta: true, costo: null })).toEqual({ haceFalta: true, estimado: null });
    expect(leerCostoEstimado({ hace_falta: false })).toEqual({ haceFalta: false, estimado: null });
  });
  it("lo que no se entiende no inventa una cifra", () => {
    for (const malo of [null, undefined, "texto", 3, { hace_falta: true, costo: 0, base: "taller", ordenes: 1, prendas: 1 }, { hace_falta: true, costo: 5, base: "otra", ordenes: 1, prendas: 1 }, { hace_falta: true, costo: "abc", base: "taller", ordenes: 1, prendas: 1 }]) {
      expect(leerCostoEstimado(malo).estimado).toBeNull();
    }
  });
});

describe("deDondeSaleElEstimado", () => {
  it("dice de dónde sale en una línea corta, con singular y plural", () => {
    expect(deDondeSaleElEstimado(ESTIMADO)).toBe("Promedio de 4 órdenes del Taller");
    expect(deDondeSaleElEstimado({ ...ESTIMADO, base: "categoria", ordenes: 1 })).toBe("Promedio de 1 orden de su categoría");
    expect(deDondeSaleElEstimado({ ...ESTIMADO, base: "modelo", ordenes: 2 })).toBe("Promedio de 2 órdenes de este modelo");
    for (const base of ["modelo", "categoria", "taller"] as const) {
      expect(deDondeSaleElEstimado({ ...ESTIMADO, base }).split(" ").length).toBeLessThanOrEqual(8); // «Poco texto a la vista»
    }
  });
});

describe("textoCostoSinTela", () => {
  it("dice cuánto sale sin tela, según falte anotarla o declararla", () => {
    // `soles` une «S/» y la cifra con un espacio que no se parte: la cifra nunca queda sola en otra línea.
    expect(textoCostoSinTela(0, "anotar")).toBe(`Esta orden no tiene la tela anotada: su costo sale en ${soles(0)} por prenda.`);
    expect(textoCostoSinTela(3.5, "declarar")).toBe(`Esta orden no declaró su tela: su costo sale en ${soles(3.5)} por prenda.`);
    expect(soles(3.5)).toMatch(/^S\/.3\.50$/);
    expect(textoCostoSinTela(null, "anotar")).toBe("Esta orden no tiene la tela anotada: su costo saldría sin tela.");
  });
});

describe("usaElEstimado", () => {
  const base = { frenaLaTela: true, permisoSinTela: false, esMuestra: false, yaEstaba: false, estimado: ESTIMADO };
  it("se ofrece solo cuando la tela frena y hay una cifra", () => {
    expect(usaElEstimado(base)).toBe(true);
    expect(usaElEstimado({ ...base, frenaLaTela: false })).toBe(false);
    expect(usaElEstimado({ ...base, estimado: null })).toBe(false);
  });
  it("no se ofrece si un líder ya la dejó pasar sin tela, ni en una muestra ni en una orden «ya estaban registradas»", () => {
    expect(usaElEstimado({ ...base, permisoSinTela: true })).toBe(false);
    expect(usaElEstimado({ ...base, esMuestra: true })).toBe(false);
    expect(usaElEstimado({ ...base, yaEstaba: true })).toBe(false);
  });
});

describe("estimadoQueCambio", () => {
  it("lee la cifra nueva cuando la base frenó porque cambió", () => {
    expect(estimadoQueCambio({ hint: "costo_estimado_cambio", details: JSON.stringify({ costo: 12, base: "categoria" }) })).toEqual({ costo: 12, base: "categoria" });
  });
  it("otro error, o un detalle que no se entiende, no trae cifra", () => {
    expect(estimadoQueCambio({ hint: "orden_cerrada", details: JSON.stringify({ costo: 12, base: "taller" }) })).toBeNull();
    expect(estimadoQueCambio({ hint: "costo_estimado_cambio", details: "no es json" })).toBeNull();
    expect(estimadoQueCambio({ hint: "costo_estimado_cambio", details: null })).toBeNull();
    expect(estimadoQueCambio(null)).toBeNull();
  });
});
