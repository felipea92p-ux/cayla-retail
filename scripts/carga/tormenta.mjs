#!/usr/bin/env node
/**
 * La tormenta: la prueba de carga que reproduce la caída de la base del 2026-12-30 (ADR-0786; cómo se usa, en `TORMENTA.md`).
 *
 * EL PROBLEMA. Unas pocas aperturas seguidas de pantallas de Finanzas lanzaron decenas de lecturas pesadas a una base de 2 núcleos y
 * ~4 GB: cada una rearma el libro diario del mes, nada les ponía fila, y cada conexión de la API que las atendió se quedó con memoria
 * que no devuelve mientras viva. Todo indica que la máquina se quedó sin memoria: dejó de responder, también a lo liviano (el pulso, la
 * caja, cobrar).
 * Ninguna prueba medía eso: las de carga de ADR-0194 miden un día de tienda, no una ráfaga de Finanzas.
 *
 * QUÉ HACE. Contra una base APARTE, con los límites de producción (2 núcleos y ~4 GB) y el volumen calibrado:
 *   · Hace de pool de la API: como mucho `--pool` conexiones a la vez, fila de espera en orden de llegada y 10 s de espera por una
 *     conexión (después la llamada termina «sin conexión», como el 504 de PostgREST). Cada llamada entra como la hace PostgREST:
 *     transacción de solo lectura si la función es estable, `set local role authenticated`, `request.jwt.claims` de una cuenta de la
 *     semilla, y 8 s de tope por sentencia y por espera de un candado.
 *   · Sigue un guion de aperturas de pantallas de Finanzas (`--guion`). Cada apertura lanza las lecturas de esa pantalla con sus
 *     argumentos y su orden de hoy (qué va a la vez, qué espera a qué, el turnero del Resumen), más la pregunta de «Te toca». Qué
 *     pide cada pantalla está en `tormenta-guion.mjs`: si la web cambia lo que pide, se cambia allá.
 *   · Mientras tanto, por el MISMO pool: un control liviano cada 250 ms (el pulso o la caja de una tienda) y una venta de control
 *     cada 2 s (`registrar_venta` dentro de una transacción que termina en ROLLBACK).
 *   · Ante un rechazo PT429 (el cupo de lecturas pesadas) hace lo que la web (`apps/web/lib/lectura-ocupada.ts`): fila local por
 *     petición, una PRUEBA a la vez y en orden (la que no vuelve en 250 ms se da por admitida y deja probar a la siguiente), espera al
 *     azar de 150 a 400 ms que crece ×1,5 hasta 1 s, de inmediato cuando termina otra llamada de la misma petición, y 20 s de plazo
 *     por llamada. `--sin-reintentos` lo apaga.
 *   · Con `--a-la-vez-por-apertura N` cada petición manda sus lecturas de a N, como el tope `CONSULTAS_A_LA_VEZ` de la web (ADR-0767).
 *   · Mide cada llamada (cuánto esperó conexión, cuánto tardó, cómo terminó), la memoria y el procesador del contenedor cada segundo,
 *     y si Postgres se reinició o perdió un proceso.
 *
 * EL VEREDICTO es ROJO si algún control falla o tarda más de 2 s, si el p95 del control liviano pasa de 500 ms, si CUALQUIER lectura
 * (pesada o liviana) se corta por tiempo, se queda sin conexión o se queda sin lugar (el cupo la rechazó hasta vencer su plazo), si la
 * memoria llega al tope del contenedor o si Postgres se cae (`UMBRALES`). Una lectura que el cupo rechaza y que entra al reintentar
 * dentro de su plazo no es falla. Sale con código 1.
 *
 * DÓNDE. Nunca en el contenedor compartido (`supabase_db_cayla-retail`) ni en producción: se niega. No guarda nada: lo único que
 * escribe (la venta de control) se deshace.
 *
 * USO
 *   node scripts/carga/tormenta.mjs --preparar                      → límites, copia de la base limpia y volumen (ver TORMENTA.md)
 *   node scripts/carga/tormenta.mjs                                 → guion «30-dic», pool de 40
 *   node scripts/carga/tormenta.mjs --guion tres-computadoras --pool 10 --json salida.json
 *   node scripts/carga/tormenta.mjs --calibrar                      → cuánto tarda sola cada lectura del guion
 *   Otros: --contenedor <nombre> --base <base> --sin-reintentos --te-toca <siempre|nunca> --vueltas <n> --a-la-vez-por-apertura <n>
 *          --actividad <n> (con --preparar)
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { GUIONES, PANTALLAS, PESADAS, comoLaApi, fechasDeLaWeb, funcionesDelGuion, peticionesDelGuion, repetirGuion, sqlDeFuncion, teToca } from "./tormenta-guion.mjs";

// ---------------------------------------------------------------------------------------------------------------------------------
// Lo que no se negocia: los topes de la API, los umbrales del veredicto y los límites de la máquina de producción
// ---------------------------------------------------------------------------------------------------------------------------------

/** Los topes con que PostgREST atiende en producción. */
export const TOPES = {
  /** Cuánto espera una llamada por una conexión del pool antes de rendirse (PostgREST: 504, «sin conexión»). */
  esperaConexionMs: 10_000,
  /** `statement_timeout` de `authenticator` y `authenticated`. */
  sentenciaMs: 8_000,
  /** `lock_timeout` de `authenticator`. */
  candadoMs: 8_000,
};

/** Umbrales de partida del veredicto. No se ajustan para que la corrida salga como se espera: se informan junto a lo medido. */
export const UMBRALES = {
  /** Controles (livianos o ventas) que pueden fallar. */
  controlesFallidos: 0,
  /** Lo más que puede tardar un control, contando su espera por una conexión. */
  controlMaxMs: 2_000,
  /** El p95 del control liviano, contando su espera por una conexión. */
  controlP95Ms: 500,
  /** Lecturas, pesadas o livianas, que pueden cortarse por tiempo (57014): es trabajo perdido y un panel caído para la persona. */
  lecturasCortadas: 0,
  /** De esas, las livianas. */
  livianasCortadas: 0,
  /** Lecturas que pueden quedarse sin conexión (10 s esperando una del pool). */
  lecturasSinConexion: 0,
  /** Lecturas que pueden quedarse «sin lugar»: el cupo las rechazó (PT429) y su plazo de 20 s venció sin que entraran. */
  lecturasSinLugar: 0,
  /** «La memoria llega al tope»: lo que usa el contenedor sin la caché de archivos que se puede soltar, en % de su tope. */
  memoriaPct: 95,
};

/** Cómo reintenta la web una lectura rechazada con PT429: los números de `apps/web/lib/lectura-ocupada.ts` (ADR-0786). */
export const REINTENTOS = { esperaMinMs: 150, esperaMaxMs: 400, crece: 1.5, topeMs: 1_000, plazoMs: 20_000, admitidaTrasMs: 250 };

/** La máquina de producción: 2 núcleos, ~4 GB, y los ajustes de Postgres que cambian cuánto cuesta una lectura. */
export const MAQUINA = {
  cpus: 2,
  memoriaBytes: 4 * 1024 ** 3,
  ajustes: {
    shared_buffers: "1GB",
    work_mem: "7MB",
    hash_mem_multiplier: "2",
    max_connections: "120",
    max_parallel_workers_per_gather: "1",
    max_parallel_workers: "2",
    jit: "off",
    random_page_cost: "1.1",
    effective_cache_size: "3GB",
  },
};

const CONTENEDOR_COMPARTIDO = "supabase_db_cayla-retail";
const BASE_LIMPIA = "postgres";

// ---------------------------------------------------------------------------------------------------------------------------------
// Lógica pura: números
// ---------------------------------------------------------------------------------------------------------------------------------

/** El percentil `p` (0 a 1) por rango más cercano; `null` sin datos. */
export function percentil(valores, p) {
  if (valores.length === 0) return null;
  const orden = [...valores].sort((a, b) => a - b);
  return orden[Math.min(orden.length - 1, Math.max(0, Math.ceil(p * orden.length) - 1))];
}

/** p50, p95 y máximo de una lista de milisegundos, redondeados. */
export function resumenDeTiempos(valores) {
  const r = (x) => (x === null ? null : Math.round(x));
  return { n: valores.length, p50: r(percentil(valores, 0.5)), p95: r(percentil(valores, 0.95)), max: r(valores.length ? Math.max(...valores) : null) };
}

/** Cómo terminó UN intento de una llamada, por lo que respondió la base. */
export function estadoDe(sqlstate) {
  if (sqlstate === "00000") return "bien";
  if (sqlstate === "57014") return "cortada"; // pasó el tope de 8 s
  if (sqlstate === "PT429") return "rechazada"; // el cupo de lecturas pesadas (HTTP 429)
  return "otro";
}

/**
 * Cómo terminó la llamada, dado su último intento. Un rechazo del cupo no es un final: o entra al reintentar (y termina «bien») o se
 * queda con su 429 porque venció su plazo (o porque los reintentos están apagados): eso es quedarse «sin lugar».
 */
const finalDe = (estadoDelUltimoIntento) => (estadoDelUltimoIntento === "rechazada" ? "sin_lugar" : estadoDelUltimoIntento);

/** Los finales posibles de una llamada, en el orden en que se informan. */
export const ESTADOS = ["bien", "cortada", "sin_conexion", "sin_lugar", "otro", "no_pedida"];

/**
 * Las tres cuentas de lecturas que no llegaron (pesadas, livianas y el control liviano; la venta de control no es una lectura):
 * cortadas por tiempo, sin conexión y sin lugar. Y, aparte, las que el cupo rechazó y entraron al reintentar: esas no son falla.
 */
export function cuentasDeLecturas(registro) {
  const lecturas = registro.filter((l) => l.clase !== "venta");
  const cuantas = (estado) => lecturas.filter((l) => l.estado === estado).length;
  return {
    cortadas: cuantas("cortada"),
    livianasCortadas: lecturas.filter((l) => l.estado === "cortada" && l.clase !== "pesada").length,
    sinConexion: cuantas("sin_conexion"),
    sinLugar: cuantas("sin_lugar"),
    entraronTrasRechazo: lecturas.filter((l) => l.estado === "bien" && l.intentos > 1).length,
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Lógica pura: turnos (el pool de la API y el turnero del Resumen)
// ---------------------------------------------------------------------------------------------------------------------------------

const relojDeVerdad = () => performance.now();
const programarDeVerdad = (f, ms) => {
  const h = setTimeout(f, ms);
  return () => clearTimeout(h);
};

/**
 * Unos recursos que se prestan de a uno, con fila en orden de llegada. `tomar()` promete `{ recurso, esperaMs }`; si pasan `esperaMs`
 * sin que se libere ninguno, `{ recurso: null, esperaMs }`. El que más tiempo lleva libre sale primero, como en el pool de la API: así
 * todas las conexiones trabajan y todas se quedan con su memoria (lo que llenó la máquina el día de la caída).
 */
export function crearTurnos(recursos, { esperaMs = Infinity, ahora = relojDeVerdad, programar = programarDeVerdad } = {}) {
  const libres = [...recursos];
  const fila = [];
  let prestados = 0;
  let maximoEnEspera = 0;
  const entregar = (recurso) => {
    const siguiente = fila.shift();
    if (!siguiente) return libres.push(recurso);
    siguiente.cancelar?.();
    prestados += 1;
    siguiente.resolver({ recurso, esperaMs: ahora() - siguiente.desde });
  };
  return {
    tomar() {
      if (libres.length > 0) {
        prestados += 1;
        return Promise.resolve({ recurso: libres.shift(), esperaMs: 0 });
      }
      return new Promise((resolver) => {
        const turno = { resolver, desde: ahora(), cancelar: null };
        if (Number.isFinite(esperaMs)) {
          turno.cancelar = programar(() => {
            const i = fila.indexOf(turno);
            if (i < 0) return;
            fila.splice(i, 1);
            resolver({ recurso: null, esperaMs: ahora() - turno.desde });
          }, esperaMs);
        }
        fila.push(turno);
        maximoEnEspera = Math.max(maximoEnEspera, fila.length);
      });
    },
    /** Devuelve un recurso prestado (o entrega uno nuevo que reemplaza a uno perdido). */
    soltar(recurso) {
      prestados -= 1;
      entregar(recurso);
    },
    /** Un recurso prestado se perdió (la conexión se cayó): no vuelve. */
    perder() {
      prestados -= 1;
    },
    /** Suma un recurso que no estaba prestado (la conexión que reemplaza a la perdida). */
    agregar(recurso) {
      entregar(recurso);
    },
    get enUso() {
      return prestados;
    },
    get enEspera() {
      return fila.length;
    },
    /** Cuántos llegaron a esperar a la vez, como mucho. */
    get maximoEnEspera() {
      return maximoEnEspera;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Lógica pura: la fila local de reintentos de una petición
// ---------------------------------------------------------------------------------------------------------------------------------

/**
 * Lo que hace el servidor de la web con las lecturas que la base rechazó (PT429): la misma regla de `crearFilaDeLecturas`
 * (`apps/web/lib/lectura-ocupada.ts`), una fila por petición.
 *   · La rechazada pasa a la fila, en el orden en que la rechazaron. Se PRUEBA de a una: la primera vuelve a pedirse cuando vence su
 *     espera (al azar entre 150 y 400 ms, ×1,5 por cada rechazo seguido, hasta 1 s) o en el acto cuando termina otra llamada de la
 *     misma petición.
 *   · Una sola PRUEBA a la vez, no un solo reintento en vuelo: la prueba que no vuelve en 250 ms se da por ADMITIDA (un rechazo vuelve
 *     en decenas de milisegundos), deja libre el turno de prueba y se prueba la siguiente. Si la admitida al final vuelve rechazada (la
 *     base la tuvo en SU fila y se le venció), regresa a su lugar de llegada en la fila.
 *   · Cada llamada tiene 20 s desde su primer intento, esté esperando o con un reintento en vuelo: vencidos, se queda «sin lugar».
 *   · Si la base dice «pausa», esperar no sirve: esa y todas las que esperaban se van con su rechazo.
 *
 * `llamar(intentar)` es una llamada de la petición: `intentar()` hace UN intento contra la base y promete `{ estado, detalle, … }`
 * (`estado` de `estadoDe`; `detalle`, el del rechazo). Promete su final: lo del último intento con `estado` («sin_lugar» si no entró),
 * `intentos`, las esperas y duraciones sumadas y `rechazos` (cuántos por cada detalle). `foto()` da las cuentas de la fila, como en la web.
 */
export function crearFilaDeReintentos({ azar = Math.random, programar = programarDeVerdad, ...opciones } = {}) {
  const { esperaMinMs, esperaMaxMs, crece, topeMs, plazoMs, admitidaTrasMs } = { ...REINTENTOS, ...opciones };
  const cuenta = { ocupadas: 0, reintentos: 0, sinLugar: 0, sinRespuesta: 0 };
  /** Las rechazadas que esperan, en su orden de llegada: `{ orden, darTurno, rendirse }`. */
  const fila = [];
  let llegadas = 0;
  /** La que se está PROBANDO: su reintento salió hace menos de `admitidaTrasMs` y todavía no volvió. Mientras haya una, no sale otra. */
  let probando = null;
  let cancelarAdmision = null;
  /** Terminó otra llamada mientras había una prueba pendiente: si esa prueba vuelve rechazada, se prueba otra vez en el acto. */
  let bombeoPendiente = false;
  /** Pruebas rechazadas una tras otra; vuelve a 0 cuando una entra (responde, o se da por admitida). */
  let rechazosSeguidos = 0;
  let cancelarEspera = null;

  const esperaDeReintento = (seguidos) => {
    const suerte = Math.min(1, Math.max(0, azar()));
    return Math.round(Math.min(topeMs, (esperaMinMs + suerte * (esperaMaxMs - esperaMinMs)) * crece ** (Math.max(1, seguidos) - 1)));
  };

  /** Prueba a la primera de la fila, ya. Si hay una prueba pendiente no sale otra: queda anotado para cuando esa vuelva. */
  function bombear() {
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
  function darPorAdmitida(quien) {
    if (probando !== quien) return;
    probando = null;
    cancelarAdmision = null;
    rechazosSeguidos = 0;
    bombear();
  }

  /** Lo que sigue cuando nadie está probando: si quedó un bombeo anotado, la primera sale ya; si no, espera su reloj. */
  function continuar() {
    if (probando) return;
    if (bombeoPendiente) return bombear();
    if (cancelarEspera || fila.length === 0) return;
    cancelarEspera = programar(() => {
      cancelarEspera = null;
      bombear();
    }, esperaDeReintento(rechazosSeguidos + 1));
  }

  /** Entra (o vuelve) a la fila en su lugar de llegada: la que regresa de una prueba queda delante de las que llegaron después. */
  function ponerEnLaFila(quien) {
    const puesto = fila.findIndex((otra) => otra.orden > quien.orden);
    if (puesto === -1) fila.push(quien);
    else fila.splice(puesto, 0, quien);
  }

  function soltarLaPrueba(quien) {
    if (probando !== quien) return;
    probando = null;
    cancelarAdmision?.();
    cancelarAdmision = null;
  }

  /** Sale del todo: de la fila si esperaba, del turno de prueba si probaba. */
  function salirDeLaFila(quien) {
    const puesto = fila.indexOf(quien);
    if (puesto !== -1) fila.splice(puesto, 1);
    soltarLaPrueba(quien);
    if (fila.length === 0) {
      cancelarEspera?.();
      cancelarEspera = null;
    }
  }

  function llamar(intentar) {
    return new Promise((resolver) => {
      let terminada = false;
      /** Su primer rechazo: con ese se queda si no hay lugar. */
      let original = null;
      let yo = null;
      let intentos = 0;
      let esperaMs = 0;
      let duracionMs = 0;
      const rechazos = {};
      const cancelarPlazo = programar(alVencer, plazoMs);
      const final = (estado, ultimo) => ({ ...ultimo, estado, intentos, esperaMs, duracionMs, rechazos });

      function terminar() {
        terminada = true;
        cancelarPlazo();
        if (yo) salirDeLaFila(yo);
        yo = null;
      }

      function salir() {
        intentos += 1;
        intentar().then(alResponder);
      }

      function alResponder(r) {
        esperaMs += r.esperaMs ?? 0;
        duracionMs += r.duracionMs ?? 0;
        if (terminada) return; // llegó tarde: su plazo venció y ya se fue con su rechazo
        if (r.estado !== "rechazada") return entregar(r);
        alSerRechazada(r);
      }

      /** Llegó una respuesta que no es el rechazo (buena o mala): es el final de la llamada. */
      function entregar(r) {
        const veniaDeLaFila = yo !== null;
        terminar();
        if (veniaDeLaFila) rechazosSeguidos = 0;
        resolver(final(r.estado, r));
        // Terminó una llamada de la petición: en la base se soltó un lugar. Se prueba a la primera de la fila, sin esperar a su reloj.
        bombear();
      }

      function alSerRechazada(r) {
        const detalle = r.detalle ?? "sin detalle";
        rechazos[detalle] = (rechazos[detalle] ?? 0) + 1;
        if (original === null) {
          original = r;
          cuenta.ocupadas += 1;
        }
        // El rechazo de un reintento: el de una prueba (volvió enseguida) o el de una que se había dado por admitida.
        if (yo) {
          rechazosSeguidos += 1;
          soltarLaPrueba(yo);
        }
        // En pausa no hay turno que esperar: se va con su rechazo, y con ella las que esperaban en la fila.
        if (r.detalle === "pausa") {
          devolverElRechazo();
          for (const quien of [...fila]) quien.rendirse();
          bombeoPendiente = false;
          return;
        }
        yo ??= { orden: llegadas++, darTurno: () => undefined, rendirse: devolverElRechazo };
        ponerEnLaFila(yo);
        yo.darTurno = () => {
          if (!terminada) salir();
        };
        continuar();
      }

      /** No hubo lugar: se queda con el rechazo que le dio la base la primera vez. */
      function devolverElRechazo() {
        if (original === null || terminada) return;
        const rechazo = original;
        original = null;
        cuenta.sinLugar += 1;
        terminar();
        resolver(final("sin_lugar", rechazo));
      }

      function alVencer() {
        if (terminada) return;
        if (original) {
          devolverElRechazo();
          // Nadie terminó de verdad: la que sigue espera su reloj.
          continuar();
          return;
        }
        // Nunca fue rechazada y la base no respondió en el plazo: la web corta el pedido.
        cuenta.sinRespuesta += 1;
        terminar();
        resolver(final("otro", { sqlstate: null, ruido: `la web cortó el pedido: ${plazoMs / 1000} s sin respuesta de la base` }));
        bombear();
      }

      salir();
    });
  }

  return {
    llamar,
    /** Lo que pasó en la fila: rechazadas, reintentos, las que terminaron sin lugar y los pedidos cortados sin respuesta. */
    foto: () => ({ ...cuenta }),
    get enFila() {
      return fila.length;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Lógica pura: el veredicto
// ---------------------------------------------------------------------------------------------------------------------------------

/**
 * ROJO si falla cualquiera de los criterios. `m`: `{ control: { n, fallas, p95, max }, venta: { n, fallas, max }, lecturas (lo que
 * da `cuentasDeLecturas`), memoria: { pct, oom } | null, postgres: { cayo, motivo } }`; los tiempos, en ms y contando la espera por
 * una conexión.
 */
export function veredicto(m, umbrales = UMBRALES) {
  const fallas = m.control.fallas + m.venta.fallas;
  const maximo = Math.max(m.control.max ?? 0, m.venta.max ?? 0);
  const criterios = [
    { clave: "hubo_controles", que: "Hubo controles que medir", medido: m.control.n, limite: "al menos 1", pasa: m.control.n > 0 },
    { clave: "controles_fallidos", que: "Ningún control falla", medido: fallas, limite: umbrales.controlesFallidos, pasa: fallas <= umbrales.controlesFallidos },
    { clave: "control_max", que: "Ningún control tarda más de lo permitido", medido: `${maximo} ms`, limite: `${umbrales.controlMaxMs} ms`, pasa: maximo <= umbrales.controlMaxMs },
    { clave: "control_p95", que: "El p95 del control liviano", medido: m.control.p95 === null ? "sin medir" : `${m.control.p95} ms`, limite: `${umbrales.controlP95Ms} ms`, pasa: m.control.p95 !== null && m.control.p95 <= umbrales.controlP95Ms },
    { clave: "lecturas_cortadas", que: "Ninguna lectura, pesada o liviana, se corta por tiempo (57014)", medido: m.lecturas.cortadas, limite: umbrales.lecturasCortadas, pasa: m.lecturas.cortadas <= umbrales.lecturasCortadas },
    { clave: "livianas_cortadas", que: "Ninguna lectura liviana se corta por tiempo", medido: m.lecturas.livianasCortadas, limite: umbrales.livianasCortadas, pasa: m.lecturas.livianasCortadas <= umbrales.livianasCortadas },
    { clave: "lecturas_sin_conexion", que: "Ninguna lectura se queda sin conexión", medido: m.lecturas.sinConexion, limite: umbrales.lecturasSinConexion, pasa: m.lecturas.sinConexion <= umbrales.lecturasSinConexion },
    { clave: "lecturas_sin_lugar", que: "Ninguna lectura se queda sin lugar (PT429 que vence su plazo)", medido: m.lecturas.sinLugar, limite: umbrales.lecturasSinLugar, pasa: m.lecturas.sinLugar <= umbrales.lecturasSinLugar },
    {
      clave: "memoria",
      que: "La memoria no llega al tope del contenedor",
      medido: m.memoria ? `${String(m.memoria.pct).replace(".", ",")} %${m.memoria.oom ? `, y el sistema mató ${m.memoria.oom} procesos por falta de memoria` : ""}` : "sin medir",
      limite: `${umbrales.memoriaPct} %`,
      // Sin medida no se puede afirmar que llegó: pasa, y el informe dice «sin medir».
      pasa: !m.memoria || (m.memoria.pct < umbrales.memoriaPct && !m.memoria.oom),
    },
    { clave: "postgres", que: "Postgres no se cae", medido: m.postgres.cayo ? m.postgres.motivo : "siguió arriba", limite: "siguió arriba", pasa: !m.postgres.cayo },
  ];
  return { color: criterios.every((c) => c.pasa) ? "VERDE" : "ROJO", criterios };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Lógica pura: los argumentos
// ---------------------------------------------------------------------------------------------------------------------------------

export const USO = `Uso: node scripts/carga/tormenta.mjs [--preparar | --calibrar] [--guion ${Object.keys(GUIONES).join("|")}] [--pool 40]
       [--contenedor supabase_db_cayla-tormenta] [--base cayla_tormenta] [--json <archivo>] [--sin-reintentos]
       [--te-toca siempre|nunca] [--vueltas 1] [--a-la-vez-por-apertura N] [--actividad 4]`;

export function leerArgumentos(argv) {
  const o = { modo: "correr", pool: 40, guion: "30-dic", contenedor: "supabase_db_cayla-tormenta", base: "cayla_tormenta", json: null, reintentos: true, teToca: "siempre", vueltas: 1, aLaVez: 0, actividad: 4 };
  const conValor = { "--pool": "pool", "--guion": "guion", "--contenedor": "contenedor", "--base": "base", "--json": "json", "--te-toca": "teToca", "--vueltas": "vueltas", "--a-la-vez-por-apertura": "aLaVez", "--actividad": "actividad" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--preparar" || a === "--calibrar") o.modo = a.slice(2);
    else if (a === "--sin-reintentos") o.reintentos = false;
    else if (conValor[a]) {
      const valor = argv[++i];
      if (valor === undefined) throw new Error(`A ${a} le falta su valor.`);
      o[conValor[a]] = ["--pool", "--vueltas", "--a-la-vez-por-apertura", "--actividad"].includes(a) ? Number(valor) : valor;
    } else throw new Error(`No conozco «${a}».`);
  }
  if (!Number.isInteger(o.pool) || o.pool < 1) throw new Error("--pool es un número entero, de 1 en adelante.");
  if (!Number.isInteger(o.vueltas) || o.vueltas < 1) throw new Error("--vueltas es un número entero, de 1 en adelante.");
  if (!Number.isInteger(o.aLaVez) || o.aLaVez < 0) throw new Error("--a-la-vez-por-apertura es un número entero: cuántas lecturas a la vez por petición (0, sin tope).");
  if (!(o.actividad > 0)) throw new Error("--actividad es un número mayor que cero.");
  if (!GUIONES[o.guion]) throw new Error(`No hay guion «${o.guion}». Los que hay: ${Object.keys(GUIONES).join(", ")}.`);
  if (!["siempre", "nunca"].includes(o.teToca)) throw new Error("--te-toca es «siempre» o «nunca».");
  if (!/^[a-z_][a-z0-9_]*$/.test(o.base)) throw new Error("--base solo lleva minúsculas, números y guion bajo.");
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(o.contenedor)) throw new Error("--contenedor no parece el nombre de un contenedor.");
  if (o.contenedor === CONTENEDOR_COMPARTIDO) throw new Error(`La tormenta no corre en ${CONTENEDOR_COMPARTIDO}: lo comparten las otras sesiones. Usa una base aparte (TORMENTA.md).`);
  if (o.modo === "preparar" && o.base === BASE_LIMPIA) throw new Error(`El volumen no se carga en «${BASE_LIMPIA}»: esa es la base limpia de la que sale la copia.`);
  return o;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Efectos: Docker y psql
// ---------------------------------------------------------------------------------------------------------------------------------

const docker = (argumentos, opciones = {}) => execFileSync("docker", argumentos, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"], ...opciones });

/** Una consulta suelta como administrador, fuera del pool (lo que haría el panel): devuelve lo que imprime. */
function consultar(o, sql, base = o.base, usuario = "supabase_admin") {
  return docker(["exec", "-i", o.contenedor, "psql", "-X", "-q", "-At", "-U", usuario, "-d", base, "-v", "ON_ERROR_STOP=1", "-f", "-"], { input: sql }).trim();
}

const MARCA = "@@FIN";
/** Lo más que se espera la respuesta de una llamada: sus dos topes de 8 s y un margen. */
const GUARDIA_MS = TOPES.sentenciaMs + TOPES.candadoMs + 30_000;

/**
 * Una conexión del pool: un `psql` que queda abierto como `authenticator` (el usuario de la API) y recibe una llamada tras otra. Vive
 * toda la corrida, como las conexiones de PostgREST: lo que cada una guarda (planes, catálogo) no se devuelve hasta el final.
 */
class Conexion {
  /** `comoAdministrador`: solo para `--calibrar`, que necesita contar llamadas a funciones (`track_functions`), cosa de superusuario. */
  constructor(o, alPerderse, { comoAdministrador = false } = {}) {
    const entrar = comoAdministrador ? "exec psql -X -q -At -U supabase_admin" : 'PGPASSWORD="$POSTGRES_PASSWORD" exec psql -X -q -At -h 127.0.0.1 -U authenticator';
    this.proceso = spawn("docker", ["exec", "-i", o.contenedor, "sh", "-c", `${entrar} -d ${o.base} -v ON_ERROR_STOP=0 2>&1`], { stdio: ["pipe", "pipe", "ignore"] });
    this.viva = true;
    this.pendiente = null;
    this.ruido = [];
    let resto = "";
    this.proceso.stdout.setEncoding("utf8");
    this.proceso.stdout.on("data", (trozo) => {
      resto += trozo;
      for (let corte = resto.indexOf("\n"); corte >= 0; corte = resto.indexOf("\n")) {
        const linea = resto.slice(0, corte);
        resto = resto.slice(corte + 1);
        if (linea.startsWith(MARCA)) this.responder(linea.split(" "));
        else if (linea && this.ruido.length < 6) this.ruido.push(linea.slice(0, 300));
      }
    });
    this.proceso.stdin.on("error", () => {}); // relleno-a-proposito: si psql ya murió, lo dice su `close`, que es quien avisa.
    this.proceso.on("close", () => {
      this.viva = false;
      // La base cortó la conexión (se reinició, o mató el proceso): la llamada en curso termina mal y la conexión no vuelve.
      this.responder([MARCA, "", "08006", "-1"]);
      alPerderse?.(this);
    });
    this.proceso.stdin.write(`\\set SHOW_CONTEXT never\n${comoAdministrador ? "set track_functions = 'all';\n" : ""}`);
  }

  responder([, , sqlstate, n, diario, libro]) {
    const pendiente = this.pendiente;
    if (!pendiente) return;
    this.pendiente = null;
    pendiente({ sqlstate: sqlstate || "08006", n: Number(n ?? -1), ruido: this.ruido.join(" | "), ...(diario === undefined ? {} : { diario: Number(diario), libro: Number(libro) }) });
  }

  /** Corre un texto de psql que termina con la marca; promete `{ sqlstate, n, ruido }`. Una llamada a la vez. */
  correr(texto) {
    if (!this.viva) return Promise.resolve({ sqlstate: "08006", n: -1, ruido: "la conexión ya no estaba" });
    return new Promise((resolver) => {
      // Ninguna llamada puede pasar de sus topes: si la marca no llega, la conexión está colgada y se corta (termina como perdida).
      const guardia = setTimeout(() => this.proceso.kill("SIGKILL"), GUARDIA_MS);
      this.ruido = [];
      this.pendiente = (respuesta) => {
        clearTimeout(guardia);
        resolver(respuesta);
      };
      this.proceso.stdin.write(texto);
    });
  }

  /** ¿Responde? Para saber que el pool está abierto antes de arrancar el reloj. */
  lista() {
    return this.correr(`\\echo ${MARCA} 0 00000 0\n`).then((r) => r.sqlstate === "00000");
  }

  cerrar() {
    if (this.viva) this.proceso.stdin.end("\\q\n");
  }
}

/** El texto de una llamada, como la manda PostgREST: una transacción, el rol, quién es y los topes; al final, la marca con el SQLSTATE. */
export function textoDeLaLlamada({ sql, cuenta, cabeceras = {}, escribe = false, deshacer = false, contar = false }) {
  const comillas = (objeto) => JSON.stringify(objeto).replaceAll("'", "''");
  // `contar` (solo al calibrar): cuántas veces armó el diario contable y el libro del dinero, que es lo que el cupo pone en fila.
  const cuenta_de = (funcion) => `coalesce(sum(calls) filter (where funcname = '${funcion}'), 0)`;
  return [
    "\\set r_n -1",
    ...(contar ? ["\\set k_d -1", "\\set k_l -1"] : []),
    `begin transaction ${escribe ? "read write" : "read only"};`,
    "set local role authenticated;",
    "set local search_path = retail, public, extensions;",
    `set local statement_timeout = '${TOPES.sentenciaMs}ms';`,
    `set local lock_timeout = '${TOPES.candadoMs}ms';`,
    `select set_config('request.jwt.claims', '${comillas({ sub: cuenta, role: "authenticated" })}', true) as a, set_config('request.headers', '${comillas(cabeceras)}', true) as b \\gset x_`,
    `${sql.replaceAll("\n", " ")} \\gset r_`,
    "\\set estado :SQLSTATE",
    ...(contar ? [`select ${cuenta_de("fn_asientos")} as d, ${cuenta_de("fn_dinero_libro_armar")} as l from pg_stat_xact_user_functions where schemaname = 'retail' \\gset k_`] : []),
    deshacer ? "rollback;" : "commit;",
    `\\echo ${MARCA} 1 :estado :r_n${contar ? " :k_d :k_l" : ""}`,
    "",
  ].join("\n");
}

/** El pool de la API: `tamano` conexiones abiertas de entrada, fila en orden de llegada y 10 s de espera. */
async function abrirPool(o, tamano) {
  const perdidas = { n: 0 };
  const abiertas = new Set();
  let cerrando = false;
  const nueva = () => {
    const conexion = new Conexion(o, () => {
      abiertas.delete(conexion);
      // Solo cuenta la que ya atendía: un intento de reconexión que no entra (la base sigue caída) no es otra conexión perdida.
      if (!cerrando && conexion.enElPool) perdidas.n += 1;
    });
    abiertas.add(conexion);
    return conexion;
  };
  const primeras = Array.from({ length: tamano }, nueva);
  const listas = await Promise.all(primeras.map((c) => c.lista()));
  if (listas.includes(false)) {
    cerrando = true;
    for (const c of primeras) c.cerrar();
    throw new Error(`No se pudo abrir el pool: ${listas.filter((ok) => !ok).length} de ${tamano} conexiones no respondieron (¿la base está arriba? ¿caben en max_connections?).`);
  }
  for (const c of primeras) c.enElPool = true;
  const turnos = crearTurnos(primeras, { esperaMs: TOPES.esperaConexionMs });
  // Como PostgREST: una conexión que se cortó se reemplaza; si la base no está, se sigue intentando cada medio segundo.
  const reponer = async () => {
    if (cerrando) return;
    const otra = nueva();
    if (!(await otra.lista())) return void setTimeout(reponer, 500);
    otra.enElPool = true;
    turnos.agregar(otra);
  };
  return {
    perdidas,
    get enUso() {
      return turnos.enUso;
    },
    get enEspera() {
      return turnos.enEspera;
    },
    get maximoEnEspera() {
      return turnos.maximoEnEspera;
    },
    /** Una llamada por el pool: espera su conexión, corre y la devuelve. */
    async llamar(llamada) {
      const { recurso: conexion, esperaMs } = await turnos.tomar();
      if (!conexion) return { estado: "sin_conexion", sqlstate: null, esperaMs, duracionMs: 0, n: -1, ruido: "" };
      const desde = performance.now();
      const r = await conexion.correr(textoDeLaLlamada(llamada));
      const duracionMs = performance.now() - desde;
      if (conexion.viva) turnos.soltar(conexion);
      else {
        turnos.perder();
        setTimeout(reponer, 500);
      }
      // El detalle con que el cupo rechaza (pausa, cuenta, fila o espera): la web decide con él si vale la pena esperar.
      const detalle = r.sqlstate === "PT429" ? (r.ruido.match(/DETAIL:\s+(\S+)/)?.[1] ?? null) : null;
      return { estado: estadoDe(r.sqlstate), sqlstate: r.sqlstate, detalle, esperaMs, duracionMs, n: r.n, ruido: r.ruido };
    },
    cerrar() {
      cerrando = true;
      for (const c of abiertas) c.cerrar();
    },
  };
}

/** La memoria y el procesador del contenedor, leídos de su cgroup cada vez que se le pide (una línea por pedido). */
function abrirMuestreo(o) {
  const leer = [
    'echo "M memoria=$(cat /sys/fs/cgroup/memory.current 2>/dev/null) tope=$(cat /sys/fs/cgroup/memory.max 2>/dev/null)',
    "$(awk '$1==\"anon\"||$1==\"shmem\"||$1==\"file\"||$1==\"inactive_file\"{printf \"%s=%s \", $1, $2}' /sys/fs/cgroup/memory.stat 2>/dev/null)",
    "$(awk '$1==\"usage_usec\"||$1==\"nr_throttled\"||$1==\"throttled_usec\"{printf \"%s=%s \", $1, $2}' /sys/fs/cgroup/cpu.stat 2>/dev/null)",
    "$(awk '$1==\"max\"||$1==\"oom\"||$1==\"oom_kill\"{printf \"ev_%s=%s \", $1, $2}' /sys/fs/cgroup/memory.events 2>/dev/null)\"",
  ].join(" ");
  const proceso = spawn("docker", ["exec", "-i", o.contenedor, "sh", "-c", `while read _; do ${leer}; done`], { stdio: ["pipe", "pipe", "ignore"] });
  const esperando = [];
  let resto = "";
  proceso.stdout.setEncoding("utf8");
  proceso.stdout.on("data", (trozo) => {
    resto += trozo;
    for (let corte = resto.indexOf("\n"); corte >= 0; corte = resto.indexOf("\n")) {
      const linea = resto.slice(0, corte);
      resto = resto.slice(corte + 1);
      if (!linea.startsWith("M ")) continue;
      const muestra = Object.fromEntries([...linea.matchAll(/(\w+)=(\d+)/g)].map(([, k, v]) => [k, Number(v)]));
      esperando.shift()?.(muestra);
    }
  });
  proceso.stdin.on("error", () => {}); // relleno-a-proposito: si el contenedor se cae, la muestra que falta lo dice (queda sin llegar).
  proceso.on("close", () => {
    for (const resolver of esperando.splice(0)) resolver(null);
  });
  return {
    tomar() {
      return new Promise((resolver) => {
        esperando.push(resolver);
        proceso.stdin.write("\n");
        setTimeout(() => {
          const i = esperando.indexOf(resolver);
          if (i >= 0) esperando.splice(i, 1)[0](null);
        }, 5_000).unref();
      });
    },
    cerrar() {
      proceso.stdin.end();
    },
  };
}

/** Cuántos núcleos nombra una lista como «0-1,4» (la de `--cpuset-cpus`); `null` si no hay lista. */
export function nucleosDeLaLista(lista) {
  if (!lista) return null;
  return lista.split(",").reduce((total, tramo) => {
    const [desde, hasta = desde] = tramo.split("-").map(Number);
    return total + (hasta - desde + 1);
  }, 0);
}

/** Los límites del contenedor: cuánto procesador y memoria puede usar, y entre cuántos núcleos de la máquina se reparte. */
function limitesDelContenedor(o) {
  const [nano, memoria, lista, arranque, reinicios] = docker(["inspect", "-f", "{{.HostConfig.NanoCpus}}|{{.HostConfig.Memory}}|{{.HostConfig.CpusetCpus}}|{{.State.StartedAt}}|{{.RestartCount}}", o.contenedor])
    .trim()
    .split("|");
  return { cpus: Number(nano) / 1e9, memoriaBytes: Number(memoria), enNucleos: nucleosDeLaLista(lista), arranque, reinicios: Number(reinicios) };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Preparar: los límites de producción, la copia de la base limpia y el volumen
// ---------------------------------------------------------------------------------------------------------------------------------

/** Las cantidades de la escena «como producción», con la actividad multiplicada (el catálogo y las cajas quedan como están). */
export function tamanoDeLaEscena(comoProduccion, actividad) {
  const fijas = new Set(["productos", "tallas", "stock", "cajasPorSede", "separaciones", "pedidosWeb"]);
  const n = Object.fromEntries(Object.entries(comoProduccion).map(([clave, valor]) => [clave, fijas.has(clave) ? valor : Math.round(valor * actividad)]));
  // La escena reparte los movimientos de caja de a 18 por uso, y a cada ingreso de un pedido web le busca su salida: los dos usos
  // tienen que quedar con la misma cantidad, o un pago queda «aprobado» con fecha de anulación y la base lo rechaza.
  while ((n.movimientosDeCaja - 9) % 18 < 7) n.movimientosDeCaja += 1;
  return n;
}

async function preparar(o) {
  const decir = (texto) => console.log(texto);
  // 1. Los límites de producción.
  const antes = limitesDelContenedor(o);
  if (antes.cpus !== MAQUINA.cpus || antes.memoriaBytes !== MAQUINA.memoriaBytes) {
    decir(`1/4 Límites del contenedor: ${MAQUINA.cpus} núcleos y ${MAQUINA.memoriaBytes / 1024 ** 3} GiB (sin intercambio)…`);
    docker(["update", "--cpus", String(MAQUINA.cpus), "--memory", String(MAQUINA.memoriaBytes), "--memory-swap", String(MAQUINA.memoriaBytes), o.contenedor]);
  } else decir("1/4 El contenedor ya tiene los límites de producción.");
  const ajustes = Object.entries(MAQUINA.ajustes);
  const vigentes = Object.fromEntries(
    consultar(o, `select name || '=' || current_setting(name) from pg_settings where name in (${ajustes.map(([k]) => `'${k}'`).join(", ")});`, BASE_LIMPIA)
      .split("\n")
      .map((linea) => linea.split("=")),
  );
  if (ajustes.some(([k, v]) => vigentes[k] !== v)) {
    decir("    Ajustes de Postgres de producción (alter system) y reinicio del contenedor…");
    consultar(o, ajustes.map(([k, v]) => `alter system set ${k} = '${v}';`).join("\n"), BASE_LIMPIA);
    docker(["restart", o.contenedor]);
    for (let i = 0; ; i++) {
      try {
        consultar(o, "select 1;", BASE_LIMPIA);
        break;
      } catch (e) {
        if (i > 60) throw new Error(`La base no volvió tras el reinicio: ${String(e.stderr ?? e.message).slice(0, 300)}`);
        await new Promise((r) => setTimeout(r, 1_000));
      }
    }
  }
  // 2. La copia: la base limpia queda intacta, para volver a preparar sin levantar todo de nuevo.
  decir(`2/4 Copiando la base limpia («${BASE_LIMPIA}») a «${o.base}»…`);
  consultar(o, `drop database if exists ${o.base} with (force);\ncreate database ${o.base};`, BASE_LIMPIA);
  const errores = docker(["exec", o.contenedor, "bash", "-c", `pg_dump -U supabase_admin -d ${BASE_LIMPIA} | psql -X -q -U supabase_admin -d ${o.base} 2>&1 >/dev/null | grep -c ERROR || true`]).trim();
  if (errores !== "0") throw new Error(`La copia tuvo ${errores} errores: no es igual a la base limpia.`);
  // 3. El volumen: la escena de la comprobación del Balance (`scripts/pruebas/_escena_comprobacion_balance.mjs`), tamaño «como producción».
  const { COMO_PRODUCCION, ayudantes, escena } = await import("../pruebas/_escena_comprobacion_balance.mjs");
  const n = tamanoDeLaEscena(COMO_PRODUCCION, o.actividad);
  decir(`3/4 Cargando el volumen (actividad ×${o.actividad}: ${n.ventas} ventas, ${n.recepciones} recepciones, ${n.internos} movimientos internos, ${n.gastos} gastos)…`);
  const cuentas = { lider: "22222222-2222-4222-8222-000000000001", integrante: "22222222-2222-4222-8222-000000000003", terminal: "44444444-4444-4444-8444-0000000007c7", nadie: "99999999-9999-4999-8999-999999999999" };
  const [t1, t2, taller, aliada] = consultar(
    o,
    `with t1 as (select c.ubicacion_asignada_id as id from retail.colaboradores c join public.personas p on p.id = c.persona_id where p.auth_user_id = '${cuentas.integrante}'),
          al as (select u.id as ubicacion_id, m.id as empresa_id from retail.ubicaciones u cross join retail.empresas m
                  where m.id <> retail.fn_empresa_casa_id() and u.tipo = 'tienda' and u.activo and u.id <> (select id from t1) order by u.nombre, m.nombre limit 1)
     select concat_ws('|', (select id from t1), (select ubicacion_id from al), (select u.id from retail.ubicaciones u where u.tipo = 'taller' order by u.created_at limit 1), (select empresa_id from al));`,
  ).split("|");
  if (!t1 || !t2 || !taller || !aliada) throw new Error("La base limpia no tiene lo que la escena necesita: dos tiendas, un Taller y una empresa aliada (la semilla).");
  consultar(o, `begin;\n${ayudantes(cuentas)}\n${escena({ t1, t2, taller, aliada }, cuentas.terminal, n)}\ncommit;`, o.base, "postgres");
  // 4. Las fotos del diario de los meses terminados, encendidas como en producción, y estadísticas al día.
  decir("4/4 Fotos del diario de los meses terminados y estadísticas…");
  consultar(o, "update retail.parametros_finanzas set usar_foto_diario = true where id;\nselect retail.rehacer_fotos_diario(true);\nset client_min_messages = error;\nanalyze;", o.base, "postgres");
  decir(
    consultar(
      o,
      `select 'Listo: ' || (select count(*) from retail.ventas) || ' ventas, ' || (select count(*) from retail.venta_items) || ' líneas de venta, ' || (select count(*) from retail.movimientos)
              || ' movimientos; fotos del diario: ' || coalesce((select string_agg(to_char(mes, 'YYYY-MM') || ' ' || n, ', ' order by mes) from (select mes, count(*) as n from retail.diario_foto_lineas group by mes) x), 'ninguna')
              || '; la base pesa ' || pg_size_pretty(pg_database_size(current_database())) || '.';`,
    ),
  );
  decir("El volumen es relativo a hoy: si cambia el mes, hay que preparar de nuevo. Sigue: node scripts/carga/tormenta.mjs --calibrar");
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Correr
// ---------------------------------------------------------------------------------------------------------------------------------

/** Lo que el guion necesita saber de la base: qué día es, desde cuándo cuenta Finanzas, las sedes, las cuentas y con qué vender. */
function leerLaBase(o) {
  const funciones = funcionesDelGuion();
  const json = consultar(
    o,
    `with terminal as (
       select p.auth_user_id as sub, c.ubicacion_asignada_id as ubicacion
         from public.personas p join retail.colaboradores c on c.persona_id = p.id
        where c.rol <> 'lider' and c.estado = 'activo' and c.ubicacion_asignada_id is not null and p.auth_user_id is not null
        order by p.auth_user_id limit 1)
     select json_build_object(
       'hoy', retail.fn_hoy_lima(),
       'inicio', (select inicio_finanzas from retail.parametros_finanzas limit 1),
       'usa_foto', (select usar_foto_diario from retail.parametros_finanzas limit 1),
       'postmaster', pg_postmaster_start_time(),
       'version', current_setting('server_version'),
       'ajustes', (select json_object_agg(name, current_setting(name)) from pg_settings where name in (${Object.keys(MAQUINA.ajustes).map((k) => `'${k}'`).join(", ")})),
       'lideres', (select json_agg(p.auth_user_id order by p.auth_user_id) from public.personas p join retail.colaboradores c on c.persona_id = p.id where c.rol = 'lider' and c.estado = 'activo' and p.auth_user_id is not null),
       'sedes', (select json_agg(u.id order by u.nombre) from retail.ubicaciones u where u.activo),
       'tiendas', (select json_agg(u.id order by u.nombre) from retail.ubicaciones u where u.activo and u.tipo = 'tienda'),
       'terminal', (select row_to_json(t) from terminal t),
       'caja', (select c.id from retail.cajas c, terminal t where c.ubicacion_id = t.ubicacion and c.estado = 'abierta' order by c.abierta_en desc limit 1),
       'prenda', (select json_build_object('id', v.id, 'precio', v.precio)
                    from terminal t join retail.stock s on s.ubicacion_id = t.ubicacion
                    join retail.sububicaciones su on su.id = s.sububicacion_id and su.tipo = 'piso_venta'
                    join retail.variantes v on v.id = s.variante_id and v.activo and v.precio > 0 and v.costo > 0
                    join retail.productos p on p.id = v.producto_id and p.empresa_id = retail.fn_empresa_casa_id()
                   where s.cantidad - s.cantidad_apartada >= 5 order by v.codigo limit 1),
       'ventas', (select count(*) from retail.ventas),
       'movimientos', (select count(*) from retail.movimientos),
       'faltan', (select json_agg(f) from unnest(array[${funciones.map((f) => `'${f}'`).join(", ")}]) f where not exists (select 1 from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname = f)),
       'volatiles', (select json_agg(distinct p.proname) from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.provolatile = 'v' and p.proname = any (array[${funciones.map((f) => `'${f}'`).join(", ")}])),
       'hay_cupo', to_regclass('retail.cupo_de_lecturas') is not null
     );`,
  );
  const base = JSON.parse(json);
  if (!base.lideres?.length || !base.terminal || !base.tiendas?.length) throw new Error(`La base «${o.base}» no tiene un líder, una tienda y una colaboradora de tienda: ¿es la copia de la semilla? (node scripts/carga/tormenta.mjs --preparar)`);
  if (base.faltan?.length) throw new Error(`A la base «${o.base}» le faltan funciones del guion: ${base.faltan.join(", ")}.`);
  base.cupo = base.hay_cupo ? JSON.parse(consultar(o, "select coalesce((select row_to_json(c) from retail.cupo_de_lecturas c limit 1), 'null'::json);")) : null;
  return base;
}

/** El contexto de las pantallas y las tres llamadas de control, para la base que se va a medir. */
function armarContexto(base) {
  const fechas = fechasDeLaWeb(base.hoy, base.inicio);
  const terminal = base.terminal;
  const cabeceras = { "x-ubicacion": terminal.ubicacion };
  const volatiles = new Set(base.volatiles ?? []);
  return {
    fechas,
    tiendas: base.tiendas,
    sedes: base.sedes,
    volatiles,
    lideres: base.lideres,
    controles: [
      { nombre: "fn_pulso", sql: sqlDeFuncion("fn_pulso", { p_ubicacion_id: terminal.ubicacion, p_senales: ["catalogo", "campanas", "tickets", "etiquetas", "caja"], p_caja_id: base.caja }), cuenta: terminal.sub, cabeceras },
      { nombre: "tabla cajas", sql: comoLaApi(`(select id, estado, abierta_en from retail.cajas where ubicacion_id = '${terminal.ubicacion}' and estado = 'abierta')`), cuenta: terminal.sub, cabeceras },
    ],
    venta: base.prenda && {
      nombre: "registrar_venta",
      sql: `select length(retail.registrar_venta(p_ubicacion_id => '${terminal.ubicacion}', p_items => '${JSON.stringify([{ variante_id: base.prenda.id, cantidad: 1, precio_unitario: base.prenda.precio }])}'::jsonb, p_pagos => '${JSON.stringify([{ metodo: "efectivo", monto: base.prenda.precio }])}'::jsonb, p_token => gen_random_uuid())::text) as n`,
      cuenta: terminal.sub,
      cabeceras,
      escribe: true,
      deshacer: true,
    },
  };
}

/** Las lecturas con que se calibra la base contra producción: el líder, una a la vez, en una conexión nueva. */
const CALIBRACION = (f) => [
  ["fn_estado_resultados (mes en curso)", sqlDeFuncion("fn_estado_resultados", { p_desde: f.desde, p_hasta: f.hasta })],
  ["fn_conciliacion_contable (hoy)", sqlDeFuncion("fn_conciliacion_contable", { p_corte: f.hasta })],
  ["fn_balance_general (hoy)", sqlDeFuncion("fn_balance_general", { p_corte: f.hasta })],
  ["fn_resumen_finanzas_partes (entera)", sqlDeFuncion("fn_resumen_finanzas_partes", { p_ubicacion_id: null, p_solo_empresa: false, p_partes: null })],
];

/** Mide cada lectura sola, dos veces seguidas en una conexión nueva: la primera arma sus planes; la segunda ya los tiene. */
async function medirSolas(o, lecturas, { contar = false } = {}) {
  const filas = [];
  for (const { nombre, sql, cuenta, cabeceras, escribe, deshacer } of lecturas) {
    const conexion = new Conexion(o, null, { comoAdministrador: contar });
    const tiempos = [];
    let estado = "bien";
    let r;
    for (let i = 0; i < 2; i++) {
      const desde = performance.now();
      r = await conexion.correr(textoDeLaLlamada({ sql, cuenta, cabeceras, escribe, deshacer, contar }));
      tiempos.push(Math.round(performance.now() - desde));
      if (r.sqlstate !== "00000") estado = `${r.sqlstate} ${r.ruido}`.slice(0, 160);
    }
    conexion.cerrar();
    filas.push({ nombre, primera: tiempos[0], repetida: tiempos[1], estado, ...(contar ? { diario: r.diario, libro: r.libro } : {}) });
  }
  return filas;
}

async function calibrar(o) {
  const base = leerLaBase(o);
  const c = armarContexto(base);
  c.algunaTiendaPerdio = true;
  const lider = c.lideres[0];
  const distintas = new Map();
  for (const p of peticionesDelGuion(c)) for (const paso of p.pasos) if (!distintas.has(paso.sql)) distintas.set(paso.sql, { nombre: paso.nombre, detalle: paso.detalle, sql: paso.sql, cuenta: lider, escribe: c.volatiles.has(paso.nombre), pantalla: p.pantalla });
  const lecturas = [...distintas.values(), ...c.controles, ...(c.venta ? [c.venta] : [])];
  console.log(`Midiendo ${lecturas.length} lecturas distintas, una a la vez, en «${o.base}» (hoy es ${base.hoy})…`);
  const filas = await medirSolas(o, lecturas, { contar: true });
  console.table(
    filas
      .map((f, i) => ({ lectura: f.nombre, "primera pantalla": lecturas[i].pantalla ?? "control", argumentos: (lecturas[i].detalle ?? "").slice(0, 60), "1.ª ms": f.primera, "2.ª ms": f.repetida, "arma el diario": f.diario || "", "arma el libro": f.libro || "", pesada: PESADAS.has(f.nombre) ? "sí" : "", estado: f.estado }))
      .sort((a, b) => b["2.ª ms"] - a["2.ª ms"]),
  );
  // La regla de PESADAS, contra lo medido: arma el diario o el libro del dinero, o sola pasa de 100 ms.
  const esPesada = (f) => f.diario > 0 || f.libro > 0 || f.repetida >= 100;
  const deLasPantallas = filas.filter((f, i) => lecturas[i].pantalla && f.estado === "bien");
  const faltan = [...new Set(deLasPantallas.filter((f) => esPesada(f) && !PESADAS.has(f.nombre)).map((f) => f.nombre))];
  const sobran = [...PESADAS].filter((nombre) => !deLasPantallas.some((f) => f.nombre === nombre && esPesada(f)));
  if (faltan.length) console.log(`Arman el diario o el libro, o pasan de 100 ms, y no están en PESADAS: ${faltan.join(", ")}.`);
  if (sobran.length) console.log(`Están en PESADAS y aquí ni arman el diario o el libro ni pasan de 100 ms: ${sobran.join(", ")}.`);
  if (!faltan.length && !sobran.length) console.log("PESADAS coincide con lo medido: las que arman el diario o el libro del dinero, o que solas pasan de 100 ms.");
  const rotas = filas.filter((f) => f.estado !== "bien");
  if (rotas.length) console.log(`No respondieron bien: ${rotas.map((f) => `${f.nombre} → ${f.estado}`).join("; ")}`);
  return rotas.length ? 1 : 0;
}

/**
 * Corre una petición: cada paso cuando terminaron los que espera, por el turnero del Resumen si lleva turno, por el tope de lecturas
 * a la vez si lo hay, y con la fila de reintentos de la web si la base lo rechaza. `llamar({ sql, cuenta, escribe })` hace UN intento
 * y promete `{ estado, detalle, sqlstate, esperaMs, duracionMs, ruido }`. Anota en `registro` una fila por paso (también los que no se
 * pidieron) y promete cómo terminó cada uno.
 *
 * `aLaVez`: el tope de `CONSULTAS_A_LA_VEZ` de la web (ADR-0767), que es por petición. Con N, de esta petición viajan como mucho N
 * lecturas a la vez y las demás esperan su turno en el orden en que se pidieron. La fila de reintentos va DEBAJO, como en la web: una
 * lectura rechazada conserva su turno mientras espera y reintenta. Con 0 no hay tope.
 */
export function correrPeticion({ peticion, cuenta, apertura, llamar, reintentos, volatiles, registro, t0, aLaVez = 0, fila = crearFilaDeReintentos() }) {
  const turnero = crearTurnos([1, 2, 3]); // `CUPOS_PESADOS = 3` del Resumen
  const tope = aLaVez > 0 ? crearTurnos(Array.from({ length: aLaVez }, (_, i) => i)) : null;
  const grupos = new Map();
  for (const paso of peticion.pasos) if (paso.turno) grupos.set(paso.turno, { faltan: (grupos.get(paso.turno)?.faltan ?? 0) + 1, turno: null });
  const dejarTurno = (paso) => {
    const grupo = paso.turno && grupos.get(paso.turno);
    if (grupo && --grupo.faltan === 0 && grupo.turno) grupo.turno.then(({ recurso }) => turnero.soltar(recurso));
  };
  const fin = [];
  for (const paso of peticion.pasos) {
    fin[paso.id] = (async () => {
      const previos = await Promise.all(paso.tras.map((id) => fin[id]));
      const pedida = performance.now();
      const anotar = (resto) => registro.push({ clase: paso.pesada ? "pesada" : "liviana", apertura, pantalla: peticion.pantalla, nombre: paso.nombre, pedidaMs: Math.round(pedida - t0), ...resto });
      // No se pide si algo de lo que depende no se pidió, o si necesitaba que algo saliera bien y no salió.
      if (previos.includes("no_pedida") || paso.siBien.some((id) => previos[paso.tras.indexOf(id)] !== "bien")) {
        anotar({ estado: "no_pedida", turnoMs: 0, esperaMs: 0, duracionMs: 0, totalMs: 0, intentos: 0 });
        dejarTurno(paso);
        return "no_pedida";
      }
      const grupo = paso.turno && grupos.get(paso.turno);
      if (grupo) await (grupo.turno ??= turnero.tomar());
      const miTurno = tope ? await tope.tomar() : null;
      const sale = performance.now();
      const intento = () => llamar({ sql: paso.sql, cuenta, escribe: volatiles.has(paso.nombre) });
      // Sin reintentos no hay fila: el primer rechazo ya es el final.
      const r = reintentos ? await fila.llamar(intento) : await intento().then((u) => ({ ...u, estado: finalDe(u.estado), intentos: 1, rechazos: u.estado === "rechazada" ? { [u.detalle ?? "sin detalle"]: 1 } : {} }));
      if (miTurno) tope.soltar(miTurno.recurso);
      dejarTurno(paso);
      const ahora = performance.now();
      anotar({
        estado: r.estado,
        sqlstate: r.sqlstate,
        // Cuánto esperó su turno en la web antes de salir (el turnero del Resumen y el tope por petición), cuánto esperó conexión,
        // cuánto trabajó la base y cuánto pasó desde que la pantalla la pidió.
        turnoMs: Math.round(sale - pedida),
        esperaMs: Math.round(r.esperaMs),
        duracionMs: Math.round(r.duracionMs),
        totalMs: Math.round(ahora - pedida),
        intentos: r.intentos,
        ...(Object.keys(r.rechazos).length ? { rechazos: r.rechazos } : {}),
        ...(r.estado === "bien" ? {} : { detalle: (r.ruido ?? "").slice(0, 200) }),
      });
      return r.estado;
    })();
  }
  return Promise.all(fin);
}

const GiB = (bytes) => (bytes / 1024 ** 3).toFixed(2).replace(".", ",");
const seg = (ms) => (ms === null || ms === undefined ? "—" : ms >= 10_000 ? `${Math.round(ms / 1000)} s` : ms >= 1_000 ? `${(ms / 1000).toFixed(1).replace(".", ",")} s` : `${Math.round(ms)} ms`);

/**
 * Cuánto tardó cada pantalla, que es lo que ve la persona: de sus lecturas, el p95 de «desde que la pantalla la pidió hasta que
 * llegó»; y de cada apertura, cuánto pasó desde que se abrió hasta que llegó su última lectura. «Te toca» va en su propia fila: es
 * otra petición. De la más lenta a la más rápida.
 */
export function tiemposPorPantalla(registro) {
  const deLasPantallas = registro.filter((l) => l.pantalla && l.estado !== "no_pedida");
  return [...Map.groupBy(deLasPantallas, (l) => l.pantalla)]
    .map(([pantalla, lecturas]) => {
      const completas = [...Map.groupBy(lecturas, (l) => l.apertura).values()].map((suyas) => Math.max(...suyas.map((l) => l.pedidaMs + l.totalMs)) - Math.min(...suyas.map((l) => l.pedidaMs)));
      const total = resumenDeTiempos(lecturas.map((l) => l.totalMs));
      const completa = resumenDeTiempos(completas);
      return { pantalla, aperturas: completas.length, lecturas: lecturas.length, totalP95: total.p95, completaMediana: completa.p50, completaMax: completa.max };
    })
    .sort((a, b) => b.completaMax - a.completaMax);
}

/** Lo medido, por clase de llamada: cuántas terminaron de cada forma y sus tiempos. */
export function resumenDeLlamadas(llamadas) {
  const porEstado = Object.fromEntries(ESTADOS.map((e) => [e, llamadas.filter((l) => l.estado === e).length]));
  const pedidas = llamadas.filter((l) => l.estado !== "no_pedida");
  return { n: llamadas.length, ...porEstado, espera: resumenDeTiempos(pedidas.map((l) => l.esperaMs)), duracion: resumenDeTiempos(pedidas.map((l) => l.duracionMs)), total: resumenDeTiempos(pedidas.map((l) => l.totalMs)) };
}

async function correr(o) {
  const limites = limitesDelContenedor(o);
  const base = leerLaBase(o);
  const c = armarContexto(base);
  const guion = repetirGuion(GUIONES[o.guion], o.vueltas);
  const avisos = [];
  if (limites.cpus !== MAQUINA.cpus || limites.memoriaBytes !== MAQUINA.memoriaBytes) avisos.push(`El contenedor no tiene los límites de producción (tiene ${limites.cpus || "sin tope de"} núcleos y ${limites.memoriaBytes ? `${GiB(limites.memoriaBytes)} GiB` : "memoria sin tope"}): este veredicto no dice nada de producción. Corre --preparar.`);
  const distintos = Object.entries(MAQUINA.ajustes).filter(([k, v]) => base.ajustes?.[k] !== v).map(([k, v]) => `${k} = ${base.ajustes?.[k]} (producción: ${v})`);
  if (distintos.length) avisos.push(`Ajustes de Postgres distintos de los de producción: ${distintos.join(", ")}.`);
  if (!base.usa_foto) avisos.push("La foto del diario está apagada: los meses terminados se arman en vivo (en producción se leen de su foto).");
  if (base.ventas < 1_000) avisos.push(`La base casi no tiene ventas (${base.ventas}): parece la semilla sin el volumen, y así el veredicto no dice nada. Corre --preparar.`);
  if (!c.venta) avisos.push("No hay una prenda con stock para la venta de control: no se mide.");

  console.log(`La tormenta: guion «${o.guion}»${o.vueltas > 1 ? `, ${o.vueltas} vueltas seguidas con el mismo pool` : ""} (${guion.length} aperturas), pool de ${o.pool}, reintentos de PT429 ${o.reintentos ? "encendidos" : "apagados"}, «Te toca» ${o.teToca}${o.aLaVez ? `, tope de ${o.aLaVez} lecturas a la vez por petición` : ""}.`);
  // El tope de procesador es por tiempo: si el contenedor puede repartirse entre más núcleos que su tope, corre a ráfagas y se congela el resto de cada décima de segundo.
  const reparto = !limites.cpus ? "" : limites.enNucleos === limites.cpus ? " (fijados a esos núcleos)" : ` de procesador (tope por tiempo, repartido entre ${limites.enNucleos ?? "todos los"} núcleos de la máquina)`;
  console.log(`Base «${o.base}» en ${o.contenedor}: ${limites.cpus || "sin tope de"} núcleos${reparto}, ${limites.memoriaBytes ? GiB(limites.memoriaBytes) : "?"} GiB, PostgreSQL ${base.version}; hoy es ${base.hoy}; ${base.ventas} ventas y ${base.movimientos} movimientos.`);
  console.log(`Cupo de lecturas pesadas: ${!base.hay_cupo ? "la base no lo tiene" : !base.cupo ? "sin fila de ajustes" : base.cupo.activo ? `ENCENDIDO (a la vez ${base.cupo.a_la_vez}, en fila ${base.cupo.en_fila}, por cuenta ${base.cupo.por_cuenta}, espera ${base.cupo.espera_ms} ms)` : "apagado"}.`);
  for (const aviso of avisos) console.log(`AVISO: ${aviso}`);

  // La calibración de esta corrida, y de paso si alguna tienda perdió el mes pasado (cambia lo que pide el Resumen).
  const lider = c.lideres[0];
  process.stdout.write("Calibrando (el líder, una lectura a la vez)… ");
  const calibracion = await medirSolas(o, CALIBRACION(c.fechas).map(([nombre, sql]) => ({ nombre, sql, cuenta: lider })));
  console.log(calibracion.map((f) => `${f.nombre}: ${seg(f.primera)} la primera vez y ${seg(f.repetida)} repetida${f.estado === "bien" ? "" : ` (${f.estado})`}`).join("; ") + ".");
  const perdio = new Conexion(o);
  const rPerdio = await perdio.correr(textoDeLaLlamada({ sql: `select count(*) as n from retail.fn_estado_resultados(p_desde => '${c.fechas.mesPasado.desde}', p_hasta => '${c.fechas.mesPasado.hasta}') where unidad = 'tienda' and resultado < 0`, cuenta: lider }));
  perdio.cerrar();
  c.algunaTiendaPerdio = rPerdio.n > 0;

  const pool = await abrirPool(o, o.pool);
  const muestreo = abrirMuestreo(o);
  const inicioIso = new Date().toISOString();
  const registro = [];
  const muestras = [];
  const t0 = performance.now();
  let atrasoMaxMs = 0;

  // La máquina, cada segundo.
  const primera = await muestreo.tomar();
  const cadaSegundo = setInterval(async () => {
    const t = performance.now() - t0;
    const m = await muestreo.tomar();
    muestras.push({ t: Math.round(t), enUso: pool.enUso, enEspera: pool.enEspera, ...(m ?? { sinDatos: true }) });
  }, 1_000);

  // Los controles, por el mismo pool: uno liviano cada 250 ms y una venta cada 2 s.
  const control = (clase, llamada) => async () => {
    const pedida = performance.now() - t0;
    const r = await pool.llamar(llamada);
    registro.push({ clase, nombre: llamada.nombre, pedidaMs: Math.round(pedida), estado: finalDe(r.estado), sqlstate: r.sqlstate, esperaMs: Math.round(r.esperaMs), duracionMs: Math.round(r.duracionMs), totalMs: Math.round(r.esperaMs + r.duracionMs), intentos: 1, ...(r.estado === "bien" ? {} : { detalle: r.ruido.slice(0, 200) }) });
  };
  const enCurso = new Set();
  const lanzar = (f) => {
    const p = f().finally(() => enCurso.delete(p));
    enCurso.add(p);
  };
  let vuelta = 0;
  let tocaba = performance.now();
  const livianos = setInterval(() => {
    atrasoMaxMs = Math.max(atrasoMaxMs, performance.now() - tocaba - 250);
    tocaba = performance.now();
    lanzar(control("control", c.controles[vuelta++ % c.controles.length]));
  }, 250);
  const ventas = c.venta ? setInterval(() => lanzar(control("venta", c.venta)), 2_000) : null;

  // Las aperturas del guion.
  const teTocaEnCamino = new Map(); // por computadora: el navegador no repite una pregunta que sigue en camino al navegar
  const ultimaPantalla = new Map();
  const aperturas = guion.map(
    ({ segundo, pantalla, computadora }, i) =>
      new Promise((resolver) => {
        setTimeout(async () => {
          const cuenta = c.lideres[computadora % c.lideres.length];
          const comun = { cuenta, apertura: i + 1, llamar: pool.llamar, reintentos: o.reintentos, volatiles: c.volatiles, registro, t0, aLaVez: o.aLaVez };
          const peticiones = [correrPeticion({ peticion: PANTALLAS[pantalla](c), ...comun })];
          const navega = ultimaPantalla.has(computadora) && ultimaPantalla.get(computadora) !== pantalla;
          ultimaPantalla.set(computadora, pantalla);
          if (o.teToca === "siempre" && !(navega && teTocaEnCamino.get(computadora))) {
            const pregunta = correrPeticion({ peticion: teToca(c), ...comun }).finally(() => {
              if (teTocaEnCamino.get(computadora) === pregunta) teTocaEnCamino.delete(computadora);
            });
            teTocaEnCamino.set(computadora, pregunta);
            peticiones.push(pregunta);
          }
          await Promise.all(peticiones);
          resolver();
        }, segundo * 1_000);
      }),
  );
  process.stdout.write(`Corriendo (la última apertura sale a los ${guion.at(-1).segundo} s)… `);
  await Promise.all(aperturas);
  clearInterval(livianos);
  if (ventas) clearInterval(ventas);
  await Promise.all(enCurso);
  clearInterval(cadaSegundo);
  const ultima = await muestreo.tomar();
  const duroMs = performance.now() - t0;
  console.log(`terminó en ${Math.round(duroMs / 1000)} s.`);
  muestreo.cerrar();
  pool.cerrar();

  // ¿Postgres siguió arriba?
  const despues = (() => {
    try {
      return { limites: limitesDelContenedor(o), postmaster: consultar(o, "select pg_postmaster_start_time();") };
    } catch (e) {
      return { error: String(e.stderr ?? e.message).split("\n")[0].slice(0, 200) };
    }
  })();
  // Postgres escribe su bitácora en la salida de errores del contenedor.
  const leida = spawnSync("docker", ["logs", "--since", inicioIso, o.contenedor], { encoding: "utf8", maxBuffer: 1024 ** 3 });
  const bitacora = `${leida.stdout ?? ""}\n${leida.stderr ?? ""}`;
  if (leida.error || leida.status !== 0) avisos.push("No se pudo leer la bitácora del contenedor: la caída de Postgres se juzga solo por las otras señales.");
  const senalesDeCaida = bitacora.split("\n").filter((l) => /was terminated by signal|terminating any other active server processes|all server processes terminated|database system was interrupted|in recovery mode|[Oo]ut of memory/.test(l));
  const oom = (ultima?.ev_oom_kill ?? 0) - (primera?.ev_oom_kill ?? 0) + ((ultima?.ev_oom ?? 0) - (primera?.ev_oom ?? 0));
  const motivos = [
    despues.error && `la base no respondió al terminar (${despues.error})`,
    despues.postmaster && new Date(despues.postmaster).getTime() !== new Date(base.postmaster).getTime() && "Postgres se reinició",
    despues.limites && (despues.limites.arranque !== limites.arranque || despues.limites.reinicios !== limites.reinicios) && "el contenedor se reinició",
    oom > 0 && `el sistema mató procesos por falta de memoria (${oom})`,
    senalesDeCaida.length > 0 && `la bitácora de Postgres registra una caída («${senalesDeCaida[0].replace(/^\S*\s*/, "").slice(0, 140)}»)`,
    pool.perdidas.n > 0 && `${pool.perdidas.n} conexiones del pool se cortaron`,
  ].filter(Boolean);

  // La máquina.
  const conDatos = [primera && { t: 0, ...primera }, ...muestras, ultima && { t: Math.round(duroMs), ...ultima }].filter((m) => m && !m.sinDatos && m.memoria);
  const tope = conDatos[0]?.tope || limites.memoriaBytes || null;
  const usoDe = (m) => m.memoria - (m.inactive_file ?? 0);
  const pico = conDatos.reduce((a, m) => (a && usoDe(a) >= usoDe(m) ? a : m), null);
  const cpuSeg = primera?.usage_usec !== undefined && ultima?.usage_usec !== undefined ? (ultima.usage_usec - primera.usage_usec) / 1e6 : null;
  const nucleosMax = muestras.reduce((max, m, i) => (i > 0 && m.usage_usec !== undefined && muestras[i - 1].usage_usec !== undefined ? Math.max(max, (m.usage_usec - muestras[i - 1].usage_usec) / 1e3 / (m.t - muestras[i - 1].t)) : max), 0);
  const maquina = {
    memoria: pico && tope ? { maxBytes: usoDe(pico), topeBytes: tope, pct: Math.round((usoDe(pico) / tope) * 1000) / 10, conCacheMaxBytes: Math.max(...conDatos.map((m) => m.memoria)), enElPico: { anon: pico.anon, shmem: pico.shmem, file: pico.file, t: pico.t }, vecesAlTope: (ultima?.ev_max ?? 0) - (primera?.ev_max ?? 0), oom } : null,
    /** Lo que los procesos de la base ocupan de más al terminar, ya sin nada corriendo: lo que las conexiones del pool se quedaron. */
    retenido: primera?.anon !== undefined && ultima?.anon !== undefined ? { bytes: ultima.anon - primera.anon, porConexionBytes: Math.round((ultima.anon - primera.anon) / o.pool) } : null,
    cpu: cpuSeg === null ? null : { segundos: Math.round(cpuSeg * 10) / 10, nucleosPromedio: Math.round((cpuSeg / (duroMs / 1000)) * 100) / 100, nucleosMax: Math.round(nucleosMax * 100) / 100, frenadaSeg: Math.round((((ultima.throttled_usec ?? 0) - (primera.throttled_usec ?? 0)) / 1e6) * 10) / 10 },
    pool: { enUsoMax: Math.max(0, ...muestras.map((m) => m.enUso)), enEsperaMax: pool.maximoEnEspera, esperaron: registro.filter((l) => l.esperaMs > 0).length },
    postgres: { cayo: motivos.length > 0, motivo: motivos.join("; ") },
    conexionesPerdidas: pool.perdidas.n,
  };

  // Lo medido.
  const de = (clase) => registro.filter((l) => l.clase === clase);
  const clases = { pesada: resumenDeLlamadas(de("pesada")), liviana: resumenDeLlamadas(de("liviana")), control: resumenDeLlamadas(de("control")), venta: resumenDeLlamadas(de("venta")) };
  const fallas = (r) => r.n - r.bien;
  const lecturas = cuentasDeLecturas(registro);
  const resultado = veredicto({
    control: { n: clases.control.n, fallas: fallas(clases.control), p95: clases.control.total.p95, max: clases.control.total.max },
    venta: { n: clases.venta.n, fallas: fallas(clases.venta), max: clases.venta.total.max },
    lecturas,
    memoria: maquina.memoria,
    postgres: maquina.postgres,
  });

  // El informe.
  const fila = (nombre, r) => ({ "": nombre, pedidas: r.n - r.no_pedida, bien: r.bien, "cortadas por tiempo (57014)": r.cortada, "sin conexión": r.sin_conexion, "sin lugar (PT429 vencido)": r.sin_lugar, "otro error": r.otro, "no pedidas": r.no_pedida, "espera p50/p95/máx": [r.espera.p50, r.espera.p95, r.espera.max].map(seg).join(" / "), "base p50/p95/máx": [r.duracion.p50, r.duracion.p95, r.duracion.max].map(seg).join(" / "), "total p50/p95/máx": [r.total.p50, r.total.p95, r.total.max].map(seg).join(" / ") });
  console.table([fila("Lecturas pesadas", clases.pesada), fila("Lecturas livianas", clases.liviana), fila("Control liviano", clases.control), fila("Venta de control", clases.venta)]);
  const porFuncion = [...Map.groupBy(de("pesada").concat(de("liviana")), (l) => l.nombre)].map(([nombre, ls]) => ({ lectura: nombre, ...resumenDeLlamadas(ls) }));
  console.log("Las lecturas de pantalla que más fallaron o más tardaron:");
  console.table(
    porFuncion
      .sort((a, b) => b.n - b.bien - b.no_pedida - (a.n - a.bien - a.no_pedida) || (b.total.p95 ?? 0) - (a.total.p95 ?? 0))
      .slice(0, 12)
      .map((f) => ({ lectura: f.lectura, pedidas: f.n - f.no_pedida, bien: f.bien, cortadas: f.cortada, "sin conexión": f.sin_conexion, "sin lugar": f.sin_lugar, otro: f.otro, "total p50": seg(f.total.p50), "total p95": seg(f.total.p95) })),
  );
  console.log(`Lecturas que no llegaron: ${lecturas.cortadas} cortadas por tiempo (57014), ${lecturas.sinConexion} sin conexión y ${lecturas.sinLugar} sin lugar (el cupo las rechazó hasta vencer su plazo). Rechazadas por el cupo que entraron al reintentar, y no son falla: ${lecturas.entraronTrasRechazo}.`);
  const rechazosPorDetalle = {};
  for (const l of registro) for (const [detalle, veces] of Object.entries(l.rechazos ?? {})) rechazosPorDetalle[detalle] = (rechazosPorDetalle[detalle] ?? 0) + veces;
  const rechazadas = registro.filter((l) => l.rechazos).length;
  if (rechazadas) console.log(`El cupo rechazó ${Object.values(rechazosPorDetalle).reduce((a, b) => a + b, 0)} intentos de ${rechazadas} lecturas (${Object.entries(rechazosPorDetalle).map(([detalle, veces]) => `${veces} por «${detalle}»`).join(", ")}).`);
  const conTurno = registro.filter((l) => l.pantalla && l.estado !== "no_pedida");
  const esperaronTurno = conTurno.filter((l) => l.turnoMs > 0);
  const turno = resumenDeTiempos(esperaronTurno.map((l) => l.turnoMs));
  if (o.aLaVez) console.log(`Tope de ${o.aLaVez} lecturas a la vez por petición: ${esperaronTurno.length} de ${conTurno.length} lecturas esperaron su turno antes de salir (p95 ${seg(turno.p95)}, máximo ${seg(turno.max)}).`);
  const pantallas = tiemposPorPantalla(registro);
  console.log("Cuánto tardó cada pantalla (de que se abre a que llega su última lectura):");
  console.table(pantallas.map((p) => ({ pantalla: p.pantalla, aperturas: p.aperturas, lecturas: p.lecturas, "total p95 de sus lecturas": seg(p.totalP95), "completa, mediana": seg(p.completaMediana), "completa, la más lenta": seg(p.completaMax) })));
  if (maquina.memoria) console.log(`Memoria del contenedor: llegó a ${GiB(maquina.memoria.maxBytes)} GiB de ${GiB(maquina.memoria.topeBytes)} (${String(maquina.memoria.pct).replace(".", ",")} %), sin contar la caché de archivos que se puede soltar; en ese momento, ${GiB(maquina.memoria.enElPico.anon ?? 0)} de los procesos y ${GiB(maquina.memoria.enElPico.shmem ?? 0)} de memoria compartida. Veces que tocó su tope: ${maquina.memoria.vecesAlTope}.`);
  else console.log("Memoria del contenedor: sin medir (no se pudo leer su cgroup).");
  if (maquina.retenido) console.log(`Al terminar, sin nada corriendo, los procesos de la base ocupaban ${GiB(maquina.retenido.bytes)} GiB más que al empezar: unos ${Math.round(maquina.retenido.porConexionBytes / 1024 ** 2)} MB por cada conexión del pool, que no se devuelven mientras la conexión viva.`);
  if (maquina.cpu) console.log(`Procesador: ${String(maquina.cpu.nucleosPromedio).replace(".", ",")} núcleos en promedio y ${String(maquina.cpu.nucleosMax).replace(".", ",")} en su peor segundo, de ${limites.cpus || "?"}; frenado por el tope de procesador ${String(maquina.cpu.frenadaSeg).replace(".", ",")} s.`);
  console.log(`Pool: hasta ${maquina.pool.enUsoMax} de ${o.pool} conexiones en uso y hasta ${maquina.pool.enEsperaMax} llamadas esperando una; en total ${maquina.pool.esperaron} de ${registro.filter((l) => l.estado !== "no_pedida").length} llamadas tuvieron que esperar conexión. El conductor se atrasó como mucho ${Math.round(atrasoMaxMs)} ms.`);
  console.log(`Postgres: ${maquina.postgres.cayo ? maquina.postgres.motivo : "siguió arriba; ninguna conexión se cortó"}.`);
  console.log(`\nVEREDICTO: ${resultado.color}`);
  for (const criterio of resultado.criterios) console.log(`  ${criterio.pasa ? "✓" : "✗"} ${criterio.que}: ${criterio.medido ?? "—"} (límite: ${criterio.limite})`);
  for (const aviso of avisos) console.log(`AVISO: ${aviso}`);

  if (o.json) {
    writeFileSync(
      o.json,
      JSON.stringify({ cuando: inicioIso, parametros: o, base: { ...base, limites }, umbrales: UMBRALES, topes: TOPES, calibracion, duroMs: Math.round(duroMs), atrasoMaxMs: Math.round(atrasoMaxMs), algunaTiendaPerdio: c.algunaTiendaPerdio, lecturas, rechazosPorDetalle, clases, porFuncion, pantallas, maquina, veredicto: resultado, avisos, llamadas: registro, muestras }, null, 1),
    );
    console.log(`Todo lo medido quedó en ${o.json}`);
  }
  return resultado.color === "VERDE" ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let o;
  try {
    o = leerArgumentos(process.argv.slice(2));
  } catch (e) {
    console.error(`${e.message}\n${USO}`);
    process.exit(2);
  }
  try {
    process.exitCode = o.modo === "preparar" ? ((await preparar(o)), 0) : o.modo === "calibrar" ? await calibrar(o) : await correr(o);
  } catch (e) {
    console.error(`✗ ${String(e.stderr ?? "").trim().split("\n").slice(0, 6).join("\n") || e.message}`);
    process.exit(2);
  }
}
