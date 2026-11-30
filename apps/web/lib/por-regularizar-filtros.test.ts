import { describe, expect, it } from "vitest";
import { fechasDePeriodo, periodoDeFiltros, precioDeFiltros, PRECIOS_COLA, cumpleFiltros, cuantosFiltros, filtrosDeLaUrl, filtrosPuestos, fraseDeFiltros, opcionesDeFiltros, quitarFiltro, SIN_FILTROS, urlConFiltros, type VentaFiltrable } from "./por-regularizar-filtros";

const venta = (o: Partial<VentaFiltrable> = {}): VentaFiltrable => ({
  id: "v1",
  vendidoEn: "2026-11-15T15:00:00Z", // 10:00 del 15 en Lima
  categoria: "Faldas",
  talla: "M",
  color: "Beige",
  precioCobrado: 54.9,
  motivo: "Sin etiqueta",
  vendidoPor: "Micaela",
  ...o,
});
const nunca = () => false;

describe("filtros en la URL", () => {
  it("se leen y se escriben de vuelta, sin tocar lo demás de la URL", () => {
    const url = new URLSearchParams("ubicacion=tru&desde=2026-11-01&hasta=2026-11-15&cat=Faldas&pmin=40&pmax=80&sug=con&vendio=Micaela");
    const f = filtrosDeLaUrl(url);
    expect(f).toMatchObject({ desde: "2026-11-01", hasta: "2026-11-15", categoria: "Faldas", precioMin: 40, precioMax: 80, sugerida: "con", quien: "Micaela" });
    const vuelta = new URLSearchParams(urlConFiltros(f, url.toString()));
    expect(vuelta.get("ubicacion")).toBe("tru");
    expect(filtrosDeLaUrl(vuelta)).toEqual(f);
  });
  it("lo que no se entiende se ignora: fecha que no existe, precio negativo o de letras, sugerida rara", () => {
    expect(filtrosDeLaUrl(new URLSearchParams("desde=2026-02-31&pmin=-5&pmax=abc&sug=quizas&cat=%20%20"))).toEqual(SIN_FILTROS);
  });
  it("quitar un filtro lo borra de la URL", () => {
    expect(urlConFiltros({ ...SIN_FILTROS }, "cat=Faldas&ubicacion=tru")).toBe("ubicacion=tru");
  });
});

describe("cumpleFiltros", () => {
  it("sin filtros, todas cumplen", () => expect(cumpleFiltros(venta(), SIN_FILTROS, nunca)).toBe(true));
  it("la fecha es el día de Lima, y desde y hasta incluyen sus días", () => {
    // 03:00 UTC del 16 son las 22:00 del 15 en Lima.
    const tarde = venta({ vendidoEn: "2026-11-16T03:00:00Z" });
    expect(cumpleFiltros(tarde, { ...SIN_FILTROS, desde: "2026-11-15", hasta: "2026-11-15" }, nunca)).toBe(true);
    expect(cumpleFiltros(tarde, { ...SIN_FILTROS, desde: "2026-11-16" }, nunca)).toBe(false);
    expect(cumpleFiltros(venta(), { ...SIN_FILTROS, hasta: "2026-11-14" }, nunca)).toBe(false);
  });
  it("categoría, talla, color, motivo y quién vendió, exactos", () => {
    expect(cumpleFiltros(venta(), { ...SIN_FILTROS, categoria: "Faldas", talla: "M", color: "Beige", motivo: "Sin etiqueta", quien: "Micaela" }, nunca)).toBe(true);
    expect(cumpleFiltros(venta(), { ...SIN_FILTROS, talla: "L" }, nunca)).toBe(false);
    expect(cumpleFiltros(venta({ motivo: null }), { ...SIN_FILTROS, motivo: "Sin etiqueta" }, nunca)).toBe(false);
  });
  it("el precio cobrado, entre el mínimo y el máximo incluidos", () => {
    expect(cumpleFiltros(venta(), { ...SIN_FILTROS, precioMin: 54.9, precioMax: 54.9 }, nunca)).toBe(true);
    expect(cumpleFiltros(venta(), { ...SIN_FILTROS, precioMin: 60 }, nunca)).toBe(false);
    expect(cumpleFiltros(venta(), { ...SIN_FILTROS, precioMax: 50 }, nunca)).toBe(false);
  });
  it("con o sin sugerida, según lo que reparte la cola", () => {
    expect(cumpleFiltros(venta(), { ...SIN_FILTROS, sugerida: "con" }, () => true)).toBe(true);
    expect(cumpleFiltros(venta(), { ...SIN_FILTROS, sugerida: "con" }, nunca)).toBe(false);
    expect(cumpleFiltros(venta(), { ...SIN_FILTROS, sugerida: "sin" }, nunca)).toBe(true);
  });
});

describe("opciones y píldoras", () => {
  it("las opciones salen de la cola, sin repetir ni vacíos, en orden", () => {
    const o = opcionesDeFiltros([venta({ talla: "S" }), venta(), venta({ categoria: "Blusas", motivo: null, vendidoPor: "—" })]);
    expect(o.categorias).toEqual(["Blusas", "Faldas"]);
    expect(o.tallas).toEqual(["M", "S"]);
    expect(o.motivos).toEqual(["Sin etiqueta"]);
    expect(o.vendedoras).toEqual(["Micaela"]);
  });
  it("cada filtro puesto se dice en palabras, sin «·»", () => {
    const f = { ...SIN_FILTROS, desde: "2026-11-01", hasta: "2026-11-15", talla: "M", precioMin: 40, sugerida: "sin" as const };
    expect(filtrosPuestos(f).map((p) => p.texto)).toEqual(["Del 01/11 al 15/11", "Talla M", "Desde S/ 40.00", "Sin sugerida"]);
    expect(filtrosPuestos({ ...SIN_FILTROS, desde: "2026-11-05", hasta: "2026-11-05" })[0].texto).toBe("El 05/11");
    expect(cuantosFiltros(f)).toBe(4);
    expect(fraseDeFiltros(f)).not.toContain("·");
  });
  it("quitar la fecha o el precio quita sus dos extremos", () => {
    const f = { ...SIN_FILTROS, desde: "2026-11-01", hasta: "2026-11-15", precioMin: 1, precioMax: 9, talla: "M" };
    expect(quitarFiltro(f, "fecha")).toMatchObject({ desde: null, hasta: null, talla: "M" });
    expect(quitarFiltro(f, "precio")).toMatchObject({ precioMin: null, precioMax: null });
    expect(quitarFiltro(f, "talla").talla).toBeNull();
  });
});

describe("las píldoras de fecha y de precio", () => {
  const hoy = "2026-11-30";
  it("cada período da sus fechas y se reconoce de vuelta", () => {
    for (const p of ["hoy", "ayer", "7", "mes"] as const) expect(periodoDeFiltros(fechasDePeriodo(p, hoy), hoy)).toBe(p);
    expect(fechasDePeriodo("ayer", hoy)).toEqual({ desde: "2026-11-29", hasta: "2026-11-29" });
    expect(fechasDePeriodo("7", hoy)).toEqual({ desde: "2026-11-24", hasta: null });
    expect(fechasDePeriodo("mes", hoy)).toEqual({ desde: "2026-11-01", hasta: null });
  });
  it("sin fechas es «cualquier día»; otras fechas son «un día o un rango»", () => {
    expect(periodoDeFiltros({ desde: null, hasta: null }, hoy)).toBe("todas");
    expect(periodoDeFiltros({ desde: "2026-11-05", hasta: "2026-11-05" }, hoy)).toBe("rango");
  });
  it("cada tramo de precio se reconoce; otro rango de la URL es «otro»", () => {
    for (const t of PRECIOS_COLA) expect(precioDeFiltros({ precioMin: t.min, precioMax: t.max })).toBe(t.valor);
    expect(precioDeFiltros({ precioMin: 10, precioMax: 20 })).toBe("otro");
  });
  it("los tramos no se pisan: un precio de S/ 39.90 o de S/ 79.90 cae en uno solo", () => {
    for (const precio of [19.9, 39.9, 40, 79.9, 80, 149.9]) {
      const en = PRECIOS_COLA.slice(1).filter((t) => (t.min === null || precio >= t.min) && (t.max === null || precio <= t.max));
      expect(en).toHaveLength(1);
    }
  });
});
