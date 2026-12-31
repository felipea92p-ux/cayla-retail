import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { esFalloDeLaBase } from "./base-caida-reglas";
import { esFalloDeRed, esRespuestaIncierta, type ErrorEscritura } from "./error-escritura";
import { campanasSinFilas } from "./ganamos-reglas";
import { fallaLegible } from "./gastos-telar-reglas";
import { armarMes } from "./resumen-bloques";
import fixtureDelResumen from "./resumen-finanzas.fixture.json";
import { explicarFallaLectura, leerResumen } from "./resumen-finanzas-reglas";
import {
  ADMITIDA_TRAS_MS,
  CODIGO_LECTURA_OCUPADA,
  crearFilaDeLecturas,
  esFallaPorOcupada,
  esLecturaOcupada,
  esperaDeReintento,
  fallaDeLaBase,
  fallaDeLectura,
  fallaSiOcupada,
  fetchConPlazo,
  FRASE_LECTURA_OCUPADA,
  leerRechazo,
  MENSAJE_DE_LA_BASE_OCUPADA,
  PLAZO_DE_LA_BASE_MS,
  sinFallasRepetidas,
} from "./lectura-ocupada";

// «La web no insiste» (ADR-0786). Cuando la base rechaza una lectura pesada porque está ocupada (HTTP 429 con `code: PT429`), la web
// del servidor la pone en una fila de la petición y la vuelve a pedir de a una; nada espera más de 20 s; y la pantalla dice que Finanzas
// está ocupada. Aquí va la lógica pura, con una base, un reloj y un azar de mentira: ninguna prueba espera de verdad.
//
// La parte de Next (a qué petición pertenece cada fila, y qué cuenta el contador de ADR-0767) está en `consultas-por-peticion-servidor.test.ts`
// y, con el Next de verdad, en `consultas-por-peticion-next.test.ts`.

const ssr = vi.hoisted(() => ({ opciones: [] as unknown[] }));
// Solo para la última prueba: ver con qué opciones se crea el cliente del navegador, sin crear uno de verdad.
vi.mock("@supabase/ssr", () => ({
  createBrowserClient: (_url: string, _llave: string, opciones: unknown) => {
    ssr.opciones.push(opciones);
    return {};
  },
}));

const BASE = "https://base.test";
const rpc = (funcion: string) => `${BASE}/rest/v1/rpc/${funcion}`;
const cuerpoOcupada = (detalle: string) => ({ code: "PT429", message: "Las lecturas pesadas están ocupadas", details: detalle, hint: "Reintenta en unos segundos" });
/** Lo que responde PostgREST cuando la base rechaza la lectura (contrato de la migración 20261230230000). */
const ocupada = (detalle = "cuenta") => new Response(JSON.stringify(cuerpoOcupada(detalle)), { status: 429, headers: { "content-type": "application/json; charset=utf-8" } });
const bien = (cuerpo: unknown = [{ listo: true }]) => new Response(JSON.stringify(cuerpo), { status: 200, headers: { "content-type": "application/json" } });
/** Una lectura como la arma supabase-js: una función por POST, con sus encabezados y su cuerpo. */
const LEER: RequestInit = {
  method: "POST",
  headers: { "content-type": "application/json", authorization: "Bearer de-mentira", "content-profile": "retail" },
  body: '{"p_desde":"2026-12-01","p_hasta":"2026-12-30"}',
};

type Llamada = { entrada: RequestInfo | URL; init: RequestInit | undefined; cuando: number; responder: (r: Response) => void; fallar: (e: unknown) => void };

/** Deja correr lo que quedó pendiente (leer la copia de una respuesta, las promesas encadenadas). No mueve el reloj de mentira. */
const asentar = async () => {
  for (let i = 0; i < 6; i++) await new Promise<void>((listo) => setImmediate(listo));
};

/** Un reloj que solo avanza cuando la prueba lo dice, con sus temporizadores. */
function relojDeMentira() {
  let ahora = 0;
  let serie = 0;
  let tareas: { cuando: number; orden: number; tarea: () => void }[] = [];
  return {
    ahora: () => ahora,
    /** Lo que se le pasa a la fila: programa una tarea y devuelve cómo cancelarla. */
    programar(tarea: () => void, ms: number) {
      const mia = { cuando: ahora + ms, orden: serie++, tarea };
      tareas.push(mia);
      return () => {
        tareas = tareas.filter((t) => t !== mia);
      };
    },
    /** Avanza el reloj: corre, en orden, cada tarea que venza en el camino (y deja asentar lo que cada una desata). */
    async avanzar(ms: number) {
      const hasta = ahora + ms;
      await asentar();
      for (;;) {
        const siguiente = tareas.filter((t) => t.cuando <= hasta).sort((a, b) => a.cuando - b.cuando || a.orden - b.orden)[0];
        if (!siguiente) break;
        tareas = tareas.filter((t) => t !== siguiente);
        ahora = siguiente.cuando;
        siguiente.tarea();
        await asentar();
      }
      ahora = hasta;
    },
    /** Cuántos temporizadores quedan vivos. */
    pendientes: () => tareas.length,
  };
}

/**
 * Una base de mentira: anota cada pedido y responde cuando la prueba lo dice (o sola, si se le da `automatica`). Como el `fetch` de
 * verdad, si la señal del pedido se corta, el pedido falla con el motivo de la señal.
 */
function baseDeMentira(reloj: { ahora: () => number }, automatica?: (llamada: Llamada, numero: number) => Response | undefined) {
  const llamadas: Llamada[] = [];
  const fetch = ((entrada: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((responder, fallar) => {
      const llamada: Llamada = { entrada, init, cuando: reloj.ahora(), responder, fallar };
      llamadas.push(llamada);
      const senal = init?.signal;
      if (senal?.aborted) return fallar(senal.reason);
      senal?.addEventListener("abort", () => fallar(senal.reason), { once: true });
      const sola = automatica?.(llamada, llamadas.length);
      if (sola) responder(sola);
    })) as typeof globalThis.fetch;
  return { fetch, llamadas };
}

function armar(opciones: { azar?: number; automatica?: (llamada: Llamada, numero: number) => Response | undefined; juntaLecturas?: () => boolean; admitidaTrasMs?: number } = {}) {
  const reloj = relojDeMentira();
  const base = baseDeMentira(reloj, opciones.automatica);
  const fila = crearFilaDeLecturas({
    fetch: base.fetch,
    programar: reloj.programar,
    azar: () => opciones.azar ?? 0,
    juntaLecturas: opciones.juntaLecturas,
    admitidaTrasMs: opciones.admitidaTrasMs,
  });
  return { ...base, reloj, fila };
}

/** Sigue una promesa sin esperarla: para preguntar si ya terminó. */
function seguir<T>(promesa: Promise<T>) {
  const seguida: { estado: "pendiente" | "resuelta" | "rechazada"; valor?: T; error?: unknown } = { estado: "pendiente" };
  promesa.then(
    (valor) => Object.assign(seguida, { estado: "resuelta", valor }),
    (error) => Object.assign(seguida, { estado: "rechazada", error }),
  );
  return seguida;
}

/** Los nombres de las funciones pedidas, en orden: `["fn_a", "fn_b"]`. */
const funciones = (llamadas: Llamada[]) => llamadas.map((l) => String(l.entrada).split("/rest/v1/")[1].split("?")[0].replace("rpc/", ""));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("esLecturaOcupada: reconocer el rechazo de la base", () => {
  it("por el `code` del error de supabase-js (PT429), venga como venga", () => {
    expect(CODIGO_LECTURA_OCUPADA).toBe("PT429");
    expect(esLecturaOcupada(cuerpoOcupada("cuenta"))).toBe(true);
    expect(esLecturaOcupada({ code: "PT429" })).toBe(true);
    // Con `.throwOnError()` supabase-js lanza el mismo error: un `Error` con su `code`.
    expect(esLecturaOcupada(Object.assign(new Error("Las lecturas pesadas están ocupadas"), { code: "PT429" }))).toBe(true);
  });

  it("nada más lo es: otro código, un corte, un texto que se le parece, nada", () => {
    for (const otro of [
      null,
      undefined,
      {},
      { code: null },
      { code: "57014", message: "canceling statement due to statement timeout" },
      { code: "PGRST003", message: "Timed out acquiring connection from connection pool." },
      { code: "P0001", message: "Las lecturas pesadas están ocupadas" },
      { code: "PT409" },
      { message: "PT429" },
      "PT429",
      429,
    ]) {
      expect(esLecturaOcupada(otro), JSON.stringify(otro)).toBe(false);
    }
  });

  it("por la respuesta HTTP: un 429 con ese `code` en el cuerpo. Mira una copia: la respuesta queda entera para quien la pidió", async () => {
    const rechazo = ocupada("fila");
    // Devuelve también por qué no hubo lugar (el `details` de la base): «pausa» no se espera.
    expect(await leerRechazo(rechazo)).toEqual({ detalle: "fila" });
    expect(rechazo.bodyUsed).toBe(false);
    expect(await rechazo.json()).toEqual(cuerpoOcupada("fila"));
    expect(await leerRechazo(new Response(JSON.stringify({ code: "PT429" }), { status: 429 }))).toEqual({ detalle: null });
  });

  it("un 429 que no es de la base (la puerta de la API), otro estado con ese cuerpo o un 429 vacío no lo son", async () => {
    expect(await leerRechazo(new Response("Too Many Requests", { status: 429 }))).toBeNull();
    expect(await leerRechazo(new Response(JSON.stringify({ code: "over_request_rate_limit", message: "Rate limit" }), { status: 429 }))).toBeNull();
    expect(await leerRechazo(new Response(JSON.stringify(cuerpoOcupada("cuenta")), { status: 200 }))).toBeNull();
    expect(await leerRechazo(new Response(JSON.stringify(cuerpoOcupada("cuenta")), { status: 500 }))).toBeNull();
    expect(await leerRechazo(new Response(null, { status: 429 }))).toBeNull();
    expect(await leerRechazo(new Response("[1, 2", { status: 429 }))).toBeNull();
  });
});

describe("esperaDeReintento: al azar entre 150 y 400 ms, ×1,5 por cada rechazo seguido, con tope de 1 s", () => {
  it("el primer rechazo espera entre 150 y 400 ms, según el azar", () => {
    expect(esperaDeReintento(1, 0)).toBe(150);
    expect(esperaDeReintento(1, 0.5)).toBe(275);
    expect(esperaDeReintento(1, 1)).toBe(400);
  });

  it("cada rechazo seguido la multiplica por 1,5", () => {
    expect([1, 2, 3, 4, 5].map((n) => esperaDeReintento(n, 0))).toEqual([150, 225, 338, 506, 759]);
    expect([1, 2, 3].map((n) => esperaDeReintento(n, 1))).toEqual([400, 600, 900]);
  });

  it("nunca pasa de 1 s, por muchos rechazos que lleve", () => {
    expect(esperaDeReintento(6, 0)).toBe(1000);
    expect(esperaDeReintento(4, 1)).toBe(1000);
    expect(esperaDeReintento(500, 0.3)).toBe(1000);
    expect(esperaDeReintento(Number.POSITIVE_INFINITY, 0)).toBe(1000);
  });

  it("con cualquier azar y cualquier cuenta, siempre queda entre 150 ms y 1 s", () => {
    let semilla = 11;
    for (let i = 0; i < 400; i++) {
      semilla = (semilla * 1103515245 + 12345) % 2147483648;
      const espera = esperaDeReintento(1 + (i % 12), semilla / 2147483648);
      expect(espera).toBeGreaterThanOrEqual(150);
      expect(espera).toBeLessThanOrEqual(1000);
    }
    // Un azar o una cuenta que no sirven (fuera de rango, sin número) no rompen la espera.
    for (const [rechazos, azar] of [[0, 0], [-3, 0], [Number.NaN, 0.5], [1, -1], [1, 7], [1, Number.NaN]] as const) {
      const espera = esperaDeReintento(rechazos, azar);
      expect(espera, `${rechazos}, ${azar}`).toBeGreaterThanOrEqual(150);
      expect(espera, `${rechazos}, ${azar}`).toBeLessThanOrEqual(400);
    }
  });
});

describe("la frase, en un solo lugar", () => {
  it("«Finanzas está ocupada. Reintenta en un momento.»", () => {
    expect(FRASE_LECTURA_OCUPADA).toBe("Finanzas está ocupada. Reintenta en un momento.");
  });

  it("la falla de una lectura rechazada es la frase; la de cualquier otro error, el «No se pudo leer…» de siempre", () => {
    expect(fallaDeLectura("el Balance", cuerpoOcupada("espera"))).toBe("Finanzas está ocupada. Reintenta en un momento.");
    expect(fallaDeLectura("el Balance", { message: "canceling statement due to statement timeout", code: "57014" })).toBe(
      "No se pudo leer el Balance: canceling statement due to statement timeout",
    );
    expect(fallaDeLectura("las campañas", { message: "fetch failed" })).toBe("No se pudo leer las campañas: fetch failed");
  });

  it("la lectura que arma su propio texto lo conserva, salvo que el error sea el rechazo", () => {
    expect(fallaSiOcupada(cuerpoOcupada("fila"), "No se pudieron leer los saldos por cuenta: x")).toBe(FRASE_LECTURA_OCUPADA);
    expect(fallaSiOcupada({ code: "57014", message: "x" }, "No se pudieron leer los saldos por cuenta: x")).toBe("No se pudieron leer los saldos por cuenta: x");
    expect(fallaSiOcupada(null, "No se pudo leer lo que viene en la caja.")).toBe("No se pudo leer lo que viene en la caja.");
  });

  it("quien recibe la falla ya armada puede saber si fue por la base ocupada", () => {
    expect(esFallaPorOcupada(fallaDeLectura("el estado de resultados", cuerpoOcupada("cuenta")))).toBe(true);
    expect(esFallaPorOcupada(fallaDeLectura("el estado de resultados", { message: "fetch failed" }))).toBe(false);
    expect(esFallaPorOcupada(null)).toBe(false);
    expect(esFallaPorOcupada(undefined)).toBe(false);
    expect(esFallaPorOcupada("")).toBe(false);
  });

  it("pasa entera por `fallaLegible`, que es por donde varias pantallas de Finanzas pintan su falla", () => {
    expect(fallaLegible(FRASE_LECTURA_OCUPADA)).toBe(FRASE_LECTURA_OCUPADA);
  });

  it("varias lecturas rechazadas en la misma pantalla dicen la frase una sola vez", () => {
    const rechazada = fallaDeLectura("el Balance", cuerpoOcupada("cuenta"));
    expect(sinFallasRepetidas([rechazada, null, fallaDeLectura("la comprobación del Balance", cuerpoOcupada("cuenta")), undefined, "No se pudo leer los saldos de arranque: x", rechazada, ""])).toEqual([
      FRASE_LECTURA_OCUPADA,
      "No se pudo leer los saldos de arranque: x",
    ]);
    expect(sinFallasRepetidas([null, undefined])).toEqual([]);
  });
});

describe("las lecturas de Finanzas dicen la frase: ninguna arma su falla con el mensaje crudo de la base sin pasar por aquí", () => {
  const WEB = fileURLToPath(new URL("..", import.meta.url));
  const leer = (archivo: string) => readFileSync(join(WEB, archivo), "utf8");
  // Sin comentarios: un ejemplo escrito en un comentario no es código.
  const sinComentarios = (fuente: string) => fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;{}()])\/\/.*$/gm, "$1");
  /** Un texto armado con lo que dijo la base: `…${error.message}…`. */
  const MENSAJE_CRUDO = /`[^`]*\$\{[^}]*\.message\}[^`]*`/;
  /** Lo que va al registro del servidor o al aviso de errores no es lo que ve la pantalla. */
  const ES_REGISTRO = /console\.(?:error|warn|info)\(|capturarError\(/;
  const PASA_POR_LA_FRASE = /fallaSiOcupada\(|fallaDeLectura\(/;
  const sinLaFrase = (archivo: string) =>
    sinComentarios(leer(archivo))
      .split("\n")
      .filter((linea) => MENSAJE_CRUDO.test(linea) && !ES_REGISTRO.test(linea) && !PASA_POR_LA_FRASE.test(linea))
      .map((linea) => `${archivo}: ${linea.trim().slice(0, 140)}`);

  /** Los archivos de `carpeta` (y de sus subcarpetas) que son código de la web. */
  const archivosDe = (carpeta: string): string[] =>
    readdirSync(join(WEB, carpeta), { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? archivosDe(`${carpeta}/${e.name}`) : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [`${carpeta}/${e.name}`] : [],
    );

  // Las lecturas que usan las pantallas de Finanzas: lo que importan de `lib/` sus rutas, sus componentes y sus rutas /api.
  const DE_FINANZAS = ["app/(app)/finanzas", "app/api/finanzas", "components/finanzas"];
  const libsDeFinanzas = [
    ...new Set(
      DE_FINANZAS.flatMap(archivosDe)
        .flatMap((archivo) => [...leer(archivo).matchAll(/from "@\/lib\/([a-z0-9-]+)"/g)].map((m) => m[1]))
        .map((nombre) => `lib/${nombre}.ts`)
        .filter((archivo) => existsSync(join(WEB, archivo))),
    ),
  ].sort();
  // Y las que esas llaman por dentro para leer (no las importa ninguna pantalla directamente).
  const POR_DENTRO = ["lib/diario-entero.ts", "lib/plan-compra-inversion-lectura.ts", "lib/resumen-bloques.ts", "lib/resumen-finanzas-reglas.ts", "lib/estados-serie.ts"];
  /**
   * Las que Finanzas usa pero son de OTRO módulo (Compras, la identidad, Configuración): también las abren pantallas que no son de
   * Finanzas, y ahí «Finanzas está ocupada» no diría la verdad. Sus errores siguen diciendo lo de siempre.
   */
  const DE_OTRO_MODULO = new Set(["lib/compras.ts", "lib/proveedores.ts", "lib/ordenes-compra.ts", "lib/comprobantes-produccion.ts", "lib/adjuntos-compra.ts", "lib/persona-actual.ts", "lib/configuracion.ts"]);

  it("el candado mira de verdad: encuentra las lecturas de Finanzas y sabe ver un mensaje crudo", () => {
    expect(libsDeFinanzas.length).toBeGreaterThan(40);
    for (const esperada of ["lib/balance.ts", "lib/resultados.ts", "lib/flujo-caja.ts", "lib/cuentas-dinero.ts", "lib/gastos.ts", "lib/contador.ts", "lib/presupuesto.ts", "lib/cierre.ts"]) {
      expect(libsDeFinanzas, esperada).toContain(esperada);
    }
    const cruda = "  if (error) return { datos: [], falla: `No se pudo leer el Balance: ${error.message}` };";
    expect(MENSAJE_CRUDO.test(cruda) && !PASA_POR_LA_FRASE.test(cruda)).toBe(true);
    expect(PASA_POR_LA_FRASE.test("  if (error) return { datos: [], falla: fallaSiOcupada(error, `No se pudieron leer los saldos: ${error.message}`) };")).toBe(true);
    // El control: una lib de otro módulo que sí arma su texto con el mensaje crudo (por eso está en la lista de las que no se tocan).
    expect(sinLaFrase("lib/configuracion.ts").length).toBeGreaterThan(0);
  });

  it("ninguna lectura de Finanzas le pone a la pantalla el mensaje crudo de la base sin preguntar antes si fue el rechazo por ocupada", () => {
    const pendientes = [...libsDeFinanzas, ...POR_DENTRO].filter((archivo) => !DE_OTRO_MODULO.has(archivo)).flatMap(sinLaFrase);
    expect(
      pendientes,
      "Estas lecturas de Finanzas arman su falla con `error.message` a secas. Con la base ocupada (PT429) tienen que decir la frase: usa " +
        "`fallaDeLectura(que, error)` o `fallaSiOcupada(error, textoDeSiempre)` de lib/lectura-ocupada.ts.",
    ).toEqual([]);
  });

  it("las que tienen su texto fijo (sin el mensaje de la base) también preguntan por la frase", () => {
    // Estas no las ve el candado de arriba: su texto de falla no lleva `error.message`. Se listan a mano.
    for (const [archivo, marca] of [
      ["lib/resumen-telar.ts", "fallaSiOcupada("], // «Tu caja en las próximas dos semanas» (fn_flujo_caja_proyeccion)
      ["lib/plan-compra-inversion-lectura.ts", "esLecturaOcupada("], // «Inversión en mercadería»
      ["components/finanzas/bolsillos/Movimientos.tsx", "esFallaPorOcupada("], // «Movimientos» y «Semana a semana» (fn_flujo_caja_real…)
    ] as const) {
      expect(sinComentarios(leer(archivo)), archivo).toContain(marca);
    }
  });

  it("la pantalla que junta varias fallas en una lista la arma con `sinFallasRepetidas`: tres lecturas rechazadas dicen la frase una vez", () => {
    // Antes cada falla tenía su texto («No se pudo leer el Balance: …», «…la comprobación…») y la lista se armaba con `[…].filter(…)`.
    // Con la frase, tres lecturas rechazadas darían tres avisos idénticos (y, donde el texto es la `key` de React, tres claves iguales).
    const LISTA_A_MANO = /\[[^\[\]]*\.falla\b[^\[\]]*\]\s*\.filter\(/;
    const paginas = archivosDe("app/(app)/finanzas");
    const aMano = paginas.flatMap((archivo) =>
      sinComentarios(leer(archivo))
        .split("\n")
        .filter((linea) => LISTA_A_MANO.test(linea))
        .map((linea) => `${archivo}: ${linea.trim().slice(0, 120)}`),
    );
    expect(aMano, "Arma la lista con `sinFallasRepetidas([…])` de lib/lectura-ocupada.ts.").toEqual([]);
    // Y el candado mira de verdad: estas cinco pantallas juntan varias fallas.
    const conLista = paginas.filter((archivo) => leer(archivo).includes("sinFallasRepetidas(")).sort();
    expect(conLista).toEqual([
      "app/(app)/finanzas/dinero/claure/page.tsx",
      "app/(app)/finanzas/dinero/conciliacion/page.tsx",
      "app/(app)/finanzas/dinero/page.tsx",
      "app/(app)/finanzas/gastos/page.tsx",
      "app/(app)/finanzas/reportes/balance/page.tsx",
    ]);
    expect(LISTA_A_MANO.test("  const fallas = [chequeos.falla, lineas.falla].filter((f): f is string => !!f);")).toBe(true);
  });

  it("el Resumen: su explicación de la falla, el estado de resultados del mes y las campañas dicen la frase cuando la causa fue la base ocupada", () => {
    // `explicarFallaLectura`: por donde pasan la lectura por partes del Resumen y «qué tan seguro es este número».
    expect(explicarFallaLectura(cuerpoOcupada("cuenta"), "leer el resumen")).toBe(FRASE_LECTURA_OCUPADA);
    expect(explicarFallaLectura({ code: "57014", message: "canceling statement due to statement timeout" }, "leer el resumen")).toBe(
      "No se pudo leer el resumen. Vuelve a cargar la página; si sigue igual, avisa a Felipe.",
    );
    expect(explicarFallaLectura(null, "leer el resumen")).toBe("No se pudo leer el resumen. Vuelve a cargar la página; si sigue igual, avisa a Felipe.");

    // `armarMes`: recibe la falla ya armada del estado de resultados y escribe la del bloque.
    const base = leerResumen(fixtureDelResumen.todas);
    const delMes = (falla: string | null) => armarMes({ base, estadoMes: { datos: [], falla }, mes: "2026-12", hoy: "2026-12-30", periodo: { unMes: true }, faltaDelMes: null }).r.resultadosMes;
    expect(delMes(fallaDeLectura("el estado de resultados", cuerpoOcupada("fila")))).toEqual({ estado: "falla", mensaje: FRASE_LECTURA_OCUPADA });
    expect(delMes("No se pudo leer el estado de resultados: fetch failed")).toEqual({
      estado: "falla",
      mensaje: "No se pudo leer el estado de resultados de este mes. Vuelve a cargar la página en un rato.",
    });
    expect(delMes(null).estado).toBe("ok");

    // Las PARTES del Resumen, de respaldo. `fn_resumen_finanzas_partes` atrapa el error de cada parte y lo manda DENTRO de una respuesta
    // normal (`{"falla": "<el mensaje de la base>"}`). El rechazo por ocupada ya no debería llegar así (la función pide su turno al
    // entrar y responde 429, que pasa por la fila); si una parte volviera a atraparlo, llegaría sin su código, solo con su mensaje.
    expect(MENSAJE_DE_LA_BASE_OCUPADA).toBe("Las lecturas pesadas están ocupadas"); // el `message` del `raise` de la migración 20261230230000
    const conPartesRechazadas = leerResumen({
      ...fixtureDelResumen.todas,
      resultados_mes: { falla: MENSAJE_DE_LA_BASE_OCUPADA },
      flujo: { falla: MENSAJE_DE_LA_BASE_OCUPADA },
      cuentas: { falla: 'relation "retail.x" does not exist' },
    });
    expect(conPartesRechazadas.resultadosMes).toEqual({ estado: "falla", mensaje: FRASE_LECTURA_OCUPADA });
    expect(conPartesRechazadas.flujo).toEqual({ estado: "falla", mensaje: FRASE_LECTURA_OCUPADA });
    expect(conPartesRechazadas.cuentas).toEqual({ estado: "falla", mensaje: 'relation "retail.x" does not exist' });
    expect(conPartesRechazadas.porPagar.estado).toBe("ok");
    expect(fallaDeLaBase(MENSAJE_DE_LA_BASE_OCUPADA)).toBe(FRASE_LECTURA_OCUPADA);
    expect(fallaDeLaBase("otra cosa")).toBe("otra cosa");

    // `campanasSinFilas`: «no hubo campañas» solo si se pudo leer; si no se pudo por ocupada, la frase.
    expect(campanasSinFilas(FRASE_LECTURA_OCUPADA, "diciembre")).toEqual({ falla: true, texto: FRASE_LECTURA_OCUPADA });
    expect(campanasSinFilas("No se pudo leer las campañas: x", "diciembre")).toEqual({ falla: true, texto: "No se pudieron leer las campañas de diciembre." });
    expect(campanasSinFilas(null, "diciembre")).toEqual({ falla: false, texto: "No hubo campañas en diciembre." });
  });
});

describe("la fila por petición: la rechazada espera su turno y se vuelve a pedir de a una", () => {
  it("una rechazada entra al segundo intento: no insiste en el acto, vuelve a pedir LO MISMO y quien llamó recibe la respuesta buena", async () => {
    const { fila, llamadas, reloj } = armar();
    const pedida = fila.fetch(rpc("fn_estado_resultados"), LEER);
    const estado = seguir(pedida);
    expect(llamadas).toHaveLength(1);
    llamadas[0].responder(ocupada());
    await asentar();
    expect(llamadas).toHaveLength(1);
    await reloj.avanzar(149);
    expect(llamadas).toHaveLength(1);
    await reloj.avanzar(1);
    expect(llamadas).toHaveLength(2);
    // El segundo pedido es el primero otra vez: la misma dirección, el mismo verbo, los mismos encabezados y el mismo cuerpo.
    expect(llamadas[1].entrada).toBe(llamadas[0].entrada);
    expect(llamadas[1].init?.method).toBe("POST");
    expect(llamadas[1].init?.headers).toBe(LEER.headers);
    expect(llamadas[1].init?.body).toBe(LEER.body);
    expect(estado.estado).toBe("pendiente");

    const buena = bien([{ ventas: 1200 }]);
    llamadas[1].responder(buena);
    const recibida = await pedida;
    expect(recibida).toBe(buena);
    expect(recibida.bodyUsed).toBe(false);
    expect(await recibida.json()).toEqual([{ ventas: 1200 }]);
    expect(reloj.pendientes()).toBe(0);
    expect(fila.foto()).toEqual({ ocupadas: 1, reintentos: 1, sinLugar: 0, sinRespuesta: 0 });
  });

  it("tres rechazadas entran en el orden en que llegaron a la fila, y se prueba de a una", async () => {
    const { fila, llamadas, reloj } = armar();
    const pedidas = ["fn_a", "fn_b", "fn_c"].map((f) => fila.fetch(rpc(f), LEER));
    // La base las rechaza en otro orden del que salieron: manda el orden de llegada A LA FILA.
    for (const i of [1, 0, 2]) {
      llamadas[i].responder(ocupada());
      await asentar();
    }
    const reintentos = () => funciones(llamadas.slice(3));
    await reloj.avanzar(150);
    expect(reintentos()).toEqual(["fn_b"]);
    // Mientras esa prueba no vuelve (y no lleva 250 ms afuera), nadie más sale.
    await reloj.avanzar(249);
    expect(reintentos()).toEqual(["fn_b"]);
    llamadas[3].responder(bien(["b"]));
    await asentar();
    // Terminó una llamada de la petición: la siguiente de la fila sale en el acto, sin esperar.
    expect(reintentos()).toEqual(["fn_b", "fn_a"]);
    llamadas[4].responder(bien(["a"]));
    await asentar();
    expect(reintentos()).toEqual(["fn_b", "fn_a", "fn_c"]);
    llamadas[5].responder(bien(["c"]));
    const [a, b, c] = await Promise.all(pedidas);
    expect([await a.json(), await b.json(), await c.json()]).toEqual([["a"], ["b"], ["c"]]);
    expect(fila.foto()).toEqual({ ocupadas: 3, reintentos: 3, sinLugar: 0, sinRespuesta: 0 });
    expect(reloj.pendientes()).toBe(0);
  });

  it("una sola PRUEBA a la vez: la que no vuelve en 250 ms se da por admitida, deja libre el turno de prueba y se prueba la siguiente", async () => {
    // Un rechazo vuelve en decenas de milisegundos; una lectura que la base admitió tarda mucho más. La base deja pasar 2 por cuenta:
    // con un solo reintento en vuelo, después de las dos primeras la pantalla avanzaría de a una y desperdiciaría un lugar.
    const { fila, llamadas, reloj } = armar();
    const pedidas = ["fn_a", "fn_b", "fn_c"].map((f) => seguir(fila.fetch(rpc(f), LEER)));
    for (const i of [0, 1, 2]) {
      llamadas[i].responder(ocupada());
      await asentar();
    }
    const reintentos = () => funciones(llamadas.slice(3));
    await reloj.avanzar(150);
    expect(reintentos()).toEqual(["fn_a"]); // la base no la rechaza: la está atendiendo
    await reloj.avanzar(249);
    expect(reintentos()).toEqual(["fn_a"]);
    await reloj.avanzar(1); // 250 ms sin respuesta: un rechazo ya habría vuelto
    expect(reintentos()).toEqual(["fn_a", "fn_b"]);
    // A fn_b la base la rechaza en el acto (la cuenta ya tiene sus lugares): vuelve a esperar como siempre, y fn_c no se le adelanta.
    llamadas[4].responder(ocupada("cuenta"));
    await reloj.avanzar(224);
    expect(reintentos()).toEqual(["fn_a", "fn_b"]);
    await reloj.avanzar(1);
    expect(reintentos()).toEqual(["fn_a", "fn_b", "fn_b"]);
    llamadas[5].responder(ocupada("cuenta"));
    await asentar();
    // Termina la admitida: bombeo inmediato, y ahora fn_b entra.
    llamadas[3].responder(bien(["a"]));
    await asentar();
    expect(pedidas[0].estado).toBe("resuelta");
    expect(reintentos()).toEqual(["fn_a", "fn_b", "fn_b", "fn_b"]);
    llamadas[6].responder(bien(["b"]));
    await asentar();
    expect(reintentos()).toEqual(["fn_a", "fn_b", "fn_b", "fn_b", "fn_c"]);
    llamadas[7].responder(bien(["c"]));
    await asentar();
    expect(pedidas.map((p) => p.valor?.status)).toEqual([200, 200, 200]);
    expect(fila.foto()).toEqual({ ocupadas: 3, reintentos: 5, sinLugar: 0, sinRespuesta: 0 });
    expect(reloj.pendientes()).toBe(0);
  });

  it("cuánto se espera para dar una prueba por admitida es una constante con nombre (250 ms), y se puede cambiar", async () => {
    expect(ADMITIDA_TRAS_MS).toBe(250);
    const { fila, llamadas, reloj } = armar({ admitidaTrasMs: 80 });
    void fila.fetch(rpc("fn_a"), LEER).catch(() => undefined); // relleno-a-proposito: la base de esta prueba no las contesta
    void fila.fetch(rpc("fn_b"), LEER).catch(() => undefined); // relleno-a-proposito: ídem
    llamadas[0].responder(ocupada());
    llamadas[1].responder(ocupada());
    await reloj.avanzar(150 + 79);
    expect(funciones(llamadas.slice(2))).toEqual(["fn_a"]);
    await reloj.avanzar(1);
    expect(funciones(llamadas.slice(2))).toEqual(["fn_a", "fn_b"]);
  });

  it("con 6 rechazadas y la base dejando pasar 2 a la vez: nunca hay 2 pruebas pendientes, sí 2 lecturas admitidas en vuelo, y terminan en orden y antes que de a una", async () => {
    // Lo que tarda cada lectura en la base. No todas igual: así alguna termina justo mientras otra se está probando.
    const DURACION: Record<string, number> = { fn_a: 1_000, fn_b: 900, fn_c: 1_000, fn_d: 900, fn_e: 1_000, fn_f: 900 };
    const reloj = relojDeMentira();
    const vistas = new Set<string>();
    let ocupados = 0;
    let maximoEnLaBase = 0;
    let dosPruebasALaVez = false;
    const pruebas: { salio: number; volvio: number | null }[] = [];
    const terminaron: { funcion: string; cuando: number }[] = [];
    // Una base con 2 lugares por cuenta: la que llega con uno libre lo ocupa y responde cuando termina; la que no, es rechazada en el acto.
    // El primer intento de cada función se rechaza siempre: así las seis arrancan rechazadas (otra pantalla de la cuenta tenía los lugares).
    const base = baseDeMentira(reloj, (llamada) => {
      const funcion = funciones([llamada])[0];
      if (!vistas.has(funcion)) {
        vistas.add(funcion);
        return ocupada("cuenta");
      }
      if (pruebas.some((p) => p.volvio === null && reloj.ahora() - p.salio < ADMITIDA_TRAS_MS)) dosPruebasALaVez = true;
      const prueba: { salio: number; volvio: number | null } = { salio: reloj.ahora(), volvio: null };
      pruebas.push(prueba);
      if (ocupados >= 2) {
        prueba.volvio = reloj.ahora();
        return ocupada("cuenta");
      }
      ocupados += 1;
      maximoEnLaBase = Math.max(maximoEnLaBase, ocupados);
      reloj.programar(() => {
        ocupados -= 1;
        prueba.volvio = reloj.ahora();
        terminaron.push({ funcion, cuando: reloj.ahora() });
        llamada.responder(bien([funcion]));
      }, DURACION[funcion]);
      return undefined;
    });
    const fila = crearFilaDeLecturas({ fetch: base.fetch, programar: reloj.programar, azar: () => 0 });

    const SEIS = ["fn_a", "fn_b", "fn_c", "fn_d", "fn_e", "fn_f"];
    const pedidas: Promise<Response>[] = [];
    for (const f of SEIS) {
      pedidas.push(fila.fetch(rpc(f), LEER));
      await asentar();
    }
    await reloj.avanzar(15_000);
    const respuestas = await Promise.all(pedidas);
    expect(respuestas.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200]);
    expect(await Promise.all(respuestas.map((r) => r.json()))).toEqual(SEIS.map((f) => [f]));

    // Una sola prueba a la vez…
    expect(dosPruebasALaVez).toBe(false);
    // …pero la base trabajó con sus dos lugares.
    expect(maximoEnLaBase).toBe(2);
    // En el orden en que llegaron a la fila.
    expect(terminaron.map((t) => t.funcion)).toEqual(SEIS);
    // Y antes que de a una: una detrás de otra son 5,7 s (más las esperas). De a dos, poco más de la mitad: la primera espera (150 ms)
    // y los 250 ms que cuesta saber que cada una de las dos primeras fue admitida.
    const deAUna = Object.values(DURACION).reduce((suma, ms) => suma + ms, 0);
    const ultima = terminaron.at(-1)!.cuando;
    expect(ultima).toBeLessThan(deAUna);
    expect(ultima).toBeLessThanOrEqual(deAUna / 2 + 150 + 2 * ADMITIDA_TRAS_MS);
    expect(terminaron.map((t) => t.cuando)).toEqual([1_150, 1_300, 2_150, 2_300, 3_150, 3_300]);
    expect(fila.foto()).toMatchObject({ ocupadas: 6, sinLugar: 0, sinRespuesta: 0 });
    expect(reloj.pendientes()).toBe(0);
  });

  it("un reintento que se dio por admitido y al final vuelve rechazado regresa a la cabeza de la fila, con su plazo de siempre", async () => {
    // Pasa cuando la base lo tuvo esperando en SU fila y se le venció (`espera`): tardó en volver, pero no entró.
    const admitido: { llamada: Llamada | null } = { llamada: null };
    const { fila, llamadas, reloj } = armar({
      automatica: (llamada, numero) => {
        // El primer reintento de fn_a (el pedido n.º 3) queda en la base sin respuesta; todo lo demás se rechaza en el acto.
        if (numero === 3) {
          admitido.llamada = llamada;
          return undefined;
        }
        return ocupada("cuenta");
      },
    });
    const a = seguir(fila.fetch(rpc("fn_a"), LEER));
    await asentar();
    const b = seguir(fila.fetch(rpc("fn_b"), LEER));
    await reloj.avanzar(150); // la prueba de fn_a
    await reloj.avanzar(250); // t = 400: se da por admitida y se prueba fn_b, que la base rechaza
    expect(funciones(llamadas.slice(2, 4))).toEqual(["fn_a", "fn_b"]);
    await reloj.avanzar(3_750); // t = 4 150: mientras tanto solo se probó fn_b
    expect(new Set(funciones(llamadas.slice(3)))).toEqual(new Set(["fn_b"]));
    const hasta = llamadas.length;
    admitido.llamada!.responder(ocupada("espera")); // la base la tuvo 4 s en su fila y no le tocó
    await asentar();
    expect(a.estado).toBe("pendiente");
    // Vuelve a la CABEZA: de aquí en adelante la que se prueba es fn_a, no fn_b.
    await reloj.avanzar(5_000);
    expect(llamadas.length).toBeGreaterThan(hasta);
    expect(new Set(funciones(llamadas.slice(hasta)))).toEqual(new Set(["fn_a"]));
    // Y su plazo es el de su PRIMER intento (t = 0), no uno nuevo desde que volvió a la fila.
    await reloj.avanzar(10_849); // t = 19 999
    expect(a.estado).toBe("pendiente");
    await reloj.avanzar(1);
    expect(a.estado).toBe("resuelta");
    expect(a.valor?.status).toBe(429);
    expect(a.valor?.bodyUsed).toBe(false);
    expect(await a.valor?.json()).toEqual(cuerpoOcupada("cuenta")); // su 429 original, no el «espera» del reintento
    expect(b.valor?.status).toBe(429); // fn_b salió en el mismo instante: su plazo vence a la vez
    expect(reloj.pendientes()).toBe(0);
  });

  it("dos que se dieron por admitidas y vuelven rechazadas regresan en su orden de llegada, delante de la que llegó después", async () => {
    const enLaBase: Llamada[] = [];
    let aceptar = false;
    const { fila, llamadas, reloj } = armar({
      automatica: (llamada, numero) => {
        if (aceptar) return bien([funciones([llamada])[0]]);
        // Los tres primeros intentos, rechazados; las pruebas de fn_a y fn_b (pedidos 4 y 5) quedan en la base; lo demás, rechazado.
        if (numero === 4 || numero === 5) {
          enLaBase.push(llamada);
          return undefined;
        }
        return ocupada("cuenta");
      },
    });
    const pedidas: Promise<Response>[] = [];
    for (const f of ["fn_a", "fn_b", "fn_c"]) {
      pedidas.push(fila.fetch(rpc(f), LEER));
      await asentar();
    }
    await reloj.avanzar(150); // prueba fn_a
    await reloj.avanzar(250); // admitida: prueba fn_b
    await reloj.avanzar(250); // admitida: prueba fn_c, que la base rechaza
    expect(funciones(llamadas.slice(3, 6))).toEqual(["fn_a", "fn_b", "fn_c"]);
    // Las dos «admitidas» vuelven rechazadas; primero la que llegó segunda.
    enLaBase[1].responder(ocupada("espera"));
    await asentar();
    enLaBase[0].responder(ocupada("espera"));
    await asentar();
    // Ahora la base atiende todo: entran en el orden en que llegaron a la fila.
    aceptar = true;
    const desde = llamadas.length;
    await reloj.avanzar(1_000);
    expect(funciones(llamadas.slice(desde))).toEqual(["fn_a", "fn_b", "fn_c"]);
    expect((await Promise.all(pedidas)).map((r) => r.status)).toEqual([200, 200, 200]);
    expect(reloj.pendientes()).toBe(0);
  });

  it("la primera de la fila insiste ella sola y cada vez más despacio; la segunda no se le adelanta", async () => {
    const { fila, llamadas, reloj } = armar();
    void fila.fetch(rpc("fn_a"), LEER);
    void fila.fetch(rpc("fn_b"), LEER);
    llamadas[0].responder(ocupada());
    llamadas[1].responder(ocupada());
    const reintentos = () => funciones(llamadas.slice(2));
    await reloj.avanzar(150);
    expect(reintentos()).toEqual(["fn_a"]);
    llamadas[2].responder(ocupada("fila"));
    await reloj.avanzar(224);
    expect(reintentos()).toEqual(["fn_a"]);
    await reloj.avanzar(1); // 225 = 150 × 1,5
    expect(reintentos()).toEqual(["fn_a", "fn_a"]);
    llamadas[3].responder(ocupada("espera"));
    await reloj.avanzar(337);
    expect(reintentos()).toEqual(["fn_a", "fn_a"]);
    await reloj.avanzar(1); // 338 = 150 × 1,5 × 1,5
    expect(reintentos()).toEqual(["fn_a", "fn_a", "fn_a"]);
    llamadas[4].responder(bien());
    await asentar();
    // Entró: le toca a la segunda, en el acto. Si la rechazan otra vez, es su segundo rechazo seguido: espera 225 ms.
    expect(reintentos()).toEqual(["fn_a", "fn_a", "fn_a", "fn_b"]);
    llamadas[5].responder(ocupada());
    await reloj.avanzar(224);
    expect(llamadas).toHaveLength(6);
    await reloj.avanzar(1);
    expect(reintentos()).toEqual(["fn_a", "fn_a", "fn_a", "fn_b", "fn_b"]);
  });

  it("el bombeo inmediato: cuando termina otra llamada de la misma petición, la primera de la fila sale sin esperar a su reloj", async () => {
    const { fila, llamadas, reloj } = armar({ azar: 1 }); // le tocaría esperar 400 ms
    const laQueCorre = fila.fetch(rpc("fn_balance_general"), LEER); // la base la atiende, y tarda
    const laRechazada = fila.fetch(rpc("fn_conciliacion_contable"), LEER);
    llamadas[1].responder(ocupada("cuenta"));
    await reloj.avanzar(100);
    expect(llamadas).toHaveLength(2);
    llamadas[0].responder(bien());
    await laQueCorre;
    await asentar();
    expect(llamadas).toHaveLength(3);
    expect(llamadas[2].entrada).toBe(rpc("fn_conciliacion_contable"));
    // La espera que le quedaba se canceló: quedan su plazo de 20 s y el reloj que da la prueba por admitida. Al pasar el tiempo no sale otro pedido.
    expect(reloj.pendientes()).toBe(2);
    await reloj.avanzar(2_000);
    expect(llamadas).toHaveLength(3);
    llamadas[2].responder(bien());
    await laRechazada;
    expect(reloj.pendientes()).toBe(0);
  });

  it("que la otra termine mal también cuenta como terminar; y si en ese momento hay una prueba pendiente, el bombeo no se pierde", async () => {
    const { fila, llamadas, reloj } = armar({ azar: 1 }); // esperas largas: 400 ms, luego 600, luego 900
    const lentas = [fila.fetch(rpc("fn_lenta_1"), LEER), fila.fetch(rpc("fn_lenta_2"), LEER)];
    void fila.fetch(rpc("fn_a"), LEER);
    void fila.fetch(rpc("fn_b"), LEER);
    llamadas[2].responder(ocupada());
    llamadas[3].responder(ocupada());
    await asentar();
    const reintentos = () => funciones(llamadas.slice(4));
    // Termina (mal) una: bombeo inmediato, sale la prueba de fn_a.
    llamadas[0].fallar(new TypeError("fetch failed"));
    await expect(lentas[0]).rejects.toThrow("fetch failed");
    await asentar();
    expect(reintentos()).toEqual(["fn_a"]);
    // Termina la otra con la prueba de fn_a todavía pendiente: no sale una segunda prueba (de a una)…
    llamadas[1].responder(bien());
    await lentas[1];
    await asentar();
    expect(reintentos()).toEqual(["fn_a"]);
    // …pero el aviso no se pierde: si la prueba vuelve rechazada, se prueba otra vez en el acto (el lugar que soltó la que terminó pudo
    // quedar libre justo después de ese rechazo), sin esperar los 600 ms.
    llamadas[4].responder(ocupada());
    await asentar();
    expect(reintentos()).toEqual(["fn_a", "fn_a"]);
    // Una vez y nada más: si esa también es rechazada, ahora sí espera su reloj (400 × 1,5 × 1,5 = 900 ms).
    llamadas[5].responder(ocupada());
    await asentar();
    expect(reintentos()).toEqual(["fn_a", "fn_a"]);
    await reloj.avanzar(899);
    expect(reintentos()).toEqual(["fn_a", "fn_a"]);
    await reloj.avanzar(1);
    expect(reintentos()).toEqual(["fn_a", "fn_a", "fn_a"]);
  });

  it("una rechazada que llega no bombea a nadie: que la base rechace no es que una llamada haya terminado", async () => {
    const { fila, llamadas, reloj } = armar();
    void fila.fetch(rpc("fn_a"), LEER);
    llamadas[0].responder(ocupada());
    await reloj.avanzar(100);
    void fila.fetch(rpc("fn_b"), LEER);
    llamadas[1].responder(ocupada());
    await asentar();
    expect(llamadas).toHaveLength(2);
    await reloj.avanzar(50); // los 150 ms de fn_a
    expect(funciones(llamadas.slice(2))).toEqual(["fn_a"]);
  });

  it("el plazo vencido devuelve el 429 ORIGINAL tal cual: a los 20 s de su primer intento, sin leerle el cuerpo", async () => {
    let primero: Response | null = null;
    const { fila, llamadas, reloj } = armar({
      automatica: (_llamada, numero) => {
        const rechazo = ocupada(numero === 1 ? "cuenta" : "fila");
        if (numero === 1) primero = rechazo;
        return rechazo;
      },
    });
    const pedida = fila.fetch(rpc("fn_balance_general"), LEER);
    const estado = seguir(pedida);
    await reloj.avanzar(19_999);
    expect(estado.estado).toBe("pendiente");
    await reloj.avanzar(1);
    expect(estado.estado).toBe("resuelta");

    const devuelta = await pedida;
    expect(devuelta).toBe(primero); // el mismo objeto que dio la base la primera vez, no el del último reintento
    expect(devuelta.status).toBe(429);
    expect(devuelta.bodyUsed).toBe(false);
    expect(await devuelta.json()).toEqual(cuerpoOcupada("cuenta"));

    // Cuándo insistió: a los 150 ms, y cada vez con una espera ×1,5 hasta quedarse en 1 s.
    const cuando = llamadas.map((l) => l.cuando);
    expect(cuando.slice(0, 7)).toEqual([0, 150, 375, 713, 1219, 1978, 2978]);
    for (let i = 7; i < cuando.length; i++) expect(cuando[i] - cuando[i - 1]).toBe(1000);
    expect(cuando.at(-1)).toBeLessThan(PLAZO_DE_LA_BASE_MS);
    expect(llamadas).toHaveLength(24); // 23 reintentos en 20 s: uno por segundo, no una ráfaga
    for (const l of llamadas) expect(l.entrada).toBe(rpc("fn_balance_general"));
    expect(fila.foto()).toEqual({ ocupadas: 1, reintentos: 23, sinLugar: 1, sinRespuesta: 0 });
    // Y ahí se acaba: no queda ningún reloj ni sale ningún pedido más.
    expect(reloj.pendientes()).toBe(0);
    await reloj.avanzar(60_000);
    expect(llamadas).toHaveLength(24);
  });

  it("la que esperaba detrás recibe su propio 429 a los 20 s de SU primer intento, y al quedar primera le toca reintentar a ella", async () => {
    const { fila, llamadas, reloj } = armar({ automatica: () => ocupada() });
    const primera = seguir(fila.fetch(rpc("fn_a"), LEER));
    await reloj.avanzar(5_000);
    const segunda = seguir(fila.fetch(rpc("fn_b"), LEER)); // llega 5 s después
    await reloj.avanzar(14_999);
    // Hasta aquí solo insistió la primera de la fila: fn_b salió una vez (su primer intento) y esperó.
    expect(funciones(llamadas).filter((f) => f === "fn_b")).toHaveLength(1);
    expect(primera.estado).toBe("pendiente");
    await reloj.avanzar(1); // t = 20 s
    expect(primera.estado).toBe("resuelta");
    expect(primera.valor?.status).toBe(429);
    expect(segunda.estado).toBe("pendiente");
    const hasta = llamadas.length;
    await reloj.avanzar(4_999);
    expect(segunda.estado).toBe("pendiente");
    expect(llamadas.length).toBeGreaterThan(hasta);
    expect(new Set(funciones(llamadas.slice(hasta)))).toEqual(new Set(["fn_b"]));
    await reloj.avanzar(1); // t = 25 s: los 20 s de la segunda
    expect(segunda.estado).toBe("resuelta");
    expect(segunda.valor?.status).toBe(429);
    expect(await segunda.valor?.json()).toEqual(cuerpoOcupada("cuenta"));
    expect(fila.foto()).toMatchObject({ ocupadas: 2, sinLugar: 2 });
    expect(reloj.pendientes()).toBe(0);
  });

  it("si el plazo vence con su reintento en vuelo (ya dado por admitido), ese pedido se corta y vuelve el 429 original; la fila no lo esperó", async () => {
    // El reintento de fn_a (el pedido n.º 2) queda en la base sin respuesta; todo lo demás se rechaza en el acto.
    const { fila, llamadas, reloj } = armar({ automatica: (_llamada, numero) => (numero === 2 ? undefined : ocupada()) });
    const pedida = seguir(fila.fetch(rpc("fn_a"), LEER));
    await reloj.avanzar(150); // sale su reintento
    await reloj.avanzar(850); // a los 250 ms se dio por admitido
    const otra = seguir(fila.fetch(rpc("fn_b"), LEER)); // llega al segundo 1: su plazo vence en el 21
    await reloj.avanzar(18_999); // t = 19 999
    expect(pedida.estado).toBe("pendiente");
    expect(llamadas[1].init?.signal?.aborted).toBe(false);
    // fn_b no tuvo que esperar a fn_a: el turno de prueba estaba libre y se fue probando sola.
    expect(funciones(llamadas.slice(2)).filter((f) => f === "fn_b").length).toBeGreaterThan(5);
    await reloj.avanzar(1); // t = 20 s: vence fn_a
    expect(pedida.estado).toBe("resuelta");
    expect(pedida.valor?.status).toBe(429);
    expect(pedida.valor?.bodyUsed).toBe(false);
    expect(llamadas[1].init?.signal?.aborted).toBe(true);
    expect(otra.estado).toBe("pendiente");
    await reloj.avanzar(1_000); // t = 21 s: vence fn_b
    expect(otra.valor?.status).toBe(429);
    expect(fila.foto()).toMatchObject({ ocupadas: 2, sinLugar: 2, sinRespuesta: 0 });
    expect(reloj.pendientes()).toBe(0);
  });

  it("si el plazo vence con la prueba recién salida, también: se corta, vuelve el 429 original y no queda ningún reloj", async () => {
    // La base rechaza en el acto hasta poco antes de los 20 s; la última prueba (sale a los 19 978 ms) se queda sin respuesta.
    const armado = armar({ automatica: () => (armado.reloj.ahora() < 19_900 ? ocupada() : undefined) });
    const { fila, llamadas, reloj } = armado;
    const pedida = seguir(fila.fetch(rpc("fn_a"), LEER));
    await reloj.avanzar(19_999);
    expect(pedida.estado).toBe("pendiente");
    expect(llamadas.at(-1)?.cuando).toBe(19_978);
    expect(llamadas.at(-1)?.init?.signal?.aborted).toBe(false);
    await reloj.avanzar(1);
    expect(pedida.valor?.status).toBe(429);
    expect(llamadas.at(-1)?.init?.signal?.aborted).toBe(true);
    expect(reloj.pendientes()).toBe(0);
    await reloj.avanzar(60_000);
    expect(llamadas).toHaveLength(24);
  });

  it("una respuesta que no es PT429 no se toca: el mismo objeto, con el cuerpo sin leer, y no se vuelve a pedir", async () => {
    const { fila, llamadas, reloj } = armar();
    const casos: [string, () => Response][] = [
      ["un 200", () => bien()],
      ["un 204 sin cuerpo", () => new Response(null, { status: 204 })],
      ["la función no existe (404 de PostgREST)", () => new Response(JSON.stringify({ code: "PGRST202", message: "Could not find the function" }), { status: 404 })],
      ["la base cortó la consulta (500 con 57014)", () => new Response(JSON.stringify({ code: "57014", message: "canceling statement due to statement timeout" }), { status: 500 })],
      ["un 429 de la puerta de la API", () => new Response("Too Many Requests", { status: 429 })],
      ["un 429 con otro código", () => new Response(JSON.stringify({ code: "over_request_rate_limit", message: "Rate limit" }), { status: 429 })],
      ["un 429 sin cuerpo", () => new Response(null, { status: 429 })],
      ["el código de la base en un 200", () => new Response(JSON.stringify(cuerpoOcupada("cuenta")), { status: 200 })],
    ];
    for (const [nombre, crear] of casos) {
      const respuesta = crear();
      const copiar = vi.spyOn(respuesta, "clone");
      const pedida = fila.fetch(rpc("fn_x"), LEER);
      llamadas.at(-1)!.responder(respuesta);
      const recibida = await pedida;
      expect(recibida, nombre).toBe(respuesta);
      expect(recibida.bodyUsed, nombre).toBe(false);
      // Lo que no es un 429 ni se mira: pasa exactamente como antes de este archivo.
      if (respuesta.status !== 429) expect(copiar, nombre).not.toHaveBeenCalled();
    }
    await reloj.avanzar(30_000);
    expect(llamadas).toHaveLength(casos.length);
    expect(fila.foto()).toEqual({ ocupadas: 0, reintentos: 0, sinLugar: 0, sinRespuesta: 0 });
    expect(reloj.pendientes()).toBe(0);
  });

  it("un error de red no se reintenta: le llega a quien llamó tal cual", async () => {
    const { fila, llamadas, reloj } = armar();
    const sinRed = new TypeError("fetch failed");
    const pedida = fila.fetch(rpc("fn_estado_resultados"), LEER);
    llamadas[0].fallar(sinRed);
    await expect(pedida).rejects.toBe(sinRed);
    await reloj.avanzar(30_000);
    expect(llamadas).toHaveLength(1);
    expect(reloj.pendientes()).toBe(0);
    // Y si el `fetch` lanza en el acto (ni siquiera devuelve una promesa), también.
    const lanza = crearFilaDeLecturas({
      fetch: (() => {
        throw new Error("sin red");
      }) as unknown as typeof fetch,
      programar: reloj.programar,
    });
    await expect(lanza.fetch(rpc("fn_x"), LEER)).rejects.toThrow("sin red");
    expect(reloj.pendientes()).toBe(0);
  });

  it("un error de red en el reintento tampoco se reintenta: sube, y la fila sigue con la siguiente", async () => {
    const { fila, llamadas, reloj } = armar();
    const primera = fila.fetch(rpc("fn_a"), LEER);
    const segunda = seguir(fila.fetch(rpc("fn_b"), LEER));
    llamadas[0].responder(ocupada());
    llamadas[1].responder(ocupada());
    await reloj.avanzar(150);
    const sinRed = new TypeError("fetch failed");
    llamadas[2].fallar(sinRed);
    await expect(primera).rejects.toBe(sinRed);
    await asentar();
    expect(funciones(llamadas.slice(2))).toEqual(["fn_a", "fn_b"]);
    llamadas[3].responder(bien());
    await asentar();
    expect(segunda.estado).toBe("resuelta");
    expect(reloj.pendientes()).toBe(0);
  });

  describe("solo se reintentan lecturas: GET y POST a una función", () => {
    it.each<[nombre: string, verbo: string, url: string, cuerpo: string | undefined, seReintenta: boolean]>([
      ["GET a una tabla o una vista", "GET", `${BASE}/rest/v1/diario_cerrado?select=*`, undefined, true],
      ["GET a una función", "GET", `${BASE}/rest/v1/rpc/fn_diario?p_desde=2026-12-01`, undefined, true],
      ["POST a una función", "POST", rpc("fn_estado_resultados"), "{}", true],
      ["POST a una función sin argumentos (sin cuerpo)", "POST", rpc("fn_campanas_reporte"), undefined, true],
      ["POST a una tabla (insertar)", "POST", `${BASE}/rest/v1/gastos`, "{}", false],
      ["PATCH", "PATCH", `${BASE}/rest/v1/gastos?id=eq.1`, "{}", false],
      ["PUT", "PUT", `${BASE}/rest/v1/gastos?id=eq.1`, "{}", false],
      ["DELETE", "DELETE", `${BASE}/rest/v1/gastos?id=eq.1`, undefined, false],
      ["HEAD (no trae cuerpo: no se sabe si es el rechazo)", "HEAD", `${BASE}/rest/v1/gastos?select=*`, undefined, false],
    ])("%s", async (_nombre, method, url, body, seReintenta) => {
      const { fila, llamadas, reloj } = armar();
      const rechazo = ocupada();
      const pedida = seguir(fila.fetch(url, { method, body }));
      llamadas[0].responder(rechazo);
      await asentar();
      if (!seReintenta) {
        expect(pedida.estado).toBe("resuelta");
        expect(pedida.valor).toBe(rechazo);
        expect(pedida.valor?.bodyUsed).toBe(false);
      } else {
        expect(pedida.estado).toBe("pendiente");
      }
      await reloj.avanzar(1_000);
      expect(llamadas).toHaveLength(seReintenta ? 2 : 1);
    });

    it("sin verbo es un GET; y un cuerpo que no se puede volver a mandar (no es texto) no se reintenta", async () => {
      const { fila, llamadas, reloj } = armar();
      const sinVerbo = seguir(fila.fetch(`${BASE}/rest/v1/diario_cerrado`));
      llamadas[0].responder(ocupada());
      await reloj.avanzar(150);
      expect(llamadas).toHaveLength(2);
      expect(sinVerbo.estado).toBe("pendiente");

      const rechazo = ocupada();
      const conDatos = seguir(fila.fetch(rpc("fn_x"), { method: "POST", body: new Blob(["{}"]) }));
      llamadas[2].responder(rechazo);
      await asentar();
      expect(conDatos.valor).toBe(rechazo);
      // Y un `Request` ya armado no se toca: pasa derecho, con la promesa del `fetch`.
      const armado = new Request(rpc("fn_y"), { method: "POST", body: "{}" });
      void fila.fetch(armado);
      expect(llamadas.at(-1)?.entrada).toBe(armado);
      expect(llamadas.at(-1)?.init).toBeUndefined();
    });
  });

  it("«pausa»: la base cerró las lecturas pesadas y esperar no sirve. No hace fila: el 429 vuelve en el acto", async () => {
    const { fila, llamadas, reloj } = armar();
    const rechazo = ocupada("pausa");
    const pedida = fila.fetch(rpc("fn_balance_general"), LEER);
    llamadas[0].responder(rechazo);
    expect(await pedida).toBe(rechazo);
    expect(rechazo.bodyUsed).toBe(false);
    await reloj.avanzar(30_000);
    expect(llamadas).toHaveLength(1);
    expect(fila.foto()).toEqual({ ocupadas: 1, reintentos: 0, sinLugar: 1, sinRespuesta: 0 });
    expect(reloj.pendientes()).toBe(0);
  });

  it("si en un reintento la base dice «pausa», nadie más espera: cada una de la fila se va en el acto con SU 429 original", async () => {
    const { fila, llamadas, reloj } = armar();
    const originales = [ocupada("cuenta"), ocupada("fila"), ocupada("cuenta")];
    const pedidas = ["fn_a", "fn_b", "fn_c"].map((f) => fila.fetch(rpc(f), LEER));
    for (const [i, original] of originales.entries()) {
      llamadas[i].responder(original);
      await asentar();
    }
    await reloj.avanzar(150);
    expect(funciones(llamadas.slice(3))).toEqual(["fn_a"]);
    llamadas[3].responder(ocupada("pausa"));
    const devueltas = await Promise.all(pedidas);
    devueltas.forEach((devuelta, i) => expect(devuelta).toBe(originales[i]));
    expect(await devueltas[1].json()).toEqual(cuerpoOcupada("fila"));
    // Y no se vuelve a pedir nada: en pausa, insistir no sirve.
    await reloj.avanzar(30_000);
    expect(llamadas).toHaveLength(4);
    expect(fila.foto()).toEqual({ ocupadas: 3, reintentos: 1, sinLugar: 3, sinRespuesta: 0 });
    expect(reloj.pendientes()).toBe(0);
  });

  it("si la «pausa» le llega a una llamada nueva, las que esperaban se van también; la que tiene su reintento en vuelo recibe lo que le traiga", async () => {
    const { fila, llamadas, reloj } = armar();
    const enVuelo = seguir(fila.fetch(rpc("fn_a"), LEER));
    const esperando = seguir(fila.fetch(rpc("fn_b"), LEER));
    llamadas[0].responder(ocupada());
    llamadas[1].responder(ocupada());
    await reloj.avanzar(150); // sale el reintento de fn_a (llamadas[2]); fn_b espera
    const nueva = seguir(fila.fetch(rpc("fn_c"), LEER));
    llamadas[3].responder(ocupada("pausa"));
    await asentar();
    expect(nueva.valor?.status).toBe(429);
    expect(esperando.valor?.status).toBe(429);
    expect(enVuelo.estado).toBe("pendiente");
    // Ese reintento ya estaba en la base: si entró antes de la pausa, su respuesta vale.
    llamadas[2].responder(bien(["entró"]));
    await asentar();
    expect(await enVuelo.valor?.json()).toEqual(["entró"]);
    await reloj.avanzar(30_000);
    expect(llamadas).toHaveLength(4);
    expect(reloj.pendientes()).toBe(0);
  });

  it("lo que no es de la base (Auth, Storage, otro servicio) pasa tal cual: la misma promesa, los mismos argumentos, sin plazo ni fila", async () => {
    const { fila, llamadas, reloj } = armar();
    for (const url of [`${BASE}/auth/v1/user`, `${BASE}/storage/v1/object/sign/retail-gastos/a.jpg`, `${BASE}/functions/v1/x`, "https://api.lucode.pe/v1/comprobantes"]) {
      const init = { method: "POST", body: "{}" };
      const devuelta = fila.fetch(url, init);
      const llamada = llamadas.at(-1)!;
      expect(llamada.entrada).toBe(url);
      expect(llamada.init).toBe(init);
      // Aunque respondiera con el rechazo, no es de la base: no se mira.
      const rechazo = ocupada();
      llamada.responder(rechazo);
      expect(await devuelta).toBe(rechazo);
    }
    expect(reloj.pendientes()).toBe(0);
    await reloj.avanzar(30_000);
    expect(llamadas).toHaveLength(4);
  });

  it("la fila es de cada petición: lo que termina en una no bombea la fila de otra", async () => {
    const reloj = relojDeMentira();
    const base = baseDeMentira(reloj);
    const una = crearFilaDeLecturas({ fetch: base.fetch, programar: reloj.programar, azar: () => 1 });
    const otra = crearFilaDeLecturas({ fetch: base.fetch, programar: reloj.programar, azar: () => 1 });
    void una.fetch(rpc("fn_de_una"), LEER);
    const deOtra = otra.fetch(rpc("fn_de_otra"), LEER);
    base.llamadas[0].responder(ocupada());
    await asentar();
    base.llamadas[1].responder(bien());
    await deOtra;
    await asentar();
    expect(base.llamadas).toHaveLength(2); // la de «una» sigue esperando SU reloj
    await reloj.avanzar(400);
    expect(funciones(base.llamadas.slice(2))).toEqual(["fn_de_una"]);
  });

  it("la que esperó en la fila sale dentro del contexto de quien la pidió, no del de la llamada que la bombeó", async () => {
    // Next sabe a qué petición (y a qué copia guardada) pertenece un `fetch` por el contexto en que se llama (`AsyncLocalStorage`).
    const contexto = new AsyncLocalStorage<string>();
    const reloj = relojDeMentira();
    const salieronEn: (string | undefined)[] = [];
    const base = baseDeMentira(reloj, () => {
      salieronEn.push(contexto.getStore());
      return undefined;
    });
    const fila = crearFilaDeLecturas({ fetch: base.fetch, programar: reloj.programar, azar: () => 1 });
    const deLaCopia = contexto.run("dentro de una copia guardada", () => fila.fetch(rpc("fn_lenta"), LEER));
    const deLaPantalla = contexto.run("la pantalla", () => fila.fetch(rpc("fn_rechazada"), LEER));
    base.llamadas[1].responder(ocupada());
    await asentar();
    // La bombea la que termina, que corre en otro contexto.
    base.llamadas[0].responder(bien());
    await deLaCopia;
    await asentar();
    expect(salieronEn).toEqual(["dentro de una copia guardada", "la pantalla", "la pantalla"]);
    // Y la que sale por su reloj (el temporizador lo programó otra), también.
    base.llamadas[2].responder(ocupada());
    await reloj.avanzar(1_000);
    expect(salieronEn).toEqual(["dentro de una copia guardada", "la pantalla", "la pantalla", "la pantalla"]);
    base.llamadas[3].responder(bien());
    await deLaPantalla;
  });
});

describe("el tiempo de espera: ningún pedido a la base espera más de 20 s", () => {
  it("sin respuesta en 20 s, el pedido se corta y quien llamó recibe un error que se puede leer", async () => {
    const { fila, llamadas, reloj } = armar();
    const pedida = fila.fetch(rpc("fn_estado_resultados"), LEER);
    const estado = seguir(pedida);
    expect(llamadas[0].init?.signal).toBeInstanceOf(AbortSignal);
    expect(llamadas[0].init?.signal?.aborted).toBe(false);
    await reloj.avanzar(19_999);
    expect(estado.estado).toBe("pendiente");
    await reloj.avanzar(1);
    expect(estado.estado).toBe("rechazada");
    const error = estado.error as Error;
    expect(error).toBeInstanceOf(Error);
    // `AbortError`: así supabase-js no lo reintenta por su cuenta y lo trata como un corte (ver «con supabase-js de verdad»).
    expect(error.name).toBe("AbortError");
    expect(error.message).toBe("La base no respondió en 20 segundos");
    // El pedido de verdad se cortó: no queda nada colgado.
    expect(llamadas[0].init?.signal?.aborted).toBe(true);
    expect(fila.foto()).toEqual({ ocupadas: 0, reintentos: 0, sinLugar: 0, sinRespuesta: 1 });
    expect(reloj.pendientes()).toBe(0);
    // Y no se reintenta.
    await reloj.avanzar(60_000);
    expect(llamadas).toHaveLength(1);
  });

  it("lo demás del pedido viaja igual: misma dirección, mismo verbo, mismos encabezados y cuerpo", () => {
    const { fila, llamadas } = armar();
    void fila.fetch(rpc("fn_estado_resultados"), LEER);
    expect(llamadas[0].entrada).toBe(rpc("fn_estado_resultados"));
    expect({ ...llamadas[0].init, signal: undefined }).toEqual({ ...LEER, signal: undefined });
    expect(llamadas[0].init?.headers).toBe(LEER.headers);
  });

  it("al responder la base, el reloj se apaga: no queda ningún temporizador", async () => {
    const { fila, llamadas, reloj } = armar();
    const pedida = fila.fetch(rpc("fn_mi_sesion"), LEER);
    expect(reloj.pendientes()).toBe(1);
    llamadas[0].responder(bien());
    await pedida;
    expect(reloj.pendientes()).toBe(0);
    // Y la señal no se corta después: quien llamó lee el cuerpo sin apuro.
    await reloj.avanzar(60_000);
    expect(llamadas[0].init?.signal?.aborted).toBe(false);
  });

  it("combinado con la señal que ya trae el pedido: si quien llamó la corta, el pedido se corta con SU motivo", async () => {
    const { fila, llamadas, reloj } = armar();
    const control = new AbortController();
    const pedida = fila.fetch(rpc("registrar_venta"), { ...LEER, signal: control.signal });
    expect(llamadas[0].init?.signal).not.toBe(control.signal); // viaja la señal combinada
    const motivo = new Error("la persona canceló");
    control.abort(motivo);
    await expect(pedida).rejects.toBe(motivo);
    expect(llamadas[0].init?.signal?.aborted).toBe(true);
    expect(reloj.pendientes()).toBe(0);
    expect(fila.foto().sinRespuesta).toBe(0);
  });

  it("ya entregada la respuesta, la señal de quien llamó sigue cortando el pedido (la lectura del cuerpo), y el plazo ya no", async () => {
    const { fila, llamadas, reloj } = armar();
    const control = new AbortController();
    const pedida = fila.fetch(rpc("fn_x"), { ...LEER, signal: control.signal });
    llamadas[0].responder(bien());
    await pedida;
    await reloj.avanzar(60_000);
    expect(llamadas[0].init?.signal?.aborted).toBe(false);
    control.abort(new Error("cerró la hoja"));
    expect(llamadas[0].init?.signal?.aborted).toBe(true);
    expect(llamadas[0].init?.signal?.reason).toEqual(new Error("cerró la hoja"));
  });

  it("en un navegador sin `AbortSignal.any` (el Safari viejo de las tablets) la señal se combina a mano y hace lo mismo", async () => {
    const nativo = Object.getOwnPropertyDescriptor(AbortSignal, "any");
    Object.defineProperty(AbortSignal, "any", { value: undefined, configurable: true, writable: true });
    try {
      const { fila, llamadas, reloj } = armar();
      // Quien llamó corta en vuelo: el pedido se corta con su motivo.
      const control = new AbortController();
      const pedida = fila.fetch(rpc("registrar_venta"), { ...LEER, signal: control.signal });
      const motivo = new Error("la persona canceló");
      control.abort(motivo);
      await expect(pedida).rejects.toBe(motivo);
      expect(llamadas[0].init?.signal?.aborted).toBe(true);
      // Nadie corta: a los 20 s corta el plazo, y la señal de quien llamó queda como estaba.
      const otro = new AbortController();
      const lenta = seguir(fila.fetch(rpc("registrar_venta"), { ...LEER, signal: otro.signal }));
      await reloj.avanzar(20_000);
      expect(lenta.estado).toBe("rechazada");
      expect((lenta.error as Error).name).toBe("AbortError");
      expect(llamadas[1].init?.signal?.aborted).toBe(true);
      expect(otro.signal.aborted).toBe(false);
      // Y ya entregada la respuesta, cortar la señal todavía corta el pedido.
      const tercero = new AbortController();
      const entregada = fila.fetch(rpc("fn_x"), { ...LEER, signal: tercero.signal });
      llamadas[2].responder(bien());
      await entregada;
      tercero.abort();
      expect(llamadas[2].init?.signal?.aborted).toBe(true);
      expect(reloj.pendientes()).toBe(0);
    } finally {
      if (nativo) Object.defineProperty(AbortSignal, "any", nativo);
    }
  });

  it("con señal propia y sin que nadie la corte, a los 20 s corta el plazo igual", async () => {
    const { fila, llamadas, reloj } = armar();
    const control = new AbortController();
    const pedida = seguir(fila.fetch(rpc("registrar_venta"), { ...LEER, signal: control.signal }));
    await reloj.avanzar(20_000);
    expect(pedida.estado).toBe("rechazada");
    expect((pedida.error as Error).message).toBe("La base no respondió en 20 segundos");
    expect(llamadas[0].init?.signal?.aborted).toBe(true);
    expect(control.signal.aborted).toBe(false); // la señal de quien llamó es suya: no se la corta nadie
  });

  it("un pedido que ya venía cortado ni se toca: falla como falla el `fetch`", async () => {
    const { fila, llamadas, reloj } = armar();
    const control = new AbortController();
    control.abort(new Error("ya estaba cancelada"));
    const init = { ...LEER, signal: control.signal };
    await expect(fila.fetch(rpc("fn_x"), init)).rejects.toThrow("ya estaba cancelada");
    expect(llamadas[0].init).toBe(init);
    expect(reloj.pendientes()).toBe(0);
  });

  it("si quien llamó corta mientras espera en la fila, sale de la fila con su motivo y le toca a la siguiente", async () => {
    const { fila, llamadas, reloj } = armar();
    const control = new AbortController();
    const cancelada = fila.fetch(rpc("fn_a"), { ...LEER, signal: control.signal });
    const siguiente = seguir(fila.fetch(rpc("fn_b"), LEER));
    llamadas[0].responder(ocupada());
    llamadas[1].responder(ocupada());
    await reloj.avanzar(100);
    const motivo = new Error("cerró la pantalla");
    control.abort(motivo);
    await expect(cancelada).rejects.toBe(motivo);
    await reloj.avanzar(50); // los 150 ms: ya no sale fn_a, sale fn_b
    expect(funciones(llamadas.slice(2))).toEqual(["fn_b"]);
    llamadas[2].responder(bien());
    await asentar();
    expect(siguiente.estado).toBe("resuelta");
    expect(reloj.pendientes()).toBe(0);
  });

  describe("donde Next junta las lecturas idénticas (mientras arma una pantalla)", () => {
    // Next responde la segunda lectura idéntica con la primera SOLO si el pedido no lleva señal (`dedupe-fetch.js`). Ponerle una señal
    // a cada lectura apagaría eso y la base recibiría más consultas (y el contador de ADR-0767 diría menos de las que viajan).
    it("la primera salida de una lectura sin señal propia va SIN señal: exactamente lo que recibió", async () => {
      const { fila, llamadas } = armar({ juntaLecturas: () => true });
      const init = { method: "GET", headers: { accept: "application/json" } };
      void fila.fetch(`${BASE}/rest/v1/colores?select=id`, init);
      void fila.fetch(`${BASE}/rest/v1/colores?select=id`);
      void fila.fetch(`${BASE}/rest/v1/conteos?select=*`, { method: "HEAD" });
      expect(llamadas[0].init).toBe(init);
      expect(llamadas[1].init).toBeUndefined();
      expect(llamadas[2].init?.signal).toBeUndefined();
      // Lo que Next no junta (una función por POST, una lectura con señal propia) sí lleva la señal que corta.
      void fila.fetch(rpc("fn_x"), LEER);
      void fila.fetch(`${BASE}/rest/v1/colores?select=id`, { method: "GET", signal: new AbortController().signal });
      expect(llamadas[3].init?.signal).toBeInstanceOf(AbortSignal);
      expect(llamadas[4].init?.signal).toBeInstanceOf(AbortSignal);
    });

    it("igual no espera más de 20 s: quien llamó recibe el error aunque ese pedido no se pueda cortar", async () => {
      const { fila, reloj } = armar({ juntaLecturas: () => true });
      const pedida = seguir(fila.fetch(`${BASE}/rest/v1/colores?select=id`, { method: "GET" }));
      await reloj.avanzar(20_000);
      expect(pedida.estado).toBe("rechazada");
      expect((pedida.error as Error).name).toBe("AbortError");
      expect(reloj.pendientes()).toBe(0);
    });

    it("el REINTENTO sí lleva señal: sin ella Next le respondería con el mismo 429 que ya tiene guardado", async () => {
      const { fila, llamadas, reloj } = armar({ juntaLecturas: () => true });
      const init = { method: "GET", headers: { accept: "application/json" } };
      const pedida = fila.fetch(`${BASE}/rest/v1/diario_cerrado?select=*`, init);
      llamadas[0].responder(ocupada());
      await reloj.avanzar(150);
      expect(llamadas[1].entrada).toBe(llamadas[0].entrada);
      expect(llamadas[1].init?.signal).toBeInstanceOf(AbortSignal);
      expect(llamadas[1].init?.method).toBe("GET");
      expect(llamadas[1].init?.headers).toBe(init.headers);
      llamadas[1].responder(bien());
      expect((await pedida).status).toBe(200);
    });

    it("fuera de un armado (una ruta /api, una acción) Next no junta nada: todas llevan la señal y se cortan de verdad", () => {
      const { fila, llamadas } = armar({ juntaLecturas: () => false });
      void fila.fetch(`${BASE}/rest/v1/colores?select=id`, { method: "GET" });
      expect(llamadas[0].init?.signal).toBeInstanceOf(AbortSignal);
    });
  });
});

describe("con supabase-js de verdad", () => {
  const cliente = (f: typeof fetch) => createClient(BASE, "sb_publishable_de_mentira", { db: { schema: "retail" }, global: { fetch: f }, auth: { persistSession: false, autoRefreshToken: false } });
  /** Espera (sin mover el reloj de mentira) a que el cliente haya hecho su pedido: antes de pedir, supabase-js busca la sesión. */
  const hastaQue = async (listo: () => boolean) => {
    for (let i = 0; i < 400 && !listo(); i++) await new Promise<void>((r) => setImmediate(r));
    expect(listo()).toBe(true);
  };

  it("una lectura rechazada que entra al segundo intento: quien llamó solo ve sus datos", async () => {
    const { fila, llamadas, reloj } = armar();
    const lectura = cliente(fila.fetch).rpc("fn_estado_resultados", { p_desde: "2026-12-01", p_hasta: "2026-12-30" });
    const pedida = seguir(Promise.resolve(lectura));
    await hastaQue(() => llamadas.length === 1);
    llamadas[0].responder(ocupada());
    await reloj.avanzar(150);
    await hastaQue(() => llamadas.length === 2);
    // Lo mismo que la primera vez, encabezado por encabezado y con el mismo cuerpo.
    expect(String(llamadas[1].entrada)).toBe(String(llamadas[0].entrada));
    expect([...new Headers(llamadas[1].init?.headers)]).toEqual([...new Headers(llamadas[0].init?.headers)]);
    expect(llamadas[1].init?.body).toBe('{"p_desde":"2026-12-01","p_hasta":"2026-12-30"}');
    expect(new Headers(llamadas[1].init?.headers).get("content-profile")).toBe("retail");
    llamadas[1].responder(bien([{ unidad: "consolidado", ventas: 1200 }]));
    await hastaQue(() => pedida.estado !== "pendiente");
    expect(pedida.valor).toMatchObject({ error: null, data: [{ unidad: "consolidado", ventas: 1200 }], status: 200 });
  });

  it("si no hubo lugar en 20 s, quien llamó recibe el error de la base, y con él la pantalla dice la frase", async () => {
    const { fila, llamadas, reloj } = armar({ automatica: () => ocupada("fila") });
    const pedida = seguir(Promise.resolve(cliente(fila.fetch).rpc("fn_balance_general", { p_corte: "2026-12-30" })));
    await hastaQue(() => llamadas.length === 1);
    await reloj.avanzar(20_000);
    await hastaQue(() => pedida.estado !== "pendiente");
    const { data, error, status } = pedida.valor!;
    expect(data).toBeNull();
    expect(status).toBe(429);
    expect(error).toMatchObject({ code: "PT429", message: "Las lecturas pesadas están ocupadas", details: "fila", hint: "Reintenta en unos segundos" });
    expect(esLecturaOcupada(error)).toBe(true);
    expect(fallaDeLectura("el Balance", error!)).toBe(FRASE_LECTURA_OCUPADA);
  });

  it("un corte por tiempo llega como un `error` (no como una excepción), dice qué pasó y cuenta como respuesta perdida, no como un «no» de la base", async () => {
    const { fila, llamadas, reloj } = armar();
    // Una lectura por GET: es la que supabase-js reintenta sola (hasta 3 veces, con 1, 2 y 4 s) cuando el `fetch` falla por la red.
    const pedida = seguir(Promise.resolve(cliente(fila.fetch).from("cajas").select("id")));
    await hastaQue(() => llamadas.length === 1);
    await reloj.avanzar(20_000);
    await hastaQue(() => pedida.estado !== "pendiente");
    expect(pedida.estado).toBe("resuelta");
    const { data, error, status } = pedida.valor!;
    expect(data).toBeNull();
    expect(error?.message).toBe("AbortError: La base no respondió en 20 segundos");
    // Para las pantallas que guardan: sin veredicto de la base, el envío queda «en duda» (misma marca al reintentar), igual que con
    // cualquier corte de red (`lib/error-escritura.ts`). Y para la identidad: la base no respondió (`/sin-base`), no «sin acceso».
    const comoEscritura = error as ErrorEscritura;
    expect(esFalloDeRed(comoEscritura)).toBe(true);
    expect(esRespuestaIncierta(comoEscritura)).toBe(true);
    expect(esFalloDeLaBase({ error, status })).toBe(true);
    expect(esLecturaOcupada(error)).toBe(false);
    // La web no insiste: supabase-js no la volvió a pedir por su cuenta. (Si el error no se llamara `AbortError`, la reintentaría tras
    // esperar 1 s de verdad, y esta prueba se habría quedado esperando la respuesta en `hastaQue`.)
    expect(llamadas).toHaveLength(1);
  });

  it("con `.throwOnError()` la lectura rechazada lanza el error de la base, que también se reconoce", async () => {
    const { fila, llamadas } = armar({ automatica: () => ocupada("pausa") });
    const pedida = seguir(Promise.resolve(cliente(fila.fetch).rpc("fn_balance_general", { p_corte: "2026-12-30" }).throwOnError()));
    await hastaQue(() => llamadas.length === 1 && pedida.estado !== "pendiente");
    expect(pedida.estado).toBe("rechazada");
    expect(esLecturaOcupada(pedida.error)).toBe(true);
  });
});

describe("fetchConPlazo: el navegador corta a los 20 s y no hace fila", () => {
  function armarNavegador() {
    const reloj = relojDeMentira();
    const base = baseDeMentira(reloj);
    return { ...base, reloj, fetch: fetchConPlazo({ fetch: base.fetch, programar: reloj.programar }) };
  }

  it("todo pedido a la base lleva la señal que corta, también una lectura por GET (en el navegador nadie junta lecturas)", async () => {
    const { fetch, llamadas, reloj } = armarNavegador();
    const lectura = seguir(fetch(`${BASE}/rest/v1/cajas?select=id`, { method: "GET", headers: { accept: "application/json" } }));
    const guardado = seguir(fetch(rpc("registrar_venta"), LEER));
    expect(llamadas[0].init?.signal).toBeInstanceOf(AbortSignal);
    expect(llamadas[1].init?.signal).toBeInstanceOf(AbortSignal);
    expect(llamadas[0].init?.headers).toEqual({ accept: "application/json" });
    await reloj.avanzar(20_000);
    for (const pedido of [lectura, guardado]) {
      expect(pedido.estado).toBe("rechazada");
      expect((pedido.error as Error).name).toBe("AbortError");
      expect((pedido.error as Error).message).toBe("La base no respondió en 20 segundos");
    }
    expect(llamadas.every((l) => l.init?.signal?.aborted)).toBe(true);
    expect(reloj.pendientes()).toBe(0);
  });

  it("Storage y Auth no llevan plazo: pasan tal cual", async () => {
    const { fetch, llamadas, reloj } = armarNavegador();
    const init = { method: "POST", body: "foto" };
    const subida = fetch(`${BASE}/storage/v1/object/retail-gastos/a.jpg`, init);
    void fetch(`${BASE}/auth/v1/token?grant_type=refresh_token`, init);
    expect(llamadas[0].init).toBe(init);
    expect(llamadas[1].init).toBe(init);
    expect(reloj.pendientes()).toBe(0);
    await reloj.avanzar(60_000);
    const respuesta = bien();
    llamadas[0].responder(respuesta);
    expect(await subida).toBe(respuesta);
  });

  it("una lectura rechazada por ocupada no hace fila en el navegador: el 429 llega en el acto, entero", async () => {
    const { fetch, llamadas, reloj } = armarNavegador();
    const rechazo = ocupada("cuenta");
    const pedida = fetch(rpc("fn_presupuesto_propuesta"), LEER);
    llamadas[0].responder(rechazo);
    expect(await pedida).toBe(rechazo);
    expect(rechazo.bodyUsed).toBe(false);
    await reloj.avanzar(30_000);
    expect(llamadas).toHaveLength(1);
    expect(reloj.pendientes()).toBe(0);
  });

  it("la señal de quien llama sigue mandando (los envíos con marca cortan con la suya a los 20 s)", async () => {
    const { fetch, llamadas, reloj } = armarNavegador();
    const control = new AbortController();
    const pedida = fetch(rpc("registrar_venta"), { ...LEER, signal: control.signal });
    control.abort();
    await expect(pedida).rejects.toBe(control.signal.reason);
    expect(llamadas[0].init?.signal?.aborted).toBe(true);
    expect(reloj.pendientes()).toBe(0);
  });

  it("sin nada inyectado usa el `fetch` global del momento y los temporizadores de verdad", async () => {
    vi.useFakeTimers();
    const pedidos: (RequestInit | undefined)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_entrada: RequestInfo | URL, init?: RequestInit) => {
        pedidos.push(init);
        return new Promise<Response>((_ok, mal) => init?.signal?.addEventListener("abort", () => mal(init.signal!.reason)));
      }),
    );
    const pedida = seguir(fetchConPlazo()(rpc("fn_x"), LEER));
    await vi.advanceTimersByTimeAsync(PLAZO_DE_LA_BASE_MS - 1);
    expect(pedida.estado).toBe("pendiente");
    await vi.advanceTimersByTimeAsync(1);
    expect(pedida.estado).toBe("rechazada");
    expect(pedidos[0]?.signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("el cliente del navegador lo lleva puesto", () => {
  it("`lib/supabase/client.ts` crea el cliente con ese `fetch`: sus pedidos a la base cortan a los 20 s", async () => {
    vi.useFakeTimers();
    const pedidos: (RequestInit | undefined)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_entrada: RequestInfo | URL, init?: RequestInit) => {
        pedidos.push(init);
        return new Promise<Response>((_ok, mal) => init?.signal?.addEventListener("abort", () => mal(init.signal!.reason)));
      }),
    );
    const { createClient: crearClienteDelNavegador } = await import("./supabase/client");
    crearClienteDelNavegador();
    const opciones = ssr.opciones.at(-1) as { db: { schema: string }; global: { fetch: typeof fetch } };
    expect(opciones.db).toEqual({ schema: "retail" });
    expect(opciones.global.fetch).toBeTypeOf("function");
    const pedida = seguir(opciones.global.fetch(rpc("fn_mi_sesion"), LEER));
    await vi.advanceTimersByTimeAsync(PLAZO_DE_LA_BASE_MS);
    expect(pedida.estado).toBe("rechazada");
    expect((pedida.error as Error).message).toBe("La base no respondió en 20 segundos");
    expect(pedidos[0]?.signal?.aborted).toBe(true);
    // Y el mismo `fetch` para todos los clientes que se creen: no uno nuevo por llamada.
    crearClienteDelNavegador();
    expect((ssr.opciones.at(-1) as typeof opciones).global.fetch).toBe(opciones.global.fetch);
  });
});
