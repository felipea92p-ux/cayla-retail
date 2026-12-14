import { describe, expect, it } from "vitest";
import { redondear2 } from "./comprobantes-produccion-reglas";
import { costoQueCuadra, precioRaro, repartirLoPagado, separarIgv, type LineaComprada } from "./compra-pagada-reglas";

const centimos = (n: number) => Math.round(n * 100);
const suma = (ns: number[]) => ns.reduce((s, n) => s + centimos(n), 0) / 100;

// El caso real del Taller (2026-11): lino en cuatro colores, S/ 4,319 pagados por Yape.
const LINO: LineaComprada[] = [
  { clave: "crudo", cantidad: 54 },
  { clave: "perla", cantidad: 75 },
  { clave: "chocolate", cantidad: 74 },
  { clave: "arena", cantidad: 75 },
];

describe("separarIgv: lo pagado, partido en costo e IGV", () => {
  it("con factura, el costo es lo pagado entre 1.18 y el resto es IGV: nunca se pierde un céntimo", () => {
    const { costo, igv, porRevisar } = separarIgv(4319, "si");
    expect(costo).toBe(3660.17);
    expect(igv).toBe(658.83);
    expect(centimos(costo) + centimos(igv)).toBe(431900);
    expect(porRevisar).toBe(false);
  });

  it("sin factura, todo lo pagado es costo", () => {
    expect(separarIgv(4319, "no")).toEqual({ costo: 4319, igv: 0, porRevisar: false });
  });

  it("con «no sé», cuenta como costo entero y la compra queda por revisar", () => {
    expect(separarIgv(60, "no_se")).toEqual({ costo: 60, igv: 0, porRevisar: true });
  });

  it("costo + IGV es lo pagado para cualquier monto con céntimos", () => {
    for (let c = 1; c <= 250000; c += 97) {
      const { costo, igv } = separarIgv(c / 100, "si");
      expect(centimos(costo) + centimos(igv)).toBe(c);
    }
  });
});

describe("repartirLoPagado: la suma de las partes es lo pagado", () => {
  it("el lino real: S/ 4,319 entre 54, 75, 74 y 75 m suman S/ 4,319.00 y dan S/ 15.54 el metro", () => {
    const r = repartirLoPagado(LINO, 4319);
    if (!r.ok) throw new Error(r.problema);
    expect(suma(r.partes.map((p) => p.importe))).toBe(4319);
    expect(r.partes.map((p) => p.importe)).toEqual([838.94, 1165.2, 1149.66, 1165.2]);
    for (const p of r.partes) expect(p.costoUnitario).toBeCloseTo(15.536, 2);
    expect(r.cuadra).toBe(true);
  });

  it("dos colores con los mismos metros reciben lo mismo, salvo el céntimo suelto, que va al primero de la hoja", () => {
    const r = repartirLoPagado([{ clave: "a", cantidad: 10 }, { clave: "b", cantidad: 10 }, { clave: "c", cantidad: 10 }], 100);
    if (!r.ok) throw new Error(r.problema);
    expect(r.partes.map((p) => p.importe)).toEqual([33.34, 33.33, 33.33]);
  });

  it("un color que costó distinto conserva lo suyo y los demás se reparten lo que queda", () => {
    // El crudo fue más barato: 54 m a S/ 8 = S/ 432. Los otros tres se reparten S/ 3,887.
    const r = repartirLoPagado([{ ...LINO[0]!, importePropio: 432 }, ...LINO.slice(1)], 4319);
    if (!r.ok) throw new Error(r.problema);
    expect(r.partes[0]!.importe).toBe(432);
    expect(r.partes[0]!.costoUnitario).toBe(8);
    expect(suma(r.partes.map((p) => p.importe))).toBe(4319);
  });

  it("la base redondea cada parte de vuelta a su importe: lo que se manda cuadra con lo pagado", () => {
    const r = repartirLoPagado(LINO, 4319);
    if (!r.ok) throw new Error(r.problema);
    const comoLaBase = r.partes.map((p, i) => redondear2(LINO[i]!.cantidad * p.costoUnitario));
    expect(suma(comoLaBase)).toBe(4319);
  });

  it("cuadra para cualquier total cuando ninguna línea pasa de 100 unidades", () => {
    const lineas: LineaComprada[] = [{ clave: "a", cantidad: 53.3 }, { clave: "b", cantidad: 51.25 }, { clave: "c", cantidad: 99.999 }, { clave: "d", cantidad: 7 }];
    for (let c = 500; c <= 900000; c += 1237) {
      const r = repartirLoPagado(lineas, c / 100);
      if (!r.ok) throw new Error(`${c}: ${r.problema}`);
      expect(r.partes.reduce((s, p) => s + centimos(p.importe), 0)).toBe(c);
      expect(r.cuadra).toBe(true);
    }
  });

  it("dice qué falta en vez de inventar un número", () => {
    expect(repartirLoPagado([], 100)).toEqual({ ok: false, problema: "sin_lineas" });
    expect(repartirLoPagado([{ clave: "a", cantidad: 0 }], 100)).toEqual({ ok: false, problema: "cantidad_invalida" });
    expect(repartirLoPagado(LINO, 0)).toEqual({ ok: false, problema: "sin_monto" });
    expect(repartirLoPagado([{ clave: "a", cantidad: 5, importePropio: 120 }, { clave: "b", cantidad: 5 }], 100)).toEqual({ ok: false, problema: "lo_propio_pasa_del_total" });
    expect(repartirLoPagado([{ clave: "a", cantidad: 5, importePropio: 40 }], 100)).toEqual({ ok: false, problema: "sobra_sin_donde_ponerlo" });
  });

  it("un total tan chico que a un color le tocaría S/ 0.00 no se reparte", () => {
    expect(repartirLoPagado([{ clave: "a", cantidad: 1000 }, { clave: "b", cantidad: 0.001 }], 0.05)).toEqual({ ok: false, problema: "sin_monto" });
  });
});

describe("costoQueCuadra: el costo por unidad que la base redondea al importe", () => {
  it("75 m por S/ 1,165.20: el cociente a secas ya cuadra", () => {
    expect(costoQueCuadra(75, 1165.2)).toEqual({ costoUnitario: 15.536, importeEnLaBase: 1165.2 });
  });

  it("busca al lado cuando el cociente redondeado se pasa por un céntimo", () => {
    // 99.999 × round(100.01 / 99.999, 4) puede caer a un céntimo del importe: se corre 0.0001 hasta cuadrar.
    for (let c = 1000; c <= 200000; c += 311) {
      const { costoUnitario, importeEnLaBase } = costoQueCuadra(99.999, c / 100);
      expect(importeEnLaBase).toBe(c / 100);
      expect(redondear2(99.999 * costoUnitario)).toBe(c / 100);
    }
  });

  it("con más de 100 unidades puede no existir: devuelve el más cercano y lo dice", () => {
    let alguno = false;
    for (let c = 100000; c <= 100400; c += 1) {
      const { importeEnLaBase } = costoQueCuadra(278, c / 100);
      expect(Math.abs(centimos(importeEnLaBase) - c)).toBeLessThanOrEqual(2);
      if (importeEnLaBase !== c / 100) alguno = true;
    }
    expect(alguno).toBe(true);
  });
});

describe("precioRaro: avisa, no frena", () => {
  it("menos de S/ 1 el metro casi seguro es un error (hay una tela en producción a S/ 0.34)", () => {
    expect(precioRaro(0.34)).toBe("muy_bajo");
  });

  it("el total escrito donde iba el precio se nota contra el último ingreso", () => {
    expect(precioRaro(4319, 13)).toBe("muy_distinto_del_ultimo");
    expect(precioRaro(2, 13)).toBe("muy_distinto_del_ultimo");
  });

  it("un precio normal, con o sin historia, no avisa", () => {
    expect(precioRaro(15.54, 13)).toBeNull();
    expect(precioRaro(15.54)).toBeNull();
    expect(precioRaro(15.54, 0)).toBeNull();
  });
});
