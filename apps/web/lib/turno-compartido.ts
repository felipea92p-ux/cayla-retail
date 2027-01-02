/**
 * Quién está de turno, leído UNA vez por pestaña y sede y repartido a todos los combos «Responsable» que estén montados (ADR-0758).
 *
 * EL PROBLEMA. Cada `useResponsable()` ponía su propio reloj de 20 s contra `fn_asesoras_de_turno`: una pantalla con el combo de la
 * página y el de una hoja abierta preguntaba lo mismo dos veces, y cada uno guardaba su copia (un combo podía decir «en pausa» y el
 * de al lado «presente» durante unos segundos). Medido el 2026-12-22: 3.863 preguntas al día.
 *
 * AQUÍ vive la lista, no en cada hook: el primero que escucha una sede arranca el reloj y el último lo apaga. Lo que la persona nota
 * no cambia: cada combo que se monta pregunta al llegar, se vuelve a preguntar cada 20 s con la pestaña a la vista, al volver a la
 * pestaña, a la ventana o a la red, y «Actualizar lista» o abrir el combo preguntan ya. Una lectura que falla conserva la última
 * lista buena. Sin sesión el sondeo no sale (la base lo rechazaría) y el combo lo dice igual que cuando lo rechazaba: «no se pudo leer».
 * Lo que la persona pide con un toque se intenta igual.
 *
 * EL RELOJ ES EL PULSO DE LA PESTAÑA (`fn_pulso`, ADR-0758). En cada latido llega una HUELLA de quién está de turno: un texto corto que
 * cambia cuando cambia algo de lo que la lista lee (una marca, una jornada, una persona). Con la misma huella de la última lista
 * confirmada no se le pregunta nada a la base; con otra, se baja la lista. Sin huella (no hay pulso, no la pudo dar, o hay alguien que
 * marcó asistencia y todavía no llega de Dynamic, que solo la lista trae) se baja la lista en cada vuelta, como antes.
 *
 * La huella se recuerda solo si la lista quedó entre dos huellas iguales: se pide otra justo después de bajarla. Si en medio algo
 * cambió, las dos no coinciden y la próxima vuelta baja la lista otra vez: la pantalla no se queda con una lista intermedia (la misma
 * regla de la huella del stock). Esa confirmación se intenta UNA vez por vuelta: una huella que no se queda quieta cuesta, como mucho,
 * lo de antes (la lista en cada vuelta), nunca una ráfaga de preguntas.
 *
 * LA MIRADA DE RESPALDO. La huella es una copia de lo que la lista lee, y parte de eso vive en Dynamic, que cambia sin avisar aquí. Por
 * si un día la huella dejara de ver algo, la lista se baja igual una vez por minuto aunque la huella no haya cambiado (antes, tres).
 *
 * UNA LISTA QUE NO BAJA NO SE REPITE EN CADA VUELTA (2026-12-30). Cada lectura le dice al reloj cómo le fue (`anotar`): la que falla
 * (la base no respondió, o se cortó a su tiempo de espera) espacia la vuelta que sigue —40 s, y de ahí cada minuto— hasta que una
 * salga bien. Antes se reintentaba cada 20 s, pasara lo que pasara. Lo que la persona pide con un toque se intenta igual, ya.
 *
 * Sin React ni red: el entorno (la lectura, el reloj, la memoria del navegador) llega de afuera y por eso se prueba solo. El hook
 * `useDeTurno` lo arma con lo real.
 */
import { tocaMiradaDeRespaldo } from "./pulso-de-pestana-reglas";
import { turnoGuardadoVigente, type FilaDeTurno, type TurnoGuardado } from "./responsable-reglas";

export type FotoDeTurno = {
  /** La última lectura buena de `fn_asesoras_de_turno` (vacía hasta la primera). */
  filas: FilaDeTurno[];
  /** Ya llegó al menos una lectura buena (o la lista viene de la memoria del navegador). */
  cargo: boolean;
  /** La última lectura falló (se conserva la lista anterior, si la había). */
  fallo: boolean;
  /** La lista viene de la memoria de este navegador (pantalla abierta sin red, ADR-0210): la hora de esa lectura. */
  deMemoria: string | null;
};

/** Lo que ve quien todavía no escucha ninguna sede (y lo que dibuja el servidor). Siempre el mismo objeto. */
export const FOTO_SIN_TURNO: FotoDeTurno = { filas: [], cargo: false, fallo: false, deMemoria: null };

export type EntornoDeTurno = {
  /** Le pregunta a la base quién está de turno en la sede. `null` si no se pudo. */
  leer: (ubicacionId: string) => Promise<FilaDeTurno[] | null>;
  /** ¿La pestaña está a la vista? Oculta no se sondea. */
  visible: () => boolean;
  /** ¿Este navegador tiene sesión? */
  haySesion: () => Promise<boolean>;
  memoria: {
    leer: (ubicacionId: string) => TurnoGuardado | null;
    guardar: (ubicacionId: string, turno: TurnoGuardado) => void;
  };
  /** La hora del equipo: para anotar cuándo se leyó la lista y saber si la que recuerda el navegador todavía sirve. */
  ahora: () => Date;
  /** El reloj del pulso, en ms (solo avanza): con él se comparan la lista y las huellas. Nunca la hora del equipo, que se corrige. */
  ms: () => number;
  /**
   * El reloj de una sede: llama a `alLatir` al arrancar, cada `cadaMs` con la pestaña a la vista y al volver la pestaña, la ventana o la
   * red, con la huella de turno de ese instante (o `null` si no hay) y cuándo se pidió (con el reloj de `ms`). Devuelve cómo
   * apagarlo, cómo pedir un latido ya y cómo decirle si la lectura de la lista salió bien (`anotar`: con una que falla, el reloj
   * espacia la vuelta que sigue).
   */
  reloj: (ubicacionId: string, cadaMs: number, alLatir: (huella: string | null, pedidoEn: number) => void) => RelojDeTurno;
};

type RelojDeTurno = { soltar: () => void; latirYa: () => void; anotar?: (bien: boolean) => void };

type Sede = {
  foto: FotoDeTurno;
  /** Quién escucha y cada cuánto quiere que se pregunte. */
  oyentes: Map<() => void, number>;
  pedidas: number;
  ultimaAplicada: number;
  /** El sondeo en curso: los que llegan mientras tanto esperan ese, no piden otro. */
  sondeo: Promise<boolean> | null;
  cadaMs: number | null;
  reloj: RelojDeTurno | null;
  /** La huella de la última lista confirmada: con la misma, no se baja de nuevo. */
  huellaVista: string | null;
  /** La huella con la que se bajó la última lista, a la espera de que la siguiente diga lo mismo. */
  huellaPorConfirmar: string | null;
  /** Cuándo llegó la última lista buena (ms): con la misma huella, pasado un minuto se baja igual. */
  leidaMs: number | null;
  /** Se está bajando la lista porque la huella cambió: los latidos que lleguen mientras tanto no piden otra. */
  bajando: boolean;
};

const mismasFilas = (a: readonly FilaDeTurno[], b: readonly FilaDeTurno[]) =>
  a.length === b.length &&
  a.every((f, i) => {
    const g = b[i];
    return f.persona_id === g.persona_id && f.nombre_corto === g.nombre_corto && f.estado_ahora === g.estado_ahora && f.es_de_esta_sede === g.es_de_esta_sede;
  });

export function crearTurnoCompartido(entorno: EntornoDeTurno) {
  const sedes = new Map<string, Sede>();

  /** Cambia la foto y avisa, solo si de verdad dice otra cosa: una lectura igual a la anterior no repinta ningún combo. */
  function cambiar(sede: Sede, nueva: FotoDeTurno) {
    const v = sede.foto;
    if (v.cargo === nueva.cargo && v.fallo === nueva.fallo && v.deMemoria === nueva.deMemoria && mismasFilas(v.filas, nueva.filas)) return;
    sede.foto = nueva;
    for (const oyente of [...sede.oyentes.keys()]) oyente();
  }

  /** Le pregunta la lista a la base. Dice si llegó una lectura buena y se aplicó. */
  async function preguntar(ubicacionId: string, sede: Sede): Promise<boolean> {
    const pedida = ++sede.pedidas;
    let filas: FilaDeTurno[] | null;
    try {
      filas = await entorno.leer(ubicacionId);
    } catch {
      // relleno-a-proposito: una lectura que revienta es una lectura que falló; el combo lo dice con `fallo`
      filas = null;
    }
    // Ya nadie escucha esta sede (o es otra tanda de oyentes): esta respuesta no es de ninguna pantalla.
    if (sedes.get(ubicacionId) !== sede) return false;
    // El reloj se entera de cómo le fue a la lectura: si falló, la vuelta que sigue se espacia; si salió bien, vuelve a su ritmo.
    sede.reloj?.anotar?.(filas !== null);
    // Una lectura vieja que llega después de otra más nueva no la pisa (al abrir el combo se relee aunque haya otra en curso).
    if (pedida < sede.ultimaAplicada) return false;
    if (filas === null) {
      cambiar(sede, { ...sede.foto, fallo: true });
      return false;
    }
    sede.ultimaAplicada = pedida;
    sede.leidaMs = entorno.ms();
    cambiar(sede, { filas, cargo: true, fallo: false, deMemoria: null });
    entorno.memoria.guardar(ubicacionId, { filas, leidoEn: entorno.ahora().toISOString() });
    return true;
  }

  /** ¿Sale el sondeo? Con la pestaña a la vista y con sesión. Sin sesión no sale, y el combo lo dice como una lectura que falló. */
  async function saleElSondeo(ubicacionId: string, sede: Sede): Promise<boolean> {
    if (!entorno.visible()) return false;
    const conSesion = await entorno.haySesion();
    if (sedes.get(ubicacionId) !== sede) return false;
    if (!conSesion) cambiar(sede, { ...sede.foto, fallo: true });
    return conSesion;
  }

  /** Baja la lista como siempre (con la pestaña a la vista, con sesión, y una a la vez). Dice si llegó una lectura buena. */
  function sondear(ubicacionId: string): Promise<boolean> {
    const sede = sedes.get(ubicacionId);
    if (!sede) return Promise.resolve(false);
    if (!sede.sondeo) {
      sede.sondeo = (async () => {
        return (await saleElSondeo(ubicacionId, sede)) && (await preguntar(ubicacionId, sede));
      })().finally(() => {
        sede.sondeo = null;
      });
    }
    return sede.sondeo;
  }

  /**
   * Un latido del reloj de la sede: la huella de turno de ese instante (`null`: no hay huella, se baja la lista como antes) y cuándo se
   * pidió.
   */
  function alLatir(ubicacionId: string, sede: Sede, huella: string | null, pedidoEn: number) {
    if (sedes.get(ubicacionId) !== sede) return;
    if (huella === null) {
      sede.huellaVista = null;
      sede.huellaPorConfirmar = null;
      void sondear(ubicacionId);
      return;
    }
    // Ya se está bajando la lista por una huella nueva: este latido no agrega nada.
    if (sede.bajando) return;
    const porConfirmar = sede.huellaPorConfirmar;
    if (porConfirmar !== null) {
      // Solo confirma una huella pedida DESPUÉS de que llegó la lista; una de antes no dice nada de ella.
      if (sede.leidaMs !== null && pedidoEn < sede.leidaMs) return;
      sede.huellaPorConfirmar = null;
      // Dice lo mismo: la lista quedó entre dos huellas iguales. Si ya es otra, algo cambió mientras se bajaba: no se persigue, la
      // próxima vuelta del reloj la baja de nuevo.
      sede.huellaVista = huella === porConfirmar ? huella : null;
      return;
    }
    if (huella === sede.huellaVista) {
      // Nada cambió. La lista se baja igual si la última lectura falló (lo que alguien pidió con un toque y no llegó: se reintenta en
      // cada vuelta, como antes) o si pasó un minuto desde la última buena (la mirada de respaldo).
      if (sede.foto.fallo || tocaMiradaDeRespaldo(sede.leidaMs, entorno.ms())) void sondear(ubicacionId);
      return;
    }
    sede.huellaVista = null;
    sede.bajando = true;
    // Una lectura NUEVA, pedida después de esta huella (no la que ya estuviera en camino, que puede ser de antes del cambio).
    void (async () => {
      let llego = false;
      try {
        llego = (await saleElSondeo(ubicacionId, sede)) && (await preguntar(ubicacionId, sede));
      } finally {
        sede.bajando = false;
      }
      if (!llego || sedes.get(ubicacionId) !== sede) return;
      sede.huellaPorConfirmar = huella;
      sede.reloj?.latirYa();
    })();
  }

  function ajustarReloj(ubicacionId: string, sede: Sede) {
    const cadaMs = sede.oyentes.size > 0 ? Math.min(...sede.oyentes.values()) : null;
    if (cadaMs === sede.cadaMs) return;
    sede.reloj?.soltar();
    sede.cadaMs = cadaMs;
    sede.reloj = cadaMs === null ? null : entorno.reloj(ubicacionId, cadaMs, (huella, pedidoEn) => alLatir(ubicacionId, sede, huella, pedidoEn));
  }

  return {
    /** Empieza a escuchar una sede. El primero arranca el reloj; cada uno que llega pregunta al llegar, como siempre. */
    suscribir(ubicacionId: string, cadaMs: number, oyente: () => void): () => void {
      let sede = sedes.get(ubicacionId);
      if (!sede) {
        // Si este navegador recuerda la lista de ESTA sede (y no está vieja), se arranca con ella mientras llega la lectura,
        // o en vez de ella si no hay red.
        const guardado = entorno.memoria.leer(ubicacionId);
        const vigente = guardado && turnoGuardadoVigente(guardado, entorno.ahora()) ? guardado : null;
        const nueva: Sede = {
          foto: vigente ? { filas: vigente.filas, cargo: true, fallo: false, deMemoria: vigente.leidoEn } : FOTO_SIN_TURNO,
          oyentes: new Map(),
          pedidas: 0,
          ultimaAplicada: 0,
          sondeo: null,
          cadaMs: null,
          reloj: null,
          huellaVista: null,
          huellaPorConfirmar: null,
          leidaMs: null,
          bajando: false,
        };
        sedes.set(ubicacionId, nueva);
        sede = nueva;
      }
      const esta = sede;
      const yaLatia = esta.reloj !== null;
      esta.oyentes.set(oyente, cadaMs);
      ajustarReloj(ubicacionId, esta);
      // Cada combo que se monta pregunta al llegar, como siempre: el reloj recién arrancado ya late solo; uno que ya latía, se le pide.
      if (yaLatia && esta.reloj) esta.reloj.latirYa();
      return () => {
        esta.oyentes.delete(oyente);
        if (esta.oyentes.size > 0) return ajustarReloj(ubicacionId, esta);
        // El último que se va apaga el reloj y suelta la sede: quien vuelva a escuchar arranca de la memoria del navegador.
        esta.reloj?.soltar();
        esta.reloj = null;
        esta.cadaMs = null;
        if (sedes.get(ubicacionId) === esta) sedes.delete(ubicacionId);
      };
    },
    /** La foto de ahora. El mismo objeto mientras no cambie (`useSyncExternalStore` compara por referencia). */
    foto(ubicacionId: string): FotoDeTurno {
      return sedes.get(ubicacionId)?.foto ?? FOTO_SIN_TURNO;
    },
    /** Relee ya, lo pidió la persona («Actualizar lista», abrir el combo, un rechazo de la base): también con la pestaña atrás. */
    async recargar(ubicacionId: string): Promise<void> {
      const sede = sedes.get(ubicacionId);
      if (sede) await preguntar(ubicacionId, sede);
    },
  };
}
