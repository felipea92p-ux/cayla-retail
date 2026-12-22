import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La Mac de la caja sabe que es la caja preguntándole a su ayudante si ve la ticketera (`boletasPorAyudante`, ADR-0670). El 2026-11-24 la
 * estación de TRU se apagó entre dos ventas del piso: una respuesta falló, la Mac se dio por «no soy la caja» y no volvió a preguntar
 * hasta recargar, con dos boletas esperando en la cola. Estas pruebas recorren eso sin recargar el módulo entre pasos.
 */

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36";
const CON_TICKETERA = { ok: true, version: 4, chrome: true, impresora: false, ticketera: true };
const SIN_TICKETERA = { ...CON_TICKETERA, ticketera: false };
/** El ayudante de Windows (ADR-0750, 2026-12-21): ve la Brother y nunca imprime boletas. */
const AYUDANTE_WINDOWS = { ok: true, version: 1, sistema: "windows", chrome: true, impresora: true, ticketera: false };

const plataformaDe = (userAgent: string) =>
  userAgent.includes("iPhone") ? "iPhone" : userAgent.includes("Windows") ? "Win32" : userAgent.includes("Android") ? "Linux armv8l" : "MacIntel";

/** «falla»: nadie contestó (conexión rechazada). «tarde»: no contestó a tiempo (el tope de `AbortSignal.timeout`). */
type Respuesta = object | "falla" | "tarde";

const MARCA = "cayla-ayudante-windows";

function equipo(userAgent: string, respuestas: Respuesta[], { marca }: { marca?: "si" } = {}) {
  const preguntas: string[] = [];
  const oyentesPestana = new Map<string, () => void>();
  const pestana = { visibilityState: "visible" as "visible" | "hidden" };
  // El `localStorage` del equipo, donde vive la marca de Windows (ADR-0750).
  const guardado = new Map<string, string>(marca ? [[MARCA, marca]] : []);
  vi.stubGlobal("navigator", { userAgent, platform: plataformaDe(userAgent) });
  vi.stubGlobal("window", {
    setInterval,
    clearInterval,
    setTimeout,
    clearTimeout,
    localStorage: { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal("document", {
    get visibilityState() {
      return pestana.visibilityState;
    },
    addEventListener: (tipo: string, f: () => void) => oyentesPestana.set(tipo, f),
    removeEventListener: (tipo: string) => oyentesPestana.delete(tipo),
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      preguntas.push(url);
      const r = respuestas.length > 1 ? respuestas.shift()! : respuestas[0];
      if (r === "falla") throw new TypeError("Failed to fetch");
      if (r === "tarde") throw new DOMException("el ayudante no respondió a tiempo", "TimeoutError");
      return { json: async () => r };
    }),
  );
  return {
    preguntas,
    marca: () => guardado.get(MARCA) ?? null,
    volverALaPestana: () => {
      pestana.visibilityState = "visible";
      oyentesPestana.get("visibilitychange")?.();
    },
    escuchaLaPestana: () => oyentesPestana.has("visibilitychange"),
  };
}

/** Deja correr las promesas pendientes (la respuesta del ayudante) sin adelantar el reloj. */
const responder = () => vi.advanceTimersByTimeAsync(0);

async function cargar() {
  vi.resetModules();
  return import("./ayudante-de-boletas");
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("boletasPorAyudante: la caja no se apaga para siempre por una respuesta fallida", () => {
  it("una respuesta falla, la estación se apaga y a los 30 s vuelve sola, sin recargar", async () => {
    const e = equipo(MAC, [CON_TICKETERA, "falla", CON_TICKETERA]);
    const { boletasPorAyudante, comprobarBoletasPorAyudante } = await cargar();
    const avisos = vi.fn();
    const soltar = boletasPorAyudante.suscribir(avisos);
    await responder();
    expect(boletasPorAyudante.leer()).toBe(true);

    // Algo vuelve a preguntar (imprimir, «Venta registrada») y esa vez el ayudante no contesta: la Mac deja de ser la caja.
    await vi.advanceTimersByTimeAsync(31_000);
    await comprobarBoletasPorAyudante();
    await responder();
    expect(boletasPorAyudante.leer()).toBe(false);

    // Antes nadie volvía a preguntar. Ahora el reloj pregunta de nuevo y la estación vuelve, avisando a quien escucha.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(boletasPorAyudante.leer()).toBe(true);
    expect(avisos.mock.calls.length).toBeGreaterThanOrEqual(3);
    soltar();
  });

  it("al volver a la pestaña pregunta enseguida, sin esperar al reloj", async () => {
    const e = equipo(MAC, ["falla", CON_TICKETERA]);
    const { boletasPorAyudante } = await cargar();
    const soltar = boletasPorAyudante.suscribir(() => {});
    await responder();
    expect(boletasPorAyudante.leer()).toBe(false);
    const antes = e.preguntas.length;

    e.volverALaPestana();
    await responder();
    expect(e.preguntas.length).toBe(antes + 1);
    expect(boletasPorAyudante.leer()).toBe(true);
    soltar();
  });

  it("si una boleta no sale, pregunta de nuevo enseguida y no apaga la caja mientras espera la respuesta", async () => {
    const e = equipo(MAC, [CON_TICKETERA, CON_TICKETERA]);
    const { boletasPorAyudante, repreguntarAlAyudante } = await cargar();
    const soltar = boletasPorAyudante.suscribir(() => {});
    await responder();
    const antes = e.preguntas.length;

    repreguntarAlAyudante();
    expect(boletasPorAyudante.leer()).toBe(true);
    await responder();
    expect(e.preguntas.length).toBe(antes + 1);
    expect(boletasPorAyudante.leer()).toBe(true);
    soltar();
  });

  it("si la ticketera de verdad no está, sigue sin ser la caja (no inventa una estación)", async () => {
    equipo(MAC, [SIN_TICKETERA]);
    const { boletasPorAyudante } = await cargar();
    const soltar = boletasPorAyudante.suscribir(() => {});
    await vi.advanceTimersByTimeAsync(95_000);
    expect(boletasPorAyudante.leer()).toBe(false);
    soltar();
  });

  it("un solo reloj para todos los que escuchan, y se va con el último", async () => {
    const e = equipo(MAC, [CON_TICKETERA]);
    const { boletasPorAyudante } = await cargar();
    const soltarA = boletasPorAyudante.suscribir(() => {});
    const soltarB = boletasPorAyudante.suscribir(() => {});
    await responder();
    const antes = e.preguntas.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(e.preguntas.length).toBe(antes + 1);

    soltarA();
    expect(e.escuchaLaPestana()).toBe(true);
    soltarB();
    expect(e.escuchaLaPestana()).toBe(false);
    const alSoltar = e.preguntas.length;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(e.preguntas.length).toBe(alSoltar);
  });

  it("en un celular no hay ayudante: ni pregunta ni deja relojes", async () => {
    const e = equipo(IPHONE, [CON_TICKETERA]);
    const { boletasPorAyudante } = await cargar();
    const soltar = boletasPorAyudante.suscribir(() => {});
    await vi.advanceTimersByTimeAsync(120_000);
    expect(e.preguntas).toEqual([]);
    expect(e.escuchaLaPestana()).toBe(false);
    expect(boletasPorAyudante.leer()).toBe(false);
    soltar();
  });
});

describe("el ayudante de Windows (ADR-0750): el marco pregunta solo con la marca; etiquetas sí, boletas nunca", () => {
  it("Windows sin la marca: el marco no pregunta, ni al suscribirse, ni con el reloj, ni al volver a la pestaña", async () => {
    const e = equipo(WINDOWS, [AYUDANTE_WINDOWS]);
    const { etiquetasPorAyudante } = await cargar();
    const soltar = etiquetasPorAyudante.suscribir(() => {});
    await vi.advanceTimersByTimeAsync(120_000);
    e.volverALaPestana();
    await responder();
    expect(e.preguntas).toEqual([]);
    expect(etiquetasPorAyudante.leer()).toBe(false);
    soltar();
  });

  it("Windows con la marca: pregunta y, si ve la Brother, es la estación de etiquetas (no la caja)", async () => {
    const e = equipo(WINDOWS, [AYUDANTE_WINDOWS], { marca: "si" });
    const { etiquetasPorAyudante, boletasPorAyudante } = await cargar();
    const soltar = etiquetasPorAyudante.suscribir(() => {});
    await responder();
    expect(e.preguntas).toEqual(["http://127.0.0.1:9631/estado"]);
    expect(etiquetasPorAyudante.leer()).toBe(true);
    expect(boletasPorAyudante.leer()).toBe(false);
    soltar();
  });

  it("la pantalla de Etiquetas ve al ayudante listo: pone la marca y la estación aparece sin recargar", async () => {
    const e = equipo(WINDOWS, [AYUDANTE_WINDOWS]);
    const { etiquetasPorAyudante, recordarAyudanteListo } = await cargar();
    const avisos = vi.fn();
    const soltar = etiquetasPorAyudante.suscribir(avisos);
    await responder();
    expect(e.preguntas).toEqual([]);

    // Lo que hace `useImpresionBrother` cuando su propia pregunta (la de la pantalla) contesta «listo».
    recordarAyudanteListo();
    expect(e.marca()).toBe("si");
    await responder();
    expect(e.preguntas).toEqual(["http://127.0.0.1:9631/estado"]);
    expect(etiquetasPorAyudante.leer()).toBe(true);
    expect(avisos).toHaveBeenCalled();
    soltar();
  });

  it("con la marca vigila como en la Mac: un reloj de 30 s y la vuelta a la pestaña, y se va con el último", async () => {
    const e = equipo(WINDOWS, ["falla", AYUDANTE_WINDOWS], { marca: "si" });
    const { etiquetasPorAyudante } = await cargar();
    const soltar = etiquetasPorAyudante.suscribir(() => {});
    await responder();
    expect(etiquetasPorAyudante.leer()).toBe(false);
    expect(e.escuchaLaPestana()).toBe(true);

    e.volverALaPestana();
    await responder();
    expect(etiquetasPorAyudante.leer()).toBe(true);
    const antes = e.preguntas.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(e.preguntas.length).toBe(antes + 1);

    soltar();
    expect(e.escuchaLaPestana()).toBe(false);
  });

  it("un tope de espera no borra la marca: la estación se pausa y vuelve sola a los 30 s", async () => {
    const e = equipo(WINDOWS, [AYUDANTE_WINDOWS, "tarde", AYUDANTE_WINDOWS], { marca: "si" });
    const { etiquetasPorAyudante } = await cargar();
    const soltar = etiquetasPorAyudante.suscribir(() => {});
    await responder();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(etiquetasPorAyudante.leer()).toBe(false);
    expect(e.marca()).toBe("si");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(etiquetasPorAyudante.leer()).toBe(true);
    soltar();
  });

  it("sin conexión 5 minutos seguidos borra la marca, y desde ahí el marco deja de preguntar", async () => {
    const e = equipo(WINDOWS, [AYUDANTE_WINDOWS, "falla"], { marca: "si" });
    const { etiquetasPorAyudante } = await cargar();
    const soltar = etiquetasPorAyudante.suscribir(() => {});
    await responder();
    // La primera falla, a los 30 s; a los 4 min 59 s de fallar seguido, la marca sigue.
    await vi.advanceTimersByTimeAsync(300_000);
    expect(e.marca()).toBe("si");
    expect(etiquetasPorAyudante.leer()).toBe(false);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(e.marca()).toBe("no");
    const alBorrar = e.preguntas.length;
    await vi.advanceTimersByTimeAsync(120_000);
    e.volverALaPestana();
    await responder();
    expect(e.preguntas.length).toBe(alBorrar);
    soltar();
  });

  it("si contesta algo que no es el ayudante, borra la marca en el acto", async () => {
    const e = equipo(WINDOWS, [{ ok: false }], { marca: "si" });
    const { etiquetasPorAyudante } = await cargar();
    const soltar = etiquetasPorAyudante.suscribir(() => {});
    await responder();
    expect(e.marca()).toBe("no");
    expect(etiquetasPorAyudante.leer()).toBe(false);
    soltar();
  });

  it("un ayudante que contesta sin la Brother (apagada) deja la marca: al prenderla, la estación vuelve sola", async () => {
    const e = equipo(WINDOWS, [{ ...AYUDANTE_WINDOWS, impresora: false }, AYUDANTE_WINDOWS], { marca: "si" });
    const { etiquetasPorAyudante } = await cargar();
    const soltar = etiquetasPorAyudante.suscribir(() => {});
    await responder();
    expect(etiquetasPorAyudante.leer()).toBe(false);
    expect(e.marca()).toBe("si");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(etiquetasPorAyudante.leer()).toBe(true);
    soltar();
  });

  it("si un envío falla, vuelve a preguntar también en Windows (repreguntarAlAyudante)", async () => {
    const e = equipo(WINDOWS, [AYUDANTE_WINDOWS], { marca: "si" });
    const { etiquetasPorAyudante, repreguntarAlAyudante } = await cargar();
    const soltar = etiquetasPorAyudante.suscribir(() => {});
    await responder();
    const antes = e.preguntas.length;
    repreguntarAlAyudante();
    await responder();
    expect(e.preguntas.length).toBe(antes + 1);
    soltar();
  });

  it("la boleta no le pregunta: en Windows sigue por «CAYLA Caja», sin esperar al ayudante", async () => {
    // Aunque el ayudante dijera por error que tiene ticketera, Windows no se vuelve la caja.
    const e = equipo(WINDOWS, [{ ...AYUDANTE_WINDOWS, version: 9, ticketera: true }], { marca: "si" });
    const { boletasPorAyudante, comprobarBoletasPorAyudante, esMac } = await cargar();
    expect(esMac()).toBe(false);
    expect(await comprobarBoletasPorAyudante(true)).toBe(false);
    expect(e.preguntas).toEqual([]);

    const soltar = boletasPorAyudante.suscribir(() => {});
    await responder();
    expect(boletasPorAyudante.leer()).toBe(false);
    expect(await comprobarBoletasPorAyudante()).toBe(false);
    soltar();
  });

  it("la Mac, igual que antes: el marco pregunta sin marca y la pantalla no deja marca", async () => {
    const e = equipo(MAC, [{ ...CON_TICKETERA, impresora: true }]);
    const { etiquetasPorAyudante, recordarAyudanteListo } = await cargar();
    const soltar = etiquetasPorAyudante.suscribir(() => {});
    await responder();
    expect(e.preguntas).toEqual(["http://127.0.0.1:9631/estado"]);
    expect(etiquetasPorAyudante.leer()).toBe(true);
    recordarAyudanteListo();
    expect(e.marca()).toBeNull();
    soltar();
  });

  it("en un celular Android nunca pregunta, ni con una marca que no es suya, y la pantalla no la pone", async () => {
    const e = equipo(ANDROID, [AYUDANTE_WINDOWS], { marca: "si" });
    const { etiquetasPorAyudante } = await cargar();
    const soltar = etiquetasPorAyudante.suscribir(() => {});
    await vi.advanceTimersByTimeAsync(120_000);
    expect(e.preguntas).toEqual([]);
    expect(e.escuchaLaPestana()).toBe(false);
    expect(etiquetasPorAyudante.leer()).toBe(false);
    soltar();

    const sinMarca = equipo(ANDROID, []);
    (await cargar()).recordarAyudanteListo();
    expect(sinMarca.marca()).toBeNull();
  });
});
