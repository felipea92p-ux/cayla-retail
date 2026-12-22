import { describe, expect, it } from "vitest";
import { MAX_PRECIOS_SUGERIDOS, precioEnTexto, preciosSugeridos } from "./sugerencias-consignacion";

// Una tienda con cinco categorías, cada una con sus precios: la tanda y lo que está en tienda.
const CATEGORIAS = ["blusas", "polos", "pantalones", "abrigos", "aretes"];
const precioDe = (cat: string, i: number) => (CATEGORIAS.indexOf(cat) + 1) * 100 + i * 10 + 0.9;
const TANDA = CATEGORIAS.flatMap((categoriaId) => [0, 1].map((i) => ({ categoriaId, precio: precioDe(categoriaId, i) })));
const EN_TIENDA = CATEGORIAS.flatMap((categoriaId) => [2, 3, 4, 1].map((i) => ({ categoriaId, precio: precioDe(categoriaId, i) })));

describe("preciosSugeridos sigue la categoría elegida (ADR-0290)", () => {
  it.each(CATEGORIAS)("%s: solo precios de su propia categoría, nunca de otra", (cat) => {
    const propios = new Set([...TANDA, ...EN_TIENDA].filter((p) => p.categoriaId === cat).map((p) => p.precio));
    const sugeridos = preciosSugeridos(cat, TANDA, EN_TIENDA);
    expect(sugeridos.length).toBeGreaterThan(0);
    for (const p of sugeridos) expect(propios.has(p)).toBe(true);
  });
  it("sin categoría, ninguno (no hay nada que sugerir que no sea inventado)", () => expect(preciosSugeridos(null, TANDA, EN_TIENDA)).toEqual([]));
  it("una categoría sin precios todavía, ninguno", () => expect(preciosSugeridos("vestidos", TANDA, EN_TIENDA)).toEqual([]));
  it("sigue al control: A → B → A vuelve a lo mismo", () => {
    const a = preciosSugeridos("blusas", TANDA, EN_TIENDA);
    preciosSugeridos("polos", TANDA, EN_TIENDA);
    expect(preciosSugeridos("blusas", TANDA, EN_TIENDA)).toEqual(a);
  });
  it("lo último de la tanda primero, después lo de tienda; sin repetir y con tope", () => {
    const s = preciosSugeridos("blusas", TANDA, EN_TIENDA);
    expect(s).toEqual([precioDe("blusas", 1), precioDe("blusas", 0), precioDe("blusas", 2), precioDe("blusas", 3)]);
    expect(s).toHaveLength(MAX_PRECIOS_SUGERIDOS);
    expect(new Set(s.map(precioEnTexto)).size).toBe(s.length);
  });
  it("estable: lo mismo de entrada, lo mismo de salida", () =>
    expect(preciosSugeridos("aretes", TANDA, EN_TIENDA)).toEqual(preciosSugeridos("aretes", [...TANDA], [...EN_TIENDA])));
  it("un precio con céntimos se escribe con dos decimales", () => expect(precioEnTexto(59.9)).toBe("59.90"));
});
