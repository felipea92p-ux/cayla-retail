import { describe, expect, it } from "vitest";
import { editarMonto, mediosDelTexto, mediosDichos, pagosAlDia, pagosParaBase, plataDelCambio, problemaDePagos, textoDeLaCaja, tocarMedio, usaEfectivo, type PagoDiferencia } from "./cambio-pagos-reglas";

const S = (n: string) => `S/\u00a0${n}`;
const suma = (pagos: readonly PagoDiferencia[]) => Math.round(pagos.reduce((a, p) => a + p.monto * 100, 0)) / 100;

describe("elegir con qué se paga, como en la hoja de cobro de Vender (ADR-0753)", () => {
  it("nada viene marcado; un toque cobra todo con ese medio y otro toque lo quita", () => {
    expect(pagosAlDia([], 75)).toEqual([]);
    const uno = tocarMedio([], "yape", 75, true);
    expect(uno).toEqual([{ metodo: "yape", monto: 75 }]);
    expect(tocarMedio(uno, "yape", 75, true)).toEqual([]);
  });

  it("un segundo medio parte la cuenta: se escribe el suyo y el primero se queda con el resto; y al revés", () => {
    let pagos = tocarMedio(tocarMedio([], "efectivo", 75, true), "yape", 75, true);
    expect(pagos.map((p) => p.monto)).toEqual([75, 0]);
    expect(problemaDePagos(pagos, 75)).toBe("Falta escribir cuánto va con Yape");
    pagos = editarMonto(pagos, 1, 35, 75);
    expect(pagos.map((p) => p.monto)).toEqual([40, 35]);
    expect(problemaDePagos(pagos, 75)).toBeNull();
    pagos = editarMonto(pagos, 0, 50, 75);
    expect(pagos.map((p) => p.monto)).toEqual([50, 25]);
    // Solo el último escrito es fijo: el otro siempre puede tomar el resto.
    expect(pagos.map((p) => p.fijo === true)).toEqual([true, false]);
  });

  it("quitar uno de los dos deja todo en el que queda", () => {
    const partida = editarMonto(tocarMedio(tocarMedio([], "efectivo", 75, true), "yape", 75, true), 1, 35, 75);
    expect(tocarMedio(partida, "yape", 75, true)).toEqual([{ metodo: "efectivo", monto: 75 }]);
    expect(tocarMedio(partida, "efectivo", 75, true)).toEqual([{ metodo: "yape", monto: 75 }]);
  });

  it("si la base solo guarda un medio, tocar otro reemplaza al que estaba", () => {
    expect(tocarMedio(tocarMedio([], "efectivo", 75, false), "yape", 75, false)).toEqual([{ metodo: "yape", monto: 75 }]);
  });

  it("si la diferencia cambia (se escanea otra prenda), lo escrito se respeta y el resto se acomoda", () => {
    const partida = editarMonto(tocarMedio(tocarMedio([], "efectivo", 75, true), "yape", 75, true), 1, 35, 75);
    expect(pagosAlDia(partida, 100).map((p) => p.monto)).toEqual([65, 35]);
    // Y si ya no alcanza, lo dice: lo escrito pasa de la cuenta nueva.
    expect(problemaDePagos(pagosAlDia(partida, 20), 20)).toBe(`Te pasas por ${S("15.00")}`);
    // De cobrar a devolver: los montos van siempre en positivo, el sentido lo da la diferencia.
    expect(pagosAlDia([{ metodo: "yape", monto: 75 }], -10.1)).toEqual([{ metodo: "yape", monto: 10.1 }]);
  });

  it("con el neto en cero no hay nada que partir: queda un medio", () => {
    expect(pagosAlDia([{ metodo: "yape", monto: 5, fijo: true }, { metodo: "plin", monto: 5 }], 0)).toEqual([{ metodo: "yape", monto: 0 }]);
    expect(tocarMedio([{ metodo: "yape", monto: 0 }], "plin", 0, true)).toEqual([{ metodo: "plin", monto: 0 }]);
  });

  it("PROPIEDAD: sin problema que decir, la suma es exacta; con cualquier secuencia de toques y montos no hay medios repetidos ni montos negativos", () => {
    const medios = ["efectivo", "tarjeta", "qr", "yape", "plin", "transferencia"] as const;
    let semilla = 7;
    const azar = () => (semilla = (semilla * 48271) % 2147483647) / 2147483647; // determinista: la prueba no depende de la corrida
    let listos = 0;
    for (let i = 0; i < 4000; i++) {
      let pagos: PagoDiferencia[] = [];
      let diferencia = Math.round((azar() * 400 - 150) * 100) / 100;
      for (let paso = 0; paso < 9; paso++) {
        const que = azar();
        if (que < 0.5) pagos = tocarMedio(pagos, medios[Math.floor(azar() * 6)]!, diferencia, true);
        else if (que < 0.85 && pagos.length > 0) pagos = editarMonto(pagos, Math.floor(azar() * pagos.length), Math.round(azar() * Math.abs(diferencia) * 110) / 100, diferencia);
        else diferencia = Math.round((azar() * 400 - 150) * 100) / 100;
        const alDia = pagosAlDia(pagos, diferencia);
        expect(new Set(alDia.map((p) => p.metodo)).size).toBe(alDia.length);
        expect(alDia.every((p) => p.monto >= 0 && /^\d+(\.\d{1,2})?$/.test(String(p.monto)))).toBe(true);
        if (diferencia !== 0 && problemaDePagos(alDia, diferencia) === null) {
          listos++;
          expect(suma(alDia)).toBe(Math.abs(diferencia));
          expect(alDia.every((p) => p.monto > 0)).toBe(true);
        }
      }
    }
    expect(listos).toBeGreaterThan(5000);
  });
});

describe("lo que falta y lo que se dice", () => {
  it("sin diferencia no pide nada; una tanda que sube y baja lo mismo pide un medio igual", () => {
    expect(problemaDePagos([], 0)).toBeNull();
    expect(problemaDePagos([], 0, true)).toBe("Falta elegir con qué medio se mueve la plata");
    expect(problemaDePagos([{ metodo: "yape", monto: 0 }], 0, true)).toBeNull();
  });

  it("con tres medios escritos que no llegan, dice cuánto falta", () => {
    const tres: PagoDiferencia[] = [{ metodo: "efectivo", monto: 10, fijo: true }, { metodo: "yape", monto: 10, fijo: true }, { metodo: "plin", monto: 5.5, fijo: true }];
    expect(problemaDePagos(pagosAlDia(tres, 30), 30)).toBe(`Faltan ${S("4.50")} por repartir`);
  });

  it("el impacto en la caja separa lo que entra al cajón de lo que no", () => {
    const partida: PagoDiferencia[] = [{ metodo: "efectivo", monto: 40 }, { metodo: "yape", monto: 25 }, { metodo: "plin", monto: 10 }];
    expect(textoDeLaCaja(partida, 75)).toBe(`${S("40.00")} en efectivo entran al cajón; ${S("35.00")} con Yape y Plin no pasan por él.`);
    expect(textoDeLaCaja([{ metodo: "efectivo", monto: 6.5 }, { metodo: "plin", monto: 3.5 }], -10)).toBe(`${S("6.50")} en efectivo salen del cajón; ${S("3.50")} por Plin no salen de él.`);
    expect(textoDeLaCaja([{ metodo: "tarjeta", monto: 5 }, { metodo: "yape", monto: 5 }], 10)).toBe("Con tarjeta y Yape: no pasa por el cajón.");
    expect(textoDeLaCaja([], 10)).toBe("Falta elegir con qué paga.");
    expect([usaEfectivo(partida), usaEfectivo([{ metodo: "qr", monto: 5 }])]).toEqual([true, false]);
    expect(mediosDichos(partida)).toBe("efectivo, Yape y Plin");
  });

  it("a la base van solo el medio y el monto", () => {
    expect(pagosParaBase([{ metodo: "yape", monto: 35.1, fijo: true }])).toEqual([{ metodo: "yape", monto: 35.1 }]);
  });
});

describe("leer un cambio partido en Caja", () => {
  const pagos = [
    { cambio_id: "a", metodo: "yape", monto: 35 },
    { cambio_id: "a", metodo: "efectivo", monto: "40.00" },
    { cambio_id: "b", metodo: "efectivo", monto: -6.5 },
    { cambio_id: "b", metodo: "plin", monto: -3.5 },
  ];
  it("nombra sus medios como una venta mixta y cuenta solo lo que movió el cajón", () => {
    expect(plataDelCambio({ id: "a", diferencia: 75, metodo_pago_diferencia: "mixto" }, pagos)).toEqual({ metodo: "efectivo + yape", efectivo: 40 });
    expect(plataDelCambio({ id: "b", diferencia: "-10.00", metodo_pago_diferencia: "mixto" }, pagos)).toEqual({ metodo: "efectivo + plin", efectivo: -6.5 });
  });
  it("uno de un solo medio, o sin diferencia, sale como siempre", () => {
    expect(plataDelCambio({ id: "c", diferencia: -20, metodo_pago_diferencia: "efectivo" }, pagos)).toEqual({ metodo: "efectivo", efectivo: -20 });
    expect(plataDelCambio({ id: "c", diferencia: 20, metodo_pago_diferencia: "yape" }, pagos)).toEqual({ metodo: "yape", efectivo: 0 });
    expect(plataDelCambio({ id: "c", diferencia: 0, metodo_pago_diferencia: "efectivo" }, pagos)).toEqual({ metodo: null, efectivo: 0 });
  });
  it("separa los medios de un texto", () => {
    expect([mediosDelTexto("efectivo + yape"), mediosDelTexto("qr"), mediosDelTexto(null)]).toEqual([["efectivo", "yape"], ["qr"], []]);
  });
});
