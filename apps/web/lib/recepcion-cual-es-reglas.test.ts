import { describe, expect, it } from "vitest";
import { gruposDeCategorias, gruposDeMarcas, laDeLaEtiqueta, leerCatalogoParaRecibir, preguntaDeCualEs, proveedorDeLaMarca, SIN_MARCA } from "./recepcion-cual-es-reglas";

const FALDAS = { id: "c-fal", nombre: "Faldas", prefijo: "FAL", familia: "indumentaria" };

describe("leerCatalogoParaRecibir", () => {
  it("lee la categoría y si el código es el suyo", () => {
    const [p] = leerCatalogoParaRecibir([{ id: "p1", nombre: "Falda Jean", categoria: FALDAS, exacta: true, marca: { id: "m1", nombre: "Kantu" }, variantes: [] }]);
    expect(p).toMatchObject({ productoId: "p1", nombre: "Falda Jean", exacta: true, categoria: FALDAS, marca: { id: "m1", nombre: "Kantu" } });
  });
  it("con la función de antes, la categoría es la que se pidió", () => {
    expect(leerCatalogoParaRecibir([{ id: "p1", nombre: "Falda Jean" }], FALDAS)[0]).toMatchObject({ categoria: FALDAS, exacta: false });
  });
  it("lo que no se entiende se ignora", () => {
    expect(leerCatalogoParaRecibir([null, 3, { id: "x" }, { nombre: "sin id" }])).toEqual([]);
    expect(leerCatalogoParaRecibir(null)).toEqual([]);
  });
});

describe("laDeLaEtiqueta", () => {
  it("elige solo si el código es de una sola prenda", () => {
    expect(laDeLaEtiqueta([{ exacta: false }, { exacta: true }])).toEqual({ exacta: true });
    expect(laDeLaEtiqueta([{ exacta: true }, { exacta: true }])).toBeNull();
    expect(laDeLaEtiqueta([{ exacta: false }])).toBeNull();
  });
});

describe("preguntaDeCualEs", () => {
  it("dice cuántas son y de qué", () => {
    expect(preguntaDeCualEs({ cuantas: 12, categoria: FALDAS, hayAlgo: true })).toBe("12 faldas. ¿Cuál es?");
    expect(preguntaDeCualEs({ cuantas: 1, categoria: FALDAS, hayAlgo: true })).toBe("1 falda. ¿Cuál es?");
    expect(preguntaDeCualEs({ cuantas: 0, categoria: FALDAS, hayAlgo: true })).toBe("Faldas. ¿Cuál es?");
  });
  it("sin una fila, pregunta por la caja", () => {
    expect(preguntaDeCualEs({ cuantas: 0, categoria: null, hayAlgo: false })).toBe("¿Qué hay en la caja?");
    expect(preguntaDeCualEs({ cuantas: 0, categoria: null, hayAlgo: true })).toBe("¿Qué más hay en la caja?");
  });
});

describe("lo que ofrecen los campos", () => {
  const items = [
    { id: "a", nombre: "Blusas" },
    { id: "b", nombre: "Abrigos" },
    { id: "c", nombre: "Tops" },
  ];
  it("las que más llegan van primero y no se repiten abajo", () => {
    expect(gruposDeCategorias(items, { c: 3, a: 1 })).toEqual([
      { titulo: "Las que más llegan", opciones: [{ valor: "c", texto: "Tops" }, { valor: "a", texto: "Blusas" }] },
      { titulo: "Todas", opciones: [{ valor: "b", texto: "Abrigos" }] },
    ]);
  });
  it("sin uso conocido no inventa un «más llegan»", () => {
    expect(gruposDeCategorias(items)).toEqual([{ titulo: "", opciones: [{ valor: "b", texto: "Abrigos" }, { valor: "a", texto: "Blusas" }, { valor: "c", texto: "Tops" }] }]);
  });
  it("las marcas del envío y de sus proveedores van arriba, cada una una vez, y «Sin marca» al final", () => {
    const g = gruposDeMarcas(items, { enElEnvio: ["c"], delProveedor: ["a", "c"] });
    expect(g[0]).toEqual({ titulo: "De este envío", opciones: [{ valor: "c", texto: "Tops" }, { valor: "a", texto: "Blusas" }] });
    expect(g[1]).toEqual({ titulo: "Las demás", opciones: [{ valor: "b", texto: "Abrigos" }] });
    expect(g.at(-1)?.opciones[0].valor).toBe(SIN_MARCA);
    expect(g.flatMap((x) => x.opciones).length).toBe(4);
  });
});

describe("proveedorDeLaMarca", () => {
  const dos = [{ id: "p1" }, { id: "p2" }];
  const vinculos = [{ marcaId: "m1", proveedorId: "p1" }, { marcaId: "m2", proveedorId: "p1" }, { marcaId: "m2", proveedorId: "p2" }];
  it("no pregunta sin guía ni con un solo proveedor", () => {
    expect(proveedorDeLaMarca("m1", dos, vinculos, true)).toBeNull();
    expect(proveedorDeLaMarca("m1", [{ id: "p1" }], vinculos, false)).toBeNull();
  });
  it("con dos en la guía, el que trae la marca; si la traen los dos o nadie, pregunta", () => {
    expect(proveedorDeLaMarca("m1", dos, vinculos, false)).toBe("p1");
    expect(proveedorDeLaMarca("m2", dos, vinculos, false)).toBe("preguntar");
    expect(proveedorDeLaMarca(null, dos, vinculos, false)).toBe("preguntar");
  });
});
