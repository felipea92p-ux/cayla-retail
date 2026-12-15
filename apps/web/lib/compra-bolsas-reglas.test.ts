import { describe, expect, it } from "vitest";
import {
  apunteParaBase,
  camposBolsa,
  leerBolsas,
  leerPrendas,
  leerSticker,
  pendienteConElProveedor,
  problemaReparto,
  problemaSticker,
  repartoVigente,
  textoSticker,
  type ApunteBolsa,
} from "./compra-bolsas-reglas";

const COMPLETO: ApunteBolsa = {
  conFoto: true,
  marca: { id: "m1", nombre: "Kero", proveedorId: "p1", proveedorNombre: "Textiles Sol del Norte" },
  total: "360",
  prendas: "24",
  pago: { forma: "ahora", pagado: "360", medio: "yape" },
  tiendaIds: ["tru"],
  tipo: "boleta",
  sticker: "0412",
  reparto: {},
};
const PERSONA = { esPersona: true, listo: true, motivo: null };

describe("el sticker", () => {
  it("«0412» y «412» son el mismo número; se muestra con cuatro cifras", () => {
    expect(leerSticker("0412")).toBe(412);
    expect(leerSticker(" 412 ")).toBe(412);
    expect(textoSticker(412)).toBe("0412");
    expect(textoSticker(12345)).toBe("12345");
  });
  it("no acepta letras, cero ni más de seis cifras", () => {
    for (const t of ["", "A12", "0", "0000", "1234567", "4.5", "-3"]) expect(leerSticker(t)).toBeNull();
    expect(problemaSticker("")).toMatch(/Escribe el número del sticker/);
    expect(problemaSticker("abc")).toMatch(/hasta 6 cifras/);
    expect(problemaSticker("0412")).toBeNull();
  });
});

describe("las prendas", () => {
  it("un entero de 1 a 2000", () => {
    expect(leerPrendas("24")).toBe(24);
    for (const t of ["", "0", "2001", "2.5", "doce"]) expect(leerPrendas(t)).toBeNull();
  });
});

describe("lo pendiente con el proveedor (Felipe 2026-11-28)", () => {
  it("pagado todo, una parte, después y de más", () => {
    expect(pendienteConElProveedor("360", { forma: "ahora", pagado: "360", medio: "yape" }, "Kero")).toEqual({ texto: "Pagado completo a Kero", tono: "listo" });
    expect(pendienteConElProveedor("360", { forma: "ahora", pagado: "200", medio: "efectivo" }, "Kero")?.texto).toMatch(/Queda pendiente pagarle S\/\s160\.00 a Kero/);
    expect(pendienteConElProveedor("360", { forma: "despues", pagado: "", medio: null }, "Kero")?.texto).toMatch(/S\/\s360\.00/);
    expect(pendienteConElProveedor("360", { forma: "ahora", pagado: "400", medio: "yape" }, "Kero")?.tono).toBe("mas");
  });
  it("sin total o sin lo pagado no dice nada todavía", () => {
    expect(pendienteConElProveedor("", { forma: "despues", pagado: "", medio: null }, "Kero")).toBeNull();
    expect(pendienteConElProveedor("360", { forma: "ahora", pagado: "", medio: null }, "Kero")).toBeNull();
  });
});

describe("la guía de foco (ADR-0284)", () => {
  it("con todo lleno no falta nada requerido", () => {
    expect(camposBolsa(COMPLETO, PERSONA).filter((c) => c.requerido && !c.hecho)).toEqual([]);
  });
  it("pagar después no pide cuánto ni cómo", () => {
    const ids = camposBolsa({ ...COMPLETO, pago: { forma: "despues", pagado: "", medio: null } }, PERSONA).map((c) => c.id);
    expect(ids).not.toContain("pagado");
    expect(ids).not.toContain("medio");
  });
  it("pagar ahora pide cómo; la foto conviene pero no bloquea", () => {
    const campos = camposBolsa({ ...COMPLETO, conFoto: false, pago: { forma: "ahora", pagado: "200", medio: null } }, PERSONA);
    expect(campos.find((c) => c.id === "medio")).toMatchObject({ requerido: true, hecho: false });
    expect(campos.find((c) => c.id === "foto")).toMatchObject({ requerido: false, sugerido: true, hecho: false });
  });
  it("sigue el orden de la pantalla y, desde una terminal, pide quién compró", () => {
    expect(camposBolsa(COMPLETO, { esPersona: false, listo: false, motivo: null }).map((c) => c.id)).toEqual([
      "foto", "marca", "total", "prendas", "pagado", "medio", "tienda", "tipo", "sticker", "responsable",
    ]);
  });
});

describe("lo que va a la base", () => {
  it("una bolsa con todo el total; pagado después va en cero y sin medio", () => {
    expect(apunteParaBase(COMPLETO)).toEqual({
      p_proveedor_id: "p1", p_marca_id: "m1", p_tipo: "boleta", p_monto: 360, p_pagado: 360, p_medio: "yape",
      p_bolsas: [{ destino_id: "tru", prendas: 24, monto: 360, sticker: 412 }],
    });
    const despues = apunteParaBase({ ...COMPLETO, pago: { forma: "despues", pagado: "", medio: "yape" } });
    expect(despues.p_pagado).toBe(0);
    expect(despues.p_medio).toBeNull();
  });
});

describe("el día de la compra", () => {
  const de = (valor: string | null) => ({ ...COMPLETO, fecha: { valor, hoy: "2026-12-14" } });

  it("sin preguntarlo no entra a la guía; preguntado, va después de las prendas y ya viene hecho con hoy", () => {
    expect(camposBolsa(COMPLETO, PERSONA).map((c) => c.id)).not.toContain("fecha");
    const ids = camposBolsa(de(null), PERSONA).map((c) => c.id);
    expect(ids[ids.indexOf("prendas") + 1]).toBe("fecha");
    expect(camposBolsa(de(null), PERSONA).find((c) => c.id === "fecha")).toMatchObject({ requerido: true, hecho: true });
    expect(camposBolsa(de("2026-12-15"), PERSONA).find((c) => c.id === "fecha")?.hecho).toBe(false);
  });

  it("viaja a la base solo si es otro día que hoy", () => {
    expect(apunteParaBase(de(null))).not.toHaveProperty("p_fecha");
    expect(apunteParaBase(de("2026-12-14"))).not.toHaveProperty("p_fecha");
    expect(apunteParaBase(de("2026-11-28")).p_fecha).toBe("2026-11-28");
  });
});

describe("las bolsas que manda la base", () => {
  it("se leen limpias y lo que no se entiende queda fuera", () => {
    expect(
      leerBolsas([
        { id: "b1", tienda: "Tienda Trujillo", sticker: 412, prendas: 24, monto: "360.00", marca: "Kero", envio: null },
        { id: "b2", tienda: "Tienda Lima" },
        "basura",
      ]),
    ).toEqual([{ id: "b1", tienda: "Tienda Trujillo", sticker: 412, prendas: 24, monto: 360, marca: "Kero", envio: null }]);
    expect(leerBolsas(null)).toEqual([]);
  });
});

describe("repartir entre tiendas (Felipe 2026-11-28)", () => {
  it("las prendas se reparten parejas y el monto sigue a las prendas, sumando el ticket", () => {
    expect(repartoVigente(["tru", "aqp"], "24", "360", {})).toEqual({
      tru: { prendas: "12", monto: "180.00", sticker: "" },
      aqp: { prendas: "12", monto: "180.00", sticker: "" },
    });
    // Tres tiendas: la primera se lleva la prenda que sobra; la última, el céntimo.
    const tres = repartoVigente(["a", "b", "c"], "25", "100", {});
    expect([tres.a.prendas, tres.b.prendas, tres.c.prendas]).toEqual(["9", "8", "8"]);
    expect([tres.a.monto, tres.b.monto, tres.c.monto]).toEqual(["36.00", "32.00", "32.00"]);
  });
  it("lo que la persona escribe manda; el resto se reparte con lo que queda", () => {
    const f = repartoVigente(["tru", "aqp"], "24", "360", { tru: { monto: "120" } });
    expect(f.tru.monto).toBe("120");
    expect(f.aqp.monto).toBe("240.00");
  });
  it("sin el total o sin las prendas, el monto no se inventa", () => {
    expect(repartoVigente(["tru", "aqp"], "24", "", {}).tru.monto).toBe("");
    expect(repartoVigente(["tru", "aqp"], "", "360", {}).tru).toEqual({ prendas: "", monto: "", sticker: "" });
  });
  it("dice qué falta: cada bolsa completa, stickers distintos y la suma del ticket", () => {
    const ids = ["tru", "aqp"];
    const ok = { tru: { prendas: "12", monto: "120", sticker: "419" }, aqp: { prendas: "12", monto: "240", sticker: "420" } };
    expect(problemaReparto(ids, "24", "360", ok)).toBeNull();
    expect(problemaReparto(ids, "24", "360", { ...ok, aqp: { ...ok.aqp, sticker: "" } })).toMatch(/sticker de cada bolsa/);
    expect(problemaReparto(ids, "24", "360", { ...ok, aqp: { ...ok.aqp, sticker: "0419" } })).toMatch(/0419 está dos veces/);
    expect(problemaReparto(ids, "24", "360", { ...ok, aqp: { ...ok.aqp, prendas: "10" } })).toMatch(/suman 22 prendas y el ticket dice 24/);
    expect(problemaReparto(ids, "24", "360", { ...ok, aqp: { ...ok.aqp, monto: "200" } })).toMatch(/suman S\/\s320\.00 y el ticket dice S\/\s360\.00/);
  });
  it("una bolsa con prendas nunca cuesta S/ 0: la tienda recibiría prendas sin costo (caos semilla 721, Felipe 2026-11-28)", () => {
    const ids = ["tru", "lim"];
    const gratis = { tru: { prendas: "12", monto: "360", sticker: "419" }, lim: { prendas: "12", monto: "0", sticker: "420" } };
    expect(problemaReparto(ids, "24", "360", gratis)).toMatch(/S\/\s0/);
    expect(problemaReparto(ids, "24", "360", { ...gratis, lim: { ...gratis.lim, monto: "0.00" } })).toMatch(/S\/\s0/);
  });
  it("con varias tiendas la guía pide el reparto en vez de un sticker, y la base recibe una bolsa por tienda", () => {
    const v = { ...COMPLETO, tiendaIds: ["tru", "aqp"], sticker: "", reparto: { tru: { monto: "120", sticker: "419" }, aqp: { sticker: "420" } } };
    const ids = camposBolsa(v, PERSONA).map((c) => c.id);
    expect(ids).toContain("reparto");
    expect(ids).not.toContain("sticker");
    expect(camposBolsa(v, PERSONA).filter((c) => c.requerido && !c.hecho)).toEqual([]);
    expect(apunteParaBase(v).p_bolsas).toEqual([
      { destino_id: "tru", prendas: 12, monto: 120, sticker: 419 },
      { destino_id: "aqp", prendas: 12, monto: 240, sticker: 420 },
    ]);
  });
});
