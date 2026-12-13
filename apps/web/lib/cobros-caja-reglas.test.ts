import { describe, expect, it } from "vitest";
import {
  agruparCobros,
  compararConElPapel,
  cuadresParaGuardar,
  cuandoFue,
  documentoDeCobro,
  enOrden,
  leerCobrosDeCaja,
  problemaDelPapel,
  resumenDeCobros,
  tituloDelGrupo,
  type CobroDeCaja,
  type MaquinaDeLaTienda,
} from "./cobros-caja-reglas";

const IZI = "izi";
const VEN = "ven";
const maquinas: MaquinaDeLaTienda[] = [
  { maquinaId: IZI, maquina: "Izipay", metodo: "qr" },
  { maquinaId: VEN, maquina: "Vendemás", metodo: "tarjeta" },
];
let n = 0;
const cobro = (c: Partial<CobroDeCaja>): CobroDeCaja => ({
  origen: "venta", pagoId: `p${++n}`, hora: "2026-12-12T16:00:00Z", metodo: "efectivo", monto: 10, maquinaId: null, maquina: null, prendas: 1, documento: "B006-000001", anulada: false, ...c,
});
const qr = (c: Partial<CobroDeCaja> = {}) => cobro({ metodo: "qr", maquinaId: IZI, maquina: "Izipay", ...c });

describe("agruparCobros", () => {
  it("separa por medio y por máquina, con el efectivo primero", () => {
    const grupos = agruparCobros({
      cobros: [cobro({ metodo: "tarjeta", maquinaId: IZI, maquina: "Izipay" }), qr(), cobro({}), cobro({ metodo: "tarjeta", maquinaId: VEN, maquina: "Vendemás" })],
      maquinas,
      cuadres: [],
    });
    expect(grupos.map(tituloDelGrupo)).toEqual(["Efectivo", "QR con Izipay", "Tarjeta con Izipay", "Tarjeta con Vendemás"]);
  });

  it("la máquina sale aunque no tenga cobros: el papel puede traer uno que aquí se anotó con otro medio", () => {
    const grupos = agruparCobros({ cobros: [cobro({})], maquinas, cuadres: [] });
    expect(grupos.map((g) => [g.clave, g.cobros.length, g.total])).toEqual([["efectivo", 1, 10], [`qr:${IZI}`, 0, 0], [`tarjeta:${VEN}`, 0, 0]]);
  });

  it("una venta de dos medios deja en cada grupo solo su parte", () => {
    const grupos = agruparCobros({ cobros: [cobro({ monto: 50 }), qr({ monto: 30 })], maquinas: [], cuadres: [] });
    expect(grupos.map((g) => g.total)).toEqual([50, 30]);
  });

  it("una anulada va aparte y no suma", () => {
    const [g] = agruparCobros({ cobros: [qr({ monto: 30, prendas: 2 }), qr({ monto: 99, prendas: 5, anulada: true })], maquinas: [], cuadres: [] });
    expect([g!.total, g!.prendas, g!.cobros.length, g!.anulados.length]).toEqual([30, 2, 1, 1]);
  });

  it("suma en céntimos y junta Yape con Plin", () => {
    const [g] = agruparCobros({ cobros: [cobro({ metodo: "yape", monto: 0.1 }), cobro({ metodo: "plin", monto: 0.2 })], maquinas: [], cuadres: [] });
    expect([g!.nombre, g!.total]).toEqual(["Yape o Plin", 0.3]);
  });

  it("cada grupo lleva el total del papel que se guardó para su máquina y su medio", () => {
    const cuadres = [{ maquinaId: IZI, maquina: "Izipay", metodo: "qr", montoPos: 40, montoSistema: 30 }];
    const grupos = agruparCobros({ cobros: [qr({ monto: 30 })], maquinas, cuadres });
    expect(grupos.map((g) => g.cuadre?.montoPos ?? null)).toEqual([40, null]);
  });
});

describe("resumenDeCobros", () => {
  it("cuenta y suma todos los grupos sin las anuladas", () => {
    const grupos = agruparCobros({ cobros: [cobro({ monto: 0.1 }), qr({ monto: 0.2 }), qr({ monto: 99, anulada: true })], maquinas, cuadres: [] });
    expect(resumenDeCobros(grupos)).toEqual({ cobros: 2, total: 0.3 });
    expect(resumenDeCobros([])).toEqual({ cobros: 0, total: 0 });
  });
});

describe("enOrden", () => {
  const filas = [qr({ monto: 1 }), qr({ monto: 2 }), qr({ monto: 3 })];
  it("el número es el puesto en la lista que se ve, en los dos sentidos", () => {
    expect(enOrden(filas, "primero").map((l) => [l.n, l.cobro.monto])).toEqual([[1, 1], [2, 2], [3, 3]]);
    expect(enOrden(filas, "ultimo").map((l) => [l.n, l.cobro.monto])).toEqual([[1, 3], [2, 2], [3, 1]]);
  });
  it("no toca la lista original", () => {
    enOrden(filas, "ultimo");
    expect(filas.map((f) => f.monto)).toEqual([1, 2, 3]);
  });
});

describe("textos de una línea", () => {
  it("la hora es la de Lima; el día solo si los cobros son de más de uno", () => {
    const hoy = [qr({ hora: "2026-12-12T16:04:00Z" })];
    expect(cuandoFue(hoy[0]!.hora, hoy)).toBe("11:04");
    const dos = [qr({ hora: "2026-12-11T23:30:00Z" }), ...hoy];
    expect(cuandoFue(dos[0]!.hora, dos)).toBe("11/12 18:30");
    // 03:30 UTC del 12 es 22:30 del 11 en Lima: un solo día, sin fecha.
    const noche = [qr({ hora: "2026-12-11T15:00:00Z" }), qr({ hora: "2026-12-12T03:30:00Z" })];
    expect(cuandoFue(noche[1]!.hora, noche)).toBe("22:30");
  });
  it("dice de dónde viene lo que no es una venta", () => {
    expect(documentoDeCobro({ origen: "venta", documento: "B006-000001" })).toBe("B006-000001");
    expect(documentoDeCobro({ origen: "venta", documento: null })).toBe("Sin boleta");
    expect(documentoDeCobro({ origen: "apartado", documento: "AP-7" })).toBe("Apartado AP-7");
    expect(documentoDeCobro({ origen: "cambio", documento: null })).toBe("Cambio");
  });
});

describe("compararConElPapel", () => {
  it("cuadra, al papel le sobra o al papel le falta", () => {
    expect(compararConElPapel("134.80", 134.8)).toEqual({ estado: "cuadra", diferencia: 0 });
    expect(compararConElPapel("1,200.50", 1200)).toEqual({ estado: "papel_mayor", diferencia: 0.5 });
    expect(compararConElPapel("100", 134.8)).toEqual({ estado: "papel_menor", diferencia: 34.8 });
  });
  it("vacío o ilegible no dice nada, y cero sí es un total", () => {
    expect(compararConElPapel("", 10)).toBeNull();
    expect(compararConElPapel("abc", 10)).toBeNull();
    expect(compararConElPapel("0", 10)).toEqual({ estado: "papel_menor", diferencia: 10 });
  });
});

describe("problemaDelPapel", () => {
  it("lo que no se entiende se dice, y ni se compara ni se guarda", () => {
    const grupos = agruparCobros({ cobros: [qr()], maquinas, cuadres: [] });
    for (const texto of ["abc", "-5", "1e5", "NaN", "999999999999"]) {
      expect(problemaDelPapel(texto), texto).not.toBeNull();
      expect(compararConElPapel(texto, 10), texto).toBeNull();
      expect(cuadresParaGuardar(grupos, { [`qr:${IZI}`]: texto }), texto).toEqual([]);
    }
  });
  it("vacío o un monto de verdad no molestan", () => {
    for (const texto of ["", "  ", "0", "369.70", "1,200.50"]) expect(problemaDelPapel(texto), texto).toBeNull();
  });
});

describe("cuadresParaGuardar", () => {
  it("solo lo escrito y solo de una máquina", () => {
    const grupos = agruparCobros({ cobros: [cobro({}), qr()], maquinas, cuadres: [] });
    expect(cuadresParaGuardar(grupos, { efectivo: "10", [`qr:${IZI}`]: "134.80", [`tarjeta:${VEN}`]: "" })).toEqual([{ maquina_id: IZI, metodo: "qr", monto: 134.8 }]);
    expect(cuadresParaGuardar(grupos, {})).toEqual([]);
  });
});

describe("leerCobrosDeCaja", () => {
  it("lee los montos que llegan como texto y descarta una máquina de otro medio", () => {
    const d = leerCobrosDeCaja({
      sede: "Tienda Lima", abierta_en: "2026-12-12T14:00:00Z", cerrada_en: null,
      cobros: [{ origen: "cambio", pago_id: "x", hora: "2026-12-12T16:00:00Z", metodo: "qr", monto: "12.50", maquina_id: IZI, maquina: "Izipay", prendas: 1, documento: null, anulada: false }],
      maquinas: [{ maquina_id: IZI, maquina: "Izipay", metodo: "yape" }],
      cuadres: [{ maquina_id: IZI, maquina: "Izipay", metodo: "qr", monto_pos: "12.50", monto_sistema: "12.50" }],
    });
    expect([d.cobros[0]!.monto, d.cobros[0]!.origen, d.maquinas.length, d.cuadres[0]!.montoPos]).toEqual([12.5, "cambio", 0, 12.5]);
  });
  it("una respuesta vacía no se cae", () => {
    expect(leerCobrosDeCaja(null).cobros).toEqual([]);
  });
});
