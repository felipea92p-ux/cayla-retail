import { describe, expect, it } from "vitest";
import type { RecepcionReciente } from "./compras-reglas";
import type { EnvioEnPortada } from "./portada-de-recibir-reglas";
import {
  alternarFiltro,
  filtrarEnvios,
  haceCuanto,
  opcionesDeFiltro,
  textoDeFiltro,
  cuentaPorVista,
  enviosPorCerrar,
  envioQueSigue,
  filasDeLaSede,
  marcasDichas,
  ordenarPorInstante,
  paraAnular,
  parteEnStock,
  textoAvance,
  textoEnElStock,
  textoVaEnElStock,
  textoBuscableDeFila,
  titularDeLoQueSigue,
  vistaDe,
  vistaInicial,
  type FilaDeEnvio,
} from "./envios-de-la-sede-reglas";
import type { EnvioPorAbrir, OrdenDirecta } from "./recepcion-envio-reglas";

const HOY = "2026-11-17";
const envio = (o: Partial<EnvioPorAbrir>): EnvioPorAbrir => ({
  id: "d1", numero: "ENV-000001", numeroGuia: null, estado: "en_camino", despachadoEn: "2026-11-16T15:00:00Z", unidades: 100, lineas: 4,
  ordenes: ["OC-000010"], proveedores: ["Textiles Andina SAC"], marcas: ["Anqori"], creadoPorMi: false, bolsas: 0, stickers: [], ...o,
});
const orden = (o: Partial<OrdenDirecta>): OrdenDirecta => ({ ordenId: "o1", numero: "OC-000020", proveedor: "Confecciones del Sur", marcas: ["Surena"], unidadesPorEnviar: 30, creadaPorMi: false, ...o });
const lote = (o: Partial<RecepcionReciente>): RecepcionReciente => ({
  loteId: "l1", despachoId: null, envioNumero: null, fecha: "2026-11-10T15:00:00Z", ubicacion: "Tienda Trujillo", proveedorId: "p", proveedorNombre: "Textiles Andina SAC",
  numeroGuia: null, nota: null, recibidoPor: "Micaela", unidades: 12, lineas: 1, conFactura: false, compraId: null, documento: null,
  detalle: [{ referencia: "Blusa", sku: "CMS-0002-ROS-M", talla: "M", color: "Rosado", marca: "Anqori", cantidad: 12 }], ...o,
});
const pendiente = (o: Partial<{ despachoId: string; numero: string | null; cerradoEn: string | null; porSeparar: number; porDetallar: number; porCrear: number }>) => ({
  despachoId: "d9", numero: "ENV-000009", cerradoEn: "2026-11-05T15:00:00Z", porSeparar: 0, porDetallar: 0, porCrear: 0, ...o,
});
const fila = (o: Partial<FilaDeEnvio>): FilaDeEnvio => ({
  clave: "x", estado: "contando", numero: "ENV-000001", sinNumero: null, marcas: [], proveedores: [], instante: "2026-11-16T15:00:00Z", unidades: 100, contadas: 0, enStock: 0, danadas: 0,
  faltan: 0, calza: false, version: 1, sinProveedor: [], prendas: [], modelos: 0, nombres: [], queFalta: [], creadoPorMi: false, sinAviso: false, bolsas: 0, href: "/recibir/envio/x", ...o,
});
const portada = (o: Partial<EnvioEnPortada>): EnvioEnPortada => ({
  version: 1, sinAviso: false, contadas: 0, enStock: 0, danadas: 0, esperadas: 0, faltan: 0, calza: false, marcas: [], proveedores: [], proveedorPorConfirmar: false, sinProveedor: [], modelos: 0, nombres: [], prendas: [], ...o,
});

describe("filasDeLaSede: cada envío, una sola fila con un solo estado", () => {
  it("un envío abierto con prendas en el stock es UNA fila «contando»: sus llegadas no salen además como terminadas", () => {
    const filas = filasDeLaSede({
      envios: [envio({ id: "d21", numero: "ENV-000021", estado: "abierto", unidades: 119 })],
      ordenes: [],
      aMedias: { d21: { enStock: 24, contadas: 68 } },
      porTerminar: [],
      recibidos: [lote({ loteId: "a", despachoId: "d21", envioNumero: "ENV-000021", unidades: 24 }), lote({ loteId: "b" })],
    });
    expect(filas.map((f) => [f.clave, f.estado])).toEqual([["d21", "contando"], ["b", "terminado"]]);
    expect(filas[0]).toMatchObject({ unidades: 119, contadas: 68, enStock: 24, href: "/recibir/envio/d21" });
  });
  it("uno por terminar tampoco sale como terminado, y toma de sus llegadas las marcas, los proveedores y lo que ya entró", () => {
    const filas = filasDeLaSede({
      envios: [],
      ordenes: [],
      porTerminar: [pendiente({ despachoId: "d9", porSeparar: 79, porDetallar: 43 })],
      recibidos: [lote({ loteId: "a", despachoId: "d9", envioNumero: "ENV-000009", unidades: 12 })],
    });
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ estado: "por_terminar", marcas: ["Anqori"], proveedores: ["Textiles Andina SAC"], enStock: 12, unidades: null, queFalta: ["79 por separar", "43 por poner tallas"], faltan: 122, href: "/recibir/envio/d9" });
  });
  it("una orden sin guía y un envío en camino son filas; quien hizo la orden no lleva a recibirla", () => {
    const filas = filasDeLaSede({ envios: [envio({ estado: "abierto", creadoPorMi: true })], ordenes: [orden({})], porTerminar: [], recibidos: [] });
    expect(filas.map((f) => f.estado)).toEqual(["contando", "sin_guia"]);
    expect(filas[0].href).toBeNull();
    expect(filas[1]).toMatchObject({ numero: "OC-000020", instante: null, unidades: 30 });
  });
  it("uno que llegó sin aviso no trae líneas: sus prendas son lo que ya se contó, o nada", () => {
    const sinAviso = envio({ id: "s", lineas: 0, ordenes: [], unidades: 0, estado: "abierto", proveedores: [] });
    const [contado] = filasDeLaSede({ envios: [sinAviso], ordenes: [], aMedias: { s: { enStock: 60, contadas: 60 } }, proveedoresSinAviso: { s: ["Jacard Perú SAC", "Janet Ramos"] }, porTerminar: [], recibidos: [] });
    expect(contado).toMatchObject({ sinAviso: true, unidades: 60, enStock: 60, proveedores: ["Jacard Perú SAC", "Janet Ramos"] });
    const [sinContar] = filasDeLaSede({ envios: [sinAviso], ordenes: [], porTerminar: [], recibidos: [] });
    expect(sinContar.unidades).toBeNull();
  });
  it("una llegada sin envío es una fila terminada con su nombre", () => {
    const [f] = filasDeLaSede({ envios: [], ordenes: [], porTerminar: [], recibidos: [lote({ loteId: "z" })] });
    expect(f).toMatchObject({ estado: "terminado", numero: null, sinNumero: "Sin envío", enStock: 12 });
  });
  it("sale del más nuevo al más antiguo; lo que no tiene fecha (una orden sin guía), al final", () => {
    const filas = filasDeLaSede({
      envios: [envio({ id: "viejo", despachadoEn: "2026-11-02T15:00:00Z" }), envio({ id: "nuevo", despachadoEn: "2026-11-16T15:00:00Z" })],
      ordenes: [orden({})],
      porTerminar: [],
      recibidos: [lote({ loteId: "medio", fecha: "2026-11-10T15:00:00Z" })],
    });
    expect(filas.map((f) => f.clave)).toEqual(["nuevo", "medio", "viejo", "o1"]);
    expect(ordenarPorInstante(filas, "asc").map((f) => f.clave)).toEqual(["viejo", "medio", "nuevo", "o1"]);
  });
});

describe("con lo que manda la portada (ADR-0781)", () => {
  const prenda = { id: "p1", nombre: "Blusa Emma", foto: null, colorHex: null, prefijo: "BLU", familia: null, categoria: "Blusas", enStock: 4, falta: 2 };
  it("uno sin aviso toma de la portada sus marcas, sus proveedores, sus prendas y cuánto falta", () => {
    const [f] = filasDeLaSede({
      envios: [envio({ id: "s", lineas: 0, ordenes: [], unidades: 0, estado: "abierto", proveedores: [], marcas: [] })],
      ordenes: [], porTerminar: [], recibidos: [],
      portada: { s: portada({ sinAviso: true, contadas: 6, enStock: 4, faltan: 2, marcas: ["Anqori"], proveedores: ["Textiles Andina SAC"], proveedorPorConfirmar: true, sinProveedor: ["Surena"], modelos: 1, nombres: ["Blusa Emma"], prendas: [prenda] }) },
    });
    expect(f).toMatchObject({ contadas: 6, enStock: 4, faltan: 2, marcas: ["Anqori"], proveedores: ["Textiles Andina SAC", "Proveedor por confirmar"], sinProveedor: ["Surena"], modelos: 1 });
    expect(f!.prendas).toEqual([prenda]);
    // Se busca un envío por una prenda que trae.
    expect(textoBuscableDeFila(f!)).toContain("blusa emma");
  });
  it("uno de Compras conserva las marcas y los proveedores de su guía", () => {
    const [f] = filasDeLaSede({ envios: [envio({ estado: "abierto" })], ordenes: [], porTerminar: [], recibidos: [], portada: { d1: portada({ contadas: 10, enStock: 10, faltan: 90, marcas: ["Otra"] }) } });
    expect(f).toMatchObject({ marcas: ["Anqori"], proveedores: ["Textiles Andina SAC"], faltan: 90 });
  });
  it("sin la portada, lo que falta es lo que decía el envío menos lo que entró", () => {
    const [f] = filasDeLaSede({ envios: [envio({ estado: "abierto", unidades: 119 })], ordenes: [], porTerminar: [], recibidos: [], aMedias: { d1: { enStock: 24, contadas: 68 } }, portada: null });
    expect(f).toMatchObject({ faltan: 95, calza: false, prendas: [] });
  });
  it("un fardo de bolsas no trae líneas: lo que falta sale de sus unidades aunque la portada diga 0", () => {
    const [f] = filasDeLaSede({ envios: [envio({ estado: "abierto", lineas: 0, ordenes: [], unidades: 36, bolsas: 2 })], ordenes: [], porTerminar: [], recibidos: [], portada: { d1: portada({ contadas: 10, enStock: 10, faltan: 0 }) } });
    expect(f!.faltan).toBe(26);
  });
});

describe("las vistas: por lo que hay que hacer", () => {
  const porContar = fila({ clave: "contar", contadas: 146, enStock: 146, faltan: 12 });
  const vacio = fila({ clave: "vacio", contadas: 0 });
  const porCerrar = fila({ clave: "cerrar", contadas: 60, enStock: 60 });
  const porTerminar = fila({ clave: "por-terminar", estado: "por_terminar", queFalta: ["3 por separar"], faltan: 3 });
  const camino = fila({ clave: "camino", estado: "en_camino", href: null });
  const sinGuia = fila({ clave: "sin-guia", estado: "sin_guia", href: null });
  const cerrado = fila({ clave: "cerrado", estado: "terminado", href: null });
  const todas = [porContar, vacio, porCerrar, porTerminar, camino, sinGuia, cerrado];
  it("cada fila va en una sola", () => {
    expect(todas.map(vistaDe)).toEqual(["terminar", "terminar", "cerrar", "terminar", "camino", "camino", "cerrados"]);
    expect(cuentaPorVista(todas)).toEqual({ terminar: 3, cerrar: 1, camino: 2, cerrados: 1 });
  });
  it("un envío que nadie contó no está completo: no se ofrece cerrarlo", () => {
    expect(enviosPorCerrar(todas).map((f) => f.clave)).toEqual(["cerrar"]);
    expect(enviosPorCerrar([fila({ contadas: 60, enStock: 60, creadoPorMi: true })])).toEqual([]);
  });
  it("abre en «Por cerrar»; si ahí no hay nada, en la primera que tiene algo", () => {
    expect(vistaInicial(todas)).toBe("cerrar");
    expect(vistaInicial([porCerrar, camino, cerrado])).toBe("cerrar");
    expect(vistaInicial([porTerminar, camino, cerrado])).toBe("terminar");
    expect(vistaInicial([camino, cerrado])).toBe("camino");
    expect(vistaInicial([cerrado])).toBe("cerrados");
    expect(vistaInicial([])).toBe("cerrar");
  });
  it("«Sigue aquí» es el más nuevo que alguien ya empezó; después uno por terminar; después uno vacío", () => {
    const viejo = { ...porContar, clave: "viejo", instante: "2026-11-10T15:00:00Z" };
    const vacioDeHoy = { ...vacio, instante: "2026-11-17T15:00:00Z" };
    expect(envioQueSigue([viejo, vacioDeHoy, porContar, porTerminar])?.clave).toBe("contar");
    expect(envioQueSigue([vacioDeHoy, porTerminar])?.clave).toBe("por-terminar");
    expect(envioQueSigue([vacioDeHoy, porCerrar])?.clave).toBe("vacio");
    expect(envioQueSigue([porCerrar, camino, cerrado])).toBeNull();
    // Quien hizo la orden no la recibe (decisión 17).
    expect(envioQueSigue([{ ...porContar, creadoPorMi: true, href: null }])).toBeNull();
  });
});

describe("hace cuánto", () => {
  const cuanto = (instante: string | null) => haceCuanto(fila({ instante }), HOY);
  it("en días hasta dos semanas, después en semanas y en meses", () => {
    expect([cuanto("2026-11-17T15:00:00Z"), cuanto("2026-11-16T15:00:00Z"), cuanto("2026-11-11T15:00:00Z"), cuanto("2026-11-03T15:00:00Z"), cuanto("2026-09-29T15:00:00Z"), cuanto("2026-08-17T15:00:00Z"), cuanto(null)]).toEqual([
      "Hoy", "Ayer", "Hace 6 días", "Hace 2 semanas", "Hace 7 semanas", "Hace 3 meses", "Sin fecha",
    ]);
  });
  it("el día se lee en Lima: las 22:00 del 16 en Lima ya son el 17 en UTC, y siguen siendo «ayer»", () => {
    expect(cuanto("2026-11-17T03:00:00Z")).toBe("Ayer");
  });
});

describe("los filtros de la lista", () => {
  const filas = [
    fila({ clave: "reciente", instante: "2026-11-15T15:00:00Z", marcas: ["Kantu", "Quena"], contadas: 10, enStock: 9, faltan: 1 }),
    fila({ clave: "mes", instante: "2026-10-25T15:00:00Z", marcas: ["Quena"], contadas: 10, enStock: 2, faltan: 8 }),
    fila({ clave: "viejo", instante: "2026-09-01T15:00:00Z", marcas: ["Nativa"], contadas: 10, enStock: 5, faltan: 5 }),
    fila({ clave: "sin-fecha", instante: null, marcas: ["Kantu"], contadas: 0, enStock: 0, faltan: 0 }),
  ];
  const quedan = (...puestos: string[]) => filtrarEnvios(filas, puestos, HOY).map((f) => f.clave);
  it("sin ninguno, todas: del más nuevo al más antiguo y sin fecha al final", () => {
    expect(quedan()).toEqual(["reciente", "mes", "viejo", "sin-fecha"]);
  });
  it("cuándo llegó: dos tramos suman, y lo que no tiene fecha no entra en ninguno", () => {
    expect(quedan("c:semana")).toEqual(["reciente"]);
    expect(quedan("c:mes")).toEqual(["reciente", "mes"]);
    expect(quedan("c:semana", "c:antes")).toEqual(["reciente", "viejo"]);
  });
  it("marca: dos suman; marca y fecha se cruzan", () => {
    expect(quedan("m:Kantu", "m:Nativa")).toEqual(["reciente", "viejo", "sin-fecha"]);
    expect(quedan("m:Quena", "c:semana")).toEqual(["reciente"]);
  });
  it("el orden: el más antiguo o el menos avanzado primero", () => {
    expect(quedan("o:antiguo")).toEqual(["viejo", "mes", "reciente", "sin-fecha"]);
    expect(quedan("o:menos")).toEqual(["sin-fecha", "mes", "viejo", "reciente"]);
  });
  it("de los órdenes cabe uno solo; lo demás se suma y se quita", () => {
    expect(alternarFiltro(["o:antiguo", "m:Kantu"], "o:menos")).toEqual(["m:Kantu", "o:menos"]);
    expect(alternarFiltro(["m:Kantu"], "m:Quena")).toEqual(["m:Kantu", "m:Quena"]);
    expect(alternarFiltro(["m:Kantu", "c:semana"], "m:Kantu")).toEqual(["c:semana"]);
  });
  it("cada marca dice cuántos envíos la traen, en orden alfabético", () => {
    expect(opcionesDeFiltro(filas).filter((o) => o.apartado === "Marca").map((o) => `${o.texto} ${o.cantidad}`)).toEqual(["Kantu 2", "Nativa 1", "Quena 2"]);
    expect(["c:mes", "o:menos", "m:Kantu"].map(textoDeFiltro)).toEqual(["Último mes", "Menos avanzado primero", "Kantu"]);
  });
});

describe("anular: solo lo que se abrió sin aviso, nadie contó y lleva días", () => {
  const vacio = fila({ sinAviso: true, contadas: 0, instante: "2026-11-10T15:00:00Z" });
  it("uno de hace una semana, sí; uno de hoy, uno contado o uno de Compras, no", () => {
    expect(paraAnular(vacio, HOY)).toBe(true);
    expect(paraAnular({ ...vacio, instante: "2026-11-17T15:00:00Z" }, HOY)).toBe(false);
    expect(paraAnular({ ...vacio, contadas: 3 }, HOY)).toBe(false);
    expect(paraAnular({ ...vacio, sinAviso: false }, HOY)).toBe(false);
    expect(paraAnular({ ...vacio, version: null }, HOY)).toBe(false);
  });
});

describe("cómo va, en una línea", () => {
  it("dice lo que falta; si no falta nada, lo que entró; si nadie contó, eso", () => {
    expect(textoAvance(fila({ contadas: 146, enStock: 146, faltan: 12 }))).toBe("Faltan 12 de 158");
    expect(textoAvance(fila({ contadas: 3, enStock: 2, faltan: 1 }))).toBe("Falta 1 de 3");
    expect(textoAvance(fila({ contadas: 60, enStock: 60 }))).toBe("60 prendas en el stock");
    expect(textoAvance(fila({ contadas: 0 }))).toBe("Nadie contó nada");
    expect(textoAvance(fila({ estado: "en_camino", unidades: 40 }))).toBe("Compras anotó 40 prendas");
    expect(textoAvance(fila({ estado: "terminado", enStock: 1 }))).toBe("1 prenda en el stock");
  });
  it("las dañadas entraron, pero aparte: no se dicen «en el stock»", () => {
    expect(textoAvance(fila({ contadas: 60, enStock: 60, danadas: 3 }))).toBe("57 prendas en el stock y 3 dañadas aparte");
    expect(textoVaEnElStock(fila({ contadas: 51, enStock: 39, danadas: 1, faltan: 12 }))).toBe("38 de 51 en el stock y 1 dañada aparte");
    expect(textoVaEnElStock(fila({ contadas: 51, enStock: 39, faltan: 12 }))).toBe("39 de 51 en el stock");
    expect(textoEnElStock([fila({ enStock: 60, danadas: 3 }), fila({ enStock: 1 })])).toBe("58 prendas en el stock y 3 dañadas aparte");
    expect(textoEnElStock([fila({ enStock: 1 })])).toBe("1 prenda en el stock");
    // Un dato raro de la base (más dañadas que lo que entró) nunca da una cuenta negativa.
    expect(textoEnElStock([fila({ enStock: 2, danadas: 9 })])).toBe("0 prendas en el stock y 2 dañadas aparte");
  });
  it("lo que falta terminar se dice como se habla, sin puntos entre medio", () => {
    expect(textoAvance(fila({ estado: "por_terminar", unidades: null, queFalta: ["79 por separar"] }))).toBe("79 por separar");
    expect(textoAvance(fila({ estado: "por_terminar", unidades: null, enStock: 12, queFalta: ["79 por separar", "3 por crear"] }))).toBe("12 en el stock, 79 por separar y 3 por crear");
  });
  it("el titular de «Sigue aquí»", () => {
    expect(titularDeLoQueSigue(fila({ contadas: 146, enStock: 146, faltan: 12 }))).toBe("Faltan 12 prendas");
    expect(titularDeLoQueSigue(fila({ contadas: 2, enStock: 1, faltan: 1 }))).toBe("Falta 1 prenda");
    expect(titularDeLoQueSigue(fila({ contadas: 0 }))).toBe("Nadie contó nada");
  });
  it("la barra: qué parte ya está en el stock; sin nada que medir, no hay", () => {
    expect(parteEnStock(fila({ contadas: 30, enStock: 30, faltan: 90 }))).toBe(0.25);
    expect(parteEnStock(fila({ contadas: 0 }))).toBeNull();
    expect(parteEnStock(fila({ estado: "en_camino" }))).toBeNull();
    expect(parteEnStock(fila({ estado: "terminado" }))).toBe(1);
  });
  it("las marcas: hasta tres, todas; con más, dos y cuántas quedan", () => {
    expect(marcasDichas([])).toBeNull();
    expect(marcasDichas(["Kantu"])).toBe("Kantu");
    expect(marcasDichas(["Kantu", "Quena", "Amuza"])).toBe("Kantu, Quena y Amuza");
    expect(marcasDichas(["Kantu", "Quena", "Amuza", "Strend"])).toBe("Kantu, Quena y 2 más");
  });
});

describe("la búsqueda", () => {
  it("encuentra por número, guía, orden, marca, proveedor y estado, sin tildes", () => {
    const [f] = filasDeLaSede({ envios: [envio({ numeroGuia: "T001-552", estado: "abierto" })], ordenes: [], porTerminar: [], recibidos: [] });
    const t = textoBuscableDeFila(f);
    for (const q of ["env-000001", "t001-552", "oc-000010", "anqori", "andina", "contando"]) expect(t.includes(q), q).toBe(true);
  });
});

describe("un envío de muchos proveedores", () => {
  it("el buscador encuentra a cada uno por su nombre", () => {
    const [f] = filasDeLaSede({ envios: [envio({ proveedores: ["Textiles Andina SAC", "Confecciones del Sur EIRL"] })], ordenes: [], porTerminar: [], recibidos: [] });
    expect(textoBuscableDeFila(f)).toContain("confecciones del sur");
  });
});

describe("ADR-0721: un fardo de bolsas", () => {
  it("no es «sin aviso»: trae sus prendas, sus marcas y cuántas bolsas", () => {
    const [f] = filasDeLaSede({
      envios: [envio({ id: "f", lineas: 0, ordenes: [], unidades: 36, proveedores: ["Textiles Sol del Norte SAC"], marcas: ["Kero"], bolsas: 2, stickers: ["0412", "0420"] })],
      ordenes: [], porTerminar: [], recibidos: [],
    });
    expect(f).toMatchObject({ sinAviso: false, bolsas: 2, unidades: 36, marcas: ["Kero"], proveedores: ["Textiles Sol del Norte SAC"] });
  });
});
