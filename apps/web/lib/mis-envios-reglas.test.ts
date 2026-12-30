import { describe, expect, it } from "vitest";
import {
  enviosDeLaFila,
  codigosPorCompra,
  cuandoSalio,
  diasSinAbrir,
  enlaceDeWhatsapp,
  enviosDeLaRonda,
  leerEnvioSalido,
  leerMisEnvios,
  mensajeParaLaTienda,
  prendasQueFaltaron,
  prendasQueSobraron,
  rondasConEnvios,
  type EnvioMio,
} from "./mis-envios-reglas";

const HOY = "2026-10-26";

function envio(p: Partial<EnvioMio> = {}): EnvioMio {
  return {
    id: "e1",
    numero: "ENV-000118",
    estado: "en_camino",
    destinoId: "t1",
    destino: "Tienda Trujillo",
    fardos: 1,
    // 09:48 en Lima = 14:48 UTC
    salioEn: "2026-10-26T14:48:00+00:00",
    abiertoEn: null,
    cerradoEn: null,
    cerradoPor: null,
    anuladoEn: null,
    motivoAnulacion: null,
    prendas: 10,
    contadas: 0,
    faltaron: null,
    sobraron: null,
    rondaId: "r2",
    ronda: "RC-000612",
    rondaAbiertaEn: "2026-10-26T13:30:00+00:00",
    rondaCerradaEn: null,
    papelIds: ["p1"],
    lineas: [{ nombre: "Casaca Corta", cantidad: 10 }],
    ...p,
  };
}

describe("leerMisEnvios", () => {
  it("lee un envío completo", () => {
    const [e] = leerMisEnvios([
      {
        id: "e1",
        numero: "ENV-000118",
        estado: "cerrado",
        destino_id: "t1",
        destino: "Tienda Lima",
        bultos: 2,
        despachado_en: "2026-10-24T21:20:00+00:00",
        cerrado_en: "2026-10-25T15:05:00+00:00",
        cerrado_por: "Rosa Pérez",
        unidades: 24,
        contadas: 22,
        ronda_id: "r1",
        ronda: "RC-000611",
        ronda_cerrada_en: "2026-10-24T23:00:00+00:00",
        papel_ids: ["p9"],
        lineas: [{ nombre: "Jean Recto", cantidad: 14 }],
      },
    ]);
    expect(e).toMatchObject({ numero: "ENV-000118", estado: "cerrado", fardos: 2, prendas: 24, contadas: 22, ronda: "RC-000611", cerradoPor: "Rosa Pérez", papelIds: ["p9"] });
    expect(e.lineas).toEqual([{ nombre: "Jean Recto", cantidad: 14 }]);
    // Sin `faltaron` ni `sobraron` (la función de antes de 20261112154000): `null`, y se despeja como antes.
    expect(e).toMatchObject({ faltaron: null, sobraron: null });
    expect(prendasQueFaltaron(e)).toBe(2);
  });
  it("lee lo que faltó y sobró cuando la base lo manda", () => {
    const [e] = leerMisEnvios([
      { id: "e1", numero: "ENV-001652", estado: "cerrado", despachado_en: "2026-11-12T14:21:00Z", unidades: 15, contadas: 16, faltaron: 1, sobraron: 2 },
    ]);
    expect(e).toMatchObject({ prendas: 15, contadas: 16, faltaron: 1, sobraron: 2 });
  });
  it("descarta lo ilegible y no se cae con basura", () => {
    expect(leerMisEnvios(null)).toEqual([]);
    expect(leerMisEnvios({})).toEqual([]);
    expect(leerMisEnvios([null, 3, { id: "x" }, { id: "x", numero: "ENV-1", estado: "raro", despachado_en: "2026-10-26T10:00:00Z" }])).toEqual([]);
  });
  it("sin fardos dice 1 y sin tienda dice «la tienda»", () => {
    const [e] = leerMisEnvios([{ id: "e", numero: "ENV-000001", estado: "en_camino", despachado_en: "2026-10-26T10:00:00Z", bultos: null }]);
    expect(e.fardos).toBe(1);
    expect(e.destino).toBe("la tienda");
    expect(e.lineas).toEqual([]);
  });
});

describe("leerEnvioSalido", () => {
  it("lee lo que devuelve Mandar a la tienda", () => {
    expect(leerEnvioSalido({ despacho_id: "x", numero: "ENV-000118", sede: "Tienda Lima", unidades: 6, bultos: 2, avisos: [] })).toEqual({
      numero: "ENV-000118",
      destino: "Tienda Lima",
      prendas: 6,
      fardos: 2,
    });
  });
  it("sin código no hay envío que mostrar", () => {
    expect(leerEnvioSalido(null)).toBeNull();
    expect(leerEnvioSalido({ sede: "Tienda Lima" })).toBeNull();
    expect(leerEnvioSalido({ numero: "ENV-000001" })).toEqual({ numero: "ENV-000001", destino: "la tienda", prendas: 0, fardos: 1 });
  });
});

describe("cómo quedó un envío", () => {
  it("las prendas que faltaron solo se cuentan ya recibido", () => {
    expect(prendasQueFaltaron(envio({ estado: "cerrado", prendas: 12, contadas: 10 }))).toBe(2);
    expect(prendasQueFaltaron(envio({ estado: "cerrado", prendas: 12, contadas: 12 }))).toBe(0);
    expect(prendasQueFaltaron(envio({ estado: "cerrado", prendas: 12, contadas: 14 }))).toBe(0);
    expect(prendasQueFaltaron(envio({ estado: "abierto", prendas: 12, contadas: 5 }))).toBe(0);
  });
  // Corrida `recibir/con-aviso-de-compras` (2026-11-12): salen 15, la tienda cuenta 16, falta 1 pantalón, sobran 2 chalecos y 9 nuevas
  // esperan «para después». Solo 5 entraron al stock: la cuenta vieja («salió − lo del stock») decía «faltaron 10».
  it("lo que faltó y sobró sale de lo que dijo el cierre, no de una resta", () => {
    const cerrado = envio({ estado: "cerrado", prendas: 15, contadas: 16, faltaron: 1, sobraron: 2 });
    expect([prendasQueFaltaron(cerrado), prendasQueSobraron(cerrado)]).toEqual([1, 2]);
    // Cuadró al cerrar aunque nada entró al stock todavía: no hay diferencias.
    const todoParaDespues = envio({ estado: "cerrado", prendas: 10, contadas: 10, faltaron: 0, sobraron: 0 });
    expect([prendasQueFaltaron(todoParaDespues), prendasQueSobraron(todoParaDespues)]).toEqual([0, 0]);
  });
  it("avisa los días sin abrir solo en camino y pasado el plazo", () => {
    expect(diasSinAbrir(envio({ salioEn: "2026-10-26T14:48:00+00:00" }), HOY)).toBeNull();
    expect(diasSinAbrir(envio({ salioEn: "2026-10-25T14:48:00+00:00" }), HOY)).toBeNull();
    expect(diasSinAbrir(envio({ salioEn: "2026-10-24T14:48:00+00:00" }), HOY)).toBe(2);
    expect(diasSinAbrir(envio({ salioEn: "2026-10-17T14:48:00+00:00" }), HOY)).toBe(9);
    expect(diasSinAbrir(envio({ estado: "abierto", salioEn: "2026-10-17T14:48:00+00:00" }), HOY)).toBeNull();
    expect(diasSinAbrir(envio({ estado: "cerrado", salioEn: "2026-10-17T14:48:00+00:00" }), HOY)).toBeNull();
  });
  it("dice cuándo salió en hora de Lima", () => {
    expect(cuandoSalio(envio(), HOY)).toBe("Hoy 09:48");
    expect(cuandoSalio(envio({ salioEn: "2026-10-25T21:20:00+00:00" }), HOY)).toBe("Ayer 16:20");
    expect(cuandoSalio(envio({ salioEn: "2026-10-24T21:20:00+00:00" }), HOY)).toBe("24/10 16:20");
    // 01:00 UTC del 27 es 20:00 del 26 en Lima: sigue siendo «hoy».
    expect(cuandoSalio(envio({ salioEn: "2026-10-27T01:00:00+00:00" }), HOY)).toBe("Hoy 20:00");
  });
});

describe("compartir el código", () => {
  it("arma el mensaje y el enlace de WhatsApp", () => {
    const m = mensajeParaLaTienda(envio({ fardos: 2 }));
    expect(m).toBe("Hola, te mandé el envío ENV-000118 a Tienda Trujillo: 10 prendas en 2 fardos. Búscalo en Recibir con ese código.");
    const url = enlaceDeWhatsapp(m);
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(url.split("text=")[1])).toBe(m);
  });
});

describe("el resumen de una ronda", () => {
  it("sin envíos", () => {
    // Una ronda leída sin envíos es una lista vacía (ninguno); null queda solo para «no se pudieron leer».
    expect(enviosDeLaFila([], "ronda-r9")).toEqual([]);
    expect(enviosDeLaFila(null, "ronda-r9")).toBeNull();
  });
});

describe("por ronda", () => {
  const abierta = envio({ id: "a", rondaId: "r3", ronda: "RC-000613" });
  const r2a = envio({ id: "b", rondaId: "r2", ronda: "RC-000612", rondaCerradaEn: "2026-10-24T23:00:00+00:00", salioEn: "2026-10-24T14:00:00+00:00" });
  const r2b = envio({ id: "c", rondaId: "r2", ronda: "RC-000612", rondaCerradaEn: "2026-10-24T23:00:00+00:00", salioEn: "2026-10-24T20:00:00+00:00" });
  const r1 = envio({ id: "d", rondaId: "r1", ronda: "RC-000611", rondaCerradaEn: "2026-10-19T23:00:00+00:00", salioEn: "2026-10-19T20:00:00+00:00" });
  const viejo = envio({ id: "f", rondaId: null, ronda: null, rondaAbiertaEn: null, rondaCerradaEn: null, salioEn: "2026-09-01T20:00:00+00:00" });
  const todos = [abierta, r2a, r2b, r1, viejo];
  it("los de la ronda abierta", () => {
    expect(enviosDeLaRonda(todos, "r3").map((e) => e.id)).toEqual(["a"]);
    expect(enviosDeLaRonda(todos, null)).toEqual([]);
  });
  it("las anteriores, la más nueva primero, y los de antes de las rondas al final", () => {
    const g = rondasConEnvios(todos, "r3");
    expect(g.map((x) => x.texto)).toEqual(["RC-000612", "RC-000611", "Antes de las rondas"]);
    expect(g[0].envios.map((e) => e.id)).toEqual(["c", "b"]);
  });
  it("sin ronda abierta, todos son anteriores", () => {
    expect(rondasConEnvios([abierta], null).map((x) => x.texto)).toEqual(["RC-000613"]);
  });
});

describe("los códigos de cada compra", () => {
  it("junta los envíos de una compra y no cuenta los anulados", () => {
    const m = codigosPorCompra([
      envio({ numero: "ENV-000119", papelIds: ["p1", "p2"] }),
      envio({ id: "e2", numero: "ENV-000118", papelIds: ["p1"] }),
      envio({ id: "e3", numero: "ENV-000120", estado: "anulado", papelIds: ["p1"] }),
    ]);
    expect(m.get("p1")).toEqual(["ENV-000118", "ENV-000119"]);
    expect(m.get("p2")).toEqual(["ENV-000119"]);
  });
});
