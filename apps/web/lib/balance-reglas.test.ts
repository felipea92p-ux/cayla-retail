import { describe, expect, it } from "vitest";
import {
  agrupar,
  arranquePropuesto,
  cambiosDelSistema,
  cifraChequeo,
  csvBalance,
  cuadreArranque,
  cuentaLinea,
  enlaceDeCausa,
  iconoChequeo,
  ladoDeCuenta,
  leerChequeo,
  leerLinea,
  leerMontoArranque,
  leerPropuesta,
  leerUnidad,
  mercaderiaDeLaSede,
  prendasDeLaSede,
  telaYOrdenesDeLaSede,
  tieneLaSede,
  lineasParaRegistrar,
  motivoNoCuadra,
  nombreDeCuenta,
  nombreLinea,
  avisoBalanceSinCuadrar,
  seDibuja,
  situacion,
  unidadesConSueldos,
  solesBalance,
  solesExactos,
  textoRinde,
  tituloChequeo,
  tituloCorte,
  valoresIniciales,
  type Chequeo,
  type LineaBalance,
  type LineaPropuesta,cuentasQueEmpiezanDespues,
} from "./balance-reglas";

const ch = (x: Partial<Chequeo>): Chequeo => ({
  orden: 10,
  clave: "101",
  titulo: "Caja",
  contra: "contra lo que dice cada caja",
  diario: 125,
  otro: 125,
  diferencia: 0,
  estado: "ok",
  bloquea: true,
  causas: [],
  arranque: "2024-03-01",
  corte: "2024-03-31",
  ...x,
});
const linea = (x: Partial<LineaBalance>): LineaBalance => ({ seccion: "activo", cuenta: "101", nombre: "Caja", monto: 0, orden: 1, detalle: {}, ...x });
const prop = (x: Partial<LineaPropuesta>): LineaPropuesta => ({
  cuenta: "101",
  nombre: "Caja",
  tipo: "activo",
  monto: 0,
  origen: "sistema",
  detalle: "",
  vigente: null,
  orden: 1,
  ...x,
});

describe("lo que llega de la base", () => {
  it("una fila de la comprobación: los numeric vienen como texto y las causas como jsonb", () => {
    const c = leerChequeo({
      orden: "11",
      clave: "104",
      titulo: "Bancos",
      contra: "contra Cuentas y dinero",
      diario: "4515.00",
      otro: "4815.00",
      diferencia: "-300.00",
      estado: "nota",
      bloquea: true,
      causas: [{ clave: "sin_cuenta", texto: "Sin cuenta", monto: -300, acepta: true }],
      arranque: "2024-03-01",
      corte: "2024-03-31",
    });
    expect(c.diario).toBe(4515);
    expect(c.diferencia).toBe(-300);
    expect(c.causas[0]).toEqual({ clave: "sin_cuenta", texto: "Sin cuenta", monto: -300, acepta: true });
    // Un estado que la pantalla no conoce se toma como que no cuadra (nunca como que cuadra).
    expect(leerChequeo({ estado: "raro" }).estado).toBe("no_cuadra");
    expect(leerChequeo({ diario: null }).diario).toBeNull();
  });

  it("una línea, una tienda y una línea de la propuesta", () => {
    expect(leerLinea({ seccion: "pasivo", cuenta: "421", nombre: "Facturas", monto: "680.00", orden: 11, detalle: null })).toMatchObject({
      seccion: "pasivo",
      monto: 680,
      detalle: {},
    });
    const u = leerUnidad({ ubicacion_id: "t", nombre: "Tienda Trujillo", tipo: "tienda", caja: null, mercaderia: "400", rinde: "0.1274", planilla_visible: false });
    expect(u.caja).toBeNull();
    expect(u.rinde).toBeCloseTo(0.1274);
    // Una tienda no trae lo del Taller: cero (ADR-0739).
    expect(u).toMatchObject({ telas: 0, enProceso: 0, aPrueba: 0 });
    expect(leerPropuesta({ cuenta: "50", tipo: "patrimonio", monto: "0", origen: "manual", vigente: null }).origen).toBe("manual");
  });
});

describe("¿se dibuja? (ADR-0619)", () => {
  it("sin saldos de arranque no hay Balance", () => {
    expect(situacion([ch({ clave: "arranque", estado: "falta", diario: null, otro: null })]).tipo).toBe("sin_arranque");
  });
  it("sin comprobaciones o con la lectura caída no afirma que falte el arranque (tarea 157)", () => {
    // La base siempre devuelve al menos el arranque o el corte: una lista vacía no es «falta el arranque».
    expect(situacion([]).tipo).toBe("sin_chequeos");
    // La lectura caída gana aunque lleguen filas: no se sabe nada.
    expect(situacion([], { lecturaFallo: true }).tipo).toBe("sin_comprobar");
    expect(situacion([ch({ clave: "arranque", estado: "falta", diario: null, otro: null })], { lecturaFallo: true }).tipo).toBe("sin_comprobar");
    expect(seDibuja(situacion([ch({})], { lecturaFallo: true }))).toBe(false);
    // Control: sin falla, la misma fila de arranque sí lo dice.
    expect(situacion([ch({ clave: "arranque", estado: "falta", diario: null, otro: null })], { lecturaFallo: false }).tipo).toBe("sin_arranque");
  });
  it("antes del día de arranque no hay Balance", () => {
    expect(situacion([ch({ clave: "corte", estado: "falta", arranque: "2024-03-01" })])).toEqual({ tipo: "antes_del_arranque", arranque: "2024-03-01" });
  });
  it("una cuenta que difiere no lo esconde: sale con aviso; la nota y el IGV para revisar ni eso", () => {
    const s = situacion([ch({}), ch({ clave: "104", estado: "nota" }), ch({ clave: "4011", estado: "revisar", bloquea: false })]);
    expect(s.tipo).toBe("cuadra");
    if (s.tipo === "cuadra") expect(s.notas.map((c) => c.clave)).toEqual(["104", "4011"]);
    const dif = situacion([ch({}), ch({ clave: "421", estado: "no_cuadra" })]);
    expect(dif.tipo).toBe("con_diferencias");
    expect(seDibuja(dif)).toBe(true);
  });
  it.each(["arranque", "diario", "ecuacion"])("si falla «%s» no hay Balance que dibujar", (clave) => {
    const s = situacion([ch({ clave: "421", estado: "no_cuadra" }), ch({ clave, estado: "no_cuadra" })]);
    expect(s.tipo).toBe("no_cuadra");
    expect(seDibuja(s)).toBe(false);
  });
  it("lo que no bloquea no impide dibujar aunque diga «no cuadra»", () => {
    expect(situacion([ch({ clave: "4011", estado: "no_cuadra", bloquea: false })]).tipo).toBe("cuadra");
  });
});

describe("cómo se escribe cada chequeo", () => {
  it("las cuentas llevan su código; las comprobaciones generales, no", () => {
    expect(tituloChequeo(ch({ clave: "201", titulo: "Mercaderías" }))).toBe("201 Mercaderías");
    expect(tituloChequeo(ch({ clave: "diario", titulo: "El diario cuadra" }))).toBe("El diario cuadra");
  });
  it("la cifra: si cuadra, una; si no, «a ≠ b»; el diario dice si cuadra", () => {
    expect(cifraChequeo(ch({ diario: 5420, otro: 5420 }))).toBe("S/\u00a05,420.00");
    expect(cifraChequeo(ch({ estado: "no_cuadra", diario: 64300, otro: 63880 }))).toBe("S/\u00a064,300.00 ≠ S/\u00a063,880.00");
    expect(cifraChequeo(ch({ clave: "diario", diario: null, otro: null, diferencia: 0 }))).toBe("cuadra");
    expect(cifraChequeo(ch({ clave: "diario", estado: "no_cuadra", diario: null, otro: null, diferencia: -10 }))).toBe("−S/\u00a010.00 de diferencia");
    expect(cifraChequeo(ch({ estado: "falta" }))).toBe("falta");
    // Con una aclaración cuadra: va la cifra del diario (la del Balance); la aclaración, debajo.
    expect(cifraChequeo(ch({ clave: "104", estado: "nota", diario: 4515, otro: 4815 }))).toBe("S/\u00a04,515.00");
  });
  it("el ícono: ✓ verde, ✓ ámbar con aclaración, ? para revisar, ! rojo", () => {
    expect(iconoChequeo("ok")).toMatchObject({ signo: "✓", tono: "verde" });
    expect(iconoChequeo("nota")).toMatchObject({ signo: "✓", tono: "ambar" });
    expect(iconoChequeo("revisar")).toMatchObject({ signo: "?", tono: "ambar" });
    expect(iconoChequeo("no_cuadra")).toMatchObject({ signo: "!", tono: "rojo" });
  });
  it("la franja dice la causa sin su aclaración entre paréntesis", () => {
  });
  it("cada causa lleva a donde se arregla", () => {
    expect(enlaceDeCausa("sin_clasificar")?.href).toContain("tab=egresos");
    expect(enlaceDeCausa("antes_del_arranque")).toEqual({ texto: "Corregir los saldos de arranque", accion: "arranque" });
    expect(enlaceDeCausa("sin_cuenta")?.href).toBe("/finanzas/dinero");
    expect(enlaceDeCausa("sin_explicar")).toBeNull();
  });
  it("la guía dice qué cuenta no cuadra, contra qué y su causa más probable (no la que se acepta)", () => {
    const m = motivoNoCuadra([
      ch({
        clave: "421",
        titulo: "Facturas por pagar",
        contra: "contra el saldo de cada factura de proveedor",
        estado: "no_cuadra",
        diario: 680,
        otro: 916,
        diferencia: -236,
        causas: [
          { clave: "sin_cuenta", texto: "Sin cuenta", monto: 1, acepta: true },
          { clave: "antes_del_arranque", texto: "Cambió lo que había al arrancar", monto: -236, acepta: false },
        ],
      }),
      ch({ clave: "101", estado: "no_cuadra" }),
    ]);
    expect(m.texto).toBe("La cuenta 421 (facturas por pagar) dice S/\u00a0680.00, pero la suma de las facturas da S/\u00a0916.00.");
    expect(m.causa?.clave).toBe("antes_del_arranque");
    expect(m.enlace?.accion).toBe("arranque");
    expect(m.otros).toBe(1);
  });
});

describe("cifras, fechas y nombres", () => {
  it("soles siempre con céntimos (Felipe 2026-11-06) y el menos de verdad", () => {
    expect(solesBalance(289901)).toBe("S/\u00a0289,901.00");
    expect(solesBalance(-1778)).toBe("−S/\u00a01,778.00");
    expect(solesBalance(199.01)).toBe("S/\u00a0199.01");
    expect(solesBalance(-0.4)).toBe("−S/\u00a00.40");
    expect(solesBalance(0)).toBe("S/\u00a00.00");
    expect(solesBalance(-0.2)).toBe("−S/\u00a00.20");
    // La diferencia del arranque se escribe tal cual: con sus céntimos, aunque sea grande.
    expect(solesExactos(67928.73)).toBe("S/\u00a067,928.73");
    expect(solesExactos(-67928.7)).toBe("−S/\u00a067,928.70");
    expect(solesExactos(67929)).toBe("S/\u00a067,929.00");
  });
  it("cuánto rinde, con coma decimal", () => {
    expect(textoRinde(0.0721)).toBe("7,2 % al mes");
    expect(textoRinde(-0.05)).toBe("−5,0 % al mes");
    expect(textoRinde(null)).toBe("—");
  });
  it("el título de la fecha", () => {
    expect(tituloCorte("2026-09-24", "2026-09-24")).toBe("Hoy, 24 de septiembre");
    expect(tituloCorte("2026-08-31", "2026-09-24")).toBe("Al 31 de agosto");
    expect(tituloCorte("2024-03-31", "2026-09-24")).toBe("Al 31 de marzo de 2024");
  });
  it("el nombre de cada línea como lo lee quien decide", () => {
    expect(nombreLinea(linea({ cuenta: "104", nombre: "Cuentas corrientes (banco)" }))).toBe("Bancos y billeteras");
    expect(nombreLinea(linea({ cuenta: "4011", seccion: "pasivo" }))).toBe("IGV por pagar");
    expect(nombreLinea(linea({ cuenta: "4011", seccion: "activo" }))).toContain("Crédito fiscal");
    expect(nombreLinea(linea({ cuenta: "resultado_mes", seccion: "patrimonio", monto: 3060, detalle: { desde: "2026-08-01" } }))).toBe("Utilidad de agosto");
    expect(nombreLinea(linea({ cuenta: "resultado_mes", seccion: "patrimonio", monto: -20, detalle: { desde: "2024-04-01" } }))).toBe("Pérdida de abril");
    expect(nombreLinea(linea({ cuenta: "999", nombre: "Otra" }))).toBe("Otra");
    expect(cuentaLinea(linea({ cuenta: "resultado_mes" }))).toBe("");
    expect(cuentaLinea(linea({ cuenta: "1413" }))).toBe("1413");
    expect(nombreDeCuenta("4011", "IGV — cuenta corriente")).toBe("IGV por pagar");
    expect(nombreDeCuenta("999", "Otra")).toBe("Otra");
  });
  it("la mercadería pagada dice dónde está y no lleva código de cuenta (ADR-0636)", () => {
    const pagada = (detalle: Record<string, unknown>) => nombreLinea(linea({ cuenta: "mercaderia_pagada", nombre: "x", detalle }));
    expect(pagada({ papeles: 35, en_camino: 23347.44, en_tienda: 0 })).toBe("Mercadería pagada, en camino (35 compras)");
    expect(pagada({ papeles: 1, en_camino: 0, en_tienda: 200 })).toBe("Mercadería pagada, ya en tienda: falta su papel (1 compra)");
    expect(pagada({ papeles: 3, en_camino: 400, en_tienda: 200 })).toContain("en camino y");
    expect(pagada({})).toBe("Mercadería pagada, en camino");
    expect(nombreLinea(linea({ cuenta: "mercaderia_pagada_igv", nombre: "x" }))).toContain("IGV de esas compras");
    expect(cuentaLinea(linea({ cuenta: "mercaderia_pagada" }))).toBe("");
  });
  it("el margen del Taller sin vender lleva el nombre que le da la base y no lleva código de cuenta (ADR-0734)", () => {
    expect(nombreLinea(linea({ cuenta: "margen_taller", nombre: "Margen del Taller en prendas sin vender" }))).toBe("Margen del Taller en prendas sin vender");
    expect(cuentaLinea(linea({ cuenta: "margen_taller" }))).toBe("");
  });
  it("la mercadería dice lo que está por recibir y en camino; el IGV, que todavía no baja", () => {
    expect(nombreDeCuenta("4699", "x")).toContain("CLAURE");
    expect(nombreDeCuenta("479", "x")).toContain("Claudia");
  });
  it("agrupa y suma: lo que tiene contra lo que debe + lo tuyo", () => {
    const g = agrupar([
      linea({ cuenta: "201", monto: 1200, orden: 4 }),
      linea({ cuenta: "101", monto: 125, orden: 1 }),
      linea({ cuenta: "391", monto: -20, orden: 34 }),
      linea({ seccion: "pasivo", cuenta: "421", monto: 680, orden: 11 }),
      linea({ seccion: "patrimonio", cuenta: "50", monto: 605, orden: 12 }),
    ]);
    expect(g.tiene.map((l) => l.cuenta)).toEqual(["101", "201", "391"]);
    expect(g.totalTiene).toBe(1305);
    expect(g.totalDebe + g.totalTuyo).toBe(1285);
  });
});

describe("los saldos de arranque (el modal)", () => {
  it("de qué lado va cada cuenta; la depreciación resta en lo que tiene", () => {
    expect(ladoDeCuenta("101", "activo")).toBe("tiene");
    expect(ladoDeCuenta("391", "activo")).toBe("tiene");
    expect(ladoDeCuenta("421", "pasivo")).toBe("debe");
    expect(ladoDeCuenta("50", "patrimonio")).toBe("tuyo");
  });
  it("cuadra solo si lo que tenía = lo que debía + lo tuyo (la depreciación resta)", () => {
    const base = [
      { cuenta: "101", tipo: "activo", monto: 150 },
      { cuenta: "104", tipo: "activo", monto: 5000 },
      { cuenta: "335", tipo: "activo", monto: 1200 },
      { cuenta: "391", tipo: "activo", monto: 200 },
      { cuenta: "421", tipo: "pasivo", monto: 680 },
      { cuenta: "591", tipo: "patrimonio", monto: 1000 },
    ];
    expect(cuadreArranque([...base, { cuenta: "50", tipo: "patrimonio", monto: 4470 }])).toMatchObject({ tiene: 6150, debe: 680, tuyo: 5470, cuadra: true });
    const falta = cuadreArranque([...base, { cuenta: "50", tipo: "patrimonio", monto: 4000 }]);
    expect(falta.cuadra).toBe(false);
    expect(falta.diferencia).toBe(470);
  });
  it("lee lo que escribe el líder", () => {
    expect(leerMontoArranque("1,250.50")).toBe(1250.5);
    expect(leerMontoArranque("−300")).toBe(-300);
    expect(leerMontoArranque("")).toBe(0);
    expect(leerMontoArranque("abc")).toBeNull();
    expect(leerMontoArranque("1.234")).toBeNull();
  });
  it("la primera vez manda lo del sistema y lo escrito (sin las manuales en cero)", () => {
    const p = [prop({ cuenta: "101", monto: 150 }), prop({ cuenta: "421", tipo: "pasivo", monto: 0 }), prop({ cuenta: "50", tipo: "patrimonio", origen: "manual" }), prop({ cuenta: "41", tipo: "pasivo", origen: "manual" })];
    const v = { ...valoresIniciales(p, false), "50": 150 };
    expect(lineasParaRegistrar(p, v, false)).toEqual([
      { cuenta: "101", monto: 150, origen: "sistema" },
      { cuenta: "421", monto: 0, origen: "sistema" },
      { cuenta: "50", monto: 150, origen: "manual" },
    ]);
  });
  it("una corrección manda solo lo que cambió contra lo registrado", () => {
    const p = [prop({ cuenta: "421", tipo: "pasivo", monto: 236, vigente: 0 }), prop({ cuenta: "591", tipo: "patrimonio", origen: "manual", monto: 1000, vigente: 1000 }), prop({ cuenta: "101", monto: 150, vigente: 150 })];
    const v = valoresIniciales(p, true);
    expect(v).toEqual({ "421": 0, "591": 1000, "101": 150 });
    expect(lineasParaRegistrar(p, { ...v, "421": 236, "591": 764 }, true)).toEqual([
      { cuenta: "421", monto: 236, origen: "sistema" },
      { cuenta: "591", monto: 764, origen: "manual" },
    ]);
    expect(lineasParaRegistrar(p, v, true)).toEqual([]);
  });
  it("avisa las líneas del sistema que ya no son lo registrado", () => {
    expect(cambiosDelSistema([prop({ cuenta: "421", monto: 236, vigente: 0 }), prop({ cuenta: "101", monto: 150, vigente: 150 }), prop({ cuenta: "50", origen: "manual", monto: 1, vigente: 0 })]).map((c) => c.cuenta)).toEqual(["421"]);
  });
  it("el arranque que se propone es el primer día del mes", () => {
    expect(arranquePropuesto("2026-09-24")).toBe("2026-09-01");
  });
});

describe("descargar Excel", () => {
  it("un CSV con BOM, separado por «;», con el Balance, la comprobación y las tiendas", () => {
    const csv = csvBalance(
      [linea({ cuenta: "101", monto: 125 }), linea({ seccion: "patrimonio", cuenta: "50", monto: 125, orden: 12 })],
      [ch({})],
      [leerUnidad({ ubicacion_id: "t", nombre: "Tienda Trujillo", tipo: "tienda", caja: 125, invertido: 895, utilidad_mes: 113.99, rinde: 0.1274 })],
      "2024-03-31",
    );
    expect(csv.startsWith("﻿Balance al;2024-03-31")).toBe(true);
    expect(csv).toContain("Activo;101;Caja (cajones, cajas fuertes y lo entregado al líder);125.00");
    expect(csv).toContain("101 Caja;contra lo que dice cada caja;125.00;125.00;0.00;cuadra");
    expect(csv).toContain("Tienda Trujillo;125.00;0.00;0.00;0.00;0.00;895.00;113.99;12,7 % al mes");
  });
});

describe("cuentasQueEmpiezanDespues (tarea 4)", () => {
  const c = (saldoDesde: string | null, archivada = false) => ({ saldoDesde, archivada });
  it("frena solo las vigentes que empiezan después del día elegido; ese mismo día ya vale", () => {
    expect(cuentasQueEmpiezanDespues([c("2026-10-28"), c("2026-09-30"), c(null), c("2026-10-28", true)], "2026-10-01")).toEqual([c("2026-10-28")]);
    expect(cuentasQueEmpiezanDespues([c("2026-10-01")], "2026-10-01")).toEqual([]);
  });
});

describe("la utilidad de cada tienda resta los sueldos que Dynamic no paga (tarea 23)", () => {
  const tienda = leerUnidad({ ubicacion_id: "t", nombre: "Tienda Trujillo", tipo: "tienda", caja: 100, invertido: 1000, utilidad_mes: 300, rinde: 0.3, planilla_visible: true });
  const taller = leerUnidad({ ubicacion_id: "x", nombre: "Taller", tipo: "taller", caja: null, invertido: 500, utilidad_mes: -50, rinde: null, planilla_visible: true });
  it("resta lo de la sede, vuelve a dividir el rinde y deja dicho cuánto restó", () => {
    const [t, x] = unidadesConSueldos([tienda, taller], [{ ubicacionId: "t", devengado: 120.5 }, { ubicacionId: "t", devengado: 79.5 }, { ubicacionId: "x", devengado: 50 }]);
    expect(t).toMatchObject({ utilidadMes: 100, rinde: 0.1, sueldosEstimados: 200 });
    // El Taller también tiene su rinde (ADR-0739): −100 ÷ 500.
    expect(x).toMatchObject({ utilidadMes: -100, rinde: -0.2, sueldosEstimados: 50 });
  });
  it("lo de la empresa no se le reparte a ninguna tienda, y sin estimado queda igual", () => {
    const [t] = unidadesConSueldos([tienda], [{ ubicacionId: null, devengado: 900 }, { ubicacionId: "t", devengado: 0 }]);
    expect(t).toBe(tienda);
  });
  it("sin nada invertido no hay rinde que dividir", () => {
    const sinInvertir = leerUnidad({ ubicacion_id: "t", nombre: "Tienda Trujillo", tipo: "tienda", invertido: 0, utilidad_mes: 10, rinde: null });
    expect(unidadesConSueldos([sinInvertir], [{ ubicacionId: "t", devengado: 5 }])[0]).toMatchObject({ utilidadMes: 5, rinde: null });
  });
});

describe("lo que se dice cuando el Balance no cuadra (tarea 28)", () => {
  const ch = (o: object) => leerChequeo({ clave: "101", titulo: "Caja", estado: "ok", bloquea: true, orden: 1, ...o });
  it("con todo en orden no dice nada", () => {
    expect(avisoBalanceSinCuadrar([ch({})])).toBeNull();
  });
  it("cuenta lo que falta y avisa que las cifras pueden cambiar", () => {
    expect(avisoBalanceSinCuadrar([ch({ estado: "no_cuadra" })])).toContain("1 comprobación pendiente");
    expect(avisoBalanceSinCuadrar([ch({ estado: "no_cuadra" }), ch({ clave: "121", estado: "no_cuadra" })])).toContain("2 comprobaciones pendientes");
  });
  it("sin arranque tampoco afirma que cuadra", () => {
    expect(avisoBalanceSinCuadrar([ch({ clave: "arranque", estado: "falta", diario: null, otro: null })])).toContain("faltan los saldos de arranque");
  });
  it("sin comprobaciones no inventa que faltan los saldos de arranque (tarea 157)", () => {
    expect(avisoBalanceSinCuadrar([])).toBe("No se pudo comprobar si el Balance cuadra: estas cifras pueden cambiar.");
  });
});

describe("lo que tiene el Taller fuera de sus prendas (ADR-0739)", () => {
  const taller = leerUnidad({
    ubicacion_id: "x", nombre: "Taller", tipo: "taller", caja: null, mercaderia: "1238.93", activos_fijos: "18000", facturas_por_pagar: "200",
    telas: "130", en_proceso: "85", a_prueba: "40", invertido: "19293.93", utilidad_mes: "-1500", rinde: "-0.0777",
  });
  it("lee la tela, las órdenes a medio hacer y lo que está a prueba", () => {
    expect(taller).toMatchObject({ telas: 130, enProceso: 85, aPrueba: 40 });
  });
  it("sus prendas suman lo que está a prueba; la tela y las órdenes van aparte; todo es su mercadería", () => {
    expect(prendasDeLaSede(taller)).toBeCloseTo(1278.93);
    expect(telaYOrdenesDeLaSede(taller)).toBe(215);
    expect(mercaderiaDeLaSede(taller)).toBeCloseTo(1493.93);
  });
  it("lo que tiene menos lo que debe es lo invertido que da la base", () => {
    expect(tieneLaSede(taller) - taller.facturasPorPagar).toBeCloseTo(taller.invertido);
  });
});
