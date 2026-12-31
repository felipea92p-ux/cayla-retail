/**
 * Un sondeo suelto que no insiste (2026-12-30): el reloj de las piezas que le preguntan a la base FUERA del pulso de la pestaña (el
 * stock en vivo, el barrido del piso, el Observatorio), y el tiempo de espera de todo pedido de sondeo.
 *
 * EL PROBLEMA. El día que la base de producción dejó de responder, esas piezas siguieron preguntando con su `setInterval` de siempre:
 * sin mirar si la pregunta anterior había vuelto (con respuestas de 25 s, tres preguntas de la misma pieza colgadas a la vez), sin
 * tiempo de espera (colgadas entre 20 y 90 s) y al mismo ritmo aunque todas fallaran. A una base que no da abasto, cada pregunta de
 * más le quita una conexión a quien está cobrando.
 *
 * ANALOGÍA CAYLA. La vendedora que va al almacén a preguntar «¿llegó la talla?» no manda a otra detrás mientras la primera no vuelve;
 * si el almacén le dice «estamos con un camión, no puedo atenderte», no vuelve a los diez segundos: vuelve a los veinte, después a
 * los cuarenta, y de ahí cada minuto, hasta que le contestan. MAL HECHO se ve así: `setInterval(preguntar, 10_000)`.
 *
 * LO QUE HACE ESTE RELOJ, y lo que no cambia:
 *   · Con la base respondiendo, lo de siempre: pregunta cada `cadaMs` (como un `setInterval`: el retraso de un temporizador no se
 *     acumula), y en el acto cuando la pieza se lo pide (`ya`: llegó un aviso, la pestaña volvió).
 *   · Ninguna pregunta sale si la anterior no volvió. Un aviso que llega en ese rato pide UNA más al volver.
 *   · Una pregunta que falla espacia la siguiente: el doble de su periodo, el doble de eso, y así hasta un minuto, con un desfase al
 *     azar (`esperaDeRespaldo`). Lo que se pida mientras espera (el reloj, un aviso) sale junto, en una sola pregunta, al cumplirse.
 *     La primera que sale bien la devuelve a su ritmo.
 * Sin React ni red: el entorno (el reloj, el azar) llega de afuera y por eso se prueba solo. `sondeoSuelto` lo arma con lo real.
 */
import { esperaDeRespaldo, proximaVez } from "./pulso-de-pestana-reglas";

/**
 * Lo más que espera a la base UN pedido de sondeo: lo mismo que un latido del pulso (`MS_TOPE_DE_UN_LATIDO`). Un sondeo es trabajo de
 * fondo que nadie está esperando: si la base no respondió en 10 s, se corta, cuenta como una falla y la pieza espacia la siguiente.
 */
export const MS_TOPE_DE_UN_SONDEO = 10_000;

/**
 * La señal que corta UN pedido de sondeo cuando se cumple su tiempo de espera: `consulta.abortSignal(corteDeSondeo())` en supabase-js,
 * `fetch(url, { signal: corteDeSondeo() })`. Una por pedido (cada página de una lectura larga lleva la suya). El pedido cortado
 * termina como cualquier pedido que falló (supabase-js lo devuelve en `error`; `fetch` lanza).
 *
 * Con `AbortController` y no con `AbortSignal.timeout`: este corta con un `AbortError`, que postgrest-js nunca reintenta; aquel corta
 * con un `TimeoutError`, que para un GET sí reintenta (hasta tres veces).
 *
 * NO es para un pedido que TOMA o guarda algo (`tomar_impresion`, `tomar_etiquetas`, un cobro): cortar la espera en el navegador no
 * lo cancela en la base, y la boleta quedaría tomada sin que nadie la imprima.
 */
export function corteDeSondeo(ms: number = MS_TOPE_DE_UN_SONDEO): AbortSignal {
  const control = new AbortController();
  setTimeout(() => control.abort(), ms);
  return control.signal;
}

/** Lo que hace falta de un cliente de Supabase para cortarle sus `rpc`. */
type ConRpc = { rpc: (...args: never[]) => { abortSignal: (senal: AbortSignal) => unknown } };

/**
 * El mismo cliente, con cada `rpc` cortado a su tiempo de espera (`corteDeSondeo`). Es para las lecturas compartidas que arman sus
 * páginas por dentro (`leerCampanasVigentes`, `leerPreciosPropiosDeSede`, las ofertas): quien las llama desde un sondeo les pasa este
 * cliente y cada página sale con su propio corte, sin que esas lecturas —que también usa el servidor— sepan nada de sondeos.
 */
export function conCorteEnCadaRpc<Cliente extends ConRpc>(cliente: Cliente): Pick<Cliente, "rpc"> {
  const rpc = (...args: never[]) => cliente.rpc(...args).abortSignal(corteDeSondeo());
  return { rpc: rpc as unknown as Cliente["rpc"] };
}

export type EntornoDelSondeo = {
  /** Un reloj que solo avanza, en ms (nunca la hora del equipo, que se corrige). */
  ahora: () => number;
  /** Un número al azar entre 0 y 1: el desfase de la espera tras una falla. */
  azar: () => number;
  /** Un temporizador de una sola vez; devuelve cómo cancelarlo. */
  enUnRato: (fn: () => void, ms: number) => () => void;
};

export type OpcionesDelSondeo = {
  /** Cada cuánto pregunta cuando la base responde. */
  cadaMs: number;
  /**
   * Una pregunta a la base. Dice cómo le fue: `true` si la base respondió (aunque no haya nada nuevo, o no hubiera nada que
   * preguntar), `false` si falló o se cortó a su tiempo de espera. Si lanza, también cuenta como falla.
   */
  vuelta: () => Promise<boolean>;
  /** ¿Se puede preguntar ahora? (la pestaña a la vista). Si no, esa vuelta no pregunta ni cuenta como falla. Por omisión, siempre. */
  puede?: () => boolean;
  /** ¿Toca preguntar en esta vuelta del reloj (1, 2, 3…)? El stock, con el aviso en vivo conectado, lee una de cada seis. Por omisión, en todas. */
  tocaEnLaVuelta?: (vuelta: number) => boolean;
  /** ¿Pregunta al arrancar, sin esperar la primera vuelta? Por omisión, sí. */
  alArrancar?: boolean;
};

export type SondeoSuelto = {
  /** Deja de preguntar (la pantalla se desmontó). */
  parar: () => void;
  /** Pregunta ya: llegó un aviso de que algo cambió, o la pestaña volvió. Si viene fallando, espera su turno. */
  ya: () => void;
  /** Volvió la red: lo que falló antes ya no cuenta, y se pregunta ya. */
  deCero: () => void;
};

export function crearSondeoSuelto(entorno: EntornoDelSondeo, opciones: OpcionesDelSondeo): SondeoSuelto {
  const { cadaMs, vuelta, puede = () => true, tocaEnLaVuelta = () => true, alArrancar = true } = opciones;
  let parado = false;
  /** Hay una pregunta en camino: no sale otra. */
  let enCurso = false;
  /** Llegó un aviso con una pregunta en camino: al volver se hace una más (lo que cambió pudo ser después de que salió). */
  let otra = false;
  /** Cuántas preguntas seguidas fallaron, y hasta cuándo no se vuelve a preguntar por eso. */
  let fallas = 0;
  let noAntesDe = 0;
  /** El temporizador que cumple esa espera, si alguien pidió preguntar mientras tanto. */
  let cancelarEspera: (() => void) | null = null;
  let vueltas = 0;
  let toca = entorno.ahora() + cadaMs;
  let cancelarReloj: (() => void) | null = null;

  /** Alguien pide preguntar: el reloj, o un aviso (`deAviso`). */
  function preguntar(deAviso: boolean) {
    if (parado || !puede()) return;
    if (enCurso) {
      // La pregunta anterior no volvió: no se lanza otra. El reloj la deja pasar; un aviso pide una más para cuando vuelva.
      if (deAviso) otra = true;
      return;
    }
    const falta = noAntesDe - entorno.ahora();
    if (falta > 0) {
      // Viene fallando: no se pregunta antes de su espera. Todo lo que se pida en este rato sale junto, en UNA pregunta, al cumplirse.
      cancelarEspera ??= entorno.enUnRato(() => {
        cancelarEspera = null;
        preguntar(deAviso);
      }, falta);
      return;
    }
    void correr();
  }

  async function correr() {
    enCurso = true;
    otra = false;
    cancelarEspera?.();
    cancelarEspera = null;
    let bien = false;
    try {
      bien = await vuelta();
    } catch {
      // Una pregunta que revienta es una pregunta que falló: se espacia la siguiente, y la pantalla sigue con lo que tenía.
      bien = false;
    }
    enCurso = false;
    if (parado) return;
    if (bien) {
      fallas = 0;
      noAntesDe = 0;
    } else {
      fallas++;
      noAntesDe = entorno.ahora() + esperaDeRespaldo(cadaMs, fallas, entorno.azar());
    }
    if (otra) preguntar(true);
  }

  /** El reloj: una vuelta cada `cadaMs`, contada desde cuando tocaba (ni un temporizador que llega tarde ni una pregunta lenta lo corren). */
  function armarReloj() {
    cancelarReloj = entorno.enUnRato(() => {
      if (parado) return;
      toca = proximaVez(toca, cadaMs, entorno.ahora());
      armarReloj();
      vueltas++;
      if (tocaEnLaVuelta(vueltas)) preguntar(false);
    }, Math.max(0, toca - entorno.ahora()));
  }

  armarReloj();
  if (alArrancar) preguntar(false);

  return {
    parar() {
      parado = true;
      cancelarReloj?.();
      cancelarReloj = null;
      cancelarEspera?.();
      cancelarEspera = null;
    },
    ya() {
      preguntar(true);
    },
    deCero() {
      fallas = 0;
      noAntesDe = 0;
      cancelarEspera?.();
      cancelarEspera = null;
      preguntar(true);
    },
  };
}

/** El sondeo suelto de una pieza del navegador: el motor de arriba, con el reloj y el azar de verdad. */
export function sondeoSuelto(opciones: OpcionesDelSondeo): SondeoSuelto {
  return crearSondeoSuelto(
    {
      ahora: () => performance.now(),
      azar: Math.random,
      enUnRato: (fn, ms) => {
        const id = setTimeout(fn, ms);
        return () => clearTimeout(id);
      },
    },
    opciones,
  );
}
