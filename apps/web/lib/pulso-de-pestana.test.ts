import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { crearPulso, leerRespuestaDelPulso, MS_ENTRE_PRUEBAS_AL_VOLVER, MS_SIN_PULSO, MS_SIN_PULSO_MAXIMO, MS_TOPE_DE_UN_LATIDO, MS_TRAS_FALLO, type RespuestaDelPulso } from "./pulso-de-pestana";
import { MS_TOPE_DE_ESPERA, type Latido, type Pedido, type Peticion } from "./pulso-de-pestana-reglas";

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
    /** El desfase de las esperas cuando el pulso falla (0 a 1). En su punto medio no adelanta ni atrasa: las horas salen redondas. */
    azar: () => 0.5,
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
    azar: () => estado.azar(),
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

  it("la pieza que después del latido va a buscar algo se entera a la misma hora que cuando preguntaba directo", async () => {
    for (const tarda of [200, 900]) {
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

  it("con la base LENTA esa pieza ya no late más seguido: una respuesta que tarda no adelanta el latido que sigue (2026-12-30)", async () => {
    // Antes, con la base respondiendo en 3,7 s, esta pieza latía cada 6,3 s en vez de cada 10 (y la estación de etiquetas, de 5 s, cada
    // 2,5 s con respuestas de 2,5 s): cuanto más tardaba la base, más se le preguntaba.
    for (const tarda of [1_000, 2_500, 3_700, 9_000]) {
      const n = navegador();
      n.estado.tardaLaBase = () => tarda;
      const veces: number[] = [];
      n.pulso.suscribir(pedido(["impresiones"], 10_000, { segundoViaje: true }), (_l, en) => void veces.push(en));
      await n.avanzar(5 * 60_000);
      const periodos = [...new Set(veces.slice(1).map((t, i) => t - veces[i]))];
      expect({ tarda, periodos, peticiones: n.pedidas.length }).toEqual({ tarda, periodos: [10_000], peticiones: 31 });
    }
    // La estación de etiquetas (5 s) con respuestas de 2,5 s: 12 latidos por minuto, como siempre; antes, 24.
    const n = navegador();
    n.estado.tardaLaBase = () => 2_500;
    n.pulso.suscribir(pedido(["etiquetas"], 5_000, { segundoViaje: true, oculta: true }), () => {});
    await n.avanzar(60_000);
    n.pedidas.length = 0;
    await n.avanzar(11 * 60_000);
    expect(n.pedidas.length / 10).toBe(12);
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
    const recibidos: [Latido | null, number][] = [];
    n.pulso.suscribir(pedido(["tickets"], 5_000), (l) => void recibidos.push([l, n.estado.ahora]));
    await n.avanzar(4_999);
    expect(recibidos).toEqual([]);
    await n.avanzar(5_000);
    expect(recibidos).toEqual([[null, 5_000]]); // el de los 0 s, cortado a los 5: la pieza pregunta por su cuenta
    await n.avanzar(15_000);
    // La siguiente vez ya no le pide al pulso, y no es a los 5 s sino a los 10 (el doble): el pulso está fallando.
    expect(recibidos).toEqual([
      [null, 5_000],
      [null, 15_000],
    ]);
    // Al pulso se lo probó una vez más, a los 10 s (un compás después de saber que falló), sin que nadie esperara esa prueba.
    expect(n.pedidas).toHaveLength(2);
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

  it("si el pulso falla, cada pieza pregunta por su cuenta, y al pulso se lo vuelve a probar al compás y después al doble", async () => {
    const n = navegador();
    let falla = true;
    n.responderCon(() => (falla ? { fallo: true } : { latido: { catalogo: 9 } }));
    const recibidos: [Latido | null, number][] = [];
    n.pulso.suscribir(pedido(["catalogo"], 10_000), (l) => void recibidos.push([l, n.estado.ahora]));
    await n.avanzar(29_999);
    // Falló al llegar: pregunta por su cuenta en el acto, y otra vez a los 20 s (el doble de sus 10). Antes: a los 0, a los 10 y a los 20.
    expect(recibidos).toEqual([
      [null, 0],
      [null, 20_000],
    ]);
    // Al pulso se lo probó a los 10 s (su compás) y volvió a fallar: la prueba que sigue espera el doble, 20 s.
    expect(n.pedidas).toHaveLength(2);
    falla = false;
    // La prueba de los 30 s responde: la pieza recibe lo suyo en ESE viaje, sin esperar su turno (era a los 60 s)…
    await n.avanzar(30_000);
    expect(recibidos.at(-1)).toEqual([{ catalogo: 9 }, 30_000]);
    expect(n.pedidas).toHaveLength(3);
    // …y vuelve a su ritmo de siempre: una petición cada 10 s.
    n.pedidas.length = 0;
    await n.avanzar(60_000);
    expect(n.pedidas).toHaveLength(3);
    expect(recibidos.slice(-3).map(([, cuando]) => cuando)).toEqual([40_000, 50_000, 60_000]);
  });

  it("un pulso colgado se corta cuando toca el siguiente latido, y desde ahí cada pieza pregunta por su cuenta cada vez más espaciado", async () => {
    const n = navegador();
    n.responderCon(() => "colgada");
    const tickets: [Latido | null, number][] = [];
    const precios: number[] = [];
    n.pulso.suscribir(pedido(["tickets"], 5_000), (l) => void tickets.push([l, n.estado.ahora]));
    n.pulso.suscribir(pedido(["catalogo", "campanas"], 10_000), () => void precios.push(n.estado.ahora));
    await n.avanzar(4_999);
    expect(tickets).toHaveLength(0); // sigue esperando al pulso…
    await n.avanzar(5 * 60_000);
    // …hasta los 5 s, que es cuando le tocaba otra vez: ahí se corta y pregunta por su cuenta. Después, a los 10 s de esa, a los 20 de
    // la siguiente, a los 40, y de ahí cada minuto. Antes: cada 5 s, 60 veces en estos cinco minutos.
    expect(tickets.map(([, cuando]) => cuando / 1000)).toEqual([5, 15, 35, 75, 135, 195, 255]);
    expect(tickets.every(([latido]) => latido === null)).toBe(true);
    // La de 10 s: a los 20 de la primera, a los 40, y cada minuto. Antes, 30 veces.
    expect(precios.map((cuando) => cuando / 1000)).toEqual([5, 25, 65, 125, 185, 245]);
    // El tope fue el compás de la pieza más rápida (5 s), no los 10 s de máximo, también para cada prueba del pulso.
    expect([...new Set(n.topes)]).toEqual([5_000]);
  });

  it("ninguna pieza pasa más de un minuto sin preguntar por su cuenta, por más que dure la caída", async () => {
    const n = navegador();
    n.responderCon(() => "colgada");
    const veces: Record<string, number[]> = { tickets: [], precios: [], turno: [], estacion: [] };
    n.pulso.suscribir(pedido(["tickets"], 5_000), () => void veces.tickets.push(n.estado.ahora));
    n.pulso.suscribir(pedido(["catalogo", "campanas"], 10_000, { segundoViaje: true }), () => void veces.precios.push(n.estado.ahora));
    n.pulso.suscribir(pedido(["turno"], 20_000, { segundoViaje: true }), () => void veces.turno.push(n.estado.ahora));
    n.pulso.suscribir(pedido(["impresiones"], 10_000, { segundoViaje: true, oculta: true }), () => void veces.estacion.push(n.estado.ahora));
    await n.avanzar(30 * 60_000);
    for (const [pieza, cuando] of Object.entries(veces)) {
      const esperas = cuando.slice(1).map((t, i) => t - cuando[i]);
      expect({ pieza, mayor: Math.max(...esperas) }).toEqual({ pieza, mayor: MS_TOPE_DE_ESPERA });
      // …y cada espera es mayor o igual que la anterior: nunca vuelve a acelerar mientras el pulso no responda.
      expect({ pieza, creciente: esperas.every((e, i) => i === 0 || e >= esperas[i - 1]) }).toEqual({ pieza, creciente: true });
    }
  });

  it("un pulso que sigue colgado atrasa a las piezas una sola vez: después se lo vuelve a probar sin que nadie lo espere", async () => {
    const n = navegador();
    const llego: { pedida: number; llego: number; conPulso: boolean }[] = [];
    const colgadas: number[] = [];
    n.responderCon(() => {
      if (n.estado.ahora < 20_000 || n.estado.ahora >= 180_000) return { latido: {} };
      colgadas.push(n.estado.ahora / 1000);
      return "colgada";
    });
    n.pulso.suscribir(pedido(["tickets"], 5_000), (l, en) => void llego.push({ pedida: en, llego: n.estado.ahora, conPulso: l !== null }));
    await n.avanzar(300_000);
    // Casi tres minutos colgado: el latido de los 20 s es el único que hizo esperar (un compás). Los demás llegaron en el acto.
    expect(llego.filter((x) => x.llego > x.pedida)).toEqual([{ pedida: 20_000, llego: 25_000, conPulso: false }]);
    // Mientras estuvo colgado la pieza preguntó por su cuenta CINCO veces (a los 25, 35, 55, 95 y 155 s); antes, cada 5 s: más de treinta…
    expect(llego.filter((x) => !x.conPulso).map((x) => x.llego / 1000)).toEqual([25, 35, 55, 95, 155]);
    // …y al pulso se lo probó cuatro veces, cada vez más lejos: a los 5 s de saber que falló, y a los 10, 20 y 40 s de cada corte.
    expect(colgadas).toEqual([20, 30, 45, 70, 115]);
    // La prueba de los 180 s respondió: la pieza recibió lo suyo en ese viaje (no esperó su turno, que era a los 215) y volvió a sus 5 s.
    expect(llego.filter((x) => x.conPulso && x.llego >= 180_000).map((x) => x.llego / 1000).slice(0, 4)).toEqual([180, 185, 190, 195]);
    expect(llego).toHaveLength(4 + 5 + 25);
    // …una petición por latido.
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
    await n.avanzar(20_000); // un compás después sale la prueba, que también se cuelga (hasta los 30 s)
    expect(n.pedidas).toHaveLength(2);
    s.latirYa(); // un combo que se monta, la pestaña que vuelve…
    await n.avanzar(22_000);
    s.latirYa();
    await n.avanzar(25_000);
    expect(n.pedidas).toHaveLength(2);
    colgado = false;
    // Esa prueba falló a los 30 s: la que sigue sale 20 s después (el doble que la anterior), no antes.
    await n.avanzar(49_999);
    expect(n.pedidas).toHaveLength(2);
    await n.avanzar(50_000);
    expect(n.pedidas).toHaveLength(3);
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
    await n.avanzar(20_000);
    expect(recibidos).toEqual([null, null]);
    expect(n.errores).toHaveLength(0);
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
 * NO INSISTIR (2026-12-30). El día que la base de producción dejó de responder, el pulso se cortaba por tiempo, quedaba en duda, y cada
 * pieza volvía a su sondeo suelto al ritmo de siempre: unas 51 peticiones por minuto por pestaña de Vender en vez de 19, sin tiempo de
 * espera, contra una base que ya no daba abasto. ADR-0758 había descartado justo eso («volver a los sondeos sueltos cuando la base está
 * lenta»). Ahora, con el pulso fallando, cada pieza pregunta por su cuenta cada vez más espaciado, y vuelve a su ritmo en cuanto el
 * pulso responde.
 */
describe("con el pulso fallando, nadie insiste", () => {
  /** Cuántas peticiones hace cada pieza cuando pregunta por su cuenta (leído del código de cada una). En Vender con la caja abierta el
   *  marco se aparta (`hayPreciosPropios`): no pregunta nada. */
  const PETICIONES_POR_SU_CUENTA = { marco: 0, precios: 5, tickets: 1, turno: 1 } as const;
  type Pieza = keyof typeof PETICIONES_POR_SU_CUENTA;

  /** Una pestaña de Vender con la caja abierta: las cuatro piezas suscritas al pulso (el stock pregunta aparte, `sondeo-suelto.ts`). */
  function vender(n: ReturnType<typeof navegador>) {
    const porSuCuenta: { pieza: Pieza; cuando: number }[] = [];
    const conPulso: { pieza: Pieza; cuando: number }[] = [];
    const pieza = (nombre: Pieza, p: Pedido) =>
      n.pulso.suscribir(p, (latido) => void (latido === null ? porSuCuenta : conPulso).push({ pieza: nombre, cuando: n.estado.ahora }));
    pieza("marco", pedido(["catalogo", "campanas"], 10_000));
    pieza("precios", pedido(["catalogo", "campanas"], 10_000, { segundoViaje: true }));
    pieza("tickets", pedido(["tickets"], 5_000));
    pieza("turno", pedido(["turno"], 20_000, { segundoViaje: true }));
    /** Las peticiones a la base entre dos momentos: las del pulso (latidos y pruebas) y las de cada pieza por su cuenta. */
    const peticiones = (desde: number, hasta: number, delPulso: number) =>
      delPulso + porSuCuenta.filter((x) => x.cuando >= desde && x.cuando < hasta).reduce((suma, x) => suma + PETICIONES_POR_SU_CUENTA[x.pieza], 0);
    return { porSuCuenta, conPulso, peticiones, veces: (nombre: Pieza) => porSuCuenta.filter((x) => x.pieza === nombre).map((x) => x.cuando / 1000) };
  }

  it("LA CUENTA de una pestaña de Vender: sana, 12 peticiones del pulso por minuto; con el pulso caído, 19 el primer minuto y 8 después (antes, 47)", async () => {
    const n = navegador();
    /** Cuándo salió cada petición del pulso (un latido o una prueba). */
    const delPulso: number[] = [];
    n.responderCon(() => {
      delPulso.push(n.estado.ahora);
      return n.estado.ahora < 60_000 ? { latido: {} } : "colgada";
    });
    const v = vender(n);
    const pulsoEntre = (desde: number, hasta: number) => delPulso.filter((t) => t >= desde && t < hasta).length;

    // SANA (el primer minuto): un latido cada 5 s y ninguna pieza pregunta por su cuenta. Igual que antes de este cambio.
    await n.avanzar(59_999);
    expect(pulsoEntre(0, 60_000)).toBe(12);
    expect(v.porSuCuenta).toEqual([]);

    // La base deja de responder a los 60 s. El latido de los 60 se corta a los 65 (un compás) y cada pieza pregunta por su cuenta…
    await n.avanzar(5 * 60_000);
    expect(v.veces("tickets")).toEqual([65, 75, 95, 135, 195, 255]); // antes: cada 5 s
    expect(v.veces("precios")).toEqual([65, 85, 125, 185, 245]); // antes: cada 10 s, cinco peticiones cada vez
    expect(v.veces("marco")).toEqual([65, 85, 125, 185, 245]);
    expect(v.veces("turno")).toEqual([65, 105, 165, 225, 285]); // antes: cada 20 s
    expect(v.conPulso.filter((x) => x.cuando >= 60_000)).toEqual([]);
    // …y al pulso se lo prueba 5 s después de saber que falló (un compás), y de ahí al doble cada vez: a los 10, 20 y 40 s de cada
    // corte, y después cada minuto. Tres pruebas de más el primer minuto: es lo que cuesta que un tropiezo de la red no dure medio minuto.
    expect(delPulso.filter((t) => t >= 60_000).map((t) => t / 1000)).toEqual([60, 70, 85, 110, 155, 220, 285]);

    // Peticiones por minuto de la pestaña, sin contar el stock (que va aparte):
    const porMinuto = [1, 2, 3, 4].map((minuto) => v.peticiones(minuto * 60_000, (minuto + 1) * 60_000, pulsoEntre(minuto * 60_000, (minuto + 1) * 60_000)));
    expect(porMinuto).toEqual([19, 8, 8, 8]);
    // CONTROL — la cuenta de antes, con cada pieza a su ritmo de siempre y el pulso probado cada 30 s: 12 + 30 + 3 + 2.
    const comoAntes = (60_000 / 5_000) * PETICIONES_POR_SU_CUENTA.tickets + (60_000 / 10_000) * PETICIONES_POR_SU_CUENTA.precios + (60_000 / 20_000) * PETICIONES_POR_SU_CUENTA.turno + 60_000 / MS_TRAS_FALLO;
    expect(comoAntes).toBe(47);
  });

  it("en cuanto el pulso responde, todas las piezas vuelven a su ritmo en UN viaje, aunque su turno estuviera lejos", async () => {
    const n = navegador();
    let colgada = false;
    n.responderCon((p) => (colgada ? "colgada" : { latido: Object.fromEntries(p.senales.map((s) => [s, 1])) }));
    const v = vender(n);
    await n.avanzar(59_999);
    colgada = true;
    await n.avanzar(154_999); // falló a los 60 s; se lo probó a los 70, 85 y 110 s; a todas les toca recién entre los 165 y los 195 s
    colgada = false;
    n.pedidas.length = 0;
    v.conPulso.length = 0;
    await n.avanzar(155_000); // la prueba de los 155 s responde
    expect(n.pedidas.map((p) => p.senales)).toEqual([["catalogo", "campanas", "tickets", "turno"]]);
    expect(v.conPulso.map((x) => [x.pieza, x.cuando / 1000])).toEqual([
      ["marco", 155],
      ["precios", 155],
      ["tickets", 155],
      ["turno", 155],
    ]);
    // Desde ahí, el ritmo de siempre: un latido cada 5 s y nadie pregunta por su cuenta.
    n.pedidas.length = 0;
    v.porSuCuenta.length = 0;
    await n.avanzar(155_000 + 60_000);
    expect(n.pedidas).toHaveLength(12);
    expect(v.porSuCuenta).toEqual([]);
  });

  it("las estaciones de impresión siguen latiendo con la pestaña oculta: no se pausan, solo se espacian mientras el pulso falla", async () => {
    const n = navegador();
    let colgada = false;
    n.responderCon((p) => (colgada ? "colgada" : { latido: Object.fromEntries(p.senales.map((s) => [s, 1])) }));
    const marco: number[] = [];
    const estacion: { cuando: number; conPulso: boolean }[] = [];
    n.pulso.suscribir(pedido(["catalogo", "campanas"], 10_000), () => void marco.push(n.estado.ahora));
    n.pulso.suscribir(pedido(["etiquetas"], 5_000, { segundoViaje: true, oculta: true }), (l) => void estacion.push({ cuando: n.estado.ahora / 1000, conPulso: l !== null }));
    await n.avanzar(21_000);
    n.ocultar();
    marco.length = 0;
    estacion.length = 0;
    await n.avanzar(29_999);
    expect(estacion).toEqual([{ cuando: 25, conPulso: true }]); // oculta y sana: cada 5 s, como siempre
    colgada = true;
    n.pedidas.length = 0;
    await n.avanzar(199_999);
    // La base deja de responder a los 30 s: la estación NO se detiene. Pregunta por su cuenta a los 35, 45, 65, 105 y 165 s (antes, cada 5 s).
    expect(estacion.slice(1)).toEqual([35, 45, 65, 105, 165].map((cuando) => ({ cuando, conPulso: false })));
    // El marco, con la pestaña oculta, no pregunta nada (como siempre), y al pulso se lo prueba solo por la estación: el latido de los
    // 30 s y las pruebas de los 40, 55, 80, 125 y 190 s.
    expect(marco).toEqual([]);
    expect(n.pedidas.map((p) => p.senales)).toEqual([["etiquetas"], ["etiquetas"], ["etiquetas"], ["etiquetas"], ["etiquetas"], ["etiquetas"]]);
    colgada = false;
    estacion.length = 0;
    await n.avanzar(275_000);
    // La prueba de los 255 s responde: la estación recibe lo suyo ahí y vuelve a sus 5 s, todavía oculta.
    expect(estacion).toEqual([
      { cuando: 225, conPulso: false },
      { cuando: 255, conPulso: true },
      { cuando: 260, conPulso: true },
      { cuando: 265, conPulso: true },
      { cuando: 270, conPulso: true },
      { cuando: 275, conPulso: true },
    ]);
  });

  it("volver a la pestaña con el pulso fallando no manda a cada pieza a preguntar por su cuenta: prueba el pulso, y no más de una vez cada 10 s", async () => {
    const n = navegador();
    let colgada = true;
    n.responderCon((p) => (colgada ? "colgada" : { latido: Object.fromEntries(p.senales.map((s) => [s, 1])) }));
    const llamadas: { pieza: string; cuando: number; conPulso: boolean }[] = [];
    n.pulso.suscribir(pedido(["tickets"], 5_000), (l) => void llamadas.push({ pieza: "tickets", cuando: n.estado.ahora / 1000, conPulso: l !== null }));
    n.pulso.suscribir(pedido(["catalogo", "campanas"], 10_000), (l) => void llamadas.push({ pieza: "precios", cuando: n.estado.ahora / 1000, conPulso: l !== null }));
    await n.avanzar(79_999); // falló a los 0 s (cortado a los 5); se lo probó a los 10, 25 y 50 s (la que sigue sería a los 95)
    expect(n.pedidas).toHaveLength(4);
    llamadas.length = 0;
    // A los 80 s la cajera vuelve a la ventana (pasaron 30 s desde la última prueba): se prueba el pulso ya, y NINGUNA pieza sale a preguntar.
    await n.avanzar(80_000);
    n.volver();
    await n.avanzar(82_000);
    expect(n.pedidas).toHaveLength(5);
    n.volver(); // esa prueba sigue en camino: no sale otra
    await n.avanzar(87_000);
    n.volver(); // falló hace 2 s y se pidió hace 7: todavía no
    await n.avanzar(89_999);
    expect(n.pedidas).toHaveLength(5);
    expect(llamadas).toEqual([]);
    expect(MS_ENTRE_PRUEBAS_AL_VOLVER).toBe(10_000);
    // La base vuelve. A los 91 s la cajera vuelve otra vez (11 s desde la última prueba): UNA petición, y las dos piezas reciben lo suyo.
    colgada = false;
    await n.avanzar(91_000);
    n.volver();
    await n.avanzar(91_500);
    expect(n.pedidas).toHaveLength(6);
    expect(n.pedidas[5].senales).toEqual(["tickets", "catalogo", "campanas"]);
    expect(llamadas).toEqual([
      { pieza: "tickets", cuando: 91, conPulso: true },
      { pieza: "precios", cuando: 91, conPulso: true },
    ]);
  });

  it("volver a una pestaña que estuvo atrás durante la caída: las piezas atrasadas esperan lo que diga la prueba, en vez de salir todas a la vez", async () => {
    for (const volvioLaBase of [true, false]) {
      const n = navegador();
      let colgada = true;
      n.responderCon((p) => (colgada ? "colgada" : { latido: Object.fromEntries(p.senales.map((s) => [s, 1])) }));
      const llamadas: { pieza: string; cuando: number; conPulso: boolean }[] = [];
      n.pulso.suscribir(pedido(["tickets"], 5_000), (l) => void llamadas.push({ pieza: "tickets", cuando: n.estado.ahora / 1000, conPulso: l !== null }));
      n.pulso.suscribir(pedido(["catalogo", "campanas"], 10_000), (l) => void llamadas.push({ pieza: "precios", cuando: n.estado.ahora / 1000, conPulso: l !== null }));
      await n.avanzar(6_000); // el pulso falló (cortado a los 5 s): cada una preguntó por su cuenta
      n.ocultar();
      await n.avanzar(200_000); // más de tres minutos atrás: oculta no late nadie
      expect(llamadas).toHaveLength(2);
      expect(n.pedidas).toHaveLength(1);
      colgada = !volvioLaBase;
      llamadas.length = 0;
      n.estado.visible = true;
      n.volver();
      await n.avanzar(200_001);
      expect(n.pedidas).toHaveLength(2); // la prueba, una sola petición
      if (volvioLaBase) {
        // Respondió: las dos piezas se ponen al día con esa petición. Antes: cada una salía a preguntar por su cuenta (7 peticiones en Vender).
        expect(llamadas).toEqual([
          { pieza: "tickets", cuando: 200, conPulso: true },
          { pieza: "precios", cuando: 200, conPulso: true },
        ]);
      } else {
        // Sigue caída: nadie preguntó todavía; cuando la prueba se corta (un compás, 5 s), cada pieza pregunta por su cuenta.
        expect(llamadas).toEqual([]);
        await n.avanzar(205_000);
        expect(llamadas).toEqual([
          { pieza: "tickets", cuando: 205, conPulso: false },
          { pieza: "precios", cuando: 205, conPulso: false },
        ]);
      }
    }
  });

  it("cada espera lleva su desfase al azar (±20 %), y ni con el azar en contra pasa de un minuto", async () => {
    const veces = async (azar: number) => {
      const n = navegador();
      n.estado.azar = () => azar;
      n.responderCon(() => "colgada");
      const cuando: number[] = [];
      n.pulso.suscribir(pedido(["tickets"], 5_000), () => void cuando.push(n.estado.ahora / 1000));
      await n.avanzar(4 * 60_000);
      return cuando;
    };
    // Con el azar en 0, cada espera es un 20 % más corta: 8, 16, 32 y 48 s. Con el azar en 1, un 20 % más larga: 12, 24 y 48 s; al
    // tope lo que pasaría del minuto se devuelve hacia abajo (48 s).
    expect(await veces(0)).toEqual([5, 13, 29, 61, 109, 157, 205]);
    expect(await veces(1)).toEqual([5, 17, 41, 89, 137, 185, 233]);
    expect(await veces(0.5)).toEqual([5, 15, 35, 75, 135, 195]);
  });

  it("una pieza que se monta mientras el pulso falla pregunta al llegar, como siempre, y después se espacia desde su propia cuenta", async () => {
    const n = navegador();
    n.responderCon(() => "colgada");
    n.pulso.suscribir(pedido(["tickets"], 5_000), () => {});
    await n.avanzar(100_000);
    const turno: number[] = [];
    n.pulso.suscribir(pedido(["turno"], 20_000, { segundoViaje: true }), (l) => void (l === null && turno.push(n.estado.ahora / 1000)));
    await n.avanzar(5 * 60_000);
    // Una hoja con el combo «Responsable» que se abre a los 100 s: la lista se pide ya (la hoja la necesita), y después a los 40 s y cada minuto.
    expect(turno).toEqual([100, 140, 200, 260]);
  });

  it("si lo que pasa es que la base no tiene el pulso, no es una base lenta: las piezas vuelven a su ritmo de siempre", async () => {
    const n = navegador();
    let respuesta: RespuestaDelPulso | "colgada" = "colgada";
    n.responderCon(() => respuesta);
    const tickets: number[] = [];
    n.pulso.suscribir(pedido(["tickets"], 5_000), (l) => void (l === null && tickets.push(n.estado.ahora / 1000)));
    await n.avanzar(24_999);
    expect(tickets).toEqual([5, 15]); // fallando: espaciada (la que sigue sería a los 35 s)
    respuesta = { sinPulso: true }; // la prueba de los 25 s dice que la función no está (la migración sin pegar, o una cuenta sin permiso)
    await n.avanzar(50_000);
    expect(tickets).toEqual([5, 15, 30, 35, 40, 45, 50]); // cada 5 s, como siempre que no hay pulso
    expect(n.pedidas).toHaveLength(3); // el latido del arranque y las pruebas de los 10 y los 25 s
  });

  it("una prueba que revienta de una manera inesperada no deja al pulso sin volver a probarse nunca", async () => {
    let relojes: { fn: () => void; en: number; vivo: boolean }[] = [];
    let ahora = 0;
    let modo: "falla" | "revienta" | "responde" = "falla";
    const pedidas: number[] = [];
    const recibidos: [boolean, number][] = [];
    const pulso = crearPulso({
      // No es una función `async`: cuando revienta lo hace en el acto, sin devolver una promesa.
      pedir: (p) => {
        pedidas.push(ahora / 1000);
        if (modo === "revienta") throw new Error("el navegador no dejó ni salir la petición");
        return Promise.resolve<RespuestaDelPulso>(modo === "falla" ? { fallo: true } : { latido: Object.fromEntries(p.senales.map((x) => [x, 1])) });
      },
      haySesion: async () => true,
      visible: () => true,
      ahora: () => ahora,
      azar: () => 0.5,
      enUnRato: (fn, ms) => {
        const reloj = { fn, en: ahora + ms, vivo: true };
        relojes.push(reloj);
        return () => void (reloj.vivo = false);
      },
      alCambiarLaPestana: () => () => {},
    });
    const avanzar = async (hasta: number) => {
      for (;;) {
        for (let i = 0; i < 12; i++) await Promise.resolve();
        const proximo = relojes.filter((r) => r.vivo && r.en <= hasta).sort((a, b) => a.en - b.en)[0];
        if (!proximo) break;
        proximo.vivo = false;
        ahora = Math.max(ahora, proximo.en);
        proximo.fn();
      }
      ahora = hasta;
      relojes = relojes.filter((r) => r.vivo);
    };
    pulso.suscribir(pedido(["catalogo"], 10_000), (l) => void recibidos.push([l !== null, ahora / 1000]));
    await avanzar(29_000); // falló al llegar, y la prueba de los 10 s también (la que sigue, 20 s después)
    modo = "revienta";
    await avanzar(59_000); // la prueba de los 30 s revienta: se vuelve a mirar 30 s después
    modo = "responde";
    await avanzar(61_000);
    expect(pedidas).toEqual([0, 10, 30, 60]);
    expect(recibidos.at(-1)).toEqual([true, 60]);
  });

  it("dos sedes en la pestaña y una sola falla: el pulso queda fallando para las dos, pero lo que sí respondió se entrega", async () => {
    const n = navegador();
    n.responderCon((p) => (p.ubicacionId === "lima" ? { fallo: true } : { latido: { turno: "h1" } }));
    const recibidos: [string, Latido | null, number][] = [];
    n.pulso.suscribir(pedido(["turno"], 20_000), (l) => void recibidos.push(["tru", l, n.estado.ahora / 1000]));
    n.pulso.suscribir({ ...pedido(["turno"], 20_000), ubicacionId: "lima" }, (l) => void recibidos.push(["lima", l, n.estado.ahora / 1000]));
    await n.avanzar(29_999);
    expect(recibidos).toEqual([
      ["tru", { turno: "h1" }, 0],
      ["lima", null, 0],
      ["tru", null, 20],
    ]);
    // Las dos peticiones del latido y las dos de la prueba de los 10 s (una por sede; cuentan como un solo intento).
    expect(n.pedidas).toHaveLength(4);
  });
});

/**
 * UN TROPIEZO NO ES UNA CAÍDA (2026-12-30). Una sola falla del pulso casi nunca es la base: es la red de la tienda que parpadeó, el
 * celular que volvió de estar guardado, la computadora que despertó. Si tras esa falla al pulso se lo probara recién a los 30 s, cada
 * tropiezo dejaría la pantalla medio minuto a media marcha (los tickets del piso a los 10 y a los 20 s en vez de cada 5), y en una
 * tienda eso pasa varias veces al día. Por eso la PRIMERA prueba sale al compás de la pestaña (5 o 10 s): si era un tropiezo, todo
 * vuelve ahí mismo. Si la base de verdad no responde, cada prueba espera el doble que la anterior, hasta una por minuto: una petición
 * liviana por pestaña, que es lo que cuesta saber cuándo volvió.
 */
describe("un tropiezo no es una caída: al pulso se lo prueba pronto, y después cada vez menos", () => {
  it("una sola falla (la red parpadeó): al compás siguiente el pulso responde y todas vuelven a su ritmo", async () => {
    const n = navegador();
    let tropiezo = false;
    n.responderCon((p) => (tropiezo ? { fallo: true } : { latido: Object.fromEntries(p.senales.map((s) => [s, 1])) }));
    const tickets: { cuando: number; conPulso: boolean }[] = [];
    const turno: { cuando: number; conPulso: boolean }[] = [];
    n.pulso.suscribir(pedido(["tickets"], 5_000), (l) => void tickets.push({ cuando: n.estado.ahora / 1000, conPulso: l !== null }));
    n.pulso.suscribir(pedido(["turno"], 20_000, { segundoViaje: true }), (l) => void turno.push({ cuando: n.estado.ahora / 1000, conPulso: l !== null }));
    await n.avanzar(59_999);
    tickets.length = 0;
    turno.length = 0;
    tropiezo = true;
    await n.avanzar(60_000); // el latido de los 60 s falla…
    tropiezo = false; // …y la red ya volvió
    await n.avanzar(90_000);
    // A los 60 s cada pieza pregunta por su cuenta (el tropiezo no se nota). A los 65 s —un compás después— se prueba el pulso, responde,
    // y desde ahí cada una va a su ritmo de siempre. Con la prueba recién a los 30 s, los tickets se habrían mirado a los 60, 70 y 90 s.
    expect(tickets).toEqual([
      { cuando: 60, conPulso: false },
      { cuando: 65, conPulso: true },
      { cuando: 70, conPulso: true },
      { cuando: 75, conPulso: true },
      { cuando: 80, conPulso: true },
      { cuando: 85, conPulso: true },
      { cuando: 90, conPulso: true },
    ]);
    // El turno (cada 20 s) habría esperado 40 s por su cuenta: recibe lo suyo en la prueba de los 65 s y sigue cada 20.
    expect(turno).toEqual([
      { cuando: 60, conPulso: false },
      { cuando: 65, conPulso: true },
      { cuando: 85, conPulso: true },
    ]);
  });

  it("si la base de verdad no responde, cada prueba espera el doble que la anterior, hasta una por minuto", async () => {
    const pruebas = async (piezas: Pedido[]) => {
      const n = navegador();
      const delPulso: number[] = [];
      n.responderCon(() => {
        delPulso.push(n.estado.ahora / 1000);
        return "colgada";
      });
      for (const p of piezas) n.pulso.suscribir(p, () => {});
      await n.avanzar(5 * 60_000);
      return delPulso;
    };
    // Vender o Caja (compás de 5 s): el latido del arranque se corta a los 5 s. La primera prueba sale 5 s después de saberlo; cada una
    // se corta a los 5 s, y la siguiente espera 10, 20 y 40 s y de ahí un minuto. Ocho peticiones livianas en cinco minutos.
    expect(await pruebas([pedido(["tickets"], 5_000), pedido(["catalogo", "campanas"], 10_000)])).toEqual([0, 10, 25, 50, 95, 160, 225, 290]);
    // Una pantalla cualquiera (solo el marco, compás de 10 s): 10, 20 y 40 s, y de ahí un minuto.
    expect(await pruebas([pedido(["catalogo", "campanas"], 10_000)])).toEqual([0, 20, 50, 100, 170, 240]);
  });
});

/**
 * Y SI LO QUE FALLA ES LA PREGUNTA DE UNA PIEZA (2026-12-30). El pulso puede andar bien y fallar lo que una pieza va a buscar después
 * (la lista de turno, las listas de Vender, la cola de una estación), o lo que pregunta por su cuenta. Cada pedido de sondeo se corta
 * ahora a los 10 s: sin más, una lectura que antes se quedaba colgada un minuto pasaría a repetirse en cada latido. Por eso la pieza le
 * dice al pulso cómo le fue (`anotar`), y el pulso espacia SUS latidos con la misma regla: el doble por cada falla seguida, hasta un minuto.
 */
describe("la pieza a la que le falla su propia pregunta también se espacia", () => {
  it("con el pulso sano, sus latidos se espacian (el doble por cada falla seguida, hasta un minuto) y los de las demás no cambian", async () => {
    const n = navegador();
    const turno: number[] = [];
    const tickets: number[] = [];
    n.pulso.suscribir(pedido(["tickets"], 5_000), (_l, en) => void tickets.push(en / 1000));
    // El combo «Responsable»: el pulso le trae la huella, pero la lista que va a buscar después falla cada vez (la tabla está tomada).
    const s = n.pulso.suscribir(pedido(["turno"], 20_000, { segundoViaje: true }), (l, en) => {
      expect(l).not.toBeNull();
      turno.push(en / 1000);
      s.anotar(false);
    });
    await n.avanzar(5 * 60_000);
    // Antes: cada 20 s (16 veces en cinco minutos). Ahora: a los 40 s de la primera falla, y de ahí cada minuto.
    expect(turno).toEqual([0, 40, 100, 160, 220, 280]);
    // Los tickets, que no fallaron, siguen cada 5 s.
    expect(tickets).toHaveLength(61);
    expect(n.pedidas).toHaveLength(61);
  });

  it("la pieza avisa cuando SABE que falló (su lectura tarda): la espera cuenta desde ahí", async () => {
    const n = navegador();
    const turno: number[] = [];
    const s = n.pulso.suscribir(pedido(["turno"], 20_000, { segundoViaje: true }), (_l, en) => void turno.push(en / 1000));
    await n.avanzar(1_000);
    expect(turno).toEqual([0]);
    await n.avanzar(10_000);
    s.anotar(false); // su lectura se cortó a los 10 s
    await n.avanzar(3 * 60_000);
    // A los 10 s supo que falló: vuelve a los 40 s de eso (el doble de sus 20), no a los 20 de siempre.
    expect(turno).toEqual([0, 50, 70, 90, 110, 130, 150, 170]);
  });

  it("cuando su pregunta vuelve a salir bien, la pieza vuelve a su ritmo de siempre, y la cuenta de fallas empieza de cero", async () => {
    const n = navegador();
    const turno: number[] = [];
    const s = n.pulso.suscribir(pedido(["turno"], 20_000), (_l, en) => {
      turno.push(en / 1000);
      s.anotar(en >= 100_000 && en !== 200_000); // falla hasta los 100 s, y una vez más a los 200
    });
    await n.avanzar(300_000);
    // Tras las fallas de los 0 y los 40 s esperó 40 s y un minuto. La de los 200 s es la primera de otra racha: espera 40 s, no un minuto.
    expect(turno).toEqual([0, 40, 100, 120, 140, 160, 180, 200, 240, 260, 280, 300]);
  });

  it("LA CUENTA de una pestaña de Vender con la base SIN RESPONDER NADA (como el 2026-12-30): 12 peticiones el primer minuto y 4 o 5 después (antes, 47)", async () => {
    const n = navegador();
    const delPulso: number[] = [];
    n.responderCon(() => {
      delPulso.push(n.estado.ahora);
      return n.estado.ahora < 60_000 ? { latido: {} } : "colgada";
    });
    /** Lo que cada pieza le pide a la base cuando pregunta por su cuenta y la base no responde (leído de su código): Vender, la versión
     *  y la firma (al no pasar, ya no pide las listas); los tickets y el turno, su lista. Cada pedido se corta a los 10 s, la pieza se
     *  lo dice al pulso, y mientras su pregunta no volvió no lanza otra. */
    const PIDE = { precios: 2, tickets: 1, turno: 1 } as const;
    const salieron: { pieza: keyof typeof PIDE; cuando: number }[] = [];
    const enCamino: { vuelve: number; alVolver: () => void }[] = [];
    const pieza = (nombre: keyof typeof PIDE, p: Pedido) => {
      let preguntando = false;
      const s = n.pulso.suscribir(p, (latido) => {
        if (latido !== null || preguntando) return;
        preguntando = true;
        salieron.push({ pieza: nombre, cuando: n.estado.ahora });
        enCamino.push({
          vuelve: n.estado.ahora + 10_000,
          alVolver: () => {
            preguntando = false;
            s.anotar(false);
          },
        });
      });
    };
    n.pulso.suscribir(pedido(["catalogo", "campanas"], 10_000), () => {}); // el marco: en Vender con la caja abierta no pregunta
    pieza("precios", pedido(["catalogo", "campanas"], 10_000, { segundoViaje: true }));
    pieza("tickets", pedido(["tickets"], 5_000));
    pieza("turno", pedido(["turno"], 20_000, { segundoViaje: true }));
    // De segundo en segundo, para que cada pregunta «se corte» justo a los 10 s de salir.
    for (let t = 1_000; t <= 5 * 60_000; t += 1_000) {
      await n.avanzar(t);
      for (const pregunta of enCamino.splice(0)) {
        if (pregunta.vuelve <= t) pregunta.alVolver();
        else enCamino.push(pregunta);
      }
    }
    const veces = (nombre: keyof typeof PIDE) => salieron.filter((x) => x.pieza === nombre).map((x) => x.cuando / 1000);
    // El pulso se corta a los 65 s. Desde ahí cada pieza pregunta por su cuenta cada vez más espaciado, contando desde que SU pregunta
    // se cortó: en régimen, una vez cada 70 s (el minuto de espera y los 10 s del corte). Antes: cada 10, cada 5 y cada 20 s.
    expect(veces("precios")).toEqual([65, 95, 145, 215, 285]);
    expect(veces("tickets")).toEqual([65, 95, 135, 195, 265]);
    expect(veces("turno")).toEqual([65, 115, 185, 255]);
    expect(delPulso.filter((t) => t >= 60_000).map((t) => t / 1000)).toEqual([60, 70, 85, 110, 155, 220, 285]);
    const porMinuto = [1, 2, 3, 4].map((minuto) => {
      const [desde, hasta] = [minuto * 60_000, (minuto + 1) * 60_000];
      const dePiezas = salieron.filter((x) => x.cuando >= desde && x.cuando < hasta).reduce((suma, x) => suma + PIDE[x.pieza], 0);
      return dePiezas + delPulso.filter((t) => t >= desde && t < hasta).length;
    });
    // Sin contar el stock, que pregunta aparte (`sondeo-suelto.ts`: dos veces el primer minuto y menos de una por minuto después).
    expect(porMinuto).toEqual([12, 4, 5, 5]);
  });

  it("si además el pulso está fallando, las dos esperas no se suman: nunca más de un minuto desde que su pregunta falló", async () => {
    const n = navegador();
    n.responderCon(() => "colgada");
    const precios: number[] = [];
    /** Los temporizadores de la propia prueba: la lectura de la pieza, que se corta 10 s después de salir. */
    const porSuCuenta: (() => void)[] = [];
    const s = n.pulso.suscribir(pedido(["catalogo", "campanas"], 10_000, { segundoViaje: true }), (l) => {
      expect(l).toBeNull();
      const salio = n.estado.ahora;
      precios.push(salio / 1000);
      porSuCuenta.push(() => void (n.estado.ahora >= salio + 10_000 && s.anotar(false)));
    });
    // Se avanza de segundo en segundo para que la pieza avise de su falla a los 10 s de cada pregunta.
    for (let t = 1_000; t <= 6 * 60_000; t += 1_000) {
      await n.avanzar(t);
      const pendientes = porSuCuenta.splice(0);
      for (const mirar of pendientes) {
        const antes = precios.length;
        mirar();
        if (n.estado.ahora < precios[antes - 1] * 1000 + 10_000) porSuCuenta.push(mirar);
      }
    }
    // El pulso se cortó a los 10 s; la pieza pregunta por su cuenta y esa pregunta se corta 10 s después. De ahí: 20 s, 40 s y un
    // minuto DESDE que supo que falló (70 s entre pregunta y pregunta: el minuto de espera y los 10 s que tardó en cortarse).
    expect(precios).toEqual([10, 40, 90, 160, 230, 300]);
  });

  it("en cuanto el pulso responde, la pieza recibe lo suyo aunque su propia espera fuera larga", async () => {
    const n = navegador();
    let colgada = true;
    n.responderCon((p) => (colgada ? "colgada" : { latido: Object.fromEntries(p.senales.map((x) => [x, 1])) }));
    const recibidos: [boolean, number][] = [];
    const s = n.pulso.suscribir(pedido(["catalogo", "campanas"], 10_000, { segundoViaje: true }), (l) => {
      recibidos.push([l !== null, n.estado.ahora / 1000]);
      if (l === null) s.anotar(false);
    });
    await n.avanzar(99_999); // falló a los 10 s; por su cuenta a los 10, 30 y 70 s (le toca a los 130); el pulso se probó a los 20 y a los 50
    expect(recibidos).toEqual([
      [false, 10],
      [false, 30],
      [false, 70],
    ]);
    colgada = false;
    await n.avanzar(120_000); // la prueba de los 100 s responde
    expect(recibidos.slice(3)).toEqual([
      [true, 100],
      [true, 110],
      [true, 120],
    ]);
  });

  it("una pieza que ya se fue puede avisar tarde sin despertar nada", async () => {
    const n = navegador();
    const s = n.pulso.suscribir(pedido(["turno"], 20_000), () => {});
    await n.avanzar(1_000);
    s.soltar();
    s.anotar(false);
    s.anotar(true);
    expect(n.relojesVivos()).toBe(0);
    await n.avanzar(120_000);
    expect(n.pedidas).toHaveLength(1);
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

  /**
   * Y CUANDO LA BASE NO RESPONDE, NADIE INSISTE (2026-12-30). Las mismas pestañas al azar, pero la base se cuelga por tramos. Se mira
   * cada pieza por separado: mientras recibe del pulso, lo de arriba; mientras pregunta por su cuenta, entre dos preguntas suyas pasa
   * al menos el doble de su periodo menos el desfase (1,6 veces) y nunca más de un minuto. Si entre las dos el pulso respondió (la
   * caída terminó y empezó otra; la pieza no lo recibió porque se montó con la prueba ya en camino), la cuenta empieza de nuevo:
   * ahí lo que se exige es su periodo de siempre, nunca menos.
   */
  /** Los ratos entre dos preguntas seguidas POR SU CUENTA que no cumplen. `respondio`: cuándo trajo algo el pulso, a cualquier pieza. */
  const insistencias = (eventos: readonly { cuando: number; conPulso: boolean }[], cadaMs: number, holguraMs: number, respondio: readonly number[] = []) =>
    eventos.slice(1).flatMap((e, i) => {
      const antes = eventos[i];
      if (e.conPulso || antes.conPulso) return [];
      const rato = e.cuando - antes.cuando;
      const otraCaida = respondio.some((t) => t >= antes.cuando && t <= e.cuando);
      return rato < (otraCaida ? cadaMs : 1.6 * cadaMs) || rato > MS_TOPE_DE_ESPERA + holguraMs ? [rato] : [];
    });

  it("en 40 pestañas al azar con caídas, mientras el pulso falla ninguna pieza pregunta más seguido que 1,6 veces su periodo ni espera más de un minuto", async () => {
    let porSuCuenta = 0;
    let conPulso = 0;
    for (let semilla = 1; semilla <= 40; semilla++) {
      const al = azar(semilla);
      const n = navegador();
      n.estado.azar = () => al(0, 1_000) / 1_000;
      n.estado.tardaLaBase = () => al(40, 400);
      n.estado.llegaTarde = () => al(0, TARDE_MS);
      let colgada = false;
      n.responderCon(() => (colgada ? "colgada" : { latido: {} }));
      /** Cuándo trajo algo el pulso, a cualquier pieza. */
      const respondio: number[] = [];
      const piezas: { cadaMs: number; eventos: { cuando: number; pedida: number; conPulso: boolean }[]; soltar: () => void }[] = [];
      for (let ahora = 0; ahora < 20 * 60_000; ahora += al(500, 45_000)) {
        await n.avanzar(ahora);
        // La base cambia de estado una de cada cuatro veces: tramos colgada de unos segundos a varios minutos.
        if (al(1, 4) === 1) colgada = !colgada;
        if (piezas.length < 3 || al(1, 3) > 1) {
          const cadaMs = [5_000, 10_000, 20_000][al(0, 2)];
          const eventos: { cuando: number; pedida: number; conPulso: boolean }[] = [];
          const pieza = pedido([(["tickets", "catalogo", "turno"] as const)[al(0, 2)]], cadaMs, { segundoViaje: al(0, 1) === 1 });
          const alLatir = (l: Latido | null, en: number) => {
            eventos.push({ cuando: n.estado.ahora, pedida: en, conPulso: l !== null });
            if (l !== null) respondio.push(n.estado.ahora);
          };
          piezas.push({ cadaMs, eventos, soltar: n.pulso.suscribir(pieza, alLatir).soltar });
        } else {
          piezas[al(0, piezas.length - 1)].soltar();
        }
      }
      for (const { cadaMs, eventos } of piezas) {
        porSuCuenta += eventos.filter((e) => !e.conPulso).length;
        conPulso += eventos.filter((e) => e.conPulso).length;
        expect({ semilla, cadaMs, insistencias: insistencias(eventos, cadaMs, 2 * TARDE_MS, respondio) }).toEqual({ semilla, cadaMs, insistencias: [] });
        // Y entre dos latidos seguidos que SÍ trajo el pulso, lo de siempre: nunca más que su periodo.
        const sanos = eventos.slice(1).flatMap((e, i) => (e.conPulso && eventos[i].conPulso && e.pedida - eventos[i].pedida > cadaMs + 2 * TARDE_MS ? [e.pedida - eventos[i].pedida] : []));
        expect({ semilla, cadaMs, sanos }).toEqual({ semilla, cadaMs, sanos: [] });
      }
    }
    // La prueba mira las dos cosas de verdad: miles de latidos del pulso y cientos de preguntas por su cuenta.
    expect(conPulso).toBeGreaterThan(3_000);
    expect(porSuCuenta).toBeGreaterThan(300);
  });

  it("CONTROL: con cada pieza a su ritmo de siempre (como antes), la misma cuenta ve la insistencia", () => {
    const comoAntes = [0, 5_000, 10_000, 15_000].map((cuando) => ({ cuando, conPulso: false }));
    expect(insistencias(comoAntes, 5_000, 2 * TARDE_MS)).toEqual([5_000, 5_000, 5_000]);
    const espaciada = [5_000, 15_000, 35_000, 75_000, 135_000].map((cuando) => ({ cuando, conPulso: false }));
    expect(insistencias(espaciada, 5_000, 2 * TARDE_MS)).toEqual([]);
    // Y tampoco deja pasar a una pieza que se quedó muda más de un minuto.
    expect(insistencias([{ cuando: 0, conPulso: false }, { cuando: 90_000, conPulso: false }], 5_000, 2 * TARDE_MS)).toEqual([90_000]);
  });
});

/**
 * ¿LA BASE RESPONDIÓ? (2026-12-30). «Nadie insiste» es para una base que NO RESPONDE. Si `fn_pulso` responde que no —no está, esta
 * cuenta no puede llamarla, o una migración la dejó rota y devuelve un error— la base no está lenta: contestó en milisegundos. Leer
 * ese «no» como una caída dejaría a todas las pestañas de todas las tiendas preguntando una vez por minuto con la base perfecta: el
 * ticket del piso llegaría a la caja hasta un minuto tarde, y nada avisaría. Con un «no», la pestaña queda sin pulso y cada pieza
 * sigue por su cuenta a su ritmo de siempre; la que falle sola se espacia sola (`anotar`).
 */
describe("¿la base respondió? Un «no» de la base no es una base lenta", () => {
  const conError = (code: string | undefined, status: number) => ({ data: null, error: code === undefined ? { message: "<html>…</html>" } : { code, message: "…" }, status });

  it("un latido es un latido", () => {
    expect(leerRespuestaDelPulso({ data: { catalogo: 7 }, error: null, status: 200 })).toEqual({ latido: { catalogo: 7 } });
  });

  it.each([
    ["la base no tiene la función (la migración sin pegar)", conError("PGRST202", 404)],
    ["esta cuenta no puede llamarla", conError("42501", 403)],
    ["esta cuenta no puede llamarla, y la base lo dice con un 401", conError("42501", 401)],
    ["una migración le quitó una función que el pulso llama", conError("42883", 404)],
    ["una migración le quitó una columna que el pulso lee", conError("42703", 400)],
    ["una migración le quitó una tabla que el pulso lee", conError("42P01", 404)],
    ["la función lanza un error propio", conError("P0001", 400)],
    ["un dato que la función no sabe leer", conError("22P02", 400)],
    ["la base no entiende el pedido", conError("PGRST100", 400)],
    ["respondió sin nada (la función devolvió nulo)", { data: null, error: null, status: 200 }],
    ["respondió una lista en vez de un latido", { data: [], error: null, status: 200 }],
    ["respondió un texto", { data: "ok", error: null, status: 200 }],
  ])("%s: la base respondió que no → sin pulso, cada pieza a su ritmo", (_caso, resultado) => {
    expect(leerRespuestaDelPulso(resultado)).toEqual({ sinPulso: true });
  });

  it.each([
    ["sin red (el pedido ni salió)", { data: null, error: { code: "", message: "TypeError: Failed to fetch" }, status: 0 }],
    ["cortado por tiempo", { data: null, error: { code: "", message: "AbortError: signal is aborted without reason" }, status: 0 }],
    ["la base canceló la consulta por lenta", conError("57014", 500)],
    ["la base canceló la consulta por lenta, venga con el estado que venga", conError("57014", 400)],
    ["la base no tiene conexiones libres", conError("53300", 503)],
    ["la API no consigue conexión con la base", conError("PGRST000", 503)],
    ["la API se quedó esperando una conexión", conError("PGRST003", 504)],
    ["un error interno de la base", conError("XX000", 500)],
    ["la base pide turno", conError("PT429", 429)],
    ["la sesión venció (se renueva sola)", conError("PGRST301", 401)],
    ["la puerta de entrada responde una página de error", conError(undefined, 502)],
    ["la puerta de entrada bloquea el pedido (no es la base quien responde)", conError(undefined, 403)],
    ["una respuesta vacía que no es de la base", { data: null, error: null, status: 204 }],
  ])("%s: la base no respondió → falla, y nadie insiste", (_caso, resultado) => {
    expect(leerRespuestaDelPulso(resultado)).toEqual({ fallo: true });
  });

  it("con la función rota, la pestaña NO queda a una pregunta por minuto: cada pieza sigue a su ritmo de siempre", async () => {
    const n = navegador();
    // Lo que devuelve la base cuando una migración le quitó al pulso una columna: un 400 con su código, en milisegundos.
    n.responderCon(() => leerRespuestaDelPulso(conError("42703", 400)));
    const tickets: number[] = [];
    n.pulso.suscribir(pedido(["tickets"], 5_000), (l) => void (l === null && tickets.push(n.estado.ahora / 1000)));
    await n.avanzar(60_000);
    // Cada 5 s, por su cuenta. Leído como una caída, habría preguntado a los 0, 10, 30 y 70 s, y de ahí una vez por minuto.
    expect(tickets).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60]);
    // …y al pulso no se le insiste: se lo vuelve a mirar a los 5 minutos, como cuando la función no está.
    expect(n.pedidas).toHaveLength(1);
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
