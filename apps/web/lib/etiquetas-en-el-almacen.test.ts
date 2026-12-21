import { afterEach, describe, expect, it, vi } from "vitest";
import { MQ_SIN_IMPRESORA } from "./imprimir-al-cobrar";
import {
  caraDelPedido,
  enElAlmacenDeFabrica,
  faseDeLaBase,
  frenoDelPedido,
  imprimirEnElAlmacen,
  MAX_POR_PRENDA_EN_EL_ALMACEN,
  MAX_POR_TANDA_EN_EL_ALMACEN,
  MAX_PRENDAS_EN_EL_ALMACEN,
  muestraElInterruptor,
  frenoDeLosRotulos,
  rotulosDelPedido,
  totalDeUnidades,
  unidadesDeLaHoja,
} from "./etiquetas-en-el-almacen";

/** Un navegador de mentira: qué guardó el aparato y si se maneja con el dedo y sin mouse. */
function aparato({ guardado = {}, sinMouse, sinAlmacen = false }: { guardado?: Record<string, string>; sinMouse: boolean; sinAlmacen?: boolean }) {
  const preguntas: string[] = [];
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (clave: string) => {
        if (sinAlmacen) throw new Error("SecurityError");
        return guardado[clave] ?? null;
      },
    },
    matchMedia: (mq: string) => {
      preguntas.push(mq);
      return { matches: sinMouse };
    },
  });
  return preguntas;
}

describe("imprimirEnElAlmacen: el celular manda, la computadora imprime donde está", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("la regla de fábrica: encendido sin mouse (celular, tablet), apagado con mouse", () => {
    expect(enElAlmacenDeFabrica(true)).toBe("si");
    expect(enElAlmacenDeFabrica(false)).toBe("no");
  });

  it("en un celular donde nadie lo tocó, viene encendido: las etiquetas van al almacén", () => {
    const preguntas = aparato({ sinMouse: true });
    expect(imprimirEnElAlmacen.leer()).toBe("si");
    expect(preguntas).toContain(MQ_SIN_IMPRESORA);
  });

  it("en la computadora del almacén, viene apagado: imprime ahí mismo, como siempre", () => {
    aparato({ sinMouse: false });
    expect(imprimirEnElAlmacen.leer()).toBe("no");
  });

  it("lo elegido a mano gana sobre el aparato (una tablet que sí imprime, o una computadora sin la Brother)", () => {
    aparato({ sinMouse: true, guardado: { "cayla-etiquetas-en-el-almacen": "no" } });
    expect(imprimirEnElAlmacen.leer()).toBe("no");
    aparato({ sinMouse: false, guardado: { "cayla-etiquetas-en-el-almacen": "si" } });
    expect(imprimirEnElAlmacen.leer()).toBe("si");
  });

  it("sin almacenamiento o con algo raro guardado, vale el de fábrica del aparato", () => {
    aparato({ sinMouse: true, sinAlmacen: true });
    expect(imprimirEnElAlmacen.leer()).toBe("si");
    aparato({ sinMouse: false, guardado: { "cayla-etiquetas-en-el-almacen": "quizas" } });
    expect(imprimirEnElAlmacen.leer()).toBe("no");
  });

  it("en el servidor, que no sabe qué aparato es, arranca apagado", () => {
    expect(imprimirEnElAlmacen.leerEnServidor()).toBe("no");
  });

  it("el interruptor se ve sin mouse, o donde ya está encendido para poder apagarlo; en la computadora de siempre, no", () => {
    expect(muestraElInterruptor(true, "si")).toBe(true);
    expect(muestraElInterruptor(true, "no")).toBe(true);
    expect(muestraElInterruptor(false, "si")).toBe(true);
    expect(muestraElInterruptor(false, "no")).toBe(false);
  });
});

describe("unidadesDeLaHoja: lo que viaja es qué imprimir, nunca el precio", () => {
  it("cuenta la hoja (una etiqueta por unidad) por prenda", () => {
    const hoja = [{ varianteId: "a" }, { varianteId: "a" }, { varianteId: "b" }, { varianteId: "a" }];
    expect(unidadesDeLaHoja(hoja)).toEqual({ a: 3, b: 1 });
    expect(totalDeUnidades(unidadesDeLaHoja(hoja))).toBe(4);
  });

  it("una hoja vacía no lleva prendas", () => {
    expect(unidadesDeLaHoja([])).toEqual({});
  });

  it("una prenda no pasa del tope que acepta la base", () => {
    const hoja = Array.from({ length: MAX_POR_PRENDA_EN_EL_ALMACEN + 5 }, () => ({ varianteId: "a" }));
    expect(unidadesDeLaHoja(hoja)).toEqual({ a: MAX_POR_PRENDA_EN_EL_ALMACEN });
  });
});

describe("frenoDelPedido: lo que la base rechazaría, dicho antes del viaje", () => {
  it("sin etiquetas no se manda", () => {
    expect(frenoDelPedido({})).toMatch(/No hay etiquetas/);
  });

  it("hasta el tope de la tanda se manda; un paso más, no", () => {
    expect(frenoDelPedido({ a: 999, b: 999, c: MAX_POR_TANDA_EN_EL_ALMACEN - 1998 })).toBeNull();
    expect(frenoDelPedido({ a: 999, b: 999, c: MAX_POR_TANDA_EN_EL_ALMACEN - 1997 })).toMatch(/hasta 2[.,]?000/);
  });

  it("hasta 250 prendas distintas se manda; una más, no (la estación las lee por la dirección)", () => {
    const prendas = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i}`, 1]));
    expect(frenoDelPedido(prendas(MAX_PRENDAS_EN_EL_ALMACEN))).toBeNull();
    expect(frenoDelPedido(prendas(MAX_PRENDAS_EN_EL_ALMACEN + 1))).toMatch(/250 por vez/);
  });
});

describe("caraDelPedido y faseDeLaBase", () => {
  it("dice cuántas y dónde, en singular con una sola", () => {
    expect(caraDelPedido("en-cola", 12)).toEqual({ texto: "12 etiquetas en la cola del almacén", tono: "pizarra" });
    expect(caraDelPedido("impresa", 1)).toEqual({ texto: "1 etiqueta impresa en el almacén", tono: "verde" });
    expect(caraDelPedido("impresa", 3).texto).toBe("3 etiquetas impresas en el almacén");
    expect(caraDelPedido("error", 3).tono).toBe("ambar");
  });

  it("con rótulos habla de rótulos", () => {
    expect(caraDelPedido("en-cola", 1, "rotulo").texto).toBe("1 rótulo en la cola del almacén");
    expect(caraDelPedido("impresa", 4, "rotulo").texto).toBe("4 rótulos impresos en el almacén");
  });

  it("solo «impresa» la da por impresa; lo demás (pendiente, tomada, sin respuesta) sigue en la cola", () => {
    expect(faseDeLaBase("impresa")).toBe("impresa");
    for (const estado of ["pendiente", "tomada", null, undefined, 3]) expect(faseDeLaBase(estado)).toBe("en-cola");
  });
});

describe("rotulosDelPedido y frenoDeLosRotulos: lo que viaja desde la pantalla de Rótulos", () => {
  it("cada rótulo con sus copias, en el orden de la tira; los que no salen no viajan; tope de 20", () => {
    const rotulos = [{ clave: "a" }, { clave: "b+c" }, { clave: "marca:m" }, { clave: "d" }];
    expect(rotulosDelPedido(rotulos, { a: 2, "b+c": 0, "marca:m": 25 })).toEqual([
      { clave: "a", copias: 2 },
      { clave: "marca:m", copias: 20 },
    ]);
  });

  it("sin rótulos no se manda; hasta 100 sí, uno más no", () => {
    expect(frenoDeLosRotulos([])).toMatch(/No hay rótulos/);
    expect(frenoDeLosRotulos(Array.from({ length: 100 }, () => ({ copias: 1 })))).toBeNull();
    expect(frenoDeLosRotulos(Array.from({ length: 101 }, () => ({ copias: 1 })))).toMatch(/100 por vez/);
  });
});
