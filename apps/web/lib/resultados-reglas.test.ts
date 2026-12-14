import { describe, expect, it } from "vitest";
import {
  AVISO_SIN_SUELDOS,
  AVISO_SUELDOS_SIN_LEER,
  primerasLineasDeSueldos,
  avisosER,
  centenaQueAlcanza,
  clavesCerradas,
  conAjusteCostoEstimado,
  columnasER,
  conceptosER,
  csvEstado,
  deltaTexto,
  esLugar,
  extraNecesario,
  fraseCampanasMalas,
  fuentesDe,
  leerCampana,
  leerFilaER,
  leerPeriodoMes,
  leerVerER,
  margenQueSePierde,
  margenSinVenderDe,
  mesAnterior,
  mesTitulo,
  NOTA_MES_CERRADO,
  nombreCorto,
  nombreEje,
  origenDeCifra,
  porcentaje,
  prendasQueAparecieron,
  puntoDeEquilibrio,
  REGLA_MARGEN_SIN_VENDER,
  separarCampanas,
  solesER,
  veredictoCampana,
  type CampanaFila,
  type FilaER,
  type LineaDiario,
} from "./resultados-reglas";

// Las reglas de presentación del Estado de resultados y de Campañas (ADR-0195 F5). Las cifras las da la base; aquí se
// prueba qué se muestra, cómo, y la única cuenta de la pantalla: cuánto más vender para compensar un descuento.

const fila = (p: Partial<FilaER> & Pick<FilaER, "unidad" | "nombre">): FilaER => ({
  ubicacionId: null,
  orden: 1,
  ventas: 0,
  costo: 0,
  fletes: 0,
  mermas: 0,
  margen: 0,
  planilla: 0,
  depreciacion: 0,
  gastos: 0,
  resultado: 0,
  igvVentas: 0,
  detalleGastos: [],
  detalleMermas: [],
  sinCosto: 0,
  mermasSinCosto: 0,
  descuadres: 0,
  planillaVisible: true,
  planillaNota: null,
  planillaEstimada: 0,
  planillaAlCierre: 0,
  planillaPersonas: 0, planillaPorSede: [],
  ...p,
});

const TRU = fila({
  ubicacionId: "u-tru",
  unidad: "tienda",
  nombre: "Tienda Trujillo",
  ventas: 44100,
  costo: 19850,
  mermas: 160,
  margen: 24090,
  planilla: 7800,
  gastos: 12500,
  resultado: 11590,
  detalleGastos: [
    { cuenta: "62", nombre: "Gastos de personal", monto: 7800 },
    { cuenta: "635", nombre: "Alquileres", monto: 4500 },
    { cuenta: "681", nombre: "Depreciación", monto: 87 },
    { cuenta: "639", nombre: "Otros servicios", monto: 113 },
  ],
});
const LIM = fila({
  ubicacionId: "u-lim",
  unidad: "tienda",
  nombre: "Tienda Lima",
  ventas: 19800,
  margen: 10000,
  gastos: 12000,
  resultado: -2000,
  sinCosto: 3,
});
const TAL = fila({
  ubicacionId: "u-tal",
  unidad: "taller",
  nombre: "Taller",
  gastos: 1100,
  resultado: -1100,
});
const EMP = fila({
  unidad: "empresa",
  nombre: "De la empresa",
  gastos: 300,
  resultado: -300,
  detalleGastos: [{ cuenta: "655", nombre: "Bajas", monto: 50 }],
});
const CONS = fila({
  unidad: "consolidado",
  nombre: "CAYLA",
  ventas: 63900,
  margen: 34090,
  gastos: 25900,
  resultado: 8190,
});
const TODAS = [TRU, LIM, TAL, EMP, CONS];

describe("conAjusteCostoEstimado (ADR-0734, 5a-2)", () => {
  const base = { ventas: 0, costo: 0, fletes: 0, mermas: 0, margen: 0, planilla: 0, depreciacion: 0, gastos: 0, resultado: 0, igvVentas: 0, detalleGastos: [], detalleMermas: [] };
  const filas = [
    { ...base, ubicacionId: "u-tal", unidad: "taller", nombre: "Taller", orden: 1 },
    { ...base, ubicacionId: "u-lim", unidad: "tienda", nombre: "Tienda Lima", orden: 2 },
    { ...base, ubicacionId: null, unidad: "empresa", nombre: "De la empresa", orden: 3 },
    { ...base, ubicacionId: null, unidad: "consolidado", nombre: "CAYLA", orden: 4 },
  ] as unknown as FilaER[];
  it("cada sede lleva el suyo y CAYLA la suma; sin ajuste, la fila no cambia", () => {
    const r = conAjusteCostoEstimado(filas, [{ ubicacion_id: "u-tal", monto: "145.68" }, { ubicacion_id: "u-tal", monto: -30 }]);
    expect(r.map((f) => f.ajusteCostoEstimado ?? 0)).toEqual([115.68, 0, 0, 115.68]);
    expect(r[1]).toBe(filas[1]);
  });
  it("sin la lectura, nada cambia", () => {
    expect(conAjusteCostoEstimado(filas, [])).toEqual(filas);
  });
});

describe("leer lo que manda la base", () => {
  it("los numeric llegan como texto y se vuelven números; los detalles, listas", () => {
    const f = leerFilaER({
      ubicacion_id: null,
      unidad: "consolidado",
      nombre: "CAYLA",
      orden: 4,
      ventas_netas: "513.55",
      resultado: "-28934.71",
      detalle_gastos: [{ cuenta: "635", nombre: "Alquileres", monto: "900.00" }],
      detalle_mermas: [{ regla: "merma_merma", monto: "80" }],
      planilla_visible: true,
    });
    expect(f.ventas).toBe(513.55);
    expect(f.resultado).toBe(-28934.71);
    expect(f.detalleGastos).toEqual([{ cuenta: "635", nombre: "Alquileres", monto: 900 }]);
    expect(f.detalleMermas[0]!.monto).toBe(80);
    expect(f.unidad).toBe("consolidado");
    expect(f.planillaVisible).toBe(true);
  });
});

describe("«Ver»: qué columnas se muestran", () => {
  it("el líder arranca en la sede donde trabaja, con CAYLA al lado", () => {
    const ver = leerVerER(undefined, TODAS, true, "u-tru");
    expect(ver).toBe("u-tru");
    expect(columnasER(TODAS, ver).map(nombreCorto)).toEqual(["Trujillo", "CAYLA"]);
  });
  it("«todas» pone cada unidad en su columna y CAYLA al final; «empresa», solo lo de la empresa", () => {
    expect(columnasER(TODAS, "todas").map(nombreCorto)).toEqual(["Trujillo", "Lima", "Taller", "De la empresa", "CAYLA"]);
    expect(columnasER(TODAS, "empresa").map(nombreCorto)).toEqual(["De la empresa", "CAYLA"]);
  });
  it("una sede que no existe (o sin sede) cae en «todas»", () => {
    expect(leerVerER("otra", TODAS, true, null)).toBe("todas");
  });
  it("quien tiene el módulo sin ser líder ve solo su tienda, sin CAYLA, aunque pida otra cosa", () => {
    const suyas = [TRU];
    const ver = leerVerER("todas", suyas, false, "u-lim");
    expect(ver).toBe("u-tru");
    expect(columnasER(suyas, ver).map(nombreCorto)).toEqual(["Trujillo"]);
  });
});

describe("las filas del cuadro", () => {
  const conceptos = conceptosER(columnasER(TODAS, "todas"));
  const claves = conceptos.map((k) => k.clave);

  it("ventas, costo, fletes y mermas; margen; los gastos del spike; depreciación y bajas al final; utilidad", () => {
    expect(claves.slice(0, 5)).toEqual(["ventas", "costo", "fletes", "mermas", "margen"]);
    expect(claves.slice(5, 13)).toEqual(["g62", "g635", "g636", "g632", "g637", "g631", "g656", "g634"]);
    expect(claves.slice(-4)).toEqual(["g639", "g681", "g655", "utilidad"]);
  });
  it("una cuenta de gasto que nadie usa y no está entre las de siempre no aparece", () => {
    expect(claves).not.toContain("g651");
    expect(conceptosER([TAL]).map((k) => k.clave)).not.toContain("g655");
  });
  it("lo que resta se muestra en negativo; el margen y la utilidad con su signo", () => {
    const valor = (clave: string, f: FilaER) => conceptos.find((k) => k.clave === clave)!.valor(f);
    expect(valor("ventas", TRU)).toBe(44100);
    expect(valor("costo", TRU)).toBe(-19850);
    expect(valor("g62", TRU)).toBe(-7800);
    expect(valor("g635", LIM)).toBe(-0);
    expect(valor("utilidad", LIM)).toBe(-2000);
  });
  it("cada gasto dice su cuenta y su nombre del negocio", () => {
    const planilla = conceptos.find((k) => k.clave === "g62")!;
    expect([planilla.nombre, planilla.cuenta]).toEqual(["Planilla (Dynamic)", "62"]);
    expect(conceptos.find((k) => k.clave === "g639")!.nombre).toBe("Comisiones bancarias");
  });
  it("las mermas se rotulan con la 6951 (desvalorización de inventarios), no con la 659; la 659 ya no es la cuenta de la fila", () => {
    const mermas = conceptos.find((k) => k.clave === "mermas")!;
    expect([mermas.nombre, mermas.cuenta]).toEqual(["Mermas", "6951"]);
    expect(mermas.cuentas[0]).toBe("6951");
    // Las diferencias de caja y el redondeo empiezan igual (659…) pero son otras cuentas: la fila de mermas nunca las lee.
    expect(mermas.cuentas).not.toContain("6599");
    expect(mermas.cuentas).not.toContain("6598");
  });
  it("el redondeo de efectivo (ADR-0311) sale como su gasto, con su cuenta, y dice de dónde viene", () => {
    const conRedondeo: FilaER = { ...TRU, detalleGastos: [...TRU.detalleGastos, { cuenta: "6598", nombre: "Redondeo de efectivo (a favor del cliente)", monto: 0.08 }] };
    const k = conceptosER([conRedondeo]).find((c) => c.clave === "g6598")!;
    expect([k.nombre, k.cuenta]).toEqual(["Redondeo de efectivo", "6598"]);
    expect(fuentesDe("g6598").join(" ")).toContain("redondear el efectivo");
    expect(fuentesDe("g6598").join(" ")).not.toContain("factura"); // no es un gasto de una factura de proveedor
  });
  it("la comisión estimada de las máquinas (6392) sale con el nombre corto que eligió Felipe y dice que se ajusta al depositar", () => {
    // El plan de cuentas la llama largo, para el contador; el cuadro la nombra corto y la explicación va a «de dónde sale».
    const conEstimada: FilaER = {
      ...TRU,
      detalleGastos: [...TRU.detalleGastos, { cuenta: "6392", nombre: "Comisiones de máquinas, estimadas (se ajustan al depositar)", monto: 31.4 }],
    };
    const k = conceptosER([conEstimada]).find((c) => c.clave === "g6392")!;
    expect([k.nombre, k.cuenta]).toEqual(["Comisiones de máquinas (estimadas)", "6392"]);
    expect(fuentesDe("g6392").join(" ")).toContain("al depositar");
    expect(fuentesDe("g6392").join(" ")).not.toContain("factura"); // no es un gasto de una factura de proveedor
  });
});

describe("cómo se escribe", () => {
  it("soles redondos con el signo menos de verdad", () => {
    expect(solesER(44100)).toBe("S/\u00a044,100");
    expect(solesER(-19850.4)).toBe("−S/\u00a019,850");
    expect(solesER(0.2)).toBe("S/\u00a00");
  });
  it("porcentaje con coma decimal; sin base no hay porcentaje", () => {
    expect(porcentaje(23670, 44100)).toBe("53,7 %");
    expect(porcentaje(-1000, 44100)).toBe("−2,3 %");
    expect(porcentaje(5, 0)).toBeNull();
  });
  it("la diferencia contra el mes anterior", () => {
    expect(deltaTexto(44100, 42900, "2026-08")).toBe("+1,200 vs ago.");
    expect(deltaTexto(100, 400, "2026-08")).toBe("−300 vs ago.");
    expect(deltaTexto(100, null, "2026-08")).toBeNull();
  });
  it("meses: el anterior de enero es diciembre del año anterior", () => {
    expect(mesAnterior("2026-01")).toBe("2025-12");
    expect(mesAnterior("2026-09")).toBe("2026-08");
    expect(mesTitulo("2026-08")).toBe("Agosto 2026");
  });
});

describe("avisos", () => {
  it("un descuadre va en rojo y dice dónde; las prendas sin costo, en ámbar", () => {
    const avisos = avisosER([fila({ ...TRU, descuadres: 2 }), LIM], false);
    expect(avisos[0]).toMatchObject({ tono: "rojo" });
    expect(avisos[0]!.texto).toContain("Hay 2 operaciones");
    expect(avisos[0]!.texto).toContain("Trujillo");
    expect(avisos[1]!.texto).toContain("3 prendas vendidas sin costo cargado (Lima)");
  });
  it("sin permiso en Dynamic lo dice; en un mes en curso sin planilla, avisa que se suma al pagarse", () => {
    expect(avisosER([fila({ ...TRU, planillaVisible: false })], false).map((a) => a.tono)).toEqual(["pizarra"]);
    expect(avisosER([fila({ ...TRU, planilla: 0 })], true).at(-1)!.texto).toContain("cuando Dynamic la pague");
    expect(avisosER([TRU], false)).toEqual([]);
  });
});

describe("de dónde sale una cifra", () => {
  const l = (p: Partial<LineaDiario>): LineaDiario => ({
    fecha: "2026-09-10",
    ubicacionId: "u-tru",
    asiento: "a",
    regla: "venta",
    cuenta: "7011",
    debe: 0,
    haber: 0,
    origenTabla: "ventas",
    origenId: "x",
    glosa: "",
    ...p,
  });
  const lineas = [
    l({ haber: 169.49, asiento: "v1" }),
    l({ haber: 84.75, asiento: "v2" }),
    l({ regla: "devolucion", debe: 84.75, asiento: "d1" }),
    l({ ubicacionId: "u-lim", haber: 127.12, asiento: "v3" }),
    l({ cuenta: "691", debe: 80, asiento: "v1" }),
  ];
  it("suma con el signo de la cuenta y agrupa por la operación que la generó", () => {
    const o = origenDeCifra(lineas, ["7011"], "u-tru");
    expect(Math.round(o.total * 100) / 100).toBe(169.49);
    expect(o.porRegla.map((g) => [g.texto, g.n])).toEqual([
      ["Ventas", 2],
      ["Devoluciones", 1],
    ]);
    expect(o.mayores[0]!.asiento).toBe("v1");
  });
  it("«De dónde sale» de las mermas suma la 6951 y, mientras siga en el plan, la 659; nunca las diferencias de caja (6599) ni el redondeo (6598)", () => {
    const k = conceptosER([TAL]).find((c) => c.clave === "mermas")!;
    const mermas = [
      l({ cuenta: "6951", debe: 50, regla: "merma_conteo", asiento: "m1" }),
      l({ cuenta: "659", debe: 30, regla: "merma_merma", asiento: "m2" }),
      l({ cuenta: "6599", debe: 7, regla: "diferencia_caja", asiento: "c1" }),
      l({ cuenta: "6598", debe: 0.08, regla: "venta", asiento: "r1" }),
    ];
    const o = origenDeCifra(mermas, k.cuentas, "u-tru");
    expect(o.total).toBe(80);
    expect(o.porRegla.map((g) => [g.texto, g.monto])).toEqual([
      ["Faltantes de conteo", 50],
      ["Quitadas a mano, sin contar", 30],
    ]);
  });
  it("la comisión estimada (6392) se agrupa con un texto que se lee, nunca con el nombre interno de la regla", () => {
    // La base marca con la misma regla lo estimado (el día de la venta) y lo que sale al depositar: un solo grupo, sin sede.
    const comision = [
      l({ ubicacionId: null, cuenta: "6392", debe: 12.4, regla: "comision_estimada", asiento: "comision_est:1", origenTabla: "pos_tarifas" }),
      l({ ubicacionId: null, cuenta: "6392", haber: 12.4, regla: "comision_estimada", asiento: "comision_rev:1", origenTabla: "movimientos_dinero" }),
      l({ ubicacionId: null, cuenta: "6392", debe: 8.1, regla: "comision_estimada", asiento: "comision_est:2", origenTabla: "pos_tarifas" }),
    ];
    const o = origenDeCifra(comision, ["6392"], "empresa");
    expect(o.porRegla).toHaveLength(1);
    expect(o.porRegla[0]!.texto).not.toBe("comision_estimada");
    expect(o.porRegla[0]!.texto).toContain("al depositar");
  });
  it("CAYLA suma todas las unidades; «empresa», solo lo que no tiene tienda", () => {
    expect(Math.round(origenDeCifra(lineas, ["7011"], "consolidado").total * 100) / 100).toBe(296.61);
    expect(origenDeCifra(lineas, ["7011"], "empresa").total).toBe(0);
  });

  // ADR-0734: el Taller le entrega a TRU una caja de 600 (le costó 450) y TRU la vende a 1,000. La venta del Taller es suya; CAYLA no se vende a sí misma.
  const interna = [
    l({ ubicacionId: "u-tal", cuenta: "7019", haber: 600, regla: "venta_interna", asiento: "vi1", glosa: "El Taller la entrega a su precio" }),
    l({ ubicacionId: "u-tal", cuenta: "691", debe: 450, regla: "venta_interna", asiento: "vi1", glosa: "Lo que le costó al Taller" }),
    l({ ubicacionId: "u-tru", cuenta: "7011", haber: 1000, asiento: "v1" }),
    l({ ubicacionId: "u-tru", cuenta: "691", debe: 600, asiento: "v1" }),
  ];
  const cuentasDe = (clave: string) => conceptosER([TAL]).find((c) => c.clave === clave)!.cuentas;

  it("«Venta interna»: la venta del Taller es suya; en su columna y en CAYLA se resta, en ventas y en costo", () => {
    const ventas = cuentasDe("ventas");
    const costo = cuentasDe("costo");
    expect(origenDeCifra(interna, ventas, "u-tal").total).toBe(600);
    expect(origenDeCifra(interna, costo, "u-tal").total).toBe(450);
    expect(origenDeCifra(interna, ventas, "venta_interna").total).toBe(-600);
    expect(origenDeCifra(interna, costo, "venta_interna").total).toBe(-600);
    // CAYLA: vendió 1,000 a un cliente, y esas prendas le costaron 450 (lo del Taller), no 600 (el precio que pagó TRU).
    expect(origenDeCifra(interna, ventas, "consolidado").total).toBe(1000);
    expect(origenDeCifra(interna, costo, "consolidado").total).toBe(450);
    const resta = origenDeCifra(interna, ventas, "consolidado").porRegla.find((g) => g.regla === "venta_interna_restada");
    expect(resta).toMatchObject({ texto: "Venta interna restada: CAYLA no se vende a sí misma", monto: -600, n: 1 });
    // La lista de «las más grandes» lleva el monto de cada línea con su signo: la que se resta, en negativo.
    expect(origenDeCifra(interna, ventas, "consolidado").mayores.map((x) => x.monto)).toEqual([1000, 600, -600]);
  });

  it("«Venta interna» (act. 4): su costo y el de CAYLA suman lo que cambió el margen del Taller sin vender, y el desglose da la cifra", () => {
    // TRU vendió solo 5 de las 6 prendas de la caja: la que queda lleva 25 de margen del Taller (600 − 450, sobre 6), que CAYLA todavía no gana.
    const venta = [
      l({ ubicacionId: "u-tal", cuenta: "7019", haber: 600, regla: "venta_interna", asiento: "vi1", glosa: "El Taller la entrega a su precio" }),
      l({ ubicacionId: "u-tal", cuenta: "691", debe: 450, regla: "venta_interna", asiento: "vi1", glosa: "Lo que le costó al Taller" }),
      l({ ubicacionId: "u-tru", cuenta: "7011", haber: 900, asiento: "v1" }),
      l({ ubicacionId: "u-tru", cuenta: "691", debe: 500, asiento: "v1" }),
    ];
    const filas = [
      { unidad: "venta_interna" as const, ventas: -600, costo: -575 },
      { unidad: "consolidado" as const, ventas: 900, costo: 375 },
    ];
    const margenSinVender = margenSinVenderDe(filas);
    expect(margenSinVender).toBe(25);
    const costo = cuentasDe("costo");
    // La columna: −600 de la venta restada + 25 del margen = −575, su costo en la base.
    const vi = origenDeCifra(venta, costo, "venta_interna", { margenSinVender });
    expect(vi.total).toBe(-575);
    expect(vi.porRegla.find((g) => g.regla === REGLA_MARGEN_SIN_VENDER)).toMatchObject({ texto: "Margen del Taller en prendas sin vender", monto: 25, n: 0 });
    // CAYLA: 450 del Taller + 500 de TRU − 600 + 25 = 375, lo que le costaron a CAYLA las 5 prendas vendidas (450 × 5 ÷ 6).
    expect(origenDeCifra(venta, costo, "consolidado", { margenSinVender }).total).toBe(375);
    // No es una línea del diario: no entra a «las más grandes».
    expect(origenDeCifra(venta, costo, "consolidado", { margenSinVender }).mayores.some((x) => x.regla === REGLA_MARGEN_SIN_VENDER)).toBe(false);
    // Ni en las ventas ni en un lugar.
    expect(origenDeCifra(venta, cuentasDe("ventas"), "consolidado", { margenSinVender }).total).toBe(900);
    expect(origenDeCifra(venta, costo, "u-tal", { margenSinVender }).total).toBe(450);
    // Sin la fila «Venta interna» (quien no ve todo), no hay margen que sumar.
    expect(margenSinVenderDe([{ unidad: "tienda", ventas: 900, costo: 500 }])).toBe(0);
  });

  // ADR-0734 (3c): una de esas prendas (precio 30, le costó 18) salió con una falla y volvió al Taller; en TRU valía 30.
  const vuelta = [
    ...interna,
    l({ ubicacionId: "u-tal", cuenta: "7019", debe: 30, regla: "vuelta_al_taller", asiento: "vt1", glosa: "La falla vuelve: se resta lo que cobró" }),
    l({ ubicacionId: "u-tal", cuenta: "691", haber: 18, regla: "vuelta_al_taller", asiento: "vt1", glosa: "Se le quita lo que le costó" }),
  ];

  it("una falla que vuelve al Taller le resta esa venta y ese costo, y CAYLA deja de restarla", () => {
    const ventas = cuentasDe("ventas");
    const costo = cuentasDe("costo");
    expect(origenDeCifra(vuelta, ventas, "u-tal").total).toBe(570);
    expect(origenDeCifra(vuelta, costo, "u-tal").total).toBe(432);
    expect(origenDeCifra(vuelta, ventas, "u-tal").porRegla.find((g) => g.regla === "vuelta_al_taller")).toMatchObject({ texto: "Lo que las tiendas le devolvieron al Taller", monto: -30 });
    // «Venta interna» resta lo que quedó vendido (570); CAYLA sigue sumando solo lo que vendió a sus clientes.
    expect(origenDeCifra(vuelta, ventas, "venta_interna").total).toBe(-570);
    expect(origenDeCifra(vuelta, ventas, "consolidado").total).toBe(1000);
    expect(fuentesDe("ventas", "taller").join(" ")).toContain("fallas");
  });

  it("«Venta interna» no es un lugar, y cada columna dice de dónde salen su venta y su costo", () => {
    const vi = leerFilaER({ ubicacion_id: null, unidad: "venta_interna", nombre: "Venta interna", orden: 3, ventas_netas: "-600", costo_ventas: "-600" });
    expect(vi).toMatchObject({ unidad: "venta_interna", ventas: -600, costo: -600 });
    expect([vi, TAL, EMP, CONS].map(esLugar)).toEqual([false, true, true, false]);
    expect(fuentesDe("ventas", "venta_interna").join(" ")).toContain("CAYLA no se vende a sí misma");
    expect(fuentesDe("costo", "taller").join(" ")).toContain("el costo con que salió cada caja");
    expect(fuentesDe("ventas", "tienda")).toEqual(fuentesDe("ventas"));
  });
});

describe("punto de equilibrio (para el Resumen)", () => {
  it("gastos ÷ margen %: con 50 % de margen y 5,000 de gastos hay que vender 10,000", () => {
    expect(puntoDeEquilibrio({ ventas: 8000, margen: 4000, gastos: 5000, detalleGastos: [] })).toEqual({ ventas: 10000, cubre: 0.8 });
  });
  it("sin ventas o con margen negativo no hay punto de equilibrio", () => {
    expect(puntoDeEquilibrio({ ventas: 0, margen: 0, gastos: 100, detalleGastos: [] })).toBeNull();
    expect(puntoDeEquilibrio({ ventas: 100, margen: -5, gastos: 100, detalleGastos: [] })).toBeNull();
  });
  // Felipe 2026-12-07: las prendas que aparecieron no se repiten cada mes; contadas, bajarían lo que hay que vender en un mes normal.
  it("las prendas que aparecieron no bajan lo que hay que vender: se cuentan los gastos sin ellas", () => {
    // La base trae 4,100 de gastos porque les restó 900 de prendas que aparecieron: hay que vender lo mismo que con los 5,000 de verdad.
    const sobrante = { cuenta: "6959", nombre: "Sobrantes de inventario (restan de los gastos)", monto: -900 };
    expect(puntoDeEquilibrio({ ventas: 8000, margen: 4000, gastos: 4100, detalleGastos: [sobrante] })).toEqual({ ventas: 10000, cubre: 0.8 });
  });
  // Felipe 2026-12-07 («Sí, hazlo aquí»): olvidar el detalle no puede dar, sin que nada avise, una cifra más baja.
  it("no se puede pedir sin el detalle de gastos: TypeScript no deja olvidarlo y, si alguien lo fuerza, falla en vez de dar una cifra", () => {
    // @ts-expect-error — sin `detalleGastos` no se sabe cuánto apareció, y la cifra bajaría sin avisar.
    const olvidado = () => puntoDeEquilibrio({ ventas: 8000, margen: 4000, gastos: 4100 });
    expect(olvidado).toThrow();
    // Un mes sin prendas que aparecieron lo dice con su detalle vacío.
    expect(puntoDeEquilibrio({ ventas: 8000, margen: 4000, gastos: 4100, detalleGastos: [] })).toEqual({ ventas: 8200, cubre: 8000 / 8200 });
  });
  it("lo que apareció se cuenta en positivo, solo de la 6959, y sin ella es cero (no −0)", () => {
    const d = (cuenta: string, monto: number) => ({ cuenta, nombre: cuenta, monto });
    expect(prendasQueAparecieron([d("6959", -900), d("6959", 120.5), d("635", 800)])).toBe(779.5);
    expect(Object.is(prendasQueAparecieron([d("635", 800)]), 0)).toBe(true);
    expect(Object.is(prendasQueAparecieron([]), 0)).toBe(true);
  });
  it("la cifra que se dice va a la centena de arriba: si dijera menos, vender eso no alcanzaría", () => {
    expect(centenaQueAlcanza(19_449)).toBe(19_500);
    expect(centenaQueAlcanza(19_400.01)).toBe(19_500);
    expect(centenaQueAlcanza(19_400)).toBe(19_400);
  });
  it("un monto justo en la centena no sube otra por el error de los decimales: se cuenta en céntimos", () => {
    // Las cuentas con decimales arrastran un error mínimo: 0.1 + 0.2 da 0.30000000000000004. Sin contar en céntimos, 30,000 justos se decían «S/ 30,100».
    expect(centenaQueAlcanza((0.1 + 0.2) * 100_000)).toBe(30_000);
  });
});

describe("descargar", () => {
  it("un CSV con «;», montos exactos y el nombre de cada columna", () => {
    const cols = columnasER(TODAS, "u-tru");
    const csv = csvEstado(conceptosER(cols), cols, "2026-08");
    expect(csv.startsWith("﻿Estado de resultados · Agosto 2026")).toBe(true);
    expect(csv).toContain("Concepto;Cuenta;Trujillo;CAYLA");
    expect(csv).toContain("Costo de lo vendido;691;-19850.00;0.00");
    expect(csv).toContain("Mermas;6951;");
    expect(csv).not.toContain("Mermas;659;");
  });
});

// ---- Campañas ---------------------------------------------------------------------------------------------------------------

const campana = (p: Partial<CampanaFila>): CampanaFila => ({
  id: "c",
  nombre: "Campaña",
  desde: "2026-10-01",
  hasta: "2026-10-14",
  descuentoPct: null,
  momento: "viene",
  dias: 14,
  tiendas: 3,
  ventas: null,
  normal: null,
  descuento: 0,
  prendas: null,
  margenPct: null,
  margenNormalPct: 0.52,
  margenExtra: null,
  metaPct: null,
  metaCampana: null,
  metaNormal: null,
  conEfecto: false,
  ...p,
});

describe("cuánto más hay que vender para compensar un descuento", () => {
  it("con 52 % de margen: 15 % pide +40,5 % y 30 %, +136 % (los ejemplos del plan)", () => {
    expect(extraNecesario(0.52, 15)).toBeCloseTo(0.4054, 3);
    expect(extraNecesario(0.52, 30)).toBeCloseTo(1.3636, 3);
  });
  it("sin descuento, lo mismo; sin margen conocido, no se sabe; si el descuento se come el margen, no alcanza", () => {
    expect(extraNecesario(0.52, null)).toBe(0);
    expect(extraNecesario(null, 15)).toBeNull();
    expect(extraNecesario(0.3, 30)).toBe(Number.POSITIVE_INFINITY);
  });
  it("cuánto margen se pierde por prenda: 28,8 % con 15 % y 57,7 % con 30 % (el pie del spike)", () => {
    expect(margenQueSePierde(0.52, 15)).toBeCloseTo(0.2885, 3);
    expect(margenQueSePierde(0.52, 30)).toBeCloseTo(0.5769, 3);
  });
});

describe("qué dice el sistema de una campaña que viene", () => {
  it("si la meta sube más de lo que pide el descuento, gana más; si no, gana menos aunque llegue", () => {
    expect(veredictoCampana(campana({ descuentoPct: 15, conEfecto: true, metaPct: 45 }))).toEqual({
      tono: "verde",
      texto: "si llega a la meta, gana más",
    });
    expect(veredictoCampana(campana({ descuentoPct: 15, conEfecto: true, metaPct: 30 })).tono).toBe("ambar");
  });
  it("sin descuento: con efecto en caja, todo lo extra es ganancia; sin efecto, solo etiqueta", () => {
    expect(veredictoCampana(campana({ conEfecto: true, metaPct: 40 })).texto).toBe("sin descuento: todo lo extra es ganancia");
    expect(veredictoCampana(campana({})).texto).toBe("solo etiqueta");
  });
  it("con descuento y sin meta que suba, avisa; si el descuento pasa el margen, se vende bajo el costo", () => {
    expect(veredictoCampana(campana({ descuentoPct: 10 })).texto).toBe("la meta no sube: gana menos");
    expect(veredictoCampana(campana({ descuentoPct: 60, conEfecto: true, metaPct: 100 })).tono).toBe("rojo");
    expect(veredictoCampana(campana({ descuentoPct: 15, margenNormalPct: null })).texto).toBe("sin ventas normales para comparar");
  });
});

describe("las campañas que pasaron", () => {
  const pasadas = [
    campana({
      id: "c4",
      nombre: "Día de la Madre",
      momento: "pasada",
      desde: "2026-04-26",
      ventas: 52400,
      normal: 40100,
      margenExtra: 6920,
    }),
    campana({
      id: "c6",
      nombre: "Día Internacional del Gato",
      momento: "pasada",
      desde: "2026-07-25",
      ventas: 43200,
      normal: 41600,
      descuento: 1900,
      margenExtra: -1328,
    }),
    campana({
      id: "c7",
      nombre: "Día Internacional del Perro",
      momento: "pasada",
      desde: "2026-08-12",
      ventas: 41800,
      normal: 41200,
      descuento: 2600,
      margenExtra: -2614,
    }),
    campana({
      id: "c0",
      nombre: "Sin ventas",
      momento: "pasada",
      desde: "2026-01-01",
      ventas: null,
    }),
    campana({
      id: "c9",
      nombre: "CyberWow",
      momento: "sin_fechas",
      desde: null,
      hasta: null,
    }),
    campana({
      id: "c8",
      nombre: "Aniversario",
      momento: "viene",
      desde: "2026-10-01",
    }),
    campana({
      id: "c5",
      nombre: "En curso",
      momento: "en_curso",
      desde: "2026-09-20",
    }),
  ];
  it("separa las que pasaron (con ventas, por fecha), las que vienen (con la que está en curso) y las sin fechas", () => {
    const s = separarCampanas(pasadas);
    expect(s.pasadas.map((c) => c.id)).toEqual(["c4", "c6", "c7"]);
    expect(s.vienen.map((c) => c.id)).toEqual(["c5", "c8"]);
    expect(s.sinFechas.map((c) => c.id)).toEqual(["c9"]);
  });
  it("la frase de las que no se pagaron (la del spike)", () => {
    expect(fraseCampanasMalas(pasadas)).toBe(
      "Día del Gato y Día del Perro vendieron +3,8 % y +1,5 % contra un día normal y se descontaron S/\u00a04,500: dejaron S/\u00a03,942 menos que no hacerlas.",
    );
    expect(fraseCampanasMalas([pasadas[0]!])).toBeNull();
    expect(nombreEje("Día Internacional del Gato")).toBe("Día del Gato");
  });
  it("leer una campaña de la base", () => {
    const c = leerCampana({
      etiqueta_id: "e1",
      nombre: "X",
      momento: "pasada",
      ventas: "1120.00",
      normal: "700.00",
      margen_extra: "140.00",
      descuento: "280",
      con_efecto: false,
    });
    expect([c.ventas, c.normal, c.margenExtra, c.descuento, c.momento]).toEqual([1120, 700, 140, 280, "pasada"]);
    expect(c.metaPct).toBeNull();
  });
});

// Auditoría de Finanzas 2026-10-16, G09: un mes cerrado se lee de su foto y la pantalla lo dice por columna.
describe("unidades cerradas de un mes", () => {
  const TRU = "11111111-1111-4111-8111-111111111111";
  const LIM = "22222222-2222-4222-8222-222222222222";

  it("lee la fila de fn_periodos_mes y marca solo las CERRADAS, con la llave de claveUnidad", () => {
    const filas = [
      { alcance: "ubicacion", ubicacion_id: TRU, estado: "cerrado", huella: "abc", cerrado_en: "2026-09-30T10:00:00Z" },
      { alcance: "ubicacion", ubicacion_id: LIM, estado: "abierto", huella: null, cerrado_en: null },
      { alcance: "empresa", ubicacion_id: null, estado: "cerrado", huella: "def", cerrado_en: "2026-09-30T10:00:00Z" },
      { alcance: "consolidado", ubicacion_id: null, estado: "reabierto", huella: null, cerrado_en: null },
    ];
    expect(clavesCerradas(filas.map(leerPeriodoMes))).toEqual([TRU, "empresa"]);
  });

  it("sin períodos (un mes que nadie cerró) no marca nada", () => {
    expect(clavesCerradas([])).toEqual([]);
    expect(clavesCerradas([{ alcance: "ubicacion", ubicacionId: null, estado: "cerrado" }])).toEqual([]); // una tienda sin id no se inventa
  });

  it("la nota promete lo que hace el sistema: lo congelado no cambia y se corrige reabriendo", () => {
    expect(NOTA_MES_CERRADO).toMatch(/no cambian/);
    expect(NOTA_MES_CERRADO).toMatch(/Cierre de mes/);
  });
});

// Tarea 43: los archivos del contador dicen en su primera línea lo que les falta, y una lectura caída no se confunde con una cuenta que no ve la planilla.
describe("primerasLineasDeSueldos", () => {
  const visible = [{ planillaVisible: true }];
  it("con todo leído no agrega nada", () => {
    expect(primerasLineasDeSueldos({ datos: visible, falla: null })).toEqual([]);
  });
  it("si no se pudieron leer los sueldos, lo dice sin culpar a la cuenta", () => {
    expect(primerasLineasDeSueldos({ datos: visible, falla: null, sueldosSinLeer: true })).toEqual([AVISO_SUELDOS_SIN_LEER]);
    expect(AVISO_SUELDOS_SIN_LEER).toBe("No se pudieron leer los sueldos: estas cifras no los restan.");
  });
  it("quien no ve la planilla sigue con su aviso", () => {
    expect(primerasLineasDeSueldos({ datos: [{ planillaVisible: false }], falla: null })).toEqual([AVISO_SIN_SUELDOS]);
  });
  it("si no se puede saber, lo dice", () => {
    expect(primerasLineasDeSueldos({ datos: [], falla: "x" })).toEqual(["No se pudo comprobar si estas cifras llevan sueldos."]);
  });
});
