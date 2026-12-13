import { describe, expect, it } from "vitest";
import { cookiePorOtra, leerAnotaciones, leerPorQuien, leerValorPorOtra, personaElegida, personaPerdida, primerNombreDe, quedaComoDe } from "./por-otra-persona-reglas";

const catherine = { personaId: "c", nombre: "Catherine Prueba" };

describe("anotar por otra persona", () => {
  it("la cookie vale dos horas, dice de quién es y salir la borra", () => {
    expect(cookiePorOtra("f", "c")).toBe("cayla_por_otra_persona=f:c; path=/compras; max-age=7200; samesite=lax");
    expect(cookiePorOtra("f", null)).toContain("max-age=0");
  });

  it("solo se elige a quien está en la lista", () => {
    expect(personaElegida("f:c", [catherine], "f")).toEqual(catherine);
    expect(personaElegida("f:x", [catherine], "f")).toBeNull();
    expect(personaElegida("f:c", null, "f")).toBeNull();
    expect(personaElegida(undefined, [catherine], "f")).toBeNull();
  });

  it("otra cuenta en la misma computadora no hereda el modo", () => {
    expect(personaElegida("f:c", [catherine], "otra")).toBeNull();
    expect(leerValorPorOtra("c", "f")).toBeNull();
    expect(leerValorPorOtra("f:c", null)).toBeNull();
    expect(leerValorPorOtra("f:c", "f")).toBe("c");
  });

  it("avisa si la página ya no está en la persona por la que la pestaña anotaba", () => {
    expect(personaPerdida("c", null)).toBe("c"); // pasaron las dos horas
    expect(personaPerdida("c", "b")).toBe("c"); // se cambió en otra pestaña
    expect(personaPerdida("c", "c")).toBeNull();
    expect(personaPerdida(null, "c")).toBeNull();
  });

  it("quien no es Propietario no recibe lista", () => {
    expect(leerPorQuien(null)).toBeNull();
    expect(leerPorQuien([{ persona_id: "c", nombre: "Catherine Prueba" }])).toEqual([catherine]);
    expect(leerPorQuien([{ persona_id: "c" }])).toBeNull();
  });

  it("primer nombre y marcas", () => {
    expect(primerNombreDe("Catherine Prueba")).toBe("Catherine");
    expect(quedaComoDe(catherine)).toBe("Queda como de Catherine, anotado por ti.");
    expect(quedaComoDe(null)).toBeNull();
    expect(leerAnotaciones({ a: "Felipe Alvarez", b: 3 })).toEqual(new Map([["a", "Felipe Alvarez"]]));
    expect(leerAnotaciones(null).size).toBe(0);
  });
});
