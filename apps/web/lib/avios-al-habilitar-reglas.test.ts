import { describe, expect, it } from "vitest";
import {
  aviosQueSalen,
  detalleDelDeshacer,
  detalleDelTermine,
  fraseDeAviosSalidos,
  fraseDeLoQueVolvio,
  leerAviosDelEnvio,
  lineaDeAvios,
  redondearMeta,
  type AvioQueSale,
} from "./avios-al-habilitar-reglas";
import type { FasePagina, FaseVariante, InsumoPagina } from "./orden-pagina-reglas";

// Ejemplo inventado: una orden con dos colores (C1 y C2), un Botón del color C1 (1 por prenda) y una Etiqueta para todas (0,5 por prenda).
const insumo = (parche: Partial<InsumoPagina> = {}): InsumoPagina => ({
  id: "pi-1", insumoId: "boton", nombre: "Botón", tipo: "avio", unidad: "unidad", colorCodigo: "C1", colorNombre: "Negro", consumoPorPrenda: 1, esComplemento: false, cantidadPlan: 20, usado: 0, saldo: 100, comprometidoOtras: 0, enCamino: 0, atrasado: 0, pedidos: [], ...parche,
});
const boton = (parche: Partial<InsumoPagina> = {}) => insumo(parche);
const etiqueta = (parche: Partial<InsumoPagina> = {}) => insumo({ id: "pi-2", insumoId: "etiqueta", nombre: "Etiqueta", colorCodigo: null, colorNombre: null, consumoPorPrenda: 0.5, cantidadPlan: 15, ...parche });
const tela = insumo({ id: "pi-3", insumoId: "drill", nombre: "Drill", tipo: "tela", unidad: "metro", consumoPorPrenda: 1.2, cantidadPlan: 36 });

const lineas = [
  { varianteId: "v1", colorCodigo: "C1" },
  { varianteId: "v2", colorCodigo: "C2" },
];
const variante = (varianteId: string, hechas: number): FaseVariante => ({
  varianteId, plan: null, entrada: 0, hechas, salieron: 0, volvieronBuenas: 0, segundas: 0, faltantes: 0, afuera: 0, fallasSegundas: 0, fallasPerdidas: 0,
});
const fase = (hechas: Record<string, number> = {}, parche: Partial<Pick<FasePagina, "clave" | "quien">> = {}): Pick<FasePagina, "clave" | "quien" | "porVariante"> => ({
  clave: "habilitado", quien: "taller", porVariante: [variante("v1", hechas.v1 ?? 0), variante("v2", hechas.v2 ?? 0)], ...parche,
});
const anotar = (v1: number, v2 = 0) => [
  { variante_id: "v1", cantidad: v1 },
  { variante_id: "v2", cantidad: v2 },
].filter((l) => l.cantidad > 0);

describe("aviosQueSalen: lo que sale del estante al anotar el Habilitado (la regla de la base)", () => {
  it("fuera del Habilitado del Taller no sale nada", () => {
    expect(aviosQueSalen([boton()], lineas, fase({}, { clave: "costura" }), anotar(10))).toEqual([]);
    expect(aviosQueSalen([boton()], lineas, fase({}, { quien: "servicio" }), anotar(10))).toEqual([]);
  });
  it("sin avíos declarados no sale nada (la tela no cuenta)", () => {
    expect(aviosQueSalen([tela], lineas, fase(), anotar(10))).toEqual([]);
  });
  it("el primer Habilitado: el Botón solo por las prendas de su color, la Etiqueta por todas y hacia arriba", () => {
    expect(aviosQueSalen([boton(), etiqueta()], lineas, fase(), anotar(10, 3))).toEqual([
      { insumoId: "boton", nombre: "Botón", unidad: "unidad", sale: 10, falta: 0 },
      { insumoId: "etiqueta", nombre: "Etiqueta", unidad: "unidad", sale: 7, falta: 0 },
    ]);
  });
  it("el segundo Habilitado: sale solo lo que suma, no lo que ya salió", () => {
    expect(aviosQueSalen([boton({ usado: 10 })], lineas, fase({ v1: 10 }), anotar(5))).toEqual([{ insumoId: "boton", nombre: "Botón", unidad: "unidad", sale: 5, falta: 0 }]);
  });
  it("prendas de otro color no mueven al Botón de C1", () => {
    expect(aviosQueSalen([boton(), etiqueta()], lineas, fase(), anotar(0, 4)).map((a) => a.insumoId)).toEqual(["etiqueta"]);
  });
  it("si la meta no sube con el redondeo, no sale nada (0,5 × 3 = 2 y 0,5 × 4 = 2)", () => {
    expect(aviosQueSalen([etiqueta({ usado: 2 })], lineas, fase({ v1: 3 }), anotar(1))).toEqual([]);
  });
  it("el estante corto no frena: sale lo que hay y el resto queda como faltante", () => {
    expect(aviosQueSalen([boton({ saldo: 3 })], lineas, fase(), anotar(10))).toEqual([{ insumoId: "boton", nombre: "Botón", unidad: "unidad", sale: 3, falta: 7 }]);
  });
  it("un saldo negativo cuenta como estante vacío", () => {
    expect(aviosQueSalen([boton({ saldo: -2 })], lineas, fase(), anotar(4))).toEqual([{ insumoId: "boton", nombre: "Botón", unidad: "unidad", sale: 0, falta: 4 }]);
  });
  it("lo que faltó la vez anterior sale junto con el Habilitado que sigue", () => {
    expect(aviosQueSalen([boton({ usado: 5 })], lineas, fase({ v1: 10 }), anotar(5))).toEqual([{ insumoId: "boton", nombre: "Botón", unidad: "unidad", sale: 10, falta: 0 }]);
  });
  it("si la orden ya usó más que la meta (se anotó a mano), no sale nada", () => {
    expect(aviosQueSalen([boton({ usado: 30 })], lineas, fase({ v1: 10 }), anotar(5))).toEqual([]);
  });
  it("un avío en dos colores suma sus filas en una sola meta, con un solo usado y un solo saldo", () => {
    const hiloC1 = insumo({ id: "pi-4", insumoId: "hilo", nombre: "Hilo", unidad: "cono", colorCodigo: "C1", consumoPorPrenda: 0.1, saldo: 50 });
    const hiloC2 = insumo({ id: "pi-5", insumoId: "hilo", nombre: "Hilo", unidad: "cono", colorCodigo: "C2", consumoPorPrenda: 0.1, saldo: 50 });
    // 0,1 × 12 + 0,1 × 9 = 2,1 → 3 conos (hacia arriba sobre la suma, no por fila).
    expect(aviosQueSalen([hiloC1, hiloC2], lineas, fase(), anotar(12, 9))).toEqual([{ insumoId: "hilo", nombre: "Hilo", unidad: "cono", sale: 3, falta: 0 }]);
  });
  it("lo que se mide (metros) va a 3 decimales y no se redondea hacia arriba", () => {
    const cinta = insumo({ insumoId: "cinta", nombre: "Cinta", unidad: "metro", colorCodigo: null, consumoPorPrenda: 0.333, saldo: 0.5 });
    expect(aviosQueSalen([cinta], lineas, fase(), anotar(3))).toEqual([{ insumoId: "cinta", nombre: "Cinta", unidad: "metro", sale: 0.5, falta: 0.499 }]);
  });
  it("las anotadas en cero o negativas no suman", () => {
    expect(aviosQueSalen([boton()], lineas, fase(), [{ variante_id: "v1", cantidad: -3 }])).toEqual([]);
  });
});

describe("redondearMeta: el mismo redondeo que la base", () => {
  it("lo que se cuenta entero va hacia arriba, sin el ruido de la coma flotante", () => {
    expect(redondearMeta(1.1 * 10, "unidad")).toBe(11);
    expect(redondearMeta(1.5, "par")).toBe(2);
    expect(redondearMeta(0.1 * 3, "docena")).toBe(1);
  });
  it("lo que se mide va a 3 decimales", () => {
    expect(redondearMeta(0.12345, "metro")).toBe(0.123);
    expect(redondearMeta(2.0005, "kilo")).toBe(2.001);
  });
});

const sale = (nombre: string, s: number, falta = 0): AvioQueSale => ({ insumoId: nombre, nombre, unidad: "unidad", sale: s, falta });
const palabras = (t: string) => t.trim().split(/\s+/).length;

describe("lineaDeAvios: la línea corta de la hoja", () => {
  it("sin nada que salga, no hay línea", () => {
    expect(lineaDeAvios([])).toBeNull();
  });
  it("un avío que alcanza: lo nombra, en 8 palabras o menos", () => {
    const l = lineaDeAvios([sale("Botón", 10)]);
    expect(l).toMatchObject({ tono: "info", texto: "Salen del estante 10 und de Botón" });
    expect(palabras(l!.texto)).toBeLessThanOrEqual(8);
  });
  it("varios avíos que alcanzan: los cuenta y la lista va detrás del «?»", () => {
    const l = lineaDeAvios([sale("Botón", 10), sale("Etiqueta", 7)]);
    expect(l).toEqual({ tono: "info", texto: "Salen del estante 2 avíos", explicacion: "Al anotar el Habilitado salen del estante los avíos de estas prendas: 10 und de Botón y 7 und de Etiqueta." });
  });
  it("un faltante va en tono de atención y dice qué falta", () => {
    const l = lineaDeAvios([sale("Botón", 3, 7), sale("Etiqueta", 7)]);
    expect(l?.tono).toBe("atencion");
    expect(l?.texto).toBe("Faltan 7 und de Botón en el estante");
    expect(l?.explicacion).toContain("3 und de Botón, faltan 7 und y 7 und de Etiqueta");
    expect(l?.explicacion).toContain("no frena nada");
  });
  it("varios faltantes se cuentan", () => {
    expect(lineaDeAvios([sale("Botón", 0, 7), sale("Etiqueta", 1, 2)])?.texto).toBe("Faltan 2 avíos en el estante");
    expect(lineaDeAvios([sale("Botón", 0, 7)])?.explicacion).toContain("nada de Botón, faltan 7 und");
  });
});

describe("leerAviosDelEnvio: la clave `avios` de la respuesta de la base", () => {
  it("lee números y textos numéricos", () => {
    expect(leerAviosDelEnvio({ avios: [{ insumo_id: "b", nombre: "Botón", unidad: "unidad", cantidad: 5, falto: "15" }] })).toEqual([{ insumoId: "b", nombre: "Botón", unidad: "unidad", salio: 5, falto: 15 }]);
  });
  it("lo que no se entiende o no movió nada se descarta, sin caerse", () => {
    expect(leerAviosDelEnvio(null)).toEqual([]);
    expect(leerAviosDelEnvio({})).toEqual([]);
    expect(leerAviosDelEnvio({ avios: "x" })).toEqual([]);
    expect(leerAviosDelEnvio({ avios: [null, { nombre: "" }, { nombre: "Botón", cantidad: 0, falto: 0 }, { nombre: "Etiqueta", cantidad: "abc" }] })).toEqual([]);
  });
});

describe("las frases del aviso de éxito, sin «·»", () => {
  const b = { insumoId: "b", nombre: "Botón", unidad: "unidad" };
  it("lo que salió y lo que faltó", () => {
    expect(fraseDeAviosSalidos([])).toBeNull();
    expect(fraseDeAviosSalidos([{ ...b, salio: 20, falto: 0 }, { ...b, nombre: "Etiqueta", salio: 10, falto: 0 }])).toBe("Salieron del estante 20 und de Botón y 10 und de Etiqueta");
    expect(fraseDeAviosSalidos([{ ...b, salio: 0, falto: 15 }])).toBe("Faltaron en el estante 15 und de Botón");
    expect(fraseDeAviosSalidos([{ ...b, salio: 5, falto: 15 }])).toBe("Salieron del estante 5 und de Botón; faltaron 15 und de Botón");
  });
  it("el detalle de «Terminé» va en frases", () => {
    expect(detalleDelTermine({ numeroTexto: "OP-000012", referencia: "Pantalón Lía", conFalla: 0, usaste: null, avios: [] })).toBe("OP-000012 de Pantalón Lía");
    expect(detalleDelTermine({ numeroTexto: "OP-000012", referencia: "Pantalón Lía", conFalla: 3, usaste: "Usaste 33 m de Drill", avios: [{ ...b, salio: 20, falto: 0 }] })).toBe(
      "OP-000012 de Pantalón Lía (3 con falla). Usaste 33 m de Drill. Salieron del estante 20 und de Botón"
    );
  });
  it("lo que vuelve al deshacer", () => {
    expect(fraseDeLoQueVolvio({ tela: false, avios: false })).toBeNull();
    expect(detalleDelDeshacer("OP-000012", { tela: false, avios: false })).toBe("OP-000012");
    expect(detalleDelDeshacer("OP-000012", { tela: true, avios: false })).toBe("OP-000012. La tela volvió al estante");
    expect(detalleDelDeshacer("OP-000012", { tela: false, avios: true })).toBe("OP-000012. Los avíos volvieron al estante");
    expect(detalleDelDeshacer("OP-000012", { tela: true, avios: true })).toBe("OP-000012. La tela y los avíos volvieron al estante");
  });
  it("ninguna frase lleva «·»", () => {
    const frases = [
      lineaDeAvios([sale("Botón", 3, 7), sale("Etiqueta", 7)])!.texto,
      lineaDeAvios([sale("Botón", 3, 7), sale("Etiqueta", 7)])!.explicacion,
      fraseDeAviosSalidos([{ ...b, salio: 5, falto: 15 }])!,
      detalleDelTermine({ numeroTexto: "OP-1", referencia: "Lía", conFalla: 2, usaste: "Usaste 1 m de Drill", avios: [{ ...b, salio: 1, falto: 1 }] }),
      detalleDelDeshacer("OP-1", { tela: true, avios: true }),
    ];
    for (const f of frases) expect(f).not.toContain("·");
  });
});
