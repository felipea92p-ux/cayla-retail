import { describe, expect, it } from "vitest";
import { consignadasDeLaCola, estacionDeEtiquetas, estacionDeEtiquetasActiva, idsDeLosRotulos, puedeImprimirAhora, rotulosDeLaCola, rotulosParaImprimir, textoDeLaEstacion, unidadesComoParametro } from "./estacion-de-etiquetas";
import { armarRotulos, rotuloDeMarca } from "./rotulos-reglas";
import { VENTANAS } from "./ventana-de-impresion";

describe("estacionDeEtiquetasActiva: solo donde se imprime sin cuadro", () => {
  it("la ventana de etiquetas (Windows con kiosk-printing) es la estación", () => {
    expect(estacionDeEtiquetasActiva("etiquetas", "si")).toBe(true);
  });

  it("la computadora (Mac, o Windows desde ADR-0750) cuyo ayudante ve la Brother es la estación, desde el Chrome de siempre y sin marcar la ventana", () => {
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

describe("puedeImprimirAhora: en Windows, solo la pestaña que se ve", () => {
  it("con window.print(), una pestaña de atrás no toma tandas (Chrome le deja la impresión en espera)", () => {
    expect(puedeImprimirAhora(false, false)).toBe(false);
    expect(puedeImprimirAhora(false, true)).toBe(true);
  });

  it("con el ayudante (Mac, o Windows desde ADR-0750) imprime aunque la pestaña esté atrás", () => {
    expect(puedeImprimirAhora(true, false)).toBe(true);
    expect(puedeImprimirAhora(true, true)).toBe(true);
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

describe("rótulos desde la cola: la estación arma los mismos que la pantalla", () => {
  const p1 = "11111111-1111-4111-8111-111111111111";
  const p2 = "22222222-2222-4222-8222-222222222222";
  const m1 = "33333333-3333-4333-8333-333333333333";
  const modelos = [
    { productoId: p1, referencia: "Blusa Mar", marca: "CAYLA", tallas: ["S", "M"] },
    { productoId: p2, referencia: "Polo Sol", marca: "CAYLA", tallas: ["M"] },
  ];
  const marcas = [{ id: m1, nombre: "Acuarela" }];

  it("deja pasar solo claves de prenda (hasta 4 juntas) o de marca, con 1 a 20 copias", () => {
    const cola = [
      { clave: p1, copias: 2 },
      { clave: `${p1}+${p2}`, copias: 1 },
      { clave: `marca:${m1}`, copias: 3 },
      { clave: "blusa", copias: 1 },
      { clave: p2, copias: 0 },
      { clave: p2, copias: 21 },
      { clave: `${p1}+${p2}+${p1}+${p2}+${p1}`, copias: 1 },
      "suelto",
    ];
    expect(rotulosDeLaCola(cola)).toEqual([
      { clave: p1, copias: 2 },
      { clave: `${p1}+${p2}`, copias: 1 },
      { clave: `marca:${m1}`, copias: 3 },
    ]);
    expect(rotulosDeLaCola(null)).toEqual([]);
  });

  it("pide a la base las prendas y las marcas que nombran, sin repetir", () => {
    expect(idsDeLosRotulos([{ clave: p1, copias: 1 }, { clave: `${p1}+${p2}`, copias: 1 }, { clave: `marca:${m1}`, copias: 1 }])).toEqual({ productos: [p1, p2], marcas: [m1] });
  });

  it("arma cada rótulo con su clave de siempre, tantas veces como sus copias", () => {
    const salen = rotulosParaImprimir([{ clave: p1, copias: 2 }, { clave: `${p1}+${p2}`, copias: 1 }, { clave: `marca:${m1}`, copias: 1 }], modelos, marcas);
    expect(salen.map((r) => r.clave)).toEqual([p1, p1, `${p1}+${p2}`, `marca:${m1}`]);
    expect(salen[0]).toEqual(armarRotulos([modelos[0]], false)[0]);
    expect(salen[2]).toEqual(armarRotulos(modelos, true)[0]);
    expect(salen[3]).toEqual(rotuloDeMarca(marcas[0]));
  });

  it("un rótulo cuya prenda o marca ya no está no sale a medias", () => {
    const otra = "44444444-4444-4444-8444-444444444444";
    expect(rotulosParaImprimir([{ clave: `${p1}+${otra}`, copias: 1 }, { clave: `marca:${otra}`, copias: 1 }], modelos, marcas)).toEqual([]);
  });
});

describe("consignadasDeLaCola (ADR-0751)", () => {
  const a = "11111111-1111-4111-8111-111111111111";
  const b = "22222222-2222-4222-8222-222222222222";
  it("la lista de prendas, sin lo que no es un id y sin repetidas", () => expect(consignadasDeLaCola([a, "blusa", 3, b, a, null])).toEqual([a, b]));
  it("lo que no es una lista, nada", () => {
    expect(consignadasDeLaCola(null)).toEqual([]);
    expect(consignadasDeLaCola({ [a]: 1 })).toEqual([]);
  });
});
