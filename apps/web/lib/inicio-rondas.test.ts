import { beforeEach, describe, expect, it, vi } from "vitest";

// Las rondas del Inicio (ADR-0765). Hasta el 2026-12-22 las ~15 lecturas de «Te toca» (`getFuentesAvisos`) esperaban a que
// respondieran las cuatro cuentas que el Inicio lee aparte (el número de Traslados y las tres colas del líder), aunque no dependen
// de ellas: una ronda entera de espera contra una base de 2 núcleos. Aquí se corre `getFuentesAvisos` de verdad, con sus lecturas de
// mentira, y se comprueba que arrancan sin esperar, que el resultado es el mismo de antes y que falla como antes.

const estado = vi.hoisted(() => ({ pedidas: [] as string[], apartadosFallan: false }));
const anotar = <T,>(que: string, valor: T) => {
  estado.pedidas.push(que);
  return Promise.resolve(valor);
};

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    // Los conteos directos (devoluciones, pedidos no atendidos, conteo abierto, dañadas viejas): `select(…, { count }).eq(…)…`.
    from: (tabla: string) => {
      const consulta: Record<string, unknown> = {};
      for (const m of ["select", "eq", "lte", "is"]) consulta[m] = () => consulta;
      consulta.then = (resolver: (r: { count: number; error: null }) => unknown) => {
        estado.pedidas.push(`tabla:${tabla}`);
        return Promise.resolve({ count: tabla === "conteos" ? 1 : 3, error: null }).then(resolver);
      };
      return consulta;
    },
    rpc: (nombre: string) => anotar(`rpc:${nombre}`, { data: [], error: null }),
  }),
}));
vi.mock("@/lib/reparto-taller-reglas", () => import("./reparto-taller-reglas"));
vi.mock("@/lib/recepcion-conteo", () => ({ recibirContandoDisponible: () => anotar("recibir", { disponible: true, pendientes: null }) }));
vi.mock("@/lib/caja", () => ({ getCajaAbierta: async () => null, getVentasMismaHoraSemanaAnterior: async () => 0 }));
vi.mock("@/lib/ubicaciones", () => ({ getUbicaciones: async () => [] }));
vi.mock("@/lib/configuracion", () => ({ getParametrosCaja: async () => null }));
vi.mock("@/lib/fechas-lima", () => import("./fechas-lima"));
vi.mock("@/lib/cuenta-claure", () => ({ getAliadasConCuenta: async () => null }));
vi.mock("@/lib/empresas-aliadas-reglas", () => import("./empresas-aliadas-reglas"));
vi.mock("@/lib/inicio-reglas", () => import("./inicio-reglas"));
vi.mock("@/lib/inicio-avisos", () => import("./inicio-avisos"));
vi.mock("@/lib/mi-meta-reglas", () => import("./mi-meta-reglas"));
vi.mock("@/lib/apartados", () => ({
  getApartadosAbiertos: () => {
    estado.pedidas.push("apartados");
    return estado.apartadosFallan ? Promise.reject(new Error("la base no respondió")) : Promise.resolve([]);
  },
}));
vi.mock("@/lib/compras-indicadores", () => ({ getDeudaPorVencimiento: () => anotar("por pagar", [{ tramo: "vencida", comprobantes: 2, monto: 150 }]) }));
vi.mock("@/lib/perdidas", () => ({ getAvisoPerdidas: () => anotar("pérdidas", null) }));
vi.mock("@/lib/danadas-arreglo", () => import("./danadas-arreglo"));
vi.mock("@/lib/pedidos-entre-sedes", () => ({
  getPedidosPorAtender: () => anotar("pedidos por atender", []),
  leerParaEnviar: () => anotar("para enviar", []),
  leerPedidosConCliente: () => anotar("pedidos con cliente", []),
}));
vi.mock("@/lib/para-enviar-reglas", () => import("./para-enviar-reglas"));
vi.mock("@/lib/pedidos-por-atender-reglas", () => import("./pedidos-por-atender-reglas"));
vi.mock("@/lib/pedidos-con-cliente-reglas", () => import("./pedidos-con-cliente-reglas"));
vi.mock("@/lib/proveedores", () => ({ getCuentasBancariasCambiadas: () => anotar("cuentas bancarias", null) }));
vi.mock("@/lib/igv-en-espera", () => ({ getIgvEnEspera: () => anotar("igv", undefined) }));
vi.mock("@/lib/cuentas-dinero", () => ({ getPlanillaParaElInicio: () => anotar("planilla", undefined) }));
vi.mock("@/lib/por-definir-reglas", () => import("./por-definir-reglas"));

import { getFuentesAvisos } from "./inicio";

const LIDER = { ubicacionId: "u-tru", sedePropiaId: "u-tru", esLider: true, esTerminal: false, ve: () => true, pagaCompras: true };
const YA_LEIDAS = { traslados: 4, prendasVencidas: 1, aperturas: 0, comprobantesAtascados: 2 };
/** Deja correr lo que ya estaba encolado (las lecturas de mentira responden al instante). */
const unMomento = () => new Promise((listo) => setTimeout(listo, 0));

beforeEach(() => {
  estado.pedidas = [];
  estado.apartadosFallan = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("las lecturas de «Te toca» no esperan a las cuatro cuentas", () => {
  it("con las cuentas todavía sin responder, las lecturas de la sede ya se pidieron TODAS", async () => {
    let responder: (v: typeof YA_LEIDAS) => void = () => {};
    const cuentas = new Promise<typeof YA_LEIDAS>((r) => (responder = r));
    const fuentes = getFuentesAvisos(LIDER, cuentas);
    await unMomento();
    // Las 16 de un líder que ve todo: 4 conteos directos, 2 funciones directas y 10 lecturas de otros archivos.
    expect(estado.pedidas.sort()).toEqual(
      [
        "apartados", "cuentas bancarias", "igv", "para enviar", "pedidos con cliente", "pedidos por atender", "planilla", "por pagar", "pérdidas", "recibir",
        "rpc:fn_compras_por_definir", "rpc:fn_ofertas_taller_de_la_sede",
        "tabla:conteos", "tabla:devoluciones", "tabla:pedidos_no_atendidos", "tabla:prendas_danadas",
      ].sort(),
    );
    responder(YA_LEIDAS);
    const f = await fuentes;
    // Lo de las cuatro cuentas llega tal cual, y lo de la sede encima, como antes.
    expect(f).toMatchObject({ ...YA_LEIDAS, devoluciones: 3, pedidos: 3, conteoAbierto: true, danadasViejas: 3 });
    expect(f.porPagar).toEqual({ vencidas: 2, montoVencido: 150, semana: 0, montoSemana: 0 });
  });

  it("recibe también las cuentas ya leídas (sin promesa), y da lo mismo", async () => {
    const conPromesa = await getFuentesAvisos(LIDER, Promise.resolve(YA_LEIDAS));
    const sinPromesa = await getFuentesAvisos(LIDER, YA_LEIDAS);
    expect(sinPromesa).toEqual(conPromesa);
  });

  it("lo que la cuenta no ve no se pide ni aparece", async () => {
    const f = await getFuentesAvisos({ ...LIDER, esLider: false, ve: (m) => m === "vender" }, YA_LEIDAS);
    expect(estado.pedidas.sort()).toEqual(["pedidos con cliente", "tabla:pedidos_no_atendidos"]);
    expect(f.apartados).toBeUndefined();
    expect(f.porPagar).toBeUndefined();
  });
});

describe("falla como antes", () => {
  it("una lectura de la sede que falla queda en «no se pudo leer» (null) y las demás siguen", async () => {
    estado.apartadosFallan = true;
    const f = await getFuentesAvisos(LIDER, YA_LEIDAS);
    expect(f.apartados).toBeNull();
    expect(f.devoluciones).toBe(3);
  });

  it("si las cuatro cuentas fallan, falla todo, igual que cuando los avisos se encadenaban a ellas", async () => {
    await expect(getFuentesAvisos(LIDER, Promise.reject(new Error("no se pudieron leer las aperturas")))).rejects.toThrow("no se pudieron leer las aperturas");
  });
});
