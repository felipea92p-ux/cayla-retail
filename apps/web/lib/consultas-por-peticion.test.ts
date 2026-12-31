import { AsyncLocalStorage } from "node:async_hooks";
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AVISO_DESDE_EN_PRODUCCION,
  crearMedicion,
  EVENTO_CONSULTAS,
  lineaDeDesarrollo,
  lineaDeRegistro,
  nombreDeLaConsulta,
  opcionesDelEntorno,
  rutaSinDatos,
  type FotoDeConsultas,
} from "./consultas-por-peticion";

// El contador de consultas por petición (ADR-0767), su parte pura: qué cuenta, qué nombre le pone a cada consulta, qué NO cambia de la
// consulta y qué sale en la línea. La parte de Next (a qué petición pertenece cada una) se prueba en `consultas-por-peticion-servidor.test.ts`
// y, contra el código de Next de verdad, en `consultas-por-peticion-next.test.ts`.

const BASE = "https://base.test";
/** Lo que dice la foto del tope cuando está apagado (lo de fábrica). */
const SIN_TOPE = { tope: 0, esperaron: 0, msEnEspera: 0 };
const respuesta = (cuerpo: unknown = []) => new Response(JSON.stringify(cuerpo), { status: 200, headers: { "content-type": "application/json" } });

/** Un `fetch` de mentira que anota lo que recibe y responde cuando se le dice. */
function fetchDeMentira() {
  const llamadas: { entrada: unknown; init: RequestInit | undefined; resolver: (r: Response) => void; rechazar: (e: unknown) => void; promesa: Promise<Response> }[] = [];
  const fetch = vi.fn((entrada: RequestInfo | URL, init?: RequestInit) => {
    let resolver!: (r: Response) => void;
    let rechazar!: (e: unknown) => void;
    const promesa = new Promise<Response>((ok, mal) => {
      resolver = ok;
      rechazar = mal;
    });
    llamadas.push({ entrada, init, resolver, rechazar, promesa });
    return promesa;
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, llamadas };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("nombreDeLaConsulta: la tabla o la función, nunca lo que se le pasó", () => {
  it("leer una tabla es su nombre; lo que va detrás del «?» no entra", () => {
    expect(nombreDeLaConsulta(`${BASE}/rest/v1/cajas?select=id&ubicacion_id=eq.3f2a8a1e-1111-4222-8333-444455556666&estado=eq.abierta`, "GET")).toBe("cajas");
    expect(nombreDeLaConsulta(`${BASE}/rest/v1/clientas?dni=eq.47123456&nombre=ilike.*juana*`, "GET")).toBe("clientas");
  });

  it("una función es su nombre, con el verbo que sea y con su paginado", () => {
    expect(nombreDeLaConsulta(`${BASE}/rest/v1/rpc/fn_mi_sesion`, "POST")).toBe("fn_mi_sesion");
    expect(nombreDeLaConsulta(`${BASE}/rest/v1/rpc/fn_diario?order=fecha.desc&offset=0&limit=1000`, "POST")).toBe("fn_diario");
    expect(nombreDeLaConsulta(`${BASE}/rest/v1/rpc/fn_buscar?p_texto=juana`, "GET")).toBe("fn_buscar");
  });

  it("escribir en una tabla o contarla lleva el verbo delante", () => {
    expect(nombreDeLaConsulta(`${BASE}/rest/v1/cajas?id=eq.1`, "PATCH")).toBe("PATCH cajas");
    expect(nombreDeLaConsulta(`${BASE}/rest/v1/ventas`, "POST")).toBe("POST ventas");
    expect(nombreDeLaConsulta(`${BASE}/rest/v1/conteos?select=*`, "HEAD")).toBe("HEAD conteos");
  });

  it("lo que no es de la base (Auth, Storage) no se cuenta", () => {
    expect(nombreDeLaConsulta(`${BASE}/auth/v1/user`, "GET")).toBeNull();
    expect(nombreDeLaConsulta(`${BASE}/auth/v1/token?grant_type=refresh_token`, "POST")).toBeNull();
    expect(nombreDeLaConsulta(`${BASE}/storage/v1/object/public/retail-productos-fotos/a.jpg`, "GET")).toBeNull();
    expect(nombreDeLaConsulta("https://api.lucode.pe/v1/comprobantes", "POST")).toBeNull();
  });

  it("un tramo que no parece un nombre se cuenta como «?»: nunca se copia texto libre", () => {
    expect(nombreDeLaConsulta(`${BASE}/rest/v1/juana%20perez`, "GET")).toBe("?");
    expect(nombreDeLaConsulta(`${BASE}/rest/v1/rpc/fn_x/47123456`, "POST")).toBe("?");
    expect(nombreDeLaConsulta(`${BASE}/rest/v1/`, "GET")).toBe("?");
  });
});

describe("crearMedicion: cuenta sin cambiar la consulta", () => {
  it("llama al fetch de verdad en el momento, con lo mismo que recibió, y devuelve SU promesa", async () => {
    const { fetch, llamadas } = fetchDeMentira();
    const m = crearMedicion({ fetch });
    const init = { method: "POST", headers: { "content-type": "application/json" }, body: '{"p_dni":"47123456"}' };
    const devuelta = m.fetch(`${BASE}/rest/v1/rpc/fn_buscar_cliente`, init);
    // Sin esperar nada: el fetch de verdad ya fue llamado, con los mismos dos argumentos (el mismo objeto, no una copia).
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].entrada).toBe(`${BASE}/rest/v1/rpc/fn_buscar_cliente`);
    expect(llamadas[0].init).toBe(init);
    expect(devuelta).toBe(llamadas[0].promesa);
    const r = respuesta([{ id: 1 }]);
    llamadas[0].resolver(r);
    const recibida = await devuelta;
    expect(recibida).toBe(r);
    // No leyó el cuerpo: quien pidió lo lee entero.
    expect(recibida.bodyUsed).toBe(false);
    expect(await recibida.json()).toEqual([{ id: 1 }]);
  });

  it("cuenta por nombre, de la que más a la que menos, y no cuenta lo que no es de la base", async () => {
    const { fetch, llamadas } = fetchDeMentira();
    const m = crearMedicion({ fetch });
    void m.fetch(`${BASE}/rest/v1/rpc/fn_mi_sesion`, { method: "POST" });
    void m.fetch(`${BASE}/rest/v1/cajas?estado=eq.abierta`, { method: "GET" });
    void m.fetch(`${BASE}/rest/v1/cajas?id=eq.7`, { method: "GET" });
    void m.fetch(`${BASE}/rest/v1/cajas?id=eq.8`);
    void m.fetch(`${BASE}/auth/v1/user`, { method: "GET" });
    void m.fetch(new URL(`${BASE}/rest/v1/ubicaciones?select=id`));
    expect(llamadas).toHaveLength(6);
    expect(m.foto()).toEqual({ total: 5, porNombre: { cajas: 3, fn_mi_sesion: 1, ubicaciones: 1 }, identicas: 0, aLaVez: 5, ms: null, ...SIN_TOPE });
    expect(Object.keys(m.foto().porNombre)).toEqual(["cajas", "fn_mi_sesion", "ubicaciones"]);
  });

  it("«a la vez» es el máximo en vuelo, y el tramo va de la primera que sale a la última que vuelve", async () => {
    const { fetch, llamadas } = fetchDeMentira();
    let ahora = 1000;
    const m = crearMedicion({ fetch, reloj: () => ahora });
    const a = m.fetch(`${BASE}/rest/v1/a`);
    ahora = 1010;
    const b = m.fetch(`${BASE}/rest/v1/b`);
    expect(m.foto().ms).toBeNull(); // todavía hay consultas en vuelo
    ahora = 1040;
    llamadas[0].resolver(respuesta());
    llamadas[1].resolver(respuesta());
    await Promise.all([a, b]);
    ahora = 1100;
    const c = m.fetch(`${BASE}/rest/v1/c`);
    ahora = 1125;
    llamadas[2].resolver(respuesta());
    await c;
    expect(m.foto()).toMatchObject({ total: 3, aLaVez: 2, ms: 125 });
  });

  it("una consulta que falla se cuenta igual, deja de estar en vuelo y el error le llega a quien la pidió", async () => {
    const { fetch, llamadas } = fetchDeMentira();
    let ahora = 0;
    const m = crearMedicion({ fetch, reloj: () => ahora });
    const pedida = m.fetch(`${BASE}/rest/v1/cajas`);
    ahora = 30;
    llamadas[0].rechazar(new TypeError("fetch failed"));
    await expect(pedida).rejects.toThrow("fetch failed");
    expect(m.foto()).toEqual({ total: 1, porNombre: { cajas: 1 }, identicas: 0, aLaVez: 1, ms: 30, ...SIN_TOPE });
  });

  it("si el fetch de verdad lanza en el acto, el error sube igual y la cuenta no se queda con una en vuelo", () => {
    const m = crearMedicion({
      fetch: (() => {
        throw new Error("sin red");
      }) as unknown as typeof fetch,
    });
    expect(() => m.fetch(`${BASE}/rest/v1/cajas`)).toThrow("sin red");
    expect(m.foto()).toMatchObject({ total: 1, aLaVez: 1 });
    expect(m.foto().ms).not.toBeNull();
  });

  it("sin un fetch propio usa el global DEL MOMENTO de cada consulta (Next lo cambia por el suyo al arrancar)", async () => {
    const m = crearMedicion();
    const primero = vi.fn(async () => respuesta());
    const segundo = vi.fn(async () => respuesta());
    vi.stubGlobal("fetch", primero);
    await m.fetch(`${BASE}/rest/v1/a`);
    vi.stubGlobal("fetch", segundo);
    await m.fetch(`${BASE}/rest/v1/b`);
    expect(primero).toHaveBeenCalledTimes(1);
    expect(segundo).toHaveBeenCalledTimes(1);
  });

  it("si contar falla, la consulta sale igual", async () => {
    const { fetch, llamadas } = fetchDeMentira();
    const m = crearMedicion({
      fetch,
      alContar: () => {
        throw new Error("el aviso se rompió");
      },
    });
    const pedida = m.fetch(`${BASE}/rest/v1/cajas`);
    llamadas[0].resolver(respuesta());
    await expect(pedida).resolves.toBeInstanceOf(Response);
    // Y una dirección que ni siquiera es una dirección: se la pasa tal cual al fetch de verdad, que es quien decide.
    void m.fetch(undefined as unknown as string);
    expect(llamadas).toHaveLength(2);
    expect(m.foto().total).toBe(1);
  });

  it("avisa con el total después de anotar cada consulta que viaja", () => {
    const { fetch } = fetchDeMentira();
    const totales: number[] = [];
    const m = crearMedicion({ fetch, alContar: (total) => totales.push(total) });
    void m.fetch(`${BASE}/rest/v1/a`);
    void m.fetch(`${BASE}/auth/v1/user`);
    void m.fetch(`${BASE}/rest/v1/b`);
    expect(totales).toEqual([1, 2]);
  });
});

describe("lecturas idénticas: las que Next junta no cuentan como viaje", () => {
  const leer = (m: { fetch: typeof fetch }, camino: string, init: RequestInit = {}) => void m.fetch(`${BASE}/rest/v1/${camino}`, { method: "GET", headers: { accept: "application/json" }, ...init });

  it("mientras se arma una pantalla, la segunda lectura idéntica no viaja: se anota aparte", () => {
    const { fetch, llamadas } = fetchDeMentira();
    const m = crearMedicion({ fetch, juntaIdenticas: () => true });
    leer(m, "colores?select=id,nombre");
    leer(m, "colores?select=id,nombre");
    leer(m, "colores?select=id,nombre");
    leer(m, "colores?select=id"); // otra consulta: otras columnas
    expect(m.foto()).toMatchObject({ total: 2, porNombre: { colores: 2 }, identicas: 2 });
    // Igual se le pasan todas a Next, que es quien responde las repetidas con la primera.
    expect(llamadas).toHaveLength(4);
  });

  it("en una ruta /api o una acción Next no junta nada: las idénticas viajan y se cuentan", () => {
    const { fetch } = fetchDeMentira();
    const m = crearMedicion({ fetch, juntaIdenticas: () => false });
    leer(m, "colores?select=id,nombre");
    leer(m, "colores?select=id,nombre");
    expect(m.foto()).toMatchObject({ total: 2, porNombre: { colores: 2 }, identicas: 0 });
    // Y sin saber si Next junta (la medición suelta, sin el servidor), también cuentan.
    const suelta = crearMedicion({ fetch });
    leer(suelta, "colores?select=id,nombre");
    leer(suelta, "colores?select=id,nombre");
    expect(suelta.foto()).toMatchObject({ total: 2, identicas: 0 });
  });

  it("solo se juntan lecturas: una función por POST repetida viaja siempre, y una lectura con otros encabezados es otra", () => {
    const { fetch } = fetchDeMentira();
    const m = crearMedicion({ fetch, juntaIdenticas: () => true });
    void m.fetch(`${BASE}/rest/v1/rpc/fn_nombres_personas`, { method: "POST", body: '{"p_ids":["a"]}' });
    void m.fetch(`${BASE}/rest/v1/rpc/fn_nombres_personas`, { method: "POST", body: '{"p_ids":["a"]}' });
    leer(m, "cajas?id=eq.1");
    leer(m, "cajas?id=eq.1", { headers: { accept: "application/vnd.pgrst.object+json" } }); // `.single()`: otra petición para Next
    leer(m, "cajas?id=eq.1", { method: "HEAD" });
    leer(m, "cajas?id=eq.1", { method: "HEAD" });
    expect(m.foto()).toMatchObject({ total: 5, porNombre: { fn_nombres_personas: 2, cajas: 2, "HEAD cajas": 1 }, identicas: 1 });
  });

  it("una lectura con señal propia (`abortSignal`) Next no la junta: viaja", () => {
    const { fetch } = fetchDeMentira();
    const m = crearMedicion({ fetch, juntaIdenticas: () => true });
    const senal = new AbortController().signal;
    leer(m, "cajas?id=eq.1", { signal: senal });
    leer(m, "cajas?id=eq.1", { signal: senal });
    expect(m.foto()).toMatchObject({ total: 2, identicas: 0 });
  });
});

describe("el tope de consultas a la vez", () => {
  const tabla = (i: number) => `${BASE}/rest/v1/tabla_${i}`;
  /** Pide `n` consultas distintas de un tirón, como un `Promise.all` de una pantalla. */
  const pedirJuntas = (m: { fetch: typeof fetch }, n: number, desde = 0) => Array.from({ length: n }, (_, i) => m.fetch(tabla(desde + i)));
  /** Deja que corra lo que quedó pendiente (el turno que pasa de una consulta a la siguiente). */
  const unRato = () => new Promise<void>((r) => setTimeout(r, 0));

  it("nunca hay más de N en vuelo, salen en el orden en que se pidieron y cada una recibe SU respuesta", async () => {
    const { fetch, llamadas } = fetchDeMentira();
    const m = crearMedicion({ fetch, aLaVez: 3 });
    const pedidas = pedirJuntas(m, 10);
    expect(llamadas).toHaveLength(3); // las tres primeras salieron en el acto; las otras siete esperan
    let respondidas = 0;
    let maximoEnVuelo = 0;
    while (respondidas < 10) {
      const enVuelo = llamadas.length - respondidas;
      maximoEnVuelo = Math.max(maximoEnVuelo, enVuelo);
      expect(enVuelo).toBeLessThanOrEqual(3);
      llamadas[respondidas].resolver(respuesta([respondidas]));
      respondidas += 1;
      await unRato();
    }
    const respuestas = await Promise.all(pedidas);
    expect(maximoEnVuelo).toBe(3);
    expect(llamadas.map((l) => l.entrada)).toEqual(Array.from({ length: 10 }, (_, i) => tabla(i)));
    for (let i = 0; i < 10; i++) expect(await respuestas[i].json()).toEqual([i]);
    expect(m.foto()).toMatchObject({ total: 10, aLaVez: 3, tope: 3, esperaron: 7 });
  });

  it("aunque respondan en desorden: sigue sin pasar de N y la fila sale en orden", async () => {
    const { fetch, llamadas } = fetchDeMentira();
    const m = crearMedicion({ fetch, aLaVez: 4 });
    const pedidas = pedirJuntas(m, 25);
    const sinResponder = new Set<number>();
    let vistas = 0;
    let semilla = 7;
    let maximoEnVuelo = 0;
    for (let vuelta = 0; vuelta < 200 && (vistas < 25 || sinResponder.size > 0); vuelta++) {
      while (vistas < llamadas.length) sinResponder.add(vistas++);
      maximoEnVuelo = Math.max(maximoEnVuelo, sinResponder.size);
      expect(sinResponder.size).toBeLessThanOrEqual(4);
      // Responde una cualquiera de las que están en vuelo (un azar con semilla: la prueba es la misma cada vez).
      semilla = (semilla * 1103515245 + 12345) % 2147483648;
      const elegida = [...sinResponder][semilla % sinResponder.size];
      sinResponder.delete(elegida);
      llamadas[elegida].resolver(respuesta([elegida]));
      await unRato();
    }
    await Promise.all(pedidas);
    expect(maximoEnVuelo).toBe(4);
    expect(llamadas.map((l) => l.entrada)).toEqual(Array.from({ length: 25 }, (_, i) => tabla(i)));
  });

  it("una que falla libera su turno, y una que el fetch rechaza en el acto también", async () => {
    const { fetch: deMentira, llamadas } = fetchDeMentira();
    const fetchQueAVecesLanza = ((entrada: RequestInfo | URL, init?: RequestInit) => {
      if (String(entrada).endsWith("tabla_1")) throw new Error("sin red");
      return deMentira(entrada, init);
    }) as typeof fetch;
    const m = crearMedicion({ fetch: fetchQueAVecesLanza, aLaVez: 1 });
    const [a, b, c] = pedirJuntas(m, 3);
    expect(llamadas).toHaveLength(1);
    llamadas[0].rechazar(new TypeError("fetch failed")); // la primera falla: su turno pasa a la segunda
    await expect(a).rejects.toThrow("fetch failed");
    await expect(b).rejects.toThrow("sin red"); // la segunda lanza al salir: su turno pasa a la tercera
    await unRato();
    expect(llamadas).toHaveLength(2);
    expect(llamadas[1].entrada).toBe(tabla(2));
    llamadas[1].resolver(respuesta());
    await expect(c).resolves.toBeInstanceOf(Response);
    expect(m.foto()).toMatchObject({ total: 3, aLaVez: 1, esperaron: 2 });
    expect(m.foto().ms).not.toBeNull(); // nada quedó pendiente
  });

  it("cancelar: en vuelo libera su turno; en la fila sale sin ocupar turno; ya cancelada, ni entra a la fila", async () => {
    // Como el fetch de verdad: si la señal se cancela, la promesa falla con el motivo de la señal.
    const enVuelo: string[] = [];
    const base = ((entrada: RequestInfo | URL, init?: RequestInit) => {
      const url = String(entrada);
      enVuelo.push(url);
      return new Promise<Response>((ok, mal) => {
        init?.signal?.addEventListener("abort", () => mal(init.signal!.reason));
        if (url.endsWith("lenta")) return; // no responde sola
        setTimeout(() => ok(respuesta()), 0);
      });
    }) as typeof fetch;
    const m = crearMedicion({ fetch: base, aLaVez: 1 });
    const cortar = { enVuelo: new AbortController(), enFila: new AbortController(), antes: new AbortController() };
    cortar.antes.abort(new Error("cancelada antes de pedir"));

    const lenta = m.fetch(`${BASE}/rest/v1/lenta`, { signal: cortar.enVuelo.signal });
    const enFila = m.fetch(tabla(1), { signal: cortar.enFila.signal });
    const yaCancelada = m.fetch(tabla(2), { signal: cortar.antes.signal });
    const ultima = m.fetch(tabla(3));
    expect(enVuelo).toEqual([`${BASE}/rest/v1/lenta`]);

    await expect(yaCancelada).rejects.toThrow("cancelada antes de pedir");
    cortar.enFila.abort(new Error("cancelada en la fila"));
    await expect(enFila).rejects.toThrow("cancelada en la fila");
    expect(enVuelo).toEqual([`${BASE}/rest/v1/lenta`]); // ninguna de las dos llegó a salir

    cortar.enVuelo.abort(new Error("cancelada en vuelo"));
    await expect(lenta).rejects.toThrow("cancelada en vuelo");
    await expect(ultima).resolves.toBeInstanceOf(Response); // el turno de la lenta pasó a la última, no a las canceladas
    expect(enVuelo).toEqual([`${BASE}/rest/v1/lenta`, tabla(3)]);
    expect(m.foto()).toMatchObject({ total: 4, aLaVez: 1 });
    expect(m.foto().ms).not.toBeNull();
  });

  it("una consulta que espera a otra de la misma petición no se queda trabada", async () => {
    const { fetch, llamadas } = fetchDeMentira();
    const m = crearMedicion({ fetch, aLaVez: 1 });
    // Una pantalla: pide A y, con lo que A responde, pide C; a la vez pidió B, que quedó en la fila. Y espera a todas juntas.
    const encadenada = m.fetch(tabla(0)).then(async (a) => [a, await m.fetch(tabla(2))]);
    const b = m.fetch(tabla(1));
    const todo = Promise.all([encadenada, b]);
    expect(llamadas.map((l) => l.entrada)).toEqual([tabla(0)]);
    llamadas[0].resolver(respuesta());
    await unRato();
    // B se pidió antes que C: sale primero. C espera su turno detrás, sin que nadie se quede esperando a nadie.
    expect(llamadas.map((l) => l.entrada)).toEqual([tabla(0), tabla(1)]);
    llamadas[1].resolver(respuesta());
    await unRato();
    expect(llamadas.map((l) => l.entrada)).toEqual([tabla(0), tabla(1), tabla(2)]);
    llamadas[2].resolver(respuesta());
    const [[a, c], laB] = await todo;
    for (const r of [a, c, laB]) expect(r).toBeInstanceOf(Response);
    expect(m.foto()).toMatchObject({ total: 3, aLaVez: 1, esperaron: 2 });
  });

  it("la que esperó en la fila sale dentro del contexto de quien la pidió, no del de la consulta que le dejó el turno", async () => {
    // Next sabe a qué petición (y a qué copia guardada) pertenece un fetch por el contexto en que se llama (`AsyncLocalStorage`).
    const contexto = new AsyncLocalStorage<string>();
    const salieronEn: (string | undefined)[] = [];
    const pendientes: (() => void)[] = [];
    const base = (() => {
      salieronEn.push(contexto.getStore());
      return new Promise<Response>((ok) => void pendientes.push(() => ok(respuesta())));
    }) as unknown as typeof fetch;
    const m = crearMedicion({ fetch: base, aLaVez: 1 });
    const deLaCopia = contexto.run("dentro de una copia guardada", () => m.fetch(tabla(0)));
    const deLaPantalla = contexto.run("la pantalla", () => m.fetch(tabla(1)));
    expect(salieronEn).toEqual(["dentro de una copia guardada"]);
    pendientes[0]();
    await deLaCopia;
    await unRato();
    expect(salieronEn).toEqual(["dentro de una copia guardada", "la pantalla"]);
    pendientes[1]();
    await deLaPantalla;
  });

  it("lo que no es de la base, y la lectura idéntica que Next junta, no hacen fila ni ocupan turno", async () => {
    const { fetch, llamadas } = fetchDeMentira();
    const m = crearMedicion({ fetch, aLaVez: 1, juntaIdenticas: () => true });
    void m.fetch(`${BASE}/rest/v1/colores?select=id`, { method: "GET" }); // ocupa el único turno
    void m.fetch(`${BASE}/rest/v1/colores?select=id`, { method: "GET" }); // idéntica: Next la responde con la primera
    void m.fetch(`${BASE}/auth/v1/user`); // Auth
    void m.fetch(`${BASE}/storage/v1/object/sign/x`, { method: "POST" }); // Storage
    void m.fetch(tabla(9)); // esta sí espera
    expect(llamadas.map((l) => String(l.entrada).slice(BASE.length))).toEqual(["/rest/v1/colores?select=id", "/rest/v1/colores?select=id", "/auth/v1/user", "/storage/v1/object/sign/x"]);
    expect(m.foto()).toMatchObject({ total: 2, identicas: 1, aLaVez: 1, esperaron: 1 });
  });

  it("con un turno libre sale en el acto y devuelve la misma promesa del fetch; quien espera recibe la respuesta tal cual", async () => {
    const { fetch, llamadas } = fetchDeMentira();
    const m = crearMedicion({ fetch, aLaVez: 2 });
    const init = { method: "POST", body: "{}" };
    const primera = m.fetch(`${BASE}/rest/v1/rpc/fn_a`, init);
    expect(llamadas).toHaveLength(1);
    expect(primera).toBe(llamadas[0].promesa);
    void m.fetch(tabla(1));
    const enFila = m.fetch(`${BASE}/rest/v1/rpc/fn_c`, init);
    expect(llamadas).toHaveLength(2);
    llamadas[0].resolver(respuesta());
    await unRato();
    expect(llamadas).toHaveLength(3);
    expect(llamadas[2].entrada).toBe(`${BASE}/rest/v1/rpc/fn_c`);
    expect(llamadas[2].init).toBe(init); // lo mismo que se pidió, sin copiar
    const r = respuesta([{ ok: true }]);
    llamadas[2].resolver(r);
    const recibida = await enFila;
    expect(recibida).toBe(r);
    expect(recibida.bodyUsed).toBe(false);
  });

  it("la foto dice cuántas esperaron y cuánto, y el tramo no se cierra mientras quede una en la fila", async () => {
    const { fetch, llamadas } = fetchDeMentira();
    let ahora = 0;
    const m = crearMedicion({ fetch, aLaVez: 1, reloj: () => ahora });
    const [a, b, c] = pedirJuntas(m, 3);
    ahora = 100;
    llamadas[0].resolver(respuesta());
    await a;
    await unRato();
    expect(m.foto()).toMatchObject({ ms: null, esperaron: 2 }); // B en vuelo, C en la fila
    ahora = 250;
    llamadas[1].resolver(respuesta());
    await b;
    await unRato();
    ahora = 300;
    llamadas[2].resolver(respuesta());
    await c;
    // B esperó 100 ms y C esperó 250 ms.
    expect(m.foto()).toEqual({ total: 3, porNombre: { tabla_0: 1, tabla_1: 1, tabla_2: 1 }, identicas: 0, aLaVez: 1, ms: 300, tope: 1, esperaron: 2, msEnEspera: 350 });
  });

  describe("APAGADO (lo de fábrica) no cambia nada", () => {
    it.each([undefined, 0, -3, 2.5, Number.NaN, Number.POSITIVE_INFINITY])("aLaVez = %s: las 40 salen en el acto, cada una con la promesa de su fetch, y nadie espera", async (aLaVez) => {
      const { fetch, llamadas } = fetchDeMentira();
      const m = crearMedicion({ fetch, aLaVez });
      const pedidas = pedirJuntas(m, 40);
      expect(llamadas).toHaveLength(40);
      pedidas.forEach((promesa, i) => expect(promesa).toBe(llamadas[i].promesa));
      expect(llamadas.map((l) => l.entrada)).toEqual(Array.from({ length: 40 }, (_, i) => tabla(i)));
      expect(m.foto()).toMatchObject({ total: 40, aLaVez: 40, tope: 0, esperaron: 0, msEnEspera: 0 });
    });
  });

  it("con supabase-js de verdad: 12 consultas juntas con tope de 4 llegan a la base de a 4, y todas responden bien", async () => {
    let enVuelo = 0;
    let maximo = 0;
    const base = vi.fn(async (entrada: RequestInfo | URL) => {
      enVuelo += 1;
      maximo = Math.max(maximo, enVuelo);
      await new Promise((r) => setTimeout(r, 2));
      enVuelo -= 1;
      return respuesta([{ de: String(entrada).split("/rest/v1/")[1].split("?")[0] }]);
    });
    const m = crearMedicion({ fetch: base as unknown as typeof fetch, aLaVez: 4 });
    const supabase = createClient(BASE, "sb_publishable_de_mentira", { db: { schema: "retail" }, global: { fetch: m.fetch }, auth: { persistSession: false, autoRefreshToken: false } });
    const resultados = await Promise.all(Array.from({ length: 12 }, (_, i) => supabase.from(`tabla_${i}`).select("*")));
    expect(maximo).toBe(4);
    expect(base).toHaveBeenCalledTimes(12);
    resultados.forEach((r, i) => {
      expect(r.error).toBeNull();
      expect(r.data).toEqual([{ de: `tabla_${i}` }]);
    });
    expect(m.foto()).toMatchObject({ total: 12, aLaVez: 4, tope: 4, esperaron: 8 });
  });
});

describe("con supabase-js de verdad: se cuentan las peticiones que arma el cliente, y la línea no lleva ningún dato", () => {
  it("tabla, función, escritura y sesión: cada una con su nombre y sin sus argumentos", async () => {
    const pedidas: string[] = [];
    const base = vi.fn(async (entrada: RequestInfo | URL) => {
      pedidas.push(String(entrada));
      return respuesta([]);
    });
    const m = crearMedicion({ fetch: base as unknown as typeof fetch });
    const supabase = createClient(BASE, "sb_publishable_de_mentira", { db: { schema: "retail" }, global: { fetch: m.fetch }, auth: { persistSession: false, autoRefreshToken: false } });

    const DNI = "47123456";
    const BUSQUEDA = "juana perez";
    const ID = "3f2a8a1e-1111-4222-8333-444455556666";
    await Promise.all([
      supabase.from("clientas").select("id, nombre").eq("dni", DNI).ilike("nombre", `%${BUSQUEDA}%`),
      supabase.from("cajas").select("id").eq("ubicacion_id", ID).maybeSingle(),
      supabase.from("cajas").select("id, estado").eq("ubicacion_id", ID),
      supabase.rpc("fn_buscar_cliente", { p_dni: DNI, p_texto: BUSQUEDA }),
      supabase.from("cajas").update({ estado: "cerrada" }).eq("id", ID),
      supabase.from("conteos").select("*", { count: "exact", head: true }).eq("ubicacion_id", ID),
    ]);

    const foto = m.foto();
    expect(foto).toMatchObject({ total: 6, porNombre: { cajas: 2, clientas: 1, fn_buscar_cliente: 1, "HEAD conteos": 1, "PATCH cajas": 1 }, identicas: 0 });
    // El control: lo que salió hacia la base SÍ llevaba los datos (si no, la comprobación de abajo no probaría nada).
    expect(pedidas.join("\n")).toContain(DNI);
    expect(pedidas.join("\n")).toContain(ID);
    for (const linea of [lineaDeDesarrollo(`/clientas/${ID}?q=${BUSQUEDA}`, foto), JSON.stringify(lineaDeRegistro(`/clientas/${ID}?q=${BUSQUEDA}`, foto))]) {
      expect(linea).not.toContain(DNI);
      expect(linea).not.toContain("juana");
      expect(linea).not.toContain(ID);
      expect(linea).toContain("/clientas/[id]");
    }
  });
});

describe("rutaSinDatos: la pantalla, sin nada que pueda ser un dato", () => {
  it("quita lo que va detrás del «?» y cambia por [id] cada tramo que no es un nombre de ruta", () => {
    expect(rutaSinDatos("/caja")).toBe("/caja");
    expect(rutaSinDatos("/")).toBe("/");
    expect(rutaSinDatos("/vender/apartados?q=Juana+Perez&dni=47123456")).toBe("/vender/apartados");
    expect(rutaSinDatos("/clientas/3f2a8a1e-1111-4222-8333-444455556666")).toBe("/clientas/[id]");
    expect(rutaSinDatos("/productos/3f2a8a1e-1111-4222-8333-444455556666/editar#fotos")).toBe("/productos/[id]/editar");
    expect(rutaSinDatos("/compras/parte/12345")).toBe("/compras/parte/[id]");
    expect(rutaSinDatos("/buscar/Juana%20P%C3%A9rez")).toBe("/buscar/[id]");
    expect(rutaSinDatos("/api/fotos/catalogo")).toBe("/api/fotos/catalogo");
    // Un uuid hecho solo de letras a-f y guiones no existe (lleva la versión, un dígito), pero un tramo muy largo tampoco pasa.
    expect(rutaSinDatos(`/x/${"a".repeat(41)}`)).toBe("/x/[id]");
  });

  it("sin ruta (una petición que no pasó por el proxy), «?»", () => {
    expect(rutaSinDatos(null)).toBe("?");
    expect(rutaSinDatos(undefined)).toBe("?");
    expect(rutaSinDatos("")).toBe("?");
    expect(rutaSinDatos("caja")).toBe("?");
  });
});

describe("la línea", () => {
  const foto: FotoDeConsultas = { total: 38, porNombre: { cajas: 5, fn_nombres_personas: 5, fn_gastos_de_caja: 2, ubicaciones: 1, fn_mi_sesion: 1 }, identicas: 3, aLaVez: 14, ms: 412, ...SIN_TOPE };

  it("en desarrollo: la pantalla, el total y las repetidas", () => {
    expect(lineaDeDesarrollo("/caja?cerrar=1", foto)).toBe(
      "consultas /caja: 38 a la base (14 a la vez, 412 ms); repetidas: cajas ×5, fn_nombres_personas ×5, fn_gastos_de_caja ×2; idénticas que no viajaron: 3",
    );
    expect(lineaDeDesarrollo("/sin-acceso", { total: 1, porNombre: { fn_mi_sesion: 1 }, identicas: 0, aLaVez: 1, ms: null, ...SIN_TOPE })).toBe("consultas /sin-acceso: 1 a la base (1 a la vez)");
  });

  it("en producción: una línea de registro con nombres y números, y nada más", () => {
    const linea = lineaDeRegistro("/caja?cerrar=1", foto);
    expect(linea).toEqual({
      evento: "consultas_por_peticion",
      ruta: "/caja",
      total: 38,
      identicas: 3,
      a_la_vez: 14,
      ms: 412,
      consultas: { cajas: 5, fn_nombres_personas: 5, fn_gastos_de_caja: 2, ubicaciones: 1, fn_mi_sesion: 1 },
    });
    expect(EVENTO_CONSULTAS).toBe("consultas_por_peticion");
    // Solo estas claves: si alguien suma un campo, que decida aquí si puede salir a un registro (ADR-0424).
    expect(Object.keys(linea).sort()).toEqual(["a_la_vez", "consultas", "evento", "identicas", "ms", "ruta", "total"]);
    for (const valor of Object.values(linea.consultas)) expect(typeof valor).toBe("number");
  });

  it("con el tope encendido, las dos dicen con cuál corrió y cuántas esperaron su turno", () => {
    const conTope: FotoDeConsultas = { ...foto, aLaVez: 8, tope: 8, esperaron: 30, msEnEspera: 950 };
    expect(lineaDeDesarrollo("/caja", conTope)).toBe(
      "consultas /caja: 38 a la base (8 a la vez, 412 ms); repetidas: cajas ×5, fn_nombres_personas ×5, fn_gastos_de_caja ×2; idénticas que no viajaron: 3; con tope de 8 a la vez, 30 esperaron su turno (950 ms entre todas)",
    );
    const linea = lineaDeRegistro("/caja", conTope);
    expect(linea).toMatchObject({ a_la_vez: 8, tope: 8, esperaron: 30, ms_en_espera: 950 });
    expect(Object.keys(linea).sort()).toEqual(["a_la_vez", "consultas", "esperaron", "evento", "identicas", "ms", "ms_en_espera", "ruta", "tope", "total"]);
  });

  describe("lo que pasó en la fila de las lecturas rechazadas por ocupada (ADR-0786)", () => {
    const corta: FotoDeConsultas = { total: 13, porNombre: { fn_balance_general: 1, fn_conciliacion_contable: 1 }, identicas: 0, aLaVez: 6, ms: 5210, ...SIN_TOPE };

    it("si la base rechazó alguna, las dos líneas lo dicen aparte: los reintentos NO suman al total de consultas", () => {
      const fila = { ocupadas: 3, reintentos: 5, sinLugar: 1, sinRespuesta: 0 };
      expect(lineaDeDesarrollo("/finanzas/reportes/balance", corta, fila)).toBe(
        "consultas /finanzas/reportes/balance: 13 a la base (6 a la vez, 5210 ms); la base rechazó 3 por ocupada (5 reintentos, 1 sin lugar)",
      );
      const linea = lineaDeRegistro("/finanzas/reportes/balance", corta, fila);
      expect(linea).toMatchObject({ total: 13, ocupadas: 3, reintentos: 5, sin_lugar: 1, sin_respuesta: 0 });
      // Solo cuentas: pueden salir a un registro (ADR-0424).
      expect(Object.keys(linea).sort()).toEqual(["a_la_vez", "consultas", "evento", "identicas", "ms", "ocupadas", "reintentos", "ruta", "sin_lugar", "sin_respuesta", "total"]);
      for (const clave of ["ocupadas", "reintentos", "sin_lugar", "sin_respuesta"] as const) expect(typeof linea[clave]).toBe("number");
    });

    it("un pedido cortado a los 20 s sin respuesta también se dice", () => {
      const fila = { ocupadas: 0, reintentos: 0, sinLugar: 0, sinRespuesta: 2 };
      expect(lineaDeDesarrollo("/caja", corta, fila)).toBe("consultas /caja: 13 a la base (6 a la vez, 5210 ms); 2 sin respuesta (cortadas por tiempo)");
      expect(lineaDeRegistro("/caja", corta, fila)).toMatchObject({ ocupadas: 0, reintentos: 0, sin_lugar: 0, sin_respuesta: 2 });
      expect(lineaDeDesarrollo("/caja", corta, { ocupadas: 1, reintentos: 1, sinLugar: 0, sinRespuesta: 1 })).toBe(
        "consultas /caja: 13 a la base (6 a la vez, 5210 ms); la base rechazó 1 por ocupada (1 reintentos, 0 sin lugar); 1 sin respuesta (cortadas por tiempo)",
      );
    });

    it("sin nada que decir (lo de todos los días), las líneas salen exactamente como antes", () => {
      const nada = { ocupadas: 0, reintentos: 0, sinLugar: 0, sinRespuesta: 0 };
      expect(lineaDeDesarrollo("/caja", foto, nada)).toBe(lineaDeDesarrollo("/caja", foto));
      expect(lineaDeRegistro("/caja", foto, nada)).toEqual(lineaDeRegistro("/caja", foto));
      expect(Object.keys(lineaDeRegistro("/caja", foto, nada)).sort()).toEqual(["a_la_vez", "consultas", "evento", "identicas", "ms", "ruta", "total"]);
    });
  });
});

describe("opcionesDelEntorno", () => {
  it("en desarrollo, una línea por petición, para leerse; en producción, solo desde el umbral y como registro", () => {
    expect(opcionesDelEntorno({ entorno: "development" })).toEqual({ avisoDesde: 1, formato: "desarrollo", aLaVez: 0, hayAlgoQueHacer: true });
    expect(opcionesDelEntorno({ entorno: "production" })).toEqual({ avisoDesde: AVISO_DESDE_EN_PRODUCCION, formato: "registro", aLaVez: 0, hayAlgoQueHacer: true });
    expect(opcionesDelEntorno({})).toEqual({ avisoDesde: 30, formato: "registro", aLaVez: 0, hayAlgoQueHacer: true });
  });

  it("CONSULTAS_AVISO_DESDE cambia el umbral; 0 apaga la línea; lo que no es un entero se ignora", () => {
    expect(opcionesDelEntorno({ entorno: "production", avisoDesde: "45" }).avisoDesde).toBe(45);
    expect(opcionesDelEntorno({ entorno: "development", avisoDesde: " 20 " }).avisoDesde).toBe(20);
    expect(opcionesDelEntorno({ entorno: "production", avisoDesde: "0" }).avisoDesde).toBe(0);
    for (const raro of ["", "muchas", "-3", "2.5", "1e3"]) expect(opcionesDelEntorno({ entorno: "production", avisoDesde: raro }).avisoDesde, raro).toBe(30);
  });

  it("CONSULTAS_A_LA_VEZ enciende el tope; sin ella, en 0 o con algo que no es un entero, no hay tope", () => {
    expect(opcionesDelEntorno({ entorno: "production", aLaVez: "8" }).aLaVez).toBe(8);
    for (const apagado of [undefined, "0", "", "ocho", "-2", "6.5"]) expect(opcionesDelEntorno({ entorno: "production", aLaVez: apagado }).aLaVez, String(apagado)).toBe(0);
  });

  it("con la línea apagada y sin tope no queda nada que hacer; con cualquiera de los dos, sí", () => {
    expect(opcionesDelEntorno({ entorno: "production", avisoDesde: "0" }).hayAlgoQueHacer).toBe(false);
    expect(opcionesDelEntorno({ entorno: "production", avisoDesde: "0", aLaVez: "0" }).hayAlgoQueHacer).toBe(false);
    expect(opcionesDelEntorno({ entorno: "production", avisoDesde: "0", aLaVez: "8" }).hayAlgoQueHacer).toBe(true);
    expect(opcionesDelEntorno({ entorno: "production", avisoDesde: "30" }).hayAlgoQueHacer).toBe(true);
  });
});
