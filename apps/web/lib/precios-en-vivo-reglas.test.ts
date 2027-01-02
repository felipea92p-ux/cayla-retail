import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  conPreciosAlDia,
  firmaDeOfertas,
  firmaParaRecordar,
  hayQueReleerCampanas,
  mismosPrecios,
  queReleerConElPulso,
  refrescaConElCatalogo,
  ticketConPreciosAlDia,
  type PreciosReleidos,
} from "./precios-en-vivo-reglas";
import { ARBOL, type Nodo } from "./menu";
import type { FilaOfertaDeMonto, OfertaDeGrupoDeVariante } from "./ofertas-de-grupo";
import { RAZON_CAMPANA, type CampanaLinea } from "./vender-reglas";

const VERANO: CampanaLinea = { etiquetaId: "e1", nombre: "Verano", pct: 20 };

const releido = (precios: Record<string, number>, campanas: Record<string, CampanaLinea> | null = {}): PreciosReleidos => ({
  precios: new Map(Object.entries(precios)),
  campanas: campanas === null ? null : new Map(Object.entries(campanas)),
});

const linea = (varianteId: string, precioUnitario: number, extra: Record<string, unknown> = {}) => ({
  claveLinea: varianteId,
  varianteId,
  referencia: `Blusa ${varianteId}`,
  precioUnitario,
  descuentoUnitario: 0,
  razonDescuento: "",
  razonDescuentoOtro: "",
  argumentoDescuento: "",
  campana: null as CampanaLinea | null,
  ...extra,
});

describe("conPreciosAlDia (Felipe 2026-10-08: el precio cambiado en otra pestaña llega a Vender)", () => {
  const variantes = [
    { varianteId: "a", precio: 100, campana: VERANO },
    { varianteId: "b", precio: 50, campana: null },
  ];
  it("sin lectura todavía, manda lo que trajo el servidor", () => {
    expect(conPreciosAlDia(variantes, null)).toBe(variantes);
  });
  it("toma el precio nuevo y suelta la campaña que ya no rige", () => {
    const [a, b] = conPreciosAlDia(variantes, releido({ a: 100, b: 60 }));
    expect(a).toEqual({ varianteId: "a", precio: 100, campana: null });
    expect(b.precio).toBe(60);
  });
  it("una prenda que la lectura no trajo conserva su precio, y si las campañas no cargaron conserva la suya", () => {
    const [a] = conPreciosAlDia(variantes, releido({}, null));
    expect(a).toBe(variantes[0]);
  });
  it("sin cambios devuelve el mismo arreglo (no repinta la grilla)", () => {
    expect(conPreciosAlDia(variantes, releido({ a: 100, b: 50 }, { a: VERANO }))).toBe(variantes);
  });
});

describe("ticketConPreciosAlDia", () => {
  it("una línea sin descuento toma el precio nuevo y se avisa", () => {
    const r = ticketConPreciosAlDia([linea("a", 100)], releido({ a: 120 }));
    expect(r.carrito[0].precioUnitario).toBe(120);
    expect(r.cambiaron).toEqual(["Blusa a"]);
    expect(r.porRevisar).toEqual([]);
  });
  it("quitar la etiqueta de descuento le quita la campaña a la línea del ticket", () => {
    const conCampana = linea("a", 100, { campana: VERANO, descuentoUnitario: 20, razonDescuento: RAZON_CAMPANA });
    const r = ticketConPreciosAlDia([conCampana], releido({ a: 100 }, {}));
    expect(r.carrito[0]).toMatchObject({ precioUnitario: 100, descuentoUnitario: 0, razonDescuento: "", campana: null });
    expect(r.cambiaron).toEqual(["Blusa a"]);
  });
  it("una campaña nueva entra con su descuento sobre el precio nuevo", () => {
    const r = ticketConPreciosAlDia([linea("a", 100)], releido({ a: 200 }, { a: VERANO }));
    expect(r.carrito[0]).toMatchObject({ precioUnitario: 200, descuentoUnitario: 40, razonDescuento: RAZON_CAMPANA });
  });
  it("con un descuento puesto a mano y el precio cambiado, no se toca: se pide revisarla", () => {
    const manual = linea("a", 100, { descuentoUnitario: 10, razonDescuento: "fidelidad" });
    const r = ticketConPreciosAlDia([manual], releido({ a: 120 }));
    expect(r.carrito[0]).toBe(manual);
    expect(r.porRevisar).toEqual(["Blusa a"]);
  });
  it("una prenda sin registrar no se toca (su precio lo puso la caja)", () => {
    const libre = linea("x", 35, { prendaLibre: { descripcion: "Top" } });
    const r = ticketConPreciosAlDia([libre], releido({ x: 99 }));
    expect(r.carrito[0]).toBe(libre);
    expect(r.cambiaron).toEqual([]);
  });
  it("si las campañas no cargaron, la línea conserva su campaña", () => {
    const conCampana = linea("a", 100, { campana: VERANO, descuentoUnitario: 20, razonDescuento: RAZON_CAMPANA });
    const r = ticketConPreciosAlDia([conCampana], releido({ a: 100 }, null));
    expect(r.carrito[0]).toBe(conCampana);
  });
  it("sin cambios devuelve el mismo carrito", () => {
    const carrito = [linea("a", 100)];
    expect(ticketConPreciosAlDia(carrito, releido({ a: 100 })).carrito).toBe(carrito);
  });
});

describe("mismosPrecios", () => {
  it("compara por valor", () => {
    expect(mismosPrecios(releido({ a: 1 }, { a: VERANO }), releido({ a: 1 }, { a: { ...VERANO } }))).toBe(true);
    expect(mismosPrecios(releido({ a: 1 }, { a: VERANO }), releido({ a: 1 }, {}))).toBe(false);
    expect(mismosPrecios(releido({ a: 1 }), releido({ a: 2 }))).toBe(false);
  });
});

describe("las ofertas de grupo y los montos releídos (ADR-0655)", () => {
  const tresPorDos = (reglaId = "r1"): OfertaDeGrupoDeVariante => ({
    reglaId, tipo: "nxm", lleva: 3, paga: 2, monto: null, porcentaje: null, agrupa: "campana", modeloId: "m1", nombre: "Verano", titular: "3 x 2",
  });
  const monto = (variantes: string[]): FilaOfertaDeMonto => ({
    regla_id: "m", oferta_nombre: "Monto", etiqueta_nombre: "Verano", escalones: [{ desde: 300, ahorra: 30 }], ahorro_en: "soles", cuenta: "campana",
    variantes, excluidas: [],
  });
  it("la firma no depende del orden en que llegan las filas", () => {
    expect(firmaDeOfertas({ a: tresPorDos(), b: tresPorDos() }, [monto(["x", "y"])])).toBe(firmaDeOfertas({ b: tresPorDos(), a: tresPorDos() }, [monto(["y", "x"])]));
  });
  it("cambia si se activa, cambia o se retira un 3x2 o un monto", () => {
    const hoy = firmaDeOfertas({ a: tresPorDos() }, []);
    expect(firmaDeOfertas({}, [])).not.toBe(hoy);
    expect(firmaDeOfertas({ a: { ...tresPorDos(), paga: 1 } }, [])).not.toBe(hoy);
    expect(firmaDeOfertas({ a: tresPorDos("r2") }, [])).not.toBe(hoy);
    expect(firmaDeOfertas({ a: tresPorDos() }, [monto(["x"])])).not.toBe(hoy);
  });
  it("una lectura con otras ofertas no es «lo mismo» aunque precios y campañas no cambien", () => {
    const con = (firma: string): PreciosReleidos => ({ ...releido({ a: 1 }, {}), ofertas: { grupo: {}, monto: [], firma } });
    expect(mismosPrecios(con("x"), con("x"))).toBe(true);
    expect(mismosPrecios(con("x"), con("y"))).toBe(false);
    expect(mismosPrecios(releido({ a: 1 }, {}), con("x"))).toBe(false);
  });
});

describe("la caja pregunta la firma antes de bajar la lista de campañas (ADR-0758)", () => {
  const A = "0cc175b9c0f1b6a831c399e269772661";
  const B = "92eb5ffee6ae2fec3ad71c777531578f";
  it("con la misma firma de la última lectura buena, la lista no se baja", () => {
    expect(hayQueReleerCampanas(A, A, true)).toBe(false);
  });
  it("otra firma, o ninguna recordada, la baja", () => {
    expect(hayQueReleerCampanas(A, B, true)).toBe(true);
    expect(hayQueReleerCampanas(null, A, true)).toBe(true);
  });
  it("sin firma (la base no la tiene o la pregunta falló) se baja siempre: más lento, nunca viejo", () => {
    expect(hayQueReleerCampanas(A, null, true)).toBe(true);
  });
  it("sin lista todavía se baja aunque la firma coincida", () => {
    expect(hayQueReleerCampanas(A, A, false)).toBe(true);
  });
  it("la firma se recuerda solo si la de después de la lista dice lo mismo (un cambio que fue y volvió no deja la lista intermedia)", () => {
    expect(firmaParaRecordar(A, A)).toBe(A);
    expect(firmaParaRecordar(A, B)).toBeNull();
    expect(firmaParaRecordar(A, null)).toBeNull();
    expect(firmaParaRecordar(null, null)).toBeNull();
  });
});

describe("la caja con el pulso: con la misma versión y la misma llave no se baja nada (ADR-0758)", () => {
  const base = { version: 283, versionRecordada: 283, hayPrecios: true, llave: "v283.c17.d2026-12-22.f1-20", llaveRecordada: "v283.c17.d2026-12-22.f1-20" };
  it("nada cambió: ni precios ni listas", () => {
    expect(queReleerConElPulso(base)).toEqual({ precios: false, listas: false });
  });
  it("subió la versión del catálogo: se releen los precios (y las listas, porque la llave la lleva dentro)", () => {
    expect(queReleerConElPulso({ ...base, version: 284, llave: "v284.c17.d2026-12-22.f1-20" })).toEqual({ precios: true, listas: true });
  });
  it("cambió una campaña, una oferta o el día: se releen las listas y no los precios", () => {
    expect(queReleerConElPulso({ ...base, llave: "v283.c18.d2026-12-22.f1-20" })).toEqual({ precios: false, listas: true });
    expect(queReleerConElPulso({ ...base, llave: "v283.c17.d2026-12-23.f1-20" })).toEqual({ precios: false, listas: true });
  });
  it("la primera vuelta, o después de una lectura que falló, lee todo", () => {
    expect(queReleerConElPulso({ ...base, hayPrecios: false, versionRecordada: null, llaveRecordada: null })).toEqual({ precios: true, listas: true });
    expect(queReleerConElPulso({ ...base, llaveRecordada: null })).toEqual({ precios: false, listas: true });
  });
});

describe("el marco no rehace Finanzas cuando cambia el catálogo (2026-12-30)", () => {
  const rutasDelMenu = (nodos: readonly Nodo[]): string[] => nodos.flatMap((n) => [...("ruta" in n ? [n.ruta] : []), ...("hijos" in n && n.hijos ? rutasDelMenu(n.hijos) : [])]);
  const esDeFinanzas = (ruta: string) => ruta === "/finanzas" || ruta.startsWith("/finanzas/");

  it("bajo /finanzas la pantalla no se rehace: ni la raíz ni lo que cuelga de ella", () => {
    for (const ruta of ["/finanzas", "/finanzas/resumen", "/finanzas/reportes", "/finanzas/reportes/balance", "/finanzas/dinero/por-pagar", "/finanzas/gastos", "/finanzas/cierre"]) {
      expect(refrescaConElCatalogo(ruta), ruta).toBe(false);
    }
  });

  it("fuera de Finanzas todo sigue igual: Vender, Productos y el resto se rehacen", () => {
    for (const ruta of ["/", "/vender", "/vender/apartados", "/vender/historial", "/productos", "/inventario", "/caja", "/cambios", "/devoluciones", "/compras", "/global"]) {
      expect(refrescaConElCatalogo(ruta), ruta).toBe(true);
    }
  });

  it("de todas las pantallas del menú, las de Finanzas son las únicas que dejan de rehacerse", () => {
    const rutas = rutasDelMenu(ARBOL);
    expect(rutas.length).toBeGreaterThan(40);
    expect(rutas.filter(esDeFinanzas).length).toBeGreaterThanOrEqual(6);
    const sinRehacer = rutas.filter((r) => !refrescaConElCatalogo(r));
    expect(
      sinRehacer.filter((r) => !esDeFinanzas(r)),
      "Una pantalla fuera de Finanzas dejó de ponerse al día sola con el catálogo. Si es a propósito, súmala también aquí, con su porqué en la regla.",
    ).toEqual([]);
    expect(rutas.filter(esDeFinanzas).filter(refrescaConElCatalogo)).toEqual([]);
  });

  it("una ruta que solo se parece a Finanzas se sigue rehaciendo", () => {
    expect(refrescaConElCatalogo("/finanzas-2027")).toBe(true);
    expect(refrescaConElCatalogo("/vender/finanzas")).toBe(true);
    expect(refrescaConElCatalogo("/compras/finanzas/resumen")).toBe(true);
  });
});

// La regla está probada arriba; esto vigila que `<PreciosEnVivo />` la SIGA preguntando. Sin estas líneas, cada cambio del catálogo
// (unos 294 al día) volvería a rehacer entera la pantalla de Finanzas que esté abierta.
describe("PreciosEnVivo.tsx pregunta la regla antes de rehacer la pantalla", () => {
  const fuente = readFileSync(new URL("../components/PreciosEnVivo.tsx", import.meta.url), "utf8");
  const refrescar = fuente.slice(fuente.indexOf("const refrescar = () => {"), fuente.indexOf("const comparar = "));

  it("rehace la pantalla en un solo lugar, y ahí pregunta primero si esa ruta se rehace", () => {
    expect(fuente.split("router.refresh();").length - 1).toBe(1);
    const pregunta = refrescar.indexOf("if (!refrescaConElCatalogo(window.location.pathname)) return;");
    expect(pregunta).toBeGreaterThan(0);
    expect(pregunta).toBeLessThan(refrescar.indexOf("router.refresh();"));
  });

  it("donde no se rehace queda debiendo UN refresco: no lo borra, y sigue anotando la versión para no deber dos", () => {
    // Se pregunta antes de bajar la marca: si no, el refresco que se debe se perdería y, al volver con «atrás» a una pantalla que el
    // navegador guardó (Productos, Existencias), sus precios quedarían viejos sin que nada los pusiera al día.
    const pregunta = refrescar.indexOf("refrescaConElCatalogo(");
    expect(pregunta).toBeGreaterThan(0);
    expect(pregunta).toBeLessThan(refrescar.indexOf("pendiente = false;"));
    expect(fuente).toContain("if (pendiente && refrescaConElCatalogo(window.location.pathname)) return refrescar();");
  });
});
