import { describe, expect, it } from "vitest";
import { MS_ENTRE_MIRADAS_DE_RESPALDO } from "./pulso-de-pestana-reglas";
import type { FilaDeTurno, TurnoGuardado } from "./responsable-reglas";
import { crearTurnoCompartido, FOTO_SIN_TURNO } from "./turno-compartido";

const ana: FilaDeTurno = { persona_id: "a", nombre_corto: "Ana P.", estado_ahora: "presente", es_de_esta_sede: true };
const eva: FilaDeTurno = { persona_id: "e", nombre_corto: "Eva R.", estado_ahora: "en_pausa", es_de_esta_sede: true };
const AHORA = new Date("2026-12-22T15:00:00.000Z");

/**
 * Un entorno de mentira: la base responde cuando la prueba quiere, y el reloj (el pulso de la pestaña) late cuando la prueba lo dice,
 * con la huella de turno que la prueba le ponga a cada sede (`null`: no hay pulso, se baja la lista en cada vuelta). El tiempo avanza
 * un milisegundo cada vez que alguien lo mira (así lo que pasó después tiene una hora posterior) y lo que la prueba le sume con `pasar`.
 */
function entorno(inicial: { guardado?: TurnoGuardado | null; visible?: boolean; sesion?: boolean; huella?: string | null } = {}) {
  const estado = { visible: inicial.visible ?? true, sesion: inicial.sesion ?? true, pasadoMs: 0, aMano: false, horaCorridaMs: 0 };
  /** Con `estado.aMano`, los latidos pedidos esperan aquí a que la prueba los entregue (para decidir en qué orden llegan). */
  const enCamino: (() => void)[] = [];
  const ahora = () => new Date(AHORA.getTime() + ++estado.pasadoMs);
  const huellas: Record<string, string | null> = { tru: inicial.huella ?? null, lima: inicial.huella ?? null };
  const pedidas: { ubicacionId: string; responder: (filas: FilaDeTurno[] | null) => void }[] = [];
  const relojes: { ubicacionId: string; ms: number; vivo: boolean; latir: () => void }[] = [];
  const guardadas: { ubicacionId: string; turno: TurnoGuardado }[] = [];
  /** Lo que la lista le dijo al reloj de cada lectura: `true` salió bien, `false` falló. */
  const anotadas: { ubicacionId: string; bien: boolean }[] = [];
  const turno = crearTurnoCompartido({
    leer: (ubicacionId) => new Promise((responder) => pedidas.push({ ubicacionId, responder })),
    visible: () => estado.visible,
    haySesion: async () => estado.sesion,
    memoria: { leer: () => inicial.guardado ?? null, guardar: (ubicacionId, t) => void guardadas.push({ ubicacionId, turno: t }) },
    ahora: () => new Date(ahora().getTime() + estado.horaCorridaMs),
    ms: () => ahora().getTime(),
    reloj: (ubicacionId, ms, alLatir) => {
      const reloj = {
        ubicacionId,
        ms,
        vivo: true,
        // Un latido llega un instante después de pedirse, como la respuesta de la base, con la huella de cuando se pidió.
        latir: () => {
          const pedidoEn = ahora().getTime();
          const huella = huellas[ubicacionId] ?? null;
          const llegar = () => void (reloj.vivo && alLatir(huella, pedidoEn));
          if (estado.aMano) enCamino.push(llegar);
          else queueMicrotask(llegar);
        },
      };
      relojes.push(reloj);
      reloj.latir(); // el pulso late al llegar
      return {
        soltar: () => {
          reloj.vivo = false;
        },
        latirYa: reloj.latir,
        anotar: (bien) => void anotadas.push({ ubicacionId, bien }),
      };
    },
  });
  const relojesVivos = () => relojes.filter((r) => r.vivo);
  return {
    turno,
    estado,
    huellas,
    pedidas,
    relojes,
    relojesVivos,
    guardadas,
    anotadas,
    latir: (ubicacionId = "tru") => relojesVivos().find((r) => r.ubicacionId === ubicacionId)?.latir(),
    /** Entrega el latido más antiguo de los que esperan (solo con `estado.aMano`). */
    llegaElSiguiente: () => enCamino.shift()?.(),
    pasar: (ms: number) => void (estado.pasadoMs += ms),
  };
}

/** Deja correr lo que quedó pendiente (las promesas del sondeo y los latidos). */
const asentar = async () => {
  for (let i = 0; i < 16; i++) await Promise.resolve();
};

describe("un solo reloj de turno por pestaña y sede (ADR-0758)", () => {
  it("tres combos de la misma sede comparten un reloj y una sola pregunta por vuelta", async () => {
    const e = entorno();
    const avisos = [0, 0, 0];
    const soltar = avisos.map((_, i) => e.turno.suscribir("tru", 20_000, () => void avisos[i]++));
    await asentar();
    // Los tres llegaron a la vez: una pregunta, no tres.
    expect(e.pedidas).toHaveLength(1);
    expect(e.relojesVivos()).toHaveLength(1);
    expect(e.relojesVivos()[0].ms).toBe(20_000);
    e.pedidas[0].responder([ana]);
    await asentar();
    expect(avisos).toEqual([1, 1, 1]);
    expect(e.turno.foto("tru")).toEqual({ filas: [ana], cargo: true, fallo: false, deMemoria: null });

    // Una vuelta del reloj: una pregunta para los tres.
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(2);

    // El último que se va apaga el reloj.
    soltar[0]();
    soltar[1]();
    expect(e.relojesVivos()).toHaveLength(1);
    soltar[2]();
    expect(e.relojesVivos()).toHaveLength(0);
    expect(e.turno.foto("tru")).toBe(FOTO_SIN_TURNO);
  });

  it("un combo que se monta después pregunta al llegar, como antes, y ve enseguida la lista que ya había", async () => {
    const e = entorno();
    e.turno.suscribir("tru", 20_000, () => {});
    await asentar();
    e.pedidas[0].responder([ana]);
    await asentar();
    let avisos = 0;
    e.turno.suscribir("tru", 20_000, () => void avisos++);
    expect(e.turno.foto("tru").filas).toEqual([ana]);
    await asentar();
    expect(e.pedidas).toHaveLength(2);
    e.pedidas[1].responder([ana, eva]);
    await asentar();
    expect(avisos).toBe(1);
    expect(e.turno.foto("tru").filas).toEqual([ana, eva]);
  });

  it("una lectura igual a la anterior no repinta a nadie, y conserva el mismo objeto", async () => {
    const e = entorno();
    let avisos = 0;
    e.turno.suscribir("tru", 20_000, () => void avisos++);
    await asentar();
    e.pedidas[0].responder([ana]);
    await asentar();
    const antes = e.turno.foto("tru");
    e.latir();
    await asentar();
    e.pedidas[1].responder([{ ...ana }]);
    await asentar();
    expect(avisos).toBe(1);
    expect(e.turno.foto("tru")).toBe(antes);
    // …pero la memoria del navegador sí anota la lectura nueva (su hora es la que vale sin red).
    expect(e.guardadas).toHaveLength(2);
  });

  it("con la pestaña oculta o sin sesión no se baja la lista; lo que pide la persona, sí", async () => {
    const e = entorno({ visible: false });
    e.turno.suscribir("tru", 20_000, () => {});
    await asentar();
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(0);
    expect(e.turno.foto("tru").fallo).toBe(false);

    e.estado.visible = true;
    e.estado.sesion = false;
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(0);
    // Sin sesión el combo dice «no se pudo leer», como cuando la base rechazaba la pregunta: no se queda en «Leyendo quién está de turno…».
    expect(e.turno.foto("tru")).toMatchObject({ cargo: false, fallo: true });

    void e.turno.recargar("tru");
    await asentar();
    expect(e.pedidas).toHaveLength(1);

    e.estado.sesion = true;
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(2);
  });

  it("una lectura que falla conserva la última lista buena y lo dice", async () => {
    const e = entorno();
    e.turno.suscribir("tru", 20_000, () => {});
    await asentar();
    e.pedidas[0].responder([ana]);
    await asentar();
    e.latir();
    await asentar();
    e.pedidas[1].responder(null);
    await asentar();
    expect(e.turno.foto("tru")).toEqual({ filas: [ana], cargo: true, fallo: true, deMemoria: null });
    expect(e.guardadas).toHaveLength(1);
  });

  it("una lectura vieja que llega después de otra más nueva no la pisa", async () => {
    const e = entorno();
    e.turno.suscribir("tru", 20_000, () => {});
    await asentar();
    // Abre el combo mientras el sondeo sigue en camino: pide otra, y esa responde primero.
    void e.turno.recargar("tru");
    await asentar();
    expect(e.pedidas).toHaveLength(2);
    e.pedidas[1].responder([ana, eva]);
    await asentar();
    e.pedidas[0].responder([ana]);
    await asentar();
    expect(e.turno.foto("tru").filas).toEqual([ana, eva]);
  });

  it("arranca con la lista que el navegador recordaba si tiene menos de 12 h, y lo dice", async () => {
    const reciente = { filas: [eva], leidoEn: "2026-12-22T14:00:00.000Z" };
    const e = entorno({ guardado: reciente });
    e.turno.suscribir("tru", 20_000, () => {});
    expect(e.turno.foto("tru")).toEqual({ filas: [eva], cargo: true, fallo: false, deMemoria: reciente.leidoEn });
    await asentar();
    e.pedidas[0].responder([ana]);
    await asentar();
    expect(e.turno.foto("tru")).toEqual({ filas: [ana], cargo: true, fallo: false, deMemoria: null });

    const vieja = entorno({ guardado: { filas: [eva], leidoEn: "2026-12-21T01:00:00.000Z" } });
    vieja.turno.suscribir("tru", 20_000, () => {});
    expect(vieja.turno.foto("tru")).toBe(FOTO_SIN_TURNO);
  });

  it("cada sede tiene su lista y su reloj, y la respuesta de una sede que ya nadie escucha se descarta", async () => {
    const e = entorno();
    const soltarTru = e.turno.suscribir("tru", 20_000, () => {});
    e.turno.suscribir("lima", 20_000, () => {});
    await asentar();
    expect(e.pedidas.map((p) => p.ubicacionId)).toEqual(["tru", "lima"]);
    expect(e.relojesVivos()).toHaveLength(2);
    soltarTru();
    e.pedidas[0].responder([ana]);
    e.pedidas[1].responder([eva]);
    await asentar();
    expect(e.turno.foto("tru")).toBe(FOTO_SIN_TURNO);
    expect(e.turno.foto("lima").filas).toEqual([eva]);
    expect(e.guardadas.map((g) => g.ubicacionId)).toEqual(["lima"]);
  });

  it("el reloj late al ritmo del que más seguido pregunta", () => {
    const e = entorno();
    e.turno.suscribir("tru", 20_000, () => {});
    const soltarRapido = e.turno.suscribir("tru", 5_000, () => {});
    expect(e.relojesVivos().map((r) => r.ms)).toEqual([5_000]);
    soltarRapido();
    expect(e.relojesVivos().map((r) => r.ms)).toEqual([20_000]);
  });
});

describe("una lista que no baja no se repite en cada vuelta: la lectura le dice al reloj cómo le fue (2026-12-30)", () => {
  it("la que falla lo dice (el reloj espacia la vuelta que sigue) y la que sale bien también (vuelve a su ritmo)", async () => {
    const e = entorno();
    e.turno.suscribir("tru", 20_000, () => {});
    await asentar();
    e.pedidas[0].responder(null); // la base no respondió, o se cortó a los 10 s
    await asentar();
    expect(e.anotadas).toEqual([{ ubicacionId: "tru", bien: false }]);
    e.latir();
    await asentar();
    e.pedidas[1].responder([ana]);
    await asentar();
    expect(e.anotadas).toEqual([
      { ubicacionId: "tru", bien: false },
      { ubicacionId: "tru", bien: true },
    ]);
  });

  it("una lectura que revienta también es una falla, y lo que no llegó a salir (pestaña oculta, sin sesión) no se anota", async () => {
    const e = entorno({ visible: false });
    e.turno.suscribir("tru", 20_000, () => {});
    await asentar();
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(0);
    e.estado.visible = true;
    e.estado.sesion = false;
    e.latir();
    await asentar();
    expect(e.anotadas).toEqual([]);
    e.estado.sesion = true;
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(1);
    // La lectura lanza un error en vez de responder.
    const reventar = e.pedidas[0].responder as unknown as (r: PromiseLike<never>) => void;
    reventar(Promise.reject(new Error("sin red")));
    await asentar();
    expect(e.anotadas).toEqual([{ ubicacionId: "tru", bien: false }]);
    expect(e.turno.foto("tru").fallo).toBe(true);
  });

  it("con la huella nueva, la lista que no baja también lo dice; y la respuesta de una sede que ya nadie escucha no anota nada", async () => {
    const e = entorno({ huella: "h1" });
    const soltar = e.turno.suscribir("tru", 20_000, () => {});
    await asentar();
    e.pedidas[0].responder([ana]);
    await asentar();
    e.huellas.tru = "h2";
    e.latir();
    await asentar();
    e.pedidas[1].responder(null);
    await asentar();
    expect(e.anotadas.map((a) => a.bien)).toEqual([true, false]);
    e.huellas.tru = "h3";
    e.latir();
    await asentar();
    soltar();
    e.pedidas[2].responder(null);
    await asentar();
    expect(e.anotadas.map((a) => a.bien)).toEqual([true, false]);
  });

  it("un reloj que no sabe anotar (otro entorno) no rompe la lectura", async () => {
    const pedidas: ((filas: FilaDeTurno[] | null) => void)[] = [];
    const turno = crearTurnoCompartido({
      leer: () => new Promise((responder) => pedidas.push(responder)),
      visible: () => true,
      haySesion: async () => true,
      memoria: { leer: () => null, guardar: () => {} },
      ahora: () => AHORA,
      ms: () => 0,
      reloj: (_ubicacionId, _ms, alLatir) => {
        queueMicrotask(() => alLatir(null, 0));
        return { soltar: () => {}, latirYa: () => {} };
      },
    });
    turno.suscribir("tru", 20_000, () => {});
    await asentar();
    pedidas[0](null);
    await asentar();
    expect(turno.foto("tru").fallo).toBe(true);
  });
});

describe("con el pulso: la lista se baja solo si cambió la huella de turno (ADR-0758)", () => {
  /** Monta un combo y deja la primera lista bajada y confirmada con la huella `h1`. */
  async function conLaPrimeraLista() {
    const e = entorno({ huella: "h1" });
    let avisos = 0;
    e.turno.suscribir("tru", 20_000, () => void avisos++);
    await asentar();
    // La primera huella no tiene con qué compararse: se baja la lista.
    expect(e.pedidas).toHaveLength(1);
    e.pedidas[0].responder([ana]);
    await asentar(); // …y el latido de confirmación dice la misma huella
    return { e, avisos: () => avisos };
  }

  it("con la misma huella no se le pregunta nada a la base, vuelta tras vuelta", async () => {
    const { e } = await conLaPrimeraLista();
    for (let i = 0; i < 5; i++) {
      e.latir();
      await asentar();
    }
    expect(e.pedidas).toHaveLength(1);
    expect(e.turno.foto("tru").filas).toEqual([ana]);
  });

  it("con otra huella se baja la lista, y queda confirmada con la siguiente", async () => {
    const { e, avisos } = await conLaPrimeraLista();
    e.huellas.tru = "h2"; // alguien marcó su vuelta del refrigerio
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(2);
    e.pedidas[1].responder([ana, eva]);
    await asentar();
    expect(e.turno.foto("tru").filas).toEqual([ana, eva]);
    expect(avisos()).toBe(2);
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(2);
  });

  it("un combo que se monta con la misma huella ve la lista de todos y no la vuelve a bajar", async () => {
    const { e } = await conLaPrimeraLista();
    e.turno.suscribir("tru", 20_000, () => {});
    await asentar();
    expect(e.pedidas).toHaveLength(1);
    expect(e.turno.foto("tru").filas).toEqual([ana]);
  });

  it("si algo más cambió mientras se bajaba la lista, la huella no se recuerda y la próxima vuelta la baja otra vez", async () => {
    const { e } = await conLaPrimeraLista();
    e.huellas.tru = "h2"; // una marca nueva…
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(2);
    e.huellas.tru = "h3"; // …y otra antes de que llegue la lista
    e.pedidas[1].responder([ana, eva]);
    await asentar();
    // La confirmación dijo «h3», no «h2»: nada queda recordado. No se persigue en el acto (una huella que no se queda quieta no puede
    // volverse una ráfaga de preguntas): la baja la próxima vuelta del reloj.
    expect(e.pedidas).toHaveLength(2);
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(3);
    e.pedidas[2].responder([ana]);
    await asentar();
    expect(e.turno.foto("tru").filas).toEqual([ana]);
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(3);
  });

  it("una huella que nunca se queda quieta cuesta lo de antes (una lista por vuelta), no una ráfaga", async () => {
    const { e } = await conLaPrimeraLista();
    let n = 0;
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      e.huellas.tru = `inquieta-${n++}`;
      e.latir();
      await asentar();
      e.huellas.tru = `inquieta-${n++}`; // cambia otra vez antes de que llegue la lista
      e.pedidas.at(-1)?.responder([ana]);
      await asentar();
    }
    // La primera lista y una por cada una de las cinco vueltas.
    expect(e.pedidas).toHaveLength(6);
  });

  it("la confirmación solo vale si su huella se pidió después de que llegó la lista", async () => {
    const { e } = await conLaPrimeraLista();
    e.estado.aMano = true;
    e.huellas.tru = "h2";
    e.latir();
    e.llegaElSiguiente(); // la huella nueva: se pide la lista
    await asentar();
    expect(e.pedidas).toHaveLength(2);
    e.latir(); // otro latido se pide ANTES de que llegue la lista (dice «h2»)…
    e.huellas.tru = "h3"; // …algo más cambia…
    e.pedidas[1].responder([ana, eva]); // …y llega la lista: se pide el latido de confirmación (dirá «h3»)
    await asentar();
    // El latido viejo llega ahora y dice «h2», la huella que se espera confirmar. Pero se pidió antes de la lista: no confirma nada.
    e.llegaElSiguiente();
    // El de confirmación dice «h3»: nada queda recordado y no se persigue.
    e.llegaElSiguiente();
    await asentar();
    expect(e.pedidas).toHaveLength(2);
    // (Si el viejo hubiera confirmado «h2», el de «h3» habría pedido aquí mismo una tercera lista.) La baja la próxima vuelta.
    e.latir();
    e.llegaElSiguiente();
    await asentar();
    expect(e.pedidas).toHaveLength(3);
  });

  it("mientras se baja la lista por una huella nueva, otro latido no pide una segunda", async () => {
    const { e } = await conLaPrimeraLista();
    e.huellas.tru = "h2";
    e.latir();
    await asentar();
    e.latir(); // otro combo que se monta, o la pestaña que vuelve
    await asentar();
    expect(e.pedidas).toHaveLength(2);
  });

  it("la mirada de respaldo: con la misma huella, pasado un minuto la lista se baja igual", async () => {
    const { e } = await conLaPrimeraLista();
    e.pasar(MS_ENTRE_MIRADAS_DE_RESPALDO - 1_000);
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(1);
    e.pasar(1_000);
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(2);
    // Trae algo que la huella no vio: la lista se pone al día igual.
    e.pedidas[1].responder([ana, eva]);
    await asentar();
    expect(e.turno.foto("tru").filas).toEqual([ana, eva]);
    // …y el minuto vuelve a contar desde esa lista.
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(2);
  });

  it("si el equipo corrige su hora hacia atrás, el turno sigue al día", async () => {
    const { e } = await conLaPrimeraLista();
    e.estado.horaCorridaMs = -60 * 60_000; // Windows sincronizó la hora: una hora menos
    e.huellas.tru = "h2";
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(2);
    e.pedidas[1].responder([ana, eva]);
    await asentar();
    expect(e.turno.foto("tru").filas).toEqual([ana, eva]);
    // La lista quedó confirmada (con la misma huella no se baja otra vez) y la mirada de respaldo sigue llegando al minuto.
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(2);
    e.pasar(MS_ENTRE_MIRADAS_DE_RESPALDO);
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(3);
  });

  it("una huella nueva pide una lectura nueva: no se fía de una que ya estaba en camino desde antes del cambio", async () => {
    const e = entorno({ huella: null });
    e.turno.suscribir("tru", 20_000, () => {});
    await asentar();
    expect(e.pedidas).toHaveLength(1); // sin pulso: la lectura de siempre, todavía en camino
    e.huellas.tru = "h2"; // llega el pulso, con algo que cambió después de pedir esa lectura
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(2);
    e.pedidas[0].responder([ana]); // la de antes del cambio
    e.pedidas[1].responder([ana, eva]); // la de después
    await asentar();
    expect(e.turno.foto("tru").filas).toEqual([ana, eva]);
  });

  it("si la lista no se pudo bajar, la huella no se recuerda: la próxima vuelta lo intenta de nuevo", async () => {
    const { e } = await conLaPrimeraLista();
    e.huellas.tru = "h2";
    e.latir();
    await asentar();
    e.pedidas[1].responder(null);
    await asentar();
    expect(e.turno.foto("tru")).toMatchObject({ filas: [ana], fallo: true });
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(3);
  });

  it("si lo que la persona pidió con un toque falló, se reintenta en la próxima vuelta aunque la huella no haya cambiado", async () => {
    const { e } = await conLaPrimeraLista();
    void e.turno.recargar("tru"); // «Actualizar lista», y la base no responde
    await asentar();
    e.pedidas[1].responder(null);
    await asentar();
    expect(e.turno.foto("tru")).toMatchObject({ filas: [ana], fallo: true });
    e.latir(); // la misma huella de siempre
    await asentar();
    expect(e.pedidas).toHaveLength(3);
    e.pedidas[2].responder([ana]);
    await asentar();
    expect(e.turno.foto("tru")).toMatchObject({ filas: [ana], fallo: false });
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(3);
  });

  it("si el pulso deja de traer la huella, se vuelve a bajar la lista en cada vuelta, como antes", async () => {
    const { e } = await conLaPrimeraLista();
    e.huellas.tru = null;
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(2);
    e.pedidas[1].responder([ana]);
    await asentar();
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(3);
    // Y al volver el pulso, la primera huella vuelve a bajar la lista una vez (no se fía de lo de antes).
    e.pedidas[2].responder([ana]);
    e.huellas.tru = "h1";
    e.latir();
    await asentar();
    expect(e.pedidas).toHaveLength(4);
  });
});
