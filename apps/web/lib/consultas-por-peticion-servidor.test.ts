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

  it("la consulta sale por el fetch global, con lo mismo que recibió más la señal que la corta a los 20 s (ADR-0786)", async () => {
    const { fetchQueCuenta } = await cargar();
    const init = { method: "POST", body: "{}" };
    await consultar(fetchQueCuenta({}), "rpc/fn_mi_sesion", init);
    expect(fetchDeLaBase).toHaveBeenCalledTimes(1);
    const [url, enviado] = fetchDeLaBase.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/rpc/fn_mi_sesion`);
    expect({ ...enviado, signal: undefined }).toEqual({ ...init, signal: undefined });
    expect(enviado.signal).toBeInstanceOf(AbortSignal);
    expect(enviado.signal?.aborted).toBe(false);
  });

  it("mientras se arma una pantalla, una lectura sale SIN señal: el mismo objeto que recibió (con señal, Next dejaría de juntar las idénticas)", async () => {
    next.armandoPantalla = true;
    const { fetchQueCuenta } = await cargar();
    const init = { method: "GET", headers: { accept: "application/json" } };
    await consultar(fetchQueCuenta({}), "colores?select=id", init);
    expect(fetchDeLaBase.mock.calls[0]).toEqual([`${BASE}/colores?select=id`, init]);
    expect(fetchDeLaBase.mock.calls[0][1]).toBe(init);
    // Fuera de un armado (una ruta /api, una acción) Next no junta nada: ahí la lectura lleva la señal y se corta de verdad.
    next.armandoPantalla = false;
    await consultar(fetchQueCuenta({}), "colores?select=id", init);
    expect((fetchDeLaBase.mock.calls[1][1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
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

  it("CONSULTAS_AVISO_DESDE cambia el umbral, y en 0 no se cuenta nada: queda solo la fila de las rechazadas (ADR-0786), sin línea", async () => {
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
    const sinContar = fetchQueCuenta(peticion);
    expect(sinContar).toBeTypeOf("function");
    expect(fetchQueCuenta(peticion)).toBe(sinContar);
    for (let i = 0; i < 40; i++) await consultar(sinContar, `tabla_${i}`);
    expect(next.vecesAfter).toBe(1); // ninguna línea nueva: la de arriba es de la otra petición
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

  it("con las dos apagadas (línea en 0 y sin tope, o tope en 0) no se cuenta ni hay tope: todas salen en el acto y no se escribe nada", async () => {
    vi.stubEnv("CONSULTAS_AVISO_DESDE", "0");
    const enVuelo = baseQueEspera();
    const { fetchQueCuenta } = await cargar();
    const f = fetchQueCuenta({});
    expect(f).toBeTypeOf("function");
    for (let i = 0; i < 5; i++) void f!(`${BASE}/tabla_${i}`).catch(() => undefined); // relleno-a-proposito: la base de esta prueba no responde nunca
    expect(enVuelo).toHaveLength(5);
    vi.stubEnv("CONSULTAS_A_LA_VEZ", "0");
    const g = fetchQueCuenta({});
    expect(g).toBeTypeOf("function");
    for (let i = 0; i < 5; i++) void g!(`${BASE}/tabla_${i}`).catch(() => undefined); // relleno-a-proposito: ídem
    expect(enVuelo).toHaveLength(10);
    expect(next.vecesAfter).toBe(0);
  });
});

describe("las lecturas que la base rechaza por ocupada, y el plazo (ADR-0786): debajo del contador, una fila por petición", () => {
  const ocupada = () =>
    new Response(JSON.stringify({ code: "PT429", message: "Las lecturas pesadas están ocupadas", details: "cuenta", hint: "Reintenta en unos segundos" }), { status: 429 });
  /** Una base que rechaza por ocupada las primeras `veces` y después responde. Anota lo que le piden. */
  function baseOcupada(veces: number) {
    const pedidos: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (entrada: RequestInfo | URL) => {
        pedidos.push(String(entrada).slice(BASE.length + 1));
        return pedidos.length <= veces ? ocupada() : new Response("[]", { status: 200 });
      }),
    );
    return pedidos;
  }
  /** Avanza el reloj (solo `setTimeout` es de mentira) y deja asentar lo que eso desata. */
  const avanzar = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    for (let i = 0; i < 6; i++) await new Promise<void>((listo) => setImmediate(listo));
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.spyOn(Math, "random").mockReturnValue(0); // la espera más corta: 150 ms, luego 225…
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("una lectura rechazada se vuelve a pedir sola y cuenta UNA vez; la línea dice aparte lo que pasó en la fila", async () => {
    const pedidos = baseOcupada(2);
    const { fetchQueCuenta } = await cargar();
    const pedida = fetchQueCuenta({})!(`${BASE}/rpc/fn_estado_resultados`, { method: "POST", body: "{}" });
    await avanzar(0);
    expect(pedidos).toEqual(["rpc/fn_estado_resultados"]); // rechazada: no insiste en el acto
    await avanzar(150);
    expect(pedidos).toHaveLength(2); // rechazada otra vez: ahora espera 225 ms
    await avanzar(224);
    expect(pedidos).toHaveLength(2);
    await avanzar(1);
    expect(pedidos).toHaveLength(3);
    expect((await pedida).status).toBe(200);
    await cerrarLaRespuesta();
    expect(lineas).toHaveLength(1);
    expect(lineas[0]).toMatch(/^consultas \/caja: 1 a la base \(1 a la vez, \d+ ms\); la base rechazó 1 por ocupada \(2 reintentos, 0 sin lugar\)$/);
  });

  it("en producción la línea de registro lleva esas cuentas, y solo si pasó algo", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CONSULTAS_AVISO_DESDE", "1");
    baseOcupada(1);
    const { fetchQueCuenta } = await cargar();
    const pedida = fetchQueCuenta({})!(`${BASE}/rpc/fn_balance_general`, { method: "POST", body: "{}" });
    await avanzar(150);
    expect((await pedida).status).toBe(200);
    await consultar(fetchQueCuenta({}), "cajas"); // otra petición, sin rechazos
    await cerrarLaRespuesta();
    expect(lineas).toHaveLength(2);
    expect(JSON.parse(lineas[0])).toMatchObject({ evento: "consultas_por_peticion", total: 1, consultas: { fn_balance_general: 1 }, ocupadas: 1, reintentos: 1, sin_lugar: 0, sin_respuesta: 0 });
    expect(Object.keys(JSON.parse(lineas[1])).sort()).toEqual(["a_la_vez", "consultas", "evento", "identicas", "ms", "ruta", "total"]);
  });

  it("si no hubo lugar en 20 s, quien llamó recibe el 429 de la base y la línea lo cuenta como «sin lugar»", async () => {
    baseOcupada(Number.POSITIVE_INFINITY);
    const { fetchQueCuenta } = await cargar();
    const pedida = fetchQueCuenta({})!(`${BASE}/rpc/fn_balance_general`, { method: "POST", body: "{}" });
    await avanzar(20_000);
    const respuesta = await pedida;
    expect(respuesta.status).toBe(429);
    expect(await respuesta.json()).toMatchObject({ code: "PT429" });
    await cerrarLaRespuesta();
    expect(lineas[0]).toMatch(/^consultas \/caja: 1 a la base \(1 a la vez, \d+ ms\); la base rechazó 1 por ocupada \(23 reintentos, 1 sin lugar\)$/);
  });

  it("la fila es de cada petición: la consulta que termina en una no le da el turno a la rechazada de otra", async () => {
    const pedidos = baseOcupada(1);
    const { fetchQueCuenta } = await cargar();
    const deUna = fetchQueCuenta({})!;
    const deOtra = fetchQueCuenta({})!;
    const rechazada = deUna(`${BASE}/rpc/fn_de_una`, { method: "POST", body: "{}" });
    await avanzar(0);
    await deOtra(`${BASE}/cajas`);
    await avanzar(100);
    expect(pedidos).toEqual(["rpc/fn_de_una", "cajas"]); // sigue esperando SU reloj
    // En cambio, otra consulta de SU petición que termina sí la bombea, sin esperar a los 150 ms.
    await deUna(`${BASE}/ubicaciones`);
    await avanzar(0);
    expect(pedidos).toEqual(["rpc/fn_de_una", "cajas", "ubicaciones", "rpc/fn_de_una"]);
    expect((await rechazada).status).toBe(200);
  });

  it("con la línea apagada y sin tope la fila sigue ahí: reintenta igual y no escribe nada", async () => {
    vi.stubEnv("CONSULTAS_AVISO_DESDE", "0");
    const pedidos = baseOcupada(1);
    const { fetchQueCuenta } = await cargar();
    const pedida = fetchQueCuenta({})!(`${BASE}/rpc/fn_balance_general`, { method: "POST", body: "{}" });
    await avanzar(150);
    expect((await pedida).status).toBe(200);
    expect(pedidos).toHaveLength(2);
    expect(next.vecesAfter).toBe(0);
  });

  it("con el tope encendido, la rechazada conserva su turno mientras espera y lo deja al entrar: nada se traba", async () => {
    vi.stubEnv("CONSULTAS_A_LA_VEZ", "1");
    const pedidos = baseOcupada(1);
    const { fetchQueCuenta } = await cargar();
    const f = fetchQueCuenta({})!;
    const pesada = f(`${BASE}/rpc/fn_balance_general`, { method: "POST", body: "{}" });
    const liviana = f(`${BASE}/cajas`);
    await avanzar(100);
    expect(pedidos).toEqual(["rpc/fn_balance_general"]);
    await avanzar(50);
    const [a, b] = await Promise.all([pesada, liviana]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(pedidos).toEqual(["rpc/fn_balance_general", "rpc/fn_balance_general", "cajas"]);
    await cerrarLaRespuesta();
    expect(lineas[0]).toMatch(/^consultas \/caja: 2 a la base \(1 a la vez, \d+ ms\); con tope de 1 a la vez, 1 esperaron su turno \(\d+ ms entre todas\); la base rechazó 1 por ocupada \(1 reintentos, 0 sin lugar\)$/);
  });

  it("el plazo: sin respuesta en 20 s la consulta falla con un error que se lee, el pedido se corta y la línea lo cuenta", async () => {
    const senales: (AbortSignal | null | undefined)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_entrada: RequestInfo | URL, init?: RequestInit) => {
        senales.push(init?.signal);
        return new Promise<Response>((_ok, mal) => init?.signal?.addEventListener("abort", () => mal(init.signal!.reason)));
      }),
    );
    const { fetchQueCuenta } = await cargar();
    const pedida = fetchQueCuenta({})!(`${BASE}/rpc/fn_mi_sesion`, { method: "POST", body: "{}" });
    const falla = pedida.then(
      () => null,
      (error: Error) => error,
    );
    await avanzar(19_999);
    expect(senales[0]?.aborted).toBe(false);
    await avanzar(1);
    const error = await falla;
    expect(error).toMatchObject({ name: "AbortError", message: "La base no respondió en 20 segundos" });
    expect(senales[0]?.aborted).toBe(true);
    await cerrarLaRespuesta();
    expect(lineas[0]).toMatch(/^consultas \/caja: 1 a la base \(1 a la vez, \d+ ms\); 1 sin respuesta \(cortadas por tiempo\)$/);
  });
});

describe("es una línea del registro, no un aviso de error", () => {
  it("ni el contador, ni su parte de Next, ni la fila de las rechazadas llaman a Sentry ni a capturarError (ADR-0424)", () => {
    for (const archivo of ["./consultas-por-peticion.ts", "./consultas-por-peticion-servidor.ts", "./lectura-ocupada.ts"]) {
      const fuente = readFileSync(new URL(archivo, import.meta.url), "utf8");
      const codigo = fuente.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      expect(codigo, archivo).not.toMatch(/sentry/i);
      expect(codigo, archivo).not.toMatch(/capturarError|avisarError|from ["'][^"']*errores/);
    }
  });
});
