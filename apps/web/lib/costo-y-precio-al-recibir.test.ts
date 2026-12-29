import { describe, expect, it } from "vitest";
import {
  camposDeCostoAlCerrar,
  camposDeLoQueEntra,
  FALTA_EL_COSTO,
  FALTA_EL_PRECIO,
  faltaDelCosto,
  faltaDelPrecio,
  fraseDelPrecioDeHoy,
  precioYaEscritoAqui,
  quedoComoRegalo,
} from "./costo-y-precio-al-recibir";
import { DECISION_VACIA, leerConteosDelEnvio, type DecisionCierre, type LineaParaContar, type PrecioEditado } from "./recepcion-conteo-reglas";
import { agruparLineasDelCierre, filasDelCierre } from "./recepcion-grupos-reglas";

const precio = (o: Partial<PrecioEditado> = {}): PrecioEditado => ({ valor: "", alcance: "sede", actual: { desde: 59.9, hasta: 59.9 }, ...o });

describe("sin costo y sin precio de venta no entra al stock (Felipe 2026-12-29)", () => {
  it("el costo: vacío falta, 0 no es un costo, mal escrito dice por qué y dudoso se confirma", () => {
    expect(faltaDelCosto("")).toBe(FALTA_EL_COSTO);
    expect(faltaDelCosto("   ")).toBe(FALTA_EL_COSTO);
    expect(faltaDelCosto("0")).toMatch(/mayor que cero/);
    expect(faltaDelCosto("0.00")).toMatch(/mayor que cero/);
    expect(faltaDelCosto("-5")).toMatch(/negativo/);
    expect(faltaDelCosto("mucho")).toMatch(/números/);
    expect(faltaDelCosto("440", true)).toBe("Confirma lo que pagaste.");
    expect(faltaDelCosto("26")).toBeNull();
    expect(faltaDelCosto("26,50")).toBeNull();
  });

  it("el precio: vacío falta aunque la prenda tenga uno; escribirlo o «Queda igual» lo resuelven", () => {
    expect(faltaDelPrecio(precio())).toBe(FALTA_EL_PRECIO);
    expect(faltaDelPrecio(undefined)).toBe(FALTA_EL_PRECIO);
    expect(faltaDelPrecio(precio({ valor: "65" }))).toBeNull();
    expect(faltaDelPrecio(precio({ valor: "59.90" }))).toBeNull();
    expect(faltaDelPrecio(precio({ valor: "59.90", igual: true }))).toBeNull();
    expect(faltaDelPrecio(precio({ valor: "0" }))).toMatch(/mayor/);
    expect(faltaDelPrecio(precio({ valor: "9000" }))).toMatch(/5/);
  });

  it("«Queda igual» sirve también para tallas con precios distintos y para la bolsa de S/ 0", () => {
    expect(faltaDelPrecio(precio({ actual: { desde: 49.9, hasta: 59.9 }, igual: true }))).toBeNull();
    expect(faltaDelPrecio(precio({ actual: { desde: 0, hasta: 0 }, valor: "0.00", igual: true }))).toBeNull();
    expect(faltaDelPrecio(precio({ actual: { desde: 0, hasta: 0 }, valor: "0.00" }))).toBeNull();
    // Sin un precio de hoy no hay nada que dejar igual.
    expect(faltaDelPrecio(precio({ actual: null, igual: true }))).toBe(FALTA_EL_PRECIO);
  });

  it("lo que la base no aceptó frena aunque el número se vea bien", () => {
    expect(faltaDelPrecio(precio({ valor: "65", rechazo: "Ya hay una oferta con ese precio." }))).toBe("Cambia el precio de venta.");
  });

  it("mientras se lee el precio de hoy: falta en una reposición, y no en lo que ya se escribió para este envío", () => {
    expect(faltaDelPrecio(precio({ actual: undefined }))).toBe(FALTA_EL_PRECIO);
    expect(faltaDelPrecio(precio({ actual: undefined }), true)).toBeNull();
    // Ya se leyó y no hay ninguno: hay que escribirlo.
    expect(faltaDelPrecio(precio({ actual: null }), true)).toBe(FALTA_EL_PRECIO);
  });

  it("el precio llega puesto solo si se escribió para esta mercadería", () => {
    const no = { creadaAqui: false, vieneDeCorregir: false, costoDeEsteEnvio: false };
    expect(precioYaEscritoAqui(no)).toBe(false);
    for (const k of Object.keys(no) as (keyof typeof no)[]) expect(precioYaEscritoAqui({ ...no, [k]: true })).toBe(true);
  });
});

describe("lo que se dice al lado de la caja del precio", () => {
  const soles = (n: number) => n.toFixed(2);
  it("el precio de hoy; con tallas distintas, el rango; sin ninguno, nada", () => {
    expect(fraseDelPrecioDeHoy(precio(), "Trujillo", soles)).toEqual({ antes: "Hoy se vende a", monto: "59.90" });
    expect(fraseDelPrecioDeHoy(precio({ actual: { desde: 49.9, hasta: 59.9 } }), "Trujillo", soles)).toEqual({ antes: "Hoy se vende de", monto: "49.90 a 59.90" });
    expect(fraseDelPrecioDeHoy(precio({ actual: null }), "Trujillo", soles)).toBeNull();
  });
  it("si la tienda vende a otro precio que las demás, dice cuál es", () => {
    const e = precio({ actualSede: { desde: 69.9, hasta: 69.9 } });
    expect(fraseDelPrecioDeHoy(e, "Trujillo", soles)).toEqual({ antes: "Hoy en Trujillo se vende a", monto: "69.90" });
    expect(fraseDelPrecioDeHoy({ ...e, alcance: "todas" }, "Trujillo", soles)).toEqual({ antes: "Hoy se vende a", monto: "59.90" });
  });
});

describe("la guía de foco de lo que entra", () => {
  it("primero el costo y después el precio; con varias prendas, dice de cuál es", () => {
    const una = camposDeLoQueEntra([{ productoId: "p1", nombre: "Blusa Aurora", costo: FALTA_EL_COSTO, precio: null }]);
    expect(una.map((c) => [c.nombre, c.requerido, c.hecho, c.pendiente])).toEqual([
      ["Costo", true, false, FALTA_EL_COSTO],
      ["Precio de venta", true, true, ""],
    ]);
    const dos = camposDeLoQueEntra([
      { productoId: "p1", nombre: "Blusa Aurora", costo: null, precio: null },
      { productoId: "p2", nombre: "Falda Lima", costo: null, precio: FALTA_EL_PRECIO },
    ]);
    expect(dos.filter((c) => !c.hecho).map((c) => c.nombre)).toEqual(["Precio de venta de Falda Lima"]);
    expect(new Set(dos.map((c) => c.id)).size).toBe(4);
  });
});

describe("el regalo cuyas tallas se detallan después del cierre entra a S/ 0", () => {
  const deFuera = { clave: "extra:2", linea: null } as const;
  const dif = (o: Partial<{ extra: number | null; tipo: "faltante" | "sobrante"; causa: string | null }> = {}) => [{ extra: 2, tipo: "sobrante" as const, causa: "regalo", ...o }];

  it("solo lo de fuera de la guía que se cerró como regalo, y solo en su línea", () => {
    expect(quedoComoRegalo(deFuera, dif())).toBe(true);
    expect(quedoComoRegalo(deFuera, dif({ causa: "cobra_aparte" }))).toBe(false);
    expect(quedoComoRegalo(deFuera, dif({ tipo: "faltante" }))).toBe(false);
    expect(quedoComoRegalo(deFuera, dif({ extra: 1 }))).toBe(false);
    expect(quedoComoRegalo(deFuera, dif({ extra: null }))).toBe(false);
    expect(quedoComoRegalo(deFuera, [])).toBe(false);
  });

  it("lo que sobró de regalo en una línea de la guía sigue con el costo de su orden; sin datos, no se supone", () => {
    const deLaGuia = { clave: "item:i1", linea: { id: "i1" } } as unknown as LineaParaContar;
    expect(quedoComoRegalo(deLaGuia, dif({ extra: null }))).toBe(false);
    expect(quedoComoRegalo(deFuera, null)).toBe(false);
    expect(quedoComoRegalo(null, dif())).toBe(false);
  });

  it("su guía pide el precio y no el costo", () => {
    const prenda = { productoId: "p", nombre: "Blusa Alba", costo: FALTA_EL_COSTO, precio: FALTA_EL_PRECIO };
    expect(camposDeLoQueEntra([prenda], true).map((c) => [c.nombre, c.hecho])).toEqual([["Precio de venta", false]]);
    expect(camposDeLoQueEntra([prenda]).map((c) => c.nombre)).toEqual(["Costo", "Precio de venta"]);
  });
});

describe("al cerrar el envío, cada prenda que entra lleva su costo", () => {
  const CAT = { id: "c1", nombre: "Blusas", prefijo: "BLU", familia: "ropa" };
  const variante = (id: string, cantidad = 1) => ({ variante_id: id, cantidad, danadas: 0, solucion: null, talla: "M", color: "Negro", codigo: null });
  const prenda = (id: string, variantes: unknown[] | null) => ({ producto_id: id, nombre: `Blusa ${id}`, codigo: null, cantidad: 2, variantes });
  const extra = (posicion: number, prendas: unknown[], mas: Record<string, unknown> = {}): LineaParaContar => ({
    clave: `extra:${posicion}`,
    linea: null,
    conteo:
      leerConteosDelEnvio({
        despacho_id: "d",
        conteos: [{ despacho_id: "d", extra_posicion: posicion, contadas: 6, separado: { prendas, nuevas: [] }, costo_unitario: null, version: 1, en_stock: 0, sin_separar: 0, pendientes: [], categoria: CAT, ...mas }],
      })?.conteos[0] ?? null,
    categoria: CAT,
    marca: null,
    proveedor: null,
    dijeron: null,
  });
  const campos = (l: LineaParaContar, o: { d?: Partial<DecisionCierre>; propios?: Record<string, string>; porTalla?: Record<string, number>; sinAviso?: boolean } = {}) =>
    camposDeCostoAlCerrar(agruparLineasDelCierre([l]), {
      decisionDe: () => ({ ...DECISION_VACIA, ...o.d }),
      costosPrenda: o.propios ? { [l.clave]: o.propios } : {},
      cambiosCosto: o.porTalla ?? {},
      sinAviso: o.sinAviso ?? true,
    }).map((c) => [c.id, c.hecho, c.pendiente]);

  it("solo la que dice sus tallas: lo demás queda para después y dirá su costo cuando entre", () => {
    const l = extra(1, [prenda("pa", [variante("v1")]), prenda("pb", null)]);
    expect(campos(l)).toEqual([["costo-extra-1-pa", false, FALTA_EL_COSTO]]);
    expect(campos(l, { propios: { pa: "26" } })).toEqual([["costo-extra-1-pa", true, ""]]);
    expect(campos(l, { propios: { pa: "0" } })[0][2]).toMatch(/mayor que cero/);
  });

  it("vale el costo de su línea, y el de cada talla si es distinto", () => {
    const l = extra(1, [prenda("pa", [variante("v1"), variante("v2")])]);
    expect(campos(l, { d: { costo: "30" } })[0][1]).toBe(true);
    expect(campos(l, { d: { costo: "30" }, propios: { pa: "" } })[0][1]).toBe(true);
    expect(campos(l, { porTalla: { v1: 20 } })[0]).toEqual(["costo-extra-1-pa", false, FALTA_EL_COSTO]);
    expect(campos(l, { porTalla: { v1: 20, v2: 22 } })[0][1]).toBe(true);
  });

  it("un regalo entra a S/ 0 y no lo pide", () => {
    expect(campos(extra(1, [prenda("pa", [variante("v1")])]), { d: { sobranteCausa: "regalo" }, sinAviso: false })).toEqual([]);
  });

  it("con aviso, si falta el de la línea entera lo dice `camposDelCierre`: aquí no se repite", () => {
    const l = extra(1, [prenda("pa", [variante("v1")])]);
    expect(campos(l, { sinAviso: false })).toEqual([]);
    expect(campos(l, { sinAviso: false, d: { costo: "0" } })[0][2]).toMatch(/mayor que cero/);
    expect(campos(l, { sinAviso: false, d: { costo: "26" } })[0][1]).toBe(true);
  });

  it("una orden sin costo no queda plegada: ahí hay algo que escribir", () => {
    const l = extra(1, [prenda("pa", [variante("v1")])]);
    const deLaGuia = (costoUnitario: number | null) =>
      ({ ...l, clave: "item:i1", dijeron: 6, linea: { id: "i1", enviado: 6, costoUnitario, descripcion: null } }) as unknown as LineaParaContar;
    expect(filasDelCierre(agruparLineasDelCierre([deLaGuia(null)]), false, true).piden).toHaveLength(1);
    expect(filasDelCierre(agruparLineasDelCierre([deLaGuia(26)]), false, true).piden).toHaveLength(0);
  });
});
