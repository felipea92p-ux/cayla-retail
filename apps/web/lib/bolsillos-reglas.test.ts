import { describe, expect, it } from "vitest";
import { bolsilloDe, cuentaDeLibre, desgloseDeTienes, detalleDeTienes, saldoEnBolsillos } from "./bolsillos-reglas";
import type { CuentaDinero } from "./cuentas-dinero-reglas";
import type { CajaCayla, CajaProxima } from "./caja-proxima-reglas";
import type { Proyeccion, SalidaProy } from "./flujo-caja-reglas";

const HOY = "2026-11-09";
const HASTA = "2026-11-23";

function caja(parcial: Partial<CajaCayla> = {}): CajaCayla {
  return {
    tipo: "cayla",
    hoy: HOY,
    hasta: HASTA,
    saldoHoy: 60_000,
    deClaudia: 4_000,
    porVolver: 1_000,
    minimo: 0,
    entra: 0,
    sale: 0,
    queda: 0,
    puntos: [],
    porSemana: false,
    mayores: [],
    bajaDelMinimo: null,
    sinPlata: null,
    masBajo: null,
    luego: null,
    titular: "",
    tono: "verde",
    provisional: false,
    faltan: [],
    sinPlanilla: false,
    ...parcial,
  };
}

let n = 0;
function salida(tipo: SalidaProy["tipo"], fecha: string, monto: number, extra: Partial<SalidaProy> = {}): SalidaProy {
  n += 1;
  return { tipo, id: `s${n}`, fecha, vence: fecha, titulo: `Pago ${n}`, detalle: "", clase: "", ubicacionId: null, unidad: null, monto, atrasada: false, ...extra };
}

function proyeccion(salidas: SalidaProy[]): Proyeccion {
  return { salidas } as unknown as Proyeccion;
}

const SALIDAS = [
  salida("planilla", "2026-11-15", 12_000),
  salida("aportes", "2026-11-15", 1_500),
  salida("impuesto", "2026-11-15", 3_000, { id: "igv:2026-10", titulo: "IGV de octubre" }),
  salida("impuesto", "2026-11-15", 500, { id: "renta:2026-10", titulo: "Renta de octubre" }),
  salida("vencimiento", "2026-11-10", 2_000, { titulo: "Textiles Andino", atrasada: true }),
  salida("vencimiento", "2026-11-20", 3_000, { titulo: "Confecciones del Sur" }),
  salida("fijo", "2026-11-12", 400, { titulo: "Luz" }),
  salida("nuevo", "2026-11-18", 100),
  // Fuera de la ventana: el IGV de noviembre se separa; el alquiler de diciembre no.
  salida("impuesto", "2026-12-15", 2_800, { id: "igv:2026-11", titulo: "IGV de noviembre" }),
  salida("fijo", "2026-12-01", 6_500, { titulo: "Alquiler" }),
];

describe("saldoEnBolsillos — Libre para usar (Felipe 2026-11-09: todo lo que tiene dueño)", () => {
  const s = saldoEnBolsillos({ caja: caja(), proyeccion: proyeccion(SALIDAS) });
  if (s.tipo !== "cayla") throw new Error("se esperaba la caja de CAYLA");

  it("«tienes» es lo que hay en las cuentas (con lo de CLAURE); lo que tienen las compradoras va aparte (ADR-0754)", () => {
    expect(s.tienes).toBe(64_000);
    expect(s.compradoras).toBe(1_000);
  });

  it("los bolsillos suman exactamente lo que no es libre", () => {
    const enBolsillos = s.bolsillos.reduce((a, b) => a + b.monto, 0);
    expect(Math.round((s.tienes - s.libre) * 100) / 100).toBe(Math.round(enBolsillos * 100) / 100);
  });

  it("resta los pagos de 14 días, CLAURE y el IGV que se va juntando; no lo que cae después", () => {
    // 64,000 − 4,000 − (12,000 + 1,500 + 3,000 + 500 + 2,000 + 3,000 + 400 + 100) − 2,800 = 34,700
    expect(s.libre).toBe(34_700);
    expect(s.bolsillos.flatMap((b) => b.pagos).some((p) => p.titulo === "Alquiler")).toBe(false);
  });

  it("cada pago cae en su bolsillo", () => {
    const de = (clave: string) => s.bolsillos.find((b) => b.clave === clave)?.monto;
    expect(de("equipo")).toBe(13_500);
    expect(de("sunat")).toBe(6_300);
    expect(de("proveedores")).toBe(5_000);
    expect(de("fijos")).toBe(400);
    expect(de("otros")).toBe(100);
    // Sin deuda con ninguna compradora no hay bolsillo suyo: lo que tienen ya no es parte de «tienes».
    expect(de("compras")).toBeUndefined();
    expect(de("claure")).toBe(4_000);
  });

  it("SUNAT dice lo que vence ahora y lo que se junta para el mes que viene", () => {
    const sunat = s.bolsillos.find((b) => b.clave === "sunat")!;
    expect(sunat.detalle).toContain("vence el 15 de noviembre");
    expect(sunat.detalle).toContain("IGV de noviembre");
    expect(sunat.detalle).toContain("15 de diciembre");
  });

  it("lo vencido va primero y se dice", () => {
    const prov = s.bolsillos.find((b) => b.clave === "proveedores")!;
    expect(prov.pagos[0]!.titulo).toBe("Textiles Andino");
    expect(prov.detalle).toBe("2 facturas · 1 vencida");
  });

  it("la cuenta de la hoja empieza en lo que tienes y termina en lo libre", () => {
    const filas = cuentaDeLibre(s);
    expect(filas[0]!.monto).toBe(64_000);
    expect(filas.at(-1)).toMatchObject({ total: true, monto: 34_700 });
    expect(Math.round(filas.slice(0, -1).reduce((a, f) => a + f.monto, 0))).toBe(34_700);
  });
});

describe("saldoEnBolsillos — los bordes", () => {
  it("si lo que tiene dueño pasa lo que hay, lo libre es negativo y dice cuánto falta", () => {
    const s = saldoEnBolsillos({ caja: caja({ saldoHoy: 5_000 }), proyeccion: proyeccion(SALIDAS) });
    if (s.tipo !== "cayla") throw new Error();
    expect(s.libre).toBeLessThan(0);
    expect(s.dicho).toContain("faltan");
  });

  it("la planilla que Dynamic ya pagó también se resta: ya salió", () => {
    const s = saldoEnBolsillos({ caja: caja(), proyeccion: proyeccion([]), planillaSinSalida: 9_000 });
    if (s.tipo !== "cayla") throw new Error();
    expect(s.bolsillos.find((b) => b.clave === "planilla")?.monto).toBe(9_000);
    expect(s.libre).toBe(64_000 - 4_000 - 9_000);
  });

  it("un bolsillo vacío no se dibuja", () => {
    const s = saldoEnBolsillos({ caja: caja({ deClaudia: 0, porVolver: 0 }), proyeccion: proyeccion([]) });
    if (s.tipo !== "cayla") throw new Error();
    expect(s.bolsillos).toEqual([]);
    expect(s.libre).toBe(60_000);
  });

  it("el IGV del mes que ya cae dentro de los 14 días va con los pagos, sin contarse dos veces", () => {
    const s = saldoEnBolsillos({
      caja: caja({ deClaudia: 0, porVolver: 0, hasta: "2026-12-16" }),
      proyeccion: proyeccion([salida("impuesto", "2026-12-15", 2_800, { id: "igv:2026-11", titulo: "IGV de noviembre" })]),
    });
    if (s.tipo !== "cayla") throw new Error();
    expect(s.bolsillos).toHaveLength(1);
    expect(s.libre).toBe(60_000 - 2_800);
  });

  it("mirando una sede no se reparten los bancos: solo su efectivo", () => {
    const sede: CajaProxima = { tipo: "sede", nombre: "Trujillo", vende: true, hoy: HOY, hasta: HASTA, efectivo: 1_250, entra: 0, sale: 0, mayores: [], titular: "", sinPlanilla: false };
    const s = saldoEnBolsillos({ caja: sede, proyeccion: null });
    expect(s).toMatchObject({ tipo: "sede", efectivo: 1_250 });
  });

  // ADR-0734: el Taller les vende a las tiendas, así que «no vende» ya es falso. Lo que sigue siendo cierto es que no les cobra a clientes:
  // la venta interna no mueve plata y por eso el Taller no tiene caja.
  it("el Taller no tiene caja porque no les cobra a clientes, no porque no venda", () => {
    const taller: CajaProxima = { tipo: "sede", nombre: "el Taller", vende: false, hoy: HOY, hasta: HASTA, efectivo: null, entra: 0, sale: 0, mayores: [], titular: "", sinPlanilla: false };
    const s = saldoEnBolsillos({ caja: taller, proyeccion: null });
    if (s.tipo !== "sede") throw new Error();
    expect(s.dicho).toBe("el Taller no les cobra a clientes: su plata vive en los bancos de CAYLA. Míralos con «Todas».");
    expect(s.dicho).not.toMatch(/no vende/);
  });

  it("sin la proyección o con la caja caída no inventa un número", () => {
    expect(saldoEnBolsillos({ caja: caja(), proyeccion: null }).tipo).toBe("sin_dato");
    expect(saldoEnBolsillos({ caja: { tipo: "falla", mensaje: "x" }, proyeccion: null })).toMatchObject({ tipo: "sin_dato", noSePudoLeer: true });
  });

  it("todo tipo de salida tiene bolsillo", () => {
    for (const t of ["vencimiento", "fijo", "planilla", "aportes", "impuesto", "nuevo"] as const) expect(bolsilloDe({ tipo: t })).toBeTruthy();
  });
});

// Examen de Finanzas 2026-10-27, tarea #1 (vivía en «¿Cuánto tienes?»): lo que tienes suma también lo que las máquinas de tarjeta y QR todavía no
// depositan, los fondos y la plata por rendir. La primera línea de la cuenta de «Libre» lo dice.
const texto = (s: string) => s.replace(/\u00a0/g, " ");
const cuenta = (tipo: CuentaDinero["tipo"], saldo: number | null, extra: Partial<CuentaDinero> = {}): CuentaDinero => ({
  id: `${tipo}-${saldo}`, nombre: tipo, tipo, cuentaContable: "", ubicacionId: null, ubicacionNombre: null, numero: null, saldo, archivada: false,
  soloDestino: false, cajaId: null, cajaAbierta: false, saldoDesde: null, ultimaConciliacion: null, ultimoAbono: null, orden: 0, ...extra,
});
const FONDO: CuentaDinero["tipo"] = "fondo";
// La composición real de producción del 27-oct-2026 (suma 99,569.56).
const HOY_27 = [cuenta("banco", 37648.5), cuenta("caja_fuerte", 3640.64), cuenta("cajon", 1607.9), cuenta("por_abonar", 56146.12), cuenta(FONDO, 500), cuenta("por_rendir", 26.4)];

describe("de qué está hecho lo que tienes", () => {
  it("separa lo que está a mano de lo que las máquinas todavía no depositan, de lo del líder y de lo por volver de compras", () => {
    // ADR-0754: «tienes» ya no suma los S/ 500 de la compradora (99,569.56 − 500).
    expect(desgloseDeTienes(HOY_27, 99069.56)).toEqual({ enMano: 42897.04, porAbonar: 56146.12, otros: 26.4, porVolver: 500, debesCompras: 0 });
    expect(texto(detalleDeTienes(desgloseDeTienes(HOY_27, 99069.56)))).toBe("A mano S/ 42,897, por llegar S/ 56,146 y con el líder S/ 26. Aparte, las compradoras tienen S/ 500.");
  });
  it("si las partes no suman lo que tienes, o falta una cuenta, no inventa un desglose", () => {
    expect(desgloseDeTienes(HOY_27, 90000)).toBeNull();
    expect(desgloseDeTienes(null, 100)).toBeNull();
    expect(desgloseDeTienes([cuenta("banco", 100), cuenta("cajon", null)], 100)).toBeNull();
    expect(detalleDeTienes(null)).toBe("Bancos, cajas y cajones.");
  });
  it("la tarjeta de crédito es deuda y no entra; una cuenta archivada con saldo sí cuenta", () => {
    const cuentas = [cuenta("banco", 1000), cuenta("tarjeta_credito", -300), cuenta("banco", 50, { archivada: true }), cuenta("por_abonar", 200)];
    expect(desgloseDeTienes(cuentas, 1250)).toEqual({ enMano: 1050, porAbonar: 200, otros: 0, porVolver: 0, debesCompras: 0 });
  });
  it("lo de las compradoras se dice aparte; lo que se les debe no entra aquí: sale en su bolsillo (ADR-0754)", () => {
    const d = desgloseDeTienes([cuenta("banco", 1000), cuenta(FONDO, 100), cuenta(FONDO, -30)], 1000);
    expect(d).toMatchObject({ porVolver: 100, debesCompras: -30 });
    expect(texto(detalleDeTienes(d))).toBe("Bancos, cajas y cajones. Aparte, las compradoras tienen S/ 100.");
  });
  it("si una compradora gastó de más, se lo debes: tiene su bolsillo y lo libre no cambia", () => {
    const cuentas = [cuenta("banco", 64_000), cuenta(FONDO, 1_000), cuenta(FONDO, -300)];
    // La base trae la deuda dentro de `saldoHoy` (60,000 − 300) y aparta solo lo que las compradoras tienen (`porVolver`).
    const s = saldoEnBolsillos({ caja: caja({ saldoHoy: 59_700 }), proyeccion: proyeccion([]), cuentas });
    if (s.tipo !== "cayla") throw new Error();
    expect([s.tienes, s.compradoras]).toEqual([64_000, 1_000]);
    expect(s.bolsillos.find((b) => b.clave === "compras")).toMatchObject({ nombre: "Les debes a las compradoras", monto: 300 });
    expect(s.libre).toBe(64_000 - 4_000 - 300);
  });
  it("la cuenta de «Libre» empieza diciendo de qué está hecho lo que tienes", () => {
    const s = saldoEnBolsillos({ caja: caja({ saldoHoy: 1200, deClaudia: 0, porVolver: 200 }), proyeccion: proyeccion([]), cuentas: [cuenta("banco", 1000), cuenta("por_abonar", 200), cuenta(FONDO, 200)] });
    if (s.tipo !== "cayla") throw new Error();
    expect(texto(cuentaDeLibre(s)[0]!.detalle)).toBe("A mano S/ 1,000 y por llegar S/ 200. Aparte, las compradoras tienen S/ 200.");
  });
});
