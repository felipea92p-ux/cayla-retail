import { beforeAll, describe, expect, it, vi } from "vitest";
import { conteo, peticion, prepararCargador, type Respuestas } from "./consultas-por-pantalla-fixture";

// EL PRESUPUESTO DE CONSULTAS DE RECIBIR (ADR-0764). El 2026-12-22 abrir «Recibir mercadería» le mandaba a la base 26 consultas en 8
// rondas (más las del marco), y casi la mitad eran para cosas que la pantalla de hoy no dibuja. Esta prueba corre la carga de verdad
// contra una base de mentira y cuenta: si vuelve a pedir de más, o pone a esperar una lectura que no depende de otra, falla aquí.
//
// El caso: un líder (ve el dinero de Compras, puede agregar proveedores) en una tienda, con la base que cuenta primero (ADR-0393), un
// envío sin aviso abierto y dos lotes ya recibidos. Los números de «antes» se midieron con esta misma base de mentira sobre el código
// del commit 7d4567194.

// Cada caso tarda milisegundos; el margen es para una máquina cargada (el pre-commit corre toda la suite a la vez).
vi.setConfig({ testTimeout: 30_000 });

const SEDE = "00000000-0000-4000-8000-0000000000a1";
const ANA = "00000000-0000-4000-8000-0000000000b1";
const ENVIO = "00000000-0000-4000-8000-0000000000e1";
const ENVIO_DE_UN_LOTE = "00000000-0000-4000-8000-0000000000e2";
const COMPRA = "00000000-0000-4000-8000-0000000000f1";
const ahora = new Date().toISOString();

const lote = (n: number, despachoId: string | null) => ({
  id: `lote-${n}`,
  fecha_recepcion: ahora,
  numero_guia: null,
  nota: despachoId ? "Envío ENV-000012" : null,
  recibido_por: ANA,
  proveedor_id: "pr1",
  despacho_id: despachoId,
  ubicacion: { nombre: "Tienda TRU" },
  proveedor: { nombre: "Proveedor" },
});

type Opciones = { sinContarPrimero?: boolean; sinPortada?: boolean; sinColumnaDeEnvio?: boolean | "error raro"; fallaCatalogo?: boolean };
const base = (o: Opciones = {}): Respuestas => ({
  tablas: {
    // Con `activo`: desde ADR-0765 salen de la copia guardada de TODOS los proveedores y la pantalla se queda con los activos.
    proveedores: [
      { id: "pr1", nombre: "Proveedor", ruc: null, rubros: ["telas"], activo: true },
      { id: "pr2", nombre: "Proveedor que ya no", ruc: null, rubros: ["avíos"], activo: false },
    ],
    marcas: [{ id: "m1", nombre: "CAYLA", activo: true }],
    marca_proveedores: [{ marca_id: "m1", proveedor_id: "pr1" }],
    transferencias: [],
    lotes: (c) => {
      // Una base que todavía no tiene `lotes.despacho_id`: la consulta con esa columna falla y se pide sin ella.
      if (o.sinColumnaDeEnvio === "error raro" && c.columnas.includes("despacho_id")) return { error: { message: "algo que nadie esperaba", code: "PGRST100" } };
      if (o.sinColumnaDeEnvio && c.columnas.includes("despacho_id")) return { error: { message: "column lotes.despacho_id does not exist", code: "42703" } };
      return [lote(1, ENVIO_DE_UN_LOTE), lote(2, null)].map((l) => (c.columnas.includes("despacho_id") ? l : { ...l, despacho_id: undefined }));
    },
    movimientos: [
      { lote_id: "lote-1", cantidad: 3, compra_item_id: null, compra_item: null, variante: null },
      { lote_id: "lote-2", cantidad: 2, compra_item_id: "ci1", compra_item: { compra_id: COMPRA, compra: { documento: "F001-1" } }, variante: null },
    ],
    compras_resumen: [{ id: COMPRA, condicion: "contado", fecha_vencimiento: null, estado_pago: "pagada", vencida: false, subtotal: 100, igv: 18, total: 118, pagado: 118, saldo: 0, notas_credito: 0 }],
    compra_items_resumen: [{ id: "ci1", costo_unitario: 10, subtotal: 100 }],
    productos: [{ id: "p1", referencia: "Blusa" }],
    // El catálogo entero se lee de `variantes` con sus códigos de barras; las líneas de una factura, sin ellos.
    variantes: (c) => (o.fallaCatalogo && c.columnas.includes("codigos_barras") ? { error: { message: "se cayó" } } : [{ id: "v1", sku: null, codigo: "C1", talla: { valor: "M" }, color: { nombre: "Rojo" } }]),
    compra_notas_credito: [],
  },
  funciones: {
    fn_consignantes: [{ id: "c1", nombre: "BHKM", sigla: "BHKM" }],
    fn_catalogo_version: 7,
    fn_empresas_de_sede: [{ id: "e1", clave: "cayla", nombre: "CAYLA", orden: 1 }],
    listar_compras_operativo: [
      { id: COMPRA, proveedor_id: "pr1", proveedor_nombre: "Proveedor", proveedor_ruc: null, tipo: "factura", documento: "F001-1", fecha_emision: "2026-12-01", estado: "vigente", nota: null, created_at: ahora, facturado_cantidad: 10, recibido_cantidad: 0, estado_recepcion: "sin_recibir", cerrado_cantidad: 0, asignado_aqui: 10, recibido_aqui: 0, cerrado_aqui: 0 },
    ],
    lineas_compra_operativo: [{ id: "ci1", compra_id: COMPRA, producto_id: "p1", variante_id: "v1", descripcion: null, cantidad: 10, recibido: 0, cerrado: 0, pendiente: 10, asignado_aqui: 10, recibido_aqui: 0, cerrado_aqui: 0, otras_tiendas: [] }],
    fn_llegada_de_lotes: [{ lote_id: "lote-1", abierto_en: ahora }],
    fn_nombres_personas: [{ id: ANA, nombre: "Ana A." }],
    recepciones_sin_comprobante: [{ lote_id: "lote-1", fecha_recepcion: ahora, unidades: 3, costo_unitario_promedio: null, sin_costo: true }],
    fn_envios_por_recibir: [{ id: ENVIO, numero: 12, estado: "abierto", lineas: 0, ordenes: [], unidades: 0 }],
    fn_ordenes_directas_por_recibir: [],
    fn_recepcion_pendientes: o.sinContarPrimero ? { error: { message: "Could not find the function retail.fn_recepcion_pendientes", code: "PGRST202" } } : [{ por_separar: 0, por_detallar: 0, por_crear: 0, total: 0, envios: [] }],
    fn_envios_a_medias: [],
    fn_compras_pagadas_hacia: [],
    fn_envio_conteos: {},
    fn_portada_de_recibir: o.sinPortada ? { error: { message: "Could not find the function retail.fn_portada_de_recibir", code: "PGRST202" } } : [{ id: ENVIO, estado: "abierto", sin_aviso: true, contadas: 3, en_stock: 1, faltan: 2 }],
    resumen_recepciones: [{}],
    listar_recepciones_compras: [{ lote_id: "lote-1", fecha_recepcion: ahora, proveedor_id: "pr1", compra_id: COMPRA }],
  },
});

const LIDER = { ubicacionId: SEDE, enTienda: true, verMontos: true };

let carga: typeof import("./recibir-carga");
// Importar el cargador trae medio `lib/`: con la máquina cargada pasa de los 10 s que vitest le da a un `beforeAll`.
beforeAll(async () => {
  carga = await prepararCargador<typeof import("./recibir-carga")>("lib/recibir-carga.ts");
}, 120_000);

describe("Recibir ▸ «Llegó mercadería», la vista que abre (antes: 26 consultas en 8 rondas)", () => {
  it("16 consultas en 2 rondas", async () => {
    const m = await peticion(base(), () => carga.cargarLlegada({ ...LIDER, puedeAgregarProveedor: true }));
    expect(m.rondas.map((r) => [...r].sort())).toEqual([
      // 1. Todo lo que solo depende de la sede.
      [
        "lotes",
        "marca_proveedores",
        "rpc:fn_catalogo_version",
        "rpc:fn_consignantes",
        "rpc:fn_envios_por_recibir",
        "rpc:fn_ordenes_directas_por_recibir",
        "rpc:fn_portada_de_recibir",
        "rpc:fn_recepcion_pendientes",
        "rpc:listar_compras_operativo",
        "rpc:recepciones_sin_comprobante",
        "transferencias",
      ],
      // 2. Lo que depende de una respuesta: lo de cada lote recibido y lo de la puerta que cuenta primero.
      ["movimientos", "rpc:fn_compras_pagadas_hacia", "rpc:fn_envios_a_medias", "rpc:fn_llegada_de_lotes", "rpc:fn_nombres_personas"],
    ]);
    expect(m.consultas).toHaveLength(16);
  });

  it("la puerta de hoy no pide lo que no dibuja: ni el catálogo, ni «Llegó esta semana», ni los rubros", async () => {
    const m = await peticion(base(), () => carga.cargarLlegada({ ...LIDER, puedeAgregarProveedor: true }));
    expect(m.consultas).not.toContain("rpc:fn_empresas_de_sede");
    // Antes: `lotes` cuatro veces (dos listas, cada una con su segunda ida por el envío) y `proveedores` dos (el directorio y los rubros).
    expect(conteo(m.consultas)).toMatchObject({ lotes: 1, movimientos: 1, "rpc:fn_llegada_de_lotes": 1, "rpc:fn_nombres_personas": 1 });
    // Los proveedores y las marcas salen de su copia guardada (ADR-0765): se pregunta la versión, una vez, y ninguna de las dos listas.
    expect(conteo(m.consultas)).toMatchObject({ "rpc:fn_catalogo_version": 1 });
    for (const lista of ["proveedores", "marcas"]) expect(m.consultas).not.toContain(lista);
    // Con la copia fría todo lo guardado se lee de verdad: ahí se ve que esas dos listas sí se piden y que el catálogo (`variantes`), no.
    const fria = await peticion({ ...base(), copiaFria: true }, () => carga.cargarLlegada({ ...LIDER, puedeAgregarProveedor: true }));
    expect(conteo(fria.consultas)).toMatchObject({ proveedores: 1, marcas: 1 });
    expect(fria.consultas).not.toContain("variantes");
    expect(m.resultado.deLaPuertaDeAntes).toBeNull();
    expect(m.resultado.contando.disponible).toBe(true);
  });

  it("llega lo mismo que la pantalla dibuja", async () => {
    const d = (await peticion(base(), () => carga.cargarLlegada({ ...LIDER, puedeAgregarProveedor: true }))).resultado;
    expect(d.consignantes).toEqual([{ id: "c1", nombre: "BHKM", sigla: "BHKM" }]);
    expect(d.proveedores.map((p) => p.nombre)).toEqual(["Proveedor"]);
    expect(d.porRecibir.filas.map((c) => c.documento)).toEqual(["F001-1"]);
    expect(d.deOrdenes?.envios.map((e) => e.id)).toEqual([ENVIO]);
    expect(d.portada?.[ENVIO]).toMatchObject({ contadas: 3, enStock: 1, faltan: 2 });
    expect(d.conteosSinAviso.size).toBe(0);
    expect(d.costos).toEqual({ "lote-1": { costo: null, sinCosto: true } });
    // Cada lote con su envío (de su propia fila), cuándo llegó, quién lo recibió y sus unidades.
    expect(d.recibidos.map((r) => [r.loteId, r.despachoId, r.envioNumero !== null, r.llegoEn, r.recibidoPor, r.unidades, r.conFactura, r.documento])).toEqual([
      ["lote-1", ENVIO_DE_UN_LOTE, true, ahora, "Ana A.", 3, false, null],
      ["lote-2", null, false, null, "Ana A.", 2, true, "F001-1"],
    ]);
  });

  it("la web publicada antes que la migración de la portada: lo contado se pide envío por envío, como antes, y la portada queda en nada", async () => {
    const m = await peticion(base({ sinPortada: true }), () => carga.cargarLlegada({ ...LIDER, puedeAgregarProveedor: true }));
    expect(m.rondas).toHaveLength(2);
    expect(conteo(m.consultas)).toMatchObject({ "rpc:fn_envio_conteos": 1 });
    expect(m.resultado.portada).toBeNull();
    expect([...m.resultado.conteosSinAviso.keys()]).toEqual([ENVIO]);
  });

  it("quien no está en una tienda no pregunta por la consignación, y quien no ve el dinero no pide los costos", async () => {
    const m = await peticion(base(), () => carga.cargarLlegada({ ubicacionId: SEDE, enTienda: false, verMontos: false, puedeAgregarProveedor: false }));
    expect(m.consultas).not.toContain("rpc:fn_consignantes");
    expect(m.consultas).not.toContain("rpc:recepciones_sin_comprobante");
    expect(m.resultado.consignantes).toBeNull();
    expect(m.resultado.costos).toBeUndefined();
  });
});

describe("Recibir ▸ la puerta de antes (una base que todavía no cuenta primero) sigue completa", () => {
  it("ahí sí se piden el catálogo, «Llegó esta semana» y los rubros, y no lo de la puerta de hoy", async () => {
    const m = await peticion(base({ sinContarPrimero: true }), () => carga.cargarLlegada({ ...LIDER, puedeAgregarProveedor: true }));
    const d = m.resultado;
    expect(d.contando).toEqual({ disponible: false, pendientes: null });
    expect(d.deLaPuertaDeAntes?.rubrosEnUso).toEqual(["telas"]);
    expect(d.deLaPuertaDeAntes?.recientes.map((r) => r.loteId)).toEqual(["lote-1", "lote-2"]);
    expect(m.consultas).toContain("rpc:fn_catalogo_version");
    expect(m.consultas).not.toContain("rpc:fn_envios_a_medias");
    expect(m.consultas).not.toContain("rpc:fn_compras_pagadas_hacia");
    expect(m.consultas).not.toContain("rpc:fn_envio_conteos");
    expect(d.aMedias).toEqual([]);
    expect(d.comprasPagadas).toEqual([]);
    expect(d.conteosSinAviso.size).toBe(0);
  });
});

describe("Recibir: lo recibido, con una base que todavía no dice de qué envío salió cada lote", () => {
  it("se pide el lote sin esa columna y cada uno queda como llegada sin envío, como antes", async () => {
    const d = (await peticion(base({ sinColumnaDeEnvio: true }), () => carga.cargarLlegada({ ...LIDER, puedeAgregarProveedor: true }))).resultado;
    expect(d.recibidos.map((r) => [r.loteId, r.despachoId, r.envioNumero, r.unidades])).toEqual([
      ["lote-1", null, null, 3],
      ["lote-2", null, null, 2],
    ]);
  });
});

describe("Recibir: si la consulta del lote con su envío falla por lo que sea", () => {
  it("la lista sale igual con la consulta de siempre, y queda en el registro", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const d = (await peticion(base({ sinColumnaDeEnvio: "error raro" }), () => carga.cargarLlegada({ ...LIDER, puedeAgregarProveedor: true }))).resultado;
      expect(d.recibidos.map((r) => [r.loteId, r.despachoId, r.unidades])).toEqual([
        ["lote-1", null, 3],
        ["lote-2", null, 2],
      ]);
      expect(registro).toHaveBeenCalledWith("El envío de cada lote recibido:", "algo que nadie esperaba");
    } finally {
      registro.mockRestore();
    }
  });
});

describe("Recibir ▸ las otras dos vistas", () => {
  it("«Recibidas» (antes: 16 consultas en 6 rondas): 13 en 3, sin preguntar por la consignación", async () => {
    const m = await peticion(base(), () => carga.cargarRecibidas({ ...LIDER, filtros: {}, limite: 30 }));
    expect(m.rondas.map((r) => [...r].sort())).toEqual([
      ["lotes", "lotes", "rpc:fn_catalogo_version", "rpc:listar_recepciones_compras", "rpc:recepciones_sin_comprobante", "rpc:resumen_recepciones"],
      ["movimientos", "movimientos", "rpc:fn_llegada_de_lotes", "rpc:fn_llegada_de_lotes", "rpc:fn_nombres_personas", "rpc:fn_nombres_personas"],
      // A qué envío pertenece cada guía de la lista contra factura (`getEnviosDeLotes`): depende de esa lista.
      ["lotes"],
    ]);
    // Las dos listas son preguntas distintas (todas las sedes con factura; esta sede sin factura): no se comparten.
    expect(m.resultado.recientes.map((r) => r.loteId)).toEqual(["lote-2"]);
    expect(m.resultado.sinFactura.map((r) => r.loteId)).toEqual(["lote-1"]);
  });

  it("«Contra una factura» (antes: 12 consultas en 6 rondas): 10 en 5, sin preguntar por la consignación", async () => {
    const m = await peticion(base(), () => carga.cargarContraFactura({ ...LIDER, filtros: {}, cursor: null, puedeReclamar: true }));
    expect(m.consultas).toHaveLength(10);
    expect(m.rondas).toHaveLength(5);
    expect(m.consultas).not.toContain("rpc:fn_consignantes");
    expect(m.resultado.lineasCompletas.map((l) => [l.referencia, l.costoUnitario])).toEqual([["Blusa", 10]]);
  });

  it("un catálogo que no se puede leer tumba la vista que lo dibuja (contra factura, como antes) y no la que no lo pide (la puerta de hoy)", async () => {
    const sinCatalogo = { ...base({ fallaCatalogo: true }), copiaFria: true };
    await expect(peticion(sinCatalogo, () => carga.cargarContraFactura({ ...LIDER, filtros: {}, cursor: null, puedeReclamar: true }))).rejects.toThrow(/No se pudo leer el catálogo/);
    await expect(peticion(sinCatalogo, () => carga.cargarLlegada({ ...LIDER, puedeAgregarProveedor: true }))).resolves.toMatchObject({ resultado: { deLaPuertaDeAntes: null } });
    // Y en la puerta de antes, que sí lo dibuja, sigue tumbándola.
    await expect(peticion({ ...base({ fallaCatalogo: true, sinContarPrimero: true }), copiaFria: true }, () => carga.cargarLlegada({ ...LIDER, puedeAgregarProveedor: true }))).rejects.toThrow(/No se pudo leer el catálogo/);
  });
});
