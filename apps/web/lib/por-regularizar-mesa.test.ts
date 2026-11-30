import { describe, expect, it } from "vitest";
import {
  anotadoPorCaja,
  avanceDe,
  diferenciasDe,
  balanzaDe,
  buscarPrendas,
  calceDe,
  candidatasDe,
  diferenciaDe,
  disponibleDespues,
  fraseDeDiferencia,
  indexarPrendas,
  modoDeMesa,
  repartirSugeridas,
  rotuloDeDiferencia,
  sugeridaDe,
  textoDeDiferencia,
  veredictoDe,
  visitosDe,
  type PrendaParaRegularizar,
} from "./por-regularizar-mesa";

const P = (id: string, nombre: string, categoria: string, talla: string, color: string, precio: number, codigo = id.toUpperCase()): PrendaParaRegularizar => ({ id, nombre, codigo, categoria, talla, color, precio });

const prendas = [
  P("c1", "Casaca Pampa", "Casacas", "S", "Celeste", 129, "CAS-014"),
  P("c2", "Casaca Andina", "Casacas", "S", "Celeste", 139, "CAS-021"),
  P("c3", "Casaca Pampa", "Casacas", "M", "Celeste", 129, "CAS-014"),
  P("l1", "Lentes Aviador", "Lentes de sol", "Única", "Negro", 39.9, "LEN-004"),
  P("l2", "Lentes Wayfarer", "Lentes de sol", "Única", "Carey", 49.9, "LEN-009"),
  P("v1", "Vestido Lúcuma", "Vestidos", "M", "Azul noche", 149, "VES-011"),
];
const stock = new Map([["c1", 3], ["c2", 1], ["l1", 6]]);
const casaca = { categoria: "Casacas", talla: "S", color: "Celeste", precioCobrado: 119 };
const lentes = { categoria: "Lentes de sol", talla: "Única", color: "Negro", precioCobrado: 39.9 };

describe("calceDe", () => {
  it("cuenta los tres datos", () => {
    expect(calceDe(casaca, prendas[0]).puntos).toBe(3);
    expect(calceDe(casaca, prendas[2])).toMatchObject({ categoria: true, talla: false, color: true, puntos: 2 });
    expect(calceDe(casaca, prendas[4]).puntos).toBe(0);
  });
  it("no distingue mayúsculas ni tildes", () => {
    expect(calceDe({ categoria: "vestidos", talla: "m", color: "AZUL NOCHE", precioCobrado: 1 }, prendas[5]).puntos).toBe(3);
    expect(calceDe({ categoria: "Vestídos", talla: "M", color: "azul noche", precioCobrado: 1 }, prendas[5]).puntos).toBe(3);
  });
});

describe("diferenciaDe y sus textos", () => {
  it("cobrado − oficial a céntimos", () => {
    expect(diferenciaDe(casaca, prendas[0])).toBe(-10);
    expect(diferenciaDe({ precioCobrado: 0.3 }, { precio: 0.1 })).toBe(0.2);
  });
  it("la frase y el rótulo dicen lo mismo que el modal de siempre", () => {
    expect(fraseDeDiferencia(-10)).toBe("Se cobró S/\u00a010.00 menos que el oficial");
    expect(fraseDeDiferencia(4)).toBe("Se cobró S/\u00a04.00 más que el oficial");
    expect(fraseDeDiferencia(0)).toBe("Se cobró el precio oficial");
    expect(rotuloDeDiferencia(-10)).toBe("−S/\u00a010.00");
    expect(rotuloDeDiferencia(4)).toBe("+S/\u00a04.00");
    expect(rotuloDeDiferencia(0)).toBe("Mismo precio");
    expect(textoDeDiferencia(-10)).toBe("Descuento no planificado: S/\u00a010.00");
    expect(textoDeDiferencia(4)).toBe("Sobreprecio: S/\u00a04.00");
    expect(textoDeDiferencia(0)).toBe("Se cobró el precio oficial");
  });
});

describe("candidatasDe", () => {
  it("las que más calzan primero y, entre iguales, las que tienen unidades", () => {
    const ids = candidatasDe(casaca, prendas, stock).map((c) => c.prenda.id);
    expect(ids.slice(0, 3)).toEqual(["c2", "c1", "c3"]); // Andina y Pampa calzan en todo y tienen unidades (A antes que P); la M, que calza en dos, después
    expect(ids).toHaveLength(6);
  });
  it("entre dos que calzan igual, la que tiene stock va antes aunque su nombre vaya después", () => {
    expect(candidatasDe(casaca, [prendas[0], prendas[1]], new Map([["c1", 0], ["c2", 2]])).map((c) => c.prenda.id)).toEqual(["c2", "c1"]);
    expect(candidatasDe(casaca, [prendas[1], prendas[0]], new Map([["c1", 2]])).map((c) => c.prenda.id)).toEqual(["c1", "c2"]);
  });
  it("respeta el tope y trae la diferencia y las unidades de cada una", () => {
    const c = candidatasDe(casaca, prendas, stock, 2);
    expect(c).toHaveLength(2);
    expect(c[1]).toMatchObject({ prenda: { id: "c1" }, disponible: 3, diferencia: -10 });
  });
  it("sin poder leer el stock, no inventa cifras", () => {
    expect(candidatasDe(casaca, prendas, null).every((c) => c.disponible === null)).toBe(true);
  });
  it("una prenda que no está en el mapa tiene 0", () => {
    expect(candidatasDe(casaca, prendas, stock).find((c) => c.prenda.id === "c3")?.disponible).toBe(0);
  });
});

describe("el motivo de caja ordena las candidatas", () => {
  it("con «El sistema dice que no hay», tener unidades no adelanta: la de 0 no se va al fondo", () => {
    const stockAlReves = new Map([["c1", 2], ["c2", 0]]);
    expect(candidatasDe(casaca, [prendas[0], prendas[1]], stockAlReves).map((c) => c.prenda.id)).toEqual(["c1", "c2"]);
    expect(candidatasDe({ ...casaca, motivoClave: "sistema_sin_stock" }, [prendas[0], prendas[1]], stockAlReves).map((c) => c.prenda.id)).toEqual(["c2", "c1"]); // por nombre: Andina, Pampa
  });
  it("con otro motivo, el orden de siempre", () => {
    expect(candidatasDe({ ...casaca, motivoClave: "pistola_no_lee" }, [prendas[0], prendas[1]], new Map([["c1", 2], ["c2", 0]])).map((c) => c.prenda.id)).toEqual(["c1", "c2"]);
  });
});

describe("sugeridaDe", () => {
  it("una sola que calza en los tres datos y tiene unidades: esa", () => {
    expect(sugeridaDe(lentes, prendas, stock)?.id).toBe("l1");
  });
  it("dos que calzan en todo: no se sugiere nada (sería adivinar)", () => {
    expect(sugeridaDe(casaca, prendas, new Map([["c1", 3], ["c2", 1]]))).toBeNull();
  });
  it("una que calza pero sin unidades libres: no se sugiere", () => {
    expect(sugeridaDe(lentes, prendas, new Map([["l1", 0]]))).toBeNull();
  });
  it("si de las dos que calzan solo una tiene unidades, esa es LA sugerida", () => {
    expect(sugeridaDe(casaca, prendas, new Map([["c2", 1]]))?.id).toBe("c2");
  });
  it("sin poder leer el stock, no se sugiere nada", () => {
    expect(sugeridaDe(lentes, prendas, null)).toBeNull();
  });
});

describe("buscarPrendas", () => {
  const indice = indexarPrendas(prendas);
  const buscar = (q: string, arriba: string[] = []) => buscarPrendas(indice, q, casaca, stock, new Set(arriba));
  it("por inicio de palabra, en cualquier orden, sin tildes ni mayúsculas", () => {
    expect(buscar("LUCUMA").lista.map((c) => c.prenda.id)).toEqual(["v1"]);
    expect(buscar("azul vestido").lista.map((c) => c.prenda.id)).toEqual(["v1"]);
    expect(buscar("casaca m").lista.map((c) => c.prenda.id)).toEqual(["c3"]);
  });
  it("no busca por trozo: «ampa» no es «Pampa»", () => {
    expect(buscar("ampa").lista).toEqual([]);
  });
  it("encuentra por código, con o sin el guion", () => {
    expect(buscar("cas-021").lista.map((c) => c.prenda.id)).toEqual(["c2"]);
    expect(buscar("cas 021").lista.map((c) => c.prenda.id)).toEqual(["c2"]);
    expect(buscar("021").lista.map((c) => c.prenda.id)).toEqual(["c2"]);
  });
  it("no repite las que ya están arriba, y dice cuántas eran", () => {
    const r = buscar("casaca", ["c1", "c2"]);
    expect(r.lista.map((c) => c.prenda.id)).toEqual(["c3"]);
    expect(r.enLasDeArriba).toBe(2);
  });
  it("una búsqueda vacía no trae nada", () => {
    expect(buscar("   ")).toEqual({ lista: [], enLasDeArriba: 0 });
  });
  it("respeta el tope", () => {
    expect(buscarPrendas(indice, "s", casaca, stock, new Set(), 2).lista).toHaveLength(2);
  });
});

describe("balanzaDe", () => {
  it("el descuento deja lo cobrado a la izquierda del oficial", () => {
    const b = balanzaDe(119, 129);
    expect(b.tipo).toBe("descuento");
    expect(b.cobrado).toBeLessThan(b.oficial);
    expect(b.desde).toBe(b.cobrado);
    expect(b.ancho).toBeCloseTo(b.oficial - b.cobrado, 5);
  });
  it("el sobreprecio, a la derecha", () => {
    const b = balanzaDe(135, 129);
    expect(b.tipo).toBe("sobreprecio");
    expect(b.cobrado).toBeGreaterThan(b.oficial);
  });
  it("sin diferencia: las dos marcas juntas y un tramo mínimo visible", () => {
    const b = balanzaDe(129, 129);
    expect(b.tipo).toBe("exacto");
    expect(b.cobrado).toBe(b.oficial);
    expect(b.ancho).toBe(1.2);
  });
  it("las marcas nunca se salen de la regla", () => {
    for (const [c, o] of [[0.5, 300], [300, 0.5], [49.9, 45.9], [10, 10]]) {
      const b = balanzaDe(c, o);
      for (const p of [b.cobrado, b.oficial]) {
        expect(p).toBeGreaterThanOrEqual(0);
        expect(p).toBeLessThanOrEqual(100);
      }
    }
  });
});

describe("veredictoDe: qué calza y qué no, precio incluido (Felipe 2026-11-30)", () => {
  const exacta = { ...casaca, precioCobrado: 129 }; // c1 cuesta 129
  it("calza en los cuatro datos: lo dice, también el precio", () =>
    expect(veredictoDe(calceDe(exacta, prendas[0]))).toEqual({ texto: "Calza en todo, también el precio", tono: "ok", faltan: [] }));
  it("la misma prenda con otro precio no es «calza en todo»: dice que no calza el precio", () => {
    expect(veredictoDe(calceDe(casaca, prendas[0]))).toEqual({ texto: "No calza el precio", tono: "casi", faltan: ["precio"] });
    expect(calceDe(casaca, prendas[0])).toMatchObject({ puntos: 3, precio: false, todo: false });
  });
  it("dice cada dato que no calza, en una frase", () => {
    expect(veredictoDe(calceDe(exacta, prendas[2])).texto).toBe("No calza la talla"); // M vs S, mismo precio
    expect(veredictoDe(calceDe(exacta, P("x", "Casaca", "Casacas", "S", "Rojo", 129))).texto).toBe("No calza el color");
    expect(veredictoDe(calceDe(exacta, P("y", "Casaca", "Casacas", "L", "Rojo", 129))).texto).toBe("No calzan la talla y el color");
    expect(veredictoDe(calceDe(casaca, P("y", "Casaca", "Casacas", "L", "Rojo", 1)))).toEqual({ texto: "No calzan la talla, el color y el precio", tono: "casi", faltan: ["talla", "color", "precio"] });
  });
  it("el precio se compara a céntimos: 39.90 cobrado contra 39.9 es el mismo", () => expect(calceDe(lentes, prendas[3]).precio).toBe(true));
  it("otra categoría es otra prenda, aunque coincidan talla, color y precio", () => {
    expect(veredictoDe(calceDe(exacta, P("z", "Polo", "Polos", "S", "Celeste", 129)))).toMatchObject({ texto: "Es otra prenda", tono: "otra" });
  });
});

describe("repartirSugeridas: una unidad, una venta", () => {
  const V = (id: string, vendidoEn: string, ubicacionId = "tru") => ({ ...lentes, id, vendidoEn, ubicacionId });
  const una = (n: number) => () => new Map([["l1", n]]);
  it("con una sola unidad, solo la venta más vieja la lleva sugerida", () => {
    const r = repartirSugeridas([V("b", "2026-11-28T10:00:00Z"), V("a", "2026-11-27T10:00:00Z"), V("c", "2026-11-29T10:00:00Z")], prendas, una(1));
    expect([r.get("a")?.id, r.get("b"), r.get("c")]).toEqual(["l1", null, null]);
  });
  it("con dos unidades, las dos más viejas", () => {
    const r = repartirSugeridas([V("b", "2026-11-28T10:00:00Z"), V("a", "2026-11-27T10:00:00Z"), V("c", "2026-11-29T10:00:00Z")], prendas, una(2));
    expect([r.get("a")?.id, r.get("b")?.id, r.get("c")]).toEqual(["l1", "l1", null]);
  });
  it("cada tienda reparte sus propias unidades", () => {
    const r = repartirSugeridas([V("a", "2026-11-27T10:00:00Z", "tru"), V("b", "2026-11-28T10:00:00Z", "aqp")], prendas, una(1));
    expect([r.get("a")?.id, r.get("b")?.id]).toEqual(["l1", "l1"]);
  });
  it("sin poder leer el stock de una tienda, no sugiere nada ahí", () => {
    expect(repartirSugeridas([V("a", "2026-11-27T10:00:00Z")], prendas, () => null).get("a")).toBeNull();
  });
  it("a la misma hora decide el id, siempre igual", () => {
    const r = repartirSugeridas([V("z", "2026-11-27T10:00:00Z"), V("m", "2026-11-27T10:00:00Z")], prendas, una(1));
    expect([r.get("m")?.id, r.get("z")]).toEqual(["l1", null]);
  });
});

describe("lo que anotó caja y contra qué no coincide", () => {
  it("«Talla S · Beige», sin lo que falte", () => {
    expect(anotadoPorCaja(casaca)).toBe("Talla S · Celeste");
    expect(anotadoPorCaja({ talla: "", color: "Negro" })).toBe("Negro");
    expect(anotadoPorCaja({ talla: "Única", color: "" })).toBe("Talla Única");
  });
  it("dice contra qué no coincide cada dato", () => {
    expect(diferenciasDe({ ...casaca, precioCobrado: 129 }, prendas[2])).toEqual(["Caja anotó talla S; esta es talla M"]);
    expect(diferenciasDe(casaca, prendas[4])).toEqual([
      "Caja anotó Casacas; esta es Lentes de sol",
      "Caja anotó talla S; esta es talla Única",
      "Caja anotó Celeste; esta es Carey",
      "Se cobró S/\u00a0119.00; esta cuesta S/\u00a049.90",
    ]);
  });
  it("si coincide todo, precio incluido, no hay nada que decir", () => {
    expect(diferenciasDe({ ...casaca, precioCobrado: 129 }, prendas[0])).toEqual([]);
  });
});

describe("visitosDe, formas y avance", () => {
  it("los cuatro visitos dicen cuál no coincide, precio incluido", () => {
    expect(visitosDe(calceDe(casaca, prendas[2]))).toEqual([
      { etiqueta: "Prenda", coincide: true },
      { etiqueta: "Talla", coincide: false },
      { etiqueta: "Color", coincide: true },
      { etiqueta: "Precio", coincide: false },
    ]);
  });
  it("«Perdió la etiqueta» baja 1 y nunca deja negativo; «Llegó nueva» deja igual", () => {
    expect(disponibleDespues(3, "ya_registrada")).toBe(2);
    expect(disponibleDespues(0, "ya_registrada")).toBe(0);
    expect(disponibleDespues(3, "llego_nueva")).toBe(3);
  });
  it("el avance cuenta lo hecho en esta visita y no retrocede si llegan ventas nuevas", () => {
    expect(avanceDe(13, 13)).toEqual({ hechas: 0, proporcion: 0 });
    expect(avanceDe(13, 10)).toEqual({ hechas: 3, proporcion: 3 / 13 });
    expect(avanceDe(13, 0)).toEqual({ hechas: 13, proporcion: 1 });
    expect(avanceDe(13, 15)).toEqual({ hechas: 0, proporcion: 0 });
    expect(avanceDe(0, 0)).toEqual({ hechas: 0, proporcion: 0 });
  });
});

describe("modoDeMesa", () => {
  it("tres columnas desde 1000, dos desde 700, y una hoja por debajo", () => {
    expect(modoDeMesa(1400)).toBe("tres");
    expect(modoDeMesa(1000)).toBe("tres");
    expect(modoDeMesa(999)).toBe("dos");
    expect(modoDeMesa(700)).toBe("dos");
    expect(modoDeMesa(699)).toBe("hoja");
    expect(modoDeMesa(375)).toBe("hoja");
  });
});
