import { describe, expect, it } from "vitest";
import type { GrupoParaEnviar } from "./para-enviar-reglas";
import type { PedidoEntreSedes } from "./pedidos-entre-sedes-reglas";
import { componerBilletera, ordenarBilletera, type CodigosDeSede } from "./traslados-billetera-reglas";
import { codigoDeSede, type DatosPase } from "./traslados-pases-reglas";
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
