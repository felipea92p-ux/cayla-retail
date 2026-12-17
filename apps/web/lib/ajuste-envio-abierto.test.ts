import { describe, it, expect } from "vitest";
import { avisoDeEnvioAbierto, enviosAbiertosDesdeJson, SIN_ENVIOS_ABIERTOS, type EnviosAbiertos } from "./ajuste-envio-abierto";

const linea = (varianteId: string, delta: number) => ({ variante: { varianteId }, delta });
const fila = (varianteId: string, n: number, seDeshace = true) => ({ varianteId, despachoId: `d${n}`, envio: `ENV-0000${n}`, seDeshace });
const abiertos = (envios: EnviosAbiertos["envios"], abreRecibir = true): EnviosAbiertos => ({ abreRecibir, envios });

describe("avisoDeEnvioAbierto", () => {
  it("al restar una prenda de un envío abierto, dice por cuál entró, dónde se corrige y enlaza ese envío", () => {
    expect(avisoDeEnvioAbierto([linea("s", -2)], abiertos([fila("s", 49)]))).toEqual({
      titulo: "Entró por ENV-000049",
      texto: "Corrígelo en Recibir.",
      enlaces: [{ href: "/recibir/envio/d49", texto: "Ver el envío" }],
    });
  });

  it("sumar no avisa", () => {
    expect(avisoDeEnvioAbierto([linea("s", 2)], abiertos([fila("s", 49)]))).toBeNull();
  });

  it("restar una prenda que no entró por ningún envío abierto no avisa", () => {
    expect(avisoDeEnvioAbierto([linea("m", -1)], abiertos([fila("s", 49)]))).toBeNull();
  });

  it("sin nada escrito, o sin lectura todavía, no avisa", () => {
    expect(avisoDeEnvioAbierto([], abiertos([fila("s", 49)]))).toBeNull();
    expect(avisoDeEnvioAbierto([linea("s", -1)], SIN_ENVIOS_ABIERTOS)).toBeNull();
  });

  it("solo cuentan las prendas que se restan, no las que se suman", () => {
    expect(avisoDeEnvioAbierto([linea("s", 3), linea("m", -1)], abiertos([fila("s", 49)]))).toBeNull();
  });

  it("dos tallas del mismo envío lo nombran una sola vez", () => {
    const a = avisoDeEnvioAbierto([linea("s", -1), linea("m", -1)], abiertos([fila("s", 49), fila("m", 49)]));
    expect(a?.titulo).toBe("Entró por ENV-000049");
    expect(a?.enlaces).toHaveLength(1);
  });

  it("de dos envíos, los nombra en orden y enlaza cada uno", () => {
    const a = avisoDeEnvioAbierto([linea("s", -1)], abiertos([fila("s", 49), fila("s", 38)]));
    expect(a).toEqual({
      titulo: "Entró por ENV-000038 y ENV-000049",
      texto: "Corrígelo en Recibir.",
      enlaces: [
        { href: "/recibir/envio/d38", texto: "Ver ENV-000038" },
        { href: "/recibir/envio/d49", texto: "Ver ENV-000049" },
      ],
    });
  });

  it("si Recibir ya no puede deshacerla (bajó o se vendió), no manda allá: dice que el envío la seguirá contando", () => {
    expect(avisoDeEnvioAbierto([linea("s", -1)], abiertos([fila("s", 49, false)]))?.texto).toBe("El envío lo seguirá contando.");
    expect(avisoDeEnvioAbierto([linea("s", -1)], abiertos([fila("s", 38, false), fila("s", 49, false)]))?.texto).toBe("Los envíos lo seguirán contando.");
  });

  it("si alguna de sus tandas todavía se deshace, manda a Recibir", () => {
    expect(avisoDeEnvioAbierto([linea("s", -1)], abiertos([fila("s", 38, false), fila("s", 49, true)]))?.texto).toBe("Corrígelo en Recibir.");
  });

  it("la decisión de «se deshace» mira solo las prendas que restas", () => {
    const a = avisoDeEnvioAbierto([linea("s", -1)], abiertos([fila("s", 49, false), fila("m", 49, true)]));
    expect(a?.texto).toBe("El envío lo seguirá contando.");
  });

  it("sin el módulo Recibir avisa igual, sin enlace", () => {
    const a = avisoDeEnvioAbierto([linea("s", -1)], abiertos([fila("s", 49)], false));
    expect(a?.titulo).toBe("Entró por ENV-000049");
    expect(a?.enlaces).toEqual([]);
  });
});

describe("enviosAbiertosDesdeJson", () => {
  it("lee lo que responde la base", () => {
    expect(
      enviosAbiertosDesdeJson({ abre_recibir: true, envios: [{ variante_id: "s", despacho_id: "d49", envio: "ENV-000049", se_deshace: false }] })
    ).toEqual({ abreRecibir: true, envios: [{ varianteId: "s", despachoId: "d49", envio: "ENV-000049", seDeshace: false }] });
  });

  it("lo que no entiende no lo inventa: sin respuesta no hay aviso", () => {
    expect(enviosAbiertosDesdeJson(null)).toEqual(SIN_ENVIOS_ABIERTOS);
    expect(enviosAbiertosDesdeJson([])).toEqual(SIN_ENVIOS_ABIERTOS);
    expect(enviosAbiertosDesdeJson({ abre_recibir: true, envios: [null, { variante_id: "s" }] })).toEqual({ abreRecibir: true, envios: [] });
  });
});
