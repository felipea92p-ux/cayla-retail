import { describe, it, expect } from "vitest";
import { armarRecibo, armarReciboDeCambio, desglosaIgv, fechaHoraLima, LEY_REDONDEO_TICKET, montoEnLetras, textoNumeroRecibo, textoQrSunat, TITULO_DOCUMENTO } from "./recibo-reglas";

// El comprobante impreso es lo que la clienta se lleva y lo que SUNAT puede cotejar: si un
// número acá se descuadra por un centavo, el papel y la base dicen cosas distintas.

const comprobante = { tipo: "boleta", serie: "B001", numero: 2, created_at: "2026-09-18T19:32:00Z" } as const;

describe("armarRecibo — lo que se imprime sale de la venta que se cobró", () => {
  const recibo = armarRecibo({
    comprobante,
    sede: "Tienda Lima",
    cliente: { tipoDoc: "dni", numDoc: "12345678", nombre: "Ana Pérez" },
    lineas: [
      { cantidad: 1, referencia: "Vestido Sofía", codigo: "VES-0001-NEG-M", precioUnitario: 149.9, descuentoUnitario: 0 },
      { cantidad: 1, referencia: "Pantalón Carla", codigo: "PAN-0001-NEG-30", precioUnitario: 99.9, descuentoUnitario: 9.99 },
    ],
    pagos: [
      { metodo: "efectivo", monto: 100, recibido: 150 },
      { metodo: "yape", monto: 139.81 },
      { metodo: "tarjeta", monto: 0 },
    ],
    tasaIgv: 0.18,
  });

  it("el total es la suma de los importes (con el descuento por unidad ya aplicado)", () => {
    expect(recibo.lineas.map((l) => l.importe)).toEqual([149.9, 89.91]);
    expect(recibo.total).toBe(239.81);
  });

  it("subtotal + IGV = total al centavo, igual que el comprobante", () => {
    expect(recibo.subtotal).toBe(203.23);
    expect(recibo.igv).toBe(36.58);
    expect(Math.round((recibo.subtotal + recibo.igv) * 100)).toBe(Math.round(recibo.total * 100));
  });

  it("solo salen los medios que cubrieron algo, y el vuelto es solo del efectivo", () => {
    expect(recibo.pagos.map((p) => p.metodo)).toEqual(["efectivo", "yape"]);
    expect(recibo.pagos[0]).toMatchObject({ recibido: 150, vuelto: 50 });
    expect(recibo.pagos[1]).toMatchObject({ recibido: null, vuelto: 0 });
    expect(recibo.vueltoTotal).toBe(50);
  });
});

// ADR-0311: el redondeo del efectivo. Una venta de 79.88 (79.90 con 0.02 de descuento) pagada con 79.80 en efectivo y 0.08 de
// redondeo: el papel dice lo que se cobró y lo que no, y el comprobante —el total, el IGV, el QR— sigue por el precio EXACTO.
describe("armarRecibo con el redondeo del efectivo", () => {
  const conRedondeo = (redondeo?: number) =>
    armarRecibo({
      comprobante,
      sede: "Tienda Lima",
      cliente: { tipoDoc: "dni", numDoc: "12345678", nombre: "Ana Pérez" },
      lineas: [{ cantidad: 1, referencia: "Blusa Emma", codigo: null, precioUnitario: 79.9, descuentoUnitario: 0.02 }],
      pagos: [{ metodo: "efectivo", monto: 79.8, recibido: 80 }],
      ...(redondeo === undefined ? {} : { redondeo }),
      tasaIgv: 0.18,
    });

  it("dice el redondeo aparte; el efectivo ya es lo cobrado y el vuelto sale de eso (80.00 − 79.80)", () => {
    const r = conRedondeo(0.08);
    expect(r.redondeo).toBe(0.08);
    expect(r.pagos).toEqual([{ metodo: "efectivo", monto: 79.8, recibido: 80, vuelto: 0.2 }]);
    expect(r.vueltoTotal).toBe(0.2);
  });

  it("lo cobrado más el redondeo es el total: nada se pierde en el papel", () => {
    const r = conRedondeo(0.08);
    expect(Math.round((r.pagos.reduce((a, p) => a + p.monto, 0) + (r.redondeo ?? 0)) * 100)).toBe(Math.round(r.total * 100));
  });

  it("el total, el subtotal, el IGV y el QR de SUNAT son por el precio exacto: el redondeo no los toca", () => {
    const con = conRedondeo(0.08);
    const sin = conRedondeo();
    expect([con.total, con.subtotal, con.igv]).toEqual([sin.total, sin.subtotal, sin.igv]);
    expect(con.total).toBe(79.88);
    expect(Math.round((con.subtotal + con.igv) * 100)).toBe(Math.round(con.total * 100));
    expect(textoQrSunat(con, "20123456789")).toBe(textoQrSunat(sin, "20123456789"));
    expect(textoQrSunat(con, "20123456789")).toContain("|79.88|");
  });

  it("la línea de la ley cabe en el ticket de 80 mm (medido en el navegador: más de ~44 caracteres se sale del papel)", () => {
    expect(LEY_REDONDEO_TICKET.length).toBeLessThanOrEqual(44);
  });

  it("sin redondeo (o con un valor que no es un redondeo) el papel queda como siempre", () => {
    expect(conRedondeo().redondeo).toBe(0);
    expect(conRedondeo(0).redondeo).toBe(0);
    expect(conRedondeo(-0.05).redondeo).toBe(0); // nunca un redondeo negativo: la ley solo permite bajar
  });
});

// Programa de puntos: con el cupón del Club, cada línea trae su descuento TOTAL (el de `venta_items`) y el papel dice cuánto de eso
// es del cupón. El total del papel es el que se cobró.
describe("armarRecibo con el cupón del Club", () => {
  const conCupon = (cupon: { monto: number } | null) =>
    armarRecibo({
      comprobante,
      sede: "Tienda Lima",
      cliente: { tipoDoc: "dni", numDoc: "12345678", nombre: "Ana Pérez" },
      // 79.90 + 40.10 con un cupón de S/ 30: 19.98 y 10.02 del cupón.
      lineas: [
        { cantidad: 1, referencia: "Blusa Aurora", codigo: null, precioUnitario: 79.9, descuentoUnitario: 19.98 },
        { cantidad: 1, referencia: "Falda Lía", codigo: null, precioUnitario: 40.1, descuentoUnitario: 10.02 },
      ],
      pagos: [{ metodo: "yape", monto: 90 }],
      tasaIgv: 0.18,
      cupon,
    });

  it("el total es lo cobrado, y el papel sabe cuánto fue del cupón", () => {
    const r = conCupon({ monto: 30 });
    expect(r.total).toBe(90);
    expect(r.cupon).toEqual({ monto: 30 });
  });
  it("sin cupón (o en 0) no dice nada", () => {
    expect(conCupon(null).cupon).toBeNull();
    expect(conCupon({ monto: 0 }).cupon).toBeNull();
  });
});

describe("textoNumeroRecibo", () => {
  it("serie y número de 6 dígitos", () => {
    expect(textoNumeroRecibo({ serie: "B001", numero: 2 })).toBe("B001-000002");
    expect(textoNumeroRecibo({ serie: "F001", numero: 123456 })).toBe("F001-123456");
  });
});

describe("fechaHoraLima — siempre hora de Lima", () => {
  it("19:32 UTC son las 14:32 en Lima, mismo día", () => {
    expect(fechaHoraLima("2026-09-18T19:32:00Z")).toEqual({ fecha: "18/09/2026", hora: "14:32", fechaIso: "2026-09-18" });
  });
  it("02:30 UTC del 19 todavía es el 18 en Lima (UTC−5)", () => {
    const r = fechaHoraLima("2026-09-19T02:30:00Z");
    expect(r.fechaIso).toBe("2026-09-18");
    expect(r.hora).toBe("21:30");
  });
});

describe("textoQrSunat — el orden que pide SUNAT", () => {
  const base = armarRecibo({
    comprobante,
    sede: "Tienda Lima",
    cliente: { tipoDoc: "dni", numDoc: "12345678", nombre: null },
    lineas: [{ cantidad: 1, referencia: "Blusa", codigo: null, precioUnitario: 118, descuentoUnitario: 0 }],
    pagos: [{ metodo: "efectivo", monto: 118 }],
    tasaIgv: 0.18,
  });

  it("boleta con DNI", () => {
    expect(textoQrSunat(base, "20123456789")).toBe("20123456789|03|B001|00000002|18.00|118.00|2026-09-18|1|12345678|");
  });
  it("factura con RUC", () => {
    const f = { ...base, tipo: "factura" as const, serie: "F001", cliente: { tipoDoc: "ruc" as const, numDoc: "20555555551", nombre: "ACME SAC" } };
    expect(textoQrSunat(f, "20123456789")).toBe("20123456789|01|F001|00000002|18.00|118.00|2026-09-18|6|20555555551|");
  });
  // ADR-0288 D-3 (tanda 1e): catálogo 06 de SUNAT, el mismo código que viaja a Lucode.
  it("boleta a un carné de extranjería: «4»; a un pasaporte: «7»", () => {
    const ce = { ...base, cliente: { tipoDoc: "carne_extranjeria" as const, numDoc: "001234567", nombre: "Ana" } };
    const pas = { ...base, cliente: { tipoDoc: "pasaporte" as const, numDoc: "AB123456", nombre: "Ana" } };
    expect(textoQrSunat(ce, "20123456789")).toBe("20123456789|03|B001|00000002|18.00|118.00|2026-09-18|4|001234567|");
    expect(textoQrSunat(pas, "20123456789")).toBe("20123456789|03|B001|00000002|18.00|118.00|2026-09-18|7|AB123456|");
  });
  it("boleta sin documento usa «-»", () => {
    const s = { ...base, cliente: { tipoDoc: "sin_documento" as const, numDoc: null, nombre: null } };
    expect(textoQrSunat(s, "20123456789")).toBe("20123456789|03|B001|00000002|18.00|118.00|2026-09-18|-|-|");
  });
});

describe("montoEnLetras — «SON: …»", () => {
  it.each([
    [0, "CERO CON 00/100 SOLES"],
    [1, "UNO CON 00/100 SOLES"],
    [15.5, "QUINCE CON 50/100 SOLES"],
    [21, "VEINTIUNO CON 00/100 SOLES"],
    [30, "TREINTA CON 00/100 SOLES"],
    [99.9, "NOVENTA Y NUEVE CON 90/100 SOLES"],
    [100, "CIEN CON 00/100 SOLES"],
    [101, "CIENTO UNO CON 00/100 SOLES"],
    [239.81, "DOSCIENTOS TREINTA Y NUEVE CON 81/100 SOLES"],
    [374.7, "TRESCIENTOS SETENTA Y CUATRO CON 70/100 SOLES"],
    [1000, "MIL CON 00/100 SOLES"],
    [1234.56, "MIL DOSCIENTOS TREINTA Y CUATRO CON 56/100 SOLES"],
    [2000, "DOS MIL CON 00/100 SOLES"],
    [21000, "VEINTIUN MIL CON 00/100 SOLES"],
    [101000, "CIENTO UN MIL CON 00/100 SOLES"],
  ])("%s", (monto, esperado) => {
    expect(montoEnLetras(monto)).toBe(esperado);
  });

  it("redondea el flotante a centavos, no lo arrastra (0.1 + 0.2)", () => {
    expect(montoEnLetras(0.1 + 0.2)).toBe("CERO CON 30/100 SOLES");
  });
});

describe("armarRecibo — detalle opcional por línea (talla · color)", () => {
  const base = {
    comprobante,
    sede: "Tienda Lima",
    cliente: { tipoDoc: "sin_documento" as const, numDoc: null, nombre: null },
    pagos: [{ metodo: "efectivo" as const, monto: 50 }],
    tasaIgv: 0.18,
  };

  it("lo lleva a la línea cuando viene", () => {
    const r = armarRecibo({ ...base, lineas: [{ cantidad: 1, referencia: "Polo Zoe", codigo: "POL-1", precioUnitario: 50, descuentoUnitario: 0, detalle: "M · Negro" }] });
    expect(r.lineas[0]?.detalle).toBe("M · Negro");
  });

  it("no agrega la clave cuando no viene (el ticket y sus pruebas no cambian)", () => {
    const r = armarRecibo({ ...base, lineas: [{ cantidad: 1, referencia: "Polo Zoe", codigo: "POL-1", precioUnitario: 50, descuentoUnitario: 0 }] });
    expect(r.lineas[0]).not.toHaveProperty("detalle");
  });
});

describe("armarRecibo — quién atendió", () => {
  const entrada = {
    comprobante: { tipo: "boleta" as const, serie: "B001", numero: 2, created_at: "2026-09-19T17:05:00Z" },
    sede: "Tienda Trujillo",
    cliente: { tipoDoc: "sin_documento" as const, numDoc: null, nombre: null },
    lineas: [{ cantidad: 1, referencia: "Polo Zoe", codigo: "POL-1", precioUnitario: 50, descuentoUnitario: 0 }],
    pagos: [{ metodo: "efectivo" as const, monto: 50 }],
    tasaIgv: 0.18,
  };

  it("lleva el nombre corto de quien atendió, para el papel", () => {
    expect(armarRecibo({ ...entrada, atendio: "María" }).atendio).toBe("María");
  });

  it("sin dato queda en null: no se inventa a nadie", () => {
    expect(armarRecibo(entrada).atendio).toBeNull();
  });

  // ADR-0288 act. j (Felipe 2026-10-01): el papel ya no lleva QR del club; la clienta se une con el QR del cartel.
  it("no lleva QR del club", () => {
    expect("club" in armarRecibo(entrada)).toBe(false);
  });
});

describe("armarRecibo — nota de venta (ADR-0164)", () => {
  const nv = armarRecibo({
    comprobante: { tipo: "nota_venta", serie: "NV01", numero: 1, created_at: "2026-09-22T19:32:00Z" },
    sede: "Tienda TRU",
    cliente: { tipoDoc: "sin_documento", numDoc: null, nombre: null },
    lineas: [{ cantidad: 1, referencia: "Blusa Emma", codigo: "CMS-1", precioUnitario: 79.9, descuentoUnitario: 0 }],
    pagos: [{ metodo: "efectivo", monto: 79.9 }],
    tasaIgv: 0.18,
  });

  it("la clienta paga lo mismo que con boleta; el papel no separa el IGV", () => {
    expect(nv.total).toBe(79.9);
    expect(nv.igv).toBe(0);
    expect(nv.subtotal).toBe(79.9);
  });

  it("no es un comprobante de pago: título propio y sin lo que pide SUNAT", () => {
    expect(TITULO_DOCUMENTO.nota_venta).toBe("NOTA DE VENTA");
    expect(desglosaIgv("nota_venta")).toBe(false);
    expect(desglosaIgv("boleta")).toBe(true);
  });
});

describe("armarReciboDeCambio — el comprobante nuevo de un cambio (ADR-0671)", () => {
  const base = {
    comprobante: { tipo: "boleta" as const, serie: "B005", numero: 301, created_at: "2026-11-16T19:00:00Z", subtotal: 84.75, igv: 15.25, total: 100 },
    sede: "Tienda Lima",
    cliente: { tipoDoc: "sin_documento" as const, numDoc: null, nombre: null },
    lineas: [{ cantidad: 1, referencia: "Blusa Emma", codigo: "BLU-0001-NEG-M", precioUnitario: 100, descuentoUnitario: 0, detalle: "Negro · Talla M" }],
    credito: "Nota de crédito BC05-000012",
    pagos: [{ metodo: "efectivo" as const, monto: 20 }],
  };

  it("cobró la diferencia: lo devuelto más lo cobrado es el total, y las cifras son las del comprobante", () => {
    const r = armarReciboDeCambio({ ...base, diferencia: 20 });
    expect([r.subtotal, r.igv, r.total]).toEqual([84.75, 15.25, 100]);
    expect(r.pagos).toEqual([]);
    expect(r.cambio).toMatchObject({ credito: { texto: "Nota de crédito BC05-000012", monto: 80 }, cobrado: [{ metodo: "efectivo", monto: 20 }], devuelto: [] });
    expect(r.cambio!.credito.monto + r.cambio!.cobrado[0]!.monto).toBe(r.total);
  });

  it("la diferencia pagada con dos medios: un renglón por medio, y la cuenta sigue cerrando (ADR-0753)", () => {
    const r = armarReciboDeCambio({ ...base, diferencia: 20, pagos: [{ metodo: "efectivo", monto: 12.5 }, { metodo: "yape", monto: 7.5 }] });
    expect(r.cambio!.cobrado).toEqual([{ metodo: "efectivo", monto: 12.5 }, { metodo: "yape", monto: 7.5 }]);
    expect(r.cambio!.credito.monto + r.cambio!.cobrado.reduce((suma, p) => suma + p.monto, 0)).toBe(r.total);
  });

  it("devolvió plata: el papel lo dice, y la cuenta sigue cerrando", () => {
    const r = armarReciboDeCambio({ ...base, comprobante: { ...base.comprobante, subtotal: 59.32, igv: 10.68, total: 70 }, diferencia: -10, pagos: [{ metodo: "yape", monto: 10 }] });
    expect(r.cambio).toMatchObject({ credito: { texto: "Nota de crédito BC05-000012", monto: 80 }, cobrado: [], devuelto: [{ metodo: "yape", monto: 10 }] });
    expect(r.cambio!.credito.monto - r.cambio!.devuelto[0]!.monto).toBe(r.total);
  });

  it("una nota de venta no desglosa IGV", () => {
    const r = armarReciboDeCambio({ ...base, comprobante: { ...base.comprobante, tipo: "nota_venta", subtotal: 100, igv: 0 }, diferencia: 20 });
    expect([r.subtotal, r.igv, r.total]).toEqual([100, 0, 100]);
  });

  it("las líneas salen de los ítems del comprobante, con su importe", () => {
    const r = armarReciboDeCambio({ ...base, lineas: [{ ...base.lineas[0]!, cantidad: 2, precioUnitario: 60, descuentoUnitario: 10 }], diferencia: 20 });
    expect(r.lineas[0]).toMatchObject({ cantidad: 2, descripcion: "Blusa Emma", importe: 100, detalle: "Negro · Talla M" });
  });

  it("el pie del papel dice de qué compra sale y su nota de crédito; sin la compra, solo «Cambio»", () => {
    expect(armarReciboDeCambio({ ...base, diferencia: 20, compra: "Boleta B001-000002" }).cambio!.referencia).toBe(
      "Cambio de Boleta B001-000002 · Nota de crédito BC05-000012",
    );
    expect(armarReciboDeCambio({ ...base, diferencia: 20 }).cambio!.referencia).toBe("Cambio · Nota de crédito BC05-000012");
  });

  it("una venta de siempre no lleva el modo cambio", () => {
    expect(armarRecibo({ comprobante, sede: "Tienda Lima", cliente: base.cliente, lineas: [], pagos: [], tasaIgv: 0.18 }).cambio).toBeUndefined();
  });
});
