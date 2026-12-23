// Una base de mentira para contar cuántas consultas le hace una pantalla a la base y en cuántas rondas (ADR-0764).
// Solo la usan las pruebas `*-carga.test.ts`: corre el cargador DE VERDAD de la pantalla (los lectores de `lib/`, sin tocar)
// contra un cliente de Supabase falso que anota cada consulta y la responde con lo que la prueba le dio.
//
// POR QUÉ EXISTE. La base de producción tiene 2 núcleos y cada pantalla le manda decenas de consultas juntas
// (`docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`, H5). Una consulta de más no rompe nada a la vista:
// la pantalla sale igual, solo que más lenta para todos. Sin una prueba que las cuente, vuelven solas.
//
// QUÉ CUENTA.
//  · Una consulta = una petición a PostgREST: un `.from(tabla)…` o un `.rpc(función)` que alguien espera (`await`).
//    Una lectura por páginas (`leerTodas`) cuenta una por página pedida.
//  · Una ronda = las consultas que salen juntas. La base de mentira no responde ninguna hasta que el cargador se queda
//    esperando; entonces responde todas las pendientes a la vez. Lo que sale después es otra ronda: dependía de una respuesta.
//  · `cache()` de React se reemplaza por una memoria que dura una petición (`peticion`), como en el servidor de verdad:
//    dos lectores que comparten una lectura con `cache()` la piden una vez.
import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { vi } from "vitest";

/** Un paso de la consulta: `.eq("estado", "abierta")` → `{ metodo: "eq", args: ["estado", "abierta"] }`. */
type Paso = { metodo: string; args: unknown[] };

/** Lo que la prueba recibe para decidir qué responder cuando una misma tabla se lee de varias formas. */
export type ConsultaHecha = {
  /** La tabla o la función. */
  nombre: string;
  /** Los argumentos de la función (`rpc`), o `undefined` en una tabla. */
  args: Record<string, unknown> | undefined;
  /** El valor de un filtro `.eq(columna, valor)`, o `undefined` si la consulta no lo lleva. */
  eq(columna: string): unknown;
  /** El valor de cualquier filtro sobre una columna: `con("in", "estado")` → `["cerrada", "anulada"]`. */
  con(metodo: string, columna: string): unknown;
  /** ¿La consulta usó este paso (`"in"`, `"not"`, `"maybeSingle"`…)? */
  usa(metodo: string): boolean;
  /** Las columnas pedidas en `.select("…")`. */
  columnas: string;
};

type Falla = { error: { message: string; code?: string } };
/** Filas, un valor suelto (una función que devuelve un número o un json), una falla, o una función que decide mirando la consulta. */
export type Respuesta = unknown[] | Record<string, unknown> | string | number | boolean | null | Falla | ((c: ConsultaHecha) => unknown);

export type Respuestas = {
  /** Por nombre de tabla. Lo que no esté responde `[]`. */
  tablas?: Record<string, Respuesta>;
  /** Por nombre de función. Lo que no esté responde `[]`. */
  funciones?: Record<string, Respuesta>;
  /**
   * Lo guardado entre visitas (`unstable_cache`: el catálogo de `conCopiaPorVersion`). Sin esto está «caliente», que es lo normal:
   * cada parte guardada devuelve lo que la prueba puso en `tablas` y `funciones`, pero no cuenta como consulta ni espera una ronda
   * (no va a la base; solo se pregunta la versión). Con `true` está «fría»: se lee de verdad y cada página cuenta.
   */
  copiaFria?: boolean;
};

export type Medicion<T> = {
  resultado: T;
  /** Todas las consultas, en el orden en que salieron: `"cajas"`, `"rpc:fn_resumen_caja"`. */
  consultas: string[];
  /** Las mismas, por ronda. */
  rondas: string[][];
};

const FILAS_POR_PAGINA = 1000;
const esFalla = (v: unknown): v is Falla => typeof v === "object" && v !== null && !Array.isArray(v) && "error" in v && Object.keys(v).length === 1;

type Pendiente = { clave: string; responder: () => void };
type Nodo = { tiene: boolean; valor: unknown; hijos: Map<unknown, Nodo> };
const nodoVacio = (): Nodo => ({ tiene: false, valor: undefined, hijos: new Map() });

/** Marca lo que corre dentro de una copia guardada «caliente»: sus consultas responden al instante y no se anotan. */
const dentroDeUnaCopiaCaliente = new AsyncLocalStorage<true>();

/** La petición en curso: su memoria de `cache()` y lo que espera respuesta. Una sola a la vez (las pruebas de un archivo van en fila). */
let enCurso: { memoria: Map<unknown, Nodo>; pendientes: Pendiente[]; respuestas: Respuestas } | null = null;

/** El reemplazo de `cache()` de React: una respuesta por combinación de argumentos, mientras dura la petición. */
function cachePorPeticion<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  return (...args: A): R => {
    if (!enCurso) return fn(...args);
    let nodo: Nodo = enCurso.memoria.get(fn) ?? nodoVacio();
    enCurso.memoria.set(fn, nodo);
    for (const a of args) {
      const hijo: Nodo = nodo.hijos.get(a) ?? nodoVacio();
      nodo.hijos.set(a, hijo);
      nodo = hijo;
    }
    if (!nodo.tiene) {
      nodo.valor = fn(...args);
      nodo.tiene = true;
    }
    return nodo.valor as R;
  };
}

function responder(tipo: "tabla" | "rpc", nombre: string, args: Record<string, unknown> | undefined, pasos: Paso[], respuestas: Respuestas) {
  const dada = (tipo === "tabla" ? respuestas.tablas : respuestas.funciones)?.[nombre];
  const hecha: ConsultaHecha = {
    nombre,
    args,
    eq: (columna) => pasos.find((p) => p.metodo === "eq" && p.args[0] === columna)?.args[1],
    con: (metodo, columna) => pasos.find((p) => p.metodo === metodo && p.args[0] === columna)?.args[1],
    usa: (metodo) => pasos.some((p) => p.metodo === metodo),
    columnas: String(pasos.find((p) => p.metodo === "select")?.args[0] ?? ""),
  };
  let valor: unknown = typeof dada === "function" ? dada(hecha) : dada === undefined ? [] : dada;
  if (esFalla(valor)) return { data: null, error: valor.error, count: null, status: 500 };
  const opcionesDelSelect = pasos.find((p) => p.metodo === "select")?.args[1] as { count?: string; head?: boolean } | undefined;
  const total = Array.isArray(valor) ? valor.length : null;
  if (Array.isArray(valor)) {
    const limite = pasos.find((p) => p.metodo === "limit");
    if (limite) valor = (valor as unknown[]).slice(0, Number(limite.args[0]));
    const rango = pasos.find((p) => p.metodo === "range");
    if (rango) valor = (valor as unknown[]).slice(Number(rango.args[0]), Number(rango.args[1]) + 1);
    // PostgREST corta toda respuesta en 1.000 filas, sin error.
    valor = (valor as unknown[]).slice(0, FILAS_POR_PAGINA);
    if (hecha.usa("maybeSingle") || hecha.usa("single")) valor = (valor as unknown[])[0] ?? null;
  }
  if (opcionesDelSelect?.head) valor = null;
  return { data: valor, error: null, count: opcionesDelSelect?.count ? total : null, status: 200 };
}

/** Un constructor de consulta como el de supabase-js: cada paso se anota y devuelve el mismo constructor; al esperarlo, sale la consulta. */
function constructor(tipo: "tabla" | "rpc", nombre: string, args?: Record<string, unknown>): unknown {
  const pasos: Paso[] = [];
  let promesa: Promise<unknown> | null = null;
  const pedir = () => {
    if (promesa) return promesa;
    const peticion = enCurso;
    if (!peticion) throw new Error(`La base de mentira recibió «${nombre}» fuera de una petición: corre el cargador dentro de peticion(…).`);
    if (dentroDeUnaCopiaCaliente.getStore()) {
      promesa = Promise.resolve(responder(tipo, nombre, args, pasos, peticion.respuestas));
      return promesa;
    }
    promesa = new Promise((resolver) => {
      peticion.pendientes.push({ clave: tipo === "rpc" ? `rpc:${nombre}` : nombre, responder: () => resolver(responder(tipo, nombre, args, pasos, peticion.respuestas)) });
    });
    return promesa;
  };
  const proxy: unknown = new Proxy(function () {}, {
    get(_objetivo, propiedad) {
      if (propiedad === "then") return (bien: (v: unknown) => unknown, mal?: (e: unknown) => unknown) => pedir().then(bien, mal);
      if (propiedad === "catch") return (mal: (e: unknown) => unknown) => pedir().catch(mal);
      if (propiedad === "finally") return (fin: () => void) => pedir().finally(fin);
      if (typeof propiedad !== "string") return undefined;
      return (...argsDelPaso: unknown[]) => {
        pasos.push({ metodo: propiedad, args: argsDelPaso });
        return proxy;
      };
    },
  });
  return proxy;
}

/** El cliente de Supabase de mentira. Lo devuelve `createClient()` dentro de las pruebas que llaman a `prepararCargador`. */
function clienteDeMentira() {
  return {
    from: (tabla: string) => constructor("tabla", tabla),
    rpc: (funcion: string, args?: Record<string, unknown>) => constructor("rpc", funcion, args),
    auth: {
      getSession: async () => ({ data: { session: { access_token: "ficha-de-mentira" } }, error: null }),
      getClaims: async () => ({ data: { claims: { sub: "cuenta-de-mentira" } }, error: null }),
    },
  };
}

const asentar = () => new Promise<void>((listo) => setImmediate(listo));

/**
 * Corre `cargar` como UNA petición del servidor y cuenta lo que le pidió a la base.
 * La base de mentira responde por rondas: deja que el cargador avance hasta que todo lo que queda es esperar, y recién ahí
 * contesta las consultas pendientes, todas juntas.
 */
export async function peticion<T>(respuestas: Respuestas, cargar: () => Promise<T>): Promise<Medicion<T>> {
  if (enCurso) throw new Error("Ya hay una petición de mentira en curso: las mediciones van una por una.");
  const esta = { memoria: new Map<unknown, Nodo>(), pendientes: [] as Pendiente[], respuestas };
  enCurso = esta;
  const rondas: string[][] = [];
  try {
    let termino = false;
    let resultado: T | undefined;
    let falla: unknown;
    cargar().then(
      (r) => {
        termino = true;
        resultado = r;
      },
      (e: unknown) => {
        termino = true;
        falla = e ?? new Error("la carga falló sin decir por qué");
      },
    );
    for (let vueltasSinNada = 0; !termino; ) {
      await asentar();
      if (termino) break;
      if (esta.pendientes.length === 0) {
        if (++vueltasSinNada > 200) throw new Error("El cargador no termina y no espera ninguna consulta de la base de mentira.");
        continue;
      }
      vueltasSinNada = 0;
      const ronda = esta.pendientes;
      esta.pendientes = [];
      rondas.push(ronda.map((p) => p.clave));
      for (const p of ronda) p.responder();
    }
    if (falla !== undefined) throw falla;
    return { resultado: resultado as T, consultas: rondas.flat(), rondas };
  } finally {
    enCurso = null;
  }
}

/** Cuántas veces sale cada consulta: `{ cajas: 3, "rpc:fn_nombres_personas": 2 }`. */
export function conteo(consultas: readonly string[]): Record<string, number> {
  const veces: Record<string, number> = {};
  for (const c of [...consultas].sort()) veces[c] = (veces[c] ?? 0) + 1;
  return veces;
}

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_WEB = path.resolve(AQUI, "..");

function archivoDe(ruta: string): string | null {
  for (const candidato of [ruta, `${ruta}.ts`, `${ruta}.tsx`, path.join(ruta, "index.ts"), path.join(ruta, "index.tsx")]) {
    if (existsSync(candidato) && statSync(candidato).isFile()) return candidato;
  }
  return null;
}

/** Todos los módulos `@/…` a los que llega `entrada` siguiendo sus importaciones (también las relativas). */
function aliasAlcanzables(entrada: string): Map<string, string> {
  const alias = new Map<string, string>();
  const vistos = new Set<string>();
  const cola = [entrada];
  while (cola.length > 0) {
    const archivo = cola.pop()!;
    if (vistos.has(archivo)) continue;
    vistos.add(archivo);
    const texto = readFileSync(archivo, "utf8");
    for (const [, especificador] of texto.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["']((?:@\/|\.\.?\/)[^"']+)["']/g)) {
      const destino = archivoDe(especificador.startsWith("@/") ? path.join(RAIZ_WEB, especificador.slice(2)) : path.resolve(path.dirname(archivo), especificador));
      if (!destino) continue;
      if (especificador.startsWith("@/")) alias.set(especificador, destino);
      cola.push(destino);
    }
  }
  return alias;
}

/**
 * Deja listo un cargador para medirlo y lo importa. Hace tres cosas que cada prueba de `apps/web` hace a mano:
 *  · apunta cada `@/…` al archivo de verdad (vitest no conoce ese alias y no hay `vitest.config.ts`: cambiaría qué pruebas ve Knip);
 *  · cambia `createClient()` por el cliente de mentira, y `cache()` de React por la memoria de la petición;
 *  · apaga lo de Next que no existe fuera de una petición (`cookies`, `redirect`, la copia guardada entre visitas).
 * `entrada` es la ruta del cargador desde `apps/web` (`"lib/caja-carga.ts"`).
 */
export async function prepararCargador<M>(entrada: string): Promise<M> {
  const archivo = path.join(RAIZ_WEB, entrada);
  vi.doMock("server-only", () => ({}));
  vi.doMock("react", async (original) => ({ ...(await original<Record<string, unknown>>()), cache: cachePorPeticion }));
  vi.doMock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, getAll: () => [] }), headers: async () => new Headers() }));
  vi.doMock("next/navigation", () => ({
    redirect: (a: string) => {
      throw new Error(`REDIRECT ${a}`);
    },
    notFound: () => {
      throw new Error("NOT_FOUND");
    },
    unstable_rethrow: () => {},
  }));
  // Lo guardado entre visitas (`unstable_cache`): «caliente» responde sin contar ni esperar; «fría» lee de verdad (`copiaFria`).
  vi.doMock("next/cache", () => ({
    unstable_cache: (leer: () => unknown) => () => (enCurso?.respuestas.copiaFria ? leer() : dentroDeUnaCopiaCaliente.run(true, leer)),
  }));
  vi.doMock("@supabase/supabase-js", async (original) => ({ ...(await original<Record<string, unknown>>()), createClient: clienteDeMentira }));
  for (const [especificador, destino] of aliasAlcanzables(archivo)) {
    if (especificador === "@/lib/supabase/server" || especificador === "@/lib/persona-actual") continue;
    vi.doMock(especificador, () => import(/* @vite-ignore */ destino));
  }
  // Por el alias y por su archivo: algunos lectores lo importan con ruta relativa (`./supabase/server`) y ese camino no pasa por el alias.
  // `fetchDeLaPeticion` (ADR-0767) es el contador de consultas de la petición, que la copia por versión le pasa a su cliente: aquí no
  // hay petición que contar, así que no hay ninguno, como cuando el contador está apagado.
  const clienteDelServidor = () => ({ createClient: async () => clienteDeMentira(), fetchDeLaPeticion: async () => undefined });
  vi.doMock("@/lib/supabase/server", clienteDelServidor);
  vi.doMock(path.join(RAIZ_WEB, "lib/supabase/server.ts"), clienteDelServidor);
  // La puerta (`requirePersonaActualV2`) ya la pasó la página antes de llamar a su cargador, y va con `cache()`: dentro del cargador no
  // le cuesta ninguna consulta. Los vocabularios guardados (ADR-0765) la esperan antes de tocar su copia: aquí responde sin preguntar,
  // como en la pantalla de verdad. Lo demás de ese archivo queda como es.
  const personaActual = path.join(RAIZ_WEB, "lib/persona-actual.ts");
  vi.doMock(personaActual, async (original) => ({ ...(await original<Record<string, unknown>>()), requirePersonaActualV2: async () => ({}) }));
  // Por el alias llega al mismo archivo, ya con la puerta pasada (vitest no conoce `@/`: no puede buscar el original por ese nombre).
  vi.doMock("@/lib/persona-actual", () => import(/* @vite-ignore */ personaActual));
  return (await import(/* @vite-ignore */ archivo)) as M;
}
