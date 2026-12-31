import { describe, expect, it } from "vitest";
import {
  buscarEnElCerrado,
  categoriasDelCerrado,
  combinacionDicha,
  conSigno,
  conSuAyuda,
  etiquetasDe,
  historialDelEnvio,
  lineasDeLoQueEntro,
  loQueNoCuadro,
  ponerEtiquetas,
  porHacer,
  prendasParaEtiquetar,
  textoDelCerrado,
  urlDeLasEtiquetas,
} from "./recepcion-cerrado-reglas";
import { leerConteosDelEnvio, type CierreDelEnvio, type LineaParaContar } from "./recepcion-conteo-reglas";
import type { DiferenciaEnvio, LineaEnvio } from "./recepcion-envio-reglas";
import type { SalidaDelEnvio } from "./recepcion-salida-reglas";

const BLUSAS = { id: "c-blu", nombre: "Blusas", prefijo: "BLU", familia: "superior" };
const FALDAS = { id: "c-fal", nombre: "Faldas", prefijo: "FAL", familia: "inferior" };
const KANTU = { id: "m-kantu", nombre: "Kantu" };
const SUR = { id: "p-sur", nombre: "Confecciones del Sur" };

const deCompra = (id: string, enviado: number, extra: Partial<LineaEnvio> = {}): LineaEnvio => ({
  id, orden: { id: "o1", numero: "OC-000001" }, posicion: 1, proveedor: SUR, categoria: BLUSAS, marca: KANTU, descripcion: null, enviado, costoUnitario: 30, compraItemId: null,
  precioVentaSugerido: null, prendaElegida: null, rasgos: [], precioVistoAfuera: null, ...extra,
});
const elegida = (id: string, nombre: string) => ({ descripcion: nombre, prendaElegida: { productoId: id, nombre, codigo: null } });
const leer = (o: Record<string, unknown>) => leerConteosDelEnvio({ despacho_id: "d1", conteos: [{ separado: { prendas: [], nuevas: [] }, en_stock: 0, version: 1, ...o }] })?.conteos[0] ?? null;
const deLaGuia = (l: LineaEnvio, c: Record<string, unknown> | null): LineaParaContar => ({
  clave: `item:${l.id}`, linea: l, conteo: c ? leer({ despacho_item_id: l.id, ...c }) : null, categoria: l.categoria, marca: l.marca, proveedor: l.proveedor, dijeron: l.enviado,
});
const fueraDeLaGuia = (n: number, c: Record<string, unknown>, o: Partial<LineaParaContar> = {}): LineaParaContar => ({
  clave: `extra:${n}`, linea: null, conteo: leer({ extra_posicion: n, ...c }), categoria: FALDAS, marca: null, proveedor: SUR, dijeron: null, ...o,
});
const diferencia = (o: Partial<DiferenciaEnvio>): DiferenciaEnvio => ({ despachoItemId: null, extra: null, tipo: "faltante", causa: "no_vino", cantidad: 1, nota: null, categoria: null, marca: null, ...o }) as DiferenciaEnvio;

describe("por terminar: lo que se contó y no está en el stock", () => {
  const sinTallas = { id: "pd1", tipo: "detalle", estado: "pendiente", cantidad: 8, quedan: 8, producto: { id: "p1", nombre: "Pantalón Clásico" } };
  const porCrear = { id: "pd2", tipo: "crear", estado: "pendiente", cantidad: 3, quedan: 3, descripcion: "Falda con vuelo" };

  it("dice qué falta con las mismas palabras que la mesa, y de qué prenda", () => {
    const filas = porHacer([deLaGuia(deCompra("a", 8), { contadas: 8, pendientes: [sinTallas] }), fueraDeLaGuia(1, { contadas: 5, sin_separar: 2, pendientes: [porCrear] })]);
    expect(filas.map((f) => [f.nombre, f.falta, f.cantidad, f.marca, f.productoId])).toEqual([
      ["Pantalón Clásico", "Faltan sus tallas", 8, "Kantu", "p1"],
      ["Faldas", "Falta decir cuál es", 2, null, null],
      ["Falda con vuelo", "Falta crearla", 3, null, null],
    ]);
    expect(new Set(filas.map((f) => f.clave)).size).toBe(3);
    expect(filas[0].pendiente).toMatchObject({ tipo: "detalle", linea: "item:a" });
  });

  it("sin nada pendiente no hay filas", () => {
    expect(porHacer([deLaGuia(deCompra("a", 8), { contadas: 8, en_stock: 8 })])).toEqual([]);
  });
});

describe("lo que no cuadró", () => {
  const nada = deLaGuia(deCompra("a", 9, elegida("p9", "Blusa Nudo")), { contadas: 0 });
  const algo = deLaGuia(deCompra("b", 10, elegida("p2", "Top Bruna")), { contadas: 8, en_stock: 8 });
  const deMas = fueraDeLaGuia(1, { contadas: 7 });

  it("primero lo que falta y después lo que vino de más, con lo que se contestó y su nota", () => {
    const filas = loQueNoCuadro(
      [diferencia({ extra: 1, tipo: "sobrante", causa: "cobra_aparte", cantidad: 7 }), diferencia({ despachoItemId: "a", cantidad: 9 }), diferencia({ despachoItemId: "b", causa: "otro", cantidad: 2, nota: "la caja llegó abierta" })],
      [nada, algo, deMas],
    );
    expect(filas.map((f) => [f.nombre, conSigno(f), f.causa, f.nadaLlego])).toEqual([
      ["Blusa Nudo", "−9", "No vino", true],
      ["Top Bruna", "−2", "Otro: «la caja llegó abierta»", false],
      ["Faldas", "+7", "Se cobra aparte", false],
    ]);
    expect(filas[0]).toMatchObject({ productoId: "p9", marca: "Kantu", linea: nada });
    // «Otro» de menos lo asume CAYLA; lo demás dice la misma ayuda que al elegir la causa.
    expect(filas[1].despues).toBe("Lo asume CAYLA.");
    expect(filas[0].despues).toContain("deuda por reponer");
  });

  it("«Otro» de más no promete nada, y una causa que la base no mandó se dice", () => {
    const [f, g] = loQueNoCuadro([diferencia({ extra: 1, tipo: "sobrante", causa: "otro", cantidad: 1 }), diferencia({ despachoItemId: "a", causa: null, cantidad: 9 })], [nada, deMas]).reverse();
    expect(f.despues).toBeNull();
    expect(g.causa).toBe("Sin decir qué pasó");
  });

  it("una línea que ya no se lee igual sale, por su categoría, y nunca como «no llegó»", () => {
    expect(loQueNoCuadro([diferencia({ despachoItemId: "z", categoria: "Tops", marca: "Kantu", cantidad: 4 })], [])).toMatchObject([{ nombre: "Tops", marca: "Kantu", productoId: null, nadaLlego: false, linea: null }]);
    expect(loQueNoCuadro([diferencia({ cantidad: 0 })], [nada])).toEqual([]);
    expect(loQueNoCuadro(null, [nada])).toEqual([]);
  });

  it("una prenda contada fuera de la guía pide su foto por el nombre con que entró", () => {
    const l = fueraDeLaGuia(1, { contadas: 7 });
    const conNombre = { ...l, conteo: l.conteo && { ...l.conteo, prendasEnStock: ["Falda Ola"] } };
    const [f] = loQueNoCuadro([diferencia({ extra: 1, tipo: "sobrante", causa: "regalo", cantidad: 7 })], [conNombre], (n) => (n === "Falda Ola" ? "p7" : null));
    expect([f.nombre, f.productoId]).toEqual(["Falda Ola", "p7"]);
    // Con dos prendas en la misma línea no hay una sola que nombrar.
    const dos = { ...l, conteo: l.conteo && { ...l.conteo, prendasEnStock: ["Falda Ola", "Falda Mar"] } };
    expect(loQueNoCuadro([diferencia({ extra: 1, tipo: "sobrante", causa: "regalo", cantidad: 7 })], [dos], () => "p7")[0]).toMatchObject({ nombre: "Faldas", productoId: null });
  });

  it("el «?» va una vez por causa", () => {
    const filas = [
      { clave: "1", causa: "No vino", despues: "a" },
      { clave: "2", causa: "No vino", despues: "a" },
      { clave: "3", causa: "Otro", despues: null },
      { clave: "4", causa: "Regalo", despues: "b" },
    ];
    expect([...conSuAyuda(filas)]).toEqual(["1", "4"]);
  });
});

describe("lo que dice el sello", () => {
  it("lo que entró, lo que falta terminar, o que no entró nada", () => {
    expect(textoDelCerrado({ prendas: 12, modelos: 1 }, 8)).toBe("12 prendas de 1 modelo.");
    expect(textoDelCerrado({ prendas: 1, modelos: 1 }, 0)).toBe("1 prenda de 1 modelo.");
    expect(textoDelCerrado({ prendas: 1200, modelos: 34 }, 0)).toBe("1,200 prendas de 34 modelos.");
    expect(textoDelCerrado({ prendas: 0, modelos: 0 }, 25)).toBe("25 prendas por terminar.");
    expect(textoDelCerrado({ prendas: 0, modelos: 0 }, 0)).toBe("No entró ninguna prenda.");
  });

  it("las dañadas no se dicen «en el stock»: van aparte, como en la hoja de cierre", () => {
    expect(textoDelCerrado({ prendas: 15, modelos: 4, danadas: 1 }, 0)).toBe("14 prendas de 4 modelos y 1 dañada aparte.");
    expect(textoDelCerrado({ prendas: 15, modelos: 4, danadas: 3 }, 0)).toBe("12 prendas de 4 modelos y 3 dañadas aparte.");
    expect(textoDelCerrado({ prendas: 2, modelos: 1, danadas: 2 }, 0)).toBe("Ninguna a la venta: 2 dañadas aparte.");
    expect(textoDelCerrado({ prendas: 15, modelos: 4, danadas: 0 }, 0)).toBe("15 prendas de 4 modelos.");
  });
});

describe("buscar y juntar", () => {
  const filas = [
    { clave: "1", nombre: "Pantalón Clásico", marca: "Kantu", categoria: { ...FALDAS, nombre: "Pantalones" }, productoId: null },
    { clave: "2", nombre: "Blusa Nudo", marca: null, categoria: BLUSAS, productoId: null },
  ];
  it("sin tildes ni mayúsculas, por nombre, categoría o marca", () => {
    expect(buscarEnElCerrado(filas, "CLASICO").map((f) => f.clave)).toEqual(["1"]);
    expect(buscarEnElCerrado(filas, "blusas").map((f) => f.clave)).toEqual(["2"]);
    expect(buscarEnElCerrado(filas, "kantu").map((f) => f.clave)).toEqual(["1"]);
    expect(buscarEnElCerrado(filas, "  ")).toEqual(filas);
  });
  it("cada categoría una vez, en el orden del envío", () => {
    expect(categoriasDelCerrado([fueraDeLaGuia(1, {}), deLaGuia(deCompra("a", 1), null), fueraDeLaGuia(2, {}), fueraDeLaGuia(3, {}, { categoria: null })]).map((c) => c.clave)).toEqual(["c-fal", "c-blu"]);
  });
  it("las líneas de una prenda: por su id, y sin id por su nombre", () => {
    const [a, b, x] = [deLaGuia(deCompra("a", 1), null), deLaGuia(deCompra("b", 1), null), fueraDeLaGuia(1, {})];
    const r = (o: { despachoItemId?: string; extra?: number; prenda?: string; productoId?: string | null }) => ({ despachoItemId: null, extra: null, prenda: "Top Bruna", productoId: "p2", ...o });
    expect(lineasDeLoQueEntro([r({ despachoItemId: "a" }), r({ extra: 1 }), r({ despachoItemId: "b", productoId: "p3" })], [a, b, x], { prenda: "Top Bruna", productoId: "p2" })).toEqual([a, x]);
    expect(lineasDeLoQueEntro([r({ despachoItemId: "b", productoId: null })], [a, b, x], { prenda: "Top Bruna", productoId: null })).toEqual([b]);
    expect(lineasDeLoQueEntro(null, [a], { prenda: "Top Bruna", productoId: null })).toEqual([]);
  });
});

describe("elegir de qué imprimir", () => {
  const top = { combinaciones: [{ varianteId: "v1", talla: "S", color: "Negro", cantidad: 3 }, { varianteId: "v2", talla: "M", color: "Negro", cantidad: 5 }] };
  const falda = { combinaciones: [{ varianteId: "v3", talla: null, color: null, cantidad: 4 }] };

  it("sin tocar nada salen todas: una por prenda que entró", () => {
    expect(urlDeLasEtiquetas("d1", [top, falda])).toEqual({ href: "/etiquetas-de-precio?unidades=v1:3,v2:5,v3:4&envio=d1", etiquetas: 12 });
  });
  it("se quita una prenda entera, se baja una talla y nunca salen más de las que entraron", () => {
    const e = { ...ponerEtiquetas({}, falda, false), v2: 2, v1: 99 };
    expect(etiquetasDe(top, e)).toBe(5);
    expect(etiquetasDe(falda, e)).toBe(0);
    expect(urlDeLasEtiquetas("d1", [top, falda], e)).toEqual({ href: "/etiquetas-de-precio?unidades=v1:3,v2:2&envio=d1", etiquetas: 5 });
    expect(etiquetasDe(falda, ponerEtiquetas(e, falda, true))).toBe(4);
  });
  it("sin ninguna no hay a dónde ir", () => {
    expect(urlDeLasEtiquetas("d1", [falda], { v3: 0 })).toBeNull();
    expect(urlDeLasEtiquetas("d1", [])).toBeNull();
  });
  it("la combinación se dice como se lee en la prenda", () => {
    expect(combinacionDicha({ talla: "M", color: "Negro" })).toBe("Negro, M");
    expect(combinacionDicha({ talla: "M", color: null })).toBe("M");
    expect(combinacionDicha({ talla: null, color: " " })).toBe("Única");
  });
});

describe("el historial, de lo último a lo primero", () => {
  const detalle = { despachadoEn: "2026-11-08T15:00:00Z", despachadoPor: "Diego", abiertoEn: "2026-11-10T15:00:00Z", abiertoPor: "Lucía", cerradoEn: "2026-11-10T20:00:00Z", cerradoPor: "Lucía", nota: null, notaRecepcion: "Una caja mojada" };
  const salida: SalidaDelEnvio = { id: "s1", productoId: "p2", prenda: "Top Bruna", unidades: 12, quien: "Rosa", creadoEn: "2026-11-10T18:00:00Z", lineas: [] };
  const cierre = (o: Partial<CierreDelEnvio>): CierreDelEnvio => ({ tipo: "cierre", motivo: null, hechoPor: { id: "x", nombre: "Lucía" }, hechoEn: "2026-11-10T20:00:00Z", porDetallar: null, faltan: null, ...o }) as CierreDelEnvio;

  it("cuenta quién hizo qué y cuándo; la nota de quien recibió va con el último cierre", () => {
    const h = historialDelEnvio({ detalle, salidas: [salida], cierres: [cierre({}), cierre({ tipo: "reapertura", motivo: "Encontramos 2", hechoEn: "2026-11-11T10:00:00Z" }), cierre({ hechoEn: "2026-11-11T12:00:00Z" })], observaciones: [] });
    expect(h.map((x) => x.que)).toEqual(["Se cerró el envío", "Se reabrió el envío", "Se cerró el envío", "12 prendas de Top Bruna al stock", "Se empezó a recibir", "Salió el envío"]);
    expect(h.map((x) => x.nota)).toEqual(["Una caja mojada", "Encontramos 2", null, null, null, null]);
    expect(h[3].quien).toBe("Rosa");
    expect(new Set(h.map((x) => x.clave)).size).toBe(h.length);
  });

  it("una base que no manda el rastro de cierres igual dice el último", () => {
    expect(historialDelEnvio({ detalle, salidas: [], cierres: [], observaciones: [] })[0]).toMatchObject({ que: "Se cerró el envío", quien: "Lucía", nota: "Una caja mojada" });
  });

  it("todo a la misma hora: igual va de lo último a lo primero", () => {
    const hora = "2026-11-10T15:00:00Z";
    const h = historialDelEnvio({ detalle: { ...detalle, despachadoEn: hora, abiertoEn: hora }, salidas: [{ ...salida, creadoEn: hora }], cierres: [cierre({ hechoEn: hora })], observaciones: [] });
    expect(h.map((x) => x.que)).toEqual(["Se cerró el envío", "12 prendas de Top Bruna al stock", "Se empezó a recibir", "Salió el envío"]);
  });

  it("lo que no trae fecha no se inventa", () => {
    expect(historialDelEnvio({ detalle: { ...detalle, despachadoEn: null, abiertoEn: "mal", cerradoEn: null }, salidas: [{ ...salida, creadoEn: "" }], cierres: [], observaciones: [] })).toEqual([]);
  });
});

describe("de qué se puede imprimir etiqueta", () => {
  const entro = (prenda: string | null, varianteId: string | null, cantidad: number, danadas = 0) => ({ varianteId, prenda, talla: "S", color: "Negro", cantidad, danadas });
  const categoriaDe = (n: string | null) => (n === "Tops" ? { nombre: "Tops" } : null);
  it("cada prenda que entró, con su foto y su categoría; lo dañado no lleva etiqueta", () => {
    const filas = prendasParaEtiquetar([entro("Top Amaya", "v1", 5, 1), entro("Top Amaya", "v1", 2), entro("Falda Bella", "v2", 3)], [{ prenda: "Top Amaya", productoId: "p1", categoria: "Tops" }], categoriaDe);
    expect(filas).toEqual([
      expect.objectContaining({ nombre: "Top Amaya", cantidad: 6, productoId: "p1", categoria: { nombre: "Tops" } }),
      expect.objectContaining({ nombre: "Falda Bella", cantidad: 3, productoId: null, categoria: null }),
    ]);
  });
  it("sin nada adentro, o todo dañado, no hay de qué", () => {
    expect(prendasParaEtiquetar(null, [], categoriaDe)).toEqual([]);
    expect(prendasParaEtiquetar([entro("Top Amaya", "v1", 2, 2), entro("Suelta", null, 4)], [], categoriaDe)).toEqual([]);
  });
});
