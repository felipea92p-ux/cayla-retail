import { describe, expect, it } from "vitest";
import { armarGrupos, buscarEnGrupos, cuandoEntro, cuantasDelGrupo, deQuien, diasDeIngreso, leerIngresosPorEnvio, tituloDelGrupo, type GrupoDeIngreso } from "./ingresos-envio-reglas";
import type { ModeloIngresado } from "./ingresos-reglas";

const modelo = (id: string, referencia: string, variantes: [string, string, number][]): ModeloIngresado => ({
  productoId: id,
  referencia,
  codigo: null,
  categoria: "Blusas",
  unidades: variantes.reduce((n, v) => n + v[2], 0),
  deStockInicial: 0,
  deRecepcion: 0,
  primerDia: "2026-12-01",
  ultimoDia: "2026-12-20",
  variantes: variantes.map(([varianteId, talla, unidades]) => ({ varianteId, color: "Rojo", colorHex: null, talla, unidades })),
  esNuevo: true,
  precioMin: 59,
  precioMax: 59,
  costoMin: null,
  costoMax: null,
});
const v = (variante_id: string, producto_id: string, unidades: number, dia = "2026-12-16", de_stock_inicial = 0) => ({ variante_id, producto_id, unidades, de_stock_inicial, primer_dia: dia, ultimo_dia: dia });
const envio = { clave: "envio:1", tipo: "envio", despacho_id: "1", numero: "ENV-000049", estado: "abierto", proveedores: ["Tejidos Norte"], por_confirmar: true, guias: ["T001-7"], primer_dia: "2026-12-16", ultimo_dia: "2026-12-19", unidades: 5, unidades_del_envio: 9, variantes: [v("a1", "A", 2), v("a2", "A", 2, "2026-12-19"), v("b1", "B", 1)] };
const carga = { clave: "carga:2026-12-15", tipo: "carga_inicial", despacho_id: null, numero: null, estado: null, proveedores: [], por_confirmar: false, guias: [], primer_dia: "2026-12-15", ultimo_dia: "2026-12-15", unidades: 3, unidades_del_envio: null, variantes: [v("a1", "A", 3, "2026-12-15", 3)] };
const MODELOS = [modelo("A", "Blusa Emma", [["a1", "S", 5], ["a2", "M", 2]]), modelo("B", "Falda Olas", [["b1", "S", 1]])];
const grupos = (): GrupoDeIngreso[] => armarGrupos(leerIngresosPorEnvio({ grupos: [envio, carga] })!, MODELOS);

describe("Ingresos por envío (ADR-0752)", () => {
  it("lo que no tiene la forma no se confunde con «no entró nada»", () => {
    expect(leerIngresosPorEnvio(null)).toBeNull();
    expect(leerIngresosPorEnvio({ grupos: "x" })).toBeNull();
    expect(leerIngresosPorEnvio({ grupos: [] })).toEqual([]);
    expect(leerIngresosPorEnvio({ grupos: [{ clave: "x", tipo: "otro" }, envio] })).toHaveLength(1);
  });
  it("cada grupo lleva SUS cantidades y días, con el nombre y el precio del modelo", () => {
    const [e, c] = grupos();
    const emma = e.modelos.find((m) => m.productoId === "A")!;
    expect(emma).toMatchObject({ referencia: "Blusa Emma", unidades: 4, deRecepcion: 4, precioMin: 59, primerDia: "2026-12-16", ultimoDia: "2026-12-19" });
    expect(emma.variantes.map((x) => [x.talla, x.unidades])).toEqual([["S", 2], ["M", 2]]);
    expect(c.modelos[0]).toMatchObject({ unidades: 3, deStockInicial: 3, deRecepcion: 0 });
    expect(e.modelos.reduce((n, m) => n + m.unidades, 0)).toBe(e.unidades);
  });
  it("un modelo que la otra lectura no trae no se dibuja a medias", () => {
    expect(armarGrupos(leerIngresosPorEnvio({ grupos: [envio] })!, [MODELOS[1]])[0].modelos).toHaveLength(1);
  });
  it("lo dice en frases", () => {
    const [e, c] = grupos();
    expect([tituloDelGrupo(e), tituloDelGrupo(c), tituloDelGrupo({ tipo: "sin_envio", numero: null })]).toEqual(["ENV-000049", "Stock inicial", "Sin envío"]);
    expect([deQuien(e), deQuien(c), deQuien({ ...e, proveedores: [] })]).toEqual(["Tejidos Norte y otro por confirmar", null, "Proveedor por confirmar"]);
    expect([cuandoEntro(e, "2026-12-22"), cuandoEntro(c, "2026-12-22")]).toEqual(["Entró del 16 al 19 de diciembre", null]);
    expect(cuandoEntro({ primerDia: "2026-11-30", ultimoDia: "2026-12-02" }, "2026-12-22")).toBe("Entró del 30 de noviembre al 2 de diciembre");
    expect(cuantasDelGrupo(e)).toEqual({ cifra: "5 de 9 prendas", nota: "El resto entró en otras fechas" });
    expect(cuantasDelGrupo(c)).toEqual({ cifra: "3 prendas", nota: null });
  });
  it("busca por envío, proveedor, guía o modelo; «49» es ENV-000049 y no ENV-000149", () => {
    const otro = { ...grupos()[0], clave: "envio:2", numero: "ENV-000149", guias: [] };
    const todos = [...grupos(), otro];
    expect(buscarEnGrupos(todos, "49").map((g) => g.numero)).toEqual(["ENV-000049"]);
    expect(buscarEnGrupos(todos, "env-000149").map((g) => g.numero)).toEqual(["ENV-000149"]);
    expect(buscarEnGrupos(todos, "t001-7")).toHaveLength(1);
    expect(buscarEnGrupos(todos, "tejidos").map((g) => g.modelos.length)).toEqual([2, 2]);
    const falda = buscarEnGrupos(todos, "falda");
    expect(falda.map((g) => [g.modelos.length, g.encontradas])).toEqual([[1, 1], [1, 1]]);
    expect(cuantasDelGrupo(falda[0]).cifra).toBe("1 de 5 prendas");
    expect(buscarEnGrupos(todos, "zapato")).toEqual([]);
    expect(buscarEnGrupos(todos, " ")).toHaveLength(3);
  });
  it("agrupa por el día en que empezó a entrar, con las prendas de ese día", () => {
    expect(diasDeIngreso(grupos()).map((d) => [d.dia, d.unidades, d.grupos.length])).toEqual([["2026-12-16", 5, 1], ["2026-12-15", 3, 1]]);
  });
});
