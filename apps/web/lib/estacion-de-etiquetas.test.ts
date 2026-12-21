import { describe, expect, it } from "vitest";
import { estacionDeEtiquetas, estacionDeEtiquetasActiva, textoDeLaEstacion, unidadesComoParametro } from "./estacion-de-etiquetas";
import { VENTANAS } from "./ventana-de-impresion";

describe("estacionDeEtiquetasActiva: solo donde se imprime sin cuadro", () => {
  it("la ventana de etiquetas (Windows con kiosk-printing) es la estación", () => {
    expect(estacionDeEtiquetasActiva("etiquetas", "si")).toBe(true);
  });

  it("la Mac cuyo ayudante ve la Brother es la estación, desde el Chrome de siempre", () => {
    expect(estacionDeEtiquetasActiva("normal", "si", true)).toBe(true);
  });

  it("el Chrome de siempre sin ayudante, la ventana de la caja o un celular: no (el cuadro se abriría solo cada vez)", () => {
    expect(estacionDeEtiquetasActiva("normal", "si")).toBe(false);
    expect(estacionDeEtiquetasActiva("caja", "si")).toBe(false);
  });

  it("apagada a mano, no trabaja en ningún lado", () => {
    for (const v of VENTANAS) {
      expect(estacionDeEtiquetasActiva(v, "no")).toBe(false);
      expect(estacionDeEtiquetasActiva(v, "no", true)).toBe(false);
    }
  });

  it("nace encendida (en el servidor y donde nadie la tocó)", () => {
    expect(estacionDeEtiquetas.leerEnServidor()).toBe("si");
  });
});

describe("unidadesComoParametro: lo de la cola, como lo entiende la ruta de la tanda", () => {
  const a = "23ccc753-7162-4690-b831-a75aba93d2f9";
  const b = "09642317-7b50-4862-bf3a-17868d1bdf74";

  it("arma «id:n,id:n»", () => {
    expect(unidadesComoParametro({ [a]: 2, [b]: 1 })).toBe(`${a}:2,${b}:1`);
  });

  it("deja afuera lo que no es una prenda con una cantidad de 1 a 999", () => {
    expect(unidadesComoParametro({ [a]: 2, blusa: 3, [b]: 0 })).toBe(`${a}:2`);
    expect(unidadesComoParametro({ [a]: 1000, [b]: 2.5 })).toBe("");
    expect(unidadesComoParametro({ [a]: "3" })).toBe("");
  });

  it("lo que no es una lista no arma nada", () => {
    for (const raro of [null, undefined, [], "a:1", 3]) expect(unidadesComoParametro(raro)).toBe("");
  });
});

describe("textoDeLaEstacion", () => {
  it("dice si espera, cuántas tandas faltan, o que perdió la cola", () => {
    expect(textoDeLaEstacion(0, false)).toBe("Imprime las etiquetas del piso");
    expect(textoDeLaEstacion(1, false)).toBe("Etiquetas: 1 tanda por imprimir");
    expect(textoDeLaEstacion(3, false)).toBe("Etiquetas: 3 tandas por imprimir");
    expect(textoDeLaEstacion(3, true)).toBe("Etiquetas: sin conexión con la cola");
  });
});
