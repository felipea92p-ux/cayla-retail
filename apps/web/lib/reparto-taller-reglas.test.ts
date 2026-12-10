import { describe, expect, it } from "vitest";
import {
  estadoDeLaOferta,
  leerRepartoDelTaller,
  ofertasParaLaBase,
  partesDeLasTiendas,
  propuestaDeReparto,
  repartirUnaTalla,
  type RepartoDelTaller,
  type SedeDelReparto, estadoDeLaRespuesta } from "./reparto-taller-reglas";

// Las ventas de noviembre por tienda, como en ADR-0730 (decisión 9): Trujillo 69 %, Arequipa 29 %, Lima 2 %.
const sede = (sedeId: string, nombre: string, vendidas: number | null, oferta: SedeDelReparto["oferta"] = null): SedeDelReparto => ({ sedeId, nombre, vendidas, oferta });
const TIENDAS = [sede("tru", "Tienda TRU", 69), sede("aqp", "Tienda AQP", 29), sede("lim", "Tienda LIM", 2)];
const talla = (varianteId: string, libre: number) => ({ varianteId, talla: varianteId.toUpperCase(), color: "Negro", colorHex: "#111111", libre });
const reparto = (variantes: ReturnType<typeof talla>[], sedes = TIENDAS, categoriaEntraAMotores = true): RepartoDelTaller => ({ categoriaEntraAMotores, variantes, sedes });
const totalDe = (p: ReturnType<typeof propuestaDeReparto>, id: string) => p.sedes.find((s) => s.sedeId === id)?.total ?? 0;

describe("partesDeLasTiendas: quién entra y con cuánto", () => {
  it("entra la tienda que vende al menos el 10 % de la categoría; Lima, con el 2 %, no", () => {
    const p = partesDeLasTiendas(TIENDAS, null);
    expect(p.map((x) => x.sedeId)).toEqual(["tru", "aqp"]);
    expect(p[0].parte + p[1].parte).toBeCloseTo(1);
    expect(p[0].parte).toBeCloseTo(69 / 98);
  });
  it("con menos de 10 ventas entre todas (la muestra mínima de ADR-0214), todas por igual: 1 venta en Lima no manda todo a Lima", () => {
    expect(partesDeLasTiendas([sede("lim", "LIM", 1), sede("tru", "TRU", 0)], null).map((x) => x.parte)).toEqual([0.5, 0.5]);
    expect(partesDeLasTiendas([sede("lim", "LIM", 8), sede("tru", "TRU", 1)], null).map((x) => x.parte)).toEqual([0.5, 0.5]);
    // Con 10 ya cuenta: 9 y 1 reparten por lo que vende cada una.
    expect(partesDeLasTiendas([sede("lim", "LIM", 9), sede("tru", "TRU", 1)], null).map((x) => x.parte)).toEqual([0.9, 0.1]);
  });
  it("sin ventas de la categoría (o una familia fuera de los motores), todas por igual", () => {
    expect(partesDeLasTiendas([sede("tru", "TRU", 0), sede("aqp", "AQP", 0)], null).map((x) => x.parte)).toEqual([0.5, 0.5]);
    expect(partesDeLasTiendas([sede("tru", "TRU", null), sede("aqp", "AQP", null), sede("lim", "LIM", null)], null)).toHaveLength(3);
  });
  it("una orden de reposición va entera a su tienda", () => {
    expect(partesDeLasTiendas(TIENDAS, "lim")).toEqual([{ sedeId: "lim", nombre: "Tienda LIM", parte: 1 }]);
    expect(partesDeLasTiendas(TIENDAS, "otra")).toEqual([]);
  });
});

describe("repartirUnaTalla: al menos 1 a cada una, el resto por la parte", () => {
  const dos = [{ parte: 0.7 }, { parte: 0.3 }];
  it("suma siempre lo que hay, ni una más ni una menos", () => {
    for (let n = 0; n <= 40; n++) expect(repartirUnaTalla(n, dos).reduce((a, b) => a + b, 0)).toBe(n);
  });
  it("con menos prendas que tiendas, primero la que más vende", () => {
    expect(repartirUnaTalla(1, dos)).toEqual([1, 0]);
    expect(repartirUnaTalla(2, dos)).toEqual([1, 1]);
  });
  it("con más, sigue la parte; la que vende poco igual recibe 1", () => {
    expect(repartirUnaTalla(10, dos)).toEqual([7, 3]);
    expect(repartirUnaTalla(10, [{ parte: 0.95 }, { parte: 0.05 }])).toEqual([9, 1]);
    expect(repartirUnaTalla(7, [{ parte: 0.5 }, { parte: 0.5 }])).toEqual([4, 3]);
  });
  it("en un empate, la prenda impar rota de talla en talla: no va siempre a la misma tienda", () => {
    const iguales = [{ parte: 0.5 }, { parte: 0.5 }];
    expect(repartirUnaTalla(7, iguales, 0)).toEqual([4, 3]);
    expect(repartirUnaTalla(7, iguales, 1)).toEqual([3, 4]);
    expect(repartirUnaTalla(1, iguales, 1)).toEqual([0, 1]);
    const p = propuestaDeReparto(reparto([talla("s", 10), talla("m", 10)], [sede("a", "A", 0), sede("b", "B", 0)]));
    // 10 → 3 al Taller, 7 a repartir: 4 y 3 en una talla, 3 y 4 en la otra.
    expect(p.sedes.map((x) => x.total)).toEqual([7, 7]);
  });
});

describe("propuestaDeReparto", () => {
  it("guarda el 30 % en el Taller (hacia abajo) y reparte lo demás por lo que vende cada tienda", () => {
    const p = propuestaDeReparto(reparto([talla("s", 10), talla("m", 10), talla("l", 3)]));
    // 10 → se quedan 3, salen 7 (5 y 2); 3 → no se queda nada, salen 3 (2 y 1).
    expect(p.reserva).toBe(6);
    expect(p.libre).toBe(23);
    expect(totalDe(p, "tru") + totalDe(p, "aqp")).toBe(17);
    expect(totalDe(p, "lim")).toBe(0);
    expect(p.sedes.find((s) => s.sedeId === "aqp")?.lineas).toEqual([
      { varianteId: "s", cantidad: 2 },
      { varianteId: "m", cantidad: 2 },
      { varianteId: "l", cantidad: 1 },
    ]);
  });
  it("una reposición: todo a su tienda, sin reserva", () => {
    const p = propuestaDeReparto(reparto([talla("s", 10)]), "lim");
    expect(p.sedes).toEqual([{ sedeId: "lim", nombre: "Tienda LIM", lineas: [{ varianteId: "s", cantidad: 10 }], total: 10 }]);
    expect(p.reserva).toBe(0);
  });
  it("sin nada libre no propone a nadie", () => {
    expect(propuestaDeReparto(reparto([talla("s", 0)])).sedes).toEqual([]);
  });
  it("es estable: lo mismo da lo mismo", () => {
    const r = reparto([talla("s", 13), talla("m", 7)]);
    expect(propuestaDeReparto(r)).toEqual(propuestaDeReparto(r));
  });
  it("lo que viaja a la base son las mismas cantidades, con los nombres de la base", () => {
    const p = propuestaDeReparto(reparto([talla("s", 2)]));
    expect(ofertasParaLaBase(p)).toEqual([
      { sede_id: "tru", lineas: [{ variante_id: "s", cantidad: 1 }] },
      { sede_id: "aqp", lineas: [{ variante_id: "s", cantidad: 1 }] },
    ]);
  });
});

describe("estadoDeLaOferta y leerRepartoDelTaller", () => {
  it("dice en palabras cómo quedó cada tienda", () => {
    expect(estadoDeLaOferta(null)).toBeNull();
    expect(estadoDeLaOferta({ id: "o", estado: "ofrecida", propuesta: 12, pedida: null, ofrecidaEn: "" })).toBe("Por responder (12)");
    expect(estadoDeLaOferta({ id: "o", estado: "pedida", propuesta: 12, pedida: 12, ofrecidaEn: "" })).toBe("Pidió 12");
    expect(estadoDeLaOferta({ id: "o", estado: "pedida", propuesta: 12, pedida: 8, ofrecidaEn: "" })).toBe("Pidió 8 de 12");
    expect(estadoDeLaOferta({ id: "o", estado: "declinada", propuesta: 12, pedida: 0, ofrecidaEn: "" })).toBe("No, gracias");
  });
  it("lee lo que manda la base, y nada si no se entiende", () => {
    expect(leerRepartoDelTaller(null)).toBeNull();
    expect(leerRepartoDelTaller({ variantes: [] })).toBeNull();
    const r = leerRepartoDelTaller({
      categoria_entra_a_motores: true,
      variantes: [{ variante_id: "v", talla: "S", color: "Negro", color_hex: "#111", disponible: 5, pedido: 1, libre: 4 }],
      sedes: [{ sede_id: "s", nombre: "TRU", vendidas: "12", oferta: { id: "o", estado: "pedida", propuesta: 3, pedida: 2, ofrecida_en: "2026-12-08" } }],
    });
    expect(r?.variantes[0].libre).toBe(4);
    expect(r?.sedes[0]).toMatchObject({ vendidas: 12, oferta: { estado: "pedida", propuesta: 3, pedida: 2 } });
  });
});

describe("el aviso de responder la oferta dice lo que quedó (/chaos 2026-12-10)", () => {
  it("lo que pidió esta hoja", () => {
    expect(estadoDeLaRespuesta("pedida", true)).toBe("como-se-pidio");
    expect(estadoDeLaRespuesta("declinada", false)).toBe("como-se-pidio");
  });
  it("otra persona ya la había respondido distinto", () => {
    expect(estadoDeLaRespuesta("declinada", true)).toBe("ya-respondida");
    expect(estadoDeLaRespuesta("pedida", false)).toBe("ya-respondida");
  });
  it("sin estado en la respuesta, no inventa otra cosa", () => {
    expect(estadoDeLaRespuesta(null, true)).toBe("como-se-pidio");
  });
});
