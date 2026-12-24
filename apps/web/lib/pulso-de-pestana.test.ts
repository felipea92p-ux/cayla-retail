import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { crearPulso, MS_SIN_PULSO, MS_SIN_PULSO_MAXIMO, MS_TOPE_DE_UN_LATIDO, MS_TRAS_FALLO, type RespuestaDelPulso } from "./pulso-de-pestana";
import type { Latido, Pedido, Peticion } from "./pulso-de-pestana-reglas";

/** Un navegador de mentira: el reloj avanza cuando la prueba lo dice y la base responde lo que la prueba quiera. */
function navegador(inicial: { visible?: boolean; sesion?: boolean } = {}) {
  const estado = {
    ahora: 0,
    visible: inicial.visible ?? true,
    sesion: inicial.sesion ?? true,
    /** La lectura de la sesión no termina nunca (el candado de supabase-js tomado por otra pestaña). */
    sesionColgada: false,
    /** Cuánto tarda la base en responder el próximo latido, y cuánto llega tarde el próximo temporizador (ms). */
    tardaLaBase: () => 0,
    llegaTarde: () => 0,
  };
  const pedidas: Peticion[] = [];
  /** El tope de espera que el motor le dio a cada petición, en el mismo orden que `pedidas`. */
  const topes: number[] = [];
  /** `"colgada"`: la base no responde; la petición se corta sola cuando vence su tope, como hace el navegador. `"nunca"`: ni eso. */
  let responder: (p: Peticion) => RespuestaDelPulso | "colgada" | "nunca" = (p) => ({ latido: Object.fromEntries(p.senales.map((s) => [s, `${s}@${estado.ahora}`])) });
  let relojes: { fn: () => void; en: number; vivo: boolean }[] = [];
  /** Lo que un temporizador lanzó (el error de una pieza rota sale por fuera del latido). */
  const errores: unknown[] = [];
  const escuchas: { alVolver: () => void; alOcultarse: () => void; vivo: boolean }[] = [];
  const pulso = crearPulso({
    pedir: async (p, topeMs) => {
      pedidas.push({ ...p, senales: [...p.senales], ids: [...p.ids] });
      topes.push(topeMs);
      const r = responder(p);
      if (r === "nunca") return new Promise<RespuestaDelPulso>(() => {});
      const tarda = estado.tardaLaBase();
      if (r !== "colgada" && tarda > 0) {
        return new Promise<RespuestaDelPulso>((listo) => {
          relojes.push({ fn: () => listo(r), en: estado.ahora + tarda, vivo: true });
        });
      }
      if (r !== "colgada") return r;
      return new Promise<RespuestaDelPulso>((listo) => {
        relojes.push({ fn: () => listo({ fallo: true }), en: estado.ahora + topeMs, vivo: true });
      });
    },
    haySesion: async () => (estado.sesionColgada ? new Promise<boolean>(() => {}) : estado.sesion),
    visible: () => estado.visible,
    ahora: () => estado.ahora,
    enUnRato: (fn, ms) => {
      const reloj = { fn, en: estado.ahora + ms + (ms > 0 ? estado.llegaTarde() : 0), vivo: true };
      relojes.push(reloj);
      return () => {
        reloj.vivo = false;
      };
    },
    alCambiarLaPestana: (alVolver, alOcultarse) => {
      const escucha = { alVolver, alOcultarse, vivo: true };
      escuchas.push(escucha);
      return () => {
        escucha.vivo = false;
      };
    },
  });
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
      try {
        proximo.fn();
      } catch (error) {
        errores.push(error);
      }
      await asentar();
    }
    estado.ahora = hasta;
    relojes = relojes.filter((r) => r.vivo);
    await asentar();
  };
  return {
    pulso,
    estado,
    pedidas,
    avanzar,
    asentar,
    topes,
    responderCon: (f: (p: Peticion) => RespuestaDelPulso | "colgada" | "nunca") => {
      responder = f;
    },
    volver: () => escuchas.filter((e) => e.vivo).forEach((e) => e.alVolver()),
    ocultar: () => {
      estado.visible = false;
      escuchas.filter((e) => e.vivo).forEach((e) => e.alOcultarse());
    },
    errores,
    relojesVivos: () => relojes.filter((r) => r.vivo).length,
    escuchasVivas: () => escuchas.filter((e) => e.vivo).length,
  };
}

const pedido = (senales: Pedido["senales"], cadaMs: number, extra: Partial<Pedido> = {}): Pedido => ({ ubicacionId: "tru", senales, cadaMs, ...extra });
/** Los segundos en que se pidió cada señal. */
const cuando = (n: ReturnType<typeof navegador>, senal: string, latidos: { ahora: number; senales: string[] }[]) =>
  latidos.filter((l) => l.senales.includes(senal)).map((l) => l.ahora / 1000);

describe("un pulso por pestaña (ADR-0758)", () => {
  it("cada pieza a su ritmo, y las que coinciden van en la misma petición", async () => {
    const n = navegador();
    const latidos: { ahora: number; senales: string[] }[] = [];
    n.responderCon((p) => {
      latidos.push({ ahora: n.estado.ahora, senales: [...p.senales] });
      return { latido: {} };
    });
    n.pulso.suscribir(pedido(["tickets"], 5_000), () => {});
    n.pulso.suscribir(pedido(["catalogo", "campanas"], 10_000), () => {});
    n.pulso.suscribir(pedido(["catalogo", "campanas"], 10_000), () => {}); // dos piezas que piden lo mismo no suman viajes
    n.pulso.suscribir(pedido(["turno"], 20_000), () => {});
    await n.avanzar(60_000);
    // 13 peticiones en un minuto: la de llegada y una cada 5 s.
    expect(latidos).toHaveLength(13);
    expect(cuando(n, "tickets", latidos)).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]);
    expect(cuando(n, "catalogo", latidos)).toEqual([0, 10, 20, 30, 40, 50, 60]);
    expect(cuando(n, "turno", latidos)).toEqual([0, 20, 40, 60]);
    // Las cuatro piezas llegaron a la vez: su primer latido también es uno solo.
    expect(latidos[0].senales).toEqual(["tickets", "catalogo", "campanas", "turno"]);
  });

  it("Vender con la caja abierta y una base que tarda 0,2 s: unas 12 peticiones por minuto (antes, 45 sin contar el stock)", async () => {
    const n = navegador();
    n.estado.tardaLaBase = () => 200;
    n.pulso.suscribir(pedido(["catalogo", "campanas"], 10_000), () => {}); // el marco
    n.pulso.suscribir(pedido(["catalogo", "campanas"], 10_000, { segundoViaje: true }), () => {}); // Vender: relee sus listas
    n.pulso.suscribir(pedido(["tickets"], 5_000), () => {});
    n.pulso.suscribir(pedido(["turno"], 20_000, { segundoViaje: true }), () => {}); // el combo: baja la lista de turno
    await n.avanzar(60_000);
    n.pedidas.length = 0;
    await n.avanzar(11 * 60_000);
    expect(n.pedidas.length / 10).toBeGreaterThanOrEqual(12);
    expect(n.pedidas.length / 10).toBeLessThan(12.5);
  });

  it("la pieza que después del latido va a buscar algo se entera a la misma hora que cuando preguntaba directo, también con la base lenta", async () => {
    for (const tarda of [200, 3_700]) {
      const n = navegador();
      n.estado.tardaLaBase = () => tarda;
      const veces: number[] = [];
      n.pulso.suscribir(pedido(["impresiones"], 10_000, { segundoViaje: true }), (_l, en) => void veces.push(en));
      await n.avanzar(5 * 60_000);
      const periodo = Math.max(...veces.slice(1).map((t, i) => t - veces[i]));
      // Su peor caso: el cambio entra justo después de un latido. Antes: el periodo y un viaje. Ahora: el periodo adelantado y dos viajes.
      expect({ tarda, peorCaso: periodo + 2 * tarda }).toEqual({ tarda, peorCaso: 10_000 + tarda });
    }
    // Sin pulso pregunta directo, un viaje: no se adelanta nada y el ritmo es el de siempre.
    const n = navegador();
    n.responderCon(() => ({ sinPulso: true }));
    const veces: number[] = [];
    n.pulso.suscribir(pedido(["impresiones"], 10_000, { segundoViaje: true }), (_l, en) => void veces.push(en));
    await n.avanzar(40_000);
    expect(veces).toEqual([0, 10_000, 20_000, 30_000, 40_000]);
  });

  it("una pantalla cualquiera: el marco solo, una petición cada 10 s", async () => {
    const n = navegador();
    n.pulso.suscribir(pedido(["catalogo", "campanas"], 10_000), () => {});
    await n.avanzar(60_000);
    expect(n.pedidas).toHaveLength(7);
  });

  it("cada pieza recibe lo que respondió la base y cuándo se pidió", async () => {
    const n = navegador();
    const recibidos: [Latido | null, number][] = [];
    n.pulso.suscribir(pedido(["catalogo"], 10_000), (l, en) => void recibidos.push([l, en]));
    await n.avanzar(10_000);
    expect(recibidos).toEqual([
      [{ catalogo: "catalogo@0" }, 0],
      [{ catalogo: "catalogo@10000" }, 10_000],
    ]);
  });

  it("una pieza que llega después late al llegar y queda al paso de las que ya estaban", async () => {
    const n = navegador();
    const latidos: { ahora: number; senales: string[] }[] = [];
    n.responderCon((p) => {
      latidos.push({ ahora: n.estado.ahora, senales: [...p.senales] });
      return { latido: {} };
    });
    n.pulso.suscribir(pedido(["tickets"], 5_000), () => {});
    await n.avanzar(7_000);
    n.pulso.suscribir(pedido(["turno"], 20_000), () => {}); // una hoja que se abre en el segundo 7
    await n.avanzar(60_000);
    // Late al llegar (7) y después con los tickets: nunca espera más de sus 20 s, y no pide aparte para siempre.
    expect(cuando(n, "turno", latidos)).toEqual([7, 25, 45]);
    expect(latidos.filter((l) => l.senales.length === 1 && l.senales[0] === "turno").map((l) => l.ahora / 1000)).toEqual([7]);
  });

  it("con la pestaña oculta solo laten las estaciones de impresión; al volver, todas laten ya en un solo viaje", async () => {
    const n = navegador();
    n.pulso.suscribir(pedido(["catalogo", "campanas"], 10_000), () => {});
    n.pulso.suscribir(pedido(["impresiones"], 10_000, { oculta: true }), () => {});
    await n.avanzar(1_000);
    n.pedidas.length = 0;
    n.ocultar();
    await n.avanzar(31_000);
    expect(n.pedidas.map((p) => p.senales)).toEqual([["impresiones"], ["impresiones"], ["impresiones"]]);
    n.pedidas.length = 0;
    n.estado.visible = true;
    n.volver();
    n.volver(); // «visibilitychange» y «focus» llegan juntos: cuentan como uno
    await n.avanzar(31_500);
    expect(n.pedidas.map((p) => p.senales)).toEqual([["catalogo", "campanas", "impresiones"]]);
  });

  it("sin sesión no se le pide nada a la base, y cada pieza se entera (una estación tiene que decir que no está imprimiendo)", async () => {
    const n = navegador({ sesion: false });
    const recibidos: (Latido | null)[] = [];
    n.pulso.suscribir(pedido(["impresiones"], 10_000, { oculta: true }), (l) => void recibidos.push(l));
    await n.avanzar(30_000);
    expect(n.pedidas).toHaveLength(0);
    expect(recibidos).toEqual([null, null, null, null]);
    // Al volver la sesión sigue solo, sin esperar el rato de un pulso que falló: no falló nada.
    n.estado.sesion = true;
    await n.avanzar(40_000);
    expect(n.pedidas).toHaveLength(1);
    expect(recibidos.at(-1)).toEqual({ impresiones: "impresiones@40000" });
  });

  it("si la sesión no se puede leer (se queda colgada), el reloj sigue: a más tardar en un compás cada pieza pregunta por su cuenta", async () => {
    const n = navegador();
    n.estado.sesionColgada = true;
    const recibidos: [Latido | null, number][] = [];
    n.pulso.suscribir(pedido(["tickets"], 5_000), (l, en) => void recibidos.push([l, en]));
    await n.avanzar(10_000);
    expect(recibidos).toEqual([
      [null, 0],
      [null, 5_000],
    ]);
    n.estado.sesionColgada = false;
    await n.avanzar(20_000);
    expect(recibidos.at(-1)?.[0]).toEqual({ tickets: "tickets@20000" });
  });

  it("si la petición no termina nunca (ni se deja cortar), el reloj la da por fallida en un compás", async () => {
    const n = navegador();
    n.responderCon(() => "nunca");
    const recibidos: (Latido | null)[] = [];
    n.pulso.suscribir(pedido(["tickets"], 5_000), (l) => void recibidos.push(l));
    await n.avanzar(5_000);
    expect(recibidos).toEqual([null, null]); // el de los 0 s, cortado a los 5; y el de los 5 s, que ya no le pide al pulso
  });

  it("si la base todavía no tiene el pulso, cada pieza recibe «pregunta como siempre» y no se insiste por un rato", async () => {
    const n = navegador();
    n.responderCon(() => ({ sinPulso: true }));
    const recibidos: (Latido | null)[] = [];
    n.pulso.suscribir(pedido(["catalogo"], 10_000), (l) => void recibidos.push(l));
    await n.avanzar(60_000);
    // Siete latidos, los siete «como siempre»; a la base se le preguntó una sola vez.
    expect(recibidos).toEqual([null, null, null, null, null, null, null]);
    expect(n.pedidas).toHaveLength(1);
    // Pasado el rato se vuelve a intentar: cuando la migración ya está, la pestaña abierta toma el pulso sola.
    n.responderCon(() => ({ latido: { catalogo: 5 } }));
    await n.avanzar(MS_SIN_PULSO + 10_000);
    expect(recibidos.at(-1)).toEqual({ catalogo: 5 });
  });

  it("si la base sigue sin el pulso, se insiste cada vez menos, hasta una vez por hora: cada intento es un error en la consola", async () => {
    const n = navegador();
    let intentos: number[] = [];
    n.responderCon(() => {
      intentos.push(n.estado.ahora / 60_000);
      return { sinPulso: true };
    });
    // Dos sedes a la vista (una hoja que pide el responsable de otra): dos peticiones por latido, y cuentan como un solo intento.
    n.pulso.suscribir(pedido(["catalogo"], 10_000), () => {});
    n.pulso.suscribir({ ...pedido(["turno"], 20_000), ubicacionId: "lima" }, () => {});
    await n.avanzar(4 * 60 * 60_000);
    // A los 0, 5, 15, 35, 75, 135 y 195 minutos: siete veces en cuatro horas, no 48.
    expect([...new Set(intentos.map((m) => Math.round(m)))]).toEqual([0, 5, 15, 35, 75, 135, 195]);
    expect(MS_SIN_PULSO_MAXIMO).toBe(60 * 60_000);
    // Cuando la función aparece, la cuenta empieza de cero: si volviera a faltar, el primer reintento es a los 5 minutos.
    n.responderCon(() => ({ latido: {} }));
    await n.avanzar(5 * 60 * 60_000);
    intentos = [];
    n.responderCon(() => {
      intentos.push(n.estado.ahora / 60_000);
      return { sinPulso: true };
    });
    await n.avanzar(5 * 60 * 60_000 + 6 * 60_000);
    expect([...new Set(intentos.map((m) => Math.round(m)))]).toEqual([300, 305]);
  });

  it("si el pulso falla, cada pieza pregunta por su cuenta y el pulso se vuelve a intentar a los 30 s", async () => {
    const n = navegador();
    let falla = true;
    n.responderCon(() => (falla ? { fallo: true } : { latido: { catalogo: 9 } }));
    const recibidos: (Latido | null)[] = [];
    n.pulso.suscribir(pedido(["catalogo"], 10_000), (l) => void recibidos.push(l));
    await n.avanzar(20_000);
    expect(recibidos).toEqual([null, null, null]);
    expect(n.pedidas).toHaveLength(1);
    falla = false;
    await n.avanzar(MS_TRAS_FALLO + 10_000);
    expect(recibidos.at(-1)).toEqual({ catalogo: 9 });
  });

  it("un pulso colgado se corta cuando toca el siguiente latido: nadie espera más que con su sondeo de siempre", async () => {
    const n = navegador();
    n.responderCon(() => "colgada");
    const tickets: [Latido | null, number][] = [];
    n.pulso.suscribir(pedido(["tickets"], 5_000), (l, en) => void tickets.push([l, en]));
    n.pulso.suscribir(pedido(["catalogo", "campanas"], 10_000), () => {});
    await n.avanzar(4_999);
    expect(tickets).toHaveLength(0); // sigue esperando al pulso…
    await n.avanzar(10_000);
    // …hasta los 5 s, que es cuando le tocaba otra vez: ahí se corta y pregunta por su cuenta. Y a los 10 s, de nuevo por su cuenta.
    expect(tickets).toEqual([
      [null, 0],
      [null, 5_000],
      [null, 10_000],
    ]);
    // El tope fue el compás de la pieza más rápida (5 s), no los 10 s de máximo; y al pulso no se le insistió.
    expect(n.topes).toEqual([5_000]);
    expect(n.pedidas).toHaveLength(1);
  });

  it("un pulso que sigue colgado atrasa a las piezas una sola vez: después se lo vuelve a probar sin que nadie lo espere", async () => {
    const n = navegador();
    const llego: { pedida: number; llego: number }[] = [];
    const colgadas: number[] = [];
    n.responderCon(() => {
      if (n.estado.ahora < 20_000 || n.estado.ahora >= 180_000) return { latido: {} };
      colgadas.push(n.estado.ahora / 1000);
      return "colgada";
    });
    n.pulso.suscribir(pedido(["tickets"], 5_000), (_l, en) => void llego.push({ pedida: en, llego: n.estado.ahora }));
    await n.avanzar(300_000);
    // Casi tres minutos colgado: el latido de los 20 s es el único que hizo esperar (un compás). Los otros sesenta llegaron en el acto.
    expect(llego.filter((x) => x.llego > x.pedida)).toEqual([{ pedida: 20_000, llego: 25_000 }]);
    expect(llego).toHaveLength(61);
    // Mientras tanto se lo probó a los 30 s de cada intento, no en cada latido…
    expect(colgadas).toEqual([20, 55, 90, 125, 160]);
    // …y al volver a responder se le hizo caso otra vez: una petición por latido.
    n.pedidas.length = 0;
    await n.avanzar(320_000);
    expect(n.pedidas).toHaveLength(4);
  });

  it("mientras se prueba un pulso en duda, otro latido no manda una segunda prueba", async () => {
    const n = navegador();
    let colgado = true;
    n.responderCon(() => (colgado ? "colgada" : { latido: { catalogo: 1 } }));
    const s = n.pulso.suscribir(pedido(["catalogo"], 10_000), () => {});
    await n.avanzar(10_000); // el primero se colgó
    await n.avanzar(40_000); // pasados sus 30 s sale la prueba, que también se cuelga
    expect(n.pedidas).toHaveLength(2);
    s.latirYa(); // un combo que se monta, la pestaña que vuelve…
    await n.avanzar(42_000);
    s.latirYa();
    await n.avanzar(45_000);
    expect(n.pedidas).toHaveLength(2);
    colgado = false;
    await n.avanzar(90_000);
    expect(n.pedidas.length).toBeGreaterThan(2);
  });

  it("con piezas lentas, un latido espera como mucho 10 s", async () => {
    const n = navegador();
    n.pulso.suscribir(pedido(["turno"], 20_000), () => {});
    await n.avanzar(1);
    expect(n.topes).toEqual([MS_TOPE_DE_UN_LATIDO]);
  });

  it("una petición que revienta también es un fallo, no una pestaña caída", async () => {
    const n = navegador();
    n.responderCon(() => {
      throw new Error("sin red");
    });
    const recibidos: (Latido | null)[] = [];
    n.pulso.suscribir(pedido(["catalogo"], 10_000), (l) => void recibidos.push(l));
    await n.avanzar(10_000);
    expect(recibidos).toEqual([null, null]);
  });

  it("pedir un latido ya (lo que una pieza necesita confirmar) no espera al compás", async () => {
    const n = navegador();
    const tiempos: number[] = [];
    const s = n.pulso.suscribir(pedido(["turno"], 20_000), (_l, en) => void tiempos.push(en));
    await n.avanzar(3_000);
    s.latirYa();
    await n.avanzar(40_000);
    expect(tiempos).toEqual([0, 3_000, 23_000]);
  });

  it("la última pieza que se va apaga el reloj y deja de escuchar la pestaña", async () => {
    const n = navegador();
    const a = n.pulso.suscribir(pedido(["catalogo"], 10_000), () => {});
    const b = n.pulso.suscribir(pedido(["tickets"], 5_000), () => {});
    await n.avanzar(1_000);
    a.soltar();
    expect(n.relojesVivos()).toBe(1);
    b.soltar();
    expect(n.relojesVivos()).toBe(0);
    expect(n.escuchasVivas()).toBe(0);
    n.pedidas.length = 0;
    await n.avanzar(60_000);
    expect(n.pedidas).toHaveLength(0);
  });

  it("una pieza que revienta al recibir su latido no deja sin latido a las demás", async () => {
    const n = navegador();
    let buenas = 0;
    n.pulso.suscribir(pedido(["catalogo"], 10_000), () => {
      throw new Error("pieza rota");
    });
    n.pulso.suscribir(pedido(["catalogo"], 10_000), () => void buenas++);
    await n.avanzar(1);
    expect(buenas).toBe(1);
    // …y su error no se pierde: sale por fuera del latido, donde lo recoge el aviso de errores del navegador.
    expect(n.errores).toHaveLength(1);
  });
});

/**
 * LA REGLA QUE NO SE NEGOCIA (ADR-0758): nadie se entera más tarde que antes. Antes, cada pieza preguntaba con su propio `setInterval`: entre
 * dos preguntas suyas pasaba su periodo, ni un segundo más. Aquí se arman pestañas al azar (piezas que llegan y se van, una base que tarda,
 * temporizadores que llegan tarde) y se mide lo mismo con el pulso.
 */
describe("nadie se entera más tarde que con su sondeo de siempre", () => {
  /** Un azar con semilla: la misma pestaña cada vez que corre la prueba. */
  function azar(semilla: number) {
    let s = semilla >>> 0;
    return (desde: number, hasta: number) => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * (hasta - desde + 1)) + desde;
    };
  }
  /** Los ratos entre dos preguntas seguidas que pasaron de lo que la pieza esperaba (con la holgura de un temporizador que llega tarde). */
  const demoras = (veces: readonly number[], cadaMs: number, holguraMs: number) =>
    veces.slice(1).flatMap((t, i) => (t - veces[i] > cadaMs + holguraMs ? [t - veces[i]] : []));
  const TARDE_MS = 15;

  it("en 60 pestañas al azar, ninguna pieza espera más que su periodo entre dos preguntas", async () => {
    let preguntas = 0;
    for (let semilla = 1; semilla <= 60; semilla++) {
      const al = azar(semilla);
      const n = navegador();
      n.estado.tardaLaBase = () => al(40, 2_000);
      n.estado.llegaTarde = () => al(0, TARDE_MS);
      const piezas: { cadaMs: number; veces: number[]; soltar: () => void }[] = [];
      for (let ahora = 0; ahora < 5 * 60_000; ahora += al(500, 25_000)) {
        await n.avanzar(ahora);
        if (piezas.length < 3 || al(1, 3) > 1) {
          const cadaMs = [5_000, 10_000, 20_000][al(0, 2)];
          const veces: number[] = [];
          const pieza = pedido([(["tickets", "catalogo", "turno"] as const)[al(0, 2)]], cadaMs, { segundoViaje: al(0, 1) === 1 });
          piezas.push({ cadaMs, veces, soltar: n.pulso.suscribir(pieza, (_l, en) => void veces.push(en)).soltar });
        } else {
          piezas[al(0, piezas.length - 1)].soltar();
        }
      }
      for (const { cadaMs, veces } of piezas) {
        preguntas += veces.length;
        // Dos temporizadores tarde seguidos: el de este latido y el del anterior.
        expect({ semilla, cadaMs, demoras: demoras(veces, cadaMs, 2 * TARDE_MS) }).toEqual({ semilla, cadaMs, demoras: [] });
      }
    }
    expect(preguntas).toBeGreaterThan(5_000);
  });

  it("CONTROL: con un solo compás de 20 s para todas, la misma cuenta ve que los tickets llegan tarde", () => {
    const conUnCompasFijo = [0, 20_000, 40_000, 60_000];
    expect(demoras(conUnCompasFijo, 5_000, 2 * TARDE_MS)).toEqual([20_000, 20_000, 20_000]);
    expect(demoras(conUnCompasFijo, 20_000, 2 * TARDE_MS)).toEqual([]);
  });
});

/**
 * El pulso cuenta el tiempo con un reloj que solo avanza (`relojDelPulso`). Con la hora del equipo, el día que Windows la corrige una hora
 * hacia atrás la pestaña se queda muda una hora: medido con las piezas de verdad, ni el ticket del piso, ni la caja, ni la boleta, ni el
 * turno llegaban; con sus `setInterval` de antes llegaban en 5 a 15 s.
 */
describe("el pulso no cuenta el tiempo con la hora del equipo", () => {
  const RAIZ = join(__dirname, "..");
  const archivos = (dir: string): string[] =>
    readdirSync(join(RAIZ, dir)).flatMap((n) => {
      const ruta = `${dir}/${n}`;
      if (statSync(join(RAIZ, ruta)).isDirectory()) return archivos(ruta);
      return /\.tsx?$/.test(n) && !n.includes(".test.") ? [ruta] : [];
    });
  /** `Date.now()` en el código (no en un comentario), salvo la hora que se le muestra a una persona. */
  const conLaHoraDelEquipo = (codigo: string) =>
    codigo.split("\n").filter((l) => /Date\.now\(\)/.test(l.replace(/\/\/.*$|^\s*\*.*$/, "")) && !/setLeidoEn\(Date\.now\(\)\)/.test(l));

  it("ninguna pieza del pulso compara un latido con `Date.now()`", () => {
    const suscritas = ["lib", "components"].flatMap(archivos).filter((a) => /suscribirAlPulso\(/.test(readFileSync(join(RAIZ, a), "utf8")));
    // El que lo arma y las ocho piezas que lo escuchan: si aparece otra, también se mira.
    expect(suscritas.length).toBeGreaterThanOrEqual(9);
    for (const a of [...suscritas, "lib/pulso-de-pestana.ts", "lib/pulso-de-pestana-reglas.ts", "lib/turno-compartido.ts"]) {
      expect({ archivo: a, conLaHora: conLaHoraDelEquipo(readFileSync(join(RAIZ, a), "utf8")) }).toEqual({ archivo: a, conLaHora: [] });
    }
  });

  it("CONTROL: el vigía ve un `Date.now()` en el código y no se confunde con un comentario ni con la hora que se muestra", () => {
    expect(conLaHoraDelEquipo("const pedidoEn = Date.now();")).toHaveLength(1);
    expect(conLaHoraDelEquipo(" * contado con `Date.now()` se queda mudo\n// nunca Date.now()\nsetLeidoEn(Date.now());")).toEqual([]);
  });
});
