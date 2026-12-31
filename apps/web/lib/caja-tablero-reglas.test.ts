import { describe, expect, it } from "vitest";
import {
  aperturaDicha,
  claseDeManual,
  CLASES_MOVIMIENTO,
  cierresPorDia,
  cobradoDelTurno,
  notaDeRedondeo,
  cuadreDe,
  elegirMetodo,
  elegirVista,
  esFiltroMovimientos,
  FILTRO_MOV_INICIAL,
  horaEnElTurno,
  metodosDelTurno,
  modoCierresPredeterminado,
  opcionesDeVista,
  pasaFiltroMov,
  pasaFiltroMovimiento,
  piezasDelCajon,
  resumenCuadres,
  sonLasPredeterminadas,
  tarjetasElegidas,
  tituloDeVenta,
  tituloPosventa,
  tituloTurnoLargo,
  ventaDelTurno,
  type ClaseMovimiento,
} from "./caja-tablero-reglas";

describe("cobradoDelTurno", () => {
  it("deja el adelanto de separaciones fuera de lo cobrado hoy y junta Yape con Plin", () => {
    const r = cobradoDelTurno({ efectivo: 185, tarjeta: 120, yape: 50, plin: 18, anticipo: 30 });
    expect(r.total).toBe(373);
    expect(r.anticipo).toBe(30);
    expect(r.metodos).toEqual([
      { clave: "efectivo", texto: "Efectivo", monto: 185 },
      { clave: "tarjeta", texto: "Tarjeta", monto: 120 },
      { clave: "yape", texto: "Yape / Plin", monto: 68 },
    ]);
  });

  it("sin ventas no inventa métodos", () => {
    expect(cobradoDelTurno({})).toEqual({ total: 0, anticipo: 0, metodos: [] });
  });

  it("un método desconocido cae en «Otro»", () => {
    expect(cobradoDelTurno({ credito: 10 }).metodos).toEqual([{ clave: "otro", texto: "Otro", monto: 10 }]);
    // El QR es un medio real del mostrador (`venta_pagos_metodo_check`): se llama «QR», nunca «Otro».
    expect(cobradoDelTurno({ qr: 937.21, credito: 10 }).metodos).toEqual([
      { clave: "qr", texto: "QR", monto: 937.21 },
      { clave: "otro", texto: "Otro", monto: 10 },
    ]);
  });

  it("el redondeo del efectivo (ADR-0311) no es una forma de pago: ni suma a lo cobrado ni cae en «Otro»", () => {
    const r = cobradoDelTurno({ efectivo: 79.8, tarjeta: 120, redondeo: 0.08 });
    expect(r.total).toBe(199.8);
    expect(r.metodos.map((m) => m.clave)).toEqual(["efectivo", "tarjeta"]);
    expect(cobradoDelTurno({ redondeo: 0.08 })).toEqual({ total: 0, anticipo: 0, metodos: [] });
  });
});

describe("notaDeRedondeo", () => {
  const soles = (n: number) => `S/\u00a0${n.toFixed(2)}`;
  it("con redondeo, lo dice aparte y avisa que no suma a lo cobrado", () => {
    const nota = notaDeRedondeo(0.08, soles);
    expect(nota).toContain("S/\u00a00.08");
    expect(nota).toContain("de redondeo en efectivo");
    expect(nota).toContain("múltiplo de S/\u00a00.10, hacia abajo");
    expect(nota).toContain("no suma a lo cobrado");
  });
  it("sin redondeo (o con una base anterior que no lo manda) no hay nota", () => {
    expect(notaDeRedondeo(0, soles)).toBeNull();
    expect(notaDeRedondeo(NaN, soles)).toBeNull();
  });
});

describe("piezasDelCajon", () => {
  const base = { ventasEfectivo: 185, ingresos: 0, egresos: 25, reembolsosEfectivo: 0, cambiosEfectivo: 0 };
  it("muestra siempre apertura, ventas, entradas y salidas", () => {
    expect(piezasDelCajon(300, base).map((p) => p.etiqueta)).toEqual(["Apertura", "Ventas en efectivo", "Entradas", "Salidas"]);
  });
  it("suma devoluciones y cambios solo si hubo, con su signo", () => {
    const p = piezasDelCajon(300, { ...base, reembolsosEfectivo: 40, cambiosEfectivo: -10 });
    expect(p.slice(4)).toEqual([
      { etiqueta: "Devoluciones", monto: 40, signo: "−" },
      { etiqueta: "Cambios", monto: 10, signo: "−" },
    ]);
  });
});

describe("pasaFiltroMovimiento", () => {
  const ventaEf = { clase: "venta" as const, efectivo: true };
  const ventaYape = { clase: "venta" as const, efectivo: false };
  const gasto = { clase: "gasto" as const, efectivo: true };
  const entrada = { clase: "entrada" as const, efectivo: true };
  const retiro = { clase: "salida" as const, efectivo: true };
  const devolucionEf = { clase: "devolucion" as const, efectivo: true };
  const devolucionYape = { clase: "devolucion" as const, efectivo: false };
  const cambioParejo = { clase: "cambio" as const, efectivo: false };
  const todos = [ventaEf, ventaYape, gasto, entrada, retiro, devolucionEf, devolucionYape, cambioParejo];

  it("cada clase deja solo lo suyo: «Gastos» trae los gastos y nada más", () => {
    expect(todos.filter((e) => pasaFiltroMovimiento(e, "gasto"))).toEqual([gasto]);
    expect(todos.filter((e) => pasaFiltroMovimiento(e, "venta"))).toEqual([ventaEf, ventaYape]);
    expect(todos.filter((e) => pasaFiltroMovimiento(e, "salida"))).toEqual([retiro]);
    expect(todos.filter((e) => pasaFiltroMovimiento(e, "devolucion"))).toEqual([devolucionEf, devolucionYape]);
  });
  it("las clases suman «Todo» sin repetir ni dejar fuera a nadie", () => {
    const porClase = CLASES_MOVIMIENTO.flatMap(({ clase }) => todos.filter((e) => pasaFiltroMovimiento(e, clase)));
    expect(porClase).toHaveLength(todos.length);
    expect(new Set(porClase)).toEqual(new Set(todos));
    expect(todos.filter((e) => pasaFiltroMovimiento(e, "todo"))).toEqual(todos);
  });
  it("«Mueve el cajón» trae todo lo que tocó el efectivo, de cualquier clase", () => {
    expect(todos.filter((e) => pasaFiltroMovimiento(e, "cajon"))).toEqual([ventaEf, gasto, entrada, retiro, devolucionEf]);
  });
});

describe("claseDeManual", () => {
  it("una entrada es entrada; una salida es gasto si la registró Gastos, y salida si no", () => {
    expect(claseDeManual("ingreso", false)).toBe("entrada");
    expect(claseDeManual("egreso", true)).toBe("gasto");
    expect(claseDeManual("egreso", false)).toBe("salida");
  });
});

describe("opcionesDeVista", () => {
  const e = (clase: ClaseMovimiento, efectivo = true) => ({ clase, efectivo });
  const turno = [e("venta"), e("venta", false), e("venta"), e("gasto"), e("gasto"), e("devolucion", false)];

  it("«Todo» con el total, «Mueve el cajón» a la vista bajo «Para cuadrar» y cada clase que hubo con su cantidad", () => {
    expect(opcionesDeVista(turno)).toEqual([
      { valor: "todo", texto: "Todo", cantidad: 6 },
      { valor: "cajon", texto: "Mueve el cajón", cantidad: 4, apartado: "Para cuadrar" },
      { valor: "venta", texto: "Ventas", cantidad: 3, apartado: "Por tipo" },
      { valor: "gasto", texto: "Gastos", cantidad: 2, apartado: "Por tipo" },
      { valor: "devolucion", texto: "Devoluciones", cantidad: 1, apartado: "Por tipo" },
    ]);
  });
  it("una clase sin nada no sale, salvo que sea la elegida (la píldora nunca queda sin nombre)", () => {
    expect(opcionesDeVista(turno).some((o) => o.valor === "entrada")).toBe(false);
    expect(opcionesDeVista(turno, "entrada").find((o) => o.valor === "entrada")).toEqual({ valor: "entrada", texto: "Entradas", cantidad: 0, apartado: "Por tipo" });
  });
  it("sin movimientos queda solo «Todo», en cero", () => {
    expect(opcionesDeVista([])).toEqual([{ valor: "todo", texto: "Todo", cantidad: 0 }]);
  });
  it("lo que no es una vista conocida no se acepta (el «ventas» de antes tampoco)", () => {
    expect(esFiltroMovimientos("gasto")).toBe(true);
    expect(esFiltroMovimientos("cajon")).toBe(true);
    expect(esFiltroMovimientos("ventas")).toBe(false);
    expect(esFiltroMovimientos(undefined)).toBe(false);
  });
});

describe("tituloPosventa", () => {
  it("dice qué fue y por dónde pasó la plata, sin punto medio", () => {
    expect(tituloPosventa({ tipo: "devolucion", monto: -59.9, metodo: "efectivo" })).toBe("Devolución en efectivo");
    expect(tituloPosventa({ tipo: "devolucion", monto: -20, metodo: "yape" })).toBe("Devolución en Yape");
    expect(tituloPosventa({ tipo: "devolucion", monto: 0, metodo: null })).toBe("Devolución sin reembolso");
    expect(tituloPosventa({ tipo: "cambio", monto: 10, metodo: "qr" })).toBe("Cambio con diferencia en QR");
    expect(tituloPosventa({ tipo: "cambio", monto: 0, metodo: null })).toBe("Cambio sin diferencia");
  });
});

describe("ventaDelTurno", () => {
  const nombres = new Map([["asesora", "Keyla Ramos"], ["caja", "Felipe Alvarez"]]);
  const nombreDe = (id: string) => nombres.get(id) ?? null;
  const fila = {
    id: "v1",
    // 01:13 UTC del 21 = 20:13 del 20 en Lima.
    created_at: "2026-12-21T01:13:00+00:00",
    asesora_id: "asesora",
    usuario_id: "caja",
    venta_pagos: [{ metodo: "yape" }, { metodo: "efectivo" }, { metodo: "yape" }],
    venta_items: [{ subtotal: 59.9 }, { subtotal: "29.95" }, { subtotal: 0.05 }],
  };

  it("se lee como la escribía fn_ventas_del_dia: hora de Lima, medios sin repetir en orden, total de sus ítems", () => {
    expect(ventaDelTurno(fila, nombreDe)).toEqual({
      ventaId: "v1",
      instante: "2026-12-21T01:13:00+00:00",
      hora: "20:13",
      vendedor: "Keyla Ramos",
      metodosPago: "efectivo + yape",
      total: 89.9,
    });
  });
  it("sin quien atendió, vende quien cobró; sin pagos ni ítems, sin medio y en cero", () => {
    expect(ventaDelTurno({ ...fila, asesora_id: null }, nombreDe).vendedor).toBe("Felipe Alvarez");
    expect(ventaDelTurno({ ...fila, asesora_id: null, usuario_id: null }, nombreDe).vendedor).toBeNull();
    const vacia = ventaDelTurno({ ...fila, venta_pagos: null, venta_items: [] }, nombreDe);
    expect(vacia.metodosPago).toBeNull();
    expect(vacia.total).toBe(0);
  });
});

describe("horaEnElTurno", () => {
  it("hoy, la hora sola; ayer, «Ayer» delante; antes, el día", () => {
    expect(horaEnElTurno("2026-12-21T15:04:00Z", "2026-12-21")).toBe("10:04 a. m.");
    expect(horaEnElTurno("2026-12-21T01:14:00+00:00", "2026-12-21")).toBe("Ayer 8:14 p. m.");
    expect(horaEnElTurno("2026-10-20T01:14:00+00:00", "2026-12-21")).toBe("19/10 8:14 p. m.");
  });
  it("el corte es la medianoche de Lima, no la de UTC", () => {
    // 04:59 UTC del 22 todavía son las 23:59 del 21 en Lima.
    expect(horaEnElTurno("2026-12-22T04:59:00Z", "2026-12-21")).toBe("11:59 p. m.");
    expect(horaEnElTurno("2026-12-21T05:00:00Z", "2026-12-21")).toBe("12:00 a. m.");
  });
});

describe("aperturaDicha y tituloTurnoLargo", () => {
  const hoy = "2026-12-30";
  it("dice de qué día viene la caja", () => {
    expect(aperturaDicha("2026-12-30T14:48:00Z", hoy)).toBe("9:48 a. m.");
    expect(aperturaDicha("2026-12-29T14:48:00Z", hoy)).toBe("ayer 9:48 a. m.");
    expect(aperturaDicha("2026-12-27T14:48:00Z", hoy)).toBe("el 27/12 a las 9:48 a. m.");
    expect(tituloTurnoLargo("2026-12-29T14:48:00Z", hoy)).toBe("Esta caja quedó abierta desde ayer");
    expect(tituloTurnoLargo("2026-12-27T14:48:00Z", hoy)).toBe("Esta caja quedó abierta desde el 27/12");
  });
});

describe("tituloDeVenta", () => {
  it("una frase con el medio, sin «·» ni «+»", () => {
    expect(tituloDeVenta("efectivo")).toBe("Venta en efectivo");
    expect(tituloDeVenta("tarjeta")).toBe("Venta con tarjeta");
    expect(tituloDeVenta("yape")).toBe("Venta con Yape");
    expect(tituloDeVenta("qr")).toBe("Venta con QR");
    expect(tituloDeVenta("efectivo + yape")).toBe("Venta con efectivo y Yape");
    expect(tituloDeVenta("efectivo + plin + tarjeta")).toBe("Venta con efectivo, Plin y tarjeta");
  });
  it("el redondeo no es un medio, el adelanto sí se dice, y sin medio es una venta a secas", () => {
    expect(tituloDeVenta("efectivo + redondeo")).toBe("Venta en efectivo");
    expect(tituloDeVenta("anticipo + tarjeta")).toBe("Venta con adelanto y tarjeta");
    expect(tituloDeVenta(null)).toBe("Venta");
  });
});

describe("filtro por medio de pago", () => {
  const venta = (metodos: ("efectivo" | "tarjeta" | "yape" | "transferencia" | "otro")[]) => ({ clase: "venta" as const, efectivo: metodos.includes("efectivo"), metodos });
  const ef = venta(["efectivo"]);
  const tar = venta(["tarjeta"]);
  const yape = venta(["yape"]);
  const mixta = venta(["efectivo", "yape"]);
  const ingreso = { clase: "entrada" as const, efectivo: true };
  const todos = [ef, tar, yape, mixta, ingreso];

  it("elegir un medio lleva a «Ventas»: nunca queda «Gastos + Tarjeta»", () => {
    expect(elegirMetodo({ vista: "gasto", metodo: null }, "tarjeta")).toEqual({ vista: "venta", metodo: "tarjeta" });
    expect(elegirMetodo({ vista: "cajon", metodo: null }, "tarjeta")).toEqual({ vista: "venta", metodo: "tarjeta" });
    expect(elegirMetodo(FILTRO_MOV_INICIAL, "yape")).toEqual({ vista: "venta", metodo: "yape" });
  });
  it("«Todos los medios» suelta el medio sin mover la vista; otro medio lo reemplaza y el mismo se queda", () => {
    expect(elegirMetodo({ vista: "venta", metodo: "yape" }, null)).toEqual({ vista: "venta", metodo: null });
    expect(elegirMetodo({ vista: "cajon", metodo: null }, null)).toEqual({ vista: "cajon", metodo: null });
    expect(elegirMetodo({ vista: "venta", metodo: "yape" }, "yape")).toEqual({ vista: "venta", metodo: "yape" });
    expect(elegirMetodo({ vista: "venta", metodo: "yape" }, "tarjeta")).toEqual({ vista: "venta", metodo: "tarjeta" });
  });
  it("elegir cualquier vista suelta el medio", () => {
    expect(elegirVista("todo")).toEqual({ vista: "todo", metodo: null });
    expect(elegirVista("gasto")).toEqual({ vista: "gasto", metodo: null });
  });
  it("filtra las ventas por medio; la de pago mixto sale en cada uno de sus medios; los movimientos manuales no", () => {
    const con = (m: "efectivo" | "tarjeta" | "yape") => todos.filter((e) => pasaFiltroMov(e, { vista: "venta", metodo: m }));
    expect(con("yape")).toEqual([yape, mixta]);
    expect(con("efectivo")).toEqual([ef, mixta]);
    expect(con("tarjeta")).toEqual([tar]);
  });
  it("sin medio elegido manda solo la vista", () => {
    expect(todos.filter((e) => pasaFiltroMov(e, FILTRO_MOV_INICIAL))).toEqual(todos);
    expect(todos.filter((e) => pasaFiltroMov(e, { vista: "cajon", metodo: null }))).toEqual([ef, mixta, ingreso]);
  });
  it("una venta sin medio conocido no sale al filtrar por uno, ni cuenta en la lista de medios", () => {
    const sinDato = { clase: "venta" as const, efectivo: false };
    expect(pasaFiltroMov(sinDato, { vista: "venta", metodo: "efectivo" })).toBe(false);
    expect(metodosDelTurno([sinDato])).toEqual([]);
  });
  it("lista solo los medios usados en el turno, en el orden de siempre, con cuántas ventas tuvo cada uno", () => {
    expect(metodosDelTurno(todos)).toEqual([
      { clave: "efectivo", ventas: 2 },
      { clave: "tarjeta", ventas: 1 },
      { clave: "yape", ventas: 2 },
    ]);
    expect(metodosDelTurno([ingreso])).toEqual([]);
  });
});

describe("cuadreDe", () => {
  it("cuadra por debajo de un céntimo", () => expect(cuadreDe(0.004).clave).toBe("ok"));
  it("hasta S/ 5 es ámbar, más es rojo, y dice si faltó o sobró", () => {
    expect(cuadreDe(-2)).toEqual({ clave: "poco", texto: "Faltó S/\u00a02.00", diferencia: -2 });
    expect(cuadreDe(12)).toEqual({ clave: "mal", texto: "Sobró S/\u00a012.00", diferencia: 12 });
  });
});

describe("resumenCuadres", () => {
  it("cuenta los que cuadraron y guarda el peor", () => {
    const r = resumenCuadres([
      { diferencia: 0, cerradaEn: "a", cerradaPorNombre: "Ana" },
      { diferencia: -2, cerradaEn: "b", cerradaPorNombre: "Ana" },
      { diferencia: -12, cerradaEn: "c", cerradaPorNombre: "Lucía" },
    ]);
    expect(r.cuadraron).toBe(1);
    expect(r.total).toBe(3);
    expect(r.peor).toEqual({ diferencia: -12, cerradaEn: "c", quien: "Lucía" });
  });
});

describe("cierresPorDia", () => {
  it("junta dos cierres del mismo día y manda el peor cuadre", () => {
    const d = cierresPorDia([
      { dia: "2026-09-22", montoCierreSistema: 300, diferencia: 0 },
      { dia: "2026-09-22", montoCierreSistema: 200, diferencia: -12 },
      { dia: "2026-09-21", montoCierreSistema: 100, diferencia: 0 },
    ]);
    expect(d.map((x) => x.dia)).toEqual(["2026-09-21", "2026-09-22"]);
    expect(d[1]!.esperado).toBe(500);
    expect(d[1]!.peor.clave).toBe("mal");
  });
});

describe("predeterminados", () => {
  it("el líder ve el semáforo y la colaboradora el último cierre", () => {
    expect(modoCierresPredeterminado(true)).toBe("semaforo");
    expect(modoCierresPredeterminado(false)).toBe("ultimo");
  });
  it("sin nada guardado trae Pendientes y Apartados, si la cuenta los tiene", () => {
    expect(tarjetasElegidas(null, ["pendientes", "apartados", "gastos"])).toEqual(["pendientes", "apartados"]);
    expect(tarjetasElegidas(undefined, ["pendientes", "gastos"])).toEqual(["pendientes"]);
  });
  it("lo guardado se limpia: nada desconocido ni fuera de lo disponible", () => {
    expect(tarjetasElegidas(["gastos", "x", "posventa"], ["pendientes", "gastos"])).toEqual(["gastos"]);
  });
  it("reconoce cuándo la elección es la predeterminada", () => {
    expect(sonLasPredeterminadas(["pendientes", "apartados"], ["pendientes", "apartados", "gastos"])).toBe(true);
    expect(sonLasPredeterminadas(["pendientes"], ["pendientes", "apartados"])).toBe(false);
  });
});
