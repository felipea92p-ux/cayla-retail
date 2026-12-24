/**
 * El pulso de la pestaña (ADR-0758): UN reloj y UNA petición por latido para todas las piezas que sondean. Las reglas (a quién le
 * toca, cómo se juntan las peticiones) viven en `pulso-de-pestana-reglas.ts`; aquí está el motor, sin React ni red: el entorno (la petición, el
 * reloj, la pestaña) llega de afuera y por eso se prueba solo. `pulso-de-pestana-navegador.ts` lo arma con lo real.
 *
 * Cada pieza se suscribe con su pedido (qué señales, cada cuánto) y recibe en cada latido lo que respondió la base, o `null`:
 *   · `null` = no hay pulso (la base todavía no tiene `fn_pulso`, o la petición falló): la pieza pregunta por su cuenta, como siempre.
 *     Así, si el pulso falla, cada pieza se porta como cuando su propio sondeo falla (principio 9).
 *   · sin sesión no se le pide nada a la base, y las piezas reciben `null`: cada una mira la sesión antes de preguntar, así que tampoco
 *     sale nada, pero la que tiene algo que decir lo dice («Caja: sin conexión con la cola»), como cuando la base la rechazaba.
 * Una pieza que se suscribe late al llegar (como el primer sondeo de siempre), y todas laten al volver a la pestaña, a la ventana o a
 * la red.
 *
 * UN SOLO RELOJ PARA TODAS no puede ser un solo punto donde todas se queden mudas:
 *   · Ni la lectura de la sesión ni la petición lo detienen más que un compás (`conTope`). Lo que no respondió a tiempo es un pulso que falló.
 *   · Un pulso que falló está EN DUDA: pasado su rato se le vuelve a preguntar, pero nadie lo espera (`sonda`). Las piezas siguen por su
 *     cuenta hasta verlo responder. Así un pulso colgado atrasa a las piezas una vez, no una vez cada 30 s.
 *   · El tiempo se cuenta con un reloj que solo avanza, no con la hora del equipo.
 */
import { adelanto, aQuienesLesToca, agrupar, compas, faltaParaLatir, proximaVez, type Latido, type Pedido, type Peticion, type Turno } from "./pulso-de-pestana-reglas";

/** Lo que responde la base a una petición del pulso. */
export type RespuestaDelPulso =
  | { latido: Latido }
  /** La base no tiene la función (o esta cuenta no puede llamarla): no vale la pena insistir por un rato. */
  | { sinPulso: true }
  /** No respondió, o respondió otra cosa. */
  | { fallo: true };

export type EntornoDelPulso = {
  /** Le pide un latido a la base. Si no responde en `topeMs`, lo corta y responde `fallo`. */
  pedir: (peticion: Peticion, topeMs: number) => Promise<RespuestaDelPulso>;
  haySesion: () => Promise<boolean>;
  /** ¿La pestaña está a la vista? */
  visible: () => boolean;
  /** Un reloj que solo avanza, en ms. Nunca la hora del equipo: si se corrige hacia atrás, el pulso se quedaría mudo hasta volver a ella. */
  ahora: () => number;
  /** Un temporizador de una sola vez; devuelve cómo cancelarlo. */
  enUnRato: (fn: () => void, ms: number) => () => void;
  /** Avisa cuando la pestaña vuelve (a la vista, la ventana o la red) y cuando se oculta; devuelve cómo dejar de escuchar. */
  alCambiarLaPestana: (alVolver: () => void, alOcultarse: () => void) => () => void;
};

/** Lo que recibe una pieza en cada latido suyo: lo que respondió la base (o `null`) y cuándo se pidió. */
export type OyenteDelPulso = (latido: Latido | null, pedidoEn: number) => void;

/**
 * Sin la función en la base no se vuelve a intentar por este rato, y si sigue faltando, por el doble cada vez, hasta una hora: cada intento
 * es un 404 en la consola del navegador. Al pegarse la migración, las pestañas abiertas la toman solas.
 */
export const MS_SIN_PULSO = 5 * 60_000;
export const MS_SIN_PULSO_MAXIMO = 60 * 60_000;
/** Tras una petición que falló se espera esto antes de volver a pedirle al pulso; mientras, cada pieza pregunta por su cuenta. */
export const MS_TRAS_FALLO = 30_000;
/**
 * Lo más que espera un latido a la base. Y nunca más que el compás: un latido que no respondió cuando ya toca el siguiente se corta, y
 * cada pieza pregunta por su cuenta. Es lo que un pulso que se cuelga atrasa a las piezas, y una sola vez (`enDuda`).
 */
export const MS_TOPE_DE_UN_LATIDO = 10_000;

type Suscrita = Turno & { oyente: OyenteDelPulso };

export function crearPulso(entorno: EntornoDelPulso) {
  const suscritas = new Map<number, Suscrita>();
  let siguienteId = 1;
  let cancelarReloj: (() => void) | null = null;
  let dejarDeEscuchar: (() => void) | null = null;
  let latiendo = false;
  /** Lo que llegó mientras había un latido en curso: se atiende apenas termina, en un solo viaje. */
  let enEspera: Set<number> | null = null;
  /** Las piezas que piden latir ya en este mismo instante (varias que se montan juntas, o la pestaña que vuelve): un solo viaje. */
  let porLatirYa: Set<number> | null = null;
  let sinPulsoHasta = 0;
  /** Cuántas veces seguidas respondió la base que no tiene el pulso. */
  let vecesSinPulso = 0;
  /** El pulso falló la última vez que se le preguntó: hay que verlo responder antes de que alguien vuelva a esperarlo. */
  let enDuda = false;

  const turnos = () => [...suscritas.values()];

  /** Espera a `promesa` a lo sumo `ms`. Si no termina a tiempo, o revienta, sigue con `siNo`. */
  function conTope<T>(promesa: Promise<T>, ms: number, siNo: T): Promise<T> {
    return new Promise((listo) => {
      const cancelar = entorno.enUnRato(() => listo(siNo), ms);
      const terminar = (valor: T) => {
        cancelar();
        listo(valor);
      };
      promesa.then(terminar, () => terminar(siNo));
    });
  }

  function programar() {
    cancelarReloj?.();
    cancelarReloj = null;
    const falta = faltaParaLatir(turnos(), entorno.visible(), entorno.ahora());
    if (falta !== null) cancelarReloj = entorno.enUnRato(() => void latir(null), falta);
  }

  /** Anota cómo respondió el pulso, y devuelve lo que trajo (`null` si no hay pulso). */
  function anotar(respuesta: RespuestaDelPulso): Latido | null {
    if ("latido" in respuesta) {
      vecesSinPulso = 0;
      enDuda = false;
      sinPulsoHasta = 0;
      return respuesta.latido;
    }
    // Dos peticiones del mismo latido (dos sedes) que dicen lo mismo cuentan como una.
    if (enDuda && entorno.ahora() < sinPulsoHasta) return null;
    enDuda = true;
    const espera = "sinPulso" in respuesta ? Math.min(MS_SIN_PULSO * 2 ** vecesSinPulso++, MS_SIN_PULSO_MAXIMO) : MS_TRAS_FALLO;
    sinPulsoHasta = entorno.ahora() + espera;
    return null;
  }

  async function responder(peticion: Peticion, topeMs: number): Promise<Latido | null> {
    if (entorno.ahora() < sinPulsoHasta) return null;
    // Una petición que revienta o que no responde es un pulso que falló: cada pieza pregunta por su cuenta, como siempre.
    const respuesta = conTope<RespuestaDelPulso>(entorno.pedir(peticion, topeMs), topeMs, { fallo: true });
    if (!enDuda) return anotar(await respuesta);
    // La sonda: una sola a la vez, y nadie la espera. Si responde, el próximo latido ya vuelve a ser del pulso.
    sinPulsoHasta = entorno.ahora() + topeMs;
    void respuesta.then((r) => {
      sinPulsoHasta = 0;
      anotar(r);
    });
    return null;
  }

  /** Un latido. `urgentes`: piezas que se atienden ya aunque no les toque (acaban de llegar, o la pestaña volvió). */
  async function latir(urgentes: Set<number> | null) {
    if (latiendo) {
      if (urgentes) enEspera = new Set([...(enEspera ?? []), ...urgentes]);
      return;
    }
    latiendo = true;
    cancelarReloj?.();
    cancelarReloj = null;
    try {
      const ahora = entorno.ahora();
      const visible = entorno.visible();
      for (const id of urgentes ?? []) {
        const s = suscritas.get(id);
        if (s) s.toca = ahora;
      }
      const ids = aQuienesLesToca(turnos(), visible, ahora);
      const atendidas = ids.map((id) => suscritas.get(id)).filter((s): s is Suscrita => s !== undefined);
      if (atendidas.length === 0) return;
      // La próxima vez se cuenta desde que le tocaba, no desde que el temporizador llegó ni desde que la base respondió: ni un
      // temporizador que llega tarde ni un latido lento corren el compás de nadie (como un `setInterval`). A quien se atendió antes de
      // tiempo (por ir al paso de otra pieza), o a quien se le pasó un periodo entero, se le cuenta desde ahora.
      for (const s of atendidas) s.toca = proximaVez(s.toca, s.pedido.cadaMs, ahora);
      const peticiones = agrupar(atendidas);
      const topeMs = Math.min(MS_TOPE_DE_UN_LATIDO, compas(turnos(), visible) ?? MS_TOPE_DE_UN_LATIDO);
      // Si la sesión no se puede leer a tiempo se sigue como si la hubiera (lo mismo que responde `haySesion` cuando no la puede leer): la
      // base rechaza sola a quien no la tiene. Lo que tardó sale del mismo tope, para que el latido entero no pase de un compás.
      const conSesion = await conTope(entorno.haySesion(), topeMs, true);
      const queda = Math.max(0, topeMs - (entorno.ahora() - ahora));
      const latidos = await Promise.all(peticiones.map((peticion) => (conSesion && queda > 0 ? responder(peticion, queda) : null)));
      const viajeMs = entorno.ahora() - ahora;
      peticiones.forEach((peticion, i) => {
        for (const id of peticion.ids) {
          const s = suscritas.get(id);
          if (!s) continue;
          // Sin latido (`null`) la pieza pregunta directo, un viaje, como siempre: no hay nada que adelantar.
          if (latidos[i] !== null) s.toca -= adelanto(s.pedido, viajeMs);
          try {
            s.oyente(latidos[i], ahora);
          } catch (error) {
            // Una pieza que revienta no deja sin latido a las demás; su error sale igual, por fuera del latido.
            entorno.enUnRato(() => {
              throw error;
            }, 0);
          }
        }
      });
    } finally {
      latiendo = false;
      if (enEspera) {
        const urgentesAhora = enEspera;
        enEspera = null;
        void latir(urgentesAhora);
      } else {
        programar();
      }
    }
  }

  /** Un latido ya para estas piezas. Las que lo piden en el mismo instante (las que se montan juntas con una pantalla) van en un viaje. */
  function latirYa(ids: Iterable<number>) {
    if (porLatirYa) {
      for (const id of ids) porLatirYa.add(id);
      return;
    }
    porLatirYa = new Set(ids);
    entorno.enUnRato(() => {
      const urgentes = porLatirYa;
      porLatirYa = null;
      if (urgentes) void latir(urgentes);
    }, 0);
  }

  /** La pestaña volvió: todas las piezas que pueden latir se atienden ya (el aviso de «a la vista» y el de «foco» llegan juntos: uno). */
  function alVolver() {
    const visible = entorno.visible();
    latirYa(turnos().filter((t) => visible || t.pedido.oculta === true).map((t) => t.id));
  }

  return {
    /** Suscribe una pieza. Late al llegar. Devuelve cómo soltarla y cómo pedir un latido suyo ya. */
    suscribir(pedido: Pedido, oyente: OyenteDelPulso): { soltar: () => void; latirYa: () => void } {
      const id = siguienteId++;
      suscritas.set(id, { id, pedido, oyente, toca: entorno.ahora() });
      // Ocultarse cambia el compás (solo quedan las estaciones): el reloj se vuelve a programar.
      if (!dejarDeEscuchar) dejarDeEscuchar = entorno.alCambiarLaPestana(alVolver, programar);
      latirYa([id]);
      return {
        soltar() {
          suscritas.delete(id);
          if (suscritas.size === 0) {
            cancelarReloj?.();
            cancelarReloj = null;
            dejarDeEscuchar?.();
            dejarDeEscuchar = null;
          } else if (!latiendo) {
            programar();
          }
        },
        latirYa() {
          if (suscritas.has(id)) latirYa([id]);
        },
      };
    },
  };
}
