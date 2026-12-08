import { describe, expect, it } from "vitest";
import { cambiosDelAparato, estadoDeLaFoto, fotoGuardadaVieja, fotoParaCrear, fotoQueVuelve, paraGuardar, pideSinFondo, sinFondoAlLlegar, vistaDeLaFoto, type FotoDelModelo } from "./recepcion-foto-reglas";

const base: FotoDelModelo<string, string> = { archivo: "foto.jpg", vista: "blob:real", sinFondo: false };
const conIA: FotoDelModelo<string, string> = { ...base, sinFondo: true, ia: { png: "png", vista: "blob:ia" } };

describe("la foto de un modelo al contar", () => {
  it("se ve la sin fondo solo si se eligió y ya llegó", () => {
    expect(vistaDeLaFoto(null)).toBeNull();
    expect(vistaDeLaFoto(base)).toBe("blob:real");
    expect(vistaDeLaFoto({ ...base, sinFondo: true })).toBe("blob:real");
    expect(vistaDeLaFoto(conIA)).toBe("blob:ia");
    // «Mantener la original»: apagar no borra la sin fondo, solo deja de mostrarla.
    expect(vistaDeLaFoto({ ...conIA, sinFondo: false })).toBe("blob:real");
  });

  it("la franja dice qué está en camino; lo que llega del celular manda", () => {
    expect(estadoDeLaFoto(false, null)).toBeNull();
    expect(estadoDeLaFoto(true, null)).toBe("cargando");
    expect(estadoDeLaFoto(true, { sinFondo: true, quitandoFondo: true })).toBe("cargando");
    expect(estadoDeLaFoto(false, { sinFondo: true, quitandoFondo: true })).toBe("quitando-fondo");
    // Apagado a mitad: el pedido sigue (ya se pagó), pero se ve la original y no se dice que se está quitando.
    expect(estadoDeLaFoto(false, { sinFondo: false, quitandoFondo: true })).toBeNull();
  });

  it("pide la sin fondo una sola vez, y solo si la cuenta puede", () => {
    expect(pideSinFondo(null, true)).toBe(false);
    expect(pideSinFondo({ ...base, sinFondo: true }, false)).toBe(false);
    expect(pideSinFondo({ ...base, sinFondo: true }, true)).toBe(true);
    expect(pideSinFondo({ ...base, sinFondo: true, quitandoFondo: true }, true)).toBe(false);
    expect(pideSinFondo(conIA, true)).toBe(false);
    expect(pideSinFondo(base, true)).toBe(false);
  });

  it("a «Crear la prenda» pasa la foto y, si existe, su sin fondo con lo elegido", () => {
    expect(fotoParaCrear(null)).toEqual([]);
    expect(fotoParaCrear(base)).toEqual([{ archivo: "foto.jpg" }]);
    expect(fotoParaCrear(conIA)).toEqual([{ archivo: "foto.jpg", ia: { png: "png", usar: true } }]);
    expect(fotoParaCrear({ ...conIA, sinFondo: false })).toEqual([{ archivo: "foto.jpg", ia: { png: "png", usar: false } }]);
  });

  it("la sin fondo que todavía se prepara pasa como el mismo pedido: no se paga otra", () => {
    const enCamino = Promise.resolve<string | null>("png");
    const quitando = { ...base, sinFondo: true, quitandoFondo: true };
    expect(fotoParaCrear(quitando, enCamino)).toEqual([{ archivo: "foto.jpg", iaEnCamino: enCamino }]);
    // Sin pedido en camino (o ya respondido), va la foto sola.
    expect(fotoParaCrear(quitando, null)).toEqual([{ archivo: "foto.jpg" }]);
    expect(fotoParaCrear(base, enCamino)).toEqual([{ archivo: "foto.jpg" }]);
    // La que ya llegó manda sobre el pedido.
    expect(fotoParaCrear(conIA, enCamino)).toEqual([{ archivo: "foto.jpg", ia: { png: "png", usar: true } }]);
  });

  it("«Quitar fondo» del primer paso arranca como llegó de Contar", () => {
    expect(sinFondoAlLlegar({})).toBe(false);
    expect(sinFondoAlLlegar({ ia: { png: "png", usar: true } })).toBe(true);
    expect(sinFondoAlLlegar({ ia: { png: "png", usar: false } })).toBe(false);
    expect(sinFondoAlLlegar({ iaEnCamino: Promise.resolve(null) })).toBe(true);
  });
});

describe("la foto que vuelve de «Crear la prenda» a Contar", () => {
  it("solo si Contar todavía tiene la que se reemplaza", () => {
    expect(fotoQueVuelve(null, { archivo: "otra.jpg" }, "foto.jpg")).toBeNull();
    // Se tomó otra foto en Contar mientras la IA de la hoja trabajaba: lo que llega tarde no la pisa.
    expect(fotoQueVuelve({ archivo: "nueva.jpg" }, { archivo: "foto.jpg", ia: { png: "png", usar: true } }, "foto.jpg")).toBeNull();
  });

  it("una foto cambiada entra sin fondo hasta que llegue su versión sin fondo", () => {
    expect(fotoQueVuelve({ archivo: "foto.jpg" }, { archivo: "otra.jpg" }, "foto.jpg")).toEqual({ mismaFoto: false, mismaIA: false, sinFondo: false });
  });

  it("la misma foto solo vuelve con su sin fondo, y dice si es la que ya tenía", () => {
    expect(fotoQueVuelve({ archivo: "foto.jpg" }, { archivo: "foto.jpg" }, "foto.jpg")).toBeNull();
    expect(fotoQueVuelve({ archivo: "foto.jpg" }, { archivo: "foto.jpg", ia: { png: "png", usar: true } }, "foto.jpg")).toEqual({ mismaFoto: true, mismaIA: false, sinFondo: true });
    expect(fotoQueVuelve({ archivo: "foto.jpg", ia: { png: "png", vista: "blob:ia" } }, { archivo: "foto.jpg", ia: { png: "png", usar: false } }, "foto.jpg")).toEqual({ mismaFoto: true, mismaIA: true, sinFondo: false });
  });
});

describe("la foto contada, guardada en el aparato hasta crear la prenda", () => {
  it("guarda la sin fondo solo si ya llegó; la que se preparaba vuelve apagada", () => {
    expect(paraGuardar(base)).toEqual({ archivo: "foto.jpg", ia: null, sinFondo: false });
    expect(paraGuardar(conIA)).toEqual({ archivo: "foto.jpg", ia: "png", sinFondo: true });
    expect(paraGuardar({ ...base, sinFondo: true })).toEqual({ archivo: "foto.jpg", ia: null, sinFondo: false });
  });

  it("guarda lo nuevo o distinto y suelta lo que se quitó", () => {
    const guardadas = new Map([["a", paraGuardar(base)], ["b", paraGuardar(base)]]);
    const ahora = new Map([
      ["a", base],
      ["c", conIA],
    ]);
    expect(cambiosDelAparato(guardadas, ahora, new Set())).toEqual({ guardar: ["c"], soltar: ["b"] });
    // Lo mismo dos veces no escribe nada.
    expect(cambiosDelAparato(new Map([["a", paraGuardar(base)]]), new Map([["a", { ...base, quitandoFondo: true }]]), new Set())).toEqual({ guardar: [], soltar: [] });
  });

  it("vuelve a guardar si llegó la sin fondo o se cambió lo elegido", () => {
    const guardadas = new Map([["a", paraGuardar(conIA)]]);
    expect(cambiosDelAparato(guardadas, new Map([["a", { ...conIA, sinFondo: false }]]), new Set()).guardar).toEqual(["a"]);
    expect(cambiosDelAparato(new Map([["a", paraGuardar(base)]]), new Map([["a", conIA]]), new Set()).guardar).toEqual(["a"]);
  });

  it("la que ya es de su prenda se suelta y no se vuelve a guardar", () => {
    const guardadas = new Map([["a", paraGuardar(base)]]);
    expect(cambiosDelAparato(guardadas, new Map([["a", base]]), new Set(["a"]))).toEqual({ guardar: [], soltar: ["a"] });
    expect(cambiosDelAparato(new Map(), new Map([["p", base]]), new Set(["p"]))).toEqual({ guardar: [], soltar: [] });
  });

  it("se borra la que nadie tocó en 14 días", () => {
    const dia = 24 * 60 * 60 * 1000;
    expect(fotoGuardadaVieja({ en: 0 }, 13 * dia)).toBe(false);
    expect(fotoGuardadaVieja({ en: 0 }, 15 * dia)).toBe(true);
  });
});
