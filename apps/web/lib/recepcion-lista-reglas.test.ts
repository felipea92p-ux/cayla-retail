import { describe, expect, it } from "vitest";
import { leerConteosDelEnvio, lineasParaContar, type LineaParaContar } from "./recepcion-conteo-reglas";
import type { LineaEnvio } from "./recepcion-envio-reglas";
import { agruparLineas } from "./recepcion-grupos-reglas";
import {
  alTocarOpcion,
  categoriaDeLoQueSeMira,
  claveEnElStock,
  conBuscador,
  conQueSeAbre,
  cuandoEntro,
  cuantasFilas,
  enElStockQueSeVe,
  filasEnOrden,
  loQueLeFalta,
  marcadasEnLaLista,
  opcionesDeLaLista,
  ordenDeFabrica,
  porCategoria,
  quienLaCuenta,
  repartirLaLista,
  TOPE_DE_FILAS,
  vaSuelta,
  type FilaEnElStock,
} from "./recepcion-lista-reglas";
import { categoriasDelEnvio, cifrasDelResumen, SIN_FILTRO, yaEnStockDelEnvio } from "./recepcion-modelos-reglas";

const VESTIDOS = { id: "c-ves", nombre: "Vestidos", prefijo: "VES", familia: "vestidos" };
const FALDAS = { id: "c-fal", nombre: "Faldas", prefijo: "FAL", familia: "faldas" };
const KANTU = { id: "m-kantu", nombre: "Kantu" };
const SUR = { id: "p-sur", nombre: "Confecciones del Sur" };
type Cuerpo = { contadas: number; separado?: unknown; en_stock?: number; por?: { id: string; nombre: string } };

const linea = (id: string, enviado: number, extra: Partial<LineaEnvio> = {}): LineaEnvio => ({
  id, orden: { id: "o1", numero: "OC-000001" }, posicion: 1, proveedor: SUR, categoria: VESTIDOS, marca: KANTU, descripcion: null, enviado, costoUnitario: 30, compraItemId: null,
  precioVentaSugerido: null, prendaElegida: null, rasgos: [], precioVistoAfuera: null, ...extra,
});
function contar(l: LineaEnvio, c: Cuerpo | null = null): LineaParaContar {
  const conteo = c
    ? (leerConteosDelEnvio({ despacho_id: "d1", conteos: [{ despacho_item_id: l.id, contadas: c.contadas, separado: c.separado ?? { prendas: [], nuevas: [] }, en_stock: c.en_stock ?? 0, version: 1, contado_por: c.por ?? { id: "per1", nombre: "Mariana Ruiz" }, pendientes: [] }] })?.conteos[0] ?? null)
    : null;
  return { clave: `item:${l.id}`, linea: l, conteo, categoria: l.categoria, marca: l.marca, proveedor: l.proveedor, dijeron: l.enviado };
}
const prenda = (id: string, nombre: string, cantidad: number, variantes: unknown = null) => ({ prendas: [{ producto_id: id, nombre, cantidad, variantes }], nuevas: [] });
const elegida = (id: string, nombre: string) => ({ descripcion: nombre, prendaElegida: { productoId: id, nombre, codigo: null } });
const TALLAS = [{ variante_id: "v1", talla: "M", color: "Negro", cantidad: 4, danadas: 0 }];

/** Un envío con una de cada: sin contar, contada con y sin tallas, por crear, a medias, que no llegó, adentro del todo y una categoría sin modelos. */
const envio = () =>
  categoriasDelEnvio(
    agruparLineas([
      contar(linea("sin-contar", 5, elegida("p1", "Vestido Sofía"))),
      contar(linea("contada", 4, elegida("p2", "Vestido Antonella")), { contadas: 4, separado: prenda("p2", "Vestido Antonella", 4, TALLAS) }),
      contar(linea("sin-tallas", 3, elegida("p3", "Vestido Lima")), { contadas: 2, separado: prenda("p3", "Vestido Lima", 2) }),
      contar(linea("nueva", 6, { descripcion: "Vestido Mar" }), { contadas: 6, separado: { prendas: [], nuevas: [{ cantidad: 6, descripcion: "Vestido Mar" }] } }),
      contar(linea("no-llego", 2, elegida("p5", "Vestido Sol")), { contadas: 0, separado: prenda("p5", "Vestido Sol", 0) }),
      contar(linea("faldas", 12, { categoria: FALDAS })),
    ]),
  );

describe("conQueSeAbre: con qué prenda se abre la mesa", () => {
  const sinTallas = contar(linea("sin-tallas", 3, elegida("p3", "Vestido Lima")), { contadas: 3, separado: prenda("p3", "Vestido Lima", 3) });
  const noLlego = contar(linea("no-llego", 2, elegida("p5", "Vestido Sol")), { contadas: 0, separado: prenda("p5", "Vestido Sol", 0) });
  const conTallas = contar(linea("contada", 4, elegida("p2", "Vestido Antonella")), { contadas: 4, separado: prenda("p2", "Vestido Antonella", 4, TALLAS) });
  const abre = (...ls: LineaParaContar[]) => conQueSeAbre(categoriasDelEnvio(agruparLineas(ls)))?.modelo?.nombre ?? null;

  it("con algo sin contar, eso va primero", () => expect(conQueSeAbre(envio())?.modelo?.nombre).toBe("Vestido Sofía"));
  it("todo contado: lo que ya se puede llevar", () => expect(abre(noLlego, sinTallas, conTallas)).toBe("Vestido Antonella"));
  it("si nada se puede llevar todavía, lo que falta terminar, aunque una que no llegó venga antes", () => expect(abre(noLlego, sinTallas)).toBe("Vestido Lima"));
  it("sin nada por terminar no elige ninguna", () => expect(abre(noLlego)).toBeNull());
});

describe("repartirLaLista: qué va en «Por terminar» y qué no llegó", () => {
  const r = repartirLaLista(envio());

  it("lo que falta, en el orden del envío, con la cantidad que falta; la categoría sin modelos es una fila", () => {
    expect(r.porTerminar.map((f) => [f.nombre, f.n, f.difiere, f.parada === null])).toEqual([
      ["Vestido Sofía", 5, false, false],
      ["Vestido Antonella", 4, false, false],
      ["Vestido Lima", 2, true, false],
      ["Vestido Mar", 6, false, false],
      ["Faldas", 12, false, true],
    ]);
    expect(r.faltan).toBe(29);
  });

  it("lo que se contó a cero va aparte: ni falta ni entró", () => {
    expect(r.noLlegaron.map((f) => [f.nombre, f.n])).toEqual([["Vestido Sol", 0]]);
  });

  it("bajo el nombre dice UNA cosa: la primera que le falta", () => {
    const dice = r.porTerminar.map((f) => loQueLeFalta(f, { marca: "Kantu" }));
    expect(dice).toEqual(["Kantu", "Falta llevarla", "Faltan sus tallas", "Falta crearla", "Falta decir cuál es"]);
    expect(loQueLeFalta(r.porTerminar[0], { marca: null })).toBe("Falta contarla");
    expect(loQueLeFalta(r.porTerminar[2], { marca: "Kantu", porCorregir: true })).toBe("Falta corregirla");
    // Otra persona tiene esa pila: se avisa antes que nada, para no contarla dos veces.
    expect(loQueLeFalta(r.porTerminar[1], { marca: "Kantu", laCuenta: "Mariana" })).toBe("Mariana la cuenta");
    expect(loQueLeFalta(r.porTerminar[0], { marca: "Kantu", laCuenta: "Mariana" })).toBe("Kantu");
  });

  it("lo que ya entró entero no se repite arriba; lo que entró a medias queda con lo que falta", () => {
    const recibidos = [
      { despachoItemId: "entera", extra: null, varianteId: "v1", productoId: "p1", prenda: "Vestido Sofía", talla: "M", color: "Negro", cantidad: 5, danadas: 0, costoUnitario: 30, categoria: "Vestidos", marca: "Kantu" },
      { despachoItemId: "media", extra: null, varianteId: "v2", productoId: "p2", prenda: "Vestido Antonella", talla: "M", color: "Negro", cantidad: 3, danadas: 0, costoUnitario: 30, categoria: "Vestidos", marca: "Kantu" },
    ];
    // Al salir, la base quita de lo separado lo que ya entró y lo deja en `en_stock`.
    const conteo = (id: string, contadas: number, en_stock: number, separado: unknown) => ({ despacho_item_id: id, contadas, en_stock, separado, version: 2, pendientes: [] });
    const conteos = leerConteosDelEnvio({ despacho_id: "d1", conteos: [conteo("entera", 5, 5, { prendas: [], nuevas: [] }), conteo("media", 7, 3, prenda("p2", "Vestido Antonella", 4, TALLAS))] });
    const lineas = [linea("entera", 5, elegida("p1", "Vestido Sofía")), linea("media", 7, elegida("p2", "Vestido Antonella"))];
    const cs = categoriasDelEnvio(agruparLineas(lineasParaContar({ lineas, recibidos }, conteos)));
    const { porTerminar, faltan } = repartirLaLista(cs);
    const adentro = yaEnStockDelEnvio(recibidos).reduce((a, y) => a + y.cantidad, 0);
    expect(porTerminar.map((f) => [f.nombre, f.n])).toEqual([["Vestido Antonella", 4]]);
    // «N de M en el stock»: lo de adentro más lo que falta es todo lo del envío, ni una de más.
    expect(adentro + faltan).toBe(12);
  });
});

describe("quienLaCuenta", () => {
  const l = contar(linea("a", 4), { contadas: 4, por: { id: "per2", nombre: "Lucía Paredes" } });
  it("dice el primer nombre de quien la contó, salvo que sea quien está recibiendo", () => {
    expect(quienLaCuenta([l], "per1")).toBe("Lucía");
    expect(quienLaCuenta([l], "per2")).toBeNull();
    expect(quienLaCuenta([contar(linea("b", 2))], null)).toBeNull();
  });
});

describe("orden y filtros", () => {
  it("de fábrica: pocas, sueltas y lo último arriba; más de ocho, juntas por categoría", () => {
    expect([0, 8, 9, 60].map(ordenDeFabrica)).toEqual(["reciente", "reciente", "categoria", "categoria"]);
    expect([5, 6].map(conBuscador)).toEqual([false, true]);
  });

  it("por nombre se ordena; lo demás queda como vino en el envío", () => {
    const { porTerminar } = repartirLaLista(envio());
    expect(filasEnOrden(porTerminar, "nombre").map((f) => f.nombre)).toEqual(["Faldas", "Vestido Antonella", "Vestido Lima", "Vestido Mar", "Vestido Sofía"]);
    expect(filasEnOrden(porTerminar, "reciente")).toEqual(porTerminar);
  });

  it("solo ofrece ver lo que hay; sin aviso, ni «Cuadran» ni «Nuevas»", () => {
    const cifras = cifrasDelResumen(envio());
    const con = opcionesDeLaLista(cifras, SIN_FILTRO, { sinAviso: false, proveedores: [], marcas: [{ valor: "m-kantu", etiqueta: "Kantu" }] });
    expect(con.filter((o) => o.apartado === "Ver solo").every((o) => (o.cantidad ?? 0) > 0)).toBe(true);
    expect(con.map((o) => o.apartado)).toEqual([...con.map((o) => o.apartado)].sort((a, b) => ["Ver solo", "Ordenar", "Marca"].indexOf(a) - ["Ver solo", "Ordenar", "Marca"].indexOf(b)));
    const sin = opcionesDeLaLista(cifras, SIN_FILTRO, { sinAviso: true, proveedores: [], marcas: [] }).map((o) => o.valor);
    expect(sin.some((v) => v.startsWith("tipo:") || v === "estado:cuadran" || v === "estado:diferencia")).toBe(false);
    // El que está puesto se ofrece aunque ya no quede ninguna: hay que poder quitarlo.
    expect(opcionesDeLaLista(cifras, { ...SIN_FILTRO, estado: "despues" }, { sinAviso: true, proveedores: [], marcas: [] }).map((o) => o.valor)).toContain("estado:despues");
  });

  it("tocar una opción: una de cada apartado, tocarla otra vez la quita, y el orden siempre es alguno", () => {
    const a = alTocarOpcion(SIN_FILTRO, "categoria", "estado:por-contar");
    expect(marcadasEnLaLista(a.filtro, a.orden)).toEqual(["estado:por-contar", "orden:categoria"]);
    const b = alTocarOpcion(a.filtro, a.orden, "tipo:nuevo");
    expect(marcadasEnLaLista(b.filtro, b.orden)).toEqual(["tipo:nuevo", "orden:categoria"]);
    const c = alTocarOpcion(b.filtro, b.orden, "marca:m:con:dos");
    expect(c.filtro.marcaId).toBe("m:con:dos");
    const d = alTocarOpcion(c.filtro, c.orden, "tipo:nuevo");
    expect(d.filtro.tipo).toBeNull();
    expect(alTocarOpcion(d.filtro, "nombre", "orden:nombre").orden).toBe("nombre");
    expect(alTocarOpcion(SIN_FILTRO, "nombre", "proveedor:p-sur").filtro.proveedorId).toBe("p-sur");
  });
});

describe("«En el stock»", () => {
  const y = (nombre: string, categoria: string | null, cantidad: number, entro: string | null = null, marca: string | null = "Kantu"): FilaEnElStock => ({ ...yaEnStockDelEnvio([{ prenda: nombre, cantidad, categoria, marca }])[0], entro });
  const ya = [y("Falda Emma", "Faldas", 4, "2026-12-29T15:00:00Z"), y("Vestido Sofía", "Vestidos", 6, "2026-12-29T16:00:00Z"), y("Blusa Alba", "Blusas", 2, null, "Quena"), y("vestido angelino", "Vestidos", 3, "2026-12-28T16:00:00Z")];
  const cs = envio();

  it("lo último arriba, o por nombre", () => {
    expect(enElStockQueSeVe(ya, SIN_FILTRO, "reciente", cs).map((f) => f.prenda)).toEqual(["Vestido Sofía", "Falda Emma", "vestido angelino", "Blusa Alba"]);
    expect(enElStockQueSeVe(ya, SIN_FILTRO, "nombre", cs).map((f) => f.prenda)).toEqual(["Blusa Alba", "Falda Emma", "vestido angelino", "Vestido Sofía"]);
  });

  it("busca sin tildes en el nombre, la categoría y la marca", () => {
    const con = (texto: string) => enElStockQueSeVe(ya, { ...SIN_FILTRO, texto }, "nombre", cs).map((f) => f.prenda);
    expect(con("SOFIA")).toEqual(["Vestido Sofía"]);
    expect(con("falda")).toEqual(["Falda Emma"]);
    expect(con("quena")).toEqual(["Blusa Alba"]);
  });

  it("un estado o un tipo es de lo que se está contando: lo de adentro no sale; una marca sí lo filtra", () => {
    expect(enElStockQueSeVe(ya, { ...SIN_FILTRO, estado: "por-contar" }, "nombre", cs)).toEqual([]);
    expect(enElStockQueSeVe(ya, { ...SIN_FILTRO, marcaId: "m-kantu" }, "nombre", cs).map((f) => f.prenda)).toEqual(["Falda Emma", "vestido angelino", "Vestido Sofía"]);
  });

  it("junta por categoría en el orden del envío, con su suma; lo que ya no tiene la suya va al final y sin su «+»", () => {
    const g = porCategoria(ya, cs);
    expect(g.map((x) => [x.nombre, x.filas.length, x.unidades, x.clave !== null])).toEqual([
      ["Vestidos", 2, 9, true],
      ["Faldas", 1, 4, true],
      ["Blusas", 1, 2, false],
    ]);
    expect(g.reduce((a, x) => a + x.unidades, 0)).toBe(15);
  });

  it("la categoría de lo que se mira es la de su fila; sin nada a la vista, o con algo que no está, ninguna", () => {
    const g = porCategoria(ya, cs);
    expect(categoriaDeLoQueSeMira(g, claveEnElStock({ prenda: "Vestido Sofía", categoria: "Vestidos" }))).toBe("Vestidos");
    expect(categoriaDeLoQueSeMira(g, claveEnElStock({ prenda: "Falda Emma", categoria: "Faldas" }))).toBe("Faldas");
    expect(categoriaDeLoQueSeMira(g, claveEnElStock({ prenda: "Falda Emma", categoria: "Shorts" }))).toBeNull();
    expect(categoriaDeLoQueSeMira(g, null)).toBeNull();
  });

  it("la misma prenda en dos categorías son dos filas con su propia llave", () => {
    expect(claveEnElStock({ prenda: "Falda Jean", categoria: "Faldas" })).not.toBe(claveEnElStock({ prenda: "Falda Jean", categoria: "Shorts" }));
    expect(claveEnElStock({ prenda: "Vestido SOFÍA ", categoria: "Vestidos" })).toBe(claveEnElStock({ prenda: "vestido sofia", categoria: "vestidos" }));
  });

  it("de a veinte, sin un botón para mostrar una o dos más", () => {
    expect([3, TOPE_DE_FILAS + 2, TOPE_DE_FILAS + 3, 400].map((n) => cuantasFilas(n, false))).toEqual([3, 22, 20, 20]);
    expect(cuantasFilas(400, true)).toBe(400);
  });

  it("buscando o en otro orden va suelta", () => {
    expect(vaSuelta(SIN_FILTRO, "categoria")).toBe(false);
    expect(vaSuelta(SIN_FILTRO, "reciente")).toBe(true);
    expect(vaSuelta({ ...SIN_FILTRO, texto: "falda" }, "categoria")).toBe(true);
  });

  it("cuándo entró, con el día de Lima y no el de Londres", () => {
    expect(cuandoEntro("2026-12-30T03:00:00Z", "2026-12-29")).toBe("Hoy");
    expect(cuandoEntro("2026-12-23T18:00:00Z", "2026-12-29")).toBe("El 23 de diciembre");
  });
});
