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
 *   · Un pulso que falló está EN DUDA: pasado su rato se le vuelve a preguntar, pero nadie lo espera (`probar`). Las piezas siguen por su
 *     cuenta hasta verlo responder. Así un pulso colgado atrasa a las piezas una vez, no una vez cada 30 s.
 *   · El tiempo se cuenta con un reloj que solo avanza, no con la hora del equipo.
 *
 * Y CUANDO EL PULSO FALLA, NADIE INSISTE (2026-12-30). Un pulso que no respondió, o que respondió mal, casi siempre es una base lenta.
 * Hasta ese día cada pieza volvía entonces a su sondeo suelto al ritmo de siempre: 51 peticiones por minuto por pestaña de Vender en
 * vez de 19, contra una base que ya no daba abasto. Ahora:
 *   · Cada pieza pregunta por su cuenta cada vez más ESPACIADO: al fallar, ya (para que un tropiezo de la red no se note); después, al
 *     doble de su periodo, al doble de eso, y así hasta una vez por minuto, con un desfase al azar (`esperaDeRespaldo`).
 *   · Al pulso se lo vuelve a probar PRONTO la primera vez —al compás de la pestaña, 5 o 10 s— y después al doble cada vez, hasta una
 *     vez por minuto (`esperaCreciente`), con todas las piezas en una petición. En cuanto responde, cada pieza recibe lo suyo en ESE
 *     viaje y vuelve a su ritmo de siempre, sin esperar el turno que tenía. La primera prueba va pronto porque una sola falla casi
 *     siempre es un tropiezo (la red de la tienda, el celular que vuelve de estar guardado): así cuesta un compás y no medio minuto.
 *   · Volver a la pestaña, a la ventana o a la red no manda a cada pieza a preguntar por su cuenta: prueba el pulso.
 * Que la base responda que NO (no tiene el pulso, esta cuenta no puede llamarlo, o la función está rota y devuelve un error) es otra
 * cosa: la base respondió, no está lenta, y cada pieza sigue a su ritmo de siempre (`leerRespuestaDelPulso`).
 *
 * Y SI LO QUE FALLA ES LA PREGUNTA DE UNA PIEZA (lo que va a buscar después del latido, o lo que pregunta por su cuenta), la pieza se
 * lo dice al pulso (`anotar`) y el pulso espacia SUS latidos con la misma regla. Cada pedido de sondeo se corta a los 10 s
 * (`corteDeSondeo`): sin esto, una lectura que antes se quedaba colgada un minuto pasaría a repetirse en cada latido.
 */
import {
  adelanto,
  aQuienesLesToca,
  agrupar,
  compas,
  esperaCreciente,
  esperaDeRespaldo,
  faltaParaLatir,
  lesTocaPorSuCuenta,
  proximaVez,
  type Latido,
  type Pedido,
  type Peticion,
  type Turno,
} from "./pulso-de-pestana-reglas";
import { esFalloDeLaBase } from "./base-caida-reglas";

/** Lo que responde la base a una petición del pulso. */
export type RespuestaDelPulso =
  | { latido: Latido }
  /** La base no tiene la función (o esta cuenta no puede llamarla): no vale la pena insistir por un rato. */
  | { sinPulso: true }
  /** No respondió, o respondió otra cosa. */
  | { fallo: true };

/** Lo que devolvió supabase-js a la petición del pulso: lo justo para saber si la base respondió. */
export type ResultadoDeLaBase = { data: unknown; error: { code?: string | null; message?: string } | null; status: number };

/**
 * Cómo se lee lo que devolvió `fn_pulso`. La pregunta no es «¿salió bien?» sino «¿la base RESPONDIÓ?»:
 *   · Respondió un latido: se reparte.
 *   · Respondió que NO: no tiene la función (PGRST202), esta cuenta no puede llamarla (42501), o la función está rota —una migración le
 *     quitó algo que usaba y la base devuelve un error con su código en milisegundos (un 4xx), o devuelve algo que no es un latido—.
 *     La base no está lenta: la pestaña queda SIN PULSO y cada pieza sigue por su cuenta a su ritmo de siempre. Leerlo como una caída
 *     dejaría a todas las pestañas a una pregunta por minuto con la base perfecta, sin que nada avise.
 *   · NO respondió: la misma lectura que usa todo el ERP (`esFalloDeLaBase`, ADR-0450: sin red o cortada por tiempo, un 5xx, un 429, o
 *     un código con que la base dice que no da abasto, venga con el estado que venga). El pulso FALLA, y nadie insiste.
 *   · Lo que no es ni lo uno ni lo otro se vuelve a probar pronto, como una falla: una sesión vencida (401, se arregla sola al
 *     renovarse), un 408, o un 4xx SIN código (lo devuelve la puerta de entrada, no la base).
 * Ante la duda es «falla»: espaciar de más atrasa un rato; insistirle a una base que no da abasto la termina de tumbar.
 */
export function leerRespuestaDelPulso(respuesta: ResultadoDeLaBase): RespuestaDelPulso {
  const { data, error, status } = respuesta;
  if (!error) {
    if (data !== null && typeof data === "object" && !Array.isArray(data)) return { latido: data as Latido };
    // Un 200 con otra cosa es la función respondiendo mal; cualquier otro estado sin error no vino de la base.
    return status === 200 ? { sinPulso: true } : { fallo: true };
  }
  if (esFalloDeLaBase(respuesta)) return { fallo: true };
  const codigo = typeof error.code === "string" ? error.code : "";
  if (codigo === "PGRST202" || codigo === "42501") return { sinPulso: true };
  const esUnNo = codigo !== "" && status >= 400 && status < 500 && status !== 401 && status !== 408;
  return esUnNo ? { sinPulso: true } : { fallo: true };
}

export type EntornoDelPulso = {
  /** Le pide un latido a la base. Si no responde en `topeMs`, lo corta y responde `fallo`. */
  pedir: (peticion: Peticion, topeMs: number) => Promise<RespuestaDelPulso>;
  haySesion: () => Promise<boolean>;
  /** ¿La pestaña está a la vista? */
  visible: () => boolean;
  /** Un reloj que solo avanza, en ms. Nunca la hora del equipo: si se corrige hacia atrás, el pulso se quedaría mudo hasta volver a ella. */
  ahora: () => number;
  /** Un número al azar entre 0 y 1: el desfase de las esperas cuando el pulso falla, para que las pestañas no vuelvan a preguntar todas a la vez. */
  azar: () => number;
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
/**
 * Tras una prueba del pulso que no se pudo hacer (sin sesión, o reventó antes de salir) se espera esto para volver a mirar. La espera
 * tras una prueba que FALLÓ es otra: el compás de la pestaña la primera vez y el doble cada vez, hasta un minuto (`anotarRespuestas`).
 * Hasta el 2026-12-30 esta era también la espera tras toda falla. Mientras cada pieza seguía a su ritmo no costaba nada; con las
 * piezas espaciadas, cada tropiezo de la red habría dejado la pantalla medio minuto a media marcha.
 */
export const MS_TRAS_FALLO = 30_000;
/**
 * Lo más que espera un latido a la base. Y nunca más que el compás: un latido que no respondió cuando ya toca el siguiente se corta, y
 * cada pieza pregunta por su cuenta. Es lo que un pulso que se cuelga atrasa a las piezas, y una sola vez (`enDuda`).
 */
export const MS_TOPE_DE_UN_LATIDO = 10_000;
/**
 * Con el pulso fallando, volver a la pestaña lo prueba ya, pero no si se lo probó hace menos que esto: quien va y viene entre ventanas
 * mientras la base está lenta no puede volverse una prueba por cada vuelta.
 */
export const MS_ENTRE_PRUEBAS_AL_VOLVER = 10_000;

/**
 * Una pieza suscrita. `sinPulso`: cuántos latidos seguidos lleva sin recibir nada porque el pulso está fallando. `fallasPropias`:
 * cuántas veces seguidas dijo que le falló SU pregunta (`anotar`).
 */
type Suscrita = Turno & { oyente: OyenteDelPulso; sinPulso: number; fallasPropias: number };

/** Lo que recibe quien se suscribe: cómo soltarse, cómo pedir un latido suyo ya y cómo decir cómo le fue con su propia pregunta. */
export type SuscripcionAlPulso = {
  soltar: () => void;
  latirYa: () => void;
  /**
   * La pieza dice cómo le fue con SU pregunta a la base (la lista que fue a buscar después del latido, o lo que preguntó por su
   * cuenta). `false`: falló o se cortó a su tiempo de espera, y su próximo latido se espacia (el doble de su periodo por cada falla
   * seguida, hasta un minuto, contado desde ahora). `true`: salió bien, y vuelve a su ritmo de siempre.
   */
  anotar: (bien: boolean) => void;
};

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
  /** Con el pulso en duda: cuándo toca volver a probarlo. */
  let sinPulsoHasta = 0;
  /** Cuántas veces seguidas respondió la base que no tiene el pulso. */
  let vecesSinPulso = 0;
  /** El pulso falló la última vez que se le preguntó: hay que verlo responder antes de que alguien vuelva a esperarlo. */
  let enDuda = false;
  /** Cuántas veces seguidas FALLÓ (no respondió, o respondió mal). Con alguna, las piezas preguntan por su cuenta espaciadas. */
  let fallasSeguidas = 0;
  /** Hay una prueba del pulso en camino: no sale otra. */
  let probando = false;
  /** Cuándo se le pidió algo al pulso por última vez (un latido o una prueba). */
  let ultimoIntentoEn = Number.NEGATIVE_INFINITY;

  const turnos = () => [...suscritas.values()];
  /** ¿El pulso está fallando? No es lo mismo que «la base no tiene el pulso»: ahí cada pieza sigue a su ritmo de siempre. */
  const fallando = () => fallasSeguidas > 0;
  /** Lo que espera un latido (o una prueba) a la base: el compás de las piezas que pueden latir ahora, y nunca más que el tope. */
  const topeDeAhora = (visible: boolean) => Math.min(MS_TOPE_DE_UN_LATIDO, compas(turnos(), visible) ?? MS_TOPE_DE_UN_LATIDO);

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
    const ahora = entorno.ahora();
    let falta = faltaParaLatir(turnos(), entorno.visible(), ahora);
    // Sin ninguna pieza que pueda latir (la pestaña oculta y sin estaciones) tampoco se prueba el pulso: al volver se mira.
    if (falta === null) return;
    // En duda, el reloj suena también cuando toca probar el pulso, aunque a ninguna pieza le toque todavía.
    if (enDuda && !probando) falta = Math.min(falta, Math.max(0, sinPulsoHasta - ahora));
    cancelarReloj = entorno.enUnRato(() => void latir(null), falta);
  }

  /** Todas las piezas vuelven a su ritmo de siempre: ninguna espera más que su periodo desde ahora. */
  function volverAlRitmo() {
    const ahora = entorno.ahora();
    for (const s of suscritas.values()) {
      s.sinPulso = 0;
      s.toca = Math.min(s.toca, ahora + s.pedido.cadaMs);
    }
  }

  /**
   * Anota cómo respondió el pulso a las peticiones de un latido o de una prueba (una por sede: cuentan como un solo intento), y
   * devuelve lo que trajo cada una (`null` si no trajo nada). Con que una falle, el pulso queda en duda.
   */
  function anotarRespuestas(respuestas: readonly RespuestaDelPulso[]): (Latido | null)[] {
    const fallo = respuestas.some((r) => "fallo" in r);
    const sinPulso = respuestas.some((r) => "sinPulso" in r);
    const venianFallando = fallando();
    if (fallo) {
      enDuda = true;
      fallasSeguidas++;
      // La primera prueba, pronto: al compás de la pestaña (si era un tropiezo de la red, todo vuelve ahí). Después, el doble cada vez,
      // hasta una por minuto. Es UNA petición liviana por pestaña: lo que cuesta saber cuándo volvió la base.
      sinPulsoHasta = entorno.ahora() + esperaCreciente(topeDeAhora(entorno.visible()), fallasSeguidas, entorno.azar());
    } else {
      fallasSeguidas = 0;
      if (sinPulso) {
        enDuda = true;
        sinPulsoHasta = entorno.ahora() + Math.min(MS_SIN_PULSO * 2 ** vecesSinPulso++, MS_SIN_PULSO_MAXIMO);
      } else {
        enDuda = false;
        vecesSinPulso = 0;
        sinPulsoHasta = 0;
      }
      // La base respondió (aunque sea para decir que no tiene el pulso): no está lenta, y nadie tiene por qué seguir espaciado.
      if (venianFallando) volverAlRitmo();
    }
    return respuestas.map((r) => ("latido" in r ? r.latido : null));
  }

  /** Le pide al pulso lo de estas peticiones, sin esperar más que `topeMs` entre la sesión y la base. `null`: sin sesión, no se pidió. */
  async function pedirle(peticiones: readonly Peticion[], desde: number, topeMs: number): Promise<RespuestaDelPulso[] | null> {
    // Si la sesión no se puede leer a tiempo se sigue como si la hubiera (lo mismo que responde `haySesion` cuando no la puede leer): la
    // base rechaza sola a quien no la tiene. Lo que tardó sale del mismo tope, para que el latido entero no pase de un compás.
    const conSesion = await conTope(entorno.haySesion(), topeMs, true);
    const queda = Math.max(0, topeMs - (entorno.ahora() - desde));
    if (!conSesion || queda <= 0) return null;
    ultimoIntentoEn = desde;
    // Una petición que revienta o que no responde es un pulso que falló.
    return Promise.all(peticiones.map((peticion) => conTope<RespuestaDelPulso>(entorno.pedir(peticion, queda), queda, { fallo: true })));
  }

  /** Entrega a cada pieza lo que trajo su petición (o `null`: pregunta por tu cuenta) y deja anotado cuándo le vuelve a tocar. */
  function repartir(peticiones: readonly Peticion[], latidos: readonly (Latido | null)[], pedidoEn: number) {
    const ahora = entorno.ahora();
    peticiones.forEach((peticion, i) => {
      const latido = latidos[i];
      for (const id of peticion.ids) {
        const s = suscritas.get(id);
        if (!s) continue;
        if (latido !== null) {
          s.sinPulso = 0;
          // La que ahora va a buscar lo suyo hace dos viajes: su próximo latido se adelanta lo que tardó este, si no fue lento.
          s.toca -= adelanto(s.pedido, ahora - pedidoEn);
        } else if (fallando()) {
          // El pulso está fallando: la pieza pregunta por su cuenta ahora, y la próxima vez más tarde que esta (el doble por cada vez
          // seguida, hasta un minuto). Sin sesión, o si a la base le falta el pulso, sigue a su ritmo de siempre.
          s.sinPulso++;
          s.toca = ahora + esperaDeRespaldo(s.pedido.cadaMs, s.sinPulso, entorno.azar());
        }
        try {
          s.oyente(latido, pedidoEn);
        } catch (error) {
          // Una pieza que revienta no deja sin latido a las demás; su error sale igual, por fuera del latido.
          entorno.enUnRato(() => {
            throw error;
          }, 0);
        }
      }
    });
  }

  /**
   * La prueba de un pulso en duda: se le pregunta por TODAS las piezas que pueden latir, y nadie la espera. Si responde, cada pieza
   * recibe lo suyo en ese viaje y vuelve a su ritmo; si no, nada cambia para ellas (siguen por su cuenta) y se prueba más tarde.
   * Devuelve lo que la prueba puede tardar (`null` si no salió: no hay a quién preguntarle).
   */
  function probar(desde: number, visible: boolean): number | null {
    const piezas = turnos().filter((t) => visible || t.pedido.oculta === true);
    if (piezas.length === 0) return null;
    probando = true;
    const peticiones = agrupar(piezas);
    const topeMs = topeDeAhora(visible);
    const alTerminar = (respuestas: RespuestaDelPulso[] | null) => {
      probando = false;
      if (respuestas === null) {
        // Sin sesión no se le pidió nada: ni respondió ni falló. Se mira otra vez más tarde.
        sinPulsoHasta = entorno.ahora() + MS_TRAS_FALLO;
      } else {
        const latidos = anotarRespuestas(respuestas);
        if (!enDuda) {
          // Respondió. Como en un latido cualquiera, a cada pieza le vuelve a tocar un periodo después de cuando se pidió.
          for (const { ids } of peticiones) {
            for (const id of ids) {
              const s = suscritas.get(id);
              if (s) s.toca = desde + s.pedido.cadaMs;
            }
          }
          repartir(peticiones, latidos, desde);
        }
      }
      if (!latiendo) programar();
    };
    // Si pedirla revienta de una manera que no se esperaba, es una prueba que no se pudo hacer: el pulso no queda «probando» para siempre.
    void pedirle(peticiones, desde, topeMs).then(alTerminar, () => alTerminar(null));
    return topeMs;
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
      if (enDuda && !probando && ahora >= sinPulsoHasta) probar(ahora, visible);
      for (const id of urgentes ?? []) {
        const s = suscritas.get(id);
        if (s) s.toca = ahora;
      }
      // Con el pulso fallando cada pieza va por su cuenta: se atiende solo a la que ya le tocaba (no hay viaje que compartir).
      const ids = fallando() ? lesTocaPorSuCuenta(turnos(), visible, ahora) : aQuienesLesToca(turnos(), visible, ahora);
      const atendidas = ids.map((id) => suscritas.get(id)).filter((s): s is Suscrita => s !== undefined);
      if (atendidas.length === 0) return;
      // La próxima vez se cuenta desde que le tocaba, no desde que el temporizador llegó ni desde que la base respondió: ni un
      // temporizador que llega tarde ni un latido lento corren el compás de nadie (como un `setInterval`). A quien se atendió antes de
      // tiempo (por ir al paso de otra pieza), o a quien se le pasó un periodo entero, se le cuenta desde ahora.
      for (const s of atendidas) s.toca = proximaVez(s.toca, s.pedido.cadaMs, ahora);
      const peticiones = agrupar(atendidas);
      // En duda no se le pide nada al pulso en un latido (lo prueba `probar`, a su hora): cada pieza pregunta por su cuenta.
      const respuestas = enDuda ? null : await pedirle(peticiones, ahora, topeDeAhora(visible));
      repartir(peticiones, respuestas === null ? peticiones.map(() => null) : anotarRespuestas(respuestas), ahora);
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
    if (!fallando()) {
      latirYa(turnos().filter((t) => visible || t.pedido.oculta === true).map((t) => t.id));
      return;
    }
    // Con el pulso fallando, volver no manda a cada pieza a preguntar por su cuenta (sería la ráfaga que la base lenta no aguanta):
    // se prueba el pulso ya, salvo que se lo haya probado hace un momento. Las piezas a las que ya les tocaba (la pestaña estuvo
    // atrás) esperan lo que diga esa prueba, a lo sumo lo que tarda en cortarse: si responde, se ponen al día todas con esa petición.
    const ahora = entorno.ahora();
    if (!probando && ahora - ultimoIntentoEn >= MS_ENTRE_PRUEBAS_AL_VOLVER) {
      const topeMs = probar(ahora, visible);
      if (topeMs !== null) {
        for (const s of suscritas.values()) s.toca = Math.max(s.toca, ahora + topeMs);
      }
    }
    if (!latiendo) programar();
  }

  return {
    /** Suscribe una pieza. Late al llegar. Devuelve cómo soltarla, cómo pedir un latido suyo ya y cómo decir cómo le fue con su pregunta. */
    suscribir(pedido: Pedido, oyente: OyenteDelPulso): SuscripcionAlPulso {
      const id = siguienteId++;
      suscritas.set(id, { id, pedido, oyente, toca: entorno.ahora(), sinPulso: 0, fallasPropias: 0 });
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
        anotar(bien: boolean) {
          const s = suscritas.get(id);
          if (!s) return;
          if (bien) {
            s.fallasPropias = 0;
            return;
          }
          s.fallasPropias++;
          // No se suma a la espera que ya tenga (por el pulso fallando): se toma la más lejana de las dos, y ninguna pasa de un minuto.
          // El reloj no hace falta tocarlo: el que ya estaba puesto suena antes, no encuentra a quién atender y se vuelve a programar.
          s.toca = Math.max(s.toca, entorno.ahora() + esperaDeRespaldo(s.pedido.cadaMs, s.fallasPropias, entorno.azar()));
        },
      };
    },
  };
}
