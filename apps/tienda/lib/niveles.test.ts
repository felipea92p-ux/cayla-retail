import { describe, expect, it } from "vitest";
import { interpretarCatalogo } from "./catalogo";
import { catalogoConNiveles, probadorConNiveles } from "./niveles";
import { interpretarProbador } from "./probador";

// El stock del catálogo y del probador guardados se pone al día desde `retail.tienda_niveles` (ADR-0760). Aquí se prueba la mezcla; que lo
// mezclado sea IGUAL a lo que arma la base en ese momento lo prueba `scripts/pruebas/tienda_huellas.mjs` contra Postgres.

const TRU = "11111111-1111-4111-8111-000000000001";
const LIM = "11111111-1111-4111-8111-000000000002";
const id = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, "0")}`;
const FOTO = "https://x.supabase.co/storage/v1/object/public/retail-productos-fotos/productos/a.webp";
/** Lo mismo, sin esa clave (para comparar todo lo demás). */
const sin = (x: Record<string, unknown>, clave: string) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== clave));

/** Una prenda como la escribe `retail.tienda_catalogo`, con el stock de cuando se armó la copia. */
const prendaCruda = (n: number, stock: unknown) => ({
  id: id(n),
  codigo: `P-${n}`,
  nombre: `Prenda ${n}`,
  categoria_familia: "indumentaria",
  categoria: { nombre: "Blusas", prefijo: "BLU" },
  empresa: null,
  precio: 79.9,
  precio_final: 63.9,
  desde: false,
  campana: { id: id(900), nombre: "Verano", pct: 20, hasta: "2027-01-10" },
  colores: [{ codigo: "NEG", nombre: "Negro", hex: "#000000", foto: FOTO }],
  fotos: [FOTO],
  stock,
  nuevo: { dias: 3 },
  insignias: [],
  vendidos: 2,
});
const VIEJO = { total: "hay", sedes: { [TRU]: "hay", [LIM]: "hay" } };
const catalogo = { sede: null, prendas: [prendaCruda(1, VIEJO), prendaCruda(2, VIEJO), prendaCruda(3, VIEJO)] };
const niveles = {
  sede: null,
  sedes: [TRU, LIM],
  prendas: {
    [id(1)]: { n: [3, 2, 1], c: { NEG: [3, 2, 1] } },
    [id(2)]: { n: ["hay", "hay", 0], c: { NEG: [2, 2, 0], BEI: ["hay", "hay", 0] } },
    // la 3 no aparece: no tiene nada libre en ninguna tienda de la web
  },
};

describe("catalogoConNiveles", () => {
  it("pone el nivel de ahora en cada prenda: todas, y cada tienda en el orden de `sedes`; la que no aparece, en 0 en todas", () => {
    const listo = catalogoConNiveles(catalogo, niveles) as typeof catalogo;
    expect(listo.prendas.map((p) => p.stock)).toEqual([
      { total: 3, sedes: { [TRU]: 2, [LIM]: 1 } },
      { total: "hay", sedes: { [TRU]: "hay", [LIM]: 0 } },
      { total: 0, sedes: { [TRU]: 0, [LIM]: 0 } },
    ]);
  });

  it("no toca nada más (el precio, la campaña, las fotos, «Lo nuevo», su puesto) ni cambia lo que recibió", () => {
    const antes = JSON.stringify(catalogo);
    const listo = catalogoConNiveles(catalogo, niveles) as typeof catalogo;
    expect(JSON.stringify(catalogo)).toBe(antes);
    expect(listo.sede).toBeNull();
    expect(listo.prendas.map((p) => sin(p, "stock"))).toEqual(catalogo.prendas.map((p) => sin(p, "stock")));
  });

  it("lo mezclado se interpreta como cualquier catálogo de la base", () => {
    const leido = interpretarCatalogo(catalogoConNiveles(catalogo, niveles));
    expect(leido?.prendas.map((p) => p.stock)).toEqual([
      { total: 3, sedes: { [TRU]: 2, [LIM]: 1 } },
      { total: "hay", sedes: { [TRU]: "hay", [LIM]: 0 } },
      { total: 0, sedes: { [TRU]: 0, [LIM]: 0 } },
    ]);
    expect(leido?.prendas[0]).toMatchObject({ precio: 79.9, precioFinal: 63.9, vendidos: 2, nuevo: { dias: 3 } });
  });

  it("sin tiendas en la web, cada prenda queda como la escribe la base: nada libre y ninguna tienda", () => {
    const listo = catalogoConNiveles(catalogo, { sede: null, sedes: [], prendas: {} }) as typeof catalogo;
    expect(listo.prendas.map((p) => p.stock)).toEqual([{ total: 0, sedes: {} }, { total: 0, sedes: {} }, { total: 0, sedes: {} }]);
  });

  it("devuelve lo mismo que la base escribió cuando los niveles salen de ese mismo catálogo (ida y vuelta)", () => {
    const original = {
      sede: LIM,
      prendas: [prendaCruda(1, { total: 2, sedes: { [TRU]: 0, [LIM]: 2 } }), prendaCruda(2, { total: "hay", sedes: { [TRU]: 3, [LIM]: "hay" } }), prendaCruda(3, { total: 0, sedes: { [TRU]: 0, [LIM]: 0 } })],
    };
    const delOriginal = {
      sede: LIM,
      sedes: [TRU, LIM],
      prendas: Object.fromEntries(
        original.prendas.filter((p) => (p.stock as { total: unknown }).total !== 0).map((p) => {
          const s = p.stock as { total: unknown; sedes: Record<string, unknown> };
          return [p.id, { n: [s.total, s.sedes[TRU], s.sedes[LIM]], c: {} }];
        }),
      ),
    };
    const sinStock = { ...original, prendas: original.prendas.map((p) => ({ ...p, stock: "lo de cuando se armó la copia" })) };
    expect(catalogoConNiveles(sinStock, delOriginal)).toEqual(original);
  });

  it("un catálogo sin forma se devuelve tal cual (quien lo interpreta dice que no se pudo cargar); una prenda rara se deja como está", () => {
    expect(catalogoConNiveles(null, niveles)).toBeNull();
    expect(catalogoConNiveles({ prendas: "x" }, niveles)).toEqual({ prendas: "x" });
    expect(catalogoConNiveles({ sede: null, prendas: ["rara", { sin: "id" }] }, niveles)).toEqual({ sede: null, prendas: ["rara", { sin: "id" }] });
    expect(interpretarCatalogo(catalogoConNiveles(null, niveles))).toBeNull();
  });

  it("unos niveles sin forma son un fallo: no se muestra el stock de cuando se armó la copia", () => {
    for (const malos of [null, "x", {}, { sedes: [TRU] }, { sedes: "x", prendas: {} }, { sedes: [1], prendas: {} }, { sedes: [TRU], prendas: [] }]) {
      expect(() => catalogoConNiveles(catalogo, malos)).toThrow("los niveles de stock llegaron con una forma inesperada");
    }
  });

  it("una prenda con sus niveles a medias queda en 0 (no se inventa stock)", () => {
    const listo = catalogoConNiveles(catalogo, { sede: null, sedes: [TRU, LIM], prendas: { [id(1)]: { n: [2] }, [id(2)]: "raro", [id(3)]: { c: {} } } }) as typeof catalogo;
    expect(listo.prendas.map((p) => p.stock)).toEqual([
      { total: 2, sedes: { [TRU]: 0, [LIM]: 0 } },
      { total: 0, sedes: { [TRU]: 0, [LIM]: 0 } },
      { total: 0, sedes: { [TRU]: 0, [LIM]: 0 } },
    ]);
  });
});

describe("probadorConNiveles", () => {
  const colorCrudo = (codigo: string, stock: unknown) => ({ codigo, precio: 79.9, precio_final: 79.9, desde: false, campana: null, stock });
  const recorte = { color: "NEG", color_nombre: "Negro", url: FOTO, proporcion: 0.8, ia: null };
  const probador = {
    sede: null,
    prendas: [
      { id: id(1), largo: 65, recortes: [recorte], colores: [colorCrudo("BEI", VIEJO), colorCrudo("NEG", VIEJO)] },
      { id: id(2), largo: 100, recortes: [recorte], colores: [colorCrudo("BEI", VIEJO), colorCrudo("NEG", VIEJO), colorCrudo("ROJ", VIEJO)] },
      { id: id(3), largo: 30, recortes: [recorte], colores: [colorCrudo("NEG", VIEJO)] },
    ],
    combina: { NEG: ["BEI"] },
  };
  type Probador = typeof probador;

  it("pone el nivel de ahora en cada COLOR de cada prenda; el color o la prenda que no aparece, en 0 en todas", () => {
    const listo = probadorConNiveles(probador, niveles) as Probador;
    expect(listo.prendas.map((p) => p.colores.map((c) => [c.codigo, c.stock]))).toEqual([
      [["BEI", { total: 0, sedes: { [TRU]: 0, [LIM]: 0 } }], ["NEG", { total: 3, sedes: { [TRU]: 2, [LIM]: 1 } }]],
      [["BEI", { total: "hay", sedes: { [TRU]: "hay", [LIM]: 0 } }], ["NEG", { total: 2, sedes: { [TRU]: 2, [LIM]: 0 } }], ["ROJ", { total: 0, sedes: { [TRU]: 0, [LIM]: 0 } }]],
      [["NEG", { total: 0, sedes: { [TRU]: 0, [LIM]: 0 } }]],
    ]);
  });

  it("no toca el largo, los recortes, el precio de cada color ni con qué combina, ni cambia lo que recibió", () => {
    const antes = JSON.stringify(probador);
    const listo = probadorConNiveles(probador, niveles) as Probador;
    expect(JSON.stringify(probador)).toBe(antes);
    expect(listo.combina).toEqual(probador.combina);
    const sinStock = (p: Probador) => p.prendas.map((x) => ({ ...x, colores: x.colores.map((c) => sin(c, "stock")) }));
    expect(sinStock(listo)).toEqual(sinStock(probador));
  });

  it("lo mezclado se interpreta como cualquier lectura del probador", () => {
    const leido = interpretarProbador(probadorConNiveles(probador, niveles));
    expect(leido?.prendas.get(id(1))?.colores.get("NEG")?.stock).toEqual({ total: 3, sedes: { [TRU]: 2, [LIM]: 1 } });
    expect(leido?.prendas.get(id(3))?.colores.get("NEG")?.stock).toEqual({ total: 0, sedes: { [TRU]: 0, [LIM]: 0 } });
    expect(leido?.combina).toEqual({ NEG: ["BEI"] });
  });

  it("un probador sin forma se devuelve tal cual, y unos niveles sin forma son un fallo", () => {
    expect(probadorConNiveles(null, niveles)).toBeNull();
    expect(probadorConNiveles({ prendas: "x" }, niveles)).toEqual({ prendas: "x" });
    expect(() => probadorConNiveles(probador, { sedes: [TRU] })).toThrow("los niveles de stock llegaron con una forma inesperada");
  });
});
