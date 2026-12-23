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
 * lista buena. Sin sesión no se sondea (`puedeSondear`); lo que la persona pide con un toque se intenta igual, para que el combo le
 * diga que no se pudo leer.
 *
 * Sin React ni red: el entorno (la lectura, el reloj, la memoria del navegador) llega de afuera y por eso se prueba solo. El hook
 * `useDeTurno` lo arma con lo real.
 */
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
  /** ¿Toca sondear ahora? La pestaña a la vista y con sesión. */
  puedeSondear: () => Promise<boolean>;
  memoria: {
    leer: (ubicacionId: string) => TurnoGuardado | null;
    guardar: (ubicacionId: string, turno: TurnoGuardado) => void;
  };
  ahora: () => Date;
  /** Un reloj que llama a `fn` cada `ms`; devuelve cómo apagarlo. */
  cadaCuanto: (fn: () => void, ms: number) => () => void;
  /** Avisa cuando vuelve la pestaña, la ventana o la red; devuelve cómo dejar de escuchar. */
  alVolver: (fn: () => void) => () => void;
};

type Sede = {
  foto: FotoDeTurno;
  /** Quién escucha y cada cuánto quiere que se pregunte. */
  oyentes: Map<() => void, number>;
  pedidas: number;
  ultimaAplicada: number;
  /** El sondeo en curso: los que llegan mientras tanto esperan ese, no piden otro. */
  sondeo: Promise<void> | null;
  cadaMs: number | null;
  apagarReloj: (() => void) | null;
  dejarDeEscuchar: () => void;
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

  async function preguntar(ubicacionId: string, sede: Sede) {
    const pedida = ++sede.pedidas;
    let filas: FilaDeTurno[] | null;
    try {
      filas = await entorno.leer(ubicacionId);
    } catch {
      // relleno-a-proposito: una lectura que revienta es una lectura que falló; el combo lo dice con `fallo`
      filas = null;
    }
    // Ya nadie escucha esta sede (o es otra tanda de oyentes): esta respuesta no es de ninguna pantalla.
    if (sedes.get(ubicacionId) !== sede) return;
    // Una lectura vieja que llega después de otra más nueva no la pisa (al abrir el combo se relee aunque haya otra en curso).
    if (pedida < sede.ultimaAplicada) return;
    if (filas === null) {
      cambiar(sede, { ...sede.foto, fallo: true });
      return;
    }
    sede.ultimaAplicada = pedida;
    cambiar(sede, { filas, cargo: true, fallo: false, deMemoria: null });
    entorno.memoria.guardar(ubicacionId, { filas, leidoEn: entorno.ahora().toISOString() });
  }

  /** El sondeo de siempre (el reloj, llegar a la pantalla, volver a la pestaña): con la pestaña a la vista, con sesión, y uno a la vez. */
  function sondear(ubicacionId: string): Promise<void> {
    const sede = sedes.get(ubicacionId);
    if (!sede) return Promise.resolve();
    if (!sede.sondeo) {
      sede.sondeo = (async () => {
        if (!(await entorno.puedeSondear()) || sedes.get(ubicacionId) !== sede) return;
        await preguntar(ubicacionId, sede);
      })().finally(() => {
        sede.sondeo = null;
      });
    }
    return sede.sondeo;
  }

  function ajustarReloj(ubicacionId: string, sede: Sede) {
    const cadaMs = sede.oyentes.size > 0 ? Math.min(...sede.oyentes.values()) : null;
    if (cadaMs === sede.cadaMs) return;
    sede.apagarReloj?.();
    sede.cadaMs = cadaMs;
    sede.apagarReloj = cadaMs === null ? null : entorno.cadaCuanto(() => void sondear(ubicacionId), cadaMs);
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
          apagarReloj: null,
          dejarDeEscuchar: entorno.alVolver(() => void sondear(ubicacionId)),
        };
        sedes.set(ubicacionId, nueva);
        sede = nueva;
      }
      const esta = sede;
      esta.oyentes.set(oyente, cadaMs);
      ajustarReloj(ubicacionId, esta);
      void sondear(ubicacionId);
      return () => {
        esta.oyentes.delete(oyente);
        if (esta.oyentes.size > 0) return ajustarReloj(ubicacionId, esta);
        // El último que se va apaga el reloj y suelta la sede: quien vuelva a escuchar arranca de la memoria del navegador.
        esta.apagarReloj?.();
        esta.apagarReloj = null;
        esta.cadaMs = null;
        esta.dejarDeEscuchar();
        if (sedes.get(ubicacionId) === esta) sedes.delete(ubicacionId);
      };
    },
    /** La foto de ahora. El mismo objeto mientras no cambie (`useSyncExternalStore` compara por referencia). */
    foto(ubicacionId: string): FotoDeTurno {
      return sedes.get(ubicacionId)?.foto ?? FOTO_SIN_TURNO;
    },
    /** Relee ya, lo pidió la persona («Actualizar lista», abrir el combo, un rechazo de la base): también con la pestaña atrás. */
    recargar(ubicacionId: string): Promise<void> {
      const sede = sedes.get(ubicacionId);
      return sede ? preguntar(ubicacionId, sede) : Promise.resolve();
    },
  };
}
