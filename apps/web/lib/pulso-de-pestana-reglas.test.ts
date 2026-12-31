import { describe, expect, it } from "vitest";
import {
  adelanto,
  aQuienesLesToca,
  agrupar,
  colaDelPulso,
  compas,
  esperaCreciente,
  esperaDeRespaldo,
  faltaParaLatir,
  lesTocaPorSuCuenta,
  MS_ENTRE_MIRADAS_DE_RESPALDO,
  MS_TOPE_DE_ESPERA,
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
  const pieza = (segundoViaje: boolean, cadaMs = 20_000) => ({ ubicacionId: "tru", senales: ["turno"], cadaMs, segundoViaje }) as const;
  it("late antes lo que tardó el viaje: el segundo no se suma a lo que tardaba en enterarse", () => {
    expect(adelanto(pieza(true), 200)).toBe(200);
    expect(adelanto(pieza(true), 1_900)).toBe(1_900);
  });
  it("una respuesta LENTA no adelanta nada: a una base que tarda no se le pregunta más seguido (2026-12-30)", () => {
    // Lenta = el viaje tardó la décima parte del periodo o más. Antes se adelantaba lo que tardara, hasta medio periodo: con la base
    // respondiendo en 2,5 s, la estación de etiquetas (5 s) pasaba a latir cada 2,5 s, el doble, justo cuando la base no daba abasto.
    expect(adelanto(pieza(true), 2_000)).toBe(0);
    expect(adelanto(pieza(true), 4_000)).toBe(0);
    expect(adelanto(pieza(true), 60_000)).toBe(0);
    expect(adelanto(pieza(true, 5_000), 499)).toBe(499);
    expect(adelanto(pieza(true, 5_000), 500)).toBe(0);
    expect(adelanto(pieza(true, 5_000), 2_500)).toBe(0);
  });
  it("por eso el adelanto nunca acorta el periodo más de una décima parte, tarde lo que tarde la base", () => {
    for (const cadaMs of [5_000, 10_000, 20_000]) {
      for (let viaje = 0; viaje <= 2 * cadaMs; viaje += 50) expect(adelanto(pieza(true, cadaMs), viaje)).toBeLessThan(cadaMs / 10);
    }
  });
  it("nada si el reloj del equipo se movió hacia atrás", () => {
    expect(adelanto(pieza(true), -5_000)).toBe(0);
  });
  it("la que recibe lo suyo en el mismo latido no se adelanta", () => {
    expect(adelanto(pieza(false), 200)).toBe(0);
    expect(adelanto(pieza(false), 4_000)).toBe(0);
  });
});

describe("cuando el pulso falla, cada pieza pregunta por su cuenta cada vez más espaciado (2026-12-30)", () => {
  /** El azar en su punto medio: ni adelanta ni atrasa. */
  const MEDIO = 0.5;
  const AZARES = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];

  it("mientras nada falla, la espera es su periodo de siempre, exacto y sin azar", () => {
    for (const cadaMs of [5_000, 10_000, 20_000, 30_000]) {
      for (const azar of AZARES) expect(esperaDeRespaldo(cadaMs, 0, azar)).toBe(cadaMs);
    }
  });

  it("cada falla seguida dobla la espera", () => {
    expect([1, 2, 3].map((fallas) => esperaDeRespaldo(5_000, fallas, MEDIO))).toEqual([10_000, 20_000, 40_000]);
    expect([1, 2].map((fallas) => esperaDeRespaldo(10_000, fallas, MEDIO))).toEqual([20_000, 40_000]);
    expect(esperaDeRespaldo(20_000, 1, MEDIO)).toBe(40_000);
    expect(esperaDeRespaldo(30_000, 1, MEDIO)).toBe(60_000);
  });

  it("nunca pasa de un minuto, por más fallas que lleve y caiga donde caiga el azar", () => {
    expect(MS_TOPE_DE_ESPERA).toBe(60_000);
    for (const cadaMs of [5_000, 10_000, 20_000, 30_000]) {
      for (const fallas of [1, 2, 3, 4, 5, 8, 20, 400, 5_000]) {
        for (const azar of AZARES) expect(esperaDeRespaldo(cadaMs, fallas, azar)).toBeLessThanOrEqual(MS_TOPE_DE_ESPERA);
      }
    }
    expect([4, 5, 20, 5_000].map((fallas) => esperaDeRespaldo(5_000, fallas, MEDIO))).toEqual([60_000, 60_000, 60_000, 60_000]);
  });

  it("lleva un desfase al azar de ±20 %: cien pestañas que fallaron juntas no vuelven a preguntar en el mismo segundo", () => {
    expect(esperaDeRespaldo(5_000, 1, 0)).toBe(8_000);
    expect(esperaDeRespaldo(5_000, 1, 1)).toBe(12_000);
    expect(esperaDeRespaldo(10_000, 2, 0)).toBe(32_000);
    expect(esperaDeRespaldo(10_000, 2, 1)).toBe(48_000);
    // Al tope, el azar solo acorta (entre 48 y 60 s): lo que pasaría del minuto se devuelve hacia abajo.
    const alTope = AZARES.map((azar) => esperaDeRespaldo(5_000, 6, azar));
    expect(Math.min(...alTope)).toBe(48_000);
    expect(Math.max(...alTope)).toBe(60_000);
    expect(new Set(alTope).size).toBeGreaterThan(3);
    // Un azar que no es un número (o que se sale de 0 a 1) no rompe la cuenta.
    expect(esperaDeRespaldo(5_000, 1, Number.NaN)).toBe(10_000);
    expect(esperaDeRespaldo(5_000, 1, -3)).toBe(8_000);
    expect(esperaDeRespaldo(5_000, 1, 7)).toBe(12_000);
  });

  it("nunca hace preguntar MÁS seguido que el ritmo de siempre: una pieza que ya pregunta cada minuto o más no cambia", () => {
    for (const azar of AZARES) {
      expect(esperaDeRespaldo(60_000, 3, azar)).toBe(60_000);
      expect(esperaDeRespaldo(5 * 60_000, 3, azar)).toBe(5 * 60_000);
      expect(esperaDeRespaldo(50_000, 1, azar)).toBeGreaterThanOrEqual(50_000);
      for (const cadaMs of [5_000, 10_000, 20_000, 30_000]) {
        for (const fallas of [1, 2, 3, 9]) expect(esperaDeRespaldo(cadaMs, fallas, azar)).toBeGreaterThan(cadaMs);
      }
    }
  });

  it("la espera creciente es la misma regla con la primera espera dicha: 30 s, y el doble (hasta el minuto) por cada falla más", () => {
    expect([1, 2, 3, 50].map((fallas) => esperaCreciente(30_000, fallas, MEDIO))).toEqual([30_000, 60_000, 60_000, 60_000]);
    expect(esperaCreciente(30_000, 1, 0)).toBe(24_000);
    expect(esperaCreciente(30_000, 1, 1)).toBe(36_000);
    for (const azar of AZARES) expect(esperaCreciente(30_000, 2, azar)).toBeLessThanOrEqual(MS_TOPE_DE_ESPERA);
  });

  it("LA CUENTA: una pieza de 5 s sin pulso preguntaba 12 veces por minuto; espaciada, 3 el primer minuto y 1 por minuto después", () => {
    const preguntasEn = (desdeMs: number, hastaMs: number, espera: (fallas: number) => number) => {
      let cuantas = 0;
      // La primera pregunta por su cuenta sale en 0; cada una que sigue, después de su espera.
      for (let t = 0, fallas = 1; t < hastaMs; t += espera(fallas++)) if (t >= desdeMs) cuantas++;
      return cuantas;
    };
    const espaciada = (fallas: number) => esperaDeRespaldo(5_000, fallas, MEDIO);
    const comoAntes = () => 5_000;
    expect(preguntasEn(0, 60_000, comoAntes)).toBe(12);
    expect(preguntasEn(0, 60_000, espaciada)).toBe(3); // a los 0, 10 y 30 s
    expect(preguntasEn(60_000, 120_000, espaciada)).toBe(1);
    expect(preguntasEn(5 * 60_000, 10 * 60_000, espaciada)).toBe(5);
    expect(preguntasEn(5 * 60_000, 10 * 60_000, comoAntes)).toBe(60);
  });
});

describe("con el pulso fallando, a una pieza se la atiende solo cuando le toca", () => {
  it("no se adelanta a nadie para juntar viajes: sin pulso no hay viaje que compartir, y adelantar acortaría su espera", () => {
    const tickets = turno(1, 5_000, 30_000);
    const precios = turno(2, 10_000, 31_000);
    const estacion = turno(3, 10_000, 29_000, { oculta: true });
    // Con el pulso sano, a precios (le falta 1 s, menos de medio compás) se la atiende con tickets…
    expect(aQuienesLesToca([tickets, precios], true, 30_000)).toEqual([1, 2]);
    // …fallando, cada una a su hora.
    expect(lesTocaPorSuCuenta([tickets, precios], true, 30_000)).toEqual([1]);
    expect(lesTocaPorSuCuenta([tickets, precios], true, 31_000)).toEqual([1, 2]);
    // Con la pestaña oculta, solo las estaciones.
    expect(lesTocaPorSuCuenta([tickets, precios, estacion], false, 31_000)).toEqual([3]);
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
