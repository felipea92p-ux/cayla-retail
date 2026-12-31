import { describe, expect, it } from "vitest";
import { leerPortada } from "./portada-de-recibir-reglas";

const prenda = { id: "p1", nombre: "Blusa Emma", foto: "https://x/f.jpg", color_hex: "#111111", prefijo: "BLU", familia: "Tops", categoria: "Blusas", en_stock: 3, falta: 2 };

describe("leerPortada: lo que la base sabe de cada envío", () => {
  it("lee un envío entero, con sus prendas", () => {
    const p = leerPortada([
      { id: "d1", version: 4, estado: "abierto", sin_aviso: true, contadas: 5, en_stock: 3, danadas: 1, esperadas: 0, faltan: 2, calza: false, marcas: ["Anqori"], proveedores: ["Textiles Andina SAC"], por_confirmar: true, sin_proveedor: ["Surena"], modelos: 1, nombres: ["Blusa Emma"], prendas: [prenda] },
    ]);
    expect(p.d1).toEqual({
      version: 4, sinAviso: true, contadas: 5, enStock: 3, danadas: 1, esperadas: 0, faltan: 2, calza: false, marcas: ["Anqori"], proveedores: ["Textiles Andina SAC"], proveedorPorConfirmar: true, sinProveedor: ["Surena"],
      modelos: 1, nombres: ["Blusa Emma"], prendas: [{ id: "p1", nombre: "Blusa Emma", foto: "https://x/f.jpg", colorHex: "#111111", prefijo: "BLU", familia: "Tops", categoria: "Blusas", enStock: 3, falta: 2 }],
    });
  });
  it("lo que falta o viene raro queda en vacío: nunca tumba la portada", () => {
    expect(leerPortada(null)).toEqual({});
    expect(leerPortada({})).toEqual({});
    const p = leerPortada([null, 3, { id: "" }, { id: "d2", contadas: "7", faltan: -4, marcas: "x", prendas: [null, { nombre: " " }] }]);
    expect(Object.keys(p)).toEqual(["d2"]);
    // `danadas` falta mientras la base no lo mande (la migración 20261230221000 sin pegar): queda en 0 y la portada dice lo de siempre.
    expect(p.d2).toMatchObject({ contadas: 0, danadas: 0, faltan: 0, calza: false, marcas: [], sinProveedor: [] });
    expect(p.d2!.prendas).toEqual([{ id: null, nombre: null, foto: null, colorHex: null, prefijo: null, familia: null, categoria: null, enStock: 0, falta: 0 }]);
  });
});
