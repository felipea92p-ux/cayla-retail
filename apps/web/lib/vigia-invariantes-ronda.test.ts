import { describe, expect, it } from "vitest";
import { correrRondaPorPasos, motivoDelCorte, MS_PRESUPUESTO_DE_LA_RONDA, MS_TOPE_DE_UN_PASO, type LlamarALaBase } from "./vigia-invariantes-ronda";

// La ronda por pasos del vigía de invariantes (ADR-0757) con una base de mentira: qué llama, en qué orden, y qué hace cuando un paso
// se corta, cuando se acaba el tiempo o cuando la base todavía no tiene la migración. La base de verdad (que una invariante lenta no
// tumbe a las demás y quede anotada) la prueba `pnpm pruebas:vigia-invariantes-ronda` en Postgres.

type Respuesta = { data: unknown; error: { message: string; code?: string } | null };
type Llamada = { funcion: string; argumentos: Record<string, unknown>; topeMs: number };

const RESUMEN = { ultima_corrida_en: "2026-12-22T08:30:00+00:00", invariantes: 3 };
const PASOS = [{ id: "INV-01" }, { id: "INV-29", parte: "2026-10-01" }, { id: "INV-29", parte: "2026-11-01" }, { id: "INV-30" }];

/** Una base que anota cada llamada y responde lo que diga `responder` (por defecto, todo sale bien). */
function base(responder: (l: Llamada) => Respuesta | undefined = () => undefined, alLlamar: (l: Llamada) => void = () => {}) {
  const llamadas: Llamada[] = [];
  let enCurso = 0;
  let maximoALaVez = 0;
  const llamar: LlamarALaBase = async (funcion, argumentos, topeMs) => {
    const l = { funcion, argumentos, topeMs };
    llamadas.push(l);
    enCurso++;
    maximoALaVez = Math.max(maximoALaVez, enCurso);
    await Promise.resolve();
    alLlamar(l);
    enCurso--;
    const propia = responder(l);
    if (propia) return propia;
    if (funcion === "fn_invariantes_abrir_ronda") return { data: { ok: true, ronda: "ronda-1", empezo_en: "2026-12-22T08:30:00+00:00", pasos: PASOS }, error: null };
    if (funcion === "fn_correr_invariante") return { data: { ok: true, id: argumentos.p_invariante }, error: null };
    return { data: RESUMEN, error: null };
  };
  return { llamar, llamadas, maximo: () => maximoALaVez };
}

const pasosDe = (llamadas: Llamada[]) =>
  llamadas.filter((l) => l.funcion === "fn_correr_invariante").map((l) => `${l.argumentos.p_invariante}${l.argumentos.p_parte ? `@${l.argumentos.p_parte}` : ""}`);
const cierreDe = (llamadas: Llamada[]) => llamadas.find((l) => l.funcion === "fn_invariantes_cerrar_ronda")?.argumentos;

describe("correrRondaPorPasos", () => {
  it("abre, mira cada paso en su orden y de a uno, y cierra sin nada pendiente", async () => {
    const b = base();
    const r = await correrRondaPorPasos(b.llamar);
    expect(r).toMatchObject({ tipo: "cerrada", datos: RESUMEN, pasos: 4, sinMirar: [] });
    expect(b.llamadas.map((l) => l.funcion)).toEqual([
      "fn_invariantes_abrir_ronda",
      "fn_correr_invariante",
      "fn_correr_invariante",
      "fn_correr_invariante",
      "fn_correr_invariante",
      "fn_invariantes_cerrar_ronda",
    ]);
    expect(pasosDe(b.llamadas)).toEqual(["INV-01", "INV-29@2026-10-01", "INV-29@2026-11-01", "INV-30"]);
    // Una invariante entera no manda `p_parte`: la base elegiría «por partes» si llegara vacía.
    expect(b.llamadas[1].argumentos).toEqual({ p_ronda: "ronda-1", p_invariante: "INV-01" });
    expect(b.llamadas[2].argumentos).toEqual({ p_ronda: "ronda-1", p_invariante: "INV-29", p_parte: "2026-10-01" });
    expect(cierreDe(b.llamadas)).toEqual({ p_ronda: "ronda-1", p_sin_mirar: [] });
    expect(b.maximo()).toBe(1);
    expect(b.llamadas[1].topeMs).toBe(MS_TOPE_DE_UN_PASO);
  });

  it("un paso que se corta por tiempo no tumba a los demás: se anota con su motivo y la ronda sigue", async () => {
    const b = base((l) => (l.argumentos.p_invariante === "INV-01" ? { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } } : undefined));
    const r = await correrRondaPorPasos(b.llamar);
    expect(pasosDe(b.llamadas)).toEqual(["INV-01", "INV-29@2026-10-01", "INV-29@2026-11-01", "INV-30"]);
    expect(r.tipo === "cerrada" && r.sinMirar).toEqual([{ id: "INV-01", motivo: "se cortó por tiempo (57014)", ms: expect.any(Number) }]);
    expect(cierreDe(b.llamadas)?.p_sin_mirar).toEqual([{ id: "INV-01", motivo: "se cortó por tiempo (57014)", ms: expect.any(Number) }]);
  });

  it("si falla una parte, las otras partes de ESA invariante se saltan (quedaría en error igual) y las demás invariantes se miran", async () => {
    const b = base((l) => (l.argumentos.p_parte === "2026-10-01" ? { data: null, error: { message: "TimeoutError: The operation was aborted due to timeout" } } : undefined));
    const r = await correrRondaPorPasos(b.llamar);
    expect(pasosDe(b.llamadas)).toEqual(["INV-01", "INV-29@2026-10-01", "INV-30"]);
    expect(r.tipo === "cerrada" && r.sinMirar).toEqual([{ id: "INV-29", motivo: "la base no respondió a tiempo en la parte 2026-10-01", ms: expect.any(Number) }]);
  });

  it("una respuesta sin `ok: true` no se toma por mirada", async () => {
    const b = base((l) => (l.argumentos.p_invariante === "INV-30" ? { data: { algo: "distinto" }, error: null } : undefined));
    const r = await correrRondaPorPasos(b.llamar);
    expect(r.tipo === "cerrada" && r.sinMirar.map((s) => `${s.id}: ${s.motivo}`)).toEqual(["INV-30: la base respondió con otra forma"]);
  });

  it("si se acaba el tiempo de la ronda, lo que falta queda anotado «no le llegó el turno» y no se llama más: igual se cierra", async () => {
    let ahora = 0;
    // Cada paso «tarda» 100 s: con 240 s de presupuesto y 65 s de tope por paso, entran dos pasos (0 s y 100 s) y el tercero ya no.
    const b = base(undefined, (l) => {
      if (l.funcion === "fn_correr_invariante") ahora += 100_000;
    });
    const r = await correrRondaPorPasos(b.llamar, () => ahora, MS_PRESUPUESTO_DE_LA_RONDA);
    expect(pasosDe(b.llamadas)).toEqual(["INV-01", "INV-29@2026-10-01"]);
    expect(r.tipo === "cerrada" && r.sinMirar).toEqual([
      { id: "INV-29", motivo: "no le llegó el turno: se acabó el tiempo de la ronda", ms: 0 },
      { id: "INV-30", motivo: "no le llegó el turno: se acabó el tiempo de la ronda", ms: 0 },
    ]);
    expect(b.llamadas[b.llamadas.length - 1].funcion).toBe("fn_invariantes_cerrar_ronda");
  });

  it("si otra ronda sigue en curso, no mira nada ni cierra nada", async () => {
    const b = base((l) => (l.funcion === "fn_invariantes_abrir_ronda" ? { data: { ok: false, motivo: "ya_corriendo" }, error: null } : undefined));
    expect(await correrRondaPorPasos(b.llamar)).toEqual({ tipo: "ya_corriendo" });
    expect(b.llamadas).toHaveLength(1);
  });

  it("si la base todavía no tiene la ronda por pasos, lo dice para que la ruta corra como antes", async () => {
    for (const code of ["PGRST202", "42883"]) {
      const b = base((l) => (l.funcion === "fn_invariantes_abrir_ronda" ? { data: null, error: { code, message: "Could not find the function" } } : undefined));
      expect(await correrRondaPorPasos(b.llamar)).toEqual({ tipo: "sin_migracion" });
      expect(b.llamadas).toHaveLength(1);
    }
  });

  it("si abrir falla por otra cosa, o responde con otra forma, es una falla: no inventa una ronda", async () => {
    const caida = base((l) => (l.funcion === "fn_invariantes_abrir_ronda" ? { data: null, error: { code: "57P01", message: "terminating connection" } } : undefined));
    expect(await correrRondaPorPasos(caida.llamar)).toMatchObject({ tipo: "fallo", donde: "fn_invariantes_abrir_ronda", error: { code: "57P01" } });
    for (const data of [null, [], { ok: true }, { ok: true, ronda: "r", pasos: [{ parte: "sin id" }] }, { ok: false, motivo: "otro" }]) {
      const rara = base((l) => (l.funcion === "fn_invariantes_abrir_ronda" ? { data, error: null } : undefined));
      expect(await correrRondaPorPasos(rara.llamar), JSON.stringify(data)).toMatchObject({ tipo: "fallo", donde: "fn_invariantes_abrir_ronda" });
      expect(rara.llamadas).toHaveLength(1);
    }
  });

  it("si cerrar falla, es una falla: la ronda queda abierta en la base como evidencia", async () => {
    const b = base((l) => (l.funcion === "fn_invariantes_cerrar_ronda" ? { data: null, error: { message: "fetch failed" } } : undefined));
    expect(await correrRondaPorPasos(b.llamar)).toMatchObject({ tipo: "fallo", donde: "fn_invariantes_cerrar_ronda" });
  });
});

describe("motivoDelCorte", () => {
  it("dice por qué en una frase corta, con el código", () => {
    expect(motivoDelCorte({ code: "57014", message: "canceling statement due to statement timeout" })).toBe("se cortó por tiempo (57014)");
    expect(motivoDelCorte({ message: "AbortError: This operation was aborted" })).toBe("la base no respondió a tiempo");
    expect(motivoDelCorte({ code: "P0001", message: "Esa ronda del vigía ya se cerró o venció (una ronda vive 10 minutos)." })).toBe(
      "la llamada falló (P0001): Esa ronda del vigía ya se cerró o venció (una ronda vive 10 minutos).",
    );
    expect(motivoDelCorte({ message: "x".repeat(500) }).length).toBeLessThan(200);
  });
});
