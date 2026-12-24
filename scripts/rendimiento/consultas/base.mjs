/**
 * La base de mentira con que se miden las pantallas (ADR-0767): un `fetch` que responde como PostgREST y como Auth, con datos fijos.
 *
 * Las peticiones que recibe son las DE VERDAD: las arma `supabase-js` desde el código de cada pantalla. Aquí solo se decide qué
 * responder:
 *   · una tabla responde las filas que el escenario le dio (o ninguna), con los filtros simples aplicados (`eq`, `neq`, `in`, `is`,
 *     `gt`/`gte`/`lt`/`lte`), el `limit` y el `offset`. Lo que no entiende de un filtro lo deja pasar.
 *   · una función responde lo que el escenario diga; si no dice nada, una lista vacía si su migración dice que devuelve filas, y
 *     `null` si devuelve un valor. Así la pantalla recibe la forma que recibiría de PostgREST con la tienda vacía.
 *   · Auth responde que la sesión es buena.
 * Cualquier otra dirección lanza: una pantalla que llama a otro servicio mientras se arma tiene que saberse.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { RAIZ } from "../comun.mjs";

/**
 * Qué devuelve cada función de la base, leído de las migraciones (`supabase/migrations/`): `lista` si devuelve filas
 * (`returns table (…)` o `returns setof …`) y `valor` si devuelve una sola cosa (un número, un texto, un jsonb). Vale la última
 * definición de cada nombre. Se leen las migraciones y no los tipos generados (`packages/database/src/types.ts`) porque esos van
 * atrás: una función nueva llega al repo con su migración, en el mismo PR que la pantalla que la llama.
 */
export function formasDeLasFunciones(carpeta = join(RAIZ, "supabase", "migrations")) {
  const formas = new Map();
  // Solo las migraciones (empiezan por su versión): los `pegar-en-produccion-…` y `verificar-…` repiten trozos de otras.
  const archivos = readdirSync(carpeta).filter((nombre) => /^\d.*\.sql$/.test(nombre)).sort();
  for (const archivo of archivos) {
    for (const [nombre, forma] of formasDeUnSql(readFileSync(join(carpeta, archivo), "utf8"))) formas.set(nombre, forma);
  }
  return formas;
}

const CREA_FUNCION = /create\s+(?:or\s+replace\s+)?function\s+(?:retail\.)?"?([a-z_][a-z0-9_]*)"?\s*\(/gi;

/** Las funciones que define un SQL, en orden: `[nombre, "lista" | "valor"]`. Pura (su prueba le pasa SQL de ejemplo). */
export function formasDeUnSql(sql) {
  const limpio = sql.replace(/--[^\n]*/g, ""); // un comentario que diga «create function x(» no es una función
  const encontradas = [];
  for (const m of limpio.matchAll(CREA_FUNCION)) {
    // Del paréntesis que abre los argumentos al que los cierra (un `default now()` o un `numeric(10,2)` abren los suyos).
    let i = m.index + m[0].length;
    for (let hondura = 1; i < limpio.length && hondura > 0; i++) {
      const c = limpio[i];
      if (c === "(") hondura++;
      else if (c === ")") hondura--;
      else if (c === "'") i = limpio.indexOf("'", i + 1) === -1 ? limpio.length : limpio.indexOf("'", i + 1);
    }
    const devuelve = /^\s*returns\s+(setof|table)?/i.exec(limpio.slice(i, i + 200));
    if (devuelve) encontradas.push([m[1].toLowerCase(), devuelve[1] ? "lista" : "valor"]);
  }
  return encontradas;
}

const json = (cuerpo, estado = 200, encabezados = {}) =>
  new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), { status: estado, headers: { "content-type": "application/json", ...encabezados } });

const SIN_FILAS = (n) => ({ code: "PGRST116", details: `The result contains ${n} rows`, hint: null, message: "Cannot coerce the result to a single JSON object" });

/** Los parámetros de PostgREST que no son filtros de columna. */
const NO_SON_FILTROS = new Set(["select", "order", "limit", "offset", "on_conflict", "columns", "and", "or", "not.and", "not.or"]);

const comoTexto = (valor) => (valor === null || valor === undefined ? null : String(valor));
const sinComillas = (texto) => (texto.startsWith('"') && texto.endsWith('"') ? texto.slice(1, -1) : texto);

/** ¿La fila pasa este filtro? Lo que no se entiende, pasa (como si el filtro no estuviera). */
function pasa(fila, columna, condicion) {
  if (!(columna in fila)) return true; // una columna de una tabla embebida, o una que el escenario no trae
  const valor = fila[columna];
  const [operador, ...resto] = condicion.split(".");
  const dato = resto.join(".");
  switch (operador) {
    case "eq":
      return comoTexto(valor) === sinComillas(dato);
    case "neq":
      return comoTexto(valor) !== sinComillas(dato);
    case "in":
      return dato.slice(1, -1).split(",").map(sinComillas).includes(comoTexto(valor));
    case "is":
      return dato === "null" ? valor === null || valor === undefined : dato === "true" ? valor === true : dato === "false" ? valor === false : true;
    case "not":
      return resto[0] === "is" && resto[1] === "null" ? valor !== null && valor !== undefined : true;
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      if (valor === null || valor === undefined) return false;
      // Números como números; lo demás (fechas ISO, textos) como texto, que en una fecha ISO ordena igual que el tiempo.
      const [a, b] = typeof valor === "number" ? [valor, Number(dato)] : [String(valor), sinComillas(dato)];
      return operador === "gt" ? a > b : operador === "gte" ? a >= b : operador === "lt" ? a < b : a <= b;
    }
    default:
      return true;
  }
}

function recortar(filas, parametros) {
  const desde = Number(parametros.get("offset") ?? 0) || 0;
  const cuantas = parametros.has("limit") ? Number(parametros.get("limit")) : null;
  return cuantas === null ? filas.slice(desde) : filas.slice(desde, desde + cuantas);
}

/** Las formas, leídas la primera vez que hacen falta (son 21 MB de migraciones) y una sola vez por proceso. */
let formasLeidas = null;
const formasDeLaBase = () => (formasLeidas ??= formasDeLasFunciones());

/**
 * Arma la base de mentira de un escenario: `{ tablas: { cajas: [fila…] }, funciones: { fn_x: valor | (argumentos) => valor } }`.
 * Devuelve su `fetch` y la lista de lo que recibió, para cotejarla con lo que dice el contador. `formas`: de dónde sale qué devuelve
 * una función que el escenario no responde (de fábrica, de las migraciones).
 */
export function crearBase(escenario, formas = formasDeLaBase) {
  const recibidas = [];
  /** Funciones sin respuesta en el escenario y que ninguna migración define: si la pantalla falla, casi seguro es por una de estas. */
  const sinForma = new Set();

  async function fetchDeLaBase(entrada, init = {}) {
    const direccion = new URL(typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : entrada.url);
    const metodo = (init.method ?? "GET").toUpperCase();
    const camino = direccion.pathname;

    if (camino.startsWith("/auth/v1/")) return json(camino === "/auth/v1/user" ? escenario.cuenta : {});
    if (camino.startsWith("/storage/v1/")) return json({});
    if (!camino.startsWith("/rest/v1/")) throw new Error(`La pantalla llamó a ${direccion.origin}${camino} mientras se armaba: eso no es la base.`);

    const recurso = camino.slice("/rest/v1/".length);
    const acepta = new Headers(init.headers).get("accept") ?? "";
    const unaSola = acepta.includes("vnd.pgrst.object");
    const parametros = direccion.searchParams;
    recibidas.push({ metodo, recurso });

    if (recurso.startsWith("rpc/")) {
      const nombre = recurso.slice(4);
      const argumentos = metodo === "POST" && typeof init.body === "string" && init.body ? JSON.parse(init.body) : Object.fromEntries(parametros);
      let valor;
      if (nombre in escenario.funciones) {
        const respuesta = escenario.funciones[nombre];
        valor = typeof respuesta === "function" ? respuesta(argumentos ?? {}) : respuesta;
      } else {
        const forma = formas().get(nombre);
        if (!forma) sinForma.add(nombre);
        valor = forma === "lista" ? [] : null;
      }
      if (Array.isArray(valor)) {
        const filas = recortar(valor, parametros);
        if (!unaSola) return json(filas);
        return filas.length === 1 ? json(filas[0]) : json(SIN_FILAS(filas.length), 406);
      }
      return json(valor);
    }

    if (metodo !== "GET" && metodo !== "HEAD") return json(unaSola ? {} : [], metodo === "POST" ? 201 : 200); // una pantalla no escribe al armarse; si lo hace, que no se caiga por esto
    let filas = escenario.tablas[recurso] ?? [];
    for (const [columna, condicion] of parametros) if (!NO_SON_FILTROS.has(columna)) filas = filas.filter((fila) => pasa(fila, columna, condicion));
    const total = filas.length;
    filas = recortar(filas, parametros);
    const rango = { "content-range": total === 0 ? `*/${total}` : `0-${filas.length - 1}/${total}` };
    if (metodo === "HEAD") return new Response(null, { status: 200, headers: rango });
    if (unaSola) return filas.length === 1 ? json(filas[0]) : json(SIN_FILAS(filas.length), 406);
    return json(filas, 200, rango);
  }

  return { fetch: fetchDeLaBase, recibidas, sinForma };
}
