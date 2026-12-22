import { describe, expect, it } from "vitest";
import { camposGuiaPrenda, camposGuiaTanda } from "./consignacion-guia";
import { prendaLista, type PrendaEnForma } from "./consignacion-reglas";
import { faltanDe, sePuedeConfirmar, siguienteDe } from "./guia-campos";

// Todas las combinaciones de la prenda de ahora: cada dato puesto o no, y precios que valen y que no.
const CATEGORIAS = [null, "blusas"];
const TALLAS = [null, "m"];
const COLORES = [null, "NEG"];
const PRECIOS = ["", "0", "59.9", "10.555", "abc", "99999.99", "100000"];
const TODAS: PrendaEnForma[] = CATEGORIAS.flatMap((categoriaId) =>
  TALLAS.flatMap((tallaId) => COLORES.flatMap((colorCodigo) => PRECIOS.map((precio) => ({ categoriaId, tallaId, colorCodigo, precio })))),
);

describe("la guía de la prenda no agrega reglas: dice lo mismo que «Agregar»", () => {
  it.each(TODAS.map((p) => [JSON.stringify(p), p] as const))("%s", (_, p) => {
    expect(sePuedeConfirmar(camposGuiaPrenda(p))).toBe(prendaLista(p) !== null);
  });
  it("sigue el orden de la pantalla: categoría, talla, color y precio", () => {
    const vacia = { categoriaId: null, tallaId: null, colorCodigo: null, precio: "" };
    expect(siguienteDe(camposGuiaPrenda(vacia))?.id).toBe("categoria");
    expect(siguienteDe(camposGuiaPrenda({ ...vacia, categoriaId: "blusas" }))?.id).toBe("talla");
    expect(siguienteDe(camposGuiaPrenda({ ...vacia, categoriaId: "blusas", tallaId: "m" }))?.id).toBe("color");
    expect(siguienteDe(camposGuiaPrenda({ categoriaId: "blusas", tallaId: "m", colorCodigo: "NEG", precio: "" }))?.id).toBe("precio");
  });
  it("un precio que no vale dice por qué, no solo «escribe el precio»", () => {
    const [precio] = faltanDe(camposGuiaPrenda({ categoriaId: "blusas", tallaId: "m", colorCodigo: "NEG", precio: "10.555" }));
    expect(precio?.pendiente).toMatch(/dos decimales/);
  });
});

describe("la guía de guardar", () => {
  it("con la tanda vacía se calla: sin luz y sin «falta» (la luz es de la prenda de arriba), y no se puede guardar", () => {
    const campos = camposGuiaTanda({ etiquetas: 0, responsableListo: false, responsableMotivo: "¿Quién está etiquetando?" });
    expect(siguienteDe(campos)).toBeNull();
    expect(faltanDe(campos)).toEqual([]);
    expect(sePuedeConfirmar(campos)).toBe(false);
  });
  it("con prendas y sin quién etiqueta: sigue el responsable, con el motivo del combo", () => {
    const campos = camposGuiaTanda({ etiquetas: 3, responsableListo: false, responsableMotivo: "¿Quién está etiquetando?" });
    expect(siguienteDe(campos)?.id).toBe("responsable");
    expect(siguienteDe(campos)?.pendiente).toBe("¿Quién está etiquetando?");
    expect(sePuedeConfirmar(campos)).toBe(false);
  });
  it("con prendas y responsable: se puede guardar", () =>
    expect(sePuedeConfirmar(camposGuiaTanda({ etiquetas: 3, responsableListo: true, responsableMotivo: null }))).toBe(true));
});
