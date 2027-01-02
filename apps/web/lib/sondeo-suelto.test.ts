import { afterEach, describe, expect, it, vi } from "vitest";
import { MS_TOPE_DE_ESPERA } from "./pulso-de-pestana-reglas";
import { conCorteEnCadaRpc, corteDeSondeo, crearSondeoSuelto, MS_TOPE_DE_UN_SONDEO, type OpcionesDelSondeo } from "./sondeo-suelto";

type Estado = {
  ahora: number;
  visible: boolean;
  /** Cuánto tarda la base en responder la próxima pregunta (ms) y si responde bien. `"revienta"`: la pregunta lanza un error. */
  tarda: () => number;
  responde: () => boolean | "revienta";
  /** El desfase de las esperas (0 a 1). En su punto medio las horas salen redondas. */
  azar: () => number;
  llegaTarde: () => number;
};

/**
 * Un navegador de mentira: el reloj avanza cuando la prueba lo dice, y cada pregunta a la base tarda y termina como la prueba quiera.
 * `tarda` y `responde` se leen al SALIR cada pregunta (así una prueba cambia de «la base se cayó» a «volvió» en el momento que elija).
 * `preparar` deja la base como la prueba la quiere ANTES de que el sondeo arranque (la primera pregunta sale al crearlo).
 */
function navegador(opciones: Partial<Omit<OpcionesDelSondeo, "vuelta">> = {}, preparar: (estado: Estado) => void = () => {}) {
  const estado: Estado = {
    ahora: 0,
    visible: true,
    tarda: () => 0,
    responde: () => true,
    azar: () => 0.5,
    llegaTarde: () => 0,
  };
  preparar(estado);
  let relojes: { fn: () => void; en: number; vivo: boolean }[] = [];
  /** Cuándo salió cada pregunta, cuándo volvió y cómo. */
  const preguntas: { salio: number; volvio: number | null; bien: boolean | null }[] = [];
  let enVuelo = 0;
  let masEnVuelo = 0;
  const sondeo = crearSondeoSuelto(
    {
      ahora: () => estado.ahora,
      azar: () => estado.azar(),
      enUnRato: (fn, ms) => {
        const reloj = { fn, en: estado.ahora + ms + (ms > 0 ? estado.llegaTarde() : 0), vivo: true };
        relojes.push(reloj);
        return () => {
          reloj.vivo = false;
        };
      },
    },
    {
      cadaMs: 10_000,
      puede: () => estado.visible,
      ...opciones,
      vuelta: () => {
        const pregunta: (typeof preguntas)[number] = { salio: estado.ahora, volvio: null, bien: null };
        preguntas.push(pregunta);
        enVuelo++;
        masEnVuelo = Math.max(masEnVuelo, enVuelo);
        const respuesta = estado.responde();
        return new Promise<boolean>((listo, falla) => {
          relojes.push({
            en: estado.ahora + estado.tarda(),
            vivo: true,
            fn: () => {
              enVuelo--;
              pregunta.volvio = estado.ahora;
              pregunta.bien = respuesta === true;
              if (respuesta === "revienta") falla(new Error("sin red"));
              else listo(respuesta);
            },
          });
        });
      },
    },
  );
  const asentar = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
  };
  /** Avanza el reloj hasta `hasta` (ms), disparando en orden los temporizadores que venzan. */
  const avanzar = async (hasta: number) => {
    await asentar();
    for (;;) {
      const proximo = relojes.filter((r) => r.vivo && r.en <= hasta).sort((a, b) => a.en - b.en)[0];
      if (!proximo) break;
      proximo.vivo = false;
      estado.ahora = Math.max(estado.ahora, proximo.en);
      proximo.fn();
      await asentar();
    }
    estado.ahora = hasta;
    relojes = relojes.filter((r) => r.vivo);
    await asentar();
  };
  return {
    sondeo,
    estado,
    preguntas,
    avanzar,
    /** Los segundos en que salió cada pregunta. */
    salidas: () => preguntas.map((p) => p.salio / 1000),
    masEnVuelo: () => masEnVuelo,
    relojesVivos: () => relojes.filter((r) => r.vivo).length,
  };
}

describe("un sondeo suelto, cuando la base responde: lo mismo que su reloj de siempre", () => {
  it("pregunta al arrancar y después cada periodo, sin atrasarse aunque los temporizadores lleguen tarde", async () => {
    const n = navegador({}, (e) => {
      e.llegaTarde = () => 9;
      e.tarda = () => 150;
    });
    await n.avanzar(60_500);
    // Al llegar y cada 10 s (las mismas siete de un `setInterval` de 10 s más la primera). Cada temporizador llega 9 ms tarde, y ese
    // retraso NO se acumula: la séptima sale 9 ms tarde, no 54.
    expect(n.preguntas.map((p) => p.salio)).toEqual([0, 10_009, 20_009, 30_009, 40_009, 50_009, 60_009]);
    expect(n.preguntas.every((p) => p.bien)).toBe(true);
  });

  it("sin la primera pregunta si la pieza no la quiere (el barrido y el Observatorio llegan con los datos del servidor)", async () => {
    const n = navegador({ alArrancar: false });
    await n.avanzar(30_000);
    expect(n.salidas()).toEqual([10, 20, 30]);
  });

  it("con la pestaña oculta no pregunta; al volver, la pieza pide una pregunta ya y el reloj sigue donde estaba", async () => {
    const n = navegador();
    await n.avanzar(15_000);
    n.estado.visible = false;
    await n.avanzar(47_000);
    expect(n.salidas()).toEqual([0, 10]);
    n.estado.visible = true;
    n.sondeo.ya();
    await n.avanzar(70_000);
    expect(n.salidas()).toEqual([0, 10, 47, 50, 60, 70]);
  });

  it("una pieza que no lee en todas las vueltas (el stock con el aviso en vivo: una de cada seis) decide cuáles", async () => {
    let conectado = true;
    const n = navegador({ tocaEnLaVuelta: (vuelta) => vuelta % (conectado ? 6 : 1) === 0 });
    await n.avanzar(125_000);
    expect(n.salidas()).toEqual([0, 60, 120]);
    // Se cae el aviso en vivo: desde la vuelta siguiente, todas (no espera al minuto).
    conectado = false;
    await n.avanzar(150_000);
    expect(n.salidas()).toEqual([0, 60, 120, 130, 140, 150]);
  });

  it("un aviso («algo cambió») pregunta ya, sin mover el reloj", async () => {
    const n = navegador();
    await n.avanzar(13_000);
    n.sondeo.ya();
    await n.avanzar(30_000);
    expect(n.salidas()).toEqual([0, 10, 13, 20, 30]);
  });

  it("al parar no queda ningún temporizador, y una pregunta que vuelve después no reprograma nada", async () => {
    const quieto = navegador();
    await quieto.avanzar(11_000);
    quieto.sondeo.parar();
    // Sin ninguna pregunta en camino, al parar no queda NADA vivo (ni el reloj, que sonaría a los 20 s).
    expect(quieto.relojesVivos()).toBe(0);

    // Tampoco la espera de una pieza que venía fallando (falló a los 0 s; la vuelta de los 10 s dejó puesta la pregunta de los 20).
    const fallando = navegador({}, (e) => void (e.responde = () => false));
    await fallando.avanzar(11_000);
    expect(fallando.relojesVivos()).toBe(2);
    fallando.sondeo.parar();
    expect(fallando.relojesVivos()).toBe(0);

    const n = navegador({}, (e) => void (e.tarda = () => 4_000));
    await n.avanzar(11_000); // la pregunta de los 10 s sigue en camino
    n.sondeo.parar();
    await n.avanzar(120_000);
    expect(n.salidas()).toEqual([0, 10]);
    expect(n.relojesVivos()).toBe(0);
    n.sondeo.ya();
    await n.avanzar(130_000);
    expect(n.salidas()).toEqual([0, 10]);
  });
});

/**
 * NO SOLAPARSE (2026-12-30). `useStockEnVivo`, el barrido y el Observatorio lanzaban su pregunta con un `setInterval`, sin mirar si la
 * anterior había vuelto: con la base respondiendo en 25 s, cada pieza llegaba a tener tres preguntas suyas colgadas a la vez.
 */
describe("ninguna pregunta sale si la anterior de esa pieza no volvió", () => {
  it("con la base lenta (25 s por respuesta) hay UNA pregunta en camino, no tres", async () => {
    const n = navegador({}, (e) => void (e.tarda = () => 25_000));
    await n.avanzar(120_000);
    // Sale la primera; las vueltas de los 10 y los 20 s la encuentran en camino y no lanzan otra; la de los 30 s sí (ya volvió).
    expect(n.salidas()).toEqual([0, 30, 60, 90, 120]);
    expect(n.masEnVuelo()).toBe(1);
  });

  it("un aviso que llega con una pregunta en camino pide UNA más al volver (lo que cambió pudo ser después de que salió)", async () => {
    const n = navegador({}, (e) => void (e.tarda = () => 4_000));
    await n.avanzar(1_000);
    n.sondeo.ya();
    n.sondeo.ya();
    n.sondeo.ya(); // tres ventas seguidas en otra caja: una sola pregunta más
    await n.avanzar(9_000);
    expect(n.salidas()).toEqual([0, 4]);
    expect(n.masEnVuelo()).toBe(1);
  });

  it("CONTROL: el reloj fijo de antes, con la misma base lenta, llega a tener tres preguntas a la vez", () => {
    // La cuenta de un `setInterval` de 10 s que lanza siempre: preguntas que salieron y no volvieron en cada momento.
    const salidas = [0, 10, 20, 30, 40, 50, 60].map((s) => s * 1000);
    const enVueloA = (t: number) => salidas.filter((s) => s <= t && t < s + 25_000).length;
    expect(Math.max(...salidas.map(enVueloA))).toBe(3);
  });
});

/**
 * NO INSISTIR (2026-12-30). Una pregunta que falla (la base no respondió, o se cortó a su tiempo de espera) no se repite al ritmo de
 * siempre: tras cada falla seguida la espera se dobla, con un desfase al azar, hasta un minuto. La primera que sale bien la devuelve
 * a su ritmo.
 */
describe("cuando su pregunta falla, la pieza espera cada vez más para volver a preguntar", () => {
  it("la espera se dobla con cada falla seguida y nunca pasa de un minuto (antes: cada 10 s, pasara lo que pasara)", async () => {
    const n = navegador({}, (e) => void (e.responde = () => false));
    await n.avanzar(5 * 60_000);
    // Falla al llegar: vuelve a los 20 s (el doble de sus 10), a los 40 de esa, y de ahí cada minuto. Antes: 31 preguntas en cinco minutos.
    expect(n.salidas()).toEqual([0, 20, 60, 120, 180, 240, 300]);
  });

  it("si la pregunta se corta a los 10 s (su tiempo de espera), la espera cuenta desde que se cortó", async () => {
    const n = navegador({}, (e) => {
      e.responde = () => false;
      e.tarda = () => MS_TOPE_DE_UN_SONDEO;
    });
    await n.avanzar(5 * 60_000);
    expect(n.salidas()).toEqual([0, 30, 80, 150, 220, 290]);
    expect(n.masEnVuelo()).toBe(1);
  });

  it("una pregunta que revienta también es una falla, no una pantalla caída", async () => {
    const n = navegador({}, (e) => void (e.responde = () => "revienta"));
    await n.avanzar(60_000);
    expect(n.salidas()).toEqual([0, 20, 60]);
  });

  it("la primera que sale bien la devuelve a su ritmo de siempre, y la cuenta de fallas empieza de cero", async () => {
    const n = navegador({}, (e) => void (e.responde = () => e.ahora >= 100_000 && e.ahora !== 150_000));
    await n.avanzar(190_000);
    // Falla a los 0, 20 y 60 s; la de los 120 s ya responde: desde ahí, cada 10 s. La de los 150 s vuelve a fallar: es la primera de
    // otra racha, así que la siguiente sale a los 20 s (170), no al minuto.
    expect(n.salidas()).toEqual([0, 20, 60, 120, 130, 140, 150, 170, 180, 190]);
  });

  it("lleva un desfase al azar de ±20 %: las pestañas que fallaron juntas no vuelven a preguntar en el mismo segundo", async () => {
    const salidas = async (azar: number) => {
      const n = navegador({}, (e) => {
        e.azar = () => azar;
        e.responde = () => false;
      });
      await n.avanzar(3 * 60_000);
      return n.salidas();
    };
    expect(await salidas(0)).toEqual([0, 16, 48, 96, 144]);
    expect(await salidas(1)).toEqual([0, 24, 72, 120, 168]);
  });

  it("mientras espera, un aviso no adelanta la pregunta: lo que se pida en ese rato sale junto, en una sola, al cumplirse", async () => {
    const n = navegador({}, (e) => void (e.responde = () => false));
    await n.avanzar(21_000); // falló a los 0 y a los 20 s: la que sigue es a los 60
    n.sondeo.ya();
    await n.avanzar(35_000);
    n.sondeo.ya();
    n.sondeo.ya();
    await n.avanzar(59_999);
    expect(n.salidas()).toEqual([0, 20]);
    await n.avanzar(60_000);
    expect(n.salidas()).toEqual([0, 20, 60]);
  });

  it("volvió la red: lo que falló antes ya no cuenta, y se pregunta ya", async () => {
    const n = navegador({}, (e) => void (e.responde = () => e.ahora >= 70_000));
    await n.avanzar(70_000); // falló a los 0, 20 y 60 s: la que sigue sería a los 120
    n.sondeo.deCero();
    await n.avanzar(95_000);
    expect(n.salidas()).toEqual([0, 20, 60, 70, 80, 90]);
  });

  it("si la espera se cumple con la pestaña oculta, pregunta en la primera vuelta del reloj con la pestaña a la vista", async () => {
    const n = navegador({}, (e) => void (e.responde = () => false));
    await n.avanzar(21_000); // falló a los 0 y a los 20 s: le toca a los 60
    n.estado.visible = false;
    await n.avanzar(83_000);
    n.estado.visible = true; // el barrido no tiene quien le avise que volvió: lo ve en su próxima vuelta
    await n.avanzar(90_000);
    expect(n.salidas()).toEqual([0, 20, 90]);
  });

  it("una pieza que ya pregunta cada minuto o más no se espacia: nunca pregunta MÁS seguido por haber fallado", async () => {
    const n = navegador({ cadaMs: 5 * 60_000 }, (e) => {
      e.responde = () => false;
      e.azar = () => 0;
    });
    await n.avanzar(20 * 60_000);
    expect(n.salidas().map((s) => s / 60)).toEqual([0, 5, 10, 15, 20]);
  });

  it("en 40 piezas al azar (la base tarda, falla y vuelve; llegan avisos): nunca dos preguntas a la vez, y tras una falla espera al menos 1,6 veces su periodo", async () => {
    let fallaron = 0;
    for (let semilla = 1; semilla <= 40; semilla++) {
      let s = semilla >>> 0;
      const al = (desde: number, hasta: number) => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * (hasta - desde + 1)) + desde;
      };
      const cadaMs = [5_000, 10_000, 30_000][al(0, 2)];
      let caida = false;
      const n = navegador({ cadaMs }, (e) => {
        e.azar = () => al(0, 1_000) / 1_000;
        e.llegaTarde = () => al(0, 15);
        e.tarda = () => (caida ? al(0, 1) * MS_TOPE_DE_UN_SONDEO : al(40, 14_000));
        e.responde = () => !caida;
      });
      for (let ahora = 0; ahora < 15 * 60_000; ahora += al(300, 40_000)) {
        await n.avanzar(ahora);
        if (al(1, 4) === 1) caida = !caida;
        if (al(1, 3) === 1) n.sondeo.ya();
      }
      await n.avanzar(16 * 60_000);
      expect({ semilla, masEnVuelo: n.masEnVuelo() }).toEqual({ semilla, masEnVuelo: 1 });
      const vueltas = n.preguntas.filter((p) => p.volvio !== null);
      fallaron += vueltas.filter((p) => !p.bien).length;
      const apuradas = n.preguntas.slice(1).flatMap((p, i) => {
        const antes = n.preguntas[i];
        return antes.bien === false && antes.volvio !== null && p.salio - antes.volvio < 1.6 * cadaMs ? [p.salio - antes.volvio] : [];
      });
      expect({ semilla, cadaMs, apuradas }).toEqual({ semilla, cadaMs, apuradas: [] });
      // …y nunca espera más de un minuto y un periodo tras una falla (el minuto de tope, y la vuelta del reloj que la recoge).
      const dormidas = n.preguntas.slice(1).flatMap((p, i) => {
        const antes = n.preguntas[i];
        return antes.bien === false && antes.volvio !== null && p.salio - antes.volvio > MS_TOPE_DE_ESPERA + cadaMs + 30 ? [p.salio - antes.volvio] : [];
      });
      expect({ semilla, cadaMs, dormidas }).toEqual({ semilla, cadaMs, dormidas: [] });
    }
    expect(fallaron).toBeGreaterThan(200);
  });

  it("CONTROL: la misma cuenta ve la insistencia del reloj fijo de antes", () => {
    const comoAntes = [0, 10_000, 20_000, 30_000];
    const apuradas = comoAntes.slice(1).flatMap((salio, i) => (salio - comoAntes[i] < 1.6 * 10_000 ? [salio - comoAntes[i]] : []));
    expect(apuradas).toEqual([10_000, 10_000, 10_000]);
  });
});

describe("el tiempo de espera de un pedido de sondeo", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("es el mismo tope del latido del pulso: 10 s", () => {
    expect(MS_TOPE_DE_UN_SONDEO).toBe(10_000);
  });

  it("corta el pedido cuando se cumple, no antes, y lo corta como un pedido cancelado (supabase-js no lo reintenta)", () => {
    vi.useFakeTimers();
    const corte = corteDeSondeo();
    let cortado = 0;
    corte.addEventListener("abort", () => void cortado++);
    vi.advanceTimersByTime(MS_TOPE_DE_UN_SONDEO - 1);
    expect(corte.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(corte.aborted).toBe(true);
    expect(cortado).toBe(1);
    // `AbortError`, no `TimeoutError`: postgrest-js nunca reintenta un `AbortError`; un `TimeoutError` sí lo reintentaría (los GET).
    expect((corte.reason as { name?: string }).name).toBe("AbortError");
  });

  it("cada pedido tiene el suyo: el corte de uno no corta al que salió después", () => {
    vi.useFakeTimers();
    const primero = corteDeSondeo();
    vi.advanceTimersByTime(6_000);
    const segundo = corteDeSondeo();
    vi.advanceTimersByTime(4_000);
    expect([primero.aborted, segundo.aborted]).toEqual([true, false]);
    vi.advanceTimersByTime(6_000);
    expect(segundo.aborted).toBe(true);
  });

  it("las lecturas compartidas reciben un cliente que le pone su corte a cada `rpc`: una página, un corte", () => {
    vi.useFakeTimers();
    const llamadas: { funcion: string; args: unknown; corte: AbortSignal | null }[] = [];
    type Consulta = { abortSignal: (corte: AbortSignal) => Consulta; order: () => Consulta; range: () => Consulta; de: string };
    /** Un cliente de mentira con la forma de supabase-js: `rpc()` devuelve una consulta que se sigue encadenando. */
    const cliente = {
      nombre: "el de siempre",
      rpc(funcion: string, args?: unknown): Consulta {
        const llamada: (typeof llamadas)[number] = { funcion, args, corte: null };
        llamadas.push(llamada);
        const consulta: Consulta = {
          abortSignal(corte) {
            llamada.corte = corte;
            return consulta;
          },
          order: () => consulta,
          range: () => consulta,
          de: this.nombre,
        };
        return consulta;
      },
    };
    const conCorte = conCorteEnCadaRpc(cliente);
    // Sigue siendo una consulta encadenable, hecha con el cliente de verdad (su `this` no se pierde).
    expect(conCorte.rpc("campanas_vigentes", { p_ubicacion_id: "tru" }).order().range().de).toBe("el de siempre");
    vi.advanceTimersByTime(6_000);
    conCorte.rpc("campanas_vigentes", { p_ubicacion_id: "tru" }); // la segunda página, 6 s después
    expect(llamadas.map((l) => [l.funcion, l.args])).toEqual([
      ["campanas_vigentes", { p_ubicacion_id: "tru" }],
      ["campanas_vigentes", { p_ubicacion_id: "tru" }],
    ]);
    vi.advanceTimersByTime(4_000);
    expect(llamadas.map((l) => l.corte?.aborted)).toEqual([true, false]);
    // El cliente de siempre no cambió: quien no es un sondeo sigue sin corte.
    cliente.rpc("campanas_vigentes");
    expect(llamadas[2].corte).toBeNull();
  });
});
