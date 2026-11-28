import { describe, expect, it } from "vitest";
import { adelantoDicho, devolucionDicha } from "./apartar-adelanto";

describe("el adelanto y «Si no viene a recoger» en Apartar (ADR-0720)", () => {
  it("el adelanto dice lo que deja y cómo, y debajo cuánto le falta", () => {
    expect(adelantoDicho([{ metodo: "efectivo", monto: 66 }], 219.8)).toEqual({ principal: "Deja S/66.00 en efectivo", detalle: "Le falta S/153.80: lo paga al recoger" });
    expect(adelantoDicho([{ metodo: "efectivo", monto: 30 }, { metodo: "yape", monto: 36 }], 219.8).principal).toBe("Deja S/66.00 en efectivo y con Yape");
    expect(adelantoDicho([{ metodo: "transferencia", monto: 219.8 }], 219.8)).toEqual({ principal: "Deja S/219.80 por transferencia", detalle: "Ya pagó todo" });
  });

  it("sin «·» y sin la deuda como titular", () => {
    const d = adelantoDicho([{ metodo: "tarjeta", monto: 110 }], 219.8);
    expect(`${d.principal} ${d.detalle}`).not.toMatch(/·|Resta/);
  });

  it("la devolución va a su celular si no se escribió otro número", () => {
    const d = devolucionDicha({ medio: "yape", numero: "", celular: "987222333", cci: "" });
    expect(d).toEqual({ medio: "por Yape", numero: "987 222 333", principal: "Si no viene, se le devuelve por Yape", detalle: "Al 987 222 333. Ya se lo leíste." });
    expect(devolucionDicha({ medio: "plin", numero: "912 345 678", celular: "987222333", cci: "" }).numero).toBe("912 345 678");
  });

  it("sin un número que sirva, no inventa uno (la pantalla lo pide)", () => {
    expect(devolucionDicha({ medio: "yape", numero: "", celular: "", cci: "" }).numero).toBeNull();
    expect(devolucionDicha({ medio: "yape", numero: "98722", celular: "", cci: "" }).numero).toBeNull();
  });

  it("por transferencia, a su cuenta, con el final del CCI cuando está completo", () => {
    expect(devolucionDicha({ medio: "transferencia", numero: "", celular: "987222333", cci: "00219300123456789012" })).toEqual({
      medio: "por transferencia a tu cuenta",
      numero: null,
      principal: "Si no viene, se le devuelve por transferencia",
      detalle: "CCI terminado en 9012. Ya se lo leíste.",
    });
  });
});
