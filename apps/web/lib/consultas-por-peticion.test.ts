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
    expect(m.foto()).toEqual({ total: 5, porNombre: { cajas: 3, fn_mi_sesion: 1, ubicaciones: 1 }, identicas: 0, aLaVez: 5, ms: null });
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
    expect(m.foto()).toEqual({ total: 1, porNombre: { cajas: 1 }, identicas: 0, aLaVez: 1, ms: 30 });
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
    const señal = new AbortController().signal;
    leer(m, "cajas?id=eq.1", { signal: señal });
    leer(m, "cajas?id=eq.1", { signal: señal });
    expect(m.foto()).toMatchObject({ total: 2, identicas: 0 });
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
  const foto: FotoDeConsultas = { total: 38, porNombre: { cajas: 5, fn_nombres_personas: 5, fn_gastos_de_caja: 2, ubicaciones: 1, fn_mi_sesion: 1 }, identicas: 3, aLaVez: 14, ms: 412 };

  it("en desarrollo: la pantalla, el total y las repetidas", () => {
    expect(lineaDeDesarrollo("/caja?cerrar=1", foto)).toBe(
      "consultas /caja: 38 a la base (14 a la vez, 412 ms); repetidas: cajas ×5, fn_nombres_personas ×5, fn_gastos_de_caja ×2; idénticas que no viajaron: 3",
    );
    expect(lineaDeDesarrollo("/sin-acceso", { total: 1, porNombre: { fn_mi_sesion: 1 }, identicas: 0, aLaVez: 1, ms: null })).toBe("consultas /sin-acceso: 1 a la base (1 a la vez)");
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
});

describe("opcionesDelEntorno", () => {
  it("en desarrollo, una línea por petición, para leerse; en producción, solo desde el umbral y como registro", () => {
    expect(opcionesDelEntorno({ entorno: "development" })).toEqual({ avisoDesde: 1, formato: "desarrollo" });
    expect(opcionesDelEntorno({ entorno: "production" })).toEqual({ avisoDesde: AVISO_DESDE_EN_PRODUCCION, formato: "registro" });
    expect(opcionesDelEntorno({})).toEqual({ avisoDesde: 30, formato: "registro" });
  });

  it("CONSULTAS_AVISO_DESDE cambia el umbral; 0 apaga la cuenta; lo que no es un entero se ignora", () => {
    expect(opcionesDelEntorno({ entorno: "production", avisoDesde: "45" }).avisoDesde).toBe(45);
    expect(opcionesDelEntorno({ entorno: "development", avisoDesde: " 20 " }).avisoDesde).toBe(20);
    expect(opcionesDelEntorno({ entorno: "production", avisoDesde: "0" }).avisoDesde).toBe(0);
    for (const raro of ["", "muchas", "-3", "2.5", "1e3"]) expect(opcionesDelEntorno({ entorno: "production", avisoDesde: raro }).avisoDesde, raro).toBe(30);
  });
});
