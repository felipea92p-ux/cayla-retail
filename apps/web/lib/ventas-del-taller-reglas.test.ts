import { describe, expect, it } from "vitest";
import { alcanzaParaElMes, celdaSoles, leerVentasDelTaller, tarjetaAlcanza, totalesDelTaller } from "./ventas-del-taller-reglas";
import { soles } from "./flujo-caja-reglas";

// «Ventas» del Taller (ADR-0739, actividad 9): leer, sumar y decir si lo cobrado alcanza para su mes.

const CRUDO = {
  mes: "2026-11-01",
  hasta: "2026-11-30",
  gasto_mes: { monto: "6000.00", desde: "2026-10-01", hasta: "2026-10-31" },
  por_tienda: [
    { tienda_id: "tru", nombre: "Tienda Trujillo", entregado: "150.00", devuelto: "30.00", cobrado: "96.00", costo: "32.00", a_prueba: "29.00" },
    { tienda_id: "lim", nombre: "Tienda Lima", entregado: 50, devuelto: 0, cobrado: 20, costo: 8, a_prueba: 30 },
    { tienda_id: null, nombre: "sin tienda" },
  ],
};

describe("leer lo que da la base", () => {
  it("lee cada tienda y el gasto de un mes; una fila sin tienda no cuenta", () => {
    const v = leerVentasDelTaller(CRUDO)!;
    expect(v.porTienda.map((x) => x.tiendaId)).toEqual(["tru", "lim"]);
    expect(v.porTienda[0]).toMatchObject({ entregado: 150, devuelto: 30, cobrado: 96, costo: 32, aPrueba: 29 });
    expect(v.gastoMes).toEqual({ monto: 6000, desde: "2026-10-01", hasta: "2026-10-31" });
  });
  it("sin planilla no hay gasto; lo que no tiene la forma esperada no se inventa", () => {
    expect(leerVentasDelTaller({ ...CRUDO, gasto_mes: null })!.gastoMes).toBeNull();
    expect(leerVentasDelTaller(null)).toBeNull();
    expect(leerVentasDelTaller({ mes: "2026-11-01" })).toBeNull();
  });
});

describe("los totales y si alcanza", () => {
  const v = leerVentasDelTaller(CRUDO)!;
  const t = totalesDelTaller(v);
  it("suma las tiendas", () => {
    expect(t).toEqual({ entregado: 200, devuelto: 30, cobrado: 116, costo: 40, aPrueba: 59 });
  });
  it("la misma cuenta del equilibrio: gastos ÷ margen %, a la centena de arriba", () => {
    // Margen: (116 − 40) / 116. Hace falta 6,000 ÷ 0,6552 = 9,157.89 → 9,200; faltan 9,200 − 116 = 9,084.
    expect(alcanzaParaElMes(t, v.gastoMes)).toEqual({ tipo: "falta", necesita: 9_200, faltan: 9_084 });
    expect(alcanzaParaElMes({ cobrado: 20_000, costo: 6_000 }, v.gastoMes)).toEqual({ tipo: "cubre", necesita: 8_600 });
  });
  it("sin planilla, sin cobro o sin margen, lo dice sin inventar una cifra", () => {
    expect(alcanzaParaElMes(t, null)).toEqual({ tipo: "sin_dato", motivo: "Falta la planilla del Taller para saberlo." });
    expect(alcanzaParaElMes({ cobrado: 0, costo: 0 }, v.gastoMes)).toMatchObject({ tipo: "sin_dato", motivo: "Este mes todavía no cobraste nada." });
    expect(alcanzaParaElMes({ cobrado: 100, costo: 120 }, v.gastoMes)).toMatchObject({ tipo: "sin_dato", motivo: "Lo que cobras no deja margen: revisa tu precio." });
  });
  it("la tarjeta dice la cifra y lo que falta, o el motivo", () => {
    expect(tarjetaAlcanza({ tipo: "falta", necesita: 9_200, faltan: 9_084 })).toEqual({ valor: soles(9_200), pie: `te faltan ${soles(9_084)}` });
    expect(tarjetaAlcanza({ tipo: "cubre", necesita: 8_600 })).toEqual({ valor: soles(8_600), pie: "ya lo cubres" });
    expect(tarjetaAlcanza({ tipo: "sin_dato", motivo: "Falta la planilla del Taller para saberlo." })).toEqual({ valor: null, pie: "Falta la planilla del Taller para saberlo." });
  });
  it("una celda en cero es la raya", () => {
    expect(celdaSoles(0)).toBe("—");
    expect(celdaSoles(96)).toBe(soles(96));
  });
});
