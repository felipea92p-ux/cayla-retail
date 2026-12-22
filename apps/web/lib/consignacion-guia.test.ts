import { describe, expect, it } from "vitest";
import { camposGuiaAnular, camposGuiaCorregir, camposGuiaPrenda, camposGuiaTanda } from "./consignacion-guia";
import { MOTIVOS_ANULAR, motivoDeAnular, prendaLista, type PrendaEnForma } from "./consignacion-reglas";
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
    // «10.555»: ¿diez mil quinientos cincuenta y cinco o diez con cincuenta y algo? No se adivina (`leerMontoPlata`, ADR-0419).
    expect(precio?.pendiente).toMatch(/No se entiende el monto/);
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

describe("las hojas de corregir y anular", () => {
  const listo = { listo: true, motivo: null };
  const sinQuien = { listo: false, motivo: "¿Quién hace esta operación?" };
  it.each(TODAS.map((p) => [JSON.stringify(p), p] as const))("corregir %s: se guarda con la prenda completa y quien corrige", (_, p) => {
    expect(sePuedeConfirmar(camposGuiaCorregir(p, listo))).toBe(prendaLista(p) !== null);
    expect(sePuedeConfirmar(camposGuiaCorregir(p, sinQuien))).toBe(false);
  });
  const ESCRITOS = ["", "   ", "se manchó", "a".repeat(201)];
  it.each(
    [null, ...MOTIVOS_ANULAR].flatMap((elegido) => ESCRITOS.map((escrito) => [`${elegido} · «${escrito.slice(0, 12)}»`, elegido, escrito] as const)),
  )("anular %s: falta lo mismo que la base rechazaría", (_, elegido, escrito) => {
    const motivo = motivoDeAnular(elegido, escrito);
    const laBaseLoAcepta = motivo !== "" && motivo.length <= 200;
    expect(sePuedeConfirmar(camposGuiaAnular({ elegido, escrito }, listo))).toBe(laBaseLoAcepta);
  });
});
