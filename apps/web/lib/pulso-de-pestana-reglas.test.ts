import { describe, expect, it } from "vitest";
import {
  adelanto,
  aQuienesLesToca,
  agrupar,
  colaDelPulso,
  compas,
  faltaParaLatir,
  MS_ENTRE_MIRADAS_DE_RESPALDO,
  proximaVez,
  textoDelPulso,
  ticketsDelPulso,
  tocaMiradaDeRespaldo,
  versionDelPulso,
  type Pedido,
  type Turno,
} from "./pulso-de-pestana-reglas";

const turno = (id: number, cadaMs: number, toca: number, extra: Partial<Pedido> = {}): Turno => ({
  id,
  toca,
  pedido: { ubicacionId: "tru", senales: ["catalogo"], cadaMs, ...extra },
});

describe("el compás de la pestaña (ADR-0758)", () => {
  const tickets = turno(1, 5_000, 5_000, { senales: ["tickets"] });
  const precios = turno(2, 10_000, 10_000, { senales: ["catalogo", "campanas"] });
  const estacion = turno(3, 10_000, 10_000, { senales: ["impresiones"], oculta: true });

  it("late al ritmo de la pieza que más seguido pregunta", () => {
    expect(compas([tickets, precios], true)).toBe(5_000);
    expect(compas([precios], true)).toBe(10_000);
    expect(compas([], true)).toBeNull();
  });

  it("con la pestaña oculta solo cuentan las estaciones de impresión", () => {
    expect(compas([tickets, precios, estacion], false)).toBe(10_000);
    expect(compas([tickets, precios], false)).toBeNull();
    expect(faltaParaLatir([tickets, precios], false, 0)).toBeNull();
    expect(faltaParaLatir([tickets, estacion], false, 4_000)).toBe(6_000);
    expect(aQuienesLesToca([tickets, precios, estacion], false, 10_000)).toEqual([3]);
  });

  it("el próximo latido es el de la pieza a la que primero le toca; si ya le tocaba, es ya", () => {
    expect(faltaParaLatir([tickets, precios], true, 1_000)).toBe(4_000);
    expect(faltaParaLatir([tickets, precios], true, 7_000)).toBe(0);
  });
});

describe("nadie se entera más tarde que antes", () => {
  it("una pieza de 10 s no se atiende en cada latido de 5 s, aunque el temporizador llegue unos milisegundos tarde", () => {
    const tickets = turno(1, 5_000, 5_000);
    const precios = turno(2, 10_000, 10_000);
    expect(aQuienesLesToca([tickets, precios], true, 5_004)).toEqual([1]);
    expect(aQuienesLesToca([{ ...tickets, toca: 10_004 }, precios], true, 10_008)).toEqual([1, 2]);
  });

  it("una pieza montada a destiempo se atiende antes de que se cumpla su periodo y queda al paso de las demás", () => {
    // Tickets late en 0, 5, 10… La otra pieza, de 20 s, se montó en el segundo 7: le toca en el 27.
    const tickets = turno(1, 5_000, 25_000);
    const turnoDeTienda = turno(2, 20_000, 27_000);
    // En el latido del segundo 25 le faltan 2 s (menos de medio compás): se atiende ahí, 2 s antes, y no aparte en el 27.
    expect(aQuienesLesToca([tickets, turnoDeTienda], true, 25_000)).toEqual([1, 2]);
    // En el del segundo 20 le faltaban 7 s: todavía no.
    expect(aQuienesLesToca([{ ...tickets, toca: 20_000 }, turnoDeTienda], true, 20_000)).toEqual([1]);
  });

  it("si a una pieza le toca y a ninguna otra, late ella sola (nunca espera al compás de otra)", () => {
    const tickets = turno(1, 5_000, 30_000);
    const turnoDeTienda = turno(2, 20_000, 27_000);
    expect(faltaParaLatir([tickets, turnoDeTienda], true, 26_000)).toBe(1_000);
    expect(aQuienesLesToca([tickets, turnoDeTienda], true, 27_000)).toEqual([2]);
  });
});

describe("el retraso de un temporizador no se acumula", () => {
  it("atendida a su hora o unos milisegundos tarde, la próxima es un periodo después de cuando le tocaba", () => {
    expect(proximaVez(10_000, 5_000, 10_000)).toBe(15_000);
    expect(proximaVez(10_000, 5_000, 10_007)).toBe(15_000);
    // En una hora, 720 latidos de 5 s aunque cada temporizador llegue 7 ms tarde (contando desde «ahora» serían 719).
    let toca = 0;
    let latidos = 0;
    for (let ahora = 7; ahora <= 3_600_000; ahora = toca + 7) {
      toca = proximaVez(toca, 5_000, ahora);
      latidos++;
    }
    expect(latidos).toBe(720);
  });

  it("atendida antes de tiempo, o con un periodo entero de atraso, la próxima es un periodo después de ahora", () => {
    expect(proximaVez(27_000, 20_000, 25_000)).toBe(45_000); // iba al paso de otra pieza
    expect(proximaVez(10_000, 5_000, 300_000)).toBe(305_000); // la pestaña estuvo oculta cinco minutos
    expect(proximaVez(10_000, 5_000, 15_000)).toBe(20_000); // justo un periodo tarde: desde ahora
  });
});

describe("la pieza que después del latido tiene que ir a buscar algo", () => {
  const pieza = (segundoViaje: boolean) => ({ ubicacionId: "tru", senales: ["turno"], cadaMs: 20_000, segundoViaje }) as const;
  it("late antes lo que tardó el viaje: el segundo no se suma a lo que tardaba en enterarse", () => {
    expect(adelanto(pieza(true), 200)).toBe(200);
    expect(adelanto(pieza(true), 4_000)).toBe(4_000);
  });
  it("nunca más de medio periodo, y nada si el reloj del equipo se movió hacia atrás", () => {
    expect(adelanto(pieza(true), 60_000)).toBe(10_000);
    expect(adelanto(pieza(true), -5_000)).toBe(0);
  });
  it("la que recibe lo suyo en el mismo latido no se adelanta", () => {
    expect(adelanto(pieza(false), 4_000)).toBe(0);
  });
});

describe("una petición por sede", () => {
  it("junta las señales de todas las piezas de la sede, sin repetir", () => {
    const peticiones = agrupar([
      turno(1, 5_000, 0, { senales: ["tickets"] }),
      turno(2, 10_000, 0, { senales: ["catalogo", "campanas"] }),
      turno(3, 10_000, 0, { senales: ["catalogo", "campanas"] }),
      turno(4, 20_000, 0, { senales: ["turno"] }),
    ]);
    expect(peticiones).toEqual([{ ubicacionId: "tru", cajaId: null, senales: ["tickets", "catalogo", "campanas", "turno"], ids: [1, 2, 3, 4] }]);
  });

  it("el sello de caja viaja con su caja, en la misma petición de la sede", () => {
    const peticiones = agrupar([
      turno(1, 10_000, 0, { senales: ["catalogo", "campanas"] }),
      turno(2, 5_000, 0, { senales: ["caja"], cajaId: "caja-1" }),
    ]);
    expect(peticiones).toEqual([{ ubicacionId: "tru", cajaId: "caja-1", senales: ["catalogo", "campanas", "caja"], ids: [1, 2] }]);
  });

  it("otra sede (el responsable de una hoja de otra tienda) o otra caja van en su propia petición", () => {
    const peticiones = agrupar([
      turno(1, 20_000, 0, { senales: ["turno"] }),
      turno(2, 20_000, 0, { senales: ["turno"], ubicacionId: "lima" }),
      turno(3, 5_000, 0, { senales: ["caja"], cajaId: "caja-1" }),
      turno(4, 5_000, 0, { senales: ["caja"], cajaId: "caja-2" }),
    ]);
    expect(peticiones.map((p) => [p.ubicacionId, p.cajaId, p.ids])).toEqual([
      ["tru", "caja-1", [1, 3]],
      ["lima", null, [2]],
      ["tru", "caja-2", [4]],
    ]);
  });
});

describe("cómo se lee cada señal: lo que no vino o vino raro es «pregunta como siempre»", () => {
  it("la versión del catálogo es un número", () => {
    expect(versionDelPulso({ catalogo: 283 })).toBe(283);
    expect(versionDelPulso({ catalogo: null })).toBeNull();
    expect(versionDelPulso({ catalogo: "283" })).toBeNull();
    expect(versionDelPulso({})).toBeNull();
    expect(versionDelPulso(null)).toBeNull();
  });

  it("la llave de campañas, la huella de turno y el sello de caja son textos no vacíos", () => {
    expect(textoDelPulso({ campanas: "v283.c17.d2026-12-22.f1-20" }, "campanas")).toBe("v283.c17.d2026-12-22.f1-20");
    expect(textoDelPulso({ turno: null }, "turno")).toBeNull();
    expect(textoDelPulso({ caja: "" }, "caja")).toBeNull();
    expect(textoDelPulso(null, "caja")).toBeNull();
  });

  it("una cola dice si hay algo que tomar y cuántos faltan", () => {
    expect(colaDelPulso({ impresiones: { hay: true, pendientes: 2 } }, "impresiones")).toEqual({ hay: true, pendientes: 2 });
    expect(colaDelPulso({ etiquetas: { hay: false, pendientes: 0 } }, "etiquetas")).toEqual({ hay: false, pendientes: 0 });
    expect(colaDelPulso({ impresiones: null }, "impresiones")).toBeNull();
    expect(colaDelPulso({ impresiones: { hay: "sí", pendientes: 2 } }, "impresiones")).toBeNull();
    expect(colaDelPulso({ impresiones: { hay: true, pendientes: -1 } }, "impresiones")).toBeNull();
    expect(colaDelPulso({ impresiones: [] }, "impresiones")).toBeNull();
  });

  it("los tickets son una lista (vacía también vale: no hay ninguno esperando)", () => {
    expect(ticketsDelPulso({ tickets: [] })).toEqual([]);
    expect(ticketsDelPulso({ tickets: null })).toBeNull();
    expect(ticketsDelPulso({})).toBeNull();
  });
});

describe("la mirada de respaldo de las estaciones", () => {
  it("una vez por minuto la estación le pregunta igual a su cola, diga lo que diga el pulso", () => {
    expect(tocaMiradaDeRespaldo(null, 1_000)).toBe(true);
    expect(tocaMiradaDeRespaldo(1_000, 1_000 + MS_ENTRE_MIRADAS_DE_RESPALDO - 1)).toBe(false);
    expect(tocaMiradaDeRespaldo(1_000, 1_000 + MS_ENTRE_MIRADAS_DE_RESPALDO)).toBe(true);
  });
});
