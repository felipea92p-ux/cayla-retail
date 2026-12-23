import { beforeEach, describe, expect, it, vi } from "vitest";

// `getUbicaciones()` y `getSedesActivas()` sobre el vocabulario de sedes guardado (ADR-0765). La lista de sedes la piden unas 55
// pantallas y rutas: aquí se comprueba que sigue siendo la de antes (las activas, por nombre, con su meta y su cierre de hoy), que el
// horario se sigue preguntando en cada carga y cae a la hora suelta como antes, y que una falla al leer las sedes sigue subiendo.

type FilaSede = { id: string; nombre: string; tipo: string; activo: boolean; meta_venta_diaria: number | null; hora_cierre: string | null; whatsapp_numero: string | null; created_at: string };
const estado = vi.hoisted(() => ({
  sedes: [] as unknown[],
  fallanLasSedes: false,
  cierres: { data: null as unknown, error: null as unknown },
  cierresLanza: false,
  preguntasDeCierre: 0,
}));

vi.mock("react", () => ({ cache: <F,>(fn: F) => fn }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: (nombre: string) => {
      if (nombre === "fn_horas_de_cierre") estado.preguntasDeCierre++;
      return estado.cierresLanza ? Promise.reject(new Error("fetch failed")) : Promise.resolve(estado.cierres);
    },
  }),
}));
vi.mock("@/lib/fechas-lima", () => import("./fechas-lima"));
vi.mock("@/lib/recordatorio-cierre-reglas", () => import("./recordatorio-cierre-reglas"));
vi.mock("@/lib/vocabularios-reglas", () => import("./vocabularios-reglas"));
vi.mock("@/lib/vocabularios", () => ({
  leerSedes: async () => {
    if (estado.fallanLasSedes) throw new Error("No se pudo leer las ubicaciones: la base no respondió");
    return estado.sedes;
  },
}));

import { getSedesActivas, getUbicaciones } from "./ubicaciones";

const sede = (id: string, nombre: string, x: Partial<FilaSede> = {}): FilaSede => ({ id, nombre, tipo: "tienda", activo: true, meta_venta_diaria: null, hora_cierre: null, whatsapp_numero: null, created_at: "2026-01-01T00:00:00Z", ...x });

beforeEach(() => {
  // Como llega del vocabulario: todas (también la cerrada), por nombre.
  estado.sedes = [
    sede("u-alm", "Almacén", { tipo: "almacen" }),
    sede("u-vieja", "Tienda cerrada", { activo: false, hora_cierre: "20:00:00" }),
    sede("u-lim", "Tienda Lima", { meta_venta_diaria: 1500, hora_cierre: "21:00:00", whatsapp_numero: "987000111" }),
    sede("u-tru", "Tienda Trujillo", { meta_venta_diaria: 900.5 }),
  ];
  estado.fallanLasSedes = false;
  estado.cierres = { data: [{ ubicacion_id: "u-lim", hora_cierre: "21:30:00", tiene_horario: true }, { ubicacion_id: "u-tru", hora_cierre: null, tiene_horario: true }], error: null };
  estado.cierresLanza = false;
  estado.preguntasDeCierre = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getUbicaciones: las sedes activas del vocabulario con su cierre de hoy", () => {
  it("solo las activas, en el orden por nombre de la base, con la meta como número y el cierre que dice la función", async () => {
    expect(await getUbicaciones()).toEqual([
      { id: "u-alm", nombre: "Almacén", tipo: "almacen", activo: true, metaVentaDiaria: null, horaCierre: null, horarioCargado: false, horaCierreIncierta: false },
      { id: "u-lim", nombre: "Tienda Lima", tipo: "tienda", activo: true, metaVentaDiaria: 1500, horaCierre: "21:30", horarioCargado: true, horaCierreIncierta: false },
      { id: "u-tru", nombre: "Tienda Trujillo", tipo: "tienda", activo: true, metaVentaDiaria: 900.5, horaCierre: null, horarioCargado: true, horaCierreIncierta: false },
    ]);
    expect(estado.preguntasDeCierre).toBe(1);
  });

  it("sin la función del horario en la base, cae a la hora suelta de cada sede (que ahora viene del vocabulario)", async () => {
    estado.cierres = { data: null, error: { code: "PGRST202", message: "no existe" } };
    const sedes = await getUbicaciones();
    expect(sedes.find((u) => u.id === "u-lim")).toMatchObject({ horaCierre: "21:00", horarioCargado: true, horaCierreIncierta: false });
    expect(sedes.find((u) => u.id === "u-tru")).toMatchObject({ horaCierre: null, horarioCargado: false, horaCierreIncierta: false });
  });

  it("si el horario falla por otra causa (o la petición ni llega), usa la hora suelta y lo DICE", async () => {
    estado.cierres = { data: null, error: { code: "57014", message: "timeout" } };
    expect((await getUbicaciones()).find((u) => u.id === "u-lim")).toMatchObject({ horaCierre: "21:00", horaCierreIncierta: true });
    estado.cierresLanza = true;
    expect((await getUbicaciones()).find((u) => u.id === "u-lim")).toMatchObject({ horaCierre: "21:00", horaCierreIncierta: true });
  });

  it("si las sedes no se pueden leer, lanza (como cuando `exigir` revisaba su consulta): nunca una lista vacía", async () => {
    estado.fallanLasSedes = true;
    await expect(getUbicaciones()).rejects.toThrow("No se pudo leer las ubicaciones");
  });
});

describe("getSedesActivas: las mismas sedes, sin preguntar el horario", () => {
  it("las activas, por nombre, con lo que usa el selector, «dónde más hay» y a quién pedirle; ninguna consulta por el cierre", async () => {
    expect(await getSedesActivas()).toEqual([
      { id: "u-alm", nombre: "Almacén", tipo: "almacen", activo: true, metaVentaDiaria: null },
      { id: "u-lim", nombre: "Tienda Lima", tipo: "tienda", activo: true, metaVentaDiaria: 1500 },
      { id: "u-tru", nombre: "Tienda Trujillo", tipo: "tienda", activo: true, metaVentaDiaria: 900.5 },
    ]);
    expect(estado.preguntasDeCierre).toBe(0);
  });

  it("lanza si las sedes no se pueden leer", async () => {
    estado.fallanLasSedes = true;
    await expect(getSedesActivas()).rejects.toThrow("No se pudo leer las ubicaciones");
  });
});
