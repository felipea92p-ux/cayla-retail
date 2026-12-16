import { describe, expect, it } from "vitest";
import { sugerenciasDeGuia } from "./sugerencias-guia-remision";

describe("sugerenciasDeGuia", () => {
  const base = { prendas: 10, hoy: "2026-12-15" };
  it("propone el transportista que un líder dejó por defecto", () => {
    const s = sugerenciasDeGuia({ ...base, transportistas: [{ ruc: "20100000001", predeterminado: false }, { ruc: "20512528458", predeterminado: true }] });
    expect(s.transportistaRuc).toBe("20512528458");
  });
  it("con una sola empresa registrada, esa", () => {
    expect(sugerenciasDeGuia({ ...base, transportistas: [{ ruc: "20100000001", predeterminado: false }] }).transportistaRuc).toBe("20100000001");
  });
  it("con varias y ninguna por defecto, no adivina", () => {
    const s = sugerenciasDeGuia({ ...base, transportistas: [{ ruc: "20100000001", predeterminado: false }, { ruc: "20100000002", predeterminado: false }] });
    expect(s.transportistaRuc).toBe("");
  });
  it("sin empresas, vacío", () => expect(sugerenciasDeGuia({ ...base, transportistas: [] }).transportistaRuc).toBe(""));
  it("la fecha es hoy, el peso sale de las prendas y es un bulto", () => {
    expect(sugerenciasDeGuia({ ...base, transportistas: [] })).toMatchObject({ fechaEntrega: "2026-12-15", pesoKg: 3, bultos: 1 });
  });
});
