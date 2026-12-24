import { describe, expect, it } from "vitest";
import type { LotePendiente } from "./cuentas-dinero-reglas";
import { solesDeCentimos, type LineaExtracto } from "./extracto-interbank";
import { emparejarVendemas, lineasYaRegistradas, loteAnteriorDe } from "./emparejar-maquinas";

// Montos inventados (el repo es público). Vendemás: 2,30 % + IGV ≈ 2,71 %.
// Emparejar no mira con qué reconoce el banco cada línea: aquí van como en la tabla pegada de la web, sin nada.
const SIN_IDENTIDAD = { fechaProceso: null, correlativo: null, codigo: null, operacion: null, firme: false } as const;
const linea = (orden: number, fecha: string, centimos: number, tipo: LineaExtracto["tipo"] = "lote_vendemas"): LineaExtracto => ({
  orden,
  fecha,
  descripcion: "PAGO ESTABLECIMENTOS VISA",
  centimos,
  saldoCentimos: null,
  tipo,
  codigoComercio: null,
  ...SIN_IDENTIDAD,
});
const dia = (clave: string, fecha: string, bruto: number, sede = "Tienda TRU", esperado: number | null = Math.round(bruto * 2.714) / 100): LotePendiente => ({
  clave,
  fecha,
  ubicacionId: sede,
  ubicacionNombre: sede,
  medio: "tarjeta",
  bruto,
  dias: 1,
  nPagos: 1,
  esperado,
  diasHabiles: 1,
  atrasado: false,
  yaDepositado: 0,
});

describe("loteAnteriorDe", () => {
  it("el lote del lunes viene después del sábado; los demás, del día anterior", () => {
    expect(loteAnteriorDe("2026-11-09")).toBe("2026-11-07"); // lunes → sábado
    expect(loteAnteriorDe("2026-11-04")).toBe("2026-11-03"); // miércoles → martes
    expect(loteAnteriorDe("2026-11-07")).toBe("2026-11-06"); // sábado → viernes
  });
});

describe("emparejarVendemas", () => {
  it("el lote del día cubre lo cobrado el día anterior en las dos tiendas, y cuadra con la comisión normal", () => {
    // 1,000 cobrados el martes en dos tiendas; el miércoles llegan 972.86 (27.14 de comisión, la de la tarifa).
    const [p] = emparejarVendemas([linea(0, "2026-11-04", 97286)], [dia("tru", "2026-11-03", 600), dia("aqp", "2026-11-03", 400, "Tienda AQP")]);
    expect(p.estado).toBe("cuadra");
    expect(p.dias.map((d) => d.clave)).toEqual(["aqp", "tru"]);
    expect(p.brutoCentimos).toBe(100000);
    expect(p.comisionCentimos).toBe(2714);
    expect(p.motivo).toBeNull();
  });

  it("el lote del lunes junta el sábado y el domingo, no el viernes", () => {
    const [p] = emparejarVendemas([linea(0, "2026-11-09", 29186)], [dia("vie", "2026-11-06", 500), dia("sab", "2026-11-07", 100), dia("dom", "2026-11-08", 200)]);
    expect(p.dias.map((d) => d.clave)).toEqual(["sab", "dom"]);
    expect(p.estado).toBe("cuadra");
  });

  it("con el lote anterior en el extracto, la ventana empieza en su día (un feriado sin lote alarga el siguiente)", () => {
    // Lotes el lunes 2 y el miércoles 4 (el martes 3 fue feriado): el del miércoles cubre lunes y martes.
    const r = emparejarVendemas([linea(0, "2026-11-02", 9729), linea(1, "2026-11-04", 19457)], [dia("sab", "2026-10-31", 100), dia("lun", "2026-11-02", 100), dia("mar", "2026-11-03", 100)]);
    expect(r[0].dias.map((d) => d.clave)).toEqual(["sab"]);
    expect(r[1].dias.map((d) => d.clave)).toEqual(["lun", "mar"]);
  });

  it("un día se asigna a un solo lote, y un lote sin ventas pendientes lo dice (ya registrado u otra máquina)", () => {
    const r = emparejarVendemas([linea(0, "2026-11-04", 9729), linea(1, "2026-11-04", 9729)], [dia("mar", "2026-11-03", 100)]);
    expect(r[0].dias).toHaveLength(1);
    expect(r[1].estado).toBe("sin_ventas");
    expect(r[1].motivo).toContain("ya está registrado");
  });

  it("los días viejos fuera de la ventana no se cuelgan del primer lote", () => {
    const [p] = emparejarVendemas([linea(0, "2026-11-04", 9729)], [dia("viejo", "2026-10-28", 1000), dia("mar", "2026-11-03", 100)]);
    expect(p.dias.map((d) => d.clave)).toEqual(["mar"]);
  });

  it("si llegó más de lo cobrado, o la comisión se aleja de la tarifa, pide revisar (no lo da por bueno)", () => {
    const [mas] = emparejarVendemas([linea(0, "2026-11-04", 10500)], [dia("mar", "2026-11-03", 100)]);
    expect(mas.estado).toBe("revisar");
    expect(mas.motivo).toContain("más de lo que se cobró");
    // 100 cobrados y llegan 90: 10 % de comisión contra 2,7 % de la tarifa.
    const [rara] = emparejarVendemas([linea(0, "2026-11-04", 9000)], [dia("mar", "2026-11-03", 100)]);
    expect(rara.estado).toBe("revisar");
    expect(rara.motivo).toContain("la tarifa espera");
  });

  it("lo que falta no se registra como comisión: con la comisión muy por encima de la tarifa no hay botón", () => {
    // 100 cobrados y llegan 70: un cobro de ese día no llegó (o es de otra máquina). Registrarlo daría 30 de «comisión».
    const [p] = emparejarVendemas([linea(0, "2026-11-04", 7000)], [dia("mar", "2026-11-03", 100)]);
    expect(p.estado).toBe("revisar");
    expect(p.registrable).toBe(false);
    expect(p.motivo).toContain("No lo registres");
  });

  it("si la comisión sale por debajo de la tarifa, se puede registrar después de mirarlo; si cuadra, también", () => {
    const [promo] = emparejarVendemas([linea(0, "2026-11-04", 9950)], [dia("mar", "2026-11-03", 100)]);
    expect(promo.estado).toBe("revisar");
    expect(promo.registrable).toBe(true);
    const [normal] = emparejarVendemas([linea(0, "2026-11-04", 97286)], [dia("mar", "2026-11-03", 1000)]);
    expect(normal.registrable).toBe(true);
  });

  it("sin tarifa, una diferencia grande tampoco se registra como comisión", () => {
    const [p] = emparejarVendemas([linea(0, "2026-11-04", 7000)], [dia("mar", "2026-11-03", 100, "Tienda TRU", null)]);
    expect(p.estado).toBe("revisar");
    expect(p.registrable).toBe(false);
    const [chica] = emparejarVendemas([linea(0, "2026-11-04", 9700)], [dia("mar", "2026-11-03", 100, "Tienda TRU", null)]);
    expect(chica.estado).toBe("cuadra");
    expect(chica.registrable).toBe(true);
  });

  it("solo mira los lotes de Vendemás que entran", () => {
    expect(emparejarVendemas([linea(0, "2026-11-04", 9729, "qr_izipay"), linea(1, "2026-11-04", -9729)], [dia("mar", "2026-11-03", 100)])).toEqual([]);
  });
});

describe("lo que ya está registrado no se propone otra vez", () => {
  it("una línea con su depósito en el ERP (mismo día y monto) sale «ya registrado» y no se lleva días", () => {
    const r = emparejarVendemas([linea(0, "2026-11-04", 9729), linea(1, "2026-11-05", 9729)], [dia("mar", "2026-11-03", 100), dia("mie", "2026-11-04", 100)], [{ fecha: "2026-11-04", centimos: 9729 }]);
    expect(r[0].estado).toBe("ya_registrado");
    expect(r[0].dias).toEqual([]);
    expect(r[1].estado).toBe("cuadra");
    expect(r[1].dias.map((d) => d.clave)).toEqual(["mie"]);
  });
  it("cada depósito registrado tapa UNA línea: dos lotes iguales el mismo día y un solo depósito dejan uno por registrar", () => {
    const l = [linea(0, "2026-11-04", 9729), linea(1, "2026-11-04", 9729)];
    expect([...lineasYaRegistradas(l, [{ fecha: "2026-11-04", centimos: 9729 }])]).toEqual([0]);
    expect([...lineasYaRegistradas(l, [])]).toEqual([]);
    expect([...lineasYaRegistradas(l, [{ fecha: "2026-11-05", centimos: 9729 }])]).toEqual([]);
  });
});

// ---- Izipay ----------------------------------------------------------------------------------------------------------------------
import { emparejarIzipay, llaveDeEnvio, loteAnteriorIzipay, type PagoMaquina } from "./emparejar-maquinas";

const lq = (orden: number, fecha: string, centimos: number, tipo: LineaExtracto["tipo"] = "qr_izipay", codigo: string | null = null): LineaExtracto => ({
  orden,
  fecha,
  descripcion: tipo === "qr_izipay" ? ". Abono QR IBK" : `PAGO IZIPAY ${codigo}`,
  centimos,
  saldoCentimos: null,
  tipo,
  codigoComercio: codigo,
  ...SIN_IDENTIDAD,
});
// Un pago con la regla de la máquina: QR gratis hasta el 10; tarjeta (y QR dentro de un lote) 2,38 % + IGV redondeados por separado.
const comision = (c: number) => {
  const base = Math.round(c * 0.0238);
  return base + Math.round(base * 0.18);
};
const pq = (id: string, fecha: string, hora: string, monto: number, o: Partial<PagoMaquina> = {}): PagoMaquina => {
  const c = Math.round(monto * 100);
  const medio = o.medio ?? "qr";
  const gratis = medio === "qr" && Number(fecha.slice(8)) <= 10;
  return {
    origen: "venta_pago",
    origenId: id,
    clave: `cobros:${fecha}:${o.ubicacionId ?? "tru"}:${medio}`,
    fecha,
    hora: `${fecha}T${hora}:00-05:00`,
    ubicacionId: "tru",
    ubicacionNombre: "Tienda TRU",
    medio,
    montoCentimos: c,
    netoCentimos: gratis ? c : c - comision(c),
    netoTarjetaCentimos: c - comision(c),
    depositado: false,
    diaSinDetalle: false,
    ...o,
  };
};

describe("loteAnteriorIzipay", () => {
  it("Izipay no abona el fin de semana: el lote del lunes viene después del viernes", () => {
    expect(loteAnteriorIzipay("2026-11-09")).toBe("2026-11-06");
    expect(loteAnteriorIzipay("2026-11-05")).toBe("2026-11-04");
  });
});

describe("emparejarIzipay — QR sueltos", () => {
  it("cada línea con su QR, en orden de hora; lo que no llegó queda dicho y el depósito del día suma lo que llegó", () => {
    const r = emparejarIzipay(
      [lq(0, "2026-11-05", 4590), lq(1, "2026-11-05", 13980)],
      [pq("a", "2026-11-05", "10:15", 45.9), pq("b", "2026-11-05", "11:40", 89.9), pq("c", "2026-11-05", "18:55", 139.8)],
    );
    expect(r.propuestas).toHaveLength(1);
    expect(r.propuestas[0].pagos.map((p) => p.origenId)).toEqual(["a", "c"]);
    expect(r.propuestas[0].netoCentimos).toBe(18570);
    expect(r.propuestas[0].brutoCentimos).toBe(18570);
    expect(r.sinLlegar.map((p) => p.origenId)).toEqual(["b"]);
    expect(r.sinVenta).toEqual([]);
  });

  it("dos QR del mismo monto se emparejan en orden de hora (el empate se resuelve, no se adivina)", () => {
    const r = emparejarIzipay([lq(0, "2026-11-05", 4990)], [pq("tarde", "2026-11-05", "18:00", 49.9), pq("manana", "2026-11-05", "09:00", 49.9)]);
    expect(r.propuestas[0].pagos.map((p) => p.origenId)).toEqual(["manana"]);
    expect(r.sinLlegar.map((p) => p.origenId)).toEqual(["tarde"]);
  });

  it("pasado el día 10 llega neto: la línea calza con lo cobrado menos la comisión de ese pago", () => {
    const r = emparejarIzipay([lq(0, "2026-11-12", 9719)], [pq("a", "2026-11-12", "12:00", 100)]);
    expect(r.propuestas[0].pagos).toHaveLength(1);
    expect(r.propuestas[0].brutoCentimos - r.propuestas[0].netoCentimos).toBe(281);
  });

  it("un QR cobrado a medianoche puede llegar al día siguiente", () => {
    const r = emparejarIzipay([lq(0, "2026-11-06", 3500)], [pq("a", "2026-11-05", "23:58", 35)]);
    expect(r.propuestas[0].pagos.map((p) => p.origenId)).toEqual(["a"]);
    expect(r.propuestas[0].fecha).toBe("2026-11-06");
  });

  it("una línea sin venta se dice; una de un día ya depositado no se vuelve a ofrecer", () => {
    const r = emparejarIzipay(
      [lq(0, "2026-11-05", 2000), lq(1, "2026-11-04", 5500)],
      [pq("viejo", "2026-11-04", "12:00", 55, { diaSinDetalle: true }), pq("ya", "2026-11-05", "12:00", 20, { depositado: true })],
    );
    expect(r.propuestas).toEqual([]);
    expect(r.yaRegistradas.map((l) => l.orden)).toEqual([0, 1]);
    expect(r.sinVenta).toEqual([]);
    const s = emparejarIzipay([lq(0, "2026-11-05", 2000)], []);
    expect(s.sinVenta.map((l) => l.orden)).toEqual([0]);
  });
});

describe("emparejarIzipay — lotes de tarjeta", () => {
  it("el lote calza con la tarjeta de UNA tienda en su ventana (el del lunes junta viernes a domingo)", () => {
    const tarjetas = [pq("vie", "2026-11-06", "12:00", 200, { medio: "tarjeta" }), pq("dom", "2026-11-08", "12:00", 200, { medio: "tarjeta" }), pq("otra", "2026-11-08", "12:00", 200, { medio: "tarjeta", ubicacionId: "aqp", ubicacionNombre: "Tienda AQP" })];
    const neto = 2 * (20000 - comision(20000));
    const r = emparejarIzipay([lq(0, "2026-11-09", neto, "lote_izipay", "005800001")], tarjetas);
    const [p] = r.propuestas;
    expect(p.tipo).toBe("lote");
    expect(p.estado).toBe("cuadra");
    // Las dos tiendas suman lo mismo por separado: gana la primera que calza y la otra queda libre (sin emparejar a ciegas las dos).
    expect(p.pagos).toHaveLength(2);
    expect(new Set(p.pagos.map((x) => x.ubicacionId)).size).toBe(1);
  });

  it("un QR pagado con tarjeta llega en el lote, con la comisión de tarjeta aunque sea día gratis", () => {
    const r = emparejarIzipay([lq(0, "2026-11-06", 4590 - comision(4590), "lote_izipay", "005800001")], [pq("qr", "2026-11-05", "12:00", 45.9)]);
    expect(r.propuestas[0].pagos.map((p) => p.origenId)).toEqual(["qr"]);
    expect(r.sinLlegar).toEqual([]);
  });

  it("un lote que no calza no se propone: dice cuánto hay anotado y cuánto falta", () => {
    const r = emparejarIzipay([lq(0, "2026-11-06", 12345, "lote_izipay", "005800001")], [pq("t", "2026-11-05", "12:00", 200, { medio: "tarjeta" })]);
    expect(r.propuestas[0].estado).toBe("revisar");
    expect(r.propuestas[0].pagos).toEqual([]);
    expect(r.propuestas[0].motivo).toContain(`faltan ${solesDeCentimos(7093)}`);
  });

  it("el grande del día puede traer un QR pagado con tarjeta de una tienda, además de las tarjetas de todas", () => {
    const pagos = [pq("t", "2026-11-04", "11:00", 100, { medio: "tarjeta" }), pq("a", "2026-11-04", "12:00", 200, { medio: "tarjeta", ubicacionId: "aqp" }), pq("q", "2026-11-04", "13:00", 80)];
    const neto = pagos.reduce((s, p) => s + (p.netoTarjetaCentimos ?? 0), 0);
    const r = emparejarIzipay([lq(0, "2026-11-05", neto - 50, "lote_izipay", "005800001")], pagos);
    expect(r.propuestas[0].estado).toBe("cuadra");
    expect(r.propuestas[0].pagos.map((p) => p.origenId).sort()).toEqual(["a", "q", "t"]);
    expect(r.sinLlegar).toEqual([]);
  });

  it("un depósito ya anotado por el abono de todas las tiendas no se vuelve a ofrecer", () => {
    const pagos = [pq("t", "2026-11-04", "11:00", 100, { medio: "tarjeta", depositado: true }), pq("a", "2026-11-04", "12:00", 200, { medio: "tarjeta", ubicacionId: "aqp", depositado: true })];
    const r = emparejarIzipay([lq(0, "2026-11-05", 20000, "lote_izipay", "005800001"), lq(1, "2026-11-05", 9157, "lote_izipay", "005800001")], pagos, [{ fecha: "2026-11-05", centimos: 29157 }]);
    expect(r.propuestas.map((p) => p.estado)).toEqual(["ya_registrado", "ya_registrado"]);
  });

  it("un QR que llegó suelto no se cuenta otra vez dentro de un lote", () => {
    const r = emparejarIzipay(
      [lq(0, "2026-11-05", 4590), lq(1, "2026-11-06", 4590 - comision(4590), "lote_izipay", "005800001")],
      [pq("qr", "2026-11-05", "12:00", 45.9)],
    );
    expect(r.propuestas.find((p) => p.tipo === "qr")?.pagos.map((p) => p.origenId)).toEqual(["qr"]);
    expect(r.propuestas.find((p) => p.tipo === "lote")?.estado).toBe("sin_ventas");
  });
});

// El abono grande de tarjeta llega con el código de comercio de UNA tienda y junta lo de todas (ADR-0629, act. 2026-12-23).
describe("emparejarIzipay — el lote de tarjeta que junta todas las tiendas", () => {
  const tienda = (id: string) => ({ medio: "tarjeta" as const, ubicacionId: id, ubicacionNombre: `Tienda ${id.toUpperCase()}` });
  const delDia = [pq("t", "2026-11-04", "11:00", 100, tienda("tru")), pq("a", "2026-11-04", "12:00", 200, tienda("aqp")), pq("l", "2026-11-04", "13:00", 300, tienda("lim"))];
  const esperado = delDia.reduce((s, p) => s + (p.netoTarjetaCentimos ?? 0), 0); // 58,315 de 60,000
  const lote = (orden: number, centimos: number, codigo = "005800001", fecha = "2026-11-05") => lq(orden, fecha, centimos, "lote_izipay", codigo);

  it("junta lo cobrado el día hábil anterior en todas las tiendas, aunque una tarjeta pague un poco más de comisión", () => {
    const r = emparejarIzipay([lote(0, esperado - 150)], delDia);
    expect(r.propuestas).toHaveLength(1);
    const [p] = r.propuestas;
    expect(p.estado).toBe("cuadra");
    expect(p.pagos.map((x) => x.origenId)).toEqual(["t", "a", "l"]);
    expect(p.brutoCentimos).toBe(60000);
    expect(p.netoCentimos).toBe(esperado - 150);
    expect(p.motivo).toBeNull();
  });

  it("varias líneas del mismo código el mismo día son un solo depósito", () => {
    const r = emparejarIzipay([lote(0, 20000), lote(1, esperado - 20000)], delDia);
    expect(r.propuestas).toHaveLength(1);
    expect(r.propuestas[0].lineas.map((l) => l.orden)).toEqual([0, 1]);
    expect(r.propuestas[0].netoCentimos).toBe(esperado);
    expect(r.propuestas[0].pagos).toHaveLength(3);
  });

  it("el del lunes junta viernes, sábado y domingo de todas las tiendas", () => {
    const finDeSemana = [pq("vie", "2026-11-06", "12:00", 100, tienda("tru")), pq("sab", "2026-11-07", "12:00", 200, tienda("aqp")), pq("dom", "2026-11-08", "12:00", 300, tienda("lim"))];
    const neto = finDeSemana.reduce((s, p) => s + (p.netoTarjetaCentimos ?? 0), 0);
    const [p] = emparejarIzipay([lote(0, neto - 100, "005800001", "2026-11-09")], finDeSemana).propuestas;
    expect(p.estado).toBe("cuadra");
    expect(p.pagos).toHaveLength(3);
  });

  it("un abono chico con el código de otra tienda sale de esa tienda y el grande se lleva el resto", () => {
    const chico = pq("q", "2026-11-04", "18:00", 45, { ubicacionId: "lim", ubicacionNombre: "Tienda LIM" });
    const r = emparejarIzipay([lote(0, chico.netoTarjetaCentimos ?? 0, "005800004"), lote(1, esperado)], [...delDia, chico]);
    expect(r.propuestas.map((p) => [p.netoCentimos, p.pagos.map((x) => x.origenId)])).toEqual([
      [chico.netoTarjetaCentimos, ["q"]],
      [esperado, ["t", "a", "l"]],
    ]);
  });

  it("si llegó más de lo anotado con tarjeta, no se ofrece registrarlo: faltan ventas por anotar", () => {
    const [p] = emparejarIzipay([lote(0, 75000)], delDia).propuestas;
    expect(p.estado).toBe("revisar");
    expect(p.pagos).toEqual([]);
    expect(p.motivo).toContain(solesDeCentimos(60000));
    expect(p.motivo).toContain("todas las tiendas");
  });

  it("si falta dinero, no se vuelve comisión", () => {
    const [p] = emparejarIzipay([lote(0, 54000)], delDia).propuestas;
    expect(p.estado).toBe("revisar");
    expect(p.pagos).toEqual([]);
    expect(p.motivo).toContain("No lo registres como comisión");
  });

  it("si la comisión saldría mucho menor que la tarifa, tampoco se ofrece", () => {
    const [p] = emparejarIzipay([lote(0, 59900)], delDia).propuestas;
    expect(p.estado).toBe("revisar");
    expect(p.pagos).toEqual([]);
  });
});

describe("emparejarIzipay — una línea del banco que ya usó un depósito no se vuelve a ofrecer", () => {
  const hecho = (fecha: string, centimos: number) => ({ fecha, centimos });

  it("dos cobros del mismo monto y una sola línea ya depositada: el segundo cobro queda como «no llegó»", () => {
    const r = emparejarIzipay(
      [lq(0, "2026-11-05", 3500)],
      [pq("a", "2026-11-05", "10:00", 35, { depositado: true }), pq("b", "2026-11-05", "12:00", 35)],
      [hecho("2026-11-05", 3500)],
    );
    expect(r.propuestas).toEqual([]);
    expect(r.yaRegistradas.map((l) => l.orden)).toEqual([0]);
    expect(r.sinLlegar.map((p) => p.origenId)).toEqual(["b"]);
  });

  it("un depósito por días (sin detalle) de dos abonos: ninguno de los dos se ofrece a otro cobro del mismo monto", () => {
    const r = emparejarIzipay(
      [lq(0, "2026-11-05", 3500), lq(1, "2026-11-05", 4200)],
      [pq("a", "2026-11-05", "10:00", 35, { diaSinDetalle: true }), pq("b", "2026-11-05", "11:00", 42, { diaSinDetalle: true }), pq("c", "2026-11-05", "18:00", 35, { ubicacionId: "aqp", ubicacionNombre: "Tienda AQP" })],
      [hecho("2026-11-05", 7700)],
    );
    expect(r.propuestas).toEqual([]);
    expect(r.yaRegistradas.map((l) => l.orden)).toEqual([0, 1]);
    expect(r.sinLlegar.map((p) => p.origenId)).toEqual(["c"]);
  });

  it("de dos líneas iguales y un depósito, solo una queda usada: la otra se sigue proponiendo", () => {
    const r = emparejarIzipay(
      [lq(0, "2026-11-05", 3500), lq(1, "2026-11-05", 3500)],
      [pq("a", "2026-11-05", "10:00", 35, { depositado: true }), pq("b", "2026-11-05", "12:00", 35)],
      [hecho("2026-11-05", 3500)],
    );
    expect(r.yaRegistradas).toHaveLength(1);
    expect(r.propuestas).toHaveLength(1);
    expect(r.propuestas[0].pagos.map((p) => p.origenId)).toEqual(["b"]);
  });

  it("un depósito anotado otro día (hoy, por ejemplo) igual deja usadas las líneas de sus cobros", () => {
    const r = emparejarIzipay(
      [lq(0, "2026-11-05", 3500)],
      [pq("a", "2026-11-05", "10:00", 35, { depositado: true }), pq("b", "2026-11-05", "12:00", 35)],
      [hecho("2026-11-07", 3500)],
    );
    expect(r.propuestas).toEqual([]);
    expect(r.yaRegistradas.map((l) => l.orden)).toEqual([0]);
  });

  it("un depósito que no calza línea por línea deja ese día en duda: no se propone nada de él", () => {
    const r = emparejarIzipay(
      [lq(0, "2026-11-05", 3500), lq(1, "2026-11-05", 4200)],
      [pq("a", "2026-11-05", "10:00", 35), pq("b", "2026-11-05", "11:00", 42)],
      [hecho("2026-11-05", 5000)],
    );
    expect(r.propuestas).toEqual([]);
    expect(r.sinVenta).toEqual([]);
    expect(r.enDuda).toEqual([{ fecha: "2026-11-05", centimos: 5000, lineas: 2 }]);
  });

  it("un lote que ya está en un depósito sale «ya registrado» aunque las tarjetas sin depositar sumen lo mismo", () => {
    const neto = 20000 - comision(20000);
    const r = emparejarIzipay(
      [lq(0, "2026-11-06", neto, "lote_izipay", "005800001")],
      [pq("t", "2026-11-05", "12:00", 200, { medio: "tarjeta" })],
      [hecho("2026-11-06", neto)],
    );
    expect(r.propuestas.map((p) => p.estado)).toEqual(["ya_registrado"]);
    expect(r.propuestas[0].pagos).toEqual([]);
  });

  it("un lote sin depósito no sale «ya registrado» solo porque algo de su ventana sí lo está", () => {
    const r = emparejarIzipay(
      [lq(0, "2026-11-06", 12345, "lote_izipay", "005800001")],
      [pq("q", "2026-11-05", "12:00", 35, { depositado: true }), pq("t", "2026-11-05", "12:00", 200, { medio: "tarjeta" })],
      [],
    );
    expect(r.propuestas[0].estado).toBe("revisar");
    expect(r.propuestas[0].pagos).toEqual([]);
    expect(r.propuestas[0].motivo).toContain("anotado con otra fecha");
  });
});

describe("la marca de un envío es de lo que se manda, no del día", () => {
  it("el QR que queda del mismo día tras registrar otro lleva una marca distinta", () => {
    const antes = emparejarIzipay([lq(0, "2026-11-05", 3500)], [pq("a", "2026-11-05", "10:00", 35), pq("b", "2026-11-05", "12:00", 42)]);
    const despues = emparejarIzipay(
      [lq(0, "2026-11-05", 3500), lq(1, "2026-11-05", 4200)],
      [pq("a", "2026-11-05", "10:00", 35, { depositado: true }), pq("b", "2026-11-05", "12:00", 42)],
      [{ fecha: "2026-11-05", centimos: 3500 }],
    );
    expect(antes.propuestas[0].clave).toBe(despues.propuestas[0].clave);
    expect(llaveDeEnvio(antes.propuestas[0])).not.toBe(llaveDeEnvio(despues.propuestas[0]));
    // El mismo envío, otra vez (un reintento), es la misma marca.
    expect(llaveDeEnvio(despues.propuestas[0])).toBe(llaveDeEnvio(structuredClone(despues.propuestas[0])));
  });
});
