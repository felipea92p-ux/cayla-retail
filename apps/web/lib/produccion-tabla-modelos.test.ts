import { describe, expect, it } from "vitest";
import { datosDeLaTabla, filaDeLaTabla } from "./produccion-tabla-modelos";
import type { FilaModelo, VarianteDeFila } from "./produccion-decisiones";
import type { HojaDeModelo } from "./produccion-hoja-modelo";

// «Los demás modelos» viaja con filas cortas (2026-12-03): cada fila lleva lo que la tabla dibuja, ya resuelto, y nada más. Estas pruebas miran que diga
// lo mismo que decía la tabla cuando la dibujaba el servidor, y que no viajen las variantes ni las hojas o fotos de modelos que no están en la tabla.

const variante = (v: Partial<VarianteDeFila>): VarianteDeFila => ({
  varianteId: "v1",
  talla: "M",
  color: "Negro",
  colorHex: null,
  stockRed: 0,
  stockTaller: 0,
  enCamino: 0,
  enProduccion: 0,
  ritmoDia: null,
  ventasNetas: 0,
  ventasBase: 0,
  trasladar: 0,
  producir: 0,
  ...v,
});

const modelo = (m: Partial<FilaModelo>): FilaModelo => ({
  productoId: "p1",
  referencia: "Blusa Emma",
  stockRed: 12,
  stockTaller: 0,
  enCamino: 0,
  enProduccion: 0,
  enProduccionContada: 0,
  ritmoDia: 0.5,
  ventasBase: 15,
  diasRed: 24,
  variantes: [],
  trasladar: 0,
  producir: 0,
  estado: "alcanza",
  ...m,
});

describe("una fila de «Los demás modelos»", () => {
  it("trae las cifras y los textos ya resueltos, sin las variantes", () => {
    const fila = filaDeLaTabla(modelo({ stockTaller: 3, enProduccion: 8 }), { ficha: { marca: "Cayla", proveedor: "Textil Sur" } as HojaDeModelo["ficha"] });
    expect(fila).toEqual({
      productoId: "p1",
      referencia: "Blusa Emma",
      origen: { marca: "Marca Cayla", proveedor: "Proveedor Textil Sur" },
      agotadas: null,
      porSemana: expect.any(String),
      pocaBase: false,
      barra: expect.objectContaining({ pct: expect.any(Number) }),
      dura: "Alcanza para 24 días",
      agotadoEnTiendas: false,
      stockRed: 12,
      stockTaller: 3,
      enProduccion: 8,
      estado: "alcanza",
    });
    expect(fila).not.toHaveProperty("variantes");
  });

  it("sin ventas medidas no inventa una duración ni una barra", () => {
    const fila = filaDeLaTabla(modelo({ ritmoDia: null, diasRed: null, ventasBase: 0 }), undefined);
    expect(fila.porSemana).toBeNull();
    expect(fila.pocaBase).toBe(false);
    expect(fila.barra).toBeNull();
    expect(fila.dura).toBe("Sin ventas todavía");
    expect(fila.origen).toBeNull();
  });

  it("agotado en las tiendas con ventas medidas va en ámbar", () => {
    expect(filaDeLaTabla(modelo({ stockRed: 0 }), undefined).agotadoEnTiendas).toBe(true);
    expect(filaDeLaTabla(modelo({ stockRed: 0, diasRed: null }), undefined).agotadoEnTiendas).toBe(false);
  });

  it("nombra las tallas que se vendían y ya no hay", () => {
    const fila = filaDeLaTabla(modelo({ variantes: [variante({ varianteId: "a", talla: "M", ventasNetas: 4, stockRed: 0 }), variante({ varianteId: "b", talla: "L", ventasNetas: 2, stockRed: 5 })] }), undefined);
    expect(fila.agotadas).toMatch(/M/);
    expect(fila.agotadas).not.toMatch(/\bL\b/);
  });
});

describe("lo que viaja con la tabla", () => {
  it("solo las hojas y las fotos de sus modelos", () => {
    const hoja = (id: string) => ({ productoId: id, ficha: null }) as unknown as HojaDeModelo;
    const foto = { fotoUrl: null, colorHex: null, categoria: null, categoriaPrefijo: null, categoriaFamilia: null };
    const datos = datosDeLaTabla([modelo({ productoId: "p1" }), modelo({ productoId: "p2" })], { p1: hoja("p1"), p2: hoja("p2"), p3: hoja("p3") }, { p1: foto, p3: foto });
    expect(datos.filas.map((f) => f.productoId)).toEqual(["p1", "p2"]);
    expect(Object.keys(datos.hojas)).toEqual(["p1", "p2"]);
    expect(Object.keys(datos.presentaciones)).toEqual(["p1"]);
  });
});
