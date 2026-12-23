/**
 * Reglas del tiempo real por WebSocket (Supabase Realtime, ADR-0603; el transporte, ADR-0759). Sin React y sin red: el hook
 * `useCambiosEnVivo` las usa con el cliente del navegador, y aquí se prueban con uno de mentira.
 *
 * La idea (principio 9, «todo puede fallar»): el WebSocket solo AVISA «algo cambió en tu sede»; la pantalla sigue
 * leyendo por el camino de siempre (la huella del stock, el sello de la caja, `router.refresh`). Si el socket no
 * conecta o se cae, el sondeo de antes sigue y la pantalla funciona igual, solo que tarda unos segundos más.
 *
 * El transporte es Broadcast (ADR-0759): un disparador de la base manda el aviso al canal privado de la sede y el permiso para
 * escucharlo se comprueba una vez, al unirse. La web NO se suscribe a los cambios de las tablas («Postgres Changes», el otro
 * modo de Realtime): con una sola pestaña suscrita así, el servicio sondea todo lo que la base escribe, y eso era el 13 % de
 * su trabajo. Lo vigila la prueba de este archivo.
 */

/** Cuánto se junta una ráfaga de avisos antes de avisar a la pantalla: dos cajas que venden a la vez son dos avisos seguidos. */
export const ESPERA_JUNTAR_MS = 800;

/** Existencias vuelve a pedir toda la página (miles de filas), así que junta más: una carga de 200 tallas no la refresca 200 veces. */
export const ESPERA_JUNTAR_PAGINA_MS = 3_000;

/** Con el socket conectado el sondeo de respaldo baja a una vuelta de cada tantas (10 s × 6 = 1 min). */
export const VUELTAS_DE_RESPALDO_CONECTADO = 6;

/** Cada cuántas vueltas del sondeo toca de verdad leer: todas si el socket no está, una de seis si está. */
export function vueltasPorLectura(conectado: boolean): number {
  return conectado ? VUELTAS_DE_RESPALDO_CONECTADO : 1;
}

/** Las tablas que avisan: el evento del aviso es el nombre de la tabla (los disparadores de `20261223015000`). */
export const TABLAS_EN_VIVO = ["stock", "ventas"] as const;
export type TablaEnVivo = (typeof TABLAS_EN_VIVO)[number];

/** El canal de una sede empieza así y sigue con su `ubicacion_id`. Es el que arma `retail.fn_tiempo_real_avisar`. */
export const PREFIJO_DE_TEMA = "retail:sede:";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * El canal privado de una sede, o `null` si no hay sede o el id no es un uuid: un id raro nunca llega al servidor, y el sondeo
 * cubre. En minúsculas, como lo escribe la base.
 */
export function temaDeSede(ubicacionId: string | null | undefined): string | null {
  if (!ubicacionId || !UUID.test(ubicacionId)) return null;
  return `${PREFIJO_DE_TEMA}${ubicacionId.toLowerCase()}`;
}

/** Se escucha una sede concreta. Sin sede no hay canal (no existe uno de «todas las sedes») y queda el sondeo. */
export function sePuedeEscuchar(ubicacionId: string | null | undefined): boolean {
  return temaDeSede(ubicacionId) !== null;
}

export type Temporizador = {
  poner: (accion: () => void, ms: number) => unknown;
  quitar: (id: unknown) => void;
};

const RELOJ: Temporizador = { poner: (a, t) => setTimeout(a, t), quitar: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) };

/**
 * Junta una ráfaga de avisos en uno: el primero abre una ventana de `ms` y los que llegan dentro se absorben; al
 * cerrarse la ventana se llama `accion` una vez. Una ventana (no «esperar silencio») para que una tienda con ventas
 * seguidas nunca deje la pantalla sin actualizar.
 */
export function crearJuntador(ms: number, accion: () => void, reloj: Temporizador = RELOJ) {
  let id: unknown = null;
  return {
    avisar() {
      if (id !== null) return;
      id = reloj.poner(() => {
        id = null;
        accion();
      }, ms);
    },
    cancelar() {
      if (id === null) return;
      reloj.quitar(id);
      id = null;
    },
  };
}

export type QueHacerConUnCambio = "refrescar" | "guardar-para-despues" | "reintentar";

/**
 * Qué hace una pantalla que se vuelve a pedir entera (Existencias) cuando llega un aviso:
 * con la pestaña oculta no gasta (guarda el aviso y refresca al volver); con una hoja abierta no le cambia las cifras
 * a quien está contando o ajustando (reintenta en unos segundos); si no, refresca.
 */
export function queHacerConUnCambio({ oculta, hojaAbierta }: { oculta: boolean; hojaAbierta: boolean }): QueHacerConUnCambio {
  if (oculta) return "guardar-para-despues";
  if (hojaAbierta) return "reintentar";
  return "refrescar";
}

/** Cada cuánto se vuelve a mirar si la hoja ya se cerró. */
export const REINTENTO_CON_HOJA_MS = 4_000;

// ─── El canal de una sede: uno por pestaña, compartido por todo lo que la escucha ──────────────────────────────────────────

/** Un canal sin nadie que lo escuche se cierra pasado este rato: ir de Vender a Caja no lo cierra y lo vuelve a abrir. */
export const CIERRE_DIFERIDO_MS = 30_000;

/** Si el servidor cierra el canal (la sesión del socket venció con la pestaña dormida), se abre otro pasado este rato. */
export const REINTENTO_TRAS_CIERRE_MS = 10_000;

/** Si el servidor dice que esta cuenta no puede escuchar, no se insiste cada 10 s: se vuelve a preguntar pasado este rato. */
export const REINTENTO_SIN_PERMISO_MS = 5 * 60_000;

/**
 * Qué hacer cuando el canal deja de escuchar. `null`: nada, la librería lo reintenta sola (un corte de red, una unión que
 * tardó). Un número: se suelta el canal y se abre otro pasado ese rato, porque la librería o no lo va a reintentar (el servidor
 * lo cerró) o lo reintentaría cada 10 s para siempre (sin permiso, y cada intento es una consulta a la base).
 */
export function esperaParaReabrir(estado: string, mensaje?: string): number | null {
  if (estado === "CLOSED") return REINTENTO_TRAS_CIERRE_MS;
  if (estado === "CHANNEL_ERROR" && /unauthori[sz]ed|permission/i.test(mensaje ?? "")) return REINTENTO_SIN_PERMISO_MS;
  return null;
}

/** Lo que el canal necesita del tiempo real de Supabase. El hook lo arma con el cliente del navegador; las pruebas, con uno de mentira. */
export type TiempoReal = {
  /**
   * Deja en el socket la sesión de la persona. Un canal privado se autoriza con ella al unirse: sin esto, el primer canal de
   * una pestaña recién abierta puede salir como anónimo y el servidor lo rechaza.
   */
  autenticar: () => Promise<void>;
  /**
   * Abre el canal PRIVADO de `tema` y escucha esos eventos. Avisa cada mensaje (con su evento) y cada cambio de estado
   * (`SUBSCRIBED`, `CHANNEL_ERROR`, `TIMED_OUT`, `CLOSED`, con el mensaje del error si lo hay). Devuelve cómo cerrarlo.
   */
  abrir: (tema: string, eventos: readonly string[], alAviso: (evento: string) => void, alEstado: (estado: string, mensaje?: string) => void) => () => void;
};

export type Escucha = {
  tabla: TablaEnVivo;
  /**
   * Algo cambió en esa tabla de la sede. Se llama también cada vez que el canal queda escuchando (al abrirlo, tras un corte, o
   * al sumarse a uno ya abierto): entre que la pantalla leyó y que el canal quedó abierto pudo cambiar algo sin aviso.
   */
  alAviso: () => void;
  /** `true` mientras el canal está unido. Quien tiene un sondeo de respaldo lo espacia con esto. */
  alCambiarConexion: (conectado: boolean) => void;
};

type Canal = {
  tema: string;
  escuchas: Set<Escucha>;
  conectado: boolean;
  /** Hay una unión en curso o un canal abierto. En falso, espera su reintento o a que alguien vuelva a escuchar. */
  abierto: boolean;
  /** Cierra el canal abierto; `null` mientras se autentica o entre un cierre y su reintento. */
  cerrar: (() => void) | null;
  /** Sube cada vez que se abre o se suelta: lo que llegue de un canal ya soltado se ignora. */
  vuelta: number;
  cierre: unknown;
  reintento: unknown;
};

export type CanalesDeSede = {
  /** Empieza a escuchar una tabla de una sede; devuelve cómo dejar de escucharla. */
  escuchar: (ubicacionId: string, escucha: Escucha) => () => void;
};

/**
 * Los canales de una pestaña: UNO por sede, compartido por todo lo que escucha esa sede (Vender y la estación de impresión,
 * `stock` y `ventas`). Con Broadcast el nombre del canal ES lo que se escucha, así que dos piezas de la misma sede no pueden
 * abrir cada una el suyo: comparten el canal y cada una recibe los avisos de su tabla. Además cada unión a un canal privado es
 * una consulta de permisos a la base: una por sede y pestaña, no una por pieza.
 *
 * - Antes de unirse deja la sesión en el socket (`autenticar`).
 * - Cada vez que el canal queda escuchando avisa una vez a todos: lo que pasó mientras estaba caído se recupera.
 * - Sin nadie que escuche, el canal se cierra pasado `CIERRE_DIFERIDO_MS`.
 * - Un corte de red lo reintenta la librería. Si el servidor cierra el canal o dice «sin permiso», se suelta y se abre otro más
 *   tarde (`esperaParaReabrir`). Mientras tanto `conectado` es falso y las pantallas siguen con su sondeo de respaldo.
 */
export function crearCanalesDeSede(tiempoReal: TiempoReal, reloj: Temporizador = RELOJ): CanalesDeSede {
  const canales = new Map<string, Canal>();

  const ponerConexion = (canal: Canal, conectado: boolean) => {
    if (canal.conectado === conectado) return;
    canal.conectado = conectado;
    for (const e of [...canal.escuchas]) if (canal.escuchas.has(e)) e.alCambiarConexion(conectado);
  };

  const avisar = (canal: Canal, tabla: string | null) => {
    for (const e of [...canal.escuchas]) if (canal.escuchas.has(e) && (tabla === null || e.tabla === tabla)) e.alAviso();
  };

  const soltar = (canal: Canal) => {
    canal.vuelta++;
    canal.abierto = false;
    const cerrar = canal.cerrar;
    canal.cerrar = null;
    ponerConexion(canal, false);
    cerrar?.();
  };

  const abrir = (canal: Canal) => {
    const vuelta = ++canal.vuelta;
    canal.abierto = true;
    const vigente = () => canal.vuelta === vuelta && canales.get(canal.tema) === canal;
    const alAviso = (evento: string) => {
      if (vigente()) avisar(canal, evento);
    };
    const alEstado = (estado: string, mensaje?: string) => {
      if (!vigente()) return;
      if (estado === "SUBSCRIBED") {
        ponerConexion(canal, true);
        avisar(canal, null);
        return;
      }
      ponerConexion(canal, false);
      const espera = esperaParaReabrir(estado, mensaje);
      if (espera === null) return;
      soltar(canal);
      canal.reintento = reloj.poner(() => {
        canal.reintento = null;
        if (canales.get(canal.tema) === canal && canal.escuchas.size > 0) abrir(canal);
      }, espera);
    };
    const unirse = () => {
      if (!vigente()) return;
      const cerrar = tiempoReal.abrir(canal.tema, TABLAS_EN_VIVO, alAviso, alEstado);
      // Si el canal ya se soltó mientras se abría (un estado que llegó en el acto), se cierra aquí.
      if (vigente()) canal.cerrar = cerrar;
      else cerrar();
    };
    // Con sesión en el socket o sin ella se intenta unir: sin ella el servidor dice «sin permiso» y se reintenta más tarde.
    Promise.resolve()
      .then(() => tiempoReal.autenticar())
      .then(unirse, unirse)
      .catch((error: unknown) => {
        // Abrir el canal lanzó (no es un corte de red: esos llegan como estado). La pantalla sigue con su sondeo; el canal queda
        // suelto para que el próximo que escuche lo intente, y el error se deja a la vista.
        if (vigente()) soltar(canal);
        console.error("[en vivo] no se pudo abrir el canal de la sede", error);
      });
  };

  const dejar = (canal: Canal, escucha: Escucha) => {
    canal.escuchas.delete(escucha);
    if (canal.escuchas.size > 0 || canal.cierre !== null) return;
    canal.cierre = reloj.poner(() => {
      canal.cierre = null;
      if (canal.escuchas.size > 0 || canales.get(canal.tema) !== canal) return;
      canales.delete(canal.tema);
      if (canal.reintento !== null) {
        reloj.quitar(canal.reintento);
        canal.reintento = null;
      }
      soltar(canal);
    }, CIERRE_DIFERIDO_MS);
  };

  return {
    escuchar(ubicacionId, escucha) {
      const tema = temaDeSede(ubicacionId);
      if (tema === null) return () => {};
      let canal = canales.get(tema);
      if (!canal) {
        canal = { tema, escuchas: new Set(), conectado: false, abierto: false, cerrar: null, vuelta: 0, cierre: null, reintento: null };
        canales.set(tema, canal);
      }
      const elCanal = canal;
      if (elCanal.cierre !== null) {
        reloj.quitar(elCanal.cierre);
        elCanal.cierre = null;
      }
      elCanal.escuchas.add(escucha);
      if (elCanal.conectado) {
        // El canal ya estaba abierto (lo dejó otra pantalla de la misma sede): para esta pieza es «recién conectado».
        escucha.alCambiarConexion(true);
        escucha.alAviso();
      } else if (!elCanal.abierto && elCanal.reintento === null) {
        abrir(elCanal);
      }
      let dejado = false;
      return () => {
        if (dejado) return;
        dejado = true;
        dejar(elCanal, escucha);
      };
    },
  };
}
