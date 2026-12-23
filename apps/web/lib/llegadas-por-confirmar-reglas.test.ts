import { describe, expect, it } from "vitest";
import { camposDeLaHoja, claveDeLlegada, comoSeLlaman, dondeLlego, leerLlegadasPorConfirmar, queLlego, tituloDelAviso, yaQuedoAsi } from "./llegadas-por-confirmar-reglas";

const cruda = {
  despacho_id: "d1",
  numero: "ENV-000040",
  sede: "Tienda Trujillo",
  cerrado_en: "2026-12-23T02:10:00+00:00",
  marca: null,
  prendas: 4,
  categorias: ["Blusas"],
  modelos: ["Blusa Olas"],
};

describe("lo que llegó y sigue sin proveedor (ADR-0752)", () => {
  it("lee lo que manda la base; el día es el de Lima; lo que no es una lista no se confunde con «no falta nada»", () => {
    const [l] = leerLlegadasPorConfirmar([cruda, { despacho_id: "x", prendas: 0 }, null])!;
    expect(l).toMatchObject({ despachoId: "d1", marca: null, prendas: 4, dia: "2026-12-22" });
    expect(leerLlegadasPorConfirmar([cruda, { despacho_id: "x", prendas: 0 }, null])).toHaveLength(1);
    expect(leerLlegadasPorConfirmar(null)).toBeNull();
    expect(leerLlegadasPorConfirmar([])).toEqual([]);
  });
  it("lo dice en frases, en singular y en plural, con marca y sin ella", () => {
    const [a, b] = leerLlegadasPorConfirmar([cruda, { ...cruda, prendas: 1, marca: { id: "m", nombre: "Mias" } }])!;
    expect(tituloDelAviso([a, b])).toBe("Falta decir de quién llegaron 5 prendas");
    expect(tituloDelAviso([b])).toBe("Falta decir de quién llegó 1 prenda");
    expect([queLlego(a), queLlego(b)]).toEqual(["4 prendas sin marca", "1 prenda de Mias"]);
    expect(dondeLlego(a)).toBe("Tienda Trujillo, el 22/12 (ENV-000040)");
    expect(claveDeLlegada(a)).not.toBe(claveDeLlegada(b));
  });
  it("nombra hasta cuatro modelos y cuenta los demás; sin modelos todavía, dice la categoría", () => {
    const [l] = leerLlegadasPorConfirmar([{ ...cruda, modelos: ["A", "B", "C", "D", "E", "F"] }])!;
    expect(comoSeLlaman(l)).toBe("A, B, C, D y 2 más");
    expect(comoSeLlaman({ ...l, modelos: [] })).toBe("Blusas");
  });
  it("la hoja pide al menos una y quién lo dice, no todas", () => {
    expect(camposDeLaHoja({ elegidas: 0, responsable: true }).map((c) => c.hecho)).toEqual([false, true]);
    expect(camposDeLaHoja({ elegidas: 1, responsable: true }).every((c) => c.hecho)).toBe(true);
  });
  it("volver a guardar lo que ya quedó no es un error; lo demás sí", () => {
    expect([yaQuedoAsi({ hint: "proveedor_igual" }), yaQuedoAsi({ hint: "proveedor_con_factura" }), yaQuedoAsi(null)]).toEqual([true, false, false]);
  });
});
