import { describe, expect, it } from "vitest";
import type { GrupoParaEnviar } from "./para-enviar-reglas";
import type { ClientePedido } from "./pedidos-con-cliente-reglas";
import type { PedidoEntreSedes } from "./pedidos-entre-sedes-reglas";
import type { LineaTraslado, TrasladoDetalle } from "./traslados";
import {
  billeteraAlSellar,
  cajaAlSellar,
  componerBilletera,
  ordenarBilletera,
  pedidoAlSellar,
  type Billetera,
  type CodigosDeSede,
} from "./traslados-billetera-reglas";
import { codigoDeSede, datosDeDetalle, textoDelAnillo, vistaDelPase, type DatosPase } from "./traslados-pases-reglas";
import { vistaDelPedido } from "./traslados-pedidos-pases-reglas";
import type { ContextoTraslados } from "./traslados-reglas";

// Martes 6 de octubre de 2026, 10:40 en Lima (15:40 UTC), como en las pruebas de los pases.
const AHORA = "2026-10-06T15:40:00.000Z";
const TRU = "tru";
const LIM = "lim";
const TALLER = "taller";
const iso = (dia: number, hhmm: string) => new Date(`2026-10-${String(dia).padStart(2, "0")}T${hhmm}:00-05:00`).toISOString();
const NOMBRES: Record<string, string> = { [TRU]: "Tienda TRU", [LIM]: "Tienda LIM", [TALLER]: "Taller", aqp: "Tienda AQP" };
const codigo: CodigosDeSede = Object.assign((u: { id: string; nombre: string }) => codigoDeSede({ nombre: u.nombre, tipo: u.id === TALLER ? "taller" : "tienda" }), {
  nombreDe: (id: string) => NOMBRES[id] ?? "Tu sede",
});

function caja(p: Partial<DatosPase> = {}): DatosPase {
  return {
    id: "t1",
    numero: 32,
    ubicacionOrigenId: TALLER,
    ubicacionOrigenNombre: "Taller",
    ubicacionDestinoId: TRU,
    ubicacionDestinoNombre: "Tienda TRU",
    estado: "en_transito",
    fechaEstimadaLlegada: iso(7, "11:00"),
    creadoEn: iso(6, "08:10"),
    confirmadoEn: null,
    cerradoEn: null,
    anuladoEn: null,
    nota: null,
    unidadesEnviadas: 8,
    unidadesRecibidas: 0,
    lineas: 4,
    lineasContadas: 0,
    cerradoConDiferencia: false,
    creadoPorNombre: "Marco A.",
    fotos: [],
    colores: [],
    referencias: ["Pantalón Chala"],
    skus: ["PAN-1"],
    ...p,
  };
}

const pedido = (p: Partial<PedidoEntreSedes> = {}): PedidoEntreSedes => ({
  grupoId: "g1",
  direccion: "me_piden",
  otraSede: "Tienda LIM",
  otraSedeId: LIM,
  estado: "pedido",
  creadoEn: iso(6, "09:00"),
  creadoPorNombre: "Sandra",
  nota: null,
  trasladoId: null,
  trasladoNumero: null,
  canceladoMotivo: null,
  lineas: [{ pedidoId: "p1", varianteId: "v1", producto: "Blusa Emma", color: "Negro", talla: "S", sku: "CMS-1", cantidad: 2, estado: "pedido", disponibleEnOrigen: 5 }],
  cliente: null,
  ...p,
});

const paraEnviar = (destinoId: string): GrupoParaEnviar => ({ destinoId, destino: NOMBRES[destinoId], prendas: [], total: 3, enviables: 3 });

describe("componerBilletera", () => {
  // Un líder que no puede cerrar diferencias (para que una caja de Te llegan no le pida nada) y una de cada cosa.
  const ctx: ContextoTraslados = { miUbicacionId: TRU, puedeCerrarDiferencia: false, ahoraIso: AHORA };
  const b = componerBilletera({
    cajas: [
      caja({ id: "manana", numero: 35 }),
      caja({ id: "dif", numero: 31, estado: "recibido_con_diferencia", confirmadoEn: iso(6, "09:12"), unidadesRecibidas: 7, lineasContadas: 4 }),
      caja({ id: "cerrada", numero: 29, estado: "cerrada", creadoEn: iso(3, "10:00"), cerradoEn: iso(4, "16:15") }),
      caja({ id: "enviada", numero: 36, ubicacionOrigenId: TRU, ubicacionOrigenNombre: "Tienda TRU", ubicacionDestinoId: LIM, ubicacionDestinoNombre: "Tienda LIM" }),
      caja({ id: "atrasada", numero: 32, fechaEstimadaLlegada: iso(6, "09:30"), creadoEn: iso(5, "16:00") }),
      caja({ id: "anulada", numero: 30, ubicacionOrigenId: TRU, ubicacionOrigenNombre: "Tienda TRU", ubicacionDestinoId: LIM, ubicacionDestinoNombre: "Tienda LIM", estado: "anulada", creadoEn: iso(5, "10:00"), anuladoEn: iso(6, "10:00") }),
      caja({ id: "antes", numero: 37, ubicacionOrigenId: TRU, ubicacionOrigenNombre: "Tienda TRU", ubicacionDestinoId: LIM, ubicacionDestinoNombre: "Tienda LIM", fechaEstimadaLlegada: iso(6, "18:00") }),
    ],
    pedidos: [
      pedido({ grupoId: "hoy", creadoEn: iso(6, "08:00") }),
      pedido({ grupoId: "salio", estado: "en_camino", trasladoId: "x", trasladoNumero: 40 }),
      pedido({ grupoId: "ayer", creadoEn: iso(5, "12:00") }),
      pedido({ grupoId: "pedi", direccion: "pedi" }),
      pedido({ grupoId: "llego", direccion: "pedi", estado: "recibido", creadoEn: iso(2, "12:00") }),
    ],
    paraEnviar: [paraEnviar(LIM), paraEnviar("aqp")],
    tePiden: 2,
    ctx,
    codigo,
    vacios: 1,
    terminadasAcotadas: false,
  });
  const ids = (p: keyof typeof b.pases) => b.pases[p].map((x) => x.id);

  it("Te llegan: primero lo que te toca recibir (lo que espera hace más), después lo que pediste y al final lo demás", () => {
    expect(ids("llegan")).toEqual(["atrasada", "manana", "pedido-pedi", "dif"]);
  });
  it("Envías: primero lo que te piden (lo más viejo arriba), lo que subiste para enviar y al final las cajas (la que llega antes primero)", () => {
    expect(ids("envias")).toEqual(["pedido-ayer", "pedido-hoy", "enviar-lim", "enviar-aqp", "antes", "enviada"]);
  });
  it("Terminadas: las cajas (la más reciente primero) y después los pedidos; lo que te pidieron y ya salió no se repite", () => {
    expect(ids("terminadas")).toEqual(["anulada", "cerrada", "pedido-llego"]);
    expect(Object.values(b.pases).flat().some((x) => x.id === "pedido-salio")).toBe(false);
  });
  it("el contador y el anillo cuentan sobre los mismos pases: lo que te toca recibir, lo que te piden y lo hecho hoy", () => {
    expect(b.porHacer).toEqual({ llegan: 2, envias: 2, terminadas: 0 });
    expect(b.anillo).toMatchObject({ porRecibir: 2, tePiden: 2, hechas: 1, pendientes: 4, total: 5 });
    expect(b.pases.terminadas.find((x) => x.id === "anulada")?.hechaHoy).toBe(true);
    expect(b).toMatchObject({ vacios: 1, terminadasAcotadas: false, ahoraIso: AHORA });
  });
  it("cada pase dice su código de sede y el buscador mira el código («TRU», «Taller»)", () => {
    const atrasada = b.pases.llegan[0];
    expect([atrasada.codigoOrigen, atrasada.codigoDestino]).toEqual(["Taller", "TRU"]);
    expect(atrasada.buscable.ubicacionOrigenNombre).toBe("Taller Taller");
  });
});

describe("ordenarBilletera", () => {
  it("vuelve a dar el mismo orden: ordenar lo ya ordenado no mueve nada", () => {
    const ctx: ContextoTraslados = { miUbicacionId: TRU, puedeCerrarDiferencia: true, ahoraIso: AHORA };
    const b = componerBilletera({
      cajas: [caja({ id: "a" }), caja({ id: "b", numero: 33, fechaEstimadaLlegada: iso(5, "10:00") }), caja({ id: "c", numero: 34, estado: "recibido_con_diferencia", confirmadoEn: iso(6, "08:00") })],
      pedidos: [pedido({ grupoId: "p", direccion: "pedi" })],
      paraEnviar: [],
      tePiden: 0,
      ctx,
      codigo,
      vacios: 0,
      terminadasAcotadas: false,
    });
    expect(ordenarBilletera(b.pases.llegan).map((x) => x.id)).toEqual(b.pases.llegan.map((x) => x.id));
    expect(ordenarBilletera([...b.pases.llegan].reverse()).map((x) => x.id)).toEqual(b.pases.llegan.map((x) => x.id));
  });
});

describe("al sellar, la billetera es la que armará la página nueva (2026-12-07)", () => {
  // La caja Nº 32 viene del Taller a TRU (4 tipos, 2 de cada uno); quien mira está en TRU y puede cerrar con diferencia. Cada caso
  // arma la billetera de antes, sella con lo que hizo la persona y compara con la billetera que el servidor armaría con la base
  // como queda (`enLaBase`, armada a mano).
  const ctx: ContextoTraslados = { miUbicacionId: TRU, puedeCerrarDiferencia: true, ahoraIso: AHORA };
  const TIPOS = ["a", "b", "c", "d"];
  const linea = (varianteId: string, p: Partial<LineaTraslado> = {}): LineaTraslado => ({
    varianteId,
    sku: `PAN-${varianteId}`,
    referencia: "Pantalón Chala",
    talla: "M",
    color: "Negro",
    codigo: null,
    cantidadEnviada: 2,
    cantidadRecibida: null,
    diferencia: -2,
    ingresado: false,
    colorHex: null,
    fotoUrl: null,
    ...p,
  });
  const contada = (n: number, ingresado: boolean) => ({ cantidadRecibida: n, diferencia: n - 2, ingresado });
  const detalle = (p: Partial<TrasladoDetalle> = {}): TrasladoDetalle => ({
    id: "viene",
    numero: 32,
    ubicacionOrigenId: TALLER,
    ubicacionOrigenNombre: "Taller",
    ubicacionDestinoId: TRU,
    ubicacionDestinoNombre: "Tienda TRU",
    estado: "en_transito",
    fechaEstimadaLlegada: iso(7, "11:00"),
    creadoEn: iso(6, "08:10"),
    confirmadoEn: null,
    cerradoEn: null,
    nota: null,
    notaCierre: null,
    creadoPorNombre: "Marco A.",
    confirmadoPorNombre: null,
    cerradoPorNombre: null,
    sububicacionDestinoId: null,
    anuladoEn: null,
    anuladoPorNombre: null,
    motivoAnulacion: null,
    lineas: TIPOS.map((v) => linea(v)),
    sobrantes: [],
    ...p,
  });
  const deTru = { ubicacionOrigenId: TRU, ubicacionOrigenNombre: "Tienda TRU", ubicacionDestinoId: LIM, ubicacionDestinoNombre: "Tienda LIM" };
  const viene = detalle();
  const atrasada = detalle({ id: "atrasada", numero: 33, fechaEstimadaLlegada: iso(6, "09:00") });
  const enviada = detalle({ id: "enviada", numero: 36, ...deTru });
  const ayer = detalle({ id: "ayer", numero: 29, estado: "cerrada", creadoEn: iso(3, "10:00"), confirmadoEn: iso(5, "16:00"), cerradoEn: iso(5, "16:00"), lineas: TIPOS.map((v) => linea(v, contada(2, true))) });
  const tePide = pedido({ grupoId: "tepide" });
  const pedi = pedido({ grupoId: "pedi", direccion: "pedi" });
  const cajas = [viene, atrasada, enviada, ayer];
  const armar = (cs: TrasladoDetalle[], ps: PedidoEntreSedes[], tePiden: number): Billetera =>
    componerBilletera({ cajas: cs.map(datosDeDetalle), pedidos: ps, paraEnviar: [paraEnviar(LIM)], tePiden, ctx, codigo, vacios: 0, terminadasAcotadas: false });
  const antes = armar(cajas, [tePide, pedi], 1);
  const cambiar = (cs: TrasladoDetalle[], t: TrasladoDetalle) => cs.map((x) => (x.id === t.id ? t : x));
  const codigosDe = (t: TrasladoDetalle) => ({ origen: codigo({ id: t.ubicacionOrigenId, nombre: t.ubicacionOrigenNombre }), destino: codigo({ id: t.ubicacionDestinoId, nombre: t.ubicacionDestinoNombre }) });

  it("recibida completa: sale de Te llegan, entra a Terminadas y el anillo la cuenta como hecha", () => {
    const s = cajaAlSellar(viene, { accion: "confirmar", resultado: "cerrada", conteos: { a: 2, b: 2, c: 2, d: 2 } }, ctx, codigosDe(viene));
    const enLaBase = detalle({ estado: "cerrada", confirmadoEn: AHORA, cerradoEn: AHORA, lineas: TIPOS.map((v) => linea(v, contada(2, true))) });
    const despues = billeteraAlSellar(antes, s.billetera);
    expect(despues).toEqual(armar(cambiar(cajas, enLaBase), [tePide, pedi], 1));
    expect(antes.pases.llegan.map((x) => x.id)).toContain("viene");
    expect(despues.pases.llegan.map((x) => x.id)).not.toContain("viene");
    expect(despues.pases.terminadas.find((x) => x.id === "viene")?.nombre).toBe("Recibida completa");
    expect(textoDelAnillo(antes.anillo)).toEqual({ titulo: "Te tocan 2 cajas y 1 pedido hoy", detalle: "Empieza por la primera" });
    expect(textoDelAnillo(despues.anillo)).toEqual({ titulo: "Te tocan 1 caja y 1 pedido hoy", detalle: "Ya hiciste 1 de 3" });
    expect(despues.porHacer.llegan).toBe(1);
  });

  it("con diferencia: se queda en Te llegan, ahora «Falta revisar», y todavía no está hecha", () => {
    const s = cajaAlSellar(viene, { accion: "confirmar", resultado: "recibido_con_diferencia", conteos: { a: 2, b: 2, c: 2, d: 1 } }, ctx, codigosDe(viene));
    const enLaBase = detalle({
      estado: "recibido_con_diferencia",
      confirmadoEn: AHORA,
      lineas: [linea("a", contada(2, true)), linea("b", contada(2, true)), linea("c", contada(2, true)), linea("d", contada(1, false))],
    });
    const despues = billeteraAlSellar(antes, s.billetera);
    expect(despues).toEqual(armar(cambiar(cajas, enLaBase), [tePide, pedi], 1));
    expect(despues.pases.llegan.find((x) => x.id === "viene")?.nombre).toBe("Falta revisar");
    expect(despues.anillo.hechas).toBe(0);
  });

  it("cerrada con nota con una de más: sigue en Te llegan por revisar, como la leerá la página con su sobrante nuevo", () => {
    const sobraUna = detalle({
      estado: "recibido_con_diferencia",
      confirmadoEn: iso(6, "09:12"),
      lineas: [linea("a", contada(3, false)), linea("b", contada(2, true)), linea("c", contada(2, true)), linea("d", contada(2, true))],
    });
    const conSobra = armar(cambiar(cajas, sobraUna), [tePide, pedi], 1);
    const s = cajaAlSellar(sobraUna, { accion: "cerrar-con-nota", conteos: {}, nota: "Vino de más" }, ctx, codigosDe(sobraUna));
    const enLaBase = {
      ...sobraUna,
      estado: "cerrada",
      cerradoEn: AHORA,
      notaCierre: "Vino de más",
      lineas: [linea("a", contada(3, true)), ...sobraUna.lineas.slice(1)],
      sobrantes: [{ id: "s1", varianteId: "a", cantidad: 1, estado: "por_revisar" as const, creadoEn: AHORA, revisadoEn: null, revisadoPorNombre: null, nota: null }],
    };
    const despues = billeteraAlSellar(conSobra, s.billetera);
    expect(despues).toEqual(armar(cambiar(cajas, enLaBase), [tePide, pedi], 1));
    expect(despues.pases.llegan.find((x) => x.id === "viene")?.nombre).toBe("Llegó de más · revísala");
  });

  it("anulada por quien la envió: pasa a Terminadas y cuenta como hecha hoy", () => {
    const s = cajaAlSellar(enviada, { accion: "anular", motivo: "Se armó mal" }, ctx, codigosDe(enviada));
    const enLaBase = detalle({ id: "enviada", numero: 36, ...deTru, estado: "anulada", anuladoEn: AHORA, motivoAnulacion: "Se armó mal" });
    const despues = billeteraAlSellar(antes, s.billetera);
    expect(despues).toEqual(armar(cambiar(cajas, enLaBase), [tePide, pedi], 1));
    expect(despues.pases.terminadas[0]).toMatchObject({ id: "enviada", nombre: "Anulada" });
    expect(despues.anillo.hechas).toBe(1);
  });

  it("una caja de otras sedes (abierta por su enlace) no entra a la billetera", () => {
    const deOtras = detalle({ id: "ajena", ubicacionOrigenId: LIM, ubicacionOrigenNombre: "Tienda LIM", ubicacionDestinoId: "aqp", ubicacionDestinoNombre: "Tienda AQP" });
    const s = cajaAlSellar(deOtras, { accion: "anular", motivo: "x" }, ctx, codigosDe(deOtras));
    expect(s.billetera).toEqual({ id: "ajena", pase: null });
    expect(billeteraAlSellar(antes, s.billetera)).toEqual(antes);
  });

  it("enviar lo que te piden: el pedido sale de Envías (ya es una caja en camino) y deja de contar en «Te piden»", () => {
    const s = pedidoAlSellar(tePide, { accion: "enviar", trasladoId: "caja-41" }, ctx, { mio: "TRU", otra: "LIM", miNombre: "Tienda TRU" });
    const enLaBase = pedido({ grupoId: "tepide", estado: "en_camino", trasladoId: "caja-41", trasladoNumero: 41, lineas: tePide.lineas.map((l) => ({ ...l, estado: "en_camino" as const })) });
    const despues = billeteraAlSellar(antes, s.billetera);
    expect(despues).toEqual(armar(cajas, [enLaBase, pedi], 0));
    expect(s.sello).toEqual({ texto: "ENVIADO", tono: "sale" });
    expect(textoDelAnillo(despues.anillo).titulo).toBe("Te tocan 2 cajas hoy");
  });

  it("«No la tengo»: sale de Envías con su sello", () => {
    const s = pedidoAlSellar(tePide, { accion: "cancelar", motivo: "No la tengo" }, ctx, { mio: "TRU", otra: "LIM", miNombre: "Tienda TRU" });
    expect(s.sello).toEqual({ texto: "NO LA TENGO", tono: "anulado" });
    expect(s.billetera.pase).toBeNull();
    expect(billeteraAlSellar(antes, s.billetera).porHacer.envias).toBe(0);
  });

  it("cancelar lo que pediste: pasa a Terminadas con CANCELADO; si se pidió hace más de una semana, sale (la base ya no lo devuelve)", () => {
    const cods = { mio: "TRU", otra: "LIM", miNombre: "Tienda TRU" };
    const s = pedidoAlSellar(pedi, { accion: "cancelar", motivo: "Ya no la necesito" }, ctx, cods);
    const enLaBase = pedido({ grupoId: "pedi", direccion: "pedi", estado: "cancelado", canceladoMotivo: "Ya no la necesito", lineas: pedi.lineas.map((l) => ({ ...l, estado: "cancelado" as const })) });
    expect(billeteraAlSellar(antes, s.billetera)).toEqual(armar(cajas, [tePide, enLaBase], 1));
    expect(s.frente).toEqual(vistaDelPedido(enLaBase, ctx, cods));
    expect(s.sello).toEqual({ texto: "CANCELADO", tono: "anulado" });

    // «¿Sigue en pie?» a los 8 días y el cliente ya no la quiere: la base ya no lo lista, y la billetera tampoco.
    const cliente: ClientePedido = { nombres: "Ana", apellidos: "Lozano", celular: "999", estado: "pedido", reservaEn: "almacen", llegoEn: null, guardadaHasta: null, avisadoEn: null, canceladoDesde: null, sigueEnPieEn: null };
    const viejo = pedido({ grupoId: "viejo", direccion: "pedi", creadoEn: iso(6, "08:00").replace("-10-06", "-09-28"), cliente });
    const conViejo = armar(cajas, [tePide, pedi, viejo], 1);
    expect(conViejo.pases.llegan.map((x) => x.id)).toContain("pedido-viejo");
    const cancelado = pedidoAlSellar(viejo, { accion: "cancelar", motivo: "El cliente ya no la quiere" }, ctx, cods);
    expect(cancelado.pedido.cliente).toMatchObject({ estado: "cancelado", canceladoDesde: "pidio", reservaEn: null });
    expect(cancelado.billetera).toEqual({ id: "pedido-viejo", pase: null });
    expect(billeteraAlSellar(conViejo, cancelado.billetera)).toEqual(antes);
  });

  it("dos sellos antes de que llegue la página: la billetera los suma", () => {
    const caja = cajaAlSellar(viene, { accion: "confirmar", resultado: "cerrada", conteos: { a: 2, b: 2, c: 2, d: 2 } }, ctx, codigosDe(viene));
    const envio = pedidoAlSellar(tePide, { accion: "enviar", trasladoId: null }, ctx, { mio: "TRU", otra: "LIM", miNombre: "Tienda TRU" });
    const ambas = billeteraAlSellar(billeteraAlSellar(antes, caja.billetera), envio.billetera);
    expect(ambas.anillo).toMatchObject({ porRecibir: 1, tePiden: 0, hechas: 1 });
    expect(ambas.pases.envias.map((x) => x.id)).toEqual(["enviar-lim", "enviada"]);
  });

  it("el pase sellado de la billetera dice lo mismo que el pase grande", () => {
    const s = cajaAlSellar(viene, { accion: "confirmar", resultado: "cerrada", conteos: { a: 2, b: 2, c: 2, d: 2 } }, ctx, codigosDe(viene));
    const { buscable: _buscable, orden: _orden, hechaHoy: _hecha, ...mini } = s.billetera.pase!;
    expect(mini).toEqual(s.frente);
    expect(s.frente).toEqual(vistaDelPase(datosDeDetalle(s.traslado), ctx, codigosDe(viene)));
  });
});
