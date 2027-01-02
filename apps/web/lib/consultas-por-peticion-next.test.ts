// Lo primero: lo que Next hace al arrancar su servidor (deja `AsyncLocalStorage` a mano). Sin esto, sus almacenes de petición no existen.
import "next/dist/server/node-environment-baseline";
import { createRequestStoreForAPI, createRequestStoreForRender } from "next/dist/server/async-storage/request-store";
import { createWorkStore } from "next/dist/server/async-storage/work-store";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchQueCuenta } from "./consultas-por-peticion-servidor";

// El alcance de una petición, con el código de Next DE VERDAD (ADR-0767). Aquí no hay nada de Next de mentira: las peticiones se arman
// con sus propias fábricas (`createWorkStore`, `createRequestStoreForRender` para una pantalla, `createRequestStoreForAPI` para una
// ruta `/api` o una acción) y se corren dentro de sus dos `AsyncLocalStorage`, como hace su servidor. `cookies()`, `headers()` y
// `after()` son los que importa la web. Lo único de mentira es la base (el `fetch` global).
//
// Para qué: el contador reparte las consultas por petición con el objeto que devuelve `await cookies()`. Si una versión nueva de Next
// dejara de devolver el mismo objeto dentro de una petición, la primera prueba sale en rojo antes de publicarla.

function peticionDeNext({ ruta = "/caja", deApi = false }: { ruta?: string; deApi?: boolean } = {}) {
  let alCerrar: (() => void) | null = null;
  const esperas: Promise<unknown>[] = [];
  const workStore = createWorkStore({
    page: deApi ? "/api/x/route" : "/(app)/caja/page",
    renderOpts: {
      experimental: {},
      waitUntil: (promesa: Promise<unknown>) => void esperas.push(promesa),
      onClose: (cb: () => void) => {
        alCerrar = cb;
      },
    },
    buildId: "prueba",
    deploymentId: "",
    previouslyRevalidatedTags: [],
  } as unknown as Parameters<typeof createWorkStore>[0]);
  // Lo que deja `proxy.ts` en cada petición: la pantalla pedida, con su búsqueda.
  const encabezados = new Headers({ cookie: "cayla_ubicacion_activa=x", "x-cayla-ruta": ruta });
  const url = { pathname: ruta.split("?")[0], search: "" };
  const requestStore = deApi
    ? createRequestStoreForAPI({ headers: encabezados } as unknown as Parameters<typeof createRequestStoreForAPI>[0], url, [] as never, undefined, undefined, undefined)
    : createRequestStoreForRender(encabezados as never, undefined, url, {}, [] as never, undefined, undefined, false, undefined, null, null, undefined);
  return {
    requestStore,
    /** Corre algo dentro de la petición, como Next corre una pantalla o una ruta. */
    correr: <T>(trabajo: () => Promise<T>) => workAsyncStorage.run(workStore, () => workUnitAsyncStorage.run(requestStore, trabajo)),
    /** La respuesta terminó de salir: Next corre lo que se le pasó a `after()`. */
    async cerrar() {
      alCerrar?.();
      await Promise.all(esperas);
    },
  };
}

const BASE = "https://base.test/rest/v1";
let lineas: string[] = [];

beforeEach(() => {
  lineas = [];
  vi.spyOn(console, "info").mockImplementation((linea: unknown) => void lineas.push(String(linea)));
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("[]", { status: 200 })),
  );
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("CONSULTAS_AVISO_DESDE", undefined as unknown as string);
  vi.stubEnv("CONSULTAS_A_LA_VEZ", undefined as unknown as string);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Next de verdad: `await cookies()` es la llave de la petición", () => {
  it("dentro de una petición devuelve siempre el mismo objeto, también después de esperar; en otra petición, otro", async () => {
    const a = peticionDeNext();
    const b = peticionDeNext();
    const [a1, a2] = await a.correr(async () => {
      const antes = await cookies();
      await new Promise((r) => setTimeout(r, 5));
      const [despues] = await Promise.all([cookies(), headers()]);
      return [antes, despues];
    });
    const b1 = await b.correr(() => cookies());
    expect(a1).toBe(a2);
    expect(b1).not.toBe(a1);
    expect(typeof a1).toBe("object");
  });

  it("en una ruta /api también es uno por petición (el almacén que puede escribir cookies)", async () => {
    const api = peticionDeNext({ ruta: "/api/fotos/catalogo", deApi: true });
    const [c1, c2] = await api.correr(async () => [await cookies(), await cookies()]);
    expect(c1).toBe(c2);
    expect(c1).toBe(api.requestStore.userspaceMutableCookies);
  });

  it("una acción tiene dos: el de la acción y el de la pantalla que se vuelve a armar (por eso deja dos líneas)", async () => {
    const accion = peticionDeNext({ deApi: true });
    const [mientrasCorre, alArmar] = await accion.correr(async () => {
      const primero = await cookies();
      accion.requestStore.phase = "render"; // lo que hace Next al terminar la acción y pasar a armar la pantalla
      return [primero, await cookies()];
    });
    expect(mientrasCorre).not.toBe(alArmar);
  });

  it("fuera de una petición no hay alcance: `cookies()` y `after()` lanzan (por eso ahí no se cuenta)", async () => {
    expect(() => cookies()).toThrow(/outside a request scope/);
    expect(() => after(() => {})).toThrow(/outside a request scope/);
  });
});

describe("el contador dentro de una petición de Next de verdad", () => {
  it("una pantalla: todos sus clientes cuentan juntos y la línea sale cuando la respuesta ya se fue, con su ruta", async () => {
    const pantalla = peticionDeNext({ ruta: "/caja?cerrar=1" });
    await pantalla.correr(async () => {
      // Tres `createClient()` de la misma pantalla (el marco, la página, un componente): cada uno pide su fetch con SU `await cookies()`.
      const delMarco = fetchQueCuenta(await cookies());
      const deLaPagina = fetchQueCuenta(await cookies());
      const deUnComponente = fetchQueCuenta(await cookies());
      expect(deLaPagina).toBe(delMarco);
      expect(deUnComponente).toBe(delMarco);
      await delMarco!(`${BASE}/rpc/fn_mi_sesion`, { method: "POST" });
      await Promise.all([deLaPagina!(`${BASE}/cajas?estado=eq.abierta`), deLaPagina!(`${BASE}/cajas?id=eq.7`), deUnComponente!(`${BASE}/ubicaciones`)]);
    });
    expect(lineas).toEqual([]); // nada mientras la respuesta no termina
    await pantalla.cerrar();
    expect(lineas).toHaveLength(1);
    expect(lineas[0]).toMatch(/^consultas \/caja: 4 a la base \(3 a la vez, \d+ ms\); repetidas: cajas ×2$/);
  });

  it("dos peticiones a la vez no se mezclan", async () => {
    const caja = peticionDeNext({ ruta: "/caja" });
    const vender = peticionDeNext({ ruta: "/vender" });
    await Promise.all([
      caja.correr(async () => {
        const f = fetchQueCuenta(await cookies())!;
        await f(`${BASE}/cajas`);
        await new Promise((r) => setTimeout(r, 3));
        await f(`${BASE}/rpc/fn_gastos_de_caja`, { method: "POST" });
      }),
      vender.correr(async () => {
        const f = fetchQueCuenta(await cookies())!;
        await Promise.all([f(`${BASE}/colores`), f(`${BASE}/tallas`), f(`${BASE}/variantes`)]);
      }),
    ]);
    await Promise.all([caja.cerrar(), vender.cerrar()]);
    expect(lineas.find((l) => l.startsWith("consultas /caja:"))).toMatch(/: 2 a la base/);
    expect(lineas.find((l) => l.startsWith("consultas /vender:"))).toMatch(/: 3 a la base \(3 a la vez/);
    expect(lineas).toHaveLength(2);
  });

  it("una ruta /api: se cuenta igual, y ahí las lecturas idénticas viajan (no hay pantalla armándose)", async () => {
    const api = peticionDeNext({ ruta: "/api/vender/buscar?q=juana", deApi: true });
    await api.correr(async () => {
      const f = fetchQueCuenta(await cookies())!;
      await f(`${BASE}/colores?select=id`, { method: "GET" });
      await f(`${BASE}/colores?select=id`, { method: "GET" });
    });
    await api.cerrar();
    expect(lineas).toHaveLength(1);
    expect(lineas[0]).toMatch(/^consultas \/api\/vender\/buscar: 2 a la base \(1 a la vez, \d+ ms\); repetidas: colores ×2$/);
    expect(lineas[0]).not.toContain("juana");
  });

  it("con el tope encendido, las consultas de la pantalla viajan de a tantas y cada una corre dentro de SU petición", async () => {
    vi.stubEnv("CONSULTAS_A_LA_VEZ", "2");
    let enVuelo = 0;
    let maximo = 0;
    const rutasVistas: (string | null)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        enVuelo += 1;
        maximo = Math.max(maximo, enVuelo);
        // Lo que Next (y su fetch) verían al salir la consulta: tiene que ser la petición que la pidió, también la que esperó en la fila.
        rutasVistas.push((await headers()).get("x-cayla-ruta"));
        await new Promise((r) => setTimeout(r, 2));
        enVuelo -= 1;
        return new Response("[]", { status: 200 });
      }),
    );
    const pantalla = peticionDeNext({ ruta: "/vender" });
    await pantalla.correr(async () => {
      const f = fetchQueCuenta(await cookies())!;
      await Promise.all(["colores", "tallas", "variantes", "stock", "productos"].map((tabla) => f(`${BASE}/${tabla}`)));
    });
    await pantalla.cerrar();
    expect(maximo).toBe(2);
    expect(rutasVistas).toEqual(["/vender", "/vender", "/vender", "/vender", "/vender"]);
    expect(lineas[0]).toMatch(/^consultas \/vender: 5 a la base \(2 a la vez, \d+ ms\); con tope de 2 a la vez, 3 esperaron su turno \(\d+ ms entre todas\)$/);
  });

  it("una lectura que la base rechaza por ocupada se vuelve a pedir dentro de SU petición y cuenta una sola vez (ADR-0786)", async () => {
    const rutasVistas: (string | null)[] = [];
    let pedidosDeLaPesada = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (entrada: RequestInfo | URL) => {
        // Lo que Next (y su fetch) verían al salir cada pedido. El reintento lo dispara OTRA consulta al terminar: igual tiene que salir
        // dentro de la petición que lo pidió (fuera de ella, `headers()` lanza y este pedido fallaría).
        rutasVistas.push((await headers()).get("x-cayla-ruta"));
        if (String(entrada).endsWith("/rpc/fn_balance_general") && ++pedidosDeLaPesada === 1) {
          return new Response(JSON.stringify({ code: "PT429", message: "Las lecturas pesadas están ocupadas", details: "cuenta", hint: "Reintenta en unos segundos" }), { status: 429 });
        }
        await new Promise((r) => setTimeout(r, 3));
        return new Response("[]", { status: 200 });
      }),
    );
    const pantalla = peticionDeNext({ ruta: "/finanzas/reportes/balance" });
    const estados = await pantalla.correr(async () => {
      const f = fetchQueCuenta(await cookies())!;
      const [pesada, liviana] = await Promise.all([f(`${BASE}/rpc/fn_balance_general`, { method: "POST", body: "{}" }), f(`${BASE}/rpc/fn_saldos_iniciales`, { method: "POST" })]);
      return [pesada.status, liviana.status];
    });
    await pantalla.cerrar();
    expect(estados).toEqual([200, 200]);
    expect(pedidosDeLaPesada).toBe(2);
    expect(rutasVistas).toEqual(["/finanzas/reportes/balance", "/finanzas/reportes/balance", "/finanzas/reportes/balance"]);
    // Dos consultas de la pantalla, no tres: el reintento no cuenta. Lo que pasó en la fila va aparte.
    expect(lineas[0]).toMatch(/^consultas \/finanzas\/reportes\/balance: 2 a la base \(2 a la vez, \d+ ms\); la base rechazó 1 por ocupada \(1 reintentos, 0 sin lugar\)$/);
  });

  it("en producción: bajo el umbral no se programa nada; al pasarlo, una línea de registro", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CONSULTAS_AVISO_DESDE", "3");
    const liviana = peticionDeNext({ ruta: "/sin-acceso" });
    const pesada = peticionDeNext({ ruta: "/clientas/3f2a8a1e-1111-4222-8333-444455556666" });
    await liviana.correr(async () => {
      const f = fetchQueCuenta(await cookies())!;
      await f(`${BASE}/rpc/fn_mi_sesion`, { method: "POST" });
      await f(`${BASE}/ubicaciones`);
    });
    await pesada.correr(async () => {
      const f = fetchQueCuenta(await cookies())!;
      for (const tabla of ["clientas", "ventas", "venta_items", "apartados"]) await f(`${BASE}/${tabla}?clienta_id=eq.3f2a8a1e-1111-4222-8333-444455556666`);
    });
    await Promise.all([liviana.cerrar(), pesada.cerrar()]);
    expect(lineas).toHaveLength(1);
    expect(JSON.parse(lineas[0])).toMatchObject({
      evento: "consultas_por_peticion",
      ruta: "/clientas/[id]",
      total: 4,
      identicas: 0,
      a_la_vez: 1,
      consultas: { apartados: 1, clientas: 1, venta_items: 1, ventas: 1 },
    });
    expect(lineas[0]).not.toContain("3f2a8a1e");
  });
});

// ───────────── Las lecturas idénticas, con el armado de pantallas de React de verdad ─────────────
//
// El contador no cuenta como viaje la segunda lectura idéntica de una pantalla, porque Next la responde con la primera. Eso se comprueba
// aquí con las piezas de verdad: el servidor de Server Components que trae Next (`react-server-dom-turbopack`), su `createDedupeFetch`
// (lo que envuelve al `fetch` global) y `cache()` de React en su versión de servidor. Esa versión de React solo se carga con
// `--conditions react-server`, así que corre en un proceso aparte. La «base» es un fetch que anota lo que de verdad le llega.
const GUION = `
require("next/dist/server/node-environment-baseline");
const React = require("react");
const { createDedupeFetch } = require("next/dist/server/lib/dedupe-fetch");
const { renderToReadableStream } = require("next/dist/compiled/react-server-dom-turbopack/server.node");
// El contador y la fila son TypeScript: se pasan a JavaScript aquí mismo, sin depender de que esta versión de Node sepa leerlo.
const ts = require("typescript");
function cargar(archivo) {
  const codigo = ts.transpileModule(require("node:fs").readFileSync(archivo, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const modulo = { exports: {} };
  new Function("module", "exports", codigo)(modulo, modulo.exports);
  return modulo.exports;
}
const { crearMedicion } = cargar("./lib/consultas-por-peticion.ts");
const { crearFilaDeLecturas } = cargar("./lib/lectura-ocupada.ts");

const U = "https://base.test/rest/v1/";
const LEER = { method: "GET", headers: { accept: "application/json", authorization: "Bearer x" } };
const sonda = React.cache(() => ({}));

async function pedir() {
  const llegaron = [];
  const fetchDeNext = createDedupeFetch(async (url, init) => { llegaron.push((init && init.method || "GET") + " " + String(url).slice(U.length)); return new Response("[]"); });
  const medicion = crearMedicion({ fetch: fetchDeNext, juntaIdenticas: () => sonda() === sonda() });
  const f = medicion.fetch;
  await f(U + "colores?select=id", LEER);
  await new Promise((r) => setTimeout(r, 5));
  await Promise.all([f(U + "colores?select=id", LEER), f(U + "colores?select=id", LEER)]);
  await f(U + "colores?select=id,nombre", LEER);
  await f(U + "colores?select=id", { ...LEER, headers: { ...LEER.headers, accept: "application/vnd.pgrst.object+json" } });
  await f(U + "colores?select=id", { ...LEER, signal: new AbortController().signal });
  await f(U + "rpc/fn_x", { method: "POST", body: "{}" });
  await f(U + "rpc/fn_x", { method: "POST", body: "{}" });
  const foto = medicion.foto();
  return { llegaron: llegaron.length, total: foto.total, identicas: foto.identicas, porNombre: foto.porNombre };
}

// ADR-0786. Dos lecturas idénticas y la base rechaza por ocupada la primera vez que le piden esa vista. Por debajo, el fetch de Next;
// encima, la fila; encima, el contador: como en consultas-por-peticion-servidor.ts.
async function pedirConLaBaseOcupada() {
  const llegaron = [];
  let rechazos = 0;
  const fetchDeNext = createDedupeFetch(async (url, init) => {
    llegaron.push(init && init.signal ? "con señal" : "sin señal");
    if (rechazos++ === 0) return new Response(JSON.stringify({ code: "PT429", message: "Las lecturas pesadas están ocupadas", details: "cuenta", hint: "Reintenta en unos segundos" }), { status: 429 });
    return new Response(JSON.stringify([{ listo: true }]));
  });
  const juntan = () => sonda() === sonda();
  const fila = crearFilaDeLecturas({ fetch: fetchDeNext, juntaLecturas: juntan, azar: () => 0 });
  const medicion = crearMedicion({ fetch: fila.fetch, juntaIdenticas: juntan });
  const [a, b] = await Promise.all([medicion.fetch(U + "vista_pesada?select=*", LEER), medicion.fetch(U + "vista_pesada?select=*", LEER)]);
  const foto = medicion.foto();
  return { estados: [a.status, b.status], datos: [await a.json(), await b.json()], llegaron, total: foto.total, identicas: foto.identicas, fila: fila.foto() };
}

(async () => {
  const fuera = await pedir();
  const ocupadaFuera = await pedirConLaBaseOcupada();
  let pantalla = null;
  let ocupadaPantalla = null;
  async function Pantalla() { pantalla = await pedir(); ocupadaPantalla = await pedirConLaBaseOcupada(); return "lista"; }
  const lector = renderToReadableStream(React.createElement(Pantalla), {}).getReader();
  while (!(await lector.read()).done) {}
  process.stdout.write(JSON.stringify({ react: React.version, fuera, pantalla, ocupadaFuera, ocupadaPantalla }));
})();
`;

type ConLaBaseOcupada = { estados: number[]; datos: unknown[]; llegaron: string[]; total: number; identicas: number; fila: { ocupadas: number; reintentos: number; sinLugar: number; sinRespuesta: number } };

describe("React y Next de verdad: las lecturas idénticas de una pantalla", () => {
  // UNA corrida del guion para las dos pruebas (levanta un proceso aparte).
  let corrida: (Record<"fuera" | "pantalla", { llegaron: number; total: number; identicas: number; porNombre: Record<string, number> }> & Record<"ocupadaFuera" | "ocupadaPantalla", ConLaBaseOcupada>) | null = null;
  const correrElGuion = () =>
    (corrida ??= JSON.parse(
      execFileSync(process.execPath, ["--conditions", "react-server", "--input-type=commonjs", "-e", GUION], {
        cwd: fileURLToPath(new URL("..", import.meta.url)),
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }),
    ));

  it("una lectura rechazada por ocupada: el reintento viaja de verdad (Next no le responde con el 429 que ya tiene guardado) y las idénticas siguen contando una", () => {
    const { ocupadaFuera, ocupadaPantalla } = correrElGuion();
    // Armando una pantalla, las dos lecturas idénticas son UN viaje (sin señal: Next las junta) y a las dos les toca el rechazo. Cada
    // una se vuelve a pedir CON señal, de a una: sin la señal, Next respondería el reintento con el mismo 429 y nunca entrarían.
    expect(ocupadaPantalla).toEqual({
      estados: [200, 200],
      datos: [[{ listo: true }], [{ listo: true }]],
      llegaron: ["sin señal", "con señal", "con señal"],
      total: 1,
      identicas: 1,
      fila: { ocupadas: 2, reintentos: 2, sinLugar: 0, sinRespuesta: 0 },
    });
    // Fuera de un armado Next no junta nada: viajan las dos (con señal: se pueden cortar), una entra y la rechazada se vuelve a pedir
    // en cuanto la otra termina.
    expect(ocupadaFuera).toEqual({
      estados: [200, 200],
      datos: [[{ listo: true }], [{ listo: true }]],
      llegaron: ["con señal", "con señal", "con señal"],
      total: 2,
      identicas: 0,
      fila: { ocupadas: 1, reintentos: 1, sinLugar: 0, sinRespuesta: 0 },
    });
  }, 60_000);

  it("lo que el contador dice que viajó es lo que le llegó a la base, armando una pantalla y fuera de ella", () => {
    const { fuera, pantalla } = correrElGuion();
    // Fuera de un armado (una ruta /api, una acción) Next no junta nada: las 8 viajan y las 8 se cuentan.
    expect(fuera).toEqual({ llegaron: 8, total: 8, identicas: 0, porNombre: { colores: 6, fn_x: 2 } });
    // Armando una pantalla, las tres lecturas idénticas son UN viaje (también las dos que salieron a la vez). Siguen viajando la que
    // pide otras columnas, la que pide otro formato, la que lleva señal propia y las dos funciones por POST.
    expect(pantalla).toEqual({ llegaron: 6, total: 6, identicas: 2, porNombre: { colores: 4, fn_x: 2 } });
  }, 60_000);
});
