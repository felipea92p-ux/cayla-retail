import { describe, expect, it } from "vitest";
import { leerPropietarios } from "./propietarios-reglas";

describe("leerPropietarios", () => {
  const bien = { yo: "a", propietarios: [{ persona_id: "a", nombre: "Felipe Alvarez" }], candidatos: [] };

  it("lee lo que manda la base", () => {
    expect(leerPropietarios(bien)).toEqual({ yo: "a", propietarios: [{ personaId: "a", nombre: "Felipe Alvarez" }], candidatos: [] });
  });

  it("quien no es Propietario recibe null", () => {
    expect(leerPropietarios(null)).toBeNull();
  });

  it("una fila rota no produce una lista a medias", () => {
    expect(leerPropietarios({ ...bien, propietarios: [{ persona_id: "a" }] })).toBeNull();
    expect(leerPropietarios({ ...bien, candidatos: "x" })).toBeNull();
    expect(leerPropietarios({ ...bien, yo: "" })).toBeNull();
  });
});
