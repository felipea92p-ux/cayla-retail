import { describe, expect, it } from "vitest";
import type { ColorAlta } from "./alta-producto";
import {
  alternarEnMezcla,
  cartaDeColores,
  combinacionesNuevas,
  cuantasHay,
  filaDeCrear,
  filtrarGrupos,
  gruposAlEscribir,
  gruposDeColores,
  gruposDeTallas,
  leerMezcla,
  losQueMasLlegan,
  pistaDeLaMezcla,
  TONOS,
  usoDeColores,
  usoReciente,
  yaEsta,
} from "./recepcion-campo-lista-reglas";

const color = (codigo: string, nombre: string, hex: string | null, familiaColor: string, mas: Partial<ColorAlta> = {}): ColorAlta => ({ codigo, nombre, hex, familiaColor, ...mas });
const COLORES: ColorAlta[] = [
  color("NEG", "Negro", "#2d2c2f", "neutro"),
  color("CRE", "Crema", "#fff6e0", "neutro"),
  color("CRC", "Crema claro", "#fffaf0", "neutro"),
  color("GRI", "Gris", "#8a8a8a", "neutro", { sinonimos: ["Plomo"] }),
  color("AZU", "Azul", "#4a8cc8", "azul"),
  color("AZM", "Azul marino", "#1f2a44", "azul"),
  color("MUL", "Multicolor", null, ""),
  color("FLO", "Floreado azul", "#4a8cc8", "azul", { tipo: "estampado" }),
  color("NCR", "Negro con crema", "#2d2c2f", "neutro", { componentes: ["NEG", "CRE"] }),
  color("AZC", "Azul con crema", "#4a8cc8", "azul", { componentes: ["AZU", "CRE"] }),
];
const variante = (tallaId: string | null, colorCodigo: string | null) => ({ id: `${tallaId}-${colorCodigo}`, tallaId, colorCodigo }) as never;

describe("los colores que se ofrecen", () => {
  it("arriba los que más llegan y después todos, sin repetir ni perder ninguno", () => {
    const g = gruposDeColores(COLORES, { AZU: 3, NEG: 9 }, new Set());
    expect(g.map((x) => x.titulo)).toEqual(["Los que más llegan", "Todos"]);
    expect(g[0].opciones.map((o) => o.texto)).toEqual(["Negro", "Azul"]);
    const todos = g.flatMap((x) => x.opciones.map((o) => o.valor));
    expect(new Set(todos).size).toBe(todos.length);
    expect(todos).toHaveLength(8);
  });
  it("sin saber qué llega más, no inventa el grupo", () => {
    expect(gruposDeColores(COLORES, {}, new Set()).map((x) => x.titulo)).toEqual(["Todos"]);
  });
  it("una mezcla solo se ofrece en la prenda que ya la tiene", () => {
    expect(gruposDeColores(COLORES, {}, new Set(["NCR"]))[0]).toMatchObject({ titulo: "Combinados", opciones: [{ valor: "NCR" }] });
    expect(gruposDeColores(COLORES, { NCR: 40 }, new Set()).flatMap((x) => x.opciones.map((o) => o.valor))).not.toContain("NCR");
  });
  it("la carta va por familia, de claro a oscuro, con los estampados al final y por su nombre", () => {
    const c = cartaDeColores(COLORES, new Set(["AZC"]));
    expect(c.map((f) => f.texto)[0]).toBe("Combinados");
    expect(c.at(-1)).toMatchObject({ texto: "Estampados", porNombre: true });
    const neutros = c.find((f) => f.familia === "neutro")!;
    expect(neutros.colores.map((x) => x.codigo)).toEqual(["CRC", "CRE", "GRI", "NEG"]);
    expect(c.find((f) => f.texto === "Varios")!.colores.map((x) => x.codigo)).toEqual(["MUL"]);
  });
});

describe("buscar", () => {
  const grupos = gruposDeColores(COLORES, { NEG: 1 }, new Set());
  it("sin escribir, los grupos; escribiendo, una sola lista", () => {
    expect(filtrarGrupos(grupos, "  ")).toHaveLength(2);
    expect(filtrarGrupos(grupos, "azul")).toHaveLength(1);
    expect(filtrarGrupos(grupos, "azul")[0].titulo).toBe("");
    expect(filtrarGrupos(grupos, "zzzz")).toEqual([]);
  });
  it("encuentra por sinónimo y sin tildes", () => {
    expect(filtrarGrupos(grupos, "plomo")[0].opciones.map((o) => o.valor)).toContain("GRI");
  });
  it("lo que ya está no se ofrece crear", () => {
    expect(yaEsta(grupos, " NEGRO ")).toBe(true);
    expect(yaEsta(grupos, "Azafrán")).toBe(false);
    expect(cuantasHay(grupos)).toBe(8);
  });
  it("la fila de crear está desde que se abre la lista, y dice lo escrito", () => {
    expect(filaDeCrear(grupos, "", "Marca nueva")).toEqual({ texto: "Marca nueva", nombre: "" });
    expect(filaDeCrear(grupos, "   ", "Marca nueva")).toEqual({ texto: "Marca nueva", nombre: "" });
    expect(filaDeCrear(grupos, "  Azafrán   claro ", "Marca nueva")).toEqual({ texto: "Crear «Azafrán claro»", nombre: "Azafrán claro" });
    // Lo que ya está se elige, no se crea otra vez.
    expect(filaDeCrear(grupos, " NEGRO ", "Marca nueva")).toBeNull();
    // Sin texto propio, la fila sale recién al escribir.
    expect(filaDeCrear(grupos, "")).toBeNull();
    expect(filaDeCrear(grupos, "Azafrán")).toEqual({ texto: "Crear «Azafrán»", nombre: "Azafrán" });
  });
});

describe("combinar", () => {
  it("«negro con crema» es una mezcla, la base primero", () => {
    expect(leerMezcla("negro con crema", COLORES)).toEqual(["NEG", "CRE"]);
    expect(leerMezcla("azul, negro y cre", COLORES)).toEqual(["AZU", "NEG", "CRE"]);
    expect(leerMezcla("plomo con azul marino", COLORES)).toEqual(["GRI", "AZM"]);
  });
  it("no lo es con un color que no existe, repetido, uno solo o más de cuatro", () => {
    expect(leerMezcla("negro con zzz", COLORES)).toBeNull();
    expect(leerMezcla("negro con negro", COLORES)).toBeNull();
    expect(leerMezcla("negro", COLORES)).toBeNull();
    expect(leerMezcla("negro, crema, azul, gris, azul marino", COLORES)).toBeNull();
  });
  it("cada toque suma o saca, hasta cuatro", () => {
    expect(alternarEnMezcla(["NEG"], "CRE")).toEqual(["NEG", "CRE"]);
    expect(alternarEnMezcla(["NEG", "CRE"], "NEG")).toEqual(["CRE"]);
    expect(alternarEnMezcla(["NEG", "CRE", "AZU", "GRI"], "AZM")).toEqual(["NEG", "CRE", "AZU", "GRI"]);
    expect([0, 1, 2, 4].map(pistaDeLaMezcla)).toEqual(["¿Cuál se ve más en la prenda?", "¿Cuál lo acompaña?", "Puedes sumar otro", "Es el máximo"]);
  });
});

describe("lo que hay que crear", () => {
  const prenda = { variantes: [variante("s", "NEG"), variante("m", "NEG"), variante("s", "AZU")] };
  it("un color nuevo, en las tallas que quedan a la vista; el hueco de antes no se llena solo", () => {
    expect(combinacionesNuevas(prenda, { tallas: ["s", "m"], colores: ["NEG", "AZU", "CRE"] })).toEqual([
      { talla_id: "s", color_codigo: "CRE" },
      { talla_id: "m", color_codigo: "CRE" },
    ]);
  });
  it("una talla nueva, en los colores que quedan", () => {
    expect(combinacionesNuevas(prenda, { tallas: ["s", "l"], colores: ["AZU"] })).toEqual([{ talla_id: "l", color_codigo: "AZU" }]);
  });
  it("si no hay nada nuevo, nada", () => {
    expect(combinacionesNuevas(prenda, { tallas: ["s", "m"], colores: ["NEG", "AZU"] })).toEqual([]);
  });
  it("una prenda sin talla ni color guarda sus vacíos como nulos", () => {
    expect(combinacionesNuevas({ variantes: [variante(null, null)] }, { tallas: [""], colores: ["NEG"] })).toEqual([{ talla_id: null, color_codigo: "NEG" }]);
  });
});

describe("tallas y uso", () => {
  it("las de la categoría primero y las otras después", () => {
    const g = gruposDeTallas([{ id: "s", valor: "S" }], [{ id: "s", valor: "S" }, { id: "38", valor: "38" }], "Blusas");
    expect(g).toEqual([
      { titulo: "Las de blusas", opciones: [{ valor: "s", texto: "S" }] },
      { titulo: "Otras", opciones: [{ valor: "38", texto: "38" }] },
    ]);
  });
  it("cuenta por prenda, no por talla", () => {
    const f = (productoId: string, colorCodigo: string | null) => ({ productoId, colorCodigo, categoriaId: "blusas", marcaId: "m1" });
    const uso = usoReciente([f("a", "NEG"), f("a", "NEG"), f("a", "AZU"), f("b", "NEG")]);
    expect(uso).toEqual({ colores: { blusas: { NEG: 2, AZU: 1 } }, categorias: { blusas: 2 }, marcas: { m1: 2 } });
    expect(losQueMasLlegan(COLORES, uso.colores.blusas, (c) => c.codigo).map((c) => c.codigo)).toEqual(["NEG", "AZU"]);
  });
  it("con poco dicho de una categoría, valen los colores de todas", () => {
    const uso = { colores: { blusas: { NEG: 1 }, faldas: { NEG: 2, CRE: 5 } }, categorias: {}, marcas: {} };
    expect(usoDeColores(uso, "blusas")).toEqual({ NEG: 3, CRE: 5 });
    const llena = { A: 1, B: 1, C: 1, D: 1, E: 1, F: 1 };
    expect(usoDeColores({ ...uso, colores: { ...uso.colores, blusas: llena } }, "blusas")).toBe(llena);
    expect(usoDeColores(undefined, null)).toEqual({});
  });
  it("los tonos son 36, distintos y válidos", () => {
    expect(TONOS).toHaveLength(36);
    expect(new Set(TONOS).size).toBe(36);
    expect(TONOS.every((t) => /^#[0-9a-f]{6}$/.test(t))).toBe(true);
  });
});

describe("escribir en una lista donde también se puede crear", () => {
  const PATRONES = [{ titulo: "", opciones: [{ valor: "liso", texto: "Liso" }, { valor: "rayas", texto: "Rayas" }, { valor: "flores", texto: "Flores" }] }] as never;
  it("lo casi igual sale aparte, preguntando, antes de crear otra", () => {
    const g = gruposAlEscribir(PATRONES, "Raya");
    expect(g.flatMap((x) => x.opciones.map((o) => o.valor))).toContain("rayas");
    const casiIgual = gruposAlEscribir(PATRONES, "Lisas");
    expect(casiIgual).toEqual([expect.objectContaining({ titulo: "¿Es una de estas?", opciones: [expect.objectContaining({ valor: "liso" })] })]);
  });
  it("ninguna opción sale dos veces, y sin escribir se ve la lista entera", () => {
    const valores = gruposAlEscribir(PATRONES, "rayas").flatMap((x) => x.opciones.map((o) => o.valor));
    expect(new Set(valores).size).toBe(valores.length);
    expect(gruposAlEscribir(PATRONES, " ")).toEqual(PATRONES);
  });
  it("lo que no se parece a nada queda vacío: ahí sí se ofrece crearla", () => {
    expect(gruposAlEscribir(PATRONES, "Escocés")).toEqual([]);
  });
});
