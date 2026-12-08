import { describe, expect, it } from "vitest";
import { puntosDeAvance } from "./puntos-avance";
import { navegacionDelPaso, pasosDelModelo, type ClavePaso, type ModeloParaPasos } from "./recepcion-pasos-reglas";

const base: ModeloParaPasos = { hayConteo: false, contadas: 0, enStock: 0, esNuevo: false, enCatalogo: true, tarjeta: "espera", repartidas: 0 };
const estados = (m: Partial<ModeloParaPasos>, elegido: ClavePaso | null = null) => pasosDelModelo({ ...base, ...m }, elegido)?.map((p) => `${p.clave}:${p.estado}`) ?? null;

describe("pasosDelModelo — lo que le queda a un modelo para salir a la venta (ADR-0699)", () => {
  it("una reposición tiene tres pasos; sin contar, el primero está abierto", () => {
    expect(estados({})).toEqual(["cuantas:abierto", "tallas:pendiente", "llevar:pendiente"]);
  });

  it("una prenda nueva suma «Crear», y es lo que toca apenas se cuenta", () => {
    const nueva = { esNuevo: true, enCatalogo: false };
    expect(estados(nueva)).toEqual(["cuantas:abierto", "crear:pendiente", "tallas:pendiente", "llevar:pendiente"]);
    expect(estados({ ...nueva, hayConteo: true, contadas: 5, tarjeta: "nueva" })).toEqual(["cuantas:hecho", "crear:abierto", "tallas:pendiente", "llevar:pendiente"]);
  });

  it("creada, siguen las tallas; repartidas, llevar; en el stock, todo hecho", () => {
    const creada = { esNuevo: true, enCatalogo: true, hayConteo: true, contadas: 5 };
    expect(estados({ ...creada, tarjeta: "repartir" })).toEqual(["cuantas:hecho", "crear:hecho", "tallas:abierto", "llevar:pendiente"]);
    expect(estados({ ...creada, tarjeta: "lista", repartidas: 5 })).toEqual(["cuantas:hecho", "crear:hecho", "tallas:hecho", "llevar:abierto"]);
    expect(estados({ ...creada, tarjeta: "en-stock", enStock: 5 })).toEqual(["cuantas:hecho", "crear:hecho", "tallas:hecho", "llevar:hecho"]);
  });

  it("nunca hay dos pasos abiertos, y lo de antes del abierto está hecho", () => {
    const tarjetas = ["espera", "nueva", "despues", "repartir", "a-medias", "de-mas", "lista", "en-stock"] as const;
    for (const tarjeta of tarjetas)
      for (const esNuevo of [true, false])
        for (const enCatalogo of [true, false])
          for (const hayConteo of [true, false])
            for (const elegido of [null, "cuantas", "crear", "tallas", "llevar"] as const) {
              const pasos = pasosDelModelo({ ...base, tarjeta, esNuevo, enCatalogo, hayConteo, contadas: hayConteo ? 4 : 0 }, elegido) ?? [];
              const abiertos = pasos.filter((p) => p.estado === "abierto");
              expect(abiertos.length).toBeLessThanOrEqual(1);
              const i = pasos.findIndex((p) => p.estado === "abierto");
              if (i > 0) expect(pasos.slice(0, i).every((p) => p.estado === "hecho")).toBe(true);
            }
  });

  it("un modelo que no llegó no muestra pasos", () => {
    expect(pasosDelModelo({ ...base, hayConteo: true, contadas: 0 })).toBeNull();
  });

  it("los números van seguidos aunque falte «Crear», y la pieza de los puntos los entiende", () => {
    const pasos = pasosDelModelo({ ...base, hayConteo: true, contadas: 3, tarjeta: "repartir" })!;
    expect(pasos.map((p) => p.numero)).toEqual([1, 2, 3]);
    const { puntos } = puntosDeAvance(pasos);
    expect(puntos.map((p) => p.tipo)).toEqual(["hecho", "aqui", "sigue"]);
  });

  it("«Llevar» nunca se abre desde la tira: se lleva con su botón, que pide costo y quién", () => {
    const pasos = pasosDelModelo({ ...base, hayConteo: true, contadas: 3, tarjeta: "lista", repartidas: 3 })!;
    expect(pasos.find((p) => p.clave === "llevar")?.abrible).toBe(false);
  });
});

describe("«Cuántas» espera a «Siguiente» y cada paso vuelve al de antes (ADR-0699 act. 2026-12-07)", () => {
  const nueva = { esNuevo: true, enCatalogo: false };

  it("contando de una en una, «Cuántas» sigue abierto: el primer + no pasa a «Crear»", () => {
    const una = { ...nueva, hayConteo: true, contadas: 1, tarjeta: "nueva" as const };
    expect(estados(una, "cuantas")).toEqual(["cuantas:abierto", "crear:pendiente", "tallas:pendiente", "llevar:pendiente"]);
    // «Siguiente» suelta lo elegido: se abre lo que toca.
    expect(estados(una, null)).toEqual(["cuantas:hecho", "crear:abierto", "tallas:pendiente", "llevar:pendiente"]);
  });

  it("puesto en cero mientras se cuenta, los pasos siguen a la vista hasta «Siguiente»", () => {
    expect(pasosDelModelo({ ...base, hayConteo: true, contadas: 0 }, "cuantas")).not.toBeNull();
    expect(pasosDelModelo({ ...base, hayConteo: true, contadas: 0 }, null)).toBeNull();
  });

  it("volver a mirar no deshace lo hecho después: las tallas repartidas siguen hechas", () => {
    const lista = { esNuevo: true, enCatalogo: true, hayConteo: true, contadas: 5, tarjeta: "lista" as const, repartidas: 5 };
    expect(estados(lista, "cuantas")).toEqual(["cuantas:abierto", "crear:hecho", "tallas:hecho", "llevar:pendiente"]);
    expect(estados(lista, "tallas")).toEqual(["cuantas:hecho", "crear:hecho", "tallas:abierto", "llevar:pendiente"]);
  });

  it("lo que no se puede mirar no se abre: lo que todavía no toca, «Crear» ya hecho o todo en el stock", () => {
    const repartir = { esNuevo: true, enCatalogo: true, hayConteo: true, contadas: 5, tarjeta: "repartir" as const };
    expect(estados(repartir, "llevar")).toEqual(estados(repartir));
    expect(estados(repartir, "crear")).toEqual(estados(repartir));
    expect(estados({ hayConteo: true, contadas: 5, enStock: 5, tarjeta: "en-stock" }, "cuantas")).toEqual(["cuantas:hecho", "tallas:hecho", "llevar:hecho"]);
  });

  it("con una parte ya en el stock se vuelve a lo contado: el candado es el mínimo del Dial, no el paso", () => {
    expect(estados({ hayConteo: true, contadas: 8, enStock: 3, tarjeta: "repartir" }, "cuantas")).toEqual(["cuantas:abierto", "tallas:pendiente", "llevar:pendiente"]);
  });

  it("la flecha vuelve al paso de antes que se puede mirar; «Siguiente» va en «Cuántas» y en lo ya hecho", () => {
    const nav = (m: Partial<ModeloParaPasos>, elegido: ClavePaso | null = null) => navegacionDelPaso(pasosDelModelo({ ...base, ...m }, elegido) ?? []);
    expect(nav({})).toEqual({ anterior: null, siguiente: true });
    // Crear avanza solo al crearla: sin «Siguiente».
    expect(nav({ ...nueva, hayConteo: true, contadas: 5, tarjeta: "nueva" })).toEqual({ anterior: "cuantas", siguiente: false });
    // Ya creada, la flecha de Tallas salta «Crear»: no hay nada que mirar ahí.
    expect(nav({ esNuevo: true, enCatalogo: true, hayConteo: true, contadas: 5, tarjeta: "repartir" })).toEqual({ anterior: "cuantas", siguiente: false });
    expect(nav({ hayConteo: true, contadas: 5, tarjeta: "lista", repartidas: 5 })).toEqual({ anterior: "tallas", siguiente: false });
    // De vuelta en Tallas ya repartidas: «Siguiente» vuelve a Llevar sin cambiar nada.
    expect(nav({ hayConteo: true, contadas: 5, tarjeta: "lista", repartidas: 5 }, "tallas")).toEqual({ anterior: "cuantas", siguiente: true });
  });

  it("todo en el stock: ningún paso abierto, ni flecha ni «Siguiente»", () => {
    expect(navegacionDelPaso(pasosDelModelo({ ...base, hayConteo: true, contadas: 5, enStock: 5, tarjeta: "en-stock" }) ?? [])).toBeNull();
  });
});
