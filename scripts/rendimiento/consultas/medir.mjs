/**
 * El proceso que mide (ADR-0767). Lo lanza `scripts/rendimiento/consultas.mjs`; no se corre a mano.
 *
 * Recibe por la entrada estándar la lista de pantallas (`[{ clave, ruta, archivos, props }]`), arma cada una como la arma Next —sus
 * layouts intermedios y su página, en la misma petición— contra la base de mentira, y escribe por la salida un JSON con lo que
 * CONTÓ EL CONTADOR de la web (`lib/consultas-por-peticion.ts`): la línea `consultas_por_peticion` que deja cada petición.
 *
 * Cada pantalla se mide dos veces seguidas: con la copia del catálogo vacía (la primera visita después de que alguien cambió un
 * producto) y con la copia ya guardada (casi todas las visitas).
 */
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { WEB } from "../comun.mjs";
import { cargados, instalarCargador } from "./cargador.mjs";
import { crearBase } from "./base.mjs";
import { cerrar, copia, dentroDe, nuevaPeticion, peticionEnCurso } from "./peticion.mjs";
import { recorrer } from "./recorrer.mjs";
import { AHORA, COOKIES, armarEscenario } from "./escenario.mjs";

// El reloj queda quieto: una pantalla que consulta distinto según el día o la hora daría un número distinto cada vez.
const FechaDeVerdad = Date;
globalThis.Date = class extends FechaDeVerdad {
  constructor(...argumentos) {
    if (argumentos.length === 0) super(AHORA);
    else super(...argumentos);
  }
  static now() {
    return AHORA;
  }
};

const ELEMENTO = Symbol.for("react.transitional.element");
const elemento = (type, props) => ({ $$typeof: ELEMENTO, type, key: null, props });

async function leerEntrada() {
  let texto = "";
  for await (const trozo of process.stdin) texto += trozo;
  return JSON.parse(texto);
}

/** La pantalla entera, de afuera hacia adentro: cada layout envuelve al siguiente y el último archivo es la página. */
async function arbolDe(pantalla) {
  const componentes = [];
  for (const archivo of pantalla.archivos) {
    const ruta = archivo.startsWith("/") ? archivo : join(WEB, archivo);
    const modulo = await import(pathToFileURL(ruta).href);
    if (typeof modulo.default !== "function") throw new Error(`${archivo} no exporta un componente por defecto`);
    componentes.push(modulo.default);
  }
  const props = { params: Promise.resolve(pantalla.props?.params ?? {}), searchParams: Promise.resolve(pantalla.props?.searchParams ?? {}) };
  let arbol = elemento(componentes.at(-1), props);
  for (const layout of componentes.slice(0, -1).reverse()) arbol = elemento(layout, { children: arbol, params: props.params });
  return arbol;
}

// La base y la consola son de cada petición (van con su contexto): lo que una pantalla dejó corriendo al fallar no le escribe ni le
// consulta a la siguiente.
globalThis.fetch = (entrada, init) => {
  const peticion = peticionEnCurso();
  if (!peticion) throw new Error("Se llamó a fetch fuera de la petición de una pantalla.");
  return peticion.base.fetch(entrada, init);
};
const primeraLinea = (argumentos) => argumentos.map(String).join(" ").split("\n")[0].slice(0, 200);
console.info = (...a) => void peticionEnCurso()?.lineas.push(a.map(String).join(" "));
console.log = console.info;
// Lo que la pantalla avisa cuando una lectura secundaria no le sirve vacía: se guarda la primera línea, para `--ver`.
console.warn = (...a) => void peticionEnCurso()?.avisos.push(primeraLinea(a));
console.error = console.warn;
// Una promesa que falla sin que nadie la espere no tumba la medida de las demás pantallas: se anota y se dice al final.
const sueltas = [];
process.on("unhandledRejection", (motivo) => void sueltas.push(primeraLinea([motivo instanceof Error ? motivo.message : motivo])));

async function medirUnaVez(pantalla, escenario) {
  const base = crearBase(escenario);
  const peticion = nuevaPeticion({ cookies: COOKIES, encabezados: { "x-cayla-ruta": pantalla.ruta }, base });
  let error = null;
  try {
    await dentroDe(peticion, async () => recorrer(await arbolDe(pantalla)));
  } catch (e) {
    error = e instanceof Error ? `${e.message}${process.env.CONSULTAS_PILA ? `\n${e.stack}` : ""}` : String(e);
  } finally {
    await cerrar(peticion);
  }

  const deLaWeb = peticion.lineas.flatMap((l) => {
    try {
      const linea = JSON.parse(l);
      return linea && linea.evento === "consultas_por_peticion" ? [linea] : [];
    } catch {
      return []; // una línea de la pantalla que no es JSON
    }
  });
  if (!error && deLaWeb.length !== 1) error = `Se esperaba UNA línea consultas_por_peticion y hubo ${deLaWeb.length}: ¿el contador de lib/consultas-por-peticion.ts sigue conectado en lib/supabase/server.ts?`;
  const linea = deLaWeb[0] ?? { total: 0, identicas: 0, a_la_vez: 0, consultas: {} };
  return {
    total: linea.total,
    identicas: linea.identicas,
    aLaVez: linea.a_la_vez,
    consultas: linea.consultas,
    ruta: linea.ruta ?? null,
    // Lo que de verdad le llegó a la base de mentira (aquí nadie junta las idénticas): tiene que cuadrar con lo que dice el contador.
    recibidas: base.recibidas.length,
    ...(peticion.avisos.length ? { avisos: [...new Set(peticion.avisos)] } : {}),
    ...(base.sinForma.size ? { sinForma: [...base.sinForma].sort() } : {}),
    ...(error ? { error } : {}),
  };
}

async function main() {
  const { pantallas } = await leerEntrada();
  const inicio = performance.now();
  instalarCargador();
  // Las claves de módulo salen de la web: un módulo nuevo entra solo al escenario (el líder los ve todos).
  const { CLAVES_MODULO } = await import(pathToFileURL(join(WEB, "lib", "modulos.ts")).href);
  const escenario = armarEscenario({ modulos: CLAVES_MODULO });

  const medidas = {};
  for (const pantalla of pantallas) {
    copia.vaciar();
    const fria = await medirUnaVez(pantalla, escenario);
    const tibia = fria.error ? fria : await medirUnaVez(pantalla, escenario);
    medidas[pantalla.clave] = { fria, tibia };
  }
  // Se espera a que la salida termine de escribirse antes de cerrar el proceso (por un tubo no siempre es inmediato).
  const salida = JSON.stringify({ medidas, archivos: cargados.size, ms: Math.round(performance.now() - inicio), ...(sueltas.length ? { sueltas: [...new Set(sueltas)] } : {}) });
  await new Promise((listo) => process.stdout.write(salida, listo));
}

main().then(
  () => process.exit(0),
  (e) => {
    process.stderr.write(`${e?.stack ?? e}\n`);
    process.exit(1);
  },
);
