import { describe, expect, it } from "vitest";
import { CASILLAS_DE_FABRICA } from "./margen-por-rasgos";
import { ICONO_DE_RESPALDO, iconoDeRasgo, pieDeRasgo, preguntaDeRasgo } from "./rasgos-de-prenda";

describe("el ícono de cada casilla", () => {
  it("cada casilla de fábrica tiene el suyo, y no se repite", () => {
    const iconos = CASILLAS_DE_FABRICA.map((c) => iconoDeRasgo(c.codigo));
    expect(iconos.every((i) => i !== ICONO_DE_RESPALDO)).toBe(true);
    expect(new Set(iconos).size).toBe(iconos.length);
  });
  it("una casilla que creó el Admin lleva el de respaldo", () => {
    expect(iconoDeRasgo("hecha_a_mano")).toBe(ICONO_DE_RESPALDO);
  });
});

describe("la pregunta para reconocerla", () => {
  it("la tienen las que se marcan a mano, no las que llegan solas", () => {
    for (const c of CASILLAS_DE_FABRICA) {
      const p = preguntaDeRasgo(c.codigo);
      if (c.origen === "a_mano") expect(p).toMatch(/^Pregúntate: ¿.+\?$/);
      else expect(p).toBeNull();
    }
    expect(preguntaDeRasgo("hecha_a_mano")).toBeNull();
  });
});

it("el pie dice los puntos de la casilla", () => {
  expect(pieDeRasgo(3)).toBe("El +3 % es un punto de partida: se ajusta con tus ventas.");
});
