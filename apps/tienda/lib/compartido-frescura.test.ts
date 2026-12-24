import { AsyncLocalStorage } from "node:async_hooks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ¿Cuánto tarda en verse que se agotó una talla, y qué ve la gente cuando la base falla? (ADR-0760). `compartido-servidor.test.ts` prueba qué
// lecturas se piden, con una caché que se rehace al momento. La de Next no hace eso: sirve la copia VENCIDA, tenga la edad que tenga, y la
// rehace por detrás; y si rehacerla falla, se queda con la vieja. Ahí se escondía lo peor que puede hacer la tienda, ofrecer lo que ya no hay:
// un tropiezo de la base mostraba lo que se había armado en el tropiezo anterior, días atrás. Por eso aquí la caché es fiel a la de Next.
vi.mock("server-only", () => ({}));

const reloj = vi.hoisted(() => ({ ahora: 0, fueraDeLaCache: [] as string[] }));
const dentro = new AsyncLocalStorage<true>();

// `unstable_cache` de Next 16.5.2 (node_modules/next/dist/server/web/spec-extension/unstable-cache.js), con el reloj de la prueba:
//   · copia fresca → se sirve; sin copia → se arma y se guarda (si falla, no se guarda y el error sube);
//   · copia vencida → en una visita se sirve YA y se rehace por detrás; dentro de "use cache" (el catálogo) o de una página que se arma por
//     adelantado se espera la nueva; en los dos casos, si rehacerla falla se queda la vieja.
type Alcance = "visita" | "use cache";
let alcance: Alcance = "visita";
let porDetras: Promise<unknown>[] = [];
const guardado = new Map<string, { valor: string; en: number }>();
vi.mock("next/cache", () => ({
  unstable_cache:
    (fn: (...a: unknown[]) => Promise<unknown>, partes: string[], { revalidate }: { revalidate: number | false }) =>
    async (...args: unknown[]) => {
      if (dentro.getStore()) throw new Error("una copia pedida desde dentro de otra: Next se salta la caché");
      const llave = JSON.stringify([partes, args]);
      const guardar = (valor: unknown) => {
        guardado.set(llave, { valor: JSON.stringify(valor ?? null), en: reloj.ahora });
        return valor;
      };
      const armar = () => dentro.run(true, () => fn(...args)).then(guardar);
      const copia = guardado.get(llave);
      if (!copia) return armar();
      const vieja = JSON.parse(copia.valor) as unknown;
      if (revalidate === false || reloj.ahora - copia.en <= revalidate * 1000) return vieja;
      const nueva = armar().catch(() => vieja);
      if (alcance === "use cache") return nueva;
      porDetras.push(nueva);
      return vieja;
    },
}));

// La base: su estado de ahora (las dos huellas) y, si toca, cómo falla. Cuenta las lecturas caras que le piden.
const ahora = { estable: "E0", stock: "S0" };
let falla: { codigo: string; en: "todo" | "la pregunta de las huellas" } | null = null;
let caras = 0;
let preguntas = 0;
vi.mock("./base", () => ({
  base: () => async (partes: TemplateStringsArray) => {
    const pregunta = !partes.join("").includes(" as dato");
    if (falla && (falla.en === "todo" || pregunta)) throw Object.assign(new Error(`falla ${falla.codigo}`), { code: falla.codigo });
    if (pregunta) preguntas++;
    else caras++;
    return [{ dato: { ...ahora }, estable: ahora.estable, stock: ahora.stock }];
  },
}));

type Visto = { estable: string; stock: string };
let ficha: () => Promise<Visto | null>;
let otraPagina: () => Promise<Visto | null>;
let catalogo: () => Promise<Visto | null>;
let comoAntes: () => Promise<Visto | null>;
const relojDeVerdad = Date.now;

/** Una visita: lo que ve (`null`: «no se pudo cargar»), y después termina lo que Next dejó rehaciéndose por detrás. */
const visita = (leer: () => Promise<unknown>, desde: Alcance = "visita") => async (): Promise<Visto | null> => {
  alcance = desde;
  const visto = await leer().catch(() => null);
  alcance = "visita";
  await Promise.all(porDetras);
  porDetras = [];
  return visto as Visto | null;
};

beforeEach(async () => {
  reloj.ahora = Date.parse("2026-12-22T15:00:00Z");
  // La hora de la tienda sale de `performance`, como la de Next. `Date.now()` fuera de la caché rompe las páginas que Next arma por adelantado
  // (`/sitemap.xml` pide los looks): se anota quién lo llama.
  vi.spyOn(performance, "now").mockImplementation(() => reloj.ahora - performance.timeOrigin);
  Date.now = () => {
    if (!dentro.getStore()) reloj.fueraDeLaCache.push(new Error().stack?.split("\n")[2]?.trim() ?? "?");
    return reloj.ahora;
  };
  guardado.clear();
  Object.assign(ahora, { estable: "E0", stock: "S0" });
  falla = null;
  caras = 0;
  preguntas = 0;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.resetModules();
  const { lecturaPorHuella, lecturaConNiveles, lecturaCompartida, db } = await import("./compartido-servidor");
  const leer = async () => (await db()`select x as dato`)[0] as { dato: unknown; estable: string; stock: string };
  ficha = visita(lecturaPorHuella("ficha", 30, "completa", leer));
  otraPagina = visita(lecturaPorHuella("looks", 30, "completa", leer));
  const conNiveles = lecturaConNiveles("catalogo", 30, leer, (pesada, niveles) => ({ ...(pesada as Visto), stock: (niveles as Visto).stock }));
  catalogo = visita(() => conNiveles(null), "use cache");
  comoAntes = visita(lecturaCompartida("ficha-de-antes", 30, async () => (await leer()).dato));
  reloj.fueraDeLaCache.length = 0;
});
afterEach(() => {
  Date.now = relojDeVerdad;
  vi.restoreAllMocks();
});

const pasan = (segundos: number) => (reloj.ahora += segundos * 1000);
/** `horas` de tienda abierta con una visita a otra página cada minuto. */
async function siguePasandoGente(horas: number) {
  for (let i = 0; i < horas * 60; i++) {
    pasan(60);
    await otraPagina();
  }
}

describe("cuánto tarda en verse que se agotó una talla", () => {
  it("la primera visita después de horas sin nadie ya ve lo de ahora, no lo de la última visita", async () => {
    for (const pagina of [ficha, catalogo, comoAntes]) expect((await pagina())?.stock).toBe("S0");
    pasan(8 * 3600); // la tienda cierra y nadie mira la web en toda la noche
    ahora.stock = "S1";
    pasan(3600);
    expect((await ficha())?.stock).toBe("S1");
    expect((await catalogo())?.stock).toBe("S1");
    // CONTROL, y por qué la ficha y los looks van por huella: como estaban antes, esa misma visita veía lo de anoche.
    expect((await comoAntes())?.stock).toBe("S0");
  });

  it("en una ficha que nadie abría hace horas, con gente en el resto de la tienda, también", async () => {
    await ficha();
    await siguePasandoGente(5);
    ahora.stock = "S1"; // se vendió la última M
    pasan(31);
    expect((await ficha())?.stock).toBe("S1");
  });

  it("con gente mirando, a más tardar a los 30 s: en la ficha y en el catálogo, y sin una pregunta de más a la base", async () => {
    let enLaFicha = 0;
    let enElCatalogo = 0;
    const desde = reloj.ahora;
    for (let vuelta = 1; vuelta <= 200; vuelta++) {
      ahora.stock = `S${vuelta}`;
      const vendida = reloj.ahora;
      // Seis visitas por venta, a intervalos de 3 a 25 s que nunca caen igual respecto de la última pregunta.
      for (let i = 0; i < 6; i++) {
        pasan(3 + ((vuelta * 7 + i * 5) % 23));
        if ((await ficha())?.stock !== ahora.stock) enLaFicha = Math.max(enLaFicha, reloj.ahora - vendida);
        if ((await catalogo())?.stock !== ahora.stock) enElCatalogo = Math.max(enElCatalogo, reloj.ahora - vendida);
      }
    }
    expect(enLaFicha).toBeGreaterThan(0); // si nunca vio lo de antes, la prueba no midió nada
    expect(enLaFicha).toBeLessThanOrEqual(30 * 1000);
    expect(enElCatalogo).toBeLessThanOrEqual(30 * 1000);
    // Esperar la pregunta no la repite: la visita y Next (que la manda por detrás) comparten la misma. Una por cada medio minuto, a lo más.
    expect(preguntas).toBeLessThanOrEqual((reloj.ahora - desde) / 30_000 + 1);
  });
});

describe("cuando la base falla nunca se ve algo más viejo que la última pregunta que contestó", () => {
  /** Un tropiezo (deja una copia de ese día) y tres días normales, con ventas y un precio nuevo. */
  async function tresDiasDespuesDeUnTropiezo() {
    falla = { codigo: "57014", en: "la pregunta de las huellas" };
    for (let i = 0; i < 3; i++, pasan(31)) for (const pagina of [ficha, catalogo]) await pagina();
    falla = null;
    pasan(31);
    for (let dia = 1; dia <= 3; dia++) {
      Object.assign(ahora, { estable: `E${dia}`, stock: `S${dia}` });
      pasan(86_400);
      for (let i = 0; i < 3; i++, pasan(31)) for (const pagina of [ficha, catalogo]) await pagina();
    }
  }

  it("la pregunta de las huellas se corta y lo demás contesta: se le pide directo, y no sale lo del tropiezo de hace tres días", async () => {
    await tresDiasDespuesDeUnTropiezo();
    falla = { codigo: "57014", en: "la pregunta de las huellas" };
    for (let i = 0; i < 6; i++, pasan(20)) for (const pagina of [ficha, catalogo]) expect(await pagina()).toEqual({ estable: "E3", stock: "S3" });
  });

  it("la base no contesta nada: se sigue viendo lo último que dijo, sin sumarle trabajo; y al volver, lo de ahora", async () => {
    await tresDiasDespuesDeUnTropiezo();
    falla = { codigo: "CONNECT_TIMEOUT", en: "todo" };
    caras = 0;
    for (let i = 0; i < 6; i++, pasan(20)) for (const pagina of [ficha, catalogo]) expect(await pagina()).toEqual({ estable: "E3", stock: "S3" });
    falla = null;
    expect(caras).toBe(0);
    ahora.stock = "S4";
    pasan(16); // la pausa de 15 s tras el último intento
    expect((await ficha())?.stock).toBe("S4");
    expect((await catalogo())?.stock).toBe("S4");
  });

  it("qué fallo es cuál: con su SQLSTATE la base contestó; sin conexión, apagándose o sin lugar para una más, no", async () => {
    const seSigueViendo = async (codigo: string) => {
      guardado.clear();
      ahora.stock = "S0";
      falla = null;
      pasan(16); // la pausa de 15 s que dejó el fallo del código anterior
      await ficha();
      ahora.stock = "S1";
      falla = { codigo, en: "la pregunta de las huellas" };
      pasan(31);
      await ficha();
      pasan(16);
      return (await ficha())?.stock === "S0" ? "lo último que dijo" : "se le pide directo";
    };
    for (const codigo of ["42883", "42501", "57014", "40001", "P0001"]) expect([codigo, await seSigueViendo(codigo)]).toEqual([codigo, "se le pide directo"]);
    for (const codigo of ["CONNECT_TIMEOUT", "CONNECTION_CLOSED", "ECONNREFUSED", "EPIPE", "08006", "53300", "57P01", "57P03", "XX000", ""]) {
      expect([codigo, await seSigueViendo(codigo)]).toEqual([codigo, "lo último que dijo"]);
    }
  });

  it("la tienda publicada sin sus funciones (42883): cada página fresca en medio minuto y UNA lectura cara por pregunta, no dos", async () => {
    falla = { codigo: "42883", en: "la pregunta de las huellas" };
    let vendida = reloj.ahora;
    let peor = 0;
    for (let i = 0; i < 360; i++, pasan(10)) {
      // Una hora, con una visita cada 10 s y una venta cada 7 minutos.
      if (i % 42 === 21) {
        ahora.stock = `S${i}`;
        vendida = reloj.ahora;
      }
      if ((await ficha())?.stock !== ahora.stock) peor = Math.max(peor, reloj.ahora - vendida);
    }
    expect(peor).toBeGreaterThan(0);
    expect(peor).toBeLessThanOrEqual(30 * 1000);
    expect(caras).toBeLessThanOrEqual(3600 / 30 + 1);
  });
});

describe("el reloj", () => {
  it("nadie lo lee fuera de la caché: Next no deja mientras arma una página por adelantado, y /sitemap.xml pide los looks", async () => {
    await ficha(); // sin copia
    await ficha(); // con copia
    await catalogo();
    ahora.stock = "S1"; // cambia entre la pregunta y la lectura: se guarda bajo su huella y se desvía
    guardado.forEach((_, llave) => llave.includes("ficha") && guardado.delete(llave));
    expect((await ficha())?.stock).toBe("S1");
    pasan(31);
    falla = { codigo: "42883", en: "la pregunta de las huellas" }; // sin huellas
    await ficha();
    pasan(31);
    await ficha();
    await catalogo();
    expect(reloj.fueraDeLaCache).toEqual([]);
  });
});
