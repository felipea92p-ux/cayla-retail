import { describe, expect, it } from "vitest";
import { insigniaDisponibles, lecturaDeCelda, lecturaDeFila, matrizDelModelo, notaDeColgar, otrasSedesPorTalla, quienLaTiene, sedeEnFrase, sumaDicha } from "./existencias-detalle-celular";
import type { FilaPrenda } from "./existencias-prendas";
import type { SedeConStockId } from "./stock-por-sede";

const TALLER = (cantidad: number): SedeConStockId => ({ ubicacionId: "taller", sede: "Taller", cantidad });
const LIMA = (cantidad: number): SedeConStockId => ({ ubicacionId: "lima", sede: "Tienda Lima", cantidad });

const fila = (talla: string | null, piso: number, almacen: number, extra: Partial<FilaPrenda> & { enRed?: SedeConStockId[] } = {}): FilaPrenda & { enRed?: SedeConStockId[] } => ({
  varianteId: `v-${talla}`,
  productoId: "p1",
  referencia: "Blusa Emma",
  sku: `SKU-${talla}`,
  talla,
  color: "Beige",
  colorHex: null,
  fotoUrl: null,
  codigosBarras: [],
  pisoDisponible: piso,
  almacenDisponible: almacen,
  disponible: piso + almacen,
  apartado: 0,
  danado: 0,
  enTransito: 0,
  planPiso: null,
  marca: null,
  ...extra,
});

describe("matrizDelModelo («Todas las tallas»)", () => {
  const BEIGE = { clave: "beige", tallas: [fila("S", 0, 6), fila("M", 1, 3), fila("L", 0, 2)] };
  const NEGRO = { clave: "negro", tallas: [fila("L", 0, 0), fila("S", 2, 0)] };

  it("cada color con cada talla, el piso y el almacén por separado, y sus sumas", () => {
    const m = matrizDelModelo([BEIGE], true);
    expect(m.tallas).toEqual(["S", "M", "L"]);
    expect(m.colores[0].celdas.map((c) => [c?.piso, c?.almacen])).toEqual([[0, 6], [1, 3], [0, 2]]);
    expect([m.colores[0].piso, m.colores[0].almacen]).toEqual([1, 11]);
    expect([m.piso, m.almacen]).toEqual([1, 11]);
  });
  it("las tallas van en su orden aunque cada color las traiga en otro, y la que un color no tiene queda vacía", () => {
    const m = matrizDelModelo([NEGRO, BEIGE], true);
    expect(m.tallas).toEqual(["S", "M", "L"]);
    expect(m.colores[0].celdas.map((c) => c?.talla ?? null)).toEqual(["S", null, "L"]);
    expect(m.porTalla).toEqual([
      { talla: "S", piso: 2, almacen: 6 },
      { talla: "M", piso: 1, almacen: 3 },
      { talla: "L", piso: 0, almacen: 2 },
    ]);
  });
  it("lo apartado y lo dañado no suman: es lo que se puede vender", () => {
    const m = matrizDelModelo([{ clave: "x", tallas: [fila("S", 1, 0, { apartado: 2, danado: 1 })] }], true);
    expect([m.piso, m.almacen, m.colores[0].celdas[0]?.danado]).toEqual([1, 0, 1]);
  });
  it("donde no se separa piso y almacén (Taller), todo en una sola cifra", () => {
    const m = matrizDelModelo([{ clave: "x", tallas: [fila(null, 0, 0, { disponible: 5 })] }], false);
    expect(m.colores[0].celdas[0]).toMatchObject({ talla: "Única", piso: 5, almacen: 0 });
  });
  it("marca la que falta colgar y la que se acabó, y no se cae sin colores", () => {
    const m = matrizDelModelo([{ clave: "x", tallas: [fila("S", 0, 6), fila("M", 1, 3), fila("L", 0, 0)] }], true);
    expect(m.colores[0].celdas.map((c) => c?.estado)).toEqual(["falta", "normal", "agotada"]);
    expect(matrizDelModelo([], true)).toEqual({ tallas: [], colores: [], porTalla: [], piso: 0, almacen: 0 });
  });
});

describe("sumaDicha y lecturaDeCelda", () => {
  it("la suma dice qué cuenta: el total, solo el piso o solo el almacén", () => {
    const n = { piso: 1, almacen: 11 };
    expect([sumaDicha(n, null, true), sumaDicha(n, "piso", true), sumaDicha(n, "almacen", true)]).toEqual(["12 en total", "1 en piso", "11 en almacén"]);
    expect(sumaDicha({ piso: 1, almacen: 0 }, null, false)).toBe("1 disponible");
  });
  it("la celda se entiende sin ver la tabla, y con una capa solo dice esa", () => {
    const [s, m] = matrizDelModelo([{ clave: "x", tallas: [fila("S", 0, 6, { danado: 1 }), fila("M", 0, 0)] }], true).colores[0].celdas;
    expect(lecturaDeCelda("Beige", s!, null, true)).toBe("Beige, talla S: 0 en piso, falta colgar, 6 en almacén, 1 dañada aparte");
    expect(lecturaDeCelda("Beige", s!, "almacen", true)).toBe("Beige, talla S: 6 en almacén, 1 dañada aparte");
    expect(lecturaDeCelda("Beige", m!, "piso", true)).toBe("Beige, talla M: se acabó");
  });
});

describe("otrasSedesPorTalla", () => {
  it("una columna por sede que tiene algo, la que más tiene primero, con su nombre corto", () => {
    const t = otrasSedesPorTalla([fila("S", 0, 0, { enRed: [LIMA(1), TALLER(14)] }), fila("M", 0, 0, { enRed: [LIMA(2)] })]);
    expect(t?.columnas.map((c) => c.rotulo)).toEqual(["Taller", "Lima"]);
    expect(t?.filas.map((f) => f.valores)).toEqual([[14, 1], [0, 2]]);
    expect(t?.total).toBe(17);
  });
  it("si nadie más la tiene, null (la fila dice «Ninguna» y no abre nada)", () => {
    expect(otrasSedesPorTalla([fila("S", 1, 1, { enRed: [LIMA(0)] }), fila("M", 1, 1)])).toBeNull();
  });
});

describe("quienLaTiene", () => {
  it("nombra a todas, sin «·», la que más tiene primero", () => {
    expect(quienLaTiene([LIMA(3), TALLER(14)])).toBe("Taller 14 y Lima 3");
    expect(quienLaTiene([TALLER(14)])).toBe("Taller 14");
  });
  it("sin nadie", () => {
    expect(quienLaTiene([LIMA(0)])).toBe("Ninguna");
    expect(quienLaTiene(undefined)).toBe("Ninguna");
  });
});

describe("insigniaDisponibles y lecturaDeFila", () => {
  it("singular, plural y nada", () => {
    expect(insigniaDisponibles(6)).toEqual({ texto: "6 disponibles", tono: "verde" });
    expect(insigniaDisponibles(1).texto).toBe("1 disponible");
    expect(insigniaDisponibles(0)).toEqual({ texto: "Sin stock", tono: "rojo" });
  });
  it("la fila se entiende sin ver la tabla", () => {
    const dos = otrasSedesPorTalla([fila("S", 0, 0, { enRed: [LIMA(1), TALLER(14)] })])!;
    expect(lecturaDeFila(dos, dos.filas[0])).toBe("Talla S: 14 en Taller, 1 en Lima, 15 en total");
    const una = otrasSedesPorTalla([fila("S", 0, 0, { enRed: [TALLER(2)] })])!;
    expect(lecturaDeFila(una, una.filas[0])).toBe("Talla S: 2 en Taller");
  });
});

describe("las frases de la ficha", () => {
  it("la sede va con su artículo solo si lo lleva", () => {
    expect(sedeEnFrase("Lima")).toBe("Lima");
    expect(sedeEnFrase("Taller")).toBe("el Taller");
  });

  it("colgar advierte solo con el piso en pausa", () => {
    expect(notaDeColgar({ texto: "Piso en pausa" })).toBe("Piso en pausa: revisa lo colgado");
    expect(notaDeColgar({ texto: "Falta colgar" })).toBeNull();
    expect(notaDeColgar({ texto: "Todo bien" })).toBeNull();
  });
});
