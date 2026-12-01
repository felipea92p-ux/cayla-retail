import { describe, expect, it } from "vitest";
import { informeDeGanancias, lecturaDeGanancias, notaDelContador, partesDeGanancias } from "./estados-ganancias";
import { solesCentimos, soles as solesEntero } from "./flujo-caja-reglas";
import { periodoDe } from "./estados-periodo";
import { resultadoConSaldo, saldoDelMes, saldoQueCubre } from "./saldo-favor-ganancias-reglas";
import type { FilaER } from "./resultados-reglas";

// ADR-0729: lo que paga el saldo a favor de IGV va DEBAJO del resultado del contador, que no cambia.

const fila = (o: Partial<FilaER> = {}): FilaER =>
  ({
    ubicacionId: null, unidad: "consolidado", nombre: "CAYLA", orden: 0, ventas: 108397.56, costo: 73420.4, fletes: 0, mermas: 0, margen: 34977.16, planilla: 43887.39,
    depreciacion: 0, gastos: 20662.83, resultado: -29573.06, igvVentas: 19724.8, igvCobrado: 19724.8, claureSinIgv: 1182.92, detalleGastos: [], detalleMermas: [], sinCosto: 0,
    mermasSinCosto: 0, descuadres: 0, planillaVisible: true, planillaNota: null, planillaEstimada: 0, planillaAlCierre: 0, planillaPersonas: 0, planillaPorSede: [], ...o,
  }) as FilaER;

const NOV = periodoDe("2026-11-01", "2026-11-30", "2026-12-05");

describe("saldoQueCubre", () => {
  it("es lo que bajó el saldo en el mes, como dice Impuestos", () => {
    expect(saldoQueCubre({ saldoAnterior: 41878, saldoAFavor: 22153.2 }, 19724.8)).toEqual({ usado: 19724.8, queda: 22153.2 });
  });
  it("nunca paga más que el IGV de las ventas (Impuestos cuenta por comprobantes)", () => {
    expect(saldoQueCubre({ saldoAnterior: 41878, saldoAFavor: 22000 }, 19724.8)?.usado).toBe(19724.8);
  });
  it("con el saldo acabado a mitad de mes, paga solo lo que quedaba", () => {
    expect(saldoQueCubre({ saldoAnterior: 5000, saldoAFavor: 0 }, 19724.8)).toEqual({ usado: 5000, queda: 0 });
  });
  it("sin mes leído, sin saldo o sin IGV, no hay línea", () => {
    expect(saldoQueCubre(null, 19724.8)).toBeNull();
    expect(saldoQueCubre({ saldoAnterior: 0, saldoAFavor: 0 }, 19724.8)).toBeNull();
    expect(saldoQueCubre({ saldoAnterior: 100, saldoAFavor: 300 }, 19724.8)).toBeNull();
    expect(saldoQueCubre({ saldoAnterior: 41878, saldoAFavor: 22000 }, undefined)).toBeNull();
    expect(saldoQueCubre({ saldoAnterior: 41878, saldoAFavor: 22000 }, 0)).toBeNull();
  });
  it("el resultado de la caja es el del libro más lo que pagó el saldo, al céntimo", () => {
    expect(resultadoConSaldo(-29573.06, { usado: 19724.8, queda: 0 })).toBe(-9848.26);
  });
});

describe("Ganancias con saldo a favor", () => {
  const saldo = { usado: 19724.8, queda: 22153.2 };
  const informe = (s = saldo as typeof saldo | null) =>
    informeDeGanancias({ fila: fila(), partes: partesDeGanancias({ fila: fila(), ppto: [], datos: [fila()], veCadaSede: false, comparadas: [{ etiqueta: "Oct", fila: fila() }], etiquetaActual: "Nov", periodo: NOV }), comparadas: [{ etiqueta: "Oct", fila: fila() }], etiquetaActual: "Nov", saldo: s });

  it("el resultado del contador no cambia y debajo van las dos filas, solo en la columna de ahora", () => {
    const filas = informe().filas;
    const i = filas.findIndex((f) => f.clave === "resultado");
    expect(filas[i]!.valores).toEqual([-29573.06, -29573.06]);
    expect(filas[i + 1]).toMatchObject({ clave: "saldo_favor", valores: [null, 19724.8] });
    expect(filas[i + 2]).toMatchObject({ clave: "caja", nombre: "En la caja, faltó", valores: [null, -9848.26], tono: "mal" });
  });
  it("sin saldo no se dibujan", () => {
    expect(informe(null).filas.some((f) => f.clave === "saldo_favor" || f.clave === "caja")).toBe(false);
  });
  it("la cifra grande es la de la caja y la nota dice la del contador", () => {
    const l = lecturaDeGanancias(fila(), null, NOV, undefined, saldo);
    expect(l.valor).toBe(-9848.26);
    expect(l.mal).toBe(true);
    expect(l.frase.startsWith("En la caja, perdiste en noviembre")).toBe(true);
    expect(l.frase).toContain(`faltaron ${solesEntero(9)}`);
    expect(l.nota?.startsWith(notaDelContador(-29573.06, saldo))).toBe(true);
    expect(notaDelContador(-29573.06, saldo)).toBe(`Para el contador perdiste ${solesCentimos(29573.06)}: tu saldo a favor paga ${solesCentimos(19724.8)} de IGV.`);
  });
  it("con lo que pagó el saldo, puede ganar en la caja", () => {
    const l = lecturaDeGanancias(fila({ resultado: -1000 }), null, NOV, undefined, saldo);
    expect(l.valor).toBe(18724.8);
    expect(l.frase.startsWith("En la caja, ganaste")).toBe(true);
  });
  it("el chip compara caja contra caja; sin saldo el mes de antes, su caja es su libro", () => {
    const antes = fila({ resultado: -20000 });
    expect(lecturaDeGanancias(fila(), antes, NOV, undefined, saldo, { usado: 15000, queda: 0 }).chip?.texto).toContain(`${solesCentimos(4848.26)} menos`);
    expect(lecturaDeGanancias(fila(), antes, NOV, undefined, saldo, null).chip?.texto).toContain(`${solesCentimos(10151.74)} más`);
  });
  it("en el mes en curso no compara: lo de antes es «a esta fecha» y el saldo es del mes entero", () => {
    const enCurso = periodoDe("2026-11-01", "2026-11-20", "2026-11-20");
    expect(lecturaDeGanancias(fila(), fila(), enCurso, null, saldo, null).chip).toBeNull();
  });
  it("sin saldo todo queda como el libro", () => {
    const l = lecturaDeGanancias(fila(), null, NOV);
    expect(l.valor).toBe(-29573.06);
    expect(l.frase.startsWith("Perdiste")).toBe(true);
  });
  it("saldoDelMes lee el mes del historial con su IGV de comprobantes como tope", () => {
    const h = [{ mes: "2026-10", saldoAnterior: 62035, saldoAFavor: 41878, debito: 20501.26 }];
    expect(saldoDelMes(h, "2026-10")).toEqual({ usado: 20157, queda: 41878 });
    expect(saldoDelMes(h, "2026-09")).toBeNull();
  });
});
