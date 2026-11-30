import { describe, expect, it } from "vitest";
import { quienRegularizo, resumenDeResuelta } from "./por-regularizar-resuelta";
import type { FilaPorRegularizar } from "./por-regularizar";
import type { PrendaParaRegularizar } from "./por-regularizar-mesa";

// Lo que dice «Una a la vez» de una venta ya resuelta (Felipe 2026-11-30: «los filtros siguen mostrando la interfaz anterior», con una
// captura que decía «Short Lino Cayla · null»).

const venta = (o: Partial<FilaPorRegularizar> = {}): FilaPorRegularizar => ({
  id: "v1",
  ventaItemId: "i1",
  descripcion: "Shorts Negro Talla S",
  categoria: "Shorts",
  talla: "S",
  color: "Negro",
  categoriaId: "c1",
  tallaId: "t1",
  colorCodigo: "NEG",
  correccion: null,
  colorHex: null,
  categoriaPrefijo: null,
  categoriaFamilia: null,
  precioCobrado: 45.9,
  vendidoPor: "Micaela",
  vendidoEn: "2026-11-15T15:00:00Z",
  ubicacionId: "tru",
  sede: "Tienda TRU",
  estado: "pendiente",
  cierre: null,
  prendaReal: null,
  forma: null,
  diferencia: null,
  regularizacion: null,
  motivo: null,
  motivoClave: null,
  ...o,
});
// El precio de HOY es 49.90; el oficial que guardó la base al regularizar, 45.90.
const short: PrendaParaRegularizar = { id: "var1", nombre: "Short Lino Cayla", codigo: "SH-LIN-S-NEG", categoria: "Shorts", talla: "S", color: "Negro", precio: 49.9 };
const regularizada = venta({
  estado: "regularizada",
  prendaReal: "Short Lino Cayla",
  forma: "ya_registrada",
  diferencia: 0,
  regularizacion: { varianteId: "var1", precioOficial: 45.9, en: "2026-11-30T14:47:00Z", por: "Felipe Alvarez" },
});
// Todo lo que se dibuja, en un solo texto: para buscar «null» y «·».
const todoElTexto = (o: object) => JSON.stringify(Object.values(o));

describe("resumenDeResuelta · una regularizada", () => {
  it("dice en qué prenda quedó, sus datos, los precios, cómo estaba y quién la identificó", () => {
    expect(resumenDeResuelta(regularizada, short)).toEqual({
      estado: "regularizada",
      nombre: "Short Lino Cayla",
      veredicto: { texto: "Calza en todo, también el precio", tono: "ok" },
      talla: "S",
      color: "Negro",
      precioOficial: 45.9,
      cobrado: 45.9,
      diferencia: "Mismo precio",
      diferenciaTono: "verde",
      comoEstaba: "Perdió la etiqueta",
      quien: "Regularizó Felipe Alvarez, el 30/11 a las 09:47",
    });
  });
  it("el veredicto se mide contra el precio oficial que guardó la base, no contra el de hoy", () => {
    // Con el de hoy (49.90) diría «No calza el precio»; con el guardado (45.90), calza.
    expect(resumenDeResuelta(regularizada, short)).toMatchObject({ veredicto: { tono: "ok" } });
    const conDescuento = { ...regularizada, diferencia: -4, regularizacion: { ...regularizada.regularizacion!, precioOficial: 49.9 } };
    expect(resumenDeResuelta(conDescuento, short)).toMatchObject({ veredicto: { texto: "No calza el precio", tono: "casi" }, diferencia: "−S/ 4.00", diferenciaTono: "ambar" });
  });
  it("si caja anotó otra talla, lo dice", () => {
    expect(resumenDeResuelta(regularizada, { ...short, talla: "M" })).toMatchObject({ veredicto: { texto: "No calza la talla" } });
  });
  it("sin la prenda en el catálogo (desactivada): su nombre de la base, sin veredicto ni talla, y nunca «null»", () => {
    const r = resumenDeResuelta(regularizada, null);
    expect(r).toMatchObject({ nombre: "Short Lino Cayla", veredicto: null, talla: null, color: null });
    expect(todoElTexto(r)).not.toMatch(/"null"|undefined/);
  });
  it("sin nombre ni prenda: un texto que no promete nada, nunca «null»", () => {
    expect(resumenDeResuelta({ ...regularizada, prendaReal: null }, null)).toMatchObject({ nombre: "Prenda sin nombre" });
  });
  it("ningún texto separa datos con «·» (ADR-0716)", () => {
    expect(todoElTexto(resumenDeResuelta(regularizada, short))).not.toContain("·");
  });
});

describe("resumenDeResuelta · cerrada y anulada", () => {
  it("una cerrada dice el motivo y cuándo se cerró", () => {
    const r = resumenDeResuelta(venta({ estado: "cerrada_sin_prenda", cierre: { motivo: "no_se_sabe", cerradoEn: "2026-10-15T20:00:00Z" } }), null);
    expect(r).toEqual({ estado: "cerrada", motivo: "Nadie recuerda cuál era", cuando: "15/10 a las 15:00" });
  });
  it("una cerrada sin cierre leído no inventa la fecha", () => {
    expect(resumenDeResuelta(venta({ estado: "cerrada_sin_prenda" }), null)).toEqual({ estado: "cerrada", motivo: "Sin motivo", cuando: null });
  });
  it("una anulada no tiene nada más que decir", () => {
    expect(resumenDeResuelta(venta({ estado: "anulada" }), null)).toEqual({ estado: "anulada" });
  });
});

describe("quienRegularizo", () => {
  it("con nombre y sin él", () => {
    expect(quienRegularizo("Micaela", "2026-11-29T15:12:00Z")).toBe("Regularizó Micaela, el 29/11 a las 10:12");
    expect(quienRegularizo("—", "2026-11-29T15:12:00Z")).toBe("Se regularizó el 29/11 a las 10:12");
  });
});
