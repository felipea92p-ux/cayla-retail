/* ====================================================================
   consultas-por-peticion · cuántas consultas le hace a la base cada petición del servidor, y cuáles (ADR-0767)

   EL PROBLEMA. Cada pantalla del ERP le hace decenas de consultas a una base de 2 núcleos (medido el 2026-12-22: Inicio ~42, Caja ~38,
   Vender ~35) y nada lo contaba: el número salió de leer el código a mano. Sin contarlas, una pantalla pasa de 30 a 40 y nadie lo ve.

   QUÉ HACE. `crearMedicion()` devuelve un `fetch` para el cliente de Supabase del servidor (`lib/supabase/server.ts`). Por cada petición
   a PostgREST anota su NOMBRE (la tabla o la función), cuántas van, cuántas hubo en vuelo a la vez y cuánto duró el tramo. Con eso se
   arma una línea: en desarrollo, una por petición («cajas ×5» se ve al instante); en producción, solo si la petición pasa de un umbral.

   QUÉ NO LLEVA (ADR-0424). Solo nombres de tabla o de función, cuentas y milisegundos. Nunca los argumentos, los filtros, un id, un
   DNI ni una búsqueda: de la dirección se toma el tramo que nombra la tabla y se descarta todo lo que va detrás del «?».

   QUÉ NO CAMBIA. La consulta sale igual: mismo `fetch`, mismos argumentos, la misma promesa de vuelta. No se espera nada nuevo ni se
   lee el cuerpo de ninguna respuesta. Si contar falla, la consulta sigue.

   EL TOPE (apagado de fábrica). Una petición que lanza 40 consultas juntas ocupa para ella todas las conexiones de una base de 2
   núcleos. Con `aLaVez: 8`, de esa petición viajan como mucho 8 a la vez y las demás esperan su turno en fila, en el orden en que se
   pidieron. Sin tope (`0`, lo de fábrica) no hay fila ni nada distinto de lo de arriba. No está medido que gane: se enciende con una
   variable de entorno para medirlo (ADR-0767, «El experimento»).

   LAS LECTURAS QUE LA BASE RECHAZA POR OCUPADA (ADR-0786). La fila que las vuelve a pedir vive DEBAJO de este contador
   (`lectura-ocupada.ts`; el servidor se la pasa como `fetch`): aquí una lectura que se reintentó tres veces es UNA consulta de la
   pantalla, no cuatro. El presupuesto por pantalla (`scripts/rendimiento/consultas.json`) cuenta lo que la pantalla pide, no cuántas
   veces hubo que insistir. Lo que pasó en esa fila sale aparte en la línea, y solo si pasó algo.

   Lógica pura: no importa Next. Lo de Next (a qué petición pertenece cada consulta y cuándo se escribe la línea) vive en
   `consultas-por-peticion-servidor.ts`.
   ==================================================================== */

import type { FotoDeLaFila } from "./lectura-ocupada";

/** El nombre de la línea en el registro del servidor: `vercel logs --query consultas_por_peticion`. */
export const EVENTO_CONSULTAS = "consultas_por_peticion";

/** En producción, una petición deja su línea cuando llega a esta cantidad de consultas (se cambia con `CONSULTAS_AVISO_DESDE`). Es la
 *  misma vara del informe del 2026-12-22: «30 o más peticiones del servidor en el mismo segundo». */
export const AVISO_DESDE_EN_PRODUCCION = 30;

const TRAMO_DE_LA_BASE = "/rest/v1/";
const NOMBRE_LIMPIO = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * El nombre con que se cuenta una petición a PostgREST, o `null` si la dirección no es de la base (Auth, Storage): esas ni se cuentan
 * ni se tocan.
 *   `…/rest/v1/cajas?select=…&id=eq.…`  →  `cajas`          (leer una tabla)
 *   `…/rest/v1/rpc/fn_mi_sesion`         →  `fn_mi_sesion`   (una función, con el verbo que sea)
 *   `PATCH …/rest/v1/cajas?id=eq.…`      →  `PATCH cajas`    (escribir en una tabla)
 * Un tramo que no parece un nombre (algo raro en la dirección) se cuenta como `?`: nunca se copia texto libre a la línea.
 */
export function nombreDeLaConsulta(url: string, metodo: string): string | null {
  const inicio = url.indexOf(TRAMO_DE_LA_BASE);
  if (inicio === -1) return null;
  const desde = inicio + TRAMO_DE_LA_BASE.length;
  const corte = url.indexOf("?", desde);
  const camino = corte === -1 ? url.slice(desde) : url.slice(desde, corte);
  if (camino.startsWith("rpc/")) {
    const funcion = camino.slice(4);
    return NOMBRE_LIMPIO.test(funcion) ? funcion : "?";
  }
  const tabla = NOMBRE_LIMPIO.test(camino) ? camino : "?";
  return metodo === "GET" ? tabla : `${metodo} ${tabla}`;
}

/** Lo contado de una petición. */
export type FotoDeConsultas = {
  /** Las consultas que viajaron a la base. */
  total: number;
  /** Cuántas veces viajó cada una, por nombre, de la que más a la que menos. */
  porNombre: Record<string, number>;
  /**
   * Lecturas IDÉNTICAS a otra de la misma petición (misma dirección, mismos encabezados) que no viajaron: mientras arma una pantalla,
   * Next responde la segunda con lo que trajo la primera (`next/dist/server/lib/dedupe-fetch.js`). No le cuestan nada a la base, pero
   * dicen que el código pidió dos veces lo mismo. En una ruta `/api` o en una acción Next no las junta: ahí viajan y se cuentan.
   */
  identicas: number;
  /** El máximo de consultas en vuelo en el mismo instante. */
  aLaVez: number;
  /** Milisegundos desde que se pidió la primera hasta que volvió la última. `null` sin consultas o con alguna todavía pendiente. */
  ms: number | null;
  /** El tope de consultas a la vez con que corrió esta petición. `0`: sin tope. */
  tope: number;
  /** Con tope: cuántas consultas tuvieron que esperar su turno, y cuántos milisegundos esperaron entre todas. */
  esperaron: number;
  msEnEspera: number;
};

export type OpcionesDeMedicion = {
  /** El `fetch` de verdad. Sin él, el global en el momento de CADA consulta, igual que hace supabase-js: Next lo cambia por el suyo al
   *  arrancar, y guardarlo antes de tiempo se saltaría su caché. */
  fetch?: typeof fetch;
  /** El reloj, en milisegundos. En el servidor, `performance.now()`; en la prueba, uno que se mueve a mano. */
  reloj?: () => number;
  /** ¿Next está juntando ahora las lecturas idénticas? Solo mientras arma una pantalla. Sin esto, todas cuentan. */
  juntaIdenticas?: () => boolean;
  /** Se llama después de anotar cada consulta que viaja, con el total hasta ahí. Lo usa el servidor para programar la línea. */
  alContar?: (total: number) => void;
  /** Cuántas consultas de esta petición pueden viajar a la vez. `0`, nada o algo que no es un entero positivo: sin tope. */
  aLaVez?: number;
};

export type Medicion = {
  /** El `fetch` que se le da al cliente de Supabase. */
  fetch: typeof fetch;
  /** Lo contado hasta ahora. */
  foto(): FotoDeConsultas;
};

function direccionDe(entrada: RequestInfo | URL): string {
  if (typeof entrada === "string") return entrada;
  return entrada instanceof URL ? entrada.href : entrada.url;
}

function metodoDe(entrada: RequestInfo | URL, init: RequestInit | undefined): string {
  const deLaEntrada = typeof entrada === "object" && "method" in entrada ? entrada.method : undefined;
  return (init?.method ?? deLaEntrada ?? "GET").toUpperCase();
}

/** Lo que se sabe de una consulta anotada mientras está pendiente. */
type Anotada = {
  /** Sale hacia la base (ahora mismo o cuando le toca su turno). */
  salir(): void;
  /** Terminó: volvió con respuesta o con error, o se canceló antes de salir. */
  terminar(): void;
};

/** Una medición nueva: una por petición del servidor. */
export function crearMedicion(opciones: OpcionesDeMedicion = {}): Medicion {
  const reloj = opciones.reloj ?? (() => performance.now());
  const tope = typeof opciones.aLaVez === "number" && Number.isInteger(opciones.aLaVez) && opciones.aLaVez > 0 ? opciones.aLaVez : 0;
  const porNombre = new Map<string, number>();
  const leidas = new Set<string>();
  let total = 0;
  let identicas = 0;
  let pendientes = 0;
  let enVuelo = 0;
  let aLaVez = 0;
  let sePidioLaPrimera: number | null = null;
  let volvioLaUltima = 0;
  // El tope: los turnos tomados y la fila de las que esperan uno, en el orden en que se pidieron.
  let turnosTomados = 0;
  const fila: (() => void)[] = [];
  let esperaron = 0;
  let msEnEspera = 0;

  /**
   * Anota una consulta que se acaba de pedir. Devuelve `null` si no hay nada que anotar: la dirección no es de la base, o es una
   * lectura idéntica a otra que Next va a responder sin viajar.
   */
  function anotar(entrada: RequestInfo | URL, init: RequestInit | undefined): Anotada | null {
    const url = direccionDe(entrada);
    const metodo = metodoDe(entrada, init);
    const nombre = nombreDeLaConsulta(url, metodo);
    if (nombre === null) return null;

    // Next solo junta lecturas (GET y HEAD) sin señal propia, y las distingue por dirección y encabezados: la misma regla aquí.
    if ((metodo === "GET" || metodo === "HEAD") && !init?.signal) {
      const clave = `${metodo} ${url}\n${JSON.stringify([...new Headers(init?.headers)])}`;
      if (leidas.has(clave)) {
        if (opciones.juntaIdenticas?.()) {
          identicas += 1;
          return null;
        }
      } else {
        leidas.add(clave);
      }
    }

    total += 1;
    porNombre.set(nombre, (porNombre.get(nombre) ?? 0) + 1);
    pendientes += 1;
    if (sePidioLaPrimera === null) sePidioLaPrimera = reloj();
    let salio = false;
    let termino = false;
    return {
      salir() {
        salio = true;
        enVuelo += 1;
        if (enVuelo > aLaVez) aLaVez = enVuelo;
      },
      terminar() {
        if (termino) return;
        termino = true;
        if (salio) enVuelo -= 1;
        pendientes -= 1;
        volvioLaUltima = reloj();
      },
    };
  }

  /** Una consulta dejó su turno: pasa DIRECTO a la primera de la fila (así nadie que llegue después se le adelanta), o queda libre. */
  function soltarTurno(): void {
    const siguiente = fila.shift();
    if (siguiente) siguiente();
    else turnosTomados -= 1;
  }

  /** Espera un turno. Si quien pidió la consulta la cancela mientras espera, sale de la fila sin ocupar turno, con el motivo de la señal. */
  function esperarTurno(senal: AbortSignal | null | undefined): Promise<void> {
    return new Promise((resolver, rechazar) => {
      const desde = reloj();
      const mePusieron = () => {
        senal?.removeEventListener("abort", meCancelaron);
        msEnEspera += reloj() - desde;
        resolver();
      };
      const meCancelaron = () => {
        const puesto = fila.indexOf(mePusieron);
        if (puesto !== -1) fila.splice(puesto, 1);
        msEnEspera += reloj() - desde;
        rechazar(senal?.reason);
      };
      esperaron += 1;
      fila.push(mePusieron);
      senal?.addEventListener("abort", meCancelaron, { once: true });
    });
  }

  /** Lanza la consulta y, cuando vuelve (con respuesta o con error), la da por terminada y deja su turno. Devuelve la promesa del fetch. */
  function lanzar(anotada: Anotada, pedir: () => Promise<Response>): Promise<Response> {
    const alVolver = () => {
      anotada.terminar();
      if (tope > 0) soltarTurno();
    };
    anotada.salir();
    let respuesta: Promise<Response>;
    try {
      respuesta = pedir();
    } catch (error) {
      alVolver();
      throw error;
    }
    // El `then` solo mira cuándo llegó (con respuesta o con error): no lee el cuerpo ni cambia la promesa que se devuelve.
    Promise.resolve(respuesta).then(alVolver, alVolver);
    return respuesta;
  }

  const fetchContado: typeof fetch = (entrada, init) => {
    const pedir = () => (opciones.fetch ?? globalThis.fetch)(entrada, init);
    let anotada: Anotada | null = null;
    try {
      anotada = anotar(entrada, init);
      if (anotada) opciones.alContar?.(total);
    } catch {
      // Contar nunca rompe una consulta: si algo falla al anotarla, sale igual y solo se pierde de la cuenta.
    }
    // Lo que no se anota (no es de la base, o Next la responde con otra) no hace fila ni ocupa turno.
    if (!anotada) return pedir();
    // Sin tope, o con un turno libre: sale en el acto y se devuelve la misma promesa del fetch.
    if (tope === 0) return lanzar(anotada, pedir);
    if (turnosTomados < tope) {
      turnosTomados += 1;
      return lanzar(anotada, pedir);
    }
    // Sin turno libre. Si ya venía cancelada no llega a hacer fila: falla como fallaría el fetch, con el motivo de su señal.
    const sinFila = anotada;
    if (init?.signal?.aborted) {
      sinFila.terminar();
      return Promise.reject(init.signal.reason);
    }
    return esperarTurno(init?.signal).then(
      () => lanzar(sinFila, pedir),
      (motivo) => {
        sinFila.terminar();
        throw motivo;
      },
    );
  };

  return {
    fetch: fetchContado,
    foto() {
      // De la que más a la que menos; a igual cuenta, por nombre (orden fijo: no depende del idioma de la máquina).
      const ordenado = [...porNombre].sort(([a, n], [b, m]) => m - n || (a < b ? -1 : a > b ? 1 : 0));
      return {
        total,
        porNombre: Object.fromEntries(ordenado),
        identicas,
        aLaVez,
        ms: sePidioLaPrimera === null || pendientes > 0 ? null : Math.round(volvioLaUltima - sePidioLaPrimera),
        tope,
        esperaron,
        msEnEspera: Math.round(msEnEspera),
      };
    },
  };
}

// Los tramos fijos de `app/` son solo letras minúsculas y guiones (el más largo tiene 22): un uuid, un número o un nombre de archivo
// siempre traen otra cosa.
const TRAMO_DE_RUTA = /^[a-z][a-z-]{0,39}$/;

/**
 * La pantalla que se pidió, sin nada que pueda ser un dato: sin lo que va detrás del «?» (ahí viajan las búsquedas) y con cada tramo
 * que no es un nombre de ruta cambiado por `[id]` (un uuid, un número, un texto codificado). Lista blanca, como la limpieza de ADR-0424:
 * lo que no se reconoce no sale. `?` si no se supo qué pantalla era.
 */
export function rutaSinDatos(ruta: string | null | undefined): string {
  if (!ruta || !ruta.startsWith("/")) return "?";
  const corte = ruta.search(/[?#]/);
  const camino = corte === -1 ? ruta : ruta.slice(0, corte);
  const tramos = camino.split("/").filter(Boolean);
  return `/${tramos.map((t) => (TRAMO_DE_RUTA.test(t) ? t : "[id]")).join("/")}`;
}

/** ¿Pasó algo en la fila de las lecturas rechazadas (ADR-0786)? Sin nada que decir, la línea sale como siempre. */
const huboFila = (fila: FotoDeLaFila | undefined): fila is FotoDeLaFila => !!fila && (fila.ocupadas > 0 || fila.sinRespuesta > 0);

/**
 * La línea de desarrollo: la pantalla, cuántas consultas viajaron y cuáles se repitieron.
 *   `consultas /caja: 38 a la base (14 a la vez, 412 ms); repetidas: cajas ×5, fn_nombres_personas ×5; idénticas que no viajaron: 3`
 * Si la base rechazó alguna lectura por ocupada, o algún pedido se cortó a los 20 s, lo dice al final (`fila`, de `lectura-ocupada.ts`):
 *   `…; la base rechazó 3 por ocupada (5 reintentos, 1 sin lugar); 1 sin respuesta (cortadas por tiempo)`
 */
export function lineaDeDesarrollo(ruta: string | null | undefined, foto: FotoDeConsultas, fila?: FotoDeLaFila): string {
  const detalle = [`${foto.aLaVez} a la vez`, ...(foto.ms === null ? [] : [`${foto.ms} ms`])].join(", ");
  const repetidas = Object.entries(foto.porNombre)
    .filter(([, veces]) => veces > 1)
    .map(([nombre, veces]) => `${nombre} ×${veces}`);
  const partes = [`consultas ${rutaSinDatos(ruta)}: ${foto.total} a la base (${detalle})`];
  if (repetidas.length > 0) partes.push(`repetidas: ${repetidas.join(", ")}`);
  if (foto.identicas > 0) partes.push(`idénticas que no viajaron: ${foto.identicas}`);
  if (foto.tope > 0) partes.push(`con tope de ${foto.tope} a la vez, ${foto.esperaron} esperaron su turno (${foto.msEnEspera} ms entre todas)`);
  if (huboFila(fila)) {
    if (fila.ocupadas > 0) partes.push(`la base rechazó ${fila.ocupadas} por ocupada (${fila.reintentos} reintentos, ${fila.sinLugar} sin lugar)`);
    if (fila.sinRespuesta > 0) partes.push(`${fila.sinRespuesta} sin respuesta (cortadas por tiempo)`);
  }
  return partes.join("; ");
}

/** La línea del registro de producción. Solo nombres y números (su prueba exige que no se cuele otra cosa). */
export type LineaDeConsultas = {
  evento: typeof EVENTO_CONSULTAS;
  ruta: string;
  total: number;
  identicas: number;
  a_la_vez: number;
  ms: number | null;
  /** Solo con el tope encendido: con cuál corrió, cuántas esperaron su turno y cuánto esperaron entre todas. Así una línea dice sola si
   *  es de antes o de después de encenderlo. */
  tope?: number;
  esperaron?: number;
  ms_en_espera?: number;
  /** Solo si la base rechazó alguna lectura por ocupada o algún pedido se cortó a los 20 s (ADR-0786): cuántas rechazó, cuántas veces se
   *  volvió a pedir, cuántas se quedaron sin lugar (la pantalla dijo «Finanzas está ocupada») y cuántos pedidos no tuvieron respuesta. */
  ocupadas?: number;
  reintentos?: number;
  sin_lugar?: number;
  sin_respuesta?: number;
  consultas: Record<string, number>;
};

export function lineaDeRegistro(ruta: string | null | undefined, foto: FotoDeConsultas, fila?: FotoDeLaFila): LineaDeConsultas {
  return {
    evento: EVENTO_CONSULTAS,
    ruta: rutaSinDatos(ruta),
    total: foto.total,
    identicas: foto.identicas,
    a_la_vez: foto.aLaVez,
    ms: foto.ms,
    ...(foto.tope > 0 ? { tope: foto.tope, esperaron: foto.esperaron, ms_en_espera: foto.msEnEspera } : {}),
    ...(huboFila(fila) ? { ocupadas: fila.ocupadas, reintentos: fila.reintentos, sin_lugar: fila.sinLugar, sin_respuesta: fila.sinRespuesta } : {}),
    consultas: { ...foto.porNombre },
  };
}

/** Lo que el servidor lee del entorno. */
export type EntornoDeConsultas = {
  /** `process.env.NODE_ENV`. */
  entorno?: string;
  /** `CONSULTAS_AVISO_DESDE`: desde cuántas consultas una petición deja su línea. `0`: no deja ninguna. */
  avisoDesde?: string;
  /** `CONSULTAS_A_LA_VEZ`: cuántas consultas de una petición pueden viajar a la vez. Sin ella o en `0`, sin tope. */
  aLaVez?: string;
};

function enteroNoNegativo(texto: string | undefined): number | null {
  if (texto === undefined || !/^\d+$/.test(texto.trim())) return null;
  return Number(texto.trim());
}

/**
 * Cómo se cuenta en este entorno. En desarrollo, una línea por petición que consulte algo, escrita para leerse; en producción, una
 * línea de registro solo desde `AVISO_DESDE_EN_PRODUCCION` consultas. `CONSULTAS_AVISO_DESDE` cambia el umbral en los dos (un valor
 * que no es un entero se ignora); en `0` no se escribe ninguna línea.
 *
 * `CONSULTAS_A_LA_VEZ` enciende el tope de consultas a la vez por petición. Sin la variable, en `0` o con algo que no es un entero,
 * no hay tope: es lo de fábrica. Con la línea apagada y sin tope no queda nada que hacer, y el cliente de Supabase se crea como si
 * esto no existiera (`hayAlgoQueHacer`).
 */
export function opcionesDelEntorno(e: EntornoDeConsultas): { avisoDesde: number; formato: "desarrollo" | "registro"; aLaVez: number; hayAlgoQueHacer: boolean } {
  const desarrollo = e.entorno === "development";
  const avisoDesde = enteroNoNegativo(e.avisoDesde) ?? (desarrollo ? 1 : AVISO_DESDE_EN_PRODUCCION);
  const aLaVez = enteroNoNegativo(e.aLaVez) ?? 0;
  return { avisoDesde, formato: desarrollo ? "desarrollo" : "registro", aLaVez, hayAlgoQueHacer: avisoDesde > 0 || aLaVez > 0 };
}
