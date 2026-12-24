import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// `lecturaPorHuella` y `lecturaConNiveles` (cambiar-de-modulo#11, 2026-11-13; ADR-0760, 2026-12-22): la tienda vuelve a pedir una lectura cara a
// la base SOLO si cambió la huella con que se guarda, y nunca guarda una lectura bajo una huella que no es la suya. Son dos huellas: la ESTABLE
// (todo lo que no es stock) y la del STOCK (los niveles que se muestran). La base y la caché de Next se reemplazan: aquí se prueba lo que decide
// la tienda (cuándo se pide cada lectura, qué se guarda y qué se sirve).
vi.mock("server-only", () => ({}));

// La caché de datos de Next, en memoria y con el reloj de la prueba. Next sirve la copia vencida y la rehace por detrás; aquí se rehace en el
// momento, para contar sin carreras cuántas veces se pidió cada cosa (lo que se decide es lo mismo). `revalidate: false` no vence nunca.
// Cuánto tarda en verse un cambio y qué se sirve cuando la base falla, con la copia vencida de verdad: `compartido-frescura.test.ts`.
const guardado = new Map<string, { valor: unknown; en: number }>();
vi.mock("next/cache", () => ({
  unstable_cache:
    (fn: (...a: unknown[]) => Promise<unknown>, partes: string[], { revalidate }: { revalidate: number | false }) =>
    async (...args: unknown[]) => {
      const llave = JSON.stringify([partes, args]);
      const copia = guardado.get(llave);
      if (copia && (revalidate === false || Date.now() - copia.en < revalidate * 1000)) return copia.valor;
      const valor = await fn(...args); // si falla, no se guarda nada (como Next)
      guardado.set(llave, { valor, en: Date.now() });
      return valor;
    },
}));

// La base contesta dos cosas: la pregunta por las huellas y los niveles de stock de una tienda (`tienda_niveles`). Las demás lecturas caras son
// `consulta`, de cada prueba.
let huellasDeLaBase: () => Promise<{ estable: unknown; stock: unknown }>;
let nivelesDeLaBase: ReturnType<typeof vi.fn<(conHuella: boolean, sede: string | null) => Promise<Record<string, unknown>>>>;
vi.mock("./base", () => ({
  base: () => (partes: TemplateStringsArray, ...valores: unknown[]) => {
    const sql = partes.join("?");
    if (sql.includes("tienda_niveles")) return nivelesDeLaBase(sql.includes("tienda_huella_estable"), (valores[0] as string | null) ?? null).then((fila) => [fila]);
    if (sql.includes("tienda_huella_estable") && sql.includes("tienda_huella_stock")) return huellasDeLaBase().then((fila) => [fila]);
    throw new Error(`consulta inesperada: ${sql}`);
  },
}));

type Lector = (sede: string | null) => Promise<unknown>;
type Consulta = (conHuella: boolean, sede: string | null) => Promise<{ dato: unknown; estable?: unknown; stock?: unknown }>;
let lecturaPorHuella: typeof import("./compartido-servidor").lecturaPorHuella;
let lecturaConNiveles: typeof import("./compartido-servidor").lecturaConNiveles;
let consulta: ReturnType<typeof vi.fn<Consulta>>;
let lector: Lector;
let anotado: ReturnType<typeof vi.spyOn>;

/** Lo que tiene la base «ahora»: sus dos huellas, lo que arma la lectura cara y los niveles de stock. Cada lectura devuelve su dato junto
 *  con las huellas de ese momento (la misma foto). */
let base: { estable: string; stock: string; dato: string; niveles: string };
const E1 = "a".repeat(32);
const E2 = "b".repeat(32);
const E3 = "c".repeat(32);
const S1 = "1".repeat(32);
const S2 = "2".repeat(32);
const S3 = "3".repeat(32);
/** Lo que contesta la base mientras la migración no está pegada: el error del driver lleva su SQLSTATE (así se sabe que contestó). */
const NO_EXISTE = Object.assign(new Error("function retail.tienda_huella_estable() does not exist"), { code: "42883" });

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-12-22T15:00:00Z"));
  guardado.clear();
  vi.resetModules(); // cada prueba con su `unaALaVez` y su aviso de «sin huella» limpios
  ({ lecturaPorHuella, lecturaConNiveles } = await import("./compartido-servidor"));
  base = { estable: E1, stock: S1, dato: "catálogo 1", niveles: "niveles 1" };
  huellasDeLaBase = async () => ({ estable: base.estable, stock: base.stock });
  nivelesDeLaBase = vi.fn(async (conHuella: boolean) => ({ dato: base.niveles, ...(conHuella ? { estable: base.estable, stock: base.stock } : {}) }));
  consulta = vi.fn(async (conHuella: boolean) => ({ dato: base.dato, ...(conHuella ? { estable: base.estable, stock: base.stock } : {}) }));
  lector = lecturaPorHuella("prueba", 30, "completa", (conHuella, sede: string | null) => consulta(conHuella, sede));
  anotado = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  anotado.mockRestore();
  vi.useRealTimers();
});

/** Pasa `segundos` y vuelve a mirar, como una visita. */
async function visitaTras(segundos: number, sede: string | null = null, con: Lector = lector) {
  await vi.advanceTimersByTimeAsync(segundos * 1000);
  return con(sede);
}

describe("lecturaPorHuella", () => {
  it("mientras la huella no cambia, la lectura cara se pide UNA vez (una visita cada medio minuto durante un día entero)", async () => {
    expect(await lector(null)).toBe("catálogo 1");
    // 24 horas de visitas: antes se rehacía cada 10 minutos por «Más vendidos» (144 veces); ahora vive mientras la huella no cambie.
    for (let i = 0; i < 24 * 120; i++) expect(await visitaTras(30.5)).toBe("catálogo 1");
    expect(consulta).toHaveBeenCalledTimes(1);
    expect(consulta).toHaveBeenCalledWith(true, null);
  });

  it("un precio, una campaña o una foto nueva cambian la huella estable: a la vuelta siguiente (≤ 30 s, como antes) se ve lo nuevo", async () => {
    expect(await lector(null)).toBe("catálogo 1");
    base = { ...base, estable: E2, dato: "catálogo 2" };
    expect(await visitaTras(10)).toBe("catálogo 1"); // dentro del medio minuto de siempre
    expect(await visitaTras(21)).toBe("catálogo 2");
    expect(consulta).toHaveBeenCalledTimes(2);
  });

  it("una venta que cambia un nivel cambia la huella del stock: una lectura guardada con la COMPLETA se vuelve a pedir; una guardada con la ESTABLE, no", async () => {
    const pesada = vi.fn<Consulta>(async (conHuella) => ({ dato: base.dato, ...(conHuella ? { estable: base.estable } : {}) }));
    const conEstable = lecturaPorHuella("pesada", 30, "estable", (conHuella, sede: string | null) => pesada(conHuella, sede));
    expect(await lector(null)).toBe("catálogo 1");
    expect(await conEstable(null)).toBe("catálogo 1");
    base = { ...base, stock: S2, dato: "catálogo 2" };
    expect(await visitaTras(31)).toBe("catálogo 2");
    expect(await conEstable(null)).toBe("catálogo 1"); // la copia pesada sigue valiendo: su stock lo ponen los niveles (ver `lecturaConNiveles`)
    expect(consulta).toHaveBeenCalledTimes(2);
    expect(pesada).toHaveBeenCalledTimes(1);
  });

  it("al cambiar el día de Lima la base da otra huella estable: todo se rehace una vez (con eso se pone al día «Más vendidos»)", async () => {
    expect(await lector(null)).toBe("catálogo 1");
    for (let i = 0; i < 100; i++) await visitaTras(31);
    expect(consulta).toHaveBeenCalledTimes(1);
    base = { ...base, estable: E2, dato: "catálogo del día siguiente" }; // medianoche de Lima: la huella lleva el día
    expect(await visitaTras(31)).toBe("catálogo del día siguiente");
    for (let i = 0; i < 100; i++) await visitaTras(31);
    expect(consulta).toHaveBeenCalledTimes(2);
  });

  it("cada tienda tiene su copia: la de Trujillo no se sirve en Lima", async () => {
    consulta.mockImplementation(async (conHuella, sede) => ({ dato: `catálogo de ${sede}`, ...(conHuella ? { estable: base.estable, stock: base.stock } : {}) }));
    expect(await lector("tru")).toBe("catálogo de tru");
    expect(await lector("lim")).toBe("catálogo de lim");
    expect(await visitaTras(31, "tru")).toBe("catálogo de tru");
    expect(consulta).toHaveBeenCalledTimes(2);
  });

  it("si algo cambia entre la pregunta y la lectura, sirve lo nuevo pero NO lo guarda con la huella vieja", async () => {
    // La base contesta las huellas (E1, S1) y, un instante después, ya armó el catálogo 2 con el stock en S2.
    consulta.mockImplementationOnce(async () => ({ dato: "catálogo 2", estable: E1, stock: S2 }));
    expect(await lector(null)).toBe("catálogo 2");
    // Se vende y se devuelve la misma prenda: la base vuelve EXACTAMENTE a lo de (E1, S1). Si el catálogo 2 hubiera quedado guardado con
    // (E1, S1), se serviría algo que ya no es; como no se guardó, se vuelve a pedir y sale el de (E1, S1).
    expect(await visitaTras(31)).toBe("catálogo 1");
    expect(consulta).toHaveBeenCalledTimes(2);
  });

  it("si algo cambia justo después de preguntar una huella nueva, UNA lectura cara y no una por visita de ese medio minuto", async () => {
    expect(await lector(null)).toBe("catálogo 1");
    // Pasado el medio minuto, la pregunta ve un stock nuevo (S2)… y un instante después ya se vendió otra cosa: la base arma con S3.
    await vi.advanceTimersByTimeAsync(31_000);
    huellasDeLaBase = async () => ({ estable: E1, stock: S2 });
    base = { ...base, stock: S3, dato: "catálogo 3" };
    expect(await lector(null)).toBe("catálogo 3"); // lo más nuevo, aunque la huella guardada diga S2
    huellasDeLaBase = async () => ({ estable: base.estable, stock: base.stock });
    // El resto de ese medio minuto la huella guardada sigue en S2: la tienda va directo a lo armado con S3, sin volver a la base.
    for (let i = 0; i < 10; i++) expect(await visitaTras(2)).toBe("catálogo 3");
    expect(consulta).toHaveBeenCalledTimes(2);
    // Lo de S3 quedó guardado bajo S3 (nunca bajo S2): pasado el medio minuto, con la huella en S3, tampoco se vuelve a pedir.
    expect(await visitaTras(31)).toBe("catálogo 3");
    expect(consulta).toHaveBeenCalledTimes(2);
  });

  it("una huella que vuelve a un valor anterior (se vende y se devuelve) sirve la copia de entonces, sin volver a la base", async () => {
    expect(await lector(null)).toBe("catálogo 1");
    base = { ...base, stock: S2, dato: "catálogo 2" };
    expect(await visitaTras(31)).toBe("catálogo 2");
    base = { ...base, stock: S1, dato: "catálogo 1" };
    expect(await visitaTras(31)).toBe("catálogo 1");
    expect(consulta).toHaveBeenCalledTimes(2);
  });

  it("sin huellas (las funciones todavía no están en la base), arma como antes: cada medio minuto, sin pedir la huella dentro, y lo anota una vez", async () => {
    huellasDeLaBase = async () => {
      throw NO_EXISTE;
    };
    expect(await lector(null)).toBe("catálogo 1");
    expect(await visitaTras(31)).toBe("catálogo 1");
    expect(await visitaTras(31)).toBe("catálogo 1");
    expect(consulta).toHaveBeenCalledTimes(3);
    expect(consulta.mock.calls.every(([conHuella]) => conHuella === false)).toBe(true);
    const lineas = anotado.mock.calls.map((c: unknown[]) => JSON.parse(String(c[0])) as { evento: string });
    expect(lineas).toEqual([{ evento: "tienda_huella_fallo", mensaje: "function retail.tienda_huella_estable() does not exist" }]);
  });

  it("una huella rara (vacía, que no es texto, o solo una de las dos) cuenta como sin huellas", async () => {
    huellasDeLaBase = async () => ({ estable: "", stock: S1 });
    await lector(null);
    huellasDeLaBase = async () => ({ estable: E1, stock: 42 });
    await visitaTras(31);
    huellasDeLaBase = async () => ({ estable: E1, stock: undefined });
    await visitaTras(31);
    expect(consulta.mock.calls.map(([conHuella]) => conHuella)).toEqual([false, false, false]);
  });

  it("una lectura que no manda su huella (o manda solo la estable cuando se guarda con la completa) no se guarda bajo ninguna: falla y se reintenta", async () => {
    consulta.mockImplementationOnce(async () => ({ dato: "catálogo sin huella", estable: E1 }));
    await expect(lector(null)).rejects.toThrow("la huella cambió mientras se armaba la lectura");
    expect(await visitaTras(16)).toBe("catálogo 1");
    expect(consulta).toHaveBeenCalledTimes(2);
  });

  it("un fallo de la lectura cara no se guarda: la visita lo recibe y una próxima, pasada la pausa, lo vuelve a intentar", async () => {
    consulta.mockRejectedValueOnce(new Error("la base no contesta"));
    await expect(lector(null)).rejects.toThrow("la base no contesta");
    expect(await visitaTras(16)).toBe("catálogo 1");
    expect(consulta).toHaveBeenCalledTimes(2);
  });

  it("cien visitas a la vez con la copia vacía son UNA lectura cara", async () => {
    let soltar: () => void = () => undefined;
    consulta.mockImplementationOnce(
      (conHuella) =>
        new Promise((listo) => {
          soltar = () => listo({ dato: "catálogo 1", ...(conHuella ? { estable: E1, stock: S1 } : {}) });
        }),
    );
    const visitas = Array.from({ length: 100 }, () => lector(null));
    await vi.advanceTimersByTimeAsync(0);
    soltar();
    expect(new Set(await Promise.all(visitas))).toEqual(new Set(["catálogo 1"]));
    expect(consulta).toHaveBeenCalledTimes(1);
  });
});

describe("lecturaConNiveles: la lectura pesada se guarda con la huella estable y su stock se pone al día aparte", () => {
  let pesada: ReturnType<typeof vi.fn<Consulta>>;
  let catalogo: Lector;
  const poner = (dato: unknown, niveles: unknown) => `${String(dato)} + ${String(niveles)}`;

  beforeEach(() => {
    pesada = vi.fn<Consulta>(async (conHuella) => ({ dato: base.dato, ...(conHuella ? { estable: base.estable } : {}) }));
    catalogo = lecturaConNiveles("catalogo", 30, (conHuella, sede) => pesada(conHuella, sede), poner);
  });

  it("una venta que cambia un nivel NO rearma la lectura pesada: solo se vuelven a pedir los niveles, y se ve en medio minuto", async () => {
    expect(await catalogo(null)).toBe("catálogo 1 + niveles 1");
    base = { ...base, stock: S2, niveles: "niveles 2" }; // se vendió la última M de Lima
    expect(await visitaTras(10, null, catalogo)).toBe("catálogo 1 + niveles 1"); // dentro del medio minuto de siempre
    expect(await visitaTras(21, null, catalogo)).toBe("catálogo 1 + niveles 2");
    base = { ...base, stock: S3, niveles: "niveles 3" };
    expect(await visitaTras(31, null, catalogo)).toBe("catálogo 1 + niveles 3");
    expect(pesada).toHaveBeenCalledTimes(1);
    expect(nivelesDeLaBase).toHaveBeenCalledTimes(3);
  });

  it("un día entero de ventas (una cada 5 minutos) con visitas cada medio minuto: la pesada, UNA vez; los niveles, una por venta", async () => {
    expect(await catalogo(null)).toBe("catálogo 1 + niveles 1");
    for (let venta = 1; venta <= 100; venta++) {
      base = { ...base, stock: String(venta).padStart(32, "0"), niveles: `niveles de la venta ${venta}` };
      for (let i = 0; i < 10; i++) await visitaTras(30.5, null, catalogo);
      expect(await catalogo(null)).toBe(`catálogo 1 + niveles de la venta ${venta}`);
    }
    expect(pesada).toHaveBeenCalledTimes(1);
    expect(nivelesDeLaBase).toHaveBeenCalledTimes(101);
  });

  it("un precio nuevo cambia la huella estable: se rehacen la pesada y los niveles (los dos se guardan con ella)", async () => {
    expect(await catalogo(null)).toBe("catálogo 1 + niveles 1");
    base = { ...base, estable: E2, dato: "catálogo 2", niveles: "niveles 2" };
    expect(await visitaTras(31, null, catalogo)).toBe("catálogo 2 + niveles 2");
    expect(pesada).toHaveBeenCalledTimes(2);
    expect(nivelesDeLaBase).toHaveBeenCalledTimes(2);
  });

  it("los niveles de una tienda se piden una vez aunque los usen dos lecturas (el catálogo y el probador)", async () => {
    const otra = vi.fn<Consulta>(async (conHuella) => ({ dato: "probador 1", ...(conHuella ? { estable: base.estable } : {}) }));
    const probador = lecturaConNiveles("probador", 30, (conHuella, sede) => otra(conHuella, sede), poner);
    expect(await catalogo("lim")).toBe("catálogo 1 + niveles 1");
    expect(await probador("lim")).toBe("probador 1 + niveles 1");
    expect(nivelesDeLaBase).toHaveBeenCalledTimes(1);
    expect(nivelesDeLaBase).toHaveBeenCalledWith(true, "lim");
    // Otra tienda, otros niveles (las tallas que se ofrecen dependen del precio de cada tienda).
    await catalogo("tru");
    expect(nivelesDeLaBase).toHaveBeenCalledTimes(2);
  });

  it("sin huellas no se mezcla nada: la lectura pesada tal como la arma la base (con SU stock), cada medio minuto, y los niveles ni se piden", async () => {
    huellasDeLaBase = async () => {
      throw NO_EXISTE;
    };
    expect(await catalogo(null)).toBe("catálogo 1");
    base = { ...base, dato: "catálogo 2" };
    expect(await visitaTras(31, null, catalogo)).toBe("catálogo 2");
    expect(pesada.mock.calls.map(([conHuella]) => conHuella)).toEqual([false, false]);
    expect(nivelesDeLaBase).not.toHaveBeenCalled();
  });

  it("si los niveles fallan, la lectura falla (nunca se sirve el stock de cuando se armó la copia pesada) y se reintenta pasada la pausa", async () => {
    expect(await catalogo(null)).toBe("catálogo 1 + niveles 1");
    base = { ...base, stock: S2, niveles: "niveles 2" };
    nivelesDeLaBase.mockRejectedValueOnce(new Error("la base no contesta"));
    await vi.advanceTimersByTimeAsync(31_000);
    await expect(catalogo(null)).rejects.toThrow("la base no contesta");
    expect(await visitaTras(16, null, catalogo)).toBe("catálogo 1 + niveles 2");
    expect(pesada).toHaveBeenCalledTimes(1);
  });

  it("si lo estable cambia justo después de preguntar, la pesada y los niveles salen los dos de lo nuevo", async () => {
    expect(await catalogo(null)).toBe("catálogo 1 + niveles 1");
    await vi.advanceTimersByTimeAsync(31_000);
    // La pregunta todavía ve (E1, S2), pero cuando se arman las lecturas la base ya está en (E3, S3).
    huellasDeLaBase = async () => ({ estable: E1, stock: S2 });
    base = { estable: E3, stock: S3, dato: "catálogo 3", niveles: "niveles 3" };
    expect(await catalogo(null)).toBe("catálogo 1 + niveles 3"); // la pesada de E1 sigue guardada (≤ medio minuto, como siempre); los niveles, los de ahora
    huellasDeLaBase = async () => ({ estable: base.estable, stock: base.stock });
    expect(await visitaTras(31, null, catalogo)).toBe("catálogo 3 + niveles 3");
  });
});
