import { beforeEach, describe, expect, it, vi } from "vitest";

// La ruta del vigía de invariantes (`app/api/salud/invariantes/route.ts`, ADR-0632 y ADR-0757) corrida de verdad, con la base y Sentry
// de mentira: quién pasa, qué se avisa y qué responde cuando la base falla. La ronda en sí la prueban `vigia-invariantes-ronda.test.ts`
// (el recorrido) y, en Postgres, `pnpm pruebas:vigia-invariantes` y `pnpm pruebas:vigia-invariantes-ronda`.

type Respuesta = { data: unknown; error: { message: string; code?: string } | null };

const estado = vi.hoisted(() => ({
  // Lo que responde cada función de la base; lo que no esté aquí responde lo de fábrica de `responder`.
  respuestas: {} as Record<string, { data: unknown; error: { message: string; code?: string } | null }>,
  pasoQueSeCorta: null as string | null,
  llamadas: [] as { funcion: string; argumentos: Record<string, unknown> }[],
  sinLlave: false,
  capturas: [] as { donde: string; contexto: unknown }[],
}));

const PASOS = [{ id: "INV-01" }, { id: "INV-02" }, { id: "INV-23" }];

function responder(funcion: string, argumentos: Record<string, unknown>): Respuesta {
  if (estado.respuestas[funcion]) return estado.respuestas[funcion];
  if (funcion === "fn_invariantes_abrir_ronda") return { data: { ok: true, ronda: "ronda-1", pasos: PASOS }, error: null };
  if (funcion === "fn_correr_invariante") {
    if (argumentos.p_invariante === estado.pasoQueSeCorta) return { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } };
    return { data: { ok: true, id: argumentos.p_invariante }, error: null };
  }
  return { data: CORRIDA(), error: null };
}

vi.mock("@/lib/supabase-admin", () => ({
  crearClienteAdmin: () => {
    if (estado.sinLlave) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY");
    return {
      rpc: (funcion: string, argumentos: Record<string, unknown> = {}) => ({
        abortSignal: async () => {
          estado.llamadas.push({ funcion, argumentos });
          return responder(funcion, argumentos);
        },
      }),
    };
  },
}));
vi.mock("@/lib/errores", () => ({
  capturarError: (donde: string, _error: unknown, contexto: unknown = {}) => {
    estado.capturas.push({ donde, contexto });
  },
}));
// Las pruebas de `apps/web` no tienen el alias `@/`: los módulos de verdad se atienden por su ruta relativa.
vi.mock("@/lib/rutas-cron", () => import("./rutas-cron"));
vi.mock("@/lib/vigia-invariantes-reglas", () => import("./vigia-invariantes-reglas"));
vi.mock("@/lib/vigia-invariantes-ronda", () => import("./vigia-invariantes-ronda"));

const { GET, maxDuration } = await import("../app/api/salud/invariantes/route");

const haceHoras = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
// Lo que devuelve la base al cerrar la ronda (`fn_invariantes_estado`): una ronda de hace un rato, completa y sin nada nuevo.
function CORRIDA(cambios: Record<string, unknown> = {}) {
  const hace = haceHoras(0.01);
  return {
    ultima_corrida_en: hace,
    ultima_completa_en: hace,
    sin_mirar: 0,
    invariantes: 28,
    limpias: 25,
    violadas: 0,
    nuevas_graves: 0,
    nuevas_leves: 0,
    conocidas: 0,
    errores: 0,
    omitidas: 3,
    detalle: [],
    ...cambios,
  };
}
const pedir = (clave?: string) =>
  GET(new Request("https://erp.cayla.pe/api/salud/invariantes", { headers: clave ? { authorization: `Bearer ${clave}` } : {} }));
const funciones = () => estado.llamadas.map((l) => l.funcion);

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "secreto-del-cron");
  estado.respuestas = {};
  estado.pasoQueSeCorta = null;
  estado.llamadas = [];
  estado.sinLlave = false;
  estado.capturas = [];
});

describe("GET /api/salud/invariantes", () => {
  it("sin la clave del cron, o con otra, no pasa nadie y no toca la base", async () => {
    expect((await pedir()).status).toBe(401);
    expect((await pedir("otra")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await pedir("")).status).toBe(401);
    expect(estado.llamadas).toEqual([]);
  });

  it("abre la ronda, mira una invariante por llamada y cierra: sin nada nuevo responde 200 y no despierta a nadie", async () => {
    estado.respuestas.fn_invariantes_cerrar_ronda = { data: CORRIDA({ violadas: 1, conocidas: 4 }), error: null };
    const r = await pedir("secreto-del-cron");
    expect(r.status).toBe(200);
    expect(funciones()).toEqual(["fn_invariantes_abrir_ronda", "fn_correr_invariante", "fn_correr_invariante", "fn_correr_invariante", "fn_invariantes_cerrar_ronda"]);
    expect(estado.llamadas.slice(1, 4).map((l) => l.argumentos.p_invariante)).toEqual(["INV-01", "INV-02", "INV-23"]);
    expect(estado.capturas).toEqual([]);
    expect(await r.json()).toMatchObject({ nuevas_graves: 0, errores: 0, sin_mirar: 0, pasos: 3 });
  });

  it("la ruta se da 300 s: una ronda que se alarga no la corta Vercel a medias", () => {
    expect(maxDuration).toBe(300);
  });

  it("una invariante que se corta por tiempo no tumba a las demás: se le dice a la base al cerrar, y eso va a Sentry", async () => {
    estado.pasoQueSeCorta = "INV-02";
    estado.respuestas.fn_invariantes_cerrar_ronda = {
      data: CORRIDA({
        ultima_completa_en: haceHoras(24),
        sin_mirar: 1,
        errores: 1,
        limpias: 24,
        detalle: [{ id: "INV-02", nombre: "venta_cuadra_con_sus_pagos", gravedad: 1, estado: "error", total: 0, nuevas: 0, mensaje: "No terminó: se cortó por tiempo (57014).", ms: 60012 }],
      }),
      error: null,
    };
    const r = await pedir("secreto-del-cron");
    expect(r.status).toBe(200);
    // Las tres se intentaron, en orden: la cortada no detuvo a INV-23.
    expect(estado.llamadas.filter((l) => l.funcion === "fn_correr_invariante").map((l) => l.argumentos.p_invariante)).toEqual(["INV-01", "INV-02", "INV-23"]);
    const cierre = estado.llamadas[estado.llamadas.length - 1];
    expect(cierre.funcion).toBe("fn_invariantes_cerrar_ronda");
    expect(cierre.argumentos.p_sin_mirar).toEqual([{ id: "INV-02", motivo: "se cortó por tiempo (57014)", ms: expect.any(Number) }]);
    expect(estado.capturas).toEqual([
      {
        donde: "salud/invariantes (cron): estados imposibles nuevos o sin mirar",
        contexto: { nuevas_graves: 0, nuevas_leves: 0, errores: 1, sin_mirar: 1, invariantes: ["INV-02:error:0"] },
      },
    ]);
  });

  it("algo nuevo roto o algo que no se pudo mirar va a Sentry con conteos e ids, nunca con el mensaje de la base", async () => {
    estado.respuestas.fn_invariantes_cerrar_ronda = {
      data: CORRIDA({
        violadas: 1,
        nuevas_graves: 1,
        errores: 1,
        detalle: [
          { id: "INV-02", nombre: "venta_cuadra_con_sus_pagos", gravedad: 1, estado: "viola", total: 1, nuevas: 1, mensaje: null },
          { id: "INV-23", nombre: "stock_por_dueno_cuadra", gravedad: 1, estado: "error", total: 0, nuevas: 0, mensaje: "division by zero" },
        ],
      }),
      error: null,
    };
    const r = await pedir("secreto-del-cron");
    expect(r.status).toBe(200);
    expect(estado.capturas).toHaveLength(1);
    expect(estado.capturas[0].contexto).toEqual({ nuevas_graves: 1, nuevas_leves: 0, errores: 1, sin_mirar: 0, invariantes: ["INV-02:viola:1", "INV-23:error:0"] });
    expect(JSON.stringify(await r.json())).not.toMatch(/division/);
  });

  it("si la última ronda COMPLETA tiene más de 26 h, lo avisa aparte: el vigía corre pero no está revisando todo", async () => {
    estado.respuestas.fn_invariantes_cerrar_ronda = { data: CORRIDA({ ultima_completa_en: haceHoras(49), sin_mirar: 1, errores: 1 }), error: null };
    await pedir("secreto-del-cron");
    expect(estado.capturas.map((c) => c.donde)).toEqual([
      "salud/invariantes (cron): estados imposibles nuevos o sin mirar",
      "salud/invariantes: sin una ronda completa hace más de 26 h",
    ]);
    expect(estado.capturas[1].contexto).toMatchObject({ horas: 49, sin_mirar: 1 });
  });

  it("si la base falla al abrir la ronda, 500 y aviso: nadie lee la respuesta del cron", async () => {
    estado.respuestas.fn_invariantes_abrir_ronda = { data: null, error: { code: "57P01", message: "terminating connection due to administrator command" } };
    expect((await pedir("secreto-del-cron")).status).toBe(500);
    expect(estado.capturas.map((c) => c.donde)).toEqual(["salud/invariantes (cron): fn_invariantes_abrir_ronda falló"]);
    expect(funciones()).toEqual(["fn_invariantes_abrir_ronda"]);
  });

  it("si la base no deja cerrar la ronda, 500 y aviso", async () => {
    estado.respuestas.fn_invariantes_cerrar_ronda = { data: null, error: { message: "TypeError: fetch failed" } };
    expect((await pedir("secreto-del-cron")).status).toBe(500);
    expect(estado.capturas.map((c) => c.donde)).toEqual(["salud/invariantes (cron): fn_invariantes_cerrar_ronda falló"]);
  });

  it("con la base de antes (la migración de la ronda sin pegar) corre como antes, en una sola llamada", async () => {
    estado.respuestas.fn_invariantes_abrir_ronda = { data: null, error: { code: "PGRST202", message: "Could not find the function retail.fn_invariantes_abrir_ronda" } };
    // La base de antes no dice cuál fue la última ronda completa: se cuenta desde la última corrida.
    estado.respuestas.fn_correr_invariantes = { data: CORRIDA({ ultima_completa_en: undefined, sin_mirar: undefined }), error: null };
    const r = await pedir("secreto-del-cron");
    expect(r.status).toBe(200);
    expect(funciones()).toEqual(["fn_invariantes_abrir_ronda", "fn_correr_invariantes"]);
    expect(estado.capturas).toEqual([]);
  });

  it("…y si esa también falla (se cortó a los 8 s, como antes), 500 y aviso", async () => {
    estado.respuestas.fn_invariantes_abrir_ronda = { data: null, error: { code: "PGRST202", message: "Could not find the function retail.fn_invariantes_abrir_ronda" } };
    estado.respuestas.fn_correr_invariantes = { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } };
    expect((await pedir("secreto-del-cron")).status).toBe(500);
    expect(estado.capturas.map((c) => c.donde)).toEqual(["salud/invariantes (cron): fn_correr_invariantes falló"]);
  });

  it("sin la llave de servicio, 500 y aviso", async () => {
    estado.sinLlave = true;
    expect((await pedir("secreto-del-cron")).status).toBe(500);
    expect(estado.capturas).toHaveLength(1);
  });

  it("una respuesta con otra forma no se toma por «todo bien»: 500 y aviso", async () => {
    estado.respuestas.fn_invariantes_cerrar_ronda = { data: { algo: "distinto" }, error: null };
    expect((await pedir("secreto-del-cron")).status).toBe(500);
    expect(estado.capturas.map((c) => c.donde)).toEqual(["salud/invariantes (cron): la base respondió con otra forma"]);
  });

  it("si otra ronda sigue en curso, responde sin avisar (no es una falla)", async () => {
    estado.respuestas.fn_invariantes_abrir_ronda = { data: { ok: false, motivo: "ya_corriendo" }, error: null };
    const r = await pedir("secreto-del-cron");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ corrio: false, motivo: "ya_corriendo" });
    expect(estado.capturas).toEqual([]);
    expect(funciones()).toEqual(["fn_invariantes_abrir_ronda"]);
  });

  it("con la base de antes, si otra corrida sigue en curso también responde sin avisar", async () => {
    estado.respuestas.fn_invariantes_abrir_ronda = { data: null, error: { code: "42883", message: "function retail.fn_invariantes_abrir_ronda() does not exist" } };
    estado.respuestas.fn_correr_invariantes = { data: { ok: false, motivo: "ya_corriendo" }, error: null };
    const r = await pedir("secreto-del-cron");
    expect(await r.json()).toEqual({ corrio: false, motivo: "ya_corriendo" });
    expect(estado.capturas).toEqual([]);
  });
});
