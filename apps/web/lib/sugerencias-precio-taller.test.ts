import { describe, expect, it } from "vitest";
import { ejemploDeMotivo } from "./sugerencias-precio-taller";

describe("ejemploDeMotivo — el porqué sigue a hacia dónde va el precio", () => {
  it("si sube, habla de lo que costó más", () => {
    expect(ejemploDeMotivo(25, 28)).toBe("Ej. subió la tela");
  });
  it("si baja, de lo que costó menos o de que rote", () => {
    expect(ejemploDeMotivo(25, 22)).toBe("Ej. bajó la tela o queremos que rote");
  });
  it("sin cambio que explicar, no promete nada", () => {
    expect(ejemploDeMotivo(null, 28)).toBe("Por qué cambia");
    expect(ejemploDeMotivo(25, null)).toBe("Por qué cambia");
    expect(ejemploDeMotivo(25, 25)).toBe("Por qué cambia");
  });
});
