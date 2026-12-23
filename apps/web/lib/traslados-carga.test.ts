import { beforeAll, describe, expect, it, vi } from "vitest";
import { conteo, peticion, prepararCargador, type Respuestas } from "./consultas-por-pantalla-fixture";

// EL PRESUPUESTO DE CONSULTAS DE TRASLADOS (ADR-0764). El 2026-12-22 abrir Traslados le mandaba a la base 23 consultas en 6 rondas (más
// las del marco). Casi no repetía lecturas: lo que tenía eran esperas en fila. Esta prueba corre la carga de verdad contra una base de
// mentira y cuenta: si alguien vuelve a poner una lectura a esperar a otra de la que no depende, falla aquí.
//
// El caso: un líder en la tienda que recibe, con una caja en camino (su pase se abre solo) y una terminada. Los números de «antes» se
// midieron con esta misma base de mentira sobre el código del commit 7d4567194.

// Cada caso tarda milisegundos; el margen es para una máquina cargada (el pre-commit corre toda la suite a la vez).
vi.setConfig({ testTimeout: 30_000 });

const SEDE = "00000000-0000-4000-8000-0000000000a1";
const OTRA = "00000000-0000-4000-8000-0000000000a2";
const ANA = "00000000-0000-4000-8000-0000000000b1";
const BETO = "00000000-0000-4000-8000-0000000000b2";
const T1 = "00000000-0000-4000-8000-0000000000d1";
const T2 = "00000000-0000-4000-8000-0000000000d2";
const V1 = "00000000-0000-4000-8000-0000000000e1";
const V2 = "00000000-0000-4000-8000-0000000000e2";
const ahora = new Date().toISOString();

const caja = (id: string, estado: string, numero: number) => ({
  id,
  numero,
  ubicacion_origen_id: OTRA,
  ubicacion_destino_id: SEDE,
  estado,
  fecha_estimada_llegada: ahora,
  created_at: ahora,
  confirmado_en: null,
  cerrado_en: estado === "cerrada" ? ahora : null,
  nota: null,
  nota_cierre: null,
  creado_por: ANA,
  confirmado_por: null,
  cerrado_por: null,
  sububicacion_destino_id: null,
  anulado_en: null,
  anulado_por: null,
  motivo_anulacion: null,
  origen: { nombre: "Taller" },
  destino: { nombre: "Tienda TRU" },
  transferencia_items: [{ cantidad: 2, variante_id: V1, variante: { sku: null, codigo: "C1", color_codigo: "ROJ", producto_id: "p1", color: { hex: "#ff0000" }, producto: { referencia: "Blusa" } } }],
  transferencia_recepciones: [],
});

// Una página del catálogo, como la lee `getCatalogo`: de aquí salen el color y la foto de cada prenda del pase.
const varianteDelCatalogo = (id: string, hex: string | null, foto: string | null) => ({
  id,
  sku: null,
  codigo: `C-${id.slice(-2)}`,
  color_codigo: "ROJ",
  talla_id: "t1",
  precio: 50,
  activo: true,
  talla: { valor: "M" },
  producto: { id: "p1", referencia: "Blusa", categoria_id: "k1", empresa_id: "e1", categoria: { nombre: "Blusas", prefijo: "BL", familia: "superior" }, producto_fotos: foto ? [{ url: foto, color_codigo: null, orden: 1, es_principal: true }] : [] },
  color: { nombre: "Rojo", hex, tipo: "solido" },
  codigos_barras: [],
});

type Opciones = { sobranteRevisado?: boolean; noExiste?: boolean };
const base = (o: Opciones = {}): Respuestas => ({
  tablas: {
    transferencias: (c) => {
      if (c.usa("maybeSingle")) return o.noExiste ? [] : [caja(T1, "en_transito", 12)];
      const estados = c.con("in", "estado") as string[] | undefined;
      if (estados?.includes("cerrada")) return [caja(T2, "cerrada", 11)];
      return [caja(T1, "en_transito", 12)];
    },
    producto_fotos: [{ producto_id: "p1", url: "https://fotos.test/1.jpg", orden: 1, es_principal: true, color_codigo: null }],
    ubicaciones: [
      { id: SEDE, nombre: "Tienda TRU", tipo: "tienda", activo: true, meta_venta_diaria: 1000, hora_cierre: "21:00:00", whatsapp_numero: "999999999" },
      { id: OTRA, nombre: "Taller", tipo: "taller", activo: true, meta_venta_diaria: null, hora_cierre: null, whatsapp_numero: null },
    ],
    variantes: [varianteDelCatalogo(V1, "#ff0000", "https://fotos.test/1.jpg"), varianteDelCatalogo(V2, null, null)],
    productos: [{ id: "p1", marca_id: "m1", marca: { nombre: "CAYLA" } }],
    sububicaciones: [
      // Con su sede: desde ADR-0765 salen de la copia de TODAS las sububicaciones y la pantalla se queda con las de la suya.
      { id: "s1", ubicacion_id: SEDE, nombre: "Piso", tipo: "piso_venta", lugar: null },
      { id: "s2", ubicacion_id: SEDE, nombre: "Almacén", tipo: "almacen_tienda", lugar: null },
    ],
  },
  funciones: {
    fn_sobrantes_por_revisar: [],
    fn_nombres_personas: [
      { id: ANA, nombre: "Ana A." },
      { id: BETO, nombre: "Beto B." },
    ],
    fn_pedidos_por_atender: [],
    fn_pedidos_entre_sedes: [],
    fn_pedidos_con_cliente: [],
    fn_para_enviar: [],
    fn_horas_de_cierre: [{ ubicacion_id: SEDE, hora_cierre: "21:00:00", tiene_horario: true }],
    fn_traslados_sin_guia: [],
    fn_traslado_lineas: [
      { variante_id: V1, sku: "", referencia: "Blusa", talla: "M", color: "Rojo", codigo: "C1", cantidad_enviada: 2, cantidad_recibida: null, diferencia: null, ingresado: false },
      { variante_id: V2, sku: "", referencia: "Blusa", talla: "L", color: "Estampado", codigo: "C2", cantidad_enviada: 1, cantidad_recibida: null, diferencia: null, ingresado: false },
      { variante_id: "no-esta-en-el-catalogo", sku: "", referencia: "Vieja", talla: null, color: "Azul", codigo: null, cantidad_enviada: 1, cantidad_recibida: null, diferencia: null, ingresado: false },
    ],
    fn_sobrantes_de_traslado: o.sobranteRevisado ? [{ id: "x1", variante_id: V1, cantidad: 1, estado: "encontrada", creado_en: ahora, revisado_en: ahora, revisado_por: BETO, nota_revision: null }] : [],
    fn_catalogo_version: 7,
    fn_traslado_precios_taller: { total_precio: 100, ve_costo: false, total_costo: null },
    fn_precios_en_sede: [],
  },
});

const LIDER = { ubicacionId: SEDE, terminal: false, veExistencias: true };

let carga: typeof import("./traslados-carga");
let billetera: typeof import("./traslados-billetera");
let pases: typeof import("./traslados-pases-reglas");
let traslados: typeof import("./traslados");
// Importar el cargador trae medio `lib/`: con la máquina cargada pasa de los 10 s que vitest le da a un `beforeAll`.
beforeAll(async () => {
  carga = await prepararCargador<typeof import("./traslados-carga")>("lib/traslados-carga.ts");
  billetera = await import("./traslados-billetera");
  pases = await import("./traslados-pases-reglas");
  traslados = await import("./traslados");
}, 120_000);

/** Lo que hace `(billetera)/page.tsx`: con la billetera ya leída, abre el pase de lo primero que te toca. */
async function paseQueSeAbreSolo() {
  const b = await billetera.getBilleteraDeLaSede(SEDE, true);
  const inicial = pases.paseInicial(b.pases);
  return inicial ? carga.cargarPaseDeTraslado(inicial.id, LIDER) : null;
}
/** Abre `/inventario/traslados` como lo monta Next: el marco de la billetera (el layout) y la página, a la vez. */
const abrirTraslados = (o: Opciones = {}, respuestas: Respuestas = base(o)) =>
  peticion(respuestas, async () => {
    const [marco, pase] = await Promise.all([carga.cargarBilleteraDeTraslados(SEDE, true), paseQueSeAbreSolo()]);
    return { marco, pase };
  });

describe("Traslados: cuánto le pide a la base un líder (antes: 23 consultas en 6 rondas)", () => {
  it("20 consultas en 4 rondas", async () => {
    const m = await abrirTraslados();
    expect(m.rondas.map((r) => [...r].sort())).toEqual([
      // 1. La billetera: las cajas, los pedidos entre sedes y lo que salió sin guía. Las sedes salen de su copia guardada (ADR-0765):
      //    en vez de leer `ubicaciones` se pregunta la versión del catálogo, una vez para toda la petición.
      [
        "rpc:fn_catalogo_version",
        "rpc:fn_horas_de_cierre",
        "rpc:fn_para_enviar",
        "rpc:fn_pedidos_con_cliente",
        "rpc:fn_pedidos_entre_sedes",
        "rpc:fn_pedidos_por_atender",
        "rpc:fn_sobrantes_por_revisar",
        "rpc:fn_traslados_sin_guia",
        "transferencias",
        "transferencias",
      ],
      // 2. Las fotos y los nombres de las cajas de la billetera.
      ["producto_fotos", "rpc:fn_nombres_personas"],
      // 3. El pase de la primera caja: su fila y lo que no depende de ella.
      ["rpc:fn_traslado_precios_taller", "transferencias", "ubicaciones"],
      // 4. Lo que depende de la fila: sus prendas y nombres, y los precios de sus dos sedes, todo junto. Los lugares de la sede
      //    destino ya no son una consulta: salen de la copia de las sububicaciones (ADR-0765).
      ["rpc:fn_nombres_personas", "rpc:fn_precios_en_sede", "rpc:fn_precios_en_sede", "rpc:fn_sobrantes_de_traslado", "rpc:fn_traslado_lineas"],
    ]);
    expect(m.consultas).toHaveLength(20);
    // El pase ya no va a `variantes` por el color y la foto de sus prendas: salen del catálogo, que ya tiene en la mano (aquí, de su
    // copia guardada: por eso no hay ni una consulta a `variantes`, y el color y la foto están).
    expect(m.consultas).not.toContain("variantes");
    expect(m.resultado.pase!.traslado.lineas[0]).toMatchObject({ varianteId: V1, colorHex: "#ff0000", fotoUrl: "https://fotos.test/1.jpg" });
  });

  it("el color y la foto de cada prenda salen del catálogo, con la misma regla de siempre", async () => {
    // Con la copia del catálogo fría se lee de verdad (una página de `variantes` y las marcas de `productos`): de ahí salen.
    const m = await abrirTraslados({}, { ...base(), copiaFria: true });
    expect(conteo(m.consultas)).toMatchObject({ variantes: 1, productos: 2 });
    const lineas = m.resultado.pase!.traslado.lineas;
    expect(lineas.map((l) => [l.varianteId, l.colorHex, l.fotoUrl])).toEqual([
      [V1, "#ff0000", "https://fotos.test/1.jpg"],
      // Un color que no es un color (Estampado) no tiene hex, y la prenda todavía no tiene foto: `null`, no «no se pudo leer».
      [V2, null, null],
      // Una prenda que el catálogo no trae: sin dato (`undefined`), y la celda cae al nombre del color en texto.
      ["no-esta-en-el-catalogo", undefined, null],
    ]);
  });

  it("llega lo que el pase dibuja: nombres, lugares de la sede destino y «Lo siguiente»", async () => {
    const pase = (await abrirTraslados()).resultado.pase!;
    expect(pase.traslado).toMatchObject({ id: T1, creadoPorNombre: "Ana A.", ubicacionOrigenNombre: "Taller", ubicacionDestinoNombre: "Tienda TRU" });
    expect(pase.sububicaciones.map((s) => s.tipo)).toEqual(["piso_venta", "almacen_tienda"]);
    expect(pase.esDestino).toBe(true);
    expect(pase.whatsapps.get(SEDE)).toBe("999999999");
    expect(pase.preciosTaller).toEqual({ veCosto: false, totalPrecio: 100, totalCosto: null });
  });

  it("quién revisó un sobrante se pregunta a la par, sin otra ronda", async () => {
    const m = await abrirTraslados({ sobranteRevisado: true });
    expect(m.rondas).toHaveLength(5);
    expect(m.rondas[4]).toEqual(["rpc:fn_nombres_personas"]);
    expect(m.resultado.pase!.traslado.sobrantes).toEqual([expect.objectContaining({ id: "x1", revisadoPorNombre: "Beto B." })]);
  });

  it("un traslado que no existe no pide nada más que su fila", async () => {
    const m = await peticion(base({ noExiste: true }), () => carga.cargarPaseDeTraslado(T1, LIDER));
    expect(m.resultado).toBeNull();
    for (const c of ["rpc:fn_traslado_lineas", "rpc:fn_sobrantes_de_traslado", "sububicaciones", "rpc:fn_precios_en_sede"]) expect(m.consultas).not.toContain(c);
  });
});

describe("Traslados: lo que el marco de toda pantalla ya leyó no se vuelve a pedir", () => {
  it("lo contado de más por revisar (`fn_sobrantes_por_revisar`) se pregunta una vez para el contador del menú y la billetera (antes, dos)", async () => {
    const m = await peticion(base(), async () => {
      // Lo que hace el marco (`app/(app)/layout.tsx`) en una carga completa, a la par de la página.
      const [menu] = await Promise.all([traslados.getNumeroDelMenuTraslados(SEDE, true), carga.cargarBilleteraDeTraslados(SEDE, true)]);
      return menu;
    });
    expect(conteo(m.consultas)).toMatchObject({ "rpc:fn_sobrantes_por_revisar": 1, "rpc:fn_pedidos_por_atender": 1 });
  });
});

// `getTrasladoDetalle` también lo leen las pantallas de la guía de remisión, que no tienen el catálogo en la mano.
describe("El detalle de un traslado fuera del pase (las pantallas de la guía)", () => {
  it("sin catálogo, el color y la foto siguen saliendo de la base; y quién revisó un sobrante se pregunta a la par (antes, después)", async () => {
    const m = await peticion(base({ sobranteRevisado: true }), () => traslados.getTrasladoDetalle(T1));
    expect(m.rondas.map((r) => [...r].sort())).toEqual([
      ["transferencias"],
      ["rpc:fn_nombres_personas", "rpc:fn_sobrantes_de_traslado", "rpc:fn_traslado_lineas"],
      ["rpc:fn_nombres_personas", "variantes"],
    ]);
    expect(m.resultado!.lineas.map((l) => [l.varianteId, l.colorHex, l.fotoUrl])).toEqual([
      [V1, "#ff0000", "https://fotos.test/1.jpg"],
      [V2, null, null],
      ["no-esta-en-el-catalogo", undefined, null],
    ]);
    expect(m.resultado!.sobrantes[0]).toMatchObject({ id: "x1", revisadoPorNombre: "Beto B." });
  });
});
