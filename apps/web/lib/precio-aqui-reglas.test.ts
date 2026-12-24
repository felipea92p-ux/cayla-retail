import { describe, expect, it } from "vitest";
import { FRASE_PRECIO_CON_TOPE } from "./catalogo-topes";
import {
  NADA_ESCRITO,
  alcancesDePrecio,
  escribirPrecioAqui,
  excepcionesPorTienda,
  fraseDeLineas,
  lineasPrecioAqui,
  pasosPrecioAqui,
  planPrecioAqui,
  precioHoyAqui,
  problemaDelPlan,
  valorAqui,
  type AlcancePrecio,
  type EscritoAqui,
  type TallaAqui,
} from "./precio-aqui-reglas";
import { FRASE_BAJO_COSTO } from "./precio-sede-reglas";
import type { NombresFicha } from "./variantes-ficha-reglas";

// La prenda de la captura de Felipe (2026-12-24): cuatro colores, dos tallas; vale S/ 48.90 y TRU la vende a S/ 49.90.
const COLORES = ["ARE", "BLA", "GRI", "NEG"];
const TALLAS = ["lxl", "sm"];
const n: NombresFicha = {
  color: (c) => ({ ARE: "Arena", BLA: "Blanco", GRI: "Gris perla", NEG: "Negro" })[c ?? ""] ?? "Sin color",
  talla: (t) => ({ lxl: "L/XL", sm: "S/M" })[t ?? ""] ?? "",
};
const talla = (colorCodigo: string | null, tallaId: string | null, extra: Partial<TallaAqui> = {}): TallaAqui => ({
  id: `${colorCodigo}-${tallaId}`,
  colorCodigo,
  tallaId,
  precio: 48.9,
  costo: 20,
  obsequio: false,
  ...extra,
});
const PRENDA = COLORES.flatMap((c) => TALLAS.map((t) => talla(c, t)));

type Tienda = { tallas?: TallaAqui[]; propio?: number | null; general?: number | null; excepciones?: Record<string, number> };
const tienda = ({ tallas = PRENDA, propio = 49.9, general = 48.9, excepciones = {} }: Tienda = {}) => ({
  tallas,
  propio,
  general,
  excepciones: new Map(Object.entries(excepciones)),
});
const escribir = (alcance: AlcancePrecio, id: string, texto: string, desde: EscritoAqui = NADA_ESCRITO, tallas = PRENDA) =>
  escribirPrecioAqui(desde, alcance, tallas, id, texto);
const plan = (escrito: EscritoAqui, t: Tienda = {}) => planPrecioAqui({ ...tienda(t), escrito });
const lineas = (escrito: EscritoAqui, t: Tienda = {}) =>
  lineasPrecioAqui(plan(escrito, t), tienda(t).tallas, n).map((l) => [l.texto, l.antes, l.despues]);

describe("alcancesDePrecio: qué opciones ofrece el selector", () => {
  it("con varios colores y varias tallas, las tres", () => {
    expect(alcancesDePrecio(PRENDA)).toEqual([
      { clave: "toda", etiqueta: "Todo" },
      { clave: "color", etiqueta: "Un color" },
      { clave: "talla", etiqueta: "Una talla" },
    ]);
  });
  it("con un solo color o una sola talla, solo lo que distingue algo", () => {
    expect(alcancesDePrecio(PRENDA.filter((t) => t.colorCodigo === "NEG")).map((a) => a.clave)).toEqual(["toda", "talla"]);
    expect(alcancesDePrecio(PRENDA.filter((t) => t.tallaId === "sm")).map((a) => a.clave)).toEqual(["toda", "color"]);
  });
  it("con una sola combinación no hay nada que elegir", () => {
    expect(alcancesDePrecio([talla("NEG", "sm")])).toEqual([]);
  });
});

describe("escribir en una celda, según el alcance", () => {
  const visto = (e: EscritoAqui) => PRENDA.filter((t) => valorAqui(e, t, 49.9) === "59.90").map((t) => t.id);
  it("toda la prenda: cambian las ocho", () => {
    expect(visto(escribir("toda", "NEG-sm", "59.90"))).toHaveLength(8);
  });
  it("un color: cambian solo sus tallas", () => {
    expect(visto(escribir("color", "NEG-sm", "59.90"))).toEqual(["NEG-lxl", "NEG-sm"]);
  });
  it("una talla: cambia solo esa, en todos los colores", () => {
    expect(visto(escribir("talla", "NEG-sm", "59.90"))).toEqual(["ARE-sm", "BLA-sm", "GRI-sm", "NEG-sm"]);
  });
  it("sin escribir se ve lo de hoy, con dos decimales", () => {
    expect(valorAqui(NADA_ESCRITO, PRENDA[0]!, 49.9)).toBe("49.90");
  });
  it("cambiar de alcance no borra lo escrito; escribir «toda la prenda» sí lo reemplaza", () => {
    const negro = escribir("color", "NEG-sm", "59.90");
    const yTalla = escribir("talla", "ARE-lxl", "45", negro);
    expect(valorAqui(yTalla, talla("NEG", "sm"), 49.9)).toBe("59.90");
    expect(valorAqui(yTalla, talla("NEG", "lxl"), 49.9)).toBe("45");
    expect(escribir("toda", "ARE-sm", "50", yTalla)).toEqual({ toda: "50", porTalla: {} });
  });
  it("un color no alcanza a la talla de obsequio (la base no le pone precio de tienda)", () => {
    const conRegalo = [talla("NEG", "sm"), talla("NEG", "lxl", { precio: 0, obsequio: true })];
    expect(Object.keys(escribir("color", "NEG-sm", "59.90", NADA_ESCRITO, conRegalo).porTalla)).toEqual(["NEG-sm"]);
  });
});

describe("planPrecioAqui: qué cambia y qué se manda", () => {
  it("sin escribir, o con lo que ya vende, nada", () => {
    expect(plan(NADA_ESCRITO).hayCambio).toBe(false);
    expect(plan(escribir("color", "NEG-sm", "49.9")).hayCambio).toBe(false);
    expect(pasosPrecioAqui(plan(escribir("color", "NEG-sm", "49.9")))).toEqual([]);
  });

  it("un color: solo sus tallas pasan a otro precio; el de la prenda en la tienda no se toca", () => {
    const p = plan(escribir("color", "NEG-sm", "59.90"));
    expect(p.toda).toEqual({ que: "nada" });
    expect(pasosPrecioAqui(p)).toEqual([{ que: "poner-tallas", precios: { "NEG-lxl": 59.9, "NEG-sm": 59.9 } }]);
    expect([...p.despues].filter(([, precio]) => precio !== 49.9).map(([id]) => id)).toEqual(["NEG-lxl", "NEG-sm"]);
    expect(lineas(escribir("color", "NEG-sm", "59.90"))).toEqual([["Negro", 49.9, 59.9]]);
  });

  it("una talla: esa talla en todos los colores", () => {
    expect(lineas(escribir("talla", "NEG-sm", "45"))).toEqual([["Talla S/M", 49.9, 45]]);
  });

  it("toda la prenda: el camino de siempre, un solo precio para la tienda", () => {
    const p = plan(escribir("toda", "NEG-sm", "59.90"));
    expect(pasosPrecioAqui(p)).toEqual([{ que: "poner-toda", precio: 59.9 }]);
    expect(lineas(escribir("toda", "NEG-sm", "59.90"))).toEqual([["Toda la prenda", 49.9, 59.9]]);
  });

  it("toda la prenda y después un color: primero la prenda, después la excepción (la base borra las de antes)", () => {
    const e = escribir("color", "NEG-sm", "65", escribir("toda", "ARE-sm", "59.90"));
    expect(pasosPrecioAqui(plan(e))).toEqual([
      { que: "poner-toda", precio: 59.9 },
      { que: "poner-tallas", precios: { "NEG-lxl": 65, "NEG-sm": 65 } },
    ]);
    expect(lineas(e)).toEqual([["Arena", 49.9, 59.9], ["Blanco", 49.9, 59.9], ["Gris perla", 49.9, 59.9], ["Negro", 49.9, 65]]);
  });

  it("un color que vuelve al precio de la tienda: se le quita el suyo, sin pasar por el piso del costo", () => {
    const t = { excepciones: { "NEG-lxl": 59.9, "NEG-sm": 59.9 }, tallas: PRENDA.map((x) => ({ ...x, costo: 55 })) };
    const e = escribir("color", "NEG-sm", "49.90");
    expect(pasosPrecioAqui(plan(e, t))).toEqual([{ que: "quitar-talla", id: "NEG-lxl" }, { que: "quitar-talla", id: "NEG-sm" }]);
    expect(problemaDelPlan(plan(e, t), t.tallas, "Tienda TRU", 48.9, 55)).toBeNull();
    expect(plan(e, t).excepciones.size).toBe(0);
  });

  it("«toda la prenda» al precio que ya tiene la tienda iguala a los colores que valían otra cosa", () => {
    // Sin esto, escribir S/ 49.90 en toda la prenda se veía igual en las ocho casillas y Negro se seguía cobrando a S/ 59.90.
    const t = { excepciones: { "NEG-lxl": 59.9, "NEG-sm": 59.9 } };
    const e = escribir("toda", "ARE-sm", "49.90");
    expect(plan(e, t).toda).toEqual({ que: "nada" });
    expect(pasosPrecioAqui(plan(e, t))).toEqual([{ que: "quitar-talla", id: "NEG-lxl" }, { que: "quitar-talla", id: "NEG-sm" }]);
    expect(lineas(e, t)).toEqual([["Negro", 59.9, 49.9]]);
  });

  it("«toda la prenda» al precio de la prenda: la tienda pierde el suyo y también los colores que valían otra cosa", () => {
    const t = { excepciones: { "NEG-lxl": 59.9, "NEG-sm": 59.9 } };
    const e = escribir("toda", "ARE-sm", "48.90");
    expect(pasosPrecioAqui(plan(e, t))).toEqual([{ que: "quitar-toda" }, { que: "quitar-talla", id: "NEG-lxl" }, { que: "quitar-talla", id: "NEG-sm" }]);
    expect(new Set(plan(e, t).despues.values())).toEqual(new Set([48.9]));
  });

  it("una prenda sin precio propio en la tienda: un color puede tener el suyo", () => {
    const e = escribir("color", "BLA-sm", "39.90");
    expect(pasosPrecioAqui(plan(e, { propio: null }))).toEqual([{ que: "poner-tallas", precios: { "BLA-lxl": 39.9, "BLA-sm": 39.9 } }]);
  });

  it("si el precio ya cambia según la talla, el «antes» de un color no inventa uno", () => {
    const tallas = PRENDA.map((x) => (x.tallaId === "sm" ? x : { ...x, precio: 58.9 }));
    expect(lineas(escribir("color", "NEG-sm", "70"), { tallas, propio: null, general: null })).toEqual([["Negro", null, 70]]);
  });

  it("todas las tallas ya valen eso por su cuenta: escribirlo en toda la prenda no es un cambio", () => {
    const excepciones = Object.fromEntries(PRENDA.map((t) => [t.id, 59.9]));
    expect(plan(escribir("toda", "NEG-sm", "59.90"), { excepciones }).hayCambio).toBe(false);
  });

  it("para lo que queda: PROPIEDAD, aplicar los pasos en la base deja cada talla en el precio que se veía", () => {
    // La base, en miniatura (20261028232000): poner la prenda borra las excepciones; quitar la prenda no las toca.
    const montos = ["45", "48.90", "49.90", "59.90"];
    const excepcionesPosibles: Record<string, number>[] = [{}, { "NEG-lxl": 59.9, "NEG-sm": 59.9 }, { "ARE-sm": 45 }];
    let casos = 0;
    for (const propio of [null, 49.9, 59.9])
      for (const excepciones of excepcionesPosibles)
        for (const toda of [null, ...montos])
          for (const color of [null, ...montos])
            for (const unaTalla of [null, ...montos]) {
              let e = NADA_ESCRITO;
              if (toda) e = escribir("toda", "ARE-sm", toda, e);
              if (color) e = escribir("color", "NEG-sm", color, e);
              if (unaTalla) e = escribir("talla", "BLA-sm", unaTalla, e);
              const t = tienda({ propio, excepciones });
              let prenda = propio;
              let exc = new Map(t.excepciones);
              for (const paso of pasosPrecioAqui(planPrecioAqui({ ...t, escrito: e }))) {
                if (paso.que === "poner-toda") [prenda, exc] = [paso.precio, new Map()];
                else if (paso.que === "quitar-toda") prenda = null;
                else if (paso.que === "quitar-talla") exc.delete(paso.id);
                else for (const [id, precio] of Object.entries(paso.precios)) exc.set(id, precio);
              }
              for (const x of PRENDA) {
                const cobra = exc.get(x.id) ?? prenda ?? x.precio;
                const seVeia = Number(valorAqui(e, x, precioHoyAqui(x, propio, t.excepciones)));
                if (Math.abs(cobra - seVeia) > 0.004) throw new Error(`${x.id}: se veía ${seVeia} y cobra ${cobra} (${JSON.stringify({ propio, excepciones, toda, color, unaTalla })})`);
              }
              casos++;
            }
    expect(casos).toBe(3 * 3 * 5 * 5 * 5);
  });
});

describe("problemaDelPlan: lo que la base rechazaría, con la casilla a corregir", () => {
  const problema = (e: EscritoAqui, tallas = PRENDA) => problemaDelPlan(plan(e, { tallas }), tallas, "Tienda TRU", 48.9, 20);
  it("una casilla vacía o que no es un monto", () => {
    expect(problema(escribir("color", "NEG-sm", ""))).toMatchObject({ id: "NEG-lxl", texto: expect.stringMatching(/TRU/) });
    expect(problema(escribir("toda", "NEG-sm", ""))).toMatchObject({ id: null, texto: expect.stringMatching(/TRU/) });
  });
  it("bajo el costo de ESA talla, y sobre el tope", () => {
    const negroCaro = PRENDA.map((x) => (x.colorCodigo === "NEG" ? { ...x, costo: 40 } : x));
    expect(problema(escribir("color", "NEG-sm", "35"), negroCaro)).toEqual({ id: "NEG-lxl", texto: FRASE_BAJO_COSTO });
    expect(problema(escribir("color", "ARE-sm", "35"), negroCaro)).toBeNull();
    expect(problema(escribir("color", "NEG-sm", "9000"))).toEqual({ id: "NEG-lxl", texto: FRASE_PRECIO_CON_TOPE });
  });
  it("quien no ve el costo no recibe el aviso (la base lo rechaza igual)", () => {
    expect(problema(escribir("color", "NEG-sm", "1"), PRENDA.map((x) => ({ ...x, costo: null })))).toBeNull();
  });
  it("sin nada escrito no hay problema", () => {
    expect(problema(NADA_ESCRITO)).toBeNull();
  });
});

describe("fraseDeLineas: lo que se dice bajo la tabla y en el aviso de guardado", () => {
  const frase = (e: EscritoAqui) => fraseDeLineas(lineasPrecioAqui(plan(e), PRENDA, n), plan(e).cambian.length);
  it("nombra el color, la talla o toda la prenda", () => {
    expect(frase(escribir("color", "NEG-sm", "59.90"))).toBe("Negro a S/\u00a059.90");
    expect(frase(escribir("talla", "NEG-sm", "45"))).toBe("la talla S/M a S/\u00a045.00");
    expect(frase(escribir("toda", "NEG-sm", "59.90"))).toBe("toda la prenda a S/\u00a059.90");
    expect(frase(escribir("color", "ARE-sm", "45", escribir("color", "NEG-sm", "59.90")))).toBe("Arena a S/\u00a045.00 y Negro a S/\u00a059.90");
  });
  it("con más de tres, dice cuántas", () => {
    expect(frase(escribir("color", "NEG-sm", "65", escribir("toda", "ARE-sm", "59.90")))).toBe("8 variantes a otro precio");
  });
});

describe("excepcionesPorTienda", () => {
  it("agrupa por tienda, variante a variante", () => {
    const e = (varianteId: string, ubicacionId: string, precio: number) => ({ varianteId, ubicacionId, precio, sede: "", desde: "", motivo: "", creadoPor: null });
    const m = excepcionesPorTienda([e("a", "tru", 59.9), e("b", "tru", 45), e("a", "aqp", 70)]);
    expect([...m.keys()]).toEqual(["tru", "aqp"]);
    expect([...m.get("tru")!]).toEqual([["a", 59.9], ["b", 45]]);
    expect(excepcionesPorTienda(null).size).toBe(0);
  });
});
