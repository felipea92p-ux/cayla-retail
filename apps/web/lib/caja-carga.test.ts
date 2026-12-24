import { beforeAll, describe, expect, it, vi } from "vitest";
import { conteo, peticion, prepararCargador, type Respuestas } from "./consultas-por-pantalla-fixture";

// EL PRESUPUESTO DE CONSULTAS DE CAJA (ADR-0764). La base de producción tiene 2 núcleos; el 2026-12-22 abrir Caja le mandaba 37
// consultas en 7 rondas (más las del marco). Esta prueba corre la carga de verdad contra una base de mentira y cuenta: si alguien
// vuelve a pedir dos veces lo mismo, o pone una lectura a esperar a otra de la que no depende, falla aquí y dice cuál.
//
// El caso es el más cargado: un líder (ve todos los módulos) con la caja abierta HOY, con un movimiento, un cambio, una devolución,
// una venta, dos cierres anteriores y una devolución pendiente. Los números de «antes» se midieron con esta misma base de mentira
// sobre el código del commit 7d4567194.

// Cada caso tarda milisegundos; el margen es para una máquina cargada (el pre-commit corre toda la suite a la vez).
vi.setConfig({ testTimeout: 30_000 });

const SEDE = "00000000-0000-4000-8000-0000000000a1";
const CAJA = "00000000-0000-4000-8000-0000000000c1";
const ANA = "00000000-0000-4000-8000-0000000000b1";
const BETO = "00000000-0000-4000-8000-0000000000b2";
const ahora = new Date().toISOString();
const HOY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(new Date());
const HACE_UN_MES = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);

const cierre = (n: number) => ({
  id: `cerrada-${n}`,
  ubicacion_id: SEDE,
  monto_apertura: 100,
  abierta_en: ahora,
  abierta_por: ANA,
  monto_cierre_sistema: 500,
  monto_cierre_real: 498.5,
  diferencia: -1.5,
  cerrada_en: ahora,
  cerrada_por: BETO,
  nota: null,
  es_prueba: false,
  monto_fondo: "100.00",
  monto_apertura_esperado: "100.00",
  motivo_diferencia_apertura: null,
  fondo_requerido: "150.00",
  caja_traslados: n === 1 ? [{ destino: "banco", monto: "398.50", referencia: "op 123", creado_en: ahora }] : [],
});
const gasto = (id: string, fecha: string, cajaMovimientoId: string | null) => ({
  id,
  descripcion: `Gasto ${id}`,
  categoria: "movilidad",
  categoria_nombre: "Movilidad",
  fecha,
  monto_total: 10,
  medio_pago: cajaMovimientoId ? "efectivo" : "yape",
  caja_movimiento_id: cajaMovimientoId,
  comprobante_tipo: null,
  creado_en: ahora,
});

type Opciones = { abierta?: boolean; sinTodoJunto?: boolean | "error raro"; fallaNombres?: boolean; fallaGastos?: boolean; soloListasQueToleran?: boolean };
const base = (o: Opciones = {}): Respuestas => ({
  tablas: {
    cajas: (c) => {
      if (c.eq("estado") === "abierta" && c.usa("maybeSingle")) return o.abierta === false ? [] : [{ id: CAJA, ubicacion_id: SEDE, monto_apertura: 100, abierta_en: ahora, abierta_por: ANA }];
      if (c.eq("estado") === "abierta") return [{ id: CAJA, ubicacion_id: SEDE }];
      if (c.eq("estado") === "cerrada") {
        if (o.soloListasQueToleran) return [];
        // Una base que todavía no tiene el fondo que regía (ADR-0195 F1): la consulta completa falla y se vuelve al camino de antes.
        if (o.sinTodoJunto === "error raro" && c.columnas.includes("caja_traslados")) return { error: { message: "algo que nadie esperaba", code: "PGRST201" } };
        if (o.sinTodoJunto && c.columnas.includes("caja_traslados")) return { error: { message: "column cajas.fondo_requerido does not exist", code: "42703" } };
        return [cierre(1), cierre(2)];
      }
      // El camino de antes: lo de ADR-0186 aparte, por id.
      if (c.columnas.includes("fondo_requerido")) return { error: { message: "column cajas.fondo_requerido does not exist", code: "42703" } };
      return [cierre(1), cierre(2)].map((f) => ({ id: f.id, monto_fondo: f.monto_fondo, monto_apertura_esperado: f.monto_apertura_esperado, motivo_diferencia_apertura: null }));
    },
    caja_traslados: [{ caja_id: "cerrada-1", destino: "banco", monto: "398.50", referencia: "op 123" }],
    caja_movimientos: o.soloListasQueToleran ? [] : [{ id: "m1", tipo: "egreso", monto: 10, motivo: "Taxi", nota: null, es_ajuste: false, created_at: ahora, usuario_id: ANA }],
    cambios: [{ id: "k1", created_at: ahora, diferencia: 5, metodo_pago_diferencia: "efectivo", usuario_id: BETO, venta_item: { venta_id: "v1" } }],
    devoluciones: (c) =>
      c.eq("estado") === "pendiente"
        ? [{ id: "d2" }, { id: "d3" }]
        : [{ id: "d1", created_at: ahora, aprobado_en: ahora, venta_id: "v1", reembolso_monto: 20, reembolso_metodo: "efectivo", aprobado_por: BETO }],
    ventas: [{ id: "v1", created_at: ahora, asesora_id: ANA, usuario_id: BETO, venta_pagos: [{ metodo: "efectivo" }], venta_items: [{ subtotal: 50 }] }],
    ubicaciones: [
      { id: SEDE, nombre: "Tienda TRU", tipo: "tienda", activo: true, meta_venta_diaria: 1000, hora_cierre: "21:00:00" },
      { id: "otra", nombre: "Tienda AQP", tipo: "tienda", activo: true, meta_venta_diaria: 900, hora_cierre: "20:00:00" },
    ],
    proveedores: [{ id: "pr1", nombre: "Proveedor", ruc: null, contacto: null, telefono: null, forma_pago_preferida: null, plazo_credito_dias: null, rubros: [] }],
    transferencias: [],
  },
  funciones: {
    // `soloListasQueToleran`: quién abrió la caja (una persona) responde; la pregunta por todas las demás juntas, no.
    fn_nombres_personas: (c) =>
      o.fallaNombres || (o.soloListasQueToleran && (c.args?.p_ids as string[]).length > 1) ? { error: { message: "se cayó" } } : [{ id: ANA, nombre: "Ana A." }, { id: BETO, nombre: "Beto B." }],
    fn_horas_de_cierre: [{ ubicacion_id: SEDE, hora_cierre: "21:00:00", tiene_horario: true }],
    fn_resumen_caja: { ventas_efectivo: 50, ventas_otros: 0, redondeo: 0, ingresos: 0, egresos: 10, reembolsos_efectivo: 20, cambios_efectivo: 5, esperado: 125, por_metodo: { efectivo: 50 }, por_hora: [] },
    fn_ventas_del_dia: [{ venta_id: "v1", hora: "10:00", vendedor: "Ana A.", metodos_pago: "efectivo", total: 50, comprobante_estado: "pendiente" }],
    fn_parametros_caja: [{ meta: 1000, meta_base: 1000, meta_pct: 0, fondo: 100, fondo_base: 100, campanas: [] }],
    fn_gastos_ubicaciones: [SEDE],
    // Lo que devuelve la base con `p_desde` de hace 90 días: uno de hoy que salió del cajón, uno de hoy por Yape y uno viejo.
    fn_gastos_de_caja: o.fallaGastos ? { error: { message: "se cayó" } } : [gasto("g-hoy-cajon", HOY, "m1"), gasto("g-hoy-yape", HOY, null), gasto("g-viejo", HACE_UN_MES, null)],
    fn_comparativa_caja: [{ venta_id: "v1", minuto: 600, metodo: "efectivo", monto: 50 }],
    fn_empresas_de_sede: [{ id: "e1", clave: "cayla", nombre: "CAYLA", orden: 1 }],
    fn_vendido_por_empresa_de_cajas: [],
    fn_sobrantes_por_revisar: [],
  },
});

const LIDER = { cerrarCaja: true, registrarGastos: true, apartados: true, cambios: true, devoluciones: true, traslados: true, facturar: true, ajustarInventario: true };

let carga: typeof import("./caja-carga");
let caja: typeof import("./caja");
// Importar el cargador trae medio `lib/`: con la máquina cargada pasa de los 10 s que vitest le da a un `beforeAll`.
beforeAll(async () => {
  carga = await prepararCargador<typeof import("./caja-carga")>("lib/caja-carga.ts");
  caja = await import("./caja");
}, 120_000);

/** Abre Caja como lo hace la página: primero la fila de la caja y, con ella, todo lo demás. */
const abrirCaja = (o: Opciones = {}, permisos = LIDER) =>
  peticion(base(o), async () => {
    const abierta = await caja.getCajaAbiertaSinNombre(SEDE);
    return abierta ? { abierta: await carga.cargarCajaAbierta(abierta, permisos), cerrada: null } : { abierta: null, cerrada: await carga.cargarCajaCerrada(SEDE) };
  });

describe("Caja abierta: cuánto le pide a la base un líder (antes: 37 consultas en 7 rondas)", () => {
  it("25 consultas en 3 rondas, y ninguna repetida que se pueda compartir", async () => {
    const m = await abrirCaja();
    expect(m.rondas.map((r) => [...r].sort())).toEqual([
      // 1. La fila de la caja: con su id se pide todo lo demás.
      ["cajas"],
      // 2. Todo lo que solo depende de la caja y de la sede. Las sedes salen de su copia guardada (ADR-0765): en vez de leer
      //    `ubicaciones` se pregunta la versión del catálogo, una vez para toda la petición (en la pantalla ya la preguntó el marco).
      [
        "caja_movimientos",
        "cajas",
        "cambios",
        "devoluciones",
        "devoluciones",
        "rpc:buscar_separaciones",
        "rpc:fn_catalogo_version",
        "rpc:fn_categorias_gasto",
        "rpc:fn_comparativa_caja",
        "rpc:fn_comparativa_caja",
        "rpc:fn_empresas_de_sede",
        "rpc:fn_gastos_de_caja",
        "rpc:fn_gastos_ubicaciones",
        "rpc:fn_horas_de_cierre",
        "rpc:fn_nombres_personas",
        "rpc:fn_parametros_caja",
        "rpc:fn_resumen_caja",
        "rpc:fn_sobrantes_por_revisar",
        "rpc:fn_vendido_por_empresa_de_cajas",
        "rpc:fn_ventas_del_dia",
        "transferencias",
        "ventas",
      ],
      // 3. Lo que depende de una respuesta: los nombres de quienes salieron en esas filas, y las cajas abiertas del formulario de gastos
      //    (sus sedes y sus proveedores ya no son consultas: salen de la misma copia guardada).
      ["cajas", "rpc:fn_nombres_personas"],
    ]);
    expect(m.consultas).toHaveLength(25);
    expect(conteo(m.consultas)).toMatchObject({
      // Antes 5: la abierta, los cierres, dos veces lo de ADR-0186 y las abiertas del formulario de gastos.
      cajas: 3,
      // Antes 6: quién abrió la caja, y una vez para todos los demás.
      "rpc:fn_nombres_personas": 2,
      // Antes 2: la lista de 90 días sirve al mosaico y a la tarjeta de hoy.
      "rpc:fn_gastos_de_caja": 1,
      // Hoy y ayer: dos días distintos, no es la misma pregunta.
      "rpc:fn_comparativa_caja": 2,
    });
    // «Devoluciones por aprobar» solo cuenta: ya no trae las prendas, los comprobantes ni los nombres de la lista de Devoluciones.
    expect(m.consultas).not.toContain("devolucion_items");
    expect(m.consultas).not.toContain("comprobantes");
    expect(m.consultas).not.toContain("caja_traslados");
  });

  it("con una sola pregunta de nombres, cada lista sale con los suyos", async () => {
    const d = (await abrirCaja()).resultado.abierta!;
    expect(d.caja.abiertaPorNombre).toBe("Ana A.");
    expect(d.movimientos[0]).toMatchObject({ id: "m1", registradoPorNombre: "Ana A." });
    expect(d.posventa?.map((x) => [x.tipo, x.quien])).toEqual(expect.arrayContaining([["cambio", "Beto B."], ["devolucion", "Beto B."]]));
    expect(d.historial[0]).toMatchObject({ abiertaPorNombre: "Ana A.", cerradaPorNombre: "Beto B.", ubicacionNombre: "Tienda TRU" });
    expect(d.ventasDelTurno[0]).toMatchObject({ ventaId: "v1", vendedor: "Ana A." });
    expect(d.ventasSoloDeHoy).toBe(false);
  });

  it("cada cierre trae su fondo, el fondo que regía y sus traslados de su propia fila", async () => {
    const d = (await abrirCaja()).resultado.abierta!;
    expect(d.historial[0]).toMatchObject({
      montoFondo: 100,
      fondoRequerido: 150,
      aperturaEsperada: 100,
      motivoDiferenciaApertura: null,
      diferencia: -1.5,
      traslados: [{ destino: "banco", monto: 398.5, referencia: "op 123" }],
    });
    expect(d.historial[1]!.traslados).toEqual([]);
  });

  it("la tarjeta «Gastos del turno» toma los de HOY de la lista de 90 días; el mosaico usa toda", async () => {
    const d = (await abrirCaja()).resultado.abierta!;
    // El de hace un mes no entra a la tarjeta de hoy; el del cajón lleva la hora de su egreso y el de Yape no descuenta el cajón.
    expect(d.contexto.gastos?.lista.map((g) => [g.id, g.medio])).toEqual([["g-hoy-cajon", null], ["g-hoy-yape", "yape"]]);
    expect(d.contexto.gastos).toMatchObject({ total: 10, totalApp: 10 });
    // El mosaico cuenta los tres (los 90 días): los tres son del mismo concepto.
    const frecuencia = d.datosGasto!.frecuencia;
    expect(Math.max(frecuencia.vecesOtro, ...frecuencia.conceptos.map((c) => c.veces))).toBe(3);
  });

  it("los pendientes antes de cerrar salen iguales: comprobantes sin llegar a SUNAT y devoluciones por aprobar", async () => {
    const d = (await abrirCaja()).resultado.abierta!;
    expect(d.contexto.pendientes.map((x) => [x.clave, x.cantidad])).toEqual([["comprobantes", 1], ["devoluciones", 2]]);
    expect(d.contexto.disponibles).toEqual(["pendientes", "apartados", "gastos", "posventa"]);
  });
});

describe("Caja abierta: lo que tumbaba la pantalla la sigue tumbando, y lo que no, no", () => {
  it("sin los nombres no se dibuja (quién abrió, quién registró y quién cerró se exigen, como antes)", async () => {
    await expect(abrirCaja({ fallaNombres: true })).rejects.toThrow(/No se pudo leer quién/);
  });

  it("si los nombres fallan y solo los pedían las listas que los toleran (ventas, cambios y devoluciones), Caja sale sin ellos, como antes", async () => {
    const d = (await abrirCaja({ soloListasQueToleran: true })).resultado.abierta!;
    expect(d.movimientos).toEqual([]);
    expect(d.historial).toEqual([]);
    expect(d.ventasDelTurno[0]).toMatchObject({ ventaId: "v1", vendedor: null, total: 50 });
    expect(d.posventa?.map((x) => x.quien)).toEqual([null, null]);
  });

  it("si los gastos no se pueden leer, Caja sale: el mosaico en su orden de fábrica y la tarjeta dice que no pudo", async () => {
    const d = (await abrirCaja({ fallaGastos: true })).resultado.abierta!;
    expect(d.datosGasto!.frecuencia.vecesOtro).toBe(0);
    expect(d.datosGasto!.frecuencia.conceptos.every((c) => c.veces === 0 && !c.frecuente)).toBe(true);
    expect(d.contexto.gastos).toBeNull();
    expect(d.contexto.disponibles).toContain("gastos");
  });

  it("quien no ve Devoluciones ni Gastos no las pide (una cuenta no lee lo que antes no leía)", async () => {
    const m = await abrirCaja({}, { ...LIDER, cerrarCaja: false, registrarGastos: false, devoluciones: false, apartados: false, traslados: false });
    expect(m.consultas.filter((c) => c === "devoluciones")).toHaveLength(1); // solo las de esta caja, para la lista del turno
    expect(m.consultas).not.toContain("rpc:fn_gastos_de_caja");
    expect(m.consultas).not.toContain("rpc:buscar_separaciones");
    expect(m.consultas).not.toContain("transferencias");
    expect(m.resultado.abierta!.datosGasto).toBeNull();
    expect(m.resultado.abierta!.contexto.gastos).toBeNull();
  });

  it("una base sin el fondo que regía vuelve al camino de antes y el historial sale, sin ese dato", async () => {
    const m = await abrirCaja({ sinTodoJunto: true });
    const d = m.resultado.abierta!;
    expect(d.historial[0]).toMatchObject({ montoFondo: 100, fondoRequerido: null, traslados: [{ destino: "banco", monto: 398.5, referencia: "op 123" }] });
    expect(m.consultas).toContain("caja_traslados");
  });

  it("si la consulta junta de los cierres falla por lo que sea, Caja abre igual con el camino de antes y lo deja en el registro", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const d = (await abrirCaja({ sinTodoJunto: "error raro" })).resultado.abierta!;
      expect(d.historial.map((c) => c.id)).toEqual(["cerrada-1", "cerrada-2"]);
      expect(d.historial[0]).toMatchObject({ montoFondo: 100, traslados: [{ destino: "banco", monto: 398.5, referencia: "op 123" }] });
      expect(registro).toHaveBeenCalledWith(expect.stringContaining("no se pudieron leer en una sola consulta"), "algo que nadie esperaba");
    } finally {
      registro.mockRestore();
    }
  });
});

describe("Caja cerrada (antes: 10 consultas en 4 rondas)", () => {
  it("7 consultas en 3 rondas: la caja, lo que ayuda a abrir bien y los nombres de los últimos cierres", async () => {
    const m = await abrirCaja({ abierta: false });
    expect(m.rondas.map((r) => [...r].sort())).toEqual([
      ["cajas"],
      ["cajas", "rpc:fn_catalogo_version", "rpc:fn_comparativa_caja", "rpc:fn_horas_de_cierre", "rpc:fn_parametros_caja"],
      ["rpc:fn_nombres_personas"],
    ]);
    expect(m.resultado.cerrada).toMatchObject({ meta: 1000, horaCierre: "21:00", ayer: { ventas: 1 } });
    expect(m.resultado.cerrada!.ultimoCierre).toMatchObject({ id: "cerrada-1", fondoRequerido: 150, cerradaPorNombre: "Beto B." });
  });
});

// Los mismos lectores de cierres los usan el historial (`/caja/historial`), el modal por mes y Vender cuando no hay caja: ya no van
// cuatro veces a la base por cada lista.
describe("Los cierres fuera de Caja: el historial y el modal por mes (antes: 5 consultas cada uno, más las sedes)", () => {
  it("una página del historial trae los cierres con lo suyo y el total, en una consulta más los nombres", async () => {
    const m = await peticion(base(), () => caja.getCierresPagina({ ubicacionId: SEDE, soloConDiferencia: true }, 1, 20));
    expect(conteo(m.consultas)).toEqual({ cajas: 1, "rpc:fn_nombres_personas": 1, "rpc:fn_catalogo_version": 1, "rpc:fn_horas_de_cierre": 1 });
    expect(m.resultado.total).toBe(2);
    expect(m.resultado.cierres.map((c) => [c.id, c.fondoRequerido, c.cerradaPorNombre, c.traslados.length])).toEqual([
      ["cerrada-1", 150, "Beto B.", 1],
      ["cerrada-2", 150, "Beto B.", 0],
    ]);
  });

  it("los cierres de un mes, igual", async () => {
    const m = await peticion(base(), () => caja.getCierresDelMes(SEDE, { anio: 2026, mes: 12 }));
    expect(conteo(m.consultas)).toEqual({ cajas: 1, "rpc:fn_nombres_personas": 1, "rpc:fn_catalogo_version": 1, "rpc:fn_horas_de_cierre": 1 });
    expect(m.resultado.map((c) => [c.id, c.montoFondo, c.aperturaEsperada, c.abiertaPorNombre])).toEqual([
      ["cerrada-1", 100, 100, "Ana A."],
      ["cerrada-2", 100, 100, "Ana A."],
    ]);
  });

  it("y con una base sin esas columnas, el camino de antes: las cinco consultas y el mismo historial", async () => {
    const m = await peticion(base({ sinTodoJunto: true }), () => caja.getCierresPagina({}, 1, 20));
    // La consulta junta que falla, el cierre solo, lo de ADR-0186 dos veces, los traslados y los nombres.
    expect(conteo(m.consultas)).toMatchObject({ cajas: 4, caja_traslados: 1, "rpc:fn_nombres_personas": 1 });
    expect(m.resultado.cierres[0]).toMatchObject({ id: "cerrada-1", montoFondo: 100, fondoRequerido: null, traslados: [{ destino: "banco", monto: 398.5, referencia: "op 123" }] });
  });
});
