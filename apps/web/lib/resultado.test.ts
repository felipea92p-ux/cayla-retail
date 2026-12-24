import { afterEach, describe, expect, it, vi } from "vitest";
import { FILAS_POR_PAGINA, LECTURA_GRANDE, LECTURA_POR_CRECER, leerTodas, opcional } from "./resultado";

describe("opcional", () => {
  afterEach(() => vi.restoreAllMocks());

  it("devuelve lo que la lectura devolvió", async () => {
    await expect(opcional(Promise.resolve({ n: 3 }), "algo")).resolves.toEqual({ n: 3 });
  });

  it("si la lectura lanza, devuelve null y deja la causa real en el log con lo que se estaba leyendo", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const causa = new Error("se cayó la red");
    await expect(opcional(Promise.reject(causa), "la cola de SUNAT")).resolves.toBeNull();
    expect(log).toHaveBeenCalledWith("No se pudo leer la cola de SUNAT:", causa);
  });

  it("un null legítimo (la lectura devolvió null a propósito) sigue siendo null y no ensucia el log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(opcional(Promise.resolve(null), "algo")).resolves.toBeNull();
    expect(log).not.toHaveBeenCalled();
  });
});

describe("leerTodas", () => {
  // Una «tabla» de N filas servida como PostgREST: corta cada respuesta en FILAS_POR_PAGINA.
  const tabla = (n: number) => Array.from({ length: n }, (_, i) => i);
  const servir = (filas: number[]) => vi.fn(async (desde: number, hasta: number) => ({ data: filas.slice(desde, Math.min(hasta + 1, desde + FILAS_POR_PAGINA)), error: null }));

  /** Como `servir`, y además anota cuántas páginas había en vuelo al pedir cada una (1 = iba sola). */
  const servirContando = (filas: number[]) => {
    let enVuelo = 0;
    const enVueloAlPedir: number[] = [];
    const pagina = vi.fn(async (desde: number, hasta: number) => {
      enVueloAlPedir.push(++enVuelo);
      await Promise.resolve();
      enVuelo--;
      return { data: filas.slice(desde, Math.min(hasta + 1, desde + FILAS_POR_PAGINA)), error: null };
    });
    return { pagina, enVueloAlPedir };
  };

  it("si cabe en una página es UNA petición, no tres (la mayoría de las lecturas; ADR-0766)", async () => {
    const pagina = servir(tabla(214));
    expect((await leerTodas(pagina)).data).toHaveLength(214);
    expect(pagina).toHaveBeenCalledTimes(1);
    // Control: con el comportamiento de antes eran tres, dos de ellas vacías.
    const antes = servir(tabla(214));
    await leerTodas(antes, LECTURA_GRANDE);
    expect(antes).toHaveBeenCalledTimes(3);
  });

  it("la primera página va sola y, si vino llena, sigue de a 3 (1.295 variantes, sep-2026)", async () => {
    const { pagina, enVueloAlPedir } = servirContando(tabla(1295));
    const res = await leerTodas(pagina);
    expect(res.data).toHaveLength(1295);
    expect(res.data?.at(-1)).toBe(1294);
    expect(enVueloAlPedir).toEqual([1, 1, 2, 3]);
  });

  it("pasadas las 3.000 filas no repite ni se salta filas", async () => {
    const pagina = servir(tabla(3500));
    const res = await leerTodas(pagina);
    expect(res.data).toEqual(tabla(3500));
    expect(pagina).toHaveBeenCalledTimes(4);
    const larga = servir(tabla(7200));
    expect((await leerTodas(larga)).data).toEqual(tabla(7200));
    expect(larga).toHaveBeenCalledTimes(10);
  });

  it("la lectura que ya se sabe grande pide de a 3 desde el inicio: una sola vuelta hasta 3.000 filas", async () => {
    const { pagina, enVueloAlPedir } = servirContando(tabla(2927));
    expect((await leerTodas(pagina, LECTURA_GRANDE)).data).toEqual(tabla(2927));
    expect(enVueloAlPedir).toEqual([1, 2, 3]);
    const seis = servir(tabla(6130));
    expect((await leerTodas(seis, LECTURA_GRANDE)).data).toEqual(tabla(6130));
    expect(seis).toHaveBeenCalledTimes(9);
  });

  it("la que está por pasar de 1.000 pide de a 2: una vuelta hoy y una vuelta el día que pase", async () => {
    const hoy = servirContando(tabla(916));
    expect((await leerTodas(hoy.pagina, LECTURA_POR_CRECER)).data).toHaveLength(916);
    expect(hoy.enVueloAlPedir).toEqual([1, 2]);
    const manana = servirContando(tabla(1400));
    expect((await leerTodas(manana.pagina, LECTURA_POR_CRECER)).data).toEqual(tabla(1400));
    expect(manana.enVueloAlPedir).toEqual([1, 2]);
  });

  it("en serie (RPC que casi siempre cabe): una sola llamada si no llena la página, y sigue si la llena", async () => {
    const chica = servir(tabla(40));
    expect((await leerTodas(chica, { enParalelo: 1 })).data).toHaveLength(40);
    expect(chica).toHaveBeenCalledTimes(1);
    const grande = servir(tabla(2100));
    expect((await leerTodas(grande, { enParalelo: 1 })).data).toEqual(tabla(2100));
    expect(grande).toHaveBeenCalledTimes(3);
  });

  it("una página con error no entrega media lista", async () => {
    let llamada = 0;
    const res = await leerTodas(async () =>
      ++llamada === 1 ? { data: tabla(FILAS_POR_PAGINA), error: null } : { data: null, error: { message: "timeout" } },
    );
    expect(res).toEqual({ data: null, error: { message: "timeout" } });
  });
});
