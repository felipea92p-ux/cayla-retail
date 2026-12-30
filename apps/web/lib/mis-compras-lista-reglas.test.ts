import { describe, expect, it } from "vitest";
import { historialDeLaCompradora, leerMiPlata, movimientosDeLaCompradora, type MiPlata } from "./mi-plata-reglas";
import { cortar, diasPlegados, filaDeEnvio, filasDeMovimientos, filasDeRondas, filtrarEnviosMios, filtrarMovimientos, filtrarRondas, filtrosDeEnvios, filtrosDeMovimientos, nombreDelFiltro, porDia, stickersPorEnvio, vistaDeLaDireccion } from "./mis-compras-lista-reglas";
import { vozDe } from "./mis-compras-portada-reglas";
import { leerMisEnvios, type EnvioMio } from "./mis-envios-reglas";

const HOY = "2026-12-29";
const LIMA = "10000000-0000-4000-8000-000000000001";
const bolsa = (sticker: string, tienda: string, prendas: number, marca: string, envio: string | null = null) => ({ id: `b${sticker}`, tienda, sticker, prendas, monto: 100, marca, envio });
const compra = (id: string, mas: Record<string, unknown> = {}) => ({
  id, proveedor: "Temu SAC", tipo: "nota_venta", monto: 500, pagado: 500, estado: "por_completar", fecha: HOY, creado_en: `${HOY}T15:00:00Z`, ronda_id: "r1", ronda: "RC-000011", prendas: 0, tiendas: [], por_mandar: [], bolsas: [], ...mas,
});
const plata = (id: string, creado: string, mas: Record<string, unknown> = {}) => ({ id, medio: "yape_plin", monto: 100, estado: "confirmada", creado_en: creado, ronda_id: "r1", ...mas });
const leer = (mas: Record<string, unknown>): MiPlata =>
  leerMiPlata({ persona: true, saldo: 500, por_confirmar: 0, compras_por_completar: 0, gastos_por_completar: 0, compras: [], gastos: [], anotada: [], por_mandar: [], hoy: { fecha: HOY }, ronda: { abierta: { id: "r1", numero: 11, texto: "RC-000011", abierta_en: "2026-12-26T13:00:00Z", dieron: 0, gastaste: 0, compras: 0, prendas: 0 }, ultima_cerrada: null, cerradas: [] }, ...mas })!;
const YO = vozDe(null);
const MARCAS = new Map([["c1", ["Volga"]], ["c2", ["MOA", "Temu"]]]);

const PLATA = leer({
  compras: [
    compra("c1", { tiendas: ["Tienda Trujillo"], bolsas: [bolsa("0411", "Tienda Trujillo", 24, "Volga", "ENV-000120")] }),
    compra("c2", { monto: 620, pagado: 500, creado_en: "2026-12-28T15:00:00Z", tiendas: ["Tienda Trujillo", "Tienda Lima"], por_mandar: ["Tienda Lima"], bolsas: [bolsa("0412", "Tienda Trujillo", 20, "MOA", "ENV-000120"), bolsa("0413", "Tienda Lima", 20, "Temu")] }),
    compra("c3", { proveedor: "Rosa Quispe", pagado: 0, creado_en: "2026-12-28T14:00:00Z", prendas: 6, tiendas: ["Tienda Lima"], por_mandar: ["Tienda Lima"] }),
  ],
  gastos: [{ id: "g1", concepto: "taxi", nota: null, monto: 18, por_completar: false, fecha: HOY, creado_en: `${HOY}T16:00:00Z`, ronda_id: "r1", ronda: "RC-000011", con_foto: false }],
  anotada: [plata("p1", `${HOY}T13:00:00Z`), plata("p2", `${HOY}T13:10:00Z`), plata("p3", `${HOY}T13:20:00Z`, { estado: "por_confirmar" })],
});
const filas = () => filasDeMovimientos(movimientosDeLaCompradora(PLATA, new Map(), MARCAS).actuales, PLATA, MARCAS, YO);
const una = (clave: string) => filas().find((f) => f.clave === clave)!;

describe("lo de la ronda", () => {
  it("cada compra dice su marca, sus prendas, a dónde van y sus stickers", () => {
    expect(una("compra-c1")).toMatchObject({ titulo: "Volga", cuantas: "24 prendas", adonde: "a Trujillo", faltaMandar: false, monto: "−500.00", saldo: null, stickers: [{ texto: "0411", salio: true }] });
    expect(una("compra-c2")).toMatchObject({ faltaMandar: true, monto: "−500.00", saldo: "Compras paga 120.00" });
    expect(una("compra-c2").stickers.map((s) => s.salio)).toEqual([true, false]);
  });
  it("una compra sin marca dice su proveedor, y una sin pagar lo dice", () => {
    expect(una("compra-c3")).toMatchObject({ titulo: "Rosa Quispe", cuantas: "6 prendas", stickers: [], monto: "Sin pagar" });
  });
  it("va por día, con lo que salió, y junta tres platas o más del mismo día", () => {
    const [hoy, ayer] = porDia(filas(), HOY);
    expect(hoy).toMatchObject({ nombre: "Hoy, martes 29 de diciembre", resumen: "1 compra, 24 prendas", salio: "−518.00" });
    expect(hoy.filas[0]).toMatchObject({ tipo: "juntas", total: "+300.00" });
    expect(hoy.filas).toHaveLength(3);
    expect(ayer.nombre).toBe("Ayer, lunes 28 de diciembre");
  });
  it("ningún movimiento se pierde al agrupar", () => {
    const juntas = porDia(filas(), HOY).flatMap((d) => d.filas).flatMap((f) => (f.tipo === "una" ? [f.fila.clave] : f.filas.map((x) => x.clave)));
    expect(juntas.sort()).toEqual(filas().map((f) => f.clave).sort());
  });
  it("con poco anotado nada nace plegado; con mucho, todo menos los dos últimos días", () => {
    expect(diasPlegados(porDia(filas(), HOY))).toEqual([]);
    const muchos = leer({ compras: Array.from({ length: 20 }, (_, i) => compra(`m${i}`, { creado_en: `2026-12-${String(26 + (i % 4)).padStart(2, "0")}T15:00:00Z` })) });
    const dias = porDia(filasDeMovimientos(movimientosDeLaCompradora(muchos, new Map(), new Map()).actuales, muchos, new Map(), YO), HOY);
    expect(diasPlegados(dias)).toEqual(dias.slice(2).map((d) => d.fecha));
  });
  it("de a doce, y una o dos filas sueltas salen de una vez", () => {
    expect(cortar(Array(14).fill(0), 12)).toMatchObject({ quedan: 0 });
    expect(cortar(Array(15).fill(0), 12)).toMatchObject({ quedan: 3 });
  });
});

describe("buscar y filtrar", () => {
  it("encuentra por marca sin tildes, por proveedor y por sticker", () => {
    expect(filtrarMovimientos(filas(), [], "vólga").map((f) => f.clave)).toEqual(["compra-c1"]);
    expect(filtrarMovimientos(filas(), [], "0413").map((f) => f.clave)).toEqual(["compra-c2"]);
    expect(filtrarMovimientos(filas(), [], "rosa").map((f) => f.clave)).toEqual(["compra-c3"]);
  });
  it("dos filtros del mismo apartado suman; de apartados distintos, se cruzan", () => {
    const claves = (f: string[]) => filtrarMovimientos(filas(), f, "").map((x) => x.clave);
    expect(claves(["q:compra", "q:gasto"])).toHaveLength(4);
    expect(claves(["q:compra", "t:Trujillo"]).sort()).toEqual(["compra-c1", "compra-c2"]);
    expect(claves(["c:revisa"])).toEqual(["plata-p3"]);
  });
  it("cada filtro que se ofrece trae lo que dice su número, y ninguno sale vacío", () => {
    const todos = filtrosDeMovimientos(filas());
    expect(todos.length).toBeGreaterThan(5);
    for (const o of todos) {
      expect(o.cantidad, o.valor).toBeGreaterThan(0);
      expect(filtrarMovimientos(filas(), [o.valor], ""), o.valor).toHaveLength(o.cantidad);
      expect(nombreDelFiltro(o.valor)).toBe(o.texto);
    }
  });
});

const crudo = (numero: string) => ({ id: numero, numero, destino_id: LIMA, destino: "Tienda Lima", estado: "en_camino", despachado_en: "2026-12-28T15:00:00Z", bultos: 1, unidades: 20, ronda_id: "r1", ronda: "RC-000011" });
const envio = (numero: string, mas: Partial<EnvioMio> = {}): EnvioMio => ({ ...(leerMisEnvios([crudo(numero)]) as EnvioMio[])[0], ...mas });

describe("los envíos", () => {
  it("dice cuándo salió, y avisa del que nadie abre o llegó con otra cantidad", () => {
    expect(filaDeEnvio(envio("ENV-000120"), HOY)).toMatchObject({ sigla: "LIM", tienda: "Lima", salio: "lun 28 dic", fardos: "1 fardo", aviso: null });
    expect(filaDeEnvio(envio("ENV-000112", { salioEn: "2026-12-23T15:00:00Z" }), HOY).aviso).toBe("Salió hace 6 días y nadie lo abrió");
  });
  it("se encuentra por código, tienda, ronda o el sticker de una bolsa", () => {
    const f = [filaDeEnvio(envio("ENV-000120"), HOY), filaDeEnvio(envio("ENV-000121"), HOY)];
    const st = stickersPorEnvio(PLATA.compras);
    expect(st.get("ENV-000120")).toEqual(["0411", "0412"]);
    expect(filtrarEnviosMios(f, [], "0412", "r1", st).map((x) => x.e.numero)).toEqual(["ENV-000120"]);
    expect(filtrarEnviosMios(f, [], "lima", "r1", st)).toHaveLength(2);
    for (const o of filtrosDeEnvios(f, "r1")) expect(filtrarEnviosMios(f, [o.valor], "", "r1", st), o.valor).toHaveLength(o.cantidad);
  });
});

describe("las rondas anteriores", () => {
  const p = leer({ compras: [compra("c1", { ronda_id: "r0", ronda: "RC-000010", creado_en: "2026-12-22T15:00:00Z", prendas: 10 })], anotada: [], ronda: { abierta: null, ultima_cerrada: null, cerradas: [{ id: "r0", numero: 10, texto: "RC-000010", abierta_en: "2026-12-21T13:00:00Z", cerrada_en: "2026-12-23T22:00:00Z", decision: "se_queda", monto: 120, resuelto: true }] } });
  const fs = filasDeRondas(historialDeLaCompradora(movimientosDeLaCompradora(p, new Map(), MARCAS).antes, p.ronda.cerradas ?? []), new Map([["c1", 10]]), [], YO);
  it("dice sus días, cuántas compras y cómo cerró", () => {
    expect(fs).toHaveLength(1);
    expect(fs[0]).toMatchObject({ titulo: "Del 21 al 23 de diciembre", codigo: "RC-000010", compras: "1 compra", prendas: "10 prendas", monto: "−500.00" });
    expect(fs[0].tipo === "ronda" && fs[0].cierre.replace(/\s/g, " ")).toBe("Te quedaste con S/ 120.00");
  });
  it("se encuentra por su número y por su fecha, larga o corta", () => {
    for (const q of ["000010", "23 de diciembre", "21/12"]) expect(filtrarRondas(fs, [], q), q).toHaveLength(1);
    expect(filtrarRondas(fs, [], "enero")).toHaveLength(0);
  });
});

it("la dirección pide una pestaña; si hoy no existe, abre la primera", () => {
  expect(vistaDeLaDireccion("envios", ["ronda", "envios"])).toBe("envios");
  expect(vistaDeLaDireccion("definir", ["ronda", "envios"])).toBe("ronda");
  expect(vistaDeLaDireccion("../x", [])).toBeNull();
});
