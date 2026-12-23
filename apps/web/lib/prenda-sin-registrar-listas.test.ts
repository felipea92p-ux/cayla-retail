import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CATEGORIAS, COLORES, FilaCategoriaTalla, FilaDe, FilaTalla } from "./vocabularios-reglas";

type FilaCategoria = FilaDe<typeof CATEGORIAS>;
type FilaColor = FilaDe<typeof COLORES>;

// Las listas de la hoja «Prenda sin registrar» (Vender, Ventas sin registrar, Consignación) salen de los vocabularios guardados desde
// ADR-0765. Aquí se comprueba que la hoja recibe LO MISMO que cuando cada lista era su consulta (mismas filas, mismo orden, mismos
// campos) y que cada lista sigue fallando por separado, sin tumbar la caja.

const estado = vi.hoisted(() => ({
  categorias: [] as unknown[],
  tallas: [] as unknown[],
  colores: [] as unknown[],
  puente: [] as unknown[],
  fallan: new Set<string>(),
}));
vi.mock("./vocabularios", () => {
  // Un lector de mentira: entrega la lista o lanza, como el de verdad cuando la base no responde.
  const lector = (nombre: string, filas: () => unknown[]) => async () => {
    if (estado.fallan.has(nombre)) throw new Error(`No se pudo leer ${nombre}: la base no respondió`);
    return filas();
  };
  return {
    leerCategorias: lector("las categorías", () => estado.categorias),
    leerTallas: lector("las tallas", () => estado.tallas),
    leerColores: lector("los colores", () => estado.colores),
    leerTallasDeCategorias: lector("las tallas de cada categoría", () => estado.puente),
  };
});

import { leerListasPrendaLibre } from "./prenda-sin-registrar-listas";

const categoria = (id: string, nombre: string, x: Partial<FilaCategoria> = {}): FilaCategoria => ({ id, nombre, prefijo: id.toUpperCase(), familia: "indumentaria", activo: true, categoria_padre_id: null, temporada: null, notas: "una nota interna", ...x });
const talla = (id: string, valor: string, x: Partial<FilaTalla> = {}): FilaTalla => ({ id, valor, activo: true, estado: "aprobado", notas: null, ...x });
const color = (codigo: string, nombre: string, orden: number, x: Partial<FilaColor> = {}): FilaColor => ({
  codigo, nombre, orden, hex: "#000000", familia_color: "neutro", tipo: "solido", componentes: null, activo: true, sinonimos: [], pantone_tcx: null, descripcion: null, estado: "aprobado", notas: null, ...x, // tema-fijo: dato de prueba, no un color de pantalla
});
const puente = (categoria_id: string, talla_id: string, habitual = false): FilaCategoriaTalla => ({ categoria_id, talla_id, habitual });

beforeEach(() => {
  estado.fallan = new Set();
  // Como llegan de la base: cada lista en el orden de su definición (por nombre; las tallas, por valor).
  estado.categorias = [categoria("abr", "Abrigos"), categoria("blu", "Blusas", { activo: false }), categoria("car", "Carteras", { familia: "accesorios" })];
  estado.tallas = [talla("t28", "28"), talla("tl", "L"), talla("tm", "M"), talla("ts", "S"), talla("tu", "Única"), talla("txl", "XL", { estado: "pendiente" }), talla("txs", "XS", { activo: false })];
  estado.colores = [
    color("AZU", "Azul", 2000, { familia_color: "azul", sinonimos: ["marino"] }),
    color("BLA", "Blanco", 10, { familia_color: null }),
    color("GRI", "Gris viejo", 5, { activo: false }),
    color("NEG", "Negro", 20),
    color("ÑAN", "Ñandú", 2000),
    color("ROJ", "Rojo", 2000, { familia_color: "rojo" }),
  ];
  estado.puente = [puente("abr", "ts", true), puente("abr", "tm", true), puente("abr", "txl"), puente("abr", "txs", true), puente("car", "tu", true), puente("blu", "tl")];
});

describe("la hoja recibe lo mismo que cuando cada lista era su consulta", () => {
  it("categorías: las activas, por nombre, y solo con sus cuatro campos (las notas internas no viajan al navegador)", async () => {
    const { categorias } = await leerListasPrendaLibre();
    expect(categorias).toEqual([
      { id: "abr", nombre: "Abrigos", prefijo: "ABR", familia: "indumentaria" },
      { id: "car", nombre: "Carteras", prefijo: "CAR", familia: "accesorios" },
    ]);
  });

  it("tallas: las activas y aprobadas, en el orden de la tienda (letras por tamaño, números después, lo demás al final)", async () => {
    const { tallas } = await leerListasPrendaLibre();
    expect(tallas).toEqual([
      { id: "ts", valor: "S" },
      { id: "tm", valor: "M" },
      { id: "tl", valor: "L" },
      { id: "t28", valor: "28" },
      { id: "tu", valor: "Única" },
    ]);
  });

  it("colores: los activos, por su orden y, a igual orden, por nombre como lo ordena la base; con los campos de la hoja", async () => {
    const { colores } = await leerListasPrendaLibre();
    expect(colores.map((c) => c.codigo)).toEqual(["BLA", "NEG", "AZU", "ÑAN", "ROJ"]);
    expect(colores[0]).toEqual({ codigo: "BLA", nombre: "Blanco", hex: "#000000", familiaColor: "", sinonimos: [] }); // tema-fijo: dato de prueba
    expect(colores[2]).toEqual({ codigo: "AZU", nombre: "Azul", hex: "#000000", familiaColor: "azul", sinonimos: ["marino"] }); // tema-fijo: dato de prueba
  });

  it("las tallas de cada categoría y sus habituales: solo tallas que se ofrecen (ni la pendiente ni la desactivada)", async () => {
    const { tallasPorCategoria, habitualesPorCategoria } = await leerListasPrendaLibre();
    expect(tallasPorCategoria).toEqual({
      abr: [{ id: "ts", texto: "S" }, { id: "tm", texto: "M" }],
      car: [{ id: "tu", texto: "Única" }],
      blu: [{ id: "tl", texto: "L" }],
    });
    expect(habitualesPorCategoria).toEqual({ abr: ["ts", "tm"], car: ["tu"] });
  });
});

describe("cada lista falla por separado y la caja sigue vendiendo", () => {
  it("sin las categorías o sin los colores, esa lista sale vacía y las demás llegan", async () => {
    estado.fallan = new Set(["las categorías", "los colores"]);
    const listas = await leerListasPrendaLibre();
    expect(listas.categorias).toEqual([]);
    expect(listas.colores).toEqual([]);
    expect(listas.tallas).toHaveLength(5);
    expect(listas.tallasPorCategoria).not.toBeNull();
  });

  it("sin las tallas de cada categoría: `null`, y la hoja ofrece todas las tallas (como cuando fallaba `getEjesPorCategoria`)", async () => {
    estado.fallan = new Set(["las tallas de cada categoría"]);
    const listas = await leerListasPrendaLibre();
    expect(listas.tallasPorCategoria).toBeNull();
    expect(listas.habitualesPorCategoria).toEqual({});
    expect(listas.tallas).toHaveLength(5);
  });

  it("sin las tallas: lista vacía y sin cruce por categoría (no hay con qué armarlo)", async () => {
    estado.fallan = new Set(["las tallas"]);
    const listas = await leerListasPrendaLibre();
    expect(listas.tallas).toEqual([]);
    expect(listas.tallasPorCategoria).toBeNull();
    expect(listas.categorias).toHaveLength(2);
  });
});
