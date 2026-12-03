import { beforeEach, describe, expect, it, vi } from "vitest";

// El Resumen de Producción tardaba ~6,7 s (medido en producción el 2026-12-03): leía el motor de demanda (6 lecturas pesadas) sin mostrarlo, y el
// ritmo de las sedes arrancaba recién cuando terminaban las demás lecturas de la página. Aquí se corre la lectura de verdad, con la base de mentira,
// y se mira que la red salga al empezar, que el motor solo se lea si se pide y que una falla avise sin tumbar la pantalla ni quedar suelta.

const base = vi.hoisted(() => ({
  sedes: [
    { id: "tru", nombre: "Tienda TRU", tipo: "tienda" },
    { id: "taller", nombre: "Taller", tipo: "taller" },
  ],
  filas: vi.fn(async (_ubicacionId: string) => [] as never[]),
  motor: vi.fn(async () => ({ sedes: [], falla: null }) as { sedes: never[]; falla: string | null }),
}));

vi.mock("@/lib/ubicaciones", () => ({ getUbicaciones: async () => base.sedes }));
vi.mock("@/lib/resumen-inventario", () => ({ getFilasRecientesDeSede: (id: string) => base.filas(id) }));
vi.mock("@/lib/motor-demanda", () => ({ getMotorDeLaRed: () => base.motor() }));
// Las pruebas de `apps/web` no tienen el alias `@/`: las reglas puras se atienden con los módulos de verdad por su ruta relativa.
vi.mock("@/lib/insumos-reglas", () => import("./insumos-reglas"));
vi.mock("@/lib/produccion-por-tienda", () => import("./produccion-por-tienda"));
vi.mock("@/lib/produccion-decision-reglas", () => import("./produccion-decision-reglas"));

const { getDecisionProduccion, leerLaRed } = await import("./decision-produccion");

const SIN_DATOS = { modelos: [], ordenes: [], insumos: [], consumosPorOrden: {}, lineasPorRecibir: [] };

beforeEach(() => {
  base.filas.mockReset().mockImplementation(async () => []);
  base.motor.mockReset().mockImplementation(async () => ({ sedes: [], falla: null }));
});

describe("la lectura de la red de Producción", () => {
  it("sale al llamarla, antes de que la página tenga sus órdenes y modelos", async () => {
    leerLaRed({ conMotor: false });
    await Promise.resolve();
    await Promise.resolve();
    expect(base.filas.mock.calls.map(([id]) => id)).toEqual(["tru", "taller"]);
  });

  it("sin motor (el Resumen) no lee el motor de demanda", async () => {
    const red = await leerLaRed({ conMotor: false });
    expect(base.motor).not.toHaveBeenCalled();
    expect(red).toEqual({ conFilas: [{ id: "tru", nombre: "Tienda TRU", tipo: "tienda", filas: [] }, { id: "taller", nombre: "Taller", tipo: "taller", filas: [] }], motor: null });
  });

  it("con motor («Nueva orden») lo lee una vez y lo entrega", async () => {
    base.motor.mockImplementation(async () => ({ sedes: [], falla: "No se pudo leer el motor de demanda de Tienda TRU" }));
    const decision = await getDecisionProduccion({ ...SIN_DATOS, red: leerLaRed({ conMotor: true }) });
    expect(base.motor).toHaveBeenCalledTimes(1);
    expect(decision.fallo).toBeNull();
    expect(decision.datos?.motor).toEqual({ sedes: [], falla: "No se pudo leer el motor de demanda de Tienda TRU" });
  });

  it("si el motor se cae, la curva de siempre sigue en pie", async () => {
    base.motor.mockImplementation(async () => {
      throw new Error("la base no respondió");
    });
    const decision = await getDecisionProduccion({ ...SIN_DATOS, red: leerLaRed({ conMotor: true }) });
    expect(decision.fallo).toBeNull();
    expect(decision.datos?.motor).toBeNull();
  });

  it("si una sede no se lee, nunca rechaza: la decisión avisa y la pantalla sigue", async () => {
    base.filas.mockImplementation(async (id: string) => {
      if (id === "taller") throw new Error("la base no respondió");
      return [];
    });
    const red = leerLaRed({ conMotor: false });
    await expect(red).resolves.toHaveProperty("error");
    const decision = await getDecisionProduccion({ ...SIN_DATOS, red });
    expect(decision.datos).toBeNull();
    expect(decision.fallo).toMatch(/No se pudo calcular la sugerencia de la red/);
  });

  it("«Ver el modelo» del Resumen recibe lo de cada sede solo si lo pide", async () => {
    const conSedes = await getDecisionProduccion({ ...SIN_DATOS, red: leerLaRed({ conMotor: false }), conSedes: true });
    const sinSedes = await getDecisionProduccion({ ...SIN_DATOS, red: leerLaRed({ conMotor: false }) });
    expect(conSedes.datos?.sedes?.map((s) => s.nombre)).toEqual(["Tienda TRU", "Taller"]);
    expect(sinSedes.datos).not.toHaveProperty("sedes");
  });
});
