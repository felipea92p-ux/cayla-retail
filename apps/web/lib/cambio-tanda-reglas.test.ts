import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { agruparCatalogo, seleccionInicial, type Seleccion, type VarianteCatalogo } from "./cambio-reemplazo-reglas";
import {
  MAX_PRENDAS_TANDA,
  filaCompleta,
  idsAlSumarOtras,
  lasN,
  otrasQueSePuedenTraer,
  puedeVolverSinReemplazo,
  turnoTrasQuitar,
  filasDeLaTanda,
  marcadasEnOrden,
  marcadasPorDefecto,
  paramsDeLaTanda,
  totalesDeLaTanda,
  validacionesDeLaFila,
  validarTanda,
  type ContextoDeRevision,
} from "./cambio-tanda-reglas";
import type { LineaVentaReciente } from "./ventas-v2";

// La tanda (ADR-0747, Felipe 2026-12-15): el cliente trae VARIAS prendas de una misma boleta y se lleva otras, con UNA sola cuenta, y la cajera la arma
// por turnos («Prenda 1 de 2»). Cada turno es un cambio de una prenda de los de siempre; aquí se prueba que la cuenta de la tanda es la suma de sus
// filas y lo que se manda a la base, y lo que frena a la tanda entera.

const variante = (id: string, productoId: string, precio: number, extra: Partial<VarianteCatalogo> = {}): VarianteCatalogo => ({
  varianteId: id,
  productoId,
  sku: id,
  codigo: null,
  referencia: productoId,
  talla: null,
  color: null,
  colorHex: null,
  fotoUrl: null,
  precio,
  stockAqui: 10,
  apartadoAqui: 0,
  stockOtrasSedes: [],
  codigosBarras: [],
  ...extra,
});

const catalogo: VarianteCatalogo[] = [
  variante("blusa-m", "blusa", 79.9, { talla: "M" }),
  variante("blusa-l", "blusa", 79.9, { talla: "L" }),
  variante("falda-m", "falda", 74.9, { talla: "M" }),
  variante("pantalon", "pantalon", 99.9),
  variante("casaca", "casaca", 159.9, { stockAqui: 1 }),
  variante("gorro", "gorro", 20),
];
const porProducto = agruparCatalogo(catalogo);

const linea = (id: string, productoId: string, varianteId: string, precio: number, descuento = 0, cantidad = 1): LineaVentaReciente =>
  ({
    ventaItemId: id,
    ventaId: "venta-1",
    productoId,
    varianteId,
    referencia: productoId,
    talla: null,
    color: null,
    precioUnitario: precio,
    descuentoUnitario: descuento,
    cantidad,
    yaCambiado: 0,
    yaDevuelto: 0,
    ubicacionVentaId: null,
  }) as unknown as LineaVentaReciente;

const blusa = linea("i1", "blusa", "blusa-m", 79.9, 10); // pagó 69.90
const falda = linea("i2", "falda", "falda-m", 74.9); // pagó 74.90
const venta = [blusa, falda];

/** Lo que la cajera eligió para una fila: qué se lleva (la primera prenda por producto) y su motivo. */
const eleccion = (productoId: string, extra: Partial<Seleccion> = {}): Seleccion => ({ ...seleccionInicial(blusa), motivo: "talla_chica", productoId, ...extra });
const hoy = new Date();
const contexto: ContextoDeRevision = { compra: { comprobante: "B001-1", creadoEn: hoy.toISOString(), anulada: false }, ahora: hoy, sede: "Lima", cajaAbierta: true };

describe("filasDeLaTanda y totalesDeLaTanda — la cuenta de la tanda es la suma de sus filas", () => {
  it("dos prendas por dos: cada fila con su diferencia y la suma de las dos", () => {
    const filas = filasDeLaTanda(["i1", "i2"], venta, { i1: eleccion("pantalon"), i2: eleccion("casaca") }, porProducto);
    expect(filas.map((f) => f.totales.diferencia)).toEqual([30, 85]);
    const t = totalesDeLaTanda(filas);
    expect(t).toMatchObject({ diferencia: 115, valorNuevo: 259.8, pagado: 144.8 });
    expect(t.salidas.map((x) => x.variante.varianteId)).toEqual(["pantalon", "casaca"]);
  });

  it("dos prendas por una más cara (la cajera pone las dos en turnos y la otra va a Devoluciones): la fila que se lleva algo cuenta sola", () => {
    const filas = filasDeLaTanda(["i1"], venta, { i1: eleccion("casaca") }, porProducto);
    expect(totalesDeLaTanda(filas)).toMatchObject({ diferencia: 90, pagado: 69.9 });
  });

  it("una fila baja y otra sube: la suma lleva el signo", () => {
    const filas = filasDeLaTanda(["i1", "i2"], venta, { i1: eleccion("pantalon"), i2: eleccion("gorro") }, porProducto);
    expect(filas.map((f) => f.totales.diferencia)).toEqual([30, -54.9]);
    expect(totalesDeLaTanda(filas).diferencia).toBe(-24.9);
  });

  it("una prenda por varias dentro de la tanda: lo que se lleva por ella se suma en su fila", () => {
    const filas = filasDeLaTanda(
      ["i1", "i2"],
      venta,
      { i1: eleccion("pantalon", { extras: [{ id: "x", productoId: "gorro", talla: null, color: null, cantidad: 2 }] }), i2: eleccion("gorro") },
      porProducto,
    );
    expect(filas[0]!.totales.salidas.map((x) => [x.variante.varianteId, x.cantidad])).toEqual([
      ["pantalon", 1],
      ["gorro", 2],
    ]);
    expect(filas[0]!.totales.diferencia).toBe(70); // 99.90 + 2 × 20 − 69.90
  });

  it("el mismo modelo conserva el descuento de SU fila (ADR-0655): una blusa con S/ 10 por otra talla que cuesta lo mismo no cobra nada", () => {
    const filas = filasDeLaTanda(["i1"], venta, { i1: eleccion("blusa", { talla: "L" }) }, porProducto);
    expect(filas[0]!.totales.diferencia).toBe(0);
  });

  it("una fila sin selección o de otra boleta se descarta", () => {
    expect(filasDeLaTanda(["i1", "otra", "i2"], venta, { i1: eleccion("pantalon") }, porProducto)).toHaveLength(1);
  });
});

describe("paramsDeLaTanda — lo que recibe registrar_cambio_tanda", () => {
  it("una entrada por prenda que trae, con su motivo propio, su estado y lo que se lleva por ella", () => {
    const filas = filasDeLaTanda(
      ["i1", "i2"],
      venta,
      { i1: eleccion("pantalon"), i2: eleccion("casaca", { motivo: "defecto", condicionElegida: "no_vendible" }) },
      porProducto,
    );
    expect(paramsDeLaTanda(filas)).toEqual([
      { venta_item_id: "i1", cantidad: 1, condicion: "vendible", motivo: "talla_chica", salidas: [{ variante_id: "pantalon", cantidad: 1 }] },
      { venta_item_id: "i2", cantidad: 1, condicion: "no_vendible", motivo: "defecto", salidas: [{ variante_id: "casaca", cantidad: 1 }] },
    ]);
  });

  it("un motivo de defecto fuerza cuarentena en esa fila aunque se haya marcado impecable", () => {
    const filas = filasDeLaTanda(["i1"], venta, { i1: eleccion("pantalon", { motivo: "defecto", condicionElegida: "vendible" }) }, porProducto);
    expect(paramsDeLaTanda(filas)[0]).toMatchObject({ condicion: "no_vendible" });
  });
});

describe("filaCompleta y validarTanda — lo que frena a la tanda", () => {
  const sin = (m: Partial<Seleccion>) => filasDeLaTanda(["i1"], venta, { i1: eleccion("blusa", m) }, porProducto)[0]!;

  it("una fila con todo elegido está completa", () => {
    expect(filaCompleta(filasDeLaTanda(["i1"], venta, { i1: eleccion("pantalon") }, porProducto)[0]!, contexto)).toBe(true);
  });

  it("una fila sin motivo, o con la talla sin elegir, no lo está", () => {
    expect(filaCompleta(filasDeLaTanda(["i1"], venta, { i1: eleccion("pantalon", { motivo: null }) }, porProducto)[0]!, contexto)).toBe(false);
    expect(filaCompleta(sin({ talla: null }), contexto)).toBe(false);
  });

  it("dice qué prenda falta terminar y por qué", () => {
    const filas = filasDeLaTanda(["i1", "i2"], venta, { i1: eleccion("pantalon"), i2: eleccion("casaca", { motivo: null }) }, porProducto);
    const r = validarTanda(filas, { ...contexto, diferencia: 115, pagos: [{ metodo: "tarjeta", monto: 115 }] });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ clave: "prenda", estado: "pendiente", titulo: "Falta terminar falda" });
    expect(r[0]!.detalle).toMatch(/por qué la cambia/i);
  });

  it("la misma prenda en dos turnos sin piso para las dos se frena (la base lo rechazaría al mover el stock)", () => {
    // La casaca tiene 1 en el piso y las dos filas piden una.
    const filas = filasDeLaTanda(["i1", "i2"], venta, { i1: eleccion("casaca"), i2: eleccion("casaca") }, porProducto);
    const r = validarTanda(filas, { ...contexto, diferencia: 175, pagos: [{ metodo: "tarjeta", monto: 175 }] });
    expect(r.some((x) => x.clave === "stock" && x.estado === "alerta" && /Pides 2 de casaca/.test(x.titulo))).toBe(true);
  });

  it("con la caja cerrada, una diferencia en efectivo frena; con otro medio, no", () => {
    const filas = filasDeLaTanda(["i1", "i2"], venta, { i1: eleccion("pantalon"), i2: eleccion("gorro") }, porProducto);
    const cerrada = { ...contexto, cajaAbierta: false };
    expect(validarTanda(filas, { ...cerrada, diferencia: -24.9, pagos: [{ metodo: "efectivo", monto: 24.9 }] }).some((x) => x.clave === "caja")).toBe(true);
    expect(validarTanda(filas, { ...cerrada, diferencia: -24.9, pagos: [{ metodo: "yape", monto: 24.9 }] })).toEqual([]);
    // Con el neto en cero pero filas que suben y bajan, cada fila igual mueve el cajón: la base pide la caja abierta por fila.
    expect(validarTanda(filas, { ...cerrada, diferencia: 0, pagos: [{ metodo: "efectivo", monto: 0 }] }).some((x) => x.clave === "caja")).toBe(true);
    // Sin ninguna diferencia en ninguna fila (el mismo modelo en otra talla, sin diferencia) la caja cerrada no importa.
    const sinDiferencia = filasDeLaTanda(["i1"], venta, { i1: eleccion("blusa", { talla: "L" }) }, porProducto);
    expect(validarTanda(sinDiferencia, { ...cerrada, diferencia: 0, pagos: [{ metodo: "efectivo", monto: 0 }] })).toEqual([]);
    // Sin elegir el medio lo pide, también con el neto en cero si alguna fila mueve plata; sin nada que mover, no (ADR-0753).
    expect(validarTanda(filas, { ...cerrada, diferencia: -24.9, pagos: [] })).toEqual([{ clave: "medio", estado: "pendiente", titulo: "Falta elegir cómo se le devuelve" }]);
    expect(validarTanda(filas, { ...cerrada, diferencia: 0, pagos: [] })[0]?.titulo).toBe("Falta elegir con qué medio se mueve la plata");
    expect(validarTanda(sinDiferencia, { ...cerrada, diferencia: 0, pagos: [] })).toEqual([]);
  });

  it("una tanda sana no tiene nada que decir", () => {
    const filas = filasDeLaTanda(["i1", "i2"], venta, { i1: eleccion("pantalon"), i2: eleccion("gorro") }, porProducto);
    expect(validarTanda(filas, { ...contexto, diferencia: -24.9, pagos: [{ metodo: "tarjeta", monto: 24.9 }] })).toEqual([]);
  });

  it("las revisiones de una fila traen las de siempre (plazo, motivo, stock)", () => {
    const f = filasDeLaTanda(["i1"], venta, { i1: eleccion("pantalon") }, porProducto)[0]!;
    const claves = validacionesDeLaFila(f, { ...contexto, diferencia: 30, pagos: [{ metodo: "tarjeta", monto: 30 }] }).map((x) => x.clave);
    expect(claves).toEqual(expect.arrayContaining(["compra", "plazo", "prenda", "motivo", "stock"]));
  });
});

describe("marcadasPorDefecto y marcadasEnOrden — con una compra de varias prendas se parte cambiándolas todas", () => {
  const todas = [blusa, falda, linea("i3", "gorro", "gorro", 20)];

  it("por defecto quedan marcadas todas las que se pueden cambiar, en el orden de la boleta", () => {
    expect(marcadasPorDefecto(todas, () => true)).toEqual(["i1", "i2", "i3"]);
    expect(marcadasPorDefecto(todas, (l) => l.ventaItemId !== "i2")).toEqual(["i1", "i3"]);
  });

  it("el orden de los turnos es el de la boleta, no el del orden en que se marcaron", () => {
    expect(marcadasEnOrden(todas, ["i3", "i1"])).toEqual(["i1", "i3"]);
  });

  it("el tope es el de la base: 10 prendas", () => {
    expect(MAX_PRENDAS_TANDA).toBe(10);
    const muchas = Array.from({ length: 12 }, (_, i) => linea(`m${i}`, "gorro", "gorro", 20));
    expect(marcadasPorDefecto(muchas, () => true)).toHaveLength(10);
  });
});

describe("lasN, turnoTrasQuitar y el aviso «Esta compra tiene otra prenda»", () => {
  const todas = [blusa, falda, linea("i3", "gorro", "gorro", 20)];

  it("dice la cantidad como se habla", () => {
    expect([2, 3, 5, 7].map(lasN)).toEqual(["las dos", "las tres", "las cinco", "las 7"]);
  });

  it("al sacar una prenda, el turno sigue donde la persona estaba mirando", () => {
    expect(turnoTrasQuitar(["a", "b", "c"], 0, "a")).toBe(0); // se quitó la que miraba: queda la siguiente
    expect(turnoTrasQuitar(["a", "b", "c"], 2, "a")).toBe(1); // se quitó una anterior: la que miraba sube un lugar
    expect(turnoTrasQuitar(["a", "b", "c"], 2, "c")).toBe(1); // se quitó la última que miraba: queda la nueva última
    expect(turnoTrasQuitar(["a", "b"], 1, "b")).toBe(0);
    expect(turnoTrasQuitar(["a"], 0, "a")).toBe(0);
  });

  it("propone solo las que no están ya y se pueden cambiar", () => {
    expect(otrasQueSePuedenTraer(todas, ["i1"], () => true).map((l) => l.ventaItemId)).toEqual(["i2", "i3"]);
    expect(otrasQueSePuedenTraer(todas, ["i1"], (l) => l.ventaItemId !== "i2").map((l) => l.ventaItemId)).toEqual(["i3"]);
    expect(otrasQueSePuedenTraer(todas, ["i1", "i2", "i3"], () => true)).toEqual([]);
  });

  it("al aceptar «cambiar las dos», la que ya estaba queda primera aunque no sea la primera de la boleta", () => {
    expect(idsAlSumarOtras(todas, ["i2"], () => true)).toEqual(["i2", "i1", "i3"]);
  });
});

describe("una prenda que vuelve SIN reemplazo: traer dos y llevarse una más cara", () => {
  const sin = (extra: Partial<Seleccion> = {}): Seleccion => ({ ...eleccion("falda"), sinReemplazo: true, ...extra });

  it("su cuenta es menos lo que pagó, no tiene prendas que salen y la suma da la cuenta real del conjunto", () => {
    const filas = filasDeLaTanda(["i1", "i2"], venta, { i1: eleccion("casaca"), i2: sin() }, porProducto);
    expect(filas.map((f) => f.sinReemplazo)).toEqual([false, true]);
    expect(filas[1]!.totales).toMatchObject({ diferencia: -74.9, valorNuevo: 0, salidas: [] });
    // La casaca (159.90) contra lo que pagó por la blusa (69.90) es +90.00; la falda sin reemplazo, −74.90; suman lo que paga el cliente: 15.10.
    expect(filas.map((f) => f.totales.diferencia)).toEqual([90, -74.9]);
    expect(totalesDeLaTanda(filas)).toMatchObject({ diferencia: 15.1, valorNuevo: 159.9, pagado: 144.8 });
    expect(totalesDeLaTanda(filas).salidas.map((x) => x.variante.varianteId)).toEqual(["casaca"]);
  });

  it("con una sola prenda la marca se ignora: es un cambio de siempre", () => {
    const filas = filasDeLaTanda(["i2"], venta, { i2: sin() }, porProducto);
    expect(filas[0]!.sinReemplazo).toBe(false);
  });

  it("la base recibe la prenda sin reemplazo con cero prendas que salen", () => {
    const filas = filasDeLaTanda(["i1", "i2"], venta, { i1: eleccion("casaca"), i2: sin({ motivo: "otro_color" }) }, porProducto);
    expect(paramsDeLaTanda(filas)).toEqual([
      { venta_item_id: "i1", cantidad: 1, condicion: "vendible", motivo: "talla_chica", salidas: [{ variante_id: "casaca", cantidad: 1 }] },
      { venta_item_id: "i2", cantidad: 1, condicion: "vendible", motivo: "otro_color", salidas: [] },
    ]);
  });

  it("su revisión no pide talla ni color: dice que su valor se resta, y sigue pidiendo el motivo", () => {
    const [, fila] = filasDeLaTanda(["i1", "i2"], venta, { i1: eleccion("casaca"), i2: sin() }, porProducto);
    const r = validacionesDeLaFila(fila!, { ...contexto, diferencia: 0, pagos: [{ metodo: "efectivo", monto: 0 }] });
    expect(r.find((v) => v.clave === "stock")).toMatchObject({ estado: "ok", titulo: "Su valor se resta de la cuenta" });
    expect(filaCompleta(fila!, contexto)).toBe(true);
    const [, sinMotivo] = filasDeLaTanda(["i1", "i2"], venta, { i1: eleccion("casaca"), i2: sin({ motivo: null }) }, porProducto);
    expect(filaCompleta(sinMotivo!, contexto)).toBe(false);
  });

  it("si nadie se lleva nada, la tanda no es un cambio: se frena y dice por qué", () => {
    const filas = filasDeLaTanda(["i1", "i2"], venta, { i1: sin({ productoId: "blusa" }), i2: sin() }, porProducto);
    const r = validarTanda(filas, { ...contexto, diferencia: -144.8, pagos: [{ metodo: "tarjeta", monto: 144.8 }] });
    expect(r[0]).toMatchObject({ clave: "prenda", estado: "alerta", titulo: "Alguna prenda tiene que llevarse algo" });
  });

  it("una tanda sana con una prenda sin reemplazo no tiene nada que decir", () => {
    const filas = filasDeLaTanda(["i1", "i2"], venta, { i1: eleccion("casaca"), i2: sin() }, porProducto);
    expect(validarTanda(filas, { ...contexto, diferencia: 15.1, pagos: [{ metodo: "tarjeta", monto: 15.1 }] })).toEqual([]);
  });

  it("solo se puede marcar si otra prenda se lleva algo; quitar la marca siempre se puede", () => {
    const dos = { i1: eleccion("casaca"), i2: sin() };
    expect(puedeVolverSinReemplazo(["i1", "i2"], { i1: eleccion("casaca"), i2: eleccion("falda") }, "i2")).toBe(true);
    // La otra ya vuelve sin reemplazo: marcar esta dejaría a nadie llevándose nada.
    expect(puedeVolverSinReemplazo(["i1", "i2"], { i1: sin(), i2: eleccion("falda") }, "i2")).toBe(false);
    expect(puedeVolverSinReemplazo(["i1", "i2"], dos, "i2")).toBe(true);
    // Con una sola prenda no hay tanda.
    expect(puedeVolverSinReemplazo(["i1"], { i1: eleccion("casaca") }, "i1")).toBe(false);
  });
});

describe("«No se lleva otra por esta» se toca con el dedo (/chaos 2026-12-16)", () => {
  // Medía 24 px de alto a 375 px. Con `area-dedo` su área llega a 44 en una pantalla táctil sin cambiar el dibujo (ADR-0611, mejora 5).
  it("su etiqueta lleva el área de 44 px", () => {
    const fuente = readFileSync(join(__dirname, "../components/CambioReemplazo.tsx"), "utf8");
    expect(fuente).toMatch(/<label data-guia="cambios\.sin-reemplazo" className="area-dedo /);
  });
});
