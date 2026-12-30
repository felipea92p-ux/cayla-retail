import { describe, expect, it } from "vitest";
import { leerMiPlata, historialDeLaCompradora, movimientosDeLaCompradora, ultimaRondaDelHistorial, type MiPlata } from "./mi-plata-reglas";
import { aDondeVan, bolsasPorSalir, desdeCuandoVa, percheroDe, placaDeLaPlata, placaDeLoQueSigue, prendasDeLaRonda, vozDe } from "./mis-compras-portada-reglas";
import { marcasDichas } from "./marcas-de-compras-reglas";

// Lo que manda `fn_mi_plata_compras`, con lo mínimo de cada caso.
const bolsa = (sticker: string, tienda: string, prendas: number, envio: string | null = null) => ({ id: `b${sticker}`, tienda, sticker, prendas, monto: 100, marca: "Volga", envio });
const compra = (id: string, mas: Record<string, unknown> = {}) => ({
  id, proveedor: "Temu SAC", tipo: "nota_venta", monto: 500, pagado: 500, estado: "por_completar", fecha: "2026-12-29", creado_en: "2026-12-29T14:00:00Z", ronda_id: "r1", ronda: "RC-000011", prendas: 0, tiendas: [], por_mandar: [], bolsas: [], ...mas,
});
const leer = (mas: Record<string, unknown> = {}): MiPlata =>
  leerMiPlata({
    persona: true, saldo: 0, por_confirmar: 0, compras_por_completar: 0, gastos_por_completar: 0, compras: [], gastos: [], anotada: [], por_mandar: [], hoy: { fecha: "2026-12-29" }, ronda: {}, ...mas,
  })!;
const abierta = (mas: Record<string, unknown> = {}) => ({ abierta: { id: "r1", texto: "RC-000011", abierta_en: "2026-12-28T13:00:00Z", compras: 0, prendas: 0, dieron: 0, compraste: 0, gastaste: 0, ...mas } });
const cerrada = (mas: Record<string, unknown> = {}) => {
  const c = { texto: "RC-000010", cerrada_en: "2026-12-27T22:00:00Z", decision: "se_queda", monto: 80, resuelto: true, ...mas };
  return { ultima_cerrada: c, cerradas: [{ id: "r0", abierta_en: "2026-12-26T13:00:00Z", ...c }] };
};
const mia = vozDe(null);
const deRosa = vozDe({ nombre: "Rosa Quispe" });
const ultimaDe = (p: MiPlata) => ultimaRondaDelHistorial(historialDeLaCompradora(movimientosDeLaCompradora(p).antes, p.ronda.cerradas ?? []));

describe("la placa de la plata", () => {
  it("con la ronda abierta: cuánto queda, cuánto se usó y sus partes, que filtran la lista", () => {
    const p = placaDeLaPlata(leer({ saldo: 1250.5, ronda: abierta({ dieron: 3000, compraste: 1700, gastaste: 49.5, compras: 3 }) }), mia);
    expect(p).toMatchObject({ rotulo: "Te queda para comprar", entero: "1,250", centavos: "50", larga: false, uso: 58, nota: null, deDonde: null });
    expect(p.partes.map((x) => [x.rotulo, x.monto, x.filtra])).toEqual([["Te dieron", "3,000.00", "plata"], ["Pagaste", "1,700.00", "compra"], ["Otros gastos", "49.50", "gasto"]]);
  });
  it("lo que ya tenía al abrir la ronda suma como una parte más, sin filtrar nada", () => {
    const p = placaDeLaPlata(leer({ saldo: 380, ronda: abierta({ dieron: 300 }) }), mia);
    expect(p.partes[0]).toEqual({ clave: "antes", rotulo: "Ya tenías", monto: "80.00", filtra: null });
    expect(p.uso).toBe(0);
  });
  it("si puso de su bolsillo, CAYLA le debe y dice qué hacer", () => {
    const p = placaDeLaPlata(leer({ saldo: -45, ronda: abierta({ dieron: 100, compraste: 145 }) }), mia);
    expect(p).toMatchObject({ rotulo: "CAYLA te debe", entero: "45", centavos: "00", uso: 100 });
    expect(p.nota).toContain("Pusiste de tu bolsillo");
  });
  it("sin plata pide más; recién abierta y sin nada dado, no dice que la usó", () => {
    expect(placaDeLaPlata(leer({ ronda: abierta({ dieron: 100, compraste: 100 }) }), mia).nota).toBe("Usaste todo: pide más plata.");
    expect(placaDeLaPlata(leer({ ronda: abierta() }), mia)).toMatchObject({ nota: null, uso: null });
  });
  it("lo que Compras todavía no confirma ya se puede usar", () => {
    expect(placaDeLaPlata(leer({ por_confirmar: 500, ronda: abierta({ dieron: 500 }) }), mia).nota).toBe("Falta que el área de Compras confirme S/\u00a0500.00. Ya la puedes usar.");
  });
  it("lo que falta confirmar de antes se dice aparte, para que calce con «Te dieron»", () => {
    const dio = (id: string, monto: number, ronda: string | null, estado = "por_confirmar", confirmado: number | null = null) => ({
      id, medio: "efectivo", monto, estado, monto_confirmado: confirmado, fecha: "2026-12-29", creado_en: "2026-12-29T14:00:00Z", ronda_id: ronda,
    });
    const nota = (porConfirmar: number, dieron: number, anotada: unknown[], voz = mia) =>
      placaDeLaPlata(leer({ por_confirmar: porConfirmar, anotada, ronda: abierta({ dieron }) }), voz).nota?.replaceAll("\u00a0", " ");
    // Una parte es de esta ronda y otra de antes; lo ya confirmado de esta no cuenta, aunque Compras confirmara otro monto.
    expect(nota(4800, 2290, [dio("a", 1800, "r1"), dio("b", 500, "r1", "confirmada", 490), dio("c", 3000, "r0")])).toBe(
      "Falta que el área de Compras confirme S/ 4,800.00: S/ 1,800.00 de esta ronda y S/ 3,000.00 de rondas anteriores. Ya la puedes usar.",
    );
    // Lo que ya tenía no es de ninguna ronda: entonces «de antes».
    expect(nota(4800, 1800, [dio("a", 1800, "r1"), dio("d", 3000, null)])).toBe("Falta que el área de Compras confirme S/ 4,800.00: S/ 1,800.00 de esta ronda y S/ 3,000.00 de antes. Ya la puedes usar.");
    // Todo es de antes.
    expect(nota(3000, 0, [dio("c", 2000, "r0"), dio("d", 1000, null)])).toBe("Falta que el área de Compras confirme S/ 3,000.00, de antes de esta ronda. Ya la puedes usar.");
    expect(nota(3000, 0, [dio("c", 3000, "r0")], deRosa)).toBe("Falta que el área de Compras confirme S/ 3,000.00, de rondas anteriores. Ya la puede usar.");
    // Todo es de esta: el total ya calza, no se parte.
    expect(nota(1800, 1800, [dio("a", 1800, "r1")])).toBe("Falta que el área de Compras confirme S/ 1,800.00. Ya la puedes usar.");
    // No llegó toda la plata de la ronda: se calla el reparto en vez de decirlo mal.
    expect(nota(4800, 2300, [dio("a", 1800, "r1"), dio("c", 3000, "r0")])).toBe("Falta que el área de Compras confirme S/ 4,800.00. Ya la puedes usar.");
  });
  it("una cifra de siete dígitos baja de tamaño", () => {
    expect(placaDeLaPlata(leer({ saldo: 123456 }), mia).larga).toBe(true);
  });
  it("habla de la otra persona cuando se miran sus compras", () => {
    const p = placaDeLaPlata(leer({ saldo: 10, ronda: abierta({ dieron: 10 }) }), deRosa);
    expect(p.rotulo).toBe("Le queda para comprar");
    expect(p.partes.map((x) => x.rotulo)).toEqual(["Le dieron", "Pagó", "Otros gastos"]);
  });
  it("sin ronda abierta dice de dónde sale lo que hay", () => {
    const dada = { id: "a1", medio: "yape_plin", monto: 200, estado: "por_confirmar", fecha: "2026-12-29", creado_en: "2026-12-29T14:00:00Z" };
    expect(placaDeLaPlata(leer(), mia).deDonde).toBe("Cuando te den plata para comprar, anótala aquí.");
    expect(placaDeLaPlata(leer({ saldo: 80, ronda: cerrada() }), mia).deDonde).toBe("Te la quedaste al cerrar tu última ronda.");
    expect(placaDeLaPlata(leer({ saldo: 80, por_confirmar: 200, anotada: [dada], ronda: cerrada() }), mia).deDonde).toBe("S/\u00a080.00 de tu última ronda y S/\u00a0200.00 que te dieron.");
    expect(placaDeLaPlata(leer({ ronda: cerrada({ decision: "devuelve", monto: 60 }) }), mia).deDonde).toBe("Devolviste S/\u00a060.00 al cerrar tu última ronda.");
    expect(placaDeLaPlata(leer({ ronda: cerrada({ decision: "devuelve", monto: 60, resuelto: false }) }), mia).deDonde).toBe("Entrega S/\u00a060.00 en caja: es lo que te quedó de tu última ronda.");
    expect(placaDeLaPlata(leer({ saldo: -45, ronda: cerrada({ decision: "le_deben", monto: 45, resuelto: false }) }), mia)).toMatchObject({ rotulo: "CAYLA te debe", deDonde: "CAYLA te debe S/\u00a045.00 de tu última ronda." });
  });
});

describe("las bolsas que todavía no salen", () => {
  const porMandar = [
    { tienda_id: "t1", tienda: "Tienda Trujillo", compras: [{ papel_id: "c1", proveedor: "Temu SAC", nombre: "Bolsa 0412", cantidad: 12, bolsa: "0412" }, { papel_id: "c2", proveedor: "Doña Pilar", nombre: "Blusa", cantidad: 3 }, { papel_id: "c2", proveedor: "Doña Pilar", nombre: "Falda", cantidad: 4 }] },
    { tienda_id: "t2", tienda: "Tienda Lima", compras: [{ papel_id: "c1", proveedor: "Temu SAC", nombre: "Bolsa 0411", cantidad: 8, bolsa: "0411" }] },
  ];
  it("van por número de sticker; lo anotado prenda por prenda, junto y al final", () => {
    const l = bolsasPorSalir(leer({ por_mandar: porMandar }).porMandar, new Map([["c1", ["Volga"]]]));
    expect(l.map((b) => [b.sticker, b.sigla, b.tienda, b.marca, b.prendas])).toEqual([["0411", "LIM", "Lima", "Volga", 8], ["0412", "TRU", "Trujillo", "Volga", 12], [null, "TRU", "Trujillo", "Doña Pilar", 7]]);
  });
  it("hasta siete se ven todas; con más, cinco y cuántas quedan", () => {
    expect(percheroDe([1, 2, 3, 4, 5, 6, 7])).toEqual({ ver: [1, 2, 3, 4, 5, 6, 7], mas: 0 });
    expect(percheroDe([1, 2, 3, 4, 5, 6, 7, 8])).toEqual({ ver: [1, 2, 3, 4, 5], mas: 3 });
  });
  it("dice a dónde van sin una lista interminable", () => {
    const a = (...t: string[]) => t.map((tienda) => ({ tienda }));
    expect(aDondeVan(a("Lima", "Lima"))).toBe(" a Lima");
    expect(aDondeVan(a("Trujillo", "Trujillo", "Lima"))).toBe(": 2 a Trujillo y 1 a Lima");
    expect(aDondeVan(a("A", "B", "C", "D", "E"))).toBe(" a 5 tiendas");
  });
});

describe("lo que sigue", () => {
  const seguir = (p: MiPlata, voz = mia) => placaDeLoQueSigue(p, bolsasPorSalir(p.porMandar), voz, ultimaDe(p));
  it("con bolsas sin mandar: cuántas prendas, a dónde y cuántas ya salieron", () => {
    const p = leer({
      ronda: abierta({ compras: 2 }),
      compras: [compra("c1", { bolsas: [bolsa("0411", "Tienda Trujillo", 12)] }), compra("c2", { bolsas: [bolsa("0410", "Tienda Lima", 8, "ENV-000118")] })],
      por_mandar: [{ tienda_id: "t1", tienda: "Tienda Trujillo", compras: [{ papel_id: "c1", proveedor: "Temu", nombre: "Bolsa 0411", cantidad: 12, bolsa: "0411" }] }],
    });
    expect(prendasDeLaRonda(p)).toBe(20);
    expect(seguir(p)).toMatchObject({ accion: "mandar", paso: 2, titulo: "Falta mandar 12 prendas", detalle: "1 bolsa a Trujillo", boton: "Mandar a Trujillo", avance: "8 de 20 ya salieron" });
  });
  it("lo anotado prenda por prenda se cuenta como compras, no como bolsas", () => {
    const p = leer({ ronda: abierta({ compras: 1 }), compras: [compra("c1", { prendas: 5 })], por_mandar: [{ tienda_id: "t1", tienda: "Tienda Lima", compras: [{ papel_id: "c1", proveedor: "Temu", nombre: "Blusa", cantidad: 5 }] }] });
    expect(seguir(p)).toMatchObject({ titulo: "Falta mandar 5 prendas", detalle: "1 compra a Lima", avance: null });
  });
  it("si no llegaron todas las compras de la ronda, calla el avance en vez de decirlo mal", () => {
    const p = leer({ ronda: abierta({ compras: 40 }), compras: [compra("c1", { prendas: 5 })], por_mandar: [{ tienda_id: "t1", tienda: "Tienda Lima", compras: [{ papel_id: "c1", proveedor: "Temu", nombre: "Blusa", cantidad: 2 }] }] });
    expect(prendasDeLaRonda(p)).toBeNull();
    expect(seguir(p).avance).toBeNull();
  });
  it("prendas de una ronda ya cerrada: se mandan igual, sin camino", () => {
    const p = leer({ ronda: cerrada(), por_mandar: [{ tienda_id: "t1", tienda: "Tienda Lima", compras: [{ papel_id: "c1", proveedor: "Temu", nombre: "Bolsa 0411", cantidad: 2, bolsa: "0411" }] }] });
    expect(seguir(p)).toMatchObject({ accion: "mandar", paso: null, boton: "Mandar a Lima" });
  });
  it("ronda recién abierta: anotar; todo mandado: cerrar", () => {
    expect(seguir(leer({ ronda: abierta() }))).toMatchObject({ accion: "anotar", paso: 1, titulo: "Anota lo primero que compres" });
    expect(seguir(leer({ ronda: abierta({ compras: 1 }), compras: [compra("c1", { bolsas: [bolsa("0410", "Tienda Lima", 8, "ENV-1")] })] }))).toMatchObject({ accion: "cerrar", paso: 3, detalle: "8 prendas de 1 compra. Si ya no vas a comprar, cierra tu ronda.", boton: "Cerrar mi ronda" });
  });
  it("sin ronda: la última con cómo verla, y reabrirla solo si Compras no recibió su cierre", () => {
    const con = (resuelto: boolean) => leer({ ronda: cerrada({ resuelto }), compras: [compra("c1", { ronda_id: "r0", ronda: "RC-000010", creado_en: "2026-12-27T14:00:00Z" })] });
    expect(seguir(con(true))).toMatchObject({ accion: "ultima", paso: 0, titulo: "¿Sales a comprar?", boton: "Ver RC-000010", reabrir: false });
    expect(seguir(con(false)).reabrir).toBe(true);
    expect(seguir(con(true)).detalle).toBe("Tu ronda RC-000010: 26/12 al 27/12, 1 compra.");
  });
  it("la primera vez cuenta qué es una ronda; la de otra persona dice que falta abrirla", () => {
    expect(seguir(leer()).titulo).toBe("Abre tu primera ronda");
    expect(seguir(leer(), deRosa).titulo).toBe("Rosa no tiene una ronda abierta");
  });
});

describe("textos cortos", () => {
  it("dice desde cuándo va la ronda", () => {
    expect(desdeCuandoVa("2026-12-26T13:00:00Z", "2026-12-29")).toBe("desde el sábado 26");
    expect(desdeCuandoVa("2026-11-26T13:00:00Z", "2026-12-29")).toBe("desde el 26 de noviembre");
    expect(desdeCuandoVa("2026-12-29T13:00:00Z", "2026-12-29")).toBe("desde hoy");
    expect(desdeCuandoVa("", "2026-12-29")).toBeNull();
  });
  it("junta las marcas sin signos", () => {
    expect(marcasDichas(["Volga", "MOA"])).toBe("Volga y MOA");
    expect(marcasDichas(["Volga", "MOA", "Temu"])).toBe("Volga y 2 más");
    expect(marcasDichas([])).toBeNull();
  });
});
