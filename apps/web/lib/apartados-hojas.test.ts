import { describe, expect, it } from "vitest";
import { comoDevolver, comoPagoAlEntregar, hoyPor, loQueDejo, pasosConLaPrenda, siNoViene } from "./apartados-hojas";

describe("las hojas finales de Apartados (ADR-0720, actividad 8)", () => {
  it("las tareas con la prenda en la mano, con el celular en tres grupos y sin «·»", () => {
    expect(pasosConLaPrenda({ codigo: "APT-TRU-0042", estante: "A-42", celular: "987222333" }, true)).toEqual([
      "Pega la etiqueta del apartado APT-TRU-0042 en la prenda.",
      "Guárdala en el estante A-42 de Apartados, no en el piso.",
      "Envía la constancia por WhatsApp al 987 222 333.",
    ]);
    const sinNada = pasosConLaPrenda({ codigo: "APT-TRU-0043", estante: null, celular: "" }, true);
    expect(sinNada[1]).toBe("Guárdala en «Apartados» del almacén, no en el piso.");
    expect(sinNada[2]).toBe("Entrégale la constancia impresa: no dejó celular.");
    expect(sinNada.join(" ")).not.toMatch(/·/);
  });

  it("lo que dejó hoy y cuánto le falta de cuánto", () => {
    expect(loQueDejo({ adelanto: 66, total: 219.8 })).toEqual({ monto: 66, detalle: "Le falta S/153.80 de S/219.80" });
    expect(loQueDejo({ adelanto: 219.8, total: 219.8 }).detalle).toBe("Pagó todo: S/219.80");
  });

  it("si no viene: el medio y el número, dichos como frase", () => {
    expect(siNoViene({ devolucionMedio: "yape", devolucionNumero: "987222333", devolucionCciFinal: null })).toBe("Si no viene, se le devuelve por Yape al 987 222 333.");
    expect(siNoViene({ devolucionMedio: "plin", devolucionNumero: null, devolucionCciFinal: null })).toBe("Si no viene, se le devuelve por Plin.");
    expect(siNoViene({ devolucionMedio: "transferencia", devolucionNumero: null, devolucionCciFinal: "9012" })).toBe(
      "Si no viene, se le devuelve por transferencia, a la cuenta con CCI terminado en 9012.",
    );
  });

  it("al entregar: quién pagó cuánto antes y cuánto hoy", () => {
    expect(comoPagoAlEntregar({ nombres: "Carmen Rosa", adelanto: 100, total: 219.9 }, [{ monto: 119.9 }])).toBe("Carmen pagó S/100.00 de adelanto y S/119.90 hoy");
    // Con abonos, el adelanto es todo lo que ya dejó: la misma palabra que la cuenta de abajo («(−) Adelanto»).
    expect(comoPagoAlEntregar({ nombres: "Carmen", adelanto: 150, total: 219.9 }, [{ monto: 39.9 }, { monto: 30 }])).toBe("Carmen pagó S/150.00 de adelanto y S/69.90 hoy");
    expect(comoPagoAlEntregar({ nombres: "Lucía", adelanto: 219.9, total: 219.9 }, [])).toBe("Lucía ya había pagado los S/219.90");
  });

  it("cada pago de hoy con su palabra", () => {
    expect(hoyPor("Yape")).toBe("Hoy, por Yape");
    expect(hoyPor("Efectivo")).toBe("Hoy, en efectivo");
    expect(hoyPor("Tarjeta")).toBe("Hoy, con tarjeta");
    expect(hoyPor("Transferencia")).toBe("Hoy, por transferencia");
  });
});

describe("devolver el adelanto: qué hacer según el medio (ADR-0720, actividad 9)", () => {
  const d = { numero: "987041107", celular: "999888777", adelanto: 45 };
  it("por Yape o Plin, a su número (o a su celular), con el número de operación", () => {
    const yape = comoDevolver("yape", d);
    expect(`${yape.antes}${yape.destaque}${yape.despues}`).toBe("Mándaselo por Yape 987 041 107 y anota aquí el número de operación.");
    expect(yape.operacion).toBe("Lo da el Yape");
    expect(comoDevolver("plin", { ...d, numero: null }).destaque).toBe("Plin 999 888 777");
  });
  it("en efectivo, de la caja y sin número de operación", () => {
    const e = comoDevolver("efectivo", d);
    expect(`${e.antes}${e.destaque}${e.despues}`).toBe("Dale S/45.00 en efectivo, de la caja.");
    expect(e.operacion).toBeNull();
  });
  it("por transferencia o a su tarjeta, con su número de operación", () => {
    expect(comoDevolver("transferencia", d).antes).toBe("Hazle la transferencia y anota aquí el número de operación.");
    expect(comoDevolver("tarjeta", d).operacion).toBe("Lo da el POS");
  });
});
