/* ====================================================================
   lectura-ocupada · cuando la base rechaza una lectura pesada, la web no insiste (ADR-0786)

   EL PROBLEMA. El 2026-12-30 la base de producción (2 núcleos) dejó de responder 11 minutos: nueve aperturas de pantallas de Finanzas
   lanzaron 150+ lecturas pesadas a la vez. Desde la migración 20261230230000 la base les pone cupo: la que no cabe vuelve rechazada, como
   HTTP 429 con `{"code":"PT429","message":"Las lecturas pesadas están ocupadas","details":"pausa|cuenta|fila|espera"}`. Falta la otra
   mitad: que la web, al recibir ese rechazo, no vuelva a pedirlas todas juntas, y que ningún pedido se quede esperando sin fin.

   QUÉ HACE.
   · `crearFilaDeLecturas()` — el `fetch` del cliente de Supabase DEL SERVIDOR, uno por petición. Una lectura rechazada pasa a una fila
     de esa petición, en el orden en que la rechazaron. Se PRUEBA de a una: la primera de la fila vuelve a pedirse cuando vence su
     espera (al azar entre 150 y 400 ms, ×1,5 por cada rechazo seguido, hasta 1 s) o en el acto cuando termina otra llamada de la
     misma petición, lo que pase primero. Cada llamada tiene 20 s desde su primer intento: vencidos, recibe su 429 original, tal cual.
   · UNA SOLA PRUEBA A LA VEZ, no un solo reintento en vuelo. Un rechazo vuelve en decenas de milisegundos; una lectura que la base
     admitió tarda mucho más. Si una prueba no vuelve en 250 ms (`ADMITIDA_TRAS_MS`) se da por ADMITIDA: deja libre el turno de prueba y
     se prueba la siguiente de la fila, que la base rechazará en el acto si la cuenta ya tiene sus lugares (y vuelve a esperar como
     siempre). Así la pantalla usa los 2 lugares que la base le da por cuenta en vez de avanzar de a una. Si la «admitida» al final
     vuelve rechazada (la base la tuvo en SU fila y se le venció), regresa a la cabeza de la fila con su plazo de siempre.
   · `fetchConPlazo()` — el del NAVEGADOR: solo el plazo de 20 s. Ahí no hay fila: una lectura rechazada llega en el acto, y
     `traducirError` (`error-escritura.ts`) dice la frase.
   · En los dos, un pedido a la base (`/rest/v1/`) que no tiene respuesta en 20 s se corta, y quien llamó recibe un error con nombre
     `AbortError` y un mensaje que se lee («La base no respondió en 20 segundos»). Storage y Auth no llevan plazo.
   · `fallaDeLectura()` y `FRASE_LECTURA_OCUPADA` — lo que dice la pantalla: «Finanzas está ocupada. Reintenta en un momento.»

   QUÉ NO HACE.
   · No lleva una lista de «funciones pesadas»: la base decide qué es pesado y la web obedece al rechazo, venga de la función que venga.
   · No toca ninguna respuesta que no sea ese rechazo: mismo objeto, con el cuerpo sin leer. Un 429 se mira en una COPIA.
   · No reintenta una escritura (solo `GET`, y `POST` a una función: la base solo rechaza transacciones de solo lectura, así que
     repetirlas no duplica nada), ni un error de red, ni el corte por tiempo.
   · No cubre un cuerpo que se queda a medias: el plazo corre hasta que llega la respuesta (sus encabezados), como el `timeout` de
     supabase-js. Si quien llamó trae su propia señal, esa sí sigue cortando la lectura del cuerpo.

   POR QUÉ `AbortError`. supabase-js (postgrest-js) vuelve a pedir sola, hasta 3 veces, una lectura por GET cuyo `fetch` falla, salvo
   que el error se llame `AbortError`. Con ese nombre no insiste, y además el resto de la web ya lo trata como lo que es: una respuesta
   que no llegó (`esFalloDeRed` y `esRespuestaIncierta` de `error-escritura.ts`, `esFalloDeLaBase` de `base-caida-reglas.ts`), nunca
   un «no» de la base. No lleva `code` a propósito: un error con código es la base diciendo que no.

   Lógica pura: no importa Next ni nada de Node. A qué petición pertenece cada fila lo sabe `consultas-por-peticion-servidor.ts`.
   ==================================================================== */

/** El código con que la base rechaza una lectura pesada que no cabe (`raise … using errcode = 'PT429'`; PostgREST lo vuelve HTTP 429). */
export const CODIGO_LECTURA_OCUPADA = "PT429";

/**
 * El mensaje con que la base rechaza (el `message` de ese `raise`). Es un RESPALDO, para el rechazo que no llegue como 429: una función
 * de la base que atrapa sus errores lo devolvería dentro de una respuesta normal, sin el código. Era el caso de
 * `fn_resumen_finanzas_partes` (cada parte va en su `when others` y la que no cupo llegaba como `{"falla": "<este mensaje>"}`); desde
 * que esa función pide su turno al entrar, el rechazo llega como 429 y pasa por la fila. Esto queda por si una parte vuelve a atraparlo
 * (ver `fallaDeLaBase`). Si la migración cambia el texto, cambia aquí.
 */
export const MENSAJE_DE_LA_BASE_OCUPADA = "Las lecturas pesadas están ocupadas";

/** Lo que dice la pantalla cuando una lectura terminó rechazada. Un solo lugar: nadie la escribe a mano. */
export const FRASE_LECTURA_OCUPADA = "Finanzas está ocupada. Reintenta en un momento.";

/** Cuánto espera la web a la base, por llamada: el mismo tope de los envíos con marca (`TOPE_ESPERA_MS` de `intento-reglas.ts`). */
export const PLAZO_DE_LA_BASE_MS = 20_000;

const ESPERA_MINIMA_MS = 150;
const ESPERA_MAXIMA_MS = 400;
const CRECE_POR_RECHAZO = 1.5;
const TOPE_DE_ESPERA_MS = 1_000;
/**
 * Cuánto se espera la respuesta de una prueba antes de darla por admitida. Un rechazo de la base vuelve en decenas de milisegundos
 * (no llega a trabajar); pasado este tiempo sin respuesta, lo más probable es que la base la esté atendiendo.
 */
export const ADMITIDA_TRAS_MS = 250;
/** El rechazo que no se arregla esperando: alguien cerró las lecturas pesadas (`a_la_vez = 0`). */
const DETALLE_PAUSA = "pausa";

const TRAMO_DE_LA_BASE = "/rest/v1/";

/** ¿Este error es el rechazo de la base por ocupada? Vale para el `error` de supabase-js, para el que lanza `.throwOnError()` y para el cuerpo de la respuesta. */
export function esLecturaOcupada(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === CODIGO_LECTURA_OCUPADA;
}

/** Lo que se sabe de un rechazo: por qué no hubo lugar (`details`: pausa, cuenta, fila o espera). */
type Rechazo = { detalle: string | null };

/**
 * Si esta respuesta HTTP es el rechazo (un 429 con `code: PT429` en el cuerpo), su detalle; si no, `null`. Lee una COPIA: la respuesta
 * queda entera para quien la pidió. Un 429 de la puerta de la API (otro cuerpo, o ninguno) no es de la base.
 */
export async function leerRechazo(respuesta: Response): Promise<Rechazo | null> {
  if (respuesta.status !== 429) return null;
  try {
    const cuerpo: unknown = JSON.parse(await respuesta.clone().text());
    if (!esLecturaOcupada(cuerpo)) return null;
    const detalle = (cuerpo as { details?: unknown }).details;
    return { detalle: typeof detalle === "string" ? detalle : null };
  } catch {
    // relleno-a-proposito: un 429 cuyo cuerpo no es JSON o no se deja copiar no es el rechazo de la base; la respuesta pasa tal cual.
    return null;
  }
}

/**
 * Cuánto esperar antes de volver a pedir: al azar entre 150 y 400 ms, ×1,5 por cada rechazo seguido, con tope de 1 s.
 * `rechazosSeguidos` cuenta desde 1 (el rechazo que la puso en la fila); `azar` es un número entre 0 y 1 (se inyecta para probarlo).
 * El azar existe para que dos peticiones rechazadas a la vez no vuelvan a la vez.
 */
export function esperaDeReintento(rechazosSeguidos: number, azar: number): number {
  const suerte = Number.isFinite(azar) ? Math.min(1, Math.max(0, azar)) : 0;
  const veces = Number.isNaN(rechazosSeguidos) ? 1 : Math.max(1, rechazosSeguidos);
  const primera = ESPERA_MINIMA_MS + suerte * (ESPERA_MAXIMA_MS - ESPERA_MINIMA_MS);
  return Math.round(Math.min(TOPE_DE_ESPERA_MS, primera * CRECE_POR_RECHAZO ** (veces - 1)));
}

/**
 * La falla de una lectura, para la pantalla: la frase si la base la rechazó por ocupada; si no, lo que esa lectura ya decía
 * (`deSiempre`). Nunca un cero ni un vacío en su lugar. Para la lectura que arma su propio texto («No se pudieron leer…»).
 */
export function fallaSiOcupada(error: unknown, deSiempre: string): string {
  return esLecturaOcupada(error) ? FRASE_LECTURA_OCUPADA : deSiempre;
}

/** Lo mismo, con el «No se pudo leer <qué>: <lo que dijo la base>» que usan casi todas las lecturas de Finanzas. */
export function fallaDeLectura(que: string, error: { message: string; code?: string | null }): string {
  return fallaSiOcupada(error, `No se pudo leer ${que}: ${error.message}`);
}

/**
 * La falla que una función de la base mandó como texto dentro de su respuesta (las partes del Resumen): si es el rechazo por ocupada,
 * la frase; si no, tal cual. RESPALDO: lo normal es que el rechazo llegue como 429 y pase por la fila; uno que llegue así no pasó por
 * ella (la respuesta fue un 200 y la web no supo que había que volver a pedir), pero la pantalla igual dice lo que pasó.
 */
export function fallaDeLaBase(mensaje: string): string {
  return mensaje.trim() === MENSAJE_DE_LA_BASE_OCUPADA ? FRASE_LECTURA_OCUPADA : mensaje;
}

/** ¿Esta falla ya armada es la de la base ocupada? Para quien recibe la falla de otra lectura y con ella escribe su propio mensaje. */
export function esFallaPorOcupada(falla: string | null | undefined): boolean {
  return falla === FRASE_LECTURA_OCUPADA;
}

/**
 * Las fallas de una pantalla, sin repetir: si la base rechazó tres lecturas, la frase sale una vez. Quita también las que no son
 * falla (`null`). Para la pantalla que pinta una lista de fallas: su `key` de React no puede ser un texto que se repite.
 */
export function sinFallasRepetidas(fallas: readonly (string | null | undefined)[]): string[] {
  return [...new Set(fallas.filter((f): f is string => !!f))];
}

/** Lo que pasó en la fila de una petición. Solo cuentas: puede salir a un registro (ADR-0424). */
export type FotoDeLaFila = {
  /** Lecturas que la base rechazó por ocupada. */
  ocupadas: number;
  /** Veces que se volvió a pedir una de ellas. */
  reintentos: number;
  /** De esas, las que terminaron sin lugar: recibieron su 429 (venció su plazo, o la base estaba en pausa). */
  sinLugar: number;
  /** Pedidos cortados a los 20 s sin ninguna respuesta. */
  sinRespuesta: number;
};

export type OpcionesDePlazo = {
  /** El `fetch` de verdad. Sin él, el global en el momento de CADA pedido, como hace supabase-js (Next lo cambia por el suyo al arrancar). */
  fetch?: typeof fetch;
  /** Programa una tarea para dentro de `ms` y devuelve cómo cancelarla. Sin él, `setTimeout`. En la prueba, un reloj que se mueve a mano. */
  programar?: (tarea: () => void, ms: number) => () => void;
  /** Cuánto se espera a la base, por llamada. De fábrica, 20 s. */
  plazoMs?: number;
};

export type OpcionesDeFila = OpcionesDePlazo & {
  /** El azar de la espera, entre 0 y 1. Sin él, `Math.random`. */
  azar?: () => number;
  /** Cuánto se espera una prueba antes de darla por admitida. De fábrica, `ADMITIDA_TRAS_MS` (250 ms). */
  admitidaTrasMs?: number;
  /**
   * ¿Alguien por debajo junta AHORA las lecturas idénticas que no llevan señal? Next lo hace mientras arma una pantalla
   * (`dedupe-fetch.js`: la segunda lectura igual recibe la respuesta de la primera, salvo que el pedido lleve `signal`). Mientras sea
   * así, la primera salida de una lectura sin señal propia viaja SIN señal, para no apagarlo: su plazo corre igual, pero ese pedido
   * no se puede cortar. El reintento siempre lleva señal: sin ella Next le respondería con el mismo 429 que ya tiene guardado.
   */
  juntaLecturas?: () => boolean;
};

export type FilaDeLecturas = {
  /** El `fetch` que se le da al cliente de Supabase. */
  fetch: typeof fetch;
  /** Lo que pasó en la fila hasta ahora. */
  foto(): FotoDeLaFila;
};

const conTemporizador = (tarea: () => void, ms: number) => {
  const reloj = setTimeout(tarea, ms);
  return () => clearTimeout(reloj);
};

/** El error del corte por tiempo. Su causa repite el texto de `AbortSignal.timeout()`: supabase-js la copia a `details`. */
function errorDePlazo(plazoMs: number): Error {
  const segundos = Math.round(plazoMs / 100) / 10;
  return Object.assign(new Error(`La base no respondió en ${segundos} segundos`), {
    name: "AbortError",
    cause: { name: "TimeoutError", message: "The operation was aborted due to timeout" },
  });
}

/** El motivo con que falla un pedido cuando quien llamó cortó su señal. (Un Safari viejo no guarda el motivo: ahí, el de siempre.) */
function motivoDelCorte(senal: AbortSignal): unknown {
  return senal.reason ?? Object.assign(new Error("The operation was aborted."), { name: "AbortError" });
}

/**
 * La señal con que viaja el pedido: se corta si vence el plazo (`control`) o si quien llamó corta la suya. Sigue valiendo mientras se
 * lee el cuerpo de la respuesta, como la señal original. Con `AbortSignal.any` no queda nada colgado de la señal de quien llamó; un
 * navegador que no lo tiene (el Safari viejo de las tablets de tienda) la sigue a mano.
 */
function senalDelPedido(deAfuera: AbortSignal | null, control: AbortController): AbortSignal {
  if (!deAfuera) return control.signal;
  const juntar = (AbortSignal as unknown as { any?: (senales: AbortSignal[]) => AbortSignal }).any;
  if (typeof juntar === "function") return juntar.call(AbortSignal, [deAfuera, control.signal]);
  deAfuera.addEventListener("abort", () => control.abort(motivoDelCorte(deAfuera)), { once: true });
  return control.signal;
}

/** Una respuesta que ya nadie va a leer: se cancela su cuerpo para devolver la conexión. */
function soltar(respuesta: Response): void {
  const cancelado = Promise.resolve().then(() => respuesta.body?.cancel());
  // relleno-a-proposito: nadie espera esta respuesta; si su cuerpo no se deja cancelar (ya leído, o trabado), no hay nada más que hacer.
  cancelado.catch(() => undefined);
}

const esLlamadaAFuncion = (url: string) => url.slice(url.indexOf(TRAMO_DE_LA_BASE) + TRAMO_DE_LA_BASE.length).startsWith("rpc/");

/**
 * Una llamada rechazada: su lugar de llegada a la fila (no cambia aunque salga a probar y vuelva), cómo darle el turno de reintentar
 * y cómo decirle que ya no hay caso (se va con su 429).
 */
type EnFila = { orden: number; darTurno: () => void; rendirse: () => void };

function crearPuerta(opciones: OpcionesDeFila, conFila: boolean): FilaDeLecturas {
  const programar = opciones.programar ?? conTemporizador;
  const plazoMs = opciones.plazoMs ?? PLAZO_DE_LA_BASE_MS;
  const azar = opciones.azar ?? Math.random;
  const pedir: typeof fetch = (entrada, init) => (opciones.fetch ?? globalThis.fetch)(entrada, init);
  const cuenta: FotoDeLaFila = { ocupadas: 0, reintentos: 0, sinLugar: 0, sinRespuesta: 0 };

  // ---- La fila de la petición: las rechazadas que esperan, en el orden en que llegaron. Se prueba la primera, de a una. ----
  const admitidaTrasMs = opciones.admitidaTrasMs ?? ADMITIDA_TRAS_MS;
  const fila: EnFila[] = [];
  let llegadas = 0;
  /** La que se está PROBANDO: su reintento salió hace menos de `admitidaTrasMs` y todavía no volvió. Mientras haya una, no sale otra. */
  let probando: EnFila | null = null;
  let cancelarAdmision: (() => void) | null = null;
  /** Terminó otra llamada mientras había una prueba pendiente: si esa prueba vuelve rechazada, se prueba otra vez en el acto. */
  let bombeoPendiente = false;
  /** Pruebas rechazadas una tras otra; vuelve a 0 cuando una entra (responde bien, o se da por admitida). */
  let rechazosSeguidos = 0;
  let cancelarEspera: (() => void) | null = null;

  /**
   * Prueba a la primera de la fila, ya: es lo que pasa cuando termina otra llamada de la petición (en la base se soltó un lugar) o
   * cuando el turno de prueba queda libre. Si hay una prueba pendiente no sale otra: queda anotado para cuando esa vuelva.
   */
  function bombear(): void {
    if (probando) {
      bombeoPendiente = true;
      return;
    }
    bombeoPendiente = false;
    const quien = fila.shift();
    if (!quien) return;
    cancelarEspera?.();
    cancelarEspera = null;
    probando = quien;
    cuenta.reintentos += 1;
    cancelarAdmision = programar(() => darPorAdmitida(quien), admitidaTrasMs);
    quien.darTurno();
  }

  /** La prueba no volvió a tiempo: la base la está atendiendo (o la tiene en su fila). Deja libre el turno y se prueba la siguiente. */
  function darPorAdmitida(quien: EnFila): void {
    if (probando !== quien) return;
    probando = null;
    cancelarAdmision = null;
    rechazosSeguidos = 0;
    bombear();
  }

  /** Lo que sigue cuando nadie está probando: si quedó un bombeo anotado, la primera sale ya; si no, espera su reloj. */
  function continuar(): void {
    if (probando) return;
    if (bombeoPendiente) return bombear();
    if (cancelarEspera || fila.length === 0) return;
    cancelarEspera = programar(() => {
      cancelarEspera = null;
      bombear();
    }, esperaDeReintento(rechazosSeguidos + 1, azar()));
  }

  /** Entra (o vuelve) a la fila en su lugar de llegada: la que regresa de una prueba queda delante de las que llegaron después. */
  function ponerEnLaFila(quien: EnFila): void {
    const puesto = fila.findIndex((otra) => otra.orden > quien.orden);
    if (puesto === -1) fila.push(quien);
    else fila.splice(puesto, 0, quien);
  }

  /** Deja de ocupar el turno de prueba (si era ella la que probaba). */
  function soltarLaPrueba(quien: EnFila): void {
    if (probando !== quien) return;
    probando = null;
    cancelarAdmision?.();
    cancelarAdmision = null;
  }

  /** La base está en pausa: nadie más espera. Cada una se va con su 429; las que tienen su reintento en vuelo reciben lo que ese traiga. */
  function vaciarLaFila(): void {
    for (const quien of [...fila]) quien.rendirse();
  }

  /** Sale del todo: de la fila si esperaba, del turno de prueba si probaba. */
  function salirDeLaFila(quien: EnFila): void {
    const puesto = fila.indexOf(quien);
    if (puesto !== -1) fila.splice(puesto, 1);
    soltarLaPrueba(quien);
    if (fila.length === 0) {
      cancelarEspera?.();
      cancelarEspera = null;
    }
  }

  const fetchDeLaBase: typeof fetch = (entrada, init) => {
    // Solo lo que va a la base y llega como dirección (así lo pide supabase-js). Lo demás —Auth, Storage, un `Request` ya armado— pasa
    // tal cual: la misma promesa del `fetch`, sin plazo ni fila.
    const url = typeof entrada === "string" ? entrada : entrada instanceof URL ? entrada.href : null;
    if (url === null || !url.includes(TRAMO_DE_LA_BASE)) return pedir(entrada, init);
    const senalDeAfuera = init?.signal ?? null;
    // Ya venía cortado: falla como falla el `fetch`, con el motivo de su señal.
    if (senalDeAfuera?.aborted) return pedir(entrada, init);

    return new Promise<Response>((resolver, rechazar) => {
      const metodo = (init?.method ?? "GET").toUpperCase();
      const esLectura = metodo === "GET" || metodo === "HEAD";
      // Lo que se puede volver a pedir igual: una lectura, con un cuerpo que es texto (o sin cuerpo).
      const seReintenta = conFila && (init?.body == null || typeof init.body === "string") && (metodo === "GET" || (metodo === "POST" && esLlamadaAFuncion(url)));
      const primeraSinSenal = esLectura && !senalDeAfuera && opciones.juntaLecturas?.() === true;

      let terminada = false;
      /** Lo que corta el pedido cuando vence el plazo, y la señal con que viaja (se arman con el primer intento que lleva señal). */
      let control: AbortController | null = null;
      let senal: AbortSignal | null = null;
      /** El primer rechazo que recibió: es el que se devuelve si no hay lugar. */
      let original: Response | null = null;
      let yo: EnFila | null = null;

      const cancelarPlazo = programar(alVencer, plazoMs);

      /** Cierra la llamada: apaga su reloj, suelta la señal de quien llamó y deja la fila. Después solo queda resolver o rechazar. */
      function terminar(): void {
        terminada = true;
        cancelarPlazo();
        senalDeAfuera?.removeEventListener("abort", alCancelar);
        if (yo) salirDeLaFila(yo);
        yo = null;
      }

      function soltarElOriginal(): void {
        if (original) soltar(original);
        original = null;
      }

      /** Sale un intento. El primero puede ir sin señal (ver `juntaLecturas`); los reintentos, siempre con ella. */
      function salir(conSenal: boolean): void {
        let promesa: Promise<Response>;
        try {
          if (conSenal && !senal) {
            control = new AbortController();
            senal = senalDelPedido(senalDeAfuera, control);
          }
          promesa = Promise.resolve(pedir(entrada, conSenal && senal ? { ...init, signal: senal } : init));
        } catch (error) {
          alFallar(error);
          return;
        }
        // El `catch` del final: si algo de aquí adentro fallara, la llamada falla con ese error; no se queda colgada.
        promesa.then(alResponder, alFallar).catch(alFallar);
      }

      function alResponder(respuesta: Response): void {
        if (terminada) return soltar(respuesta);
        // Lo que no es un 429 ni se mira; y un 429 a algo que no se reintenta tampoco.
        if (respuesta.status !== 429 || !seReintenta) return entregar(respuesta);
        leerRechazo(respuesta)
          .then((rechazo) => {
            if (terminada) return soltar(respuesta);
            if (!rechazo) return entregar(respuesta);
            alSerRechazada(respuesta, rechazo);
          })
          .catch(alFallar);
      }

      /** Llegó una respuesta que no es el rechazo: es de quien llamó, tal cual. */
      function entregar(respuesta: Response): void {
        const veniaDeLaFila = yo !== null;
        terminar();
        soltarElOriginal();
        if (veniaDeLaFila) rechazosSeguidos = 0;
        resolver(respuesta);
        // Terminó una llamada de la petición: en la base se soltó un lugar. Se prueba a la primera de la fila, sin esperar a su reloj.
        bombear();
      }

      /** El `fetch` falló (la red, o un corte): no se reintenta. */
      function alFallar(error: unknown): void {
        if (terminada) return;
        terminar();
        soltarElOriginal();
        rechazar(error);
        bombear();
      }

      function alSerRechazada(respuesta: Response, rechazo: Rechazo): void {
        if (original === null) {
          original = respuesta;
          cuenta.ocupadas += 1;
        } else {
          soltar(respuesta); // el rechazo de un reintento: el que se guarda es el primero
        }
        // El rechazo de un reintento: el de una prueba (volvió enseguida) o el de una que se había dado por admitida (la base la tuvo en
        // su fila y se le venció). Las dos vuelven a su lugar de llegada en la fila, con el plazo de su primer intento.
        if (yo) {
          rechazosSeguidos += 1;
          soltarLaPrueba(yo);
        }
        // En pausa no hay turno que esperar: se va con su 429, y con ella las que esperaban en la fila.
        if (rechazo.detalle === DETALLE_PAUSA) {
          devolverElRechazo();
          vaciarLaFila();
          bombeoPendiente = false;
          return;
        }
        yo ??= { orden: llegadas++, darTurno: () => undefined, rendirse: devolverElRechazo };
        ponerEnLaFila(yo);
        // La espera del turno se encadena AQUÍ, dentro del contexto de quien pidió: cuando otra llamada (o un reloj) le dé el turno,
        // el reintento sale en este contexto y no en el de quien la bombeó. Next sabe de qué petición es un `fetch` por su contexto.
        const enFila = yo;
        new Promise<void>((darTurno) => {
          enFila.darTurno = darTurno;
        })
          .then(() => {
            if (!terminada) salir(true);
          })
          .catch(alFallar);
        continuar();
      }

      /** No hubo lugar: quien llamó recibe el 429 que le dio la base la primera vez, sin tocar. */
      function devolverElRechazo(): void {
        const rechazo = original;
        if (!rechazo) return;
        original = null;
        cuenta.sinLugar += 1;
        terminar();
        resolver(rechazo);
      }

      function alVencer(): void {
        if (terminada) return;
        const error = errorDePlazo(plazoMs);
        // Corta lo que esté en vuelo (si ese pedido llevaba señal).
        control?.abort(error);
        if (original) {
          devolverElRechazo();
          // Nadie terminó de verdad: la que sigue espera su reloj.
          continuar();
          return;
        }
        cuenta.sinRespuesta += 1;
        terminar();
        rechazar(error);
        bombear();
      }

      /** Quien llamó cortó su señal: la llamada falla con su motivo, esté en vuelo (su pedido ya se cortó solo) o esperando en la fila. */
      function alCancelar(): void {
        if (!senalDeAfuera || terminada) return;
        const motivo = motivoDelCorte(senalDeAfuera);
        terminar();
        soltarElOriginal();
        rechazar(motivo);
        continuar();
      }

      senalDeAfuera?.addEventListener("abort", alCancelar, { once: true });
      salir(!primeraSinSenal);
    });
  };

  return { fetch: fetchDeLaBase, foto: () => ({ ...cuenta }) };
}

/**
 * La fila de UNA petición del servidor (ver arriba): su `fetch` y lo que pasó. Una por petición: una petición nunca espera por las
 * lecturas de otra, y lo que termina en una no le da el turno a la fila de otra.
 */
export function crearFilaDeLecturas(opciones: OpcionesDeFila = {}): FilaDeLecturas {
  return crearPuerta(opciones, true);
}

/** El `fetch` del cliente del navegador: los pedidos a la base cortan a los 20 s. Sin fila: allí una lectura rechazada llega en el acto. */
export function fetchConPlazo(opciones: OpcionesDePlazo = {}): typeof fetch {
  return crearPuerta(opciones, false).fetch;
}
