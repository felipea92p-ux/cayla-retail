import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// El contador de consultas por petición (ADR-0767), su parte de Next, con Next de mentira: una medición por petición, cuándo se programa
// la línea y qué pasa cuando Next no está. Que la llave (el almacén de cookies) sea de verdad una por petición se prueba con el código de
// Next en `consultas-por-peticion-next.test.ts`.

const next = vi.hoisted(() => ({
  /** Lo que se le pasó a `after()`: corre cuando la «respuesta» ya salió. */
  despues: [] as (() => void | Promise<void>)[],
  vecesAfter: 0,
  afterLanza: false,
  /** `null`: `headers()` lanza (como dentro de una copia guardada). `"rechaza"`: la promesa falla. */
  encabezados: new Headers() as Headers | null | "rechaza",
  /** ¿Se está armando una pantalla? Ahí `cache()` de React recuerda, y Next junta las lecturas idénticas. */
  armandoPantalla: false,
  recordado: new Map<unknown, unknown>(),
}));

vi.mock("next/server", () => ({
  after: (tarea: () => void | Promise<void>) => {
    next.vecesAfter += 1;
    if (next.afterLanza) throw new Error("`after` was called outside a request scope.");
    next.despues.push(tarea);
  },
}));
vi.mock("next/headers", () => ({
  headers: () => {
    if (next.encabezados === null) throw new Error("Route /caja used `headers()` inside a function cached with `unstable_cache()`.");
    return next.encabezados === "rechaza" ? Promise.reject(new Error("sin encabezados")) : Promise.resolve(next.encabezados);
  },
}));
vi.mock("react", () => ({
  cache:
    <T>(fn: () => T) =>
    () => {
      if (!next.armandoPantalla) return fn();
      if (!next.recordado.has(fn)) next.recordado.set(fn, fn());
      return next.recordado.get(fn) as T;
    },
}));

const BASE = "https://base.test/rest/v1";
let lineas: string[] = [];
let fetchDeLaBase: ReturnType<typeof vi.fn>;

async function cargar() {
  return import("./consultas-por-peticion-servidor");
}
/** Termina la «respuesta»: corre lo que se le pasó a `after()`. */
async function cerrarLaRespuesta() {
  for (const tarea of next.despues.splice(0)) await tarea();
}
const consultar = async (f: typeof fetch | undefined, camino: string, init: RequestInit = { method: "GET" }) => {
  expect(f).toBeTypeOf("function");
  return f!(`${BASE}/${camino}`, init);
};

beforeEach(() => {
  vi.resetModules();
  next.despues = [];
  next.vecesAfter = 0;
  next.afterLanza = false;
  next.encabezados = new Headers({ "x-cayla-ruta": "/caja?cerrar=1" });
  next.armandoPantalla = false;
  next.recordado = new Map();
  lineas = [];
  vi.spyOn(console, "info").mockImplementation((linea: unknown) => void lineas.push(String(linea)));
  fetchDeLaBase = vi.fn(async () => new Response("[]", { status: 200 }));
  vi.stubGlobal("fetch", fetchDeLaBase);
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("CONSULTAS_AVISO_DESDE", undefined as unknown as string);
  vi.stubEnv("CONSULTAS_A_LA_VEZ", undefined as unknown as string);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("una medición por petición", () => {
  it("el mismo almacén de cookies da el mismo fetch; otro almacén, otro: cada petición cuenta lo suyo", async () => {
    const { fetchQueCuenta } = await cargar();
    const peticionA = {};
    const peticionB = {};
    const deA = fetchQueCuenta(peticionA);
    expect(fetchQueCuenta(peticionA)).toBe(deA);
    const deB = fetchQueCuenta(peticionB);
    expect(deB).not.toBe(deA);

    await consultar(deA, "cajas");
    await consultar(fetchQueCuenta(peticionA), "cajas?id=eq.1");
    await consultar(deB, "ubicaciones");
    await cerrarLaRespuesta();
    expect(lineas).toHaveLength(2);
    expect(lineas[0]).toMatch(/^consultas \/caja: 2 a la base \(1 a la vez, \d+ ms\); repetidas: cajas ×2$/);
    expect(lineas[1]).toMatch(/^consultas \/caja: 1 a la base \(1 a la vez, \d+ ms\)$/);
  });

  it("la consulta sale por el fetch global, con lo mismo que recibió", async () => {
    const { fetchQueCuenta } = await cargar();
    const init = { method: "POST", body: "{}" };
    await consultar(fetchQueCuenta({}), "rpc/fn_mi_sesion", init);
    expect(fetchDeLaBase).toHaveBeenCalledTimes(1);
    expect(fetchDeLaBase.mock.calls[0]).toEqual([`${BASE}/rpc/fn_mi_sesion`, init]);
    expect(fetchDeLaBase.mock.calls[0][1]).toBe(init);
  });
});

describe("la línea: en desarrollo, una por petición; en producción, solo desde el umbral", () => {
  it("en desarrollo se programa con la primera consulta y se escribe cuando la respuesta ya salió", async () => {
    const { fetchQueCuenta } = await cargar();
    const f = fetchQueCuenta({});
    expect(next.vecesAfter).toBe(0); // crear el cliente no programa nada: una petición que no consulta no deja línea
    await consultar(f, "cajas");
    expect(next.vecesAfter).toBe(1);
    await consultar(f, "cajas?id=eq.2");
    await consultar(f, "rpc/fn_mi_sesion", { method: "POST" });
    expect(next.vecesAfter).toBe(1);
    expect(lineas).toEqual([]); // nada mientras la pantalla se arma
    await cerrarLaRespuesta();
    expect(lineas).toHaveLength(1);
    expect(lineas[0]).toMatch(/^consultas \/caja: 3 a la base \(1 a la vez, \d+ ms\); repetidas: cajas ×2$/);
  });

  it("en producción, una petición liviana no llama a `after` ni escribe nada", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { fetchQueCuenta } = await cargar();
    const f = fetchQueCuenta({});
    for (let i = 0; i < 29; i++) await consultar(f, `tabla_${i}`);
    expect(next.vecesAfter).toBe(0);
    await cerrarLaRespuesta();
    expect(lineas).toEqual([]);
  });

  it("en producción, al llegar a 30 deja UNA línea de registro, con el total del final", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { fetchQueCuenta } = await cargar();
    const f = fetchQueCuenta({});
    for (let i = 0; i < 30; i++) await consultar(f, i < 5 ? "cajas" : `tabla_${i}`, { method: "POST" });
    expect(next.vecesAfter).toBe(1);
    await consultar(f, "rpc/fn_nombres_personas", { method: "POST" });
    await consultar(f, "rpc/fn_nombres_personas", { method: "POST" });
    expect(next.vecesAfter).toBe(1);
    await cerrarLaRespuesta();
    expect(lineas).toHaveLength(1);
    const linea = JSON.parse(lineas[0]);
    expect(linea).toMatchObject({ evento: "consultas_por_peticion", ruta: "/caja", total: 32, identicas: 0, a_la_vez: 1 });
    expect(linea.consultas["POST cajas"]).toBe(5);
    expect(linea.consultas.fn_nombres_personas).toBe(2);
    expect(Object.keys(linea).sort()).toEqual(["a_la_vez", "consultas", "evento", "identicas", "ms", "ruta", "total"]);
  });

  it("CONSULTAS_AVISO_DESDE cambia el umbral, y en 0 no se cuenta nada: el cliente se crea como si esto no existiera", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CONSULTAS_AVISO_DESDE", "2");
    const { fetchQueCuenta } = await cargar();
    const f = fetchQueCuenta({});
    await consultar(f, "cajas");
    expect(next.vecesAfter).toBe(0);
    await consultar(f, "ubicaciones");
    expect(next.vecesAfter).toBe(1);

    vi.stubEnv("CONSULTAS_AVISO_DESDE", "0");
    const peticion = {};
    expect(fetchQueCuenta(peticion)).toBeUndefined();
    expect(fetchQueCuenta(peticion)).toBeUndefined();
  });
});

describe("cuando Next no está, o falla: no se cuenta y no se rompe nada", () => {
  it("fuera de una petición `after` lanza: la consulta sale igual, no hay línea y no se vuelve a intentar", async () => {
    next.afterLanza = true;
    const { fetchQueCuenta } = await cargar();
    const f = fetchQueCuenta({});
    const r = await consultar(f, "cajas");
    expect(r).toBeInstanceOf(Response);
    await consultar(f, "cajas?id=eq.1");
    await consultar(f, "ubicaciones");
    expect(fetchDeLaBase).toHaveBeenCalledTimes(3);
    expect(next.vecesAfter).toBe(1);
    await cerrarLaRespuesta();
    expect(lineas).toEqual([]);
  });

  it("sin encabezados (dentro de una copia guardada `headers()` lanza; o su promesa falla), la línea sale sin la pantalla", async () => {
    for (const caso of [null, "rechaza"] as const) {
      next.encabezados = caso;
      lineas = [];
      const { fetchQueCuenta } = await cargar();
      await consultar(fetchQueCuenta({}), "cajas");
      await cerrarLaRespuesta();
      expect(lineas, String(caso)).toHaveLength(1);
      expect(lineas[0]).toMatch(/^consultas \?: 1 a la base/);
    }
  });

  it("un alcance que no sirve de llave (no es un objeto) no rompe: ese cliente sale sin contar", async () => {
    const { fetchQueCuenta } = await cargar();
    expect(fetchQueCuenta(undefined as unknown as object)).toBeUndefined();
    expect(fetchQueCuenta("cookies" as unknown as object)).toBeUndefined();
  });
});

describe("lecturas idénticas", () => {
  const dosIguales = async (f: typeof fetch | undefined) => {
    await consultar(f, "colores?select=id,nombre");
    await consultar(f, "colores?select=id,nombre");
  };

  it("mientras se arma una pantalla Next las junta: la segunda no cuenta como viaje", async () => {
    next.armandoPantalla = true;
    const { fetchQueCuenta } = await cargar();
    await dosIguales(fetchQueCuenta({}));
    await cerrarLaRespuesta();
    expect(lineas[0]).toMatch(/^consultas \/caja: 1 a la base \(1 a la vez, \d+ ms\); idénticas que no viajaron: 1$/);
  });

  it("en una ruta /api o una acción no hay armado: las dos viajan", async () => {
    next.armandoPantalla = false;
    const { fetchQueCuenta } = await cargar();
    await dosIguales(fetchQueCuenta({}));
    await cerrarLaRespuesta();
    expect(lineas[0]).toMatch(/^consultas \/caja: 2 a la base \(1 a la vez, \d+ ms\); repetidas: colores ×2$/);
  });
});

describe("el tope de consultas a la vez: CONSULTAS_A_LA_VEZ", () => {
  /** Una base que no responde hasta que se le dice: así se ve cuántas consultas le llegaron a la vez. */
  function baseQueEspera() {
    const enVuelo: { url: string; responder: () => void }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((entrada: RequestInfo | URL) => new Promise<Response>((ok) => void enVuelo.push({ url: String(entrada), responder: () => ok(new Response("[]", { status: 200 })) }))),
    );
    return enVuelo;
  }
  const unRato = () => new Promise<void>((r) => setTimeout(r, 0));

  it("sin la variable no hay tope: las cinco consultas de una petición le llegan juntas a la base (lo de siempre)", async () => {
    const enVuelo = baseQueEspera();
    const { fetchQueCuenta } = await cargar();
    const f = fetchQueCuenta({})!;
    for (let i = 0; i < 5; i++) void f(`${BASE}/tabla_${i}`);
    expect(enVuelo).toHaveLength(5);
  });

  it("con CONSULTAS_A_LA_VEZ=2 le llegan de a dos, en orden, y la línea lo dice", async () => {
    vi.stubEnv("CONSULTAS_A_LA_VEZ", "2");
    const enVuelo = baseQueEspera();
    const { fetchQueCuenta } = await cargar();
    const f = fetchQueCuenta({})!;
    const pedidas = Array.from({ length: 5 }, (_, i) => f(`${BASE}/tabla_${i}`));
    expect(enVuelo.map((c) => c.url)).toEqual([`${BASE}/tabla_0`, `${BASE}/tabla_1`]);
    for (let respondidas = 0; respondidas < 5; respondidas++) {
      expect(enVuelo.length - respondidas).toBeLessThanOrEqual(2);
      enVuelo[respondidas].responder();
      await unRato();
    }
    await Promise.all(pedidas);
    expect(enVuelo.map((c) => c.url)).toEqual(Array.from({ length: 5 }, (_, i) => `${BASE}/tabla_${i}`));
    await cerrarLaRespuesta();
    expect(lineas[0]).toMatch(/^consultas \/caja: 5 a la base \(2 a la vez, \d+ ms\); con tope de 2 a la vez, 3 esperaron su turno \(\d+ ms entre todas\)$/);
  });

  it("la fila es de cada petición: una petición no espera por las consultas de otra", async () => {
    vi.stubEnv("CONSULTAS_A_LA_VEZ", "1");
    const enVuelo = baseQueEspera();
    const { fetchQueCuenta } = await cargar();
    const deUna = fetchQueCuenta({})!;
    const deOtra = fetchQueCuenta({})!;
    void deUna(`${BASE}/cajas`);
    void deUna(`${BASE}/ubicaciones`); // espera a la de arriba
    void deOtra(`${BASE}/colores`); // otra petición: sale ya
    expect(enVuelo.map((c) => c.url)).toEqual([`${BASE}/cajas`, `${BASE}/colores`]);
  });

  it("con la línea apagada y el tope encendido se hace fila y no se escribe nada", async () => {
    vi.stubEnv("CONSULTAS_AVISO_DESDE", "0");
    vi.stubEnv("CONSULTAS_A_LA_VEZ", "1");
    const enVuelo = baseQueEspera();
    const { fetchQueCuenta } = await cargar();
    const f = fetchQueCuenta({});
    expect(f).toBeTypeOf("function");
    void f!(`${BASE}/cajas`);
    void f!(`${BASE}/ubicaciones`);
    expect(enVuelo).toHaveLength(1);
    expect(next.vecesAfter).toBe(0);
  });

  it("con las dos apagadas (línea en 0 y sin tope, o tope en 0) no hay fetch propio: el cliente de siempre", async () => {
    vi.stubEnv("CONSULTAS_AVISO_DESDE", "0");
    const { fetchQueCuenta } = await cargar();
    expect(fetchQueCuenta({})).toBeUndefined();
    vi.stubEnv("CONSULTAS_A_LA_VEZ", "0");
    expect(fetchQueCuenta({})).toBeUndefined();
  });
});

describe("es una línea del registro, no un aviso de error", () => {
  it("ni el contador ni su parte de Next llaman a Sentry ni a capturarError (ADR-0424)", () => {
    for (const archivo of ["./consultas-por-peticion.ts", "./consultas-por-peticion-servidor.ts"]) {
      const fuente = readFileSync(new URL(archivo, import.meta.url), "utf8");
      const codigo = fuente.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(codigo, archivo).not.toMatch(/sentry/i);
      expect(codigo, archivo).not.toMatch(/capturarError|avisarError|from ["'][^"']*errores/);
    }
  });
});
