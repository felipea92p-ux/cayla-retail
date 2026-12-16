import { describe, expect, it } from "vitest";
import { accionDelEnter, buscarVendiblePrimero, prendasDeLaBusqueda } from "./vender-buscador-reglas";
import { motivoNoCobrable } from "./vender-stock-local";
import type { PrendaBuscableV2 } from "./buscar-prenda-v2";

type V = PrendaBuscableV2 & { stockAqui: number; almacenAqui?: number | null };
const prenda = (p: Partial<V>): V => ({
  varianteId: "v",
  sku: "SKU",
  referencia: "Camisa Lara",
  talla: "STD",
  color: "Rosado",
  codigosBarras: [],
  stockAqui: 1,
  ...p,
});

const catalogo = [
  prenda({ varianteId: "ros", sku: "CMS-0011-ROS-STD", stockAqui: 1 }),
  prenda({ varianteId: "bei", sku: "CMS-0011-BEI-STD", color: "Beige", stockAqui: 0, almacenAqui: 3 }),
  prenda({ varianteId: "cel", sku: "CMS-0011-CEL-STD", color: "Celeste", stockAqui: 0 }),
];
const lista = (texto: string) => buscarVendiblePrimero(texto, catalogo);

describe("el Enter del campo de escaneo de Vender (accionDelEnter)", () => {
  it("campo vacío: no hay nada que resolver ni que limpiar", () => {
    expect(accionDelEnter("", catalogo, lista(""))).toBeNull();
    expect(accionDelEnter("   ", catalogo, lista("   "))).toBeNull();
  });

  it("un código exacto elige esa prenda, aunque coincidan otras", () => {
    const a = accionDelEnter("CMS-0011-CEL-STD", catalogo, lista("CMS-0011"));
    expect(a).toMatchObject({ tipo: "exacta" });
    expect(a?.tipo === "exacta" && a.variante.varianteId).toBe("cel");
  });

  it("el código que escribió la pistola con apóstrofos también es exacto", () => {
    const a = accionDelEnter("CMS'0011'ROS'STD", catalogo, lista("CMS'0011'ROS'STD"));
    expect(a?.tipo === "exacta" && a.variante.varianteId).toBe("ros");
  });

  it("a medias, con una sola que se puede cobrar: esa", () => {
    const a = accionDelEnter("cms-0011", catalogo, lista("cms-0011"));
    expect(a?.tipo === "unica" && a.variante.varianteId).toBe("ros");
  });

  it("a medias, con una sola coincidencia sin stock: esa (y `agregar` dice por qué no entra)", () => {
    const a = accionDelEnter("celeste", catalogo, lista("celeste"));
    expect(a?.tipo === "unica" && a.variante.varianteId).toBe("cel");
  });

  it("a medias, con dos que se pueden cobrar: no adivina", () => {
    const dos = [...catalogo, prenda({ varianteId: "neg", sku: "CMS-0011-NEG-STD", color: "Negro", stockAqui: 2 })];
    expect(accionDelEnter("lara", dos, buscarVendiblePrimero("lara", dos))).toEqual({ tipo: "elegir", conStock: true });
  });

  it("a medias, varias y ninguna cobrable: lo dice", () => {
    const sin = catalogo.filter((v) => v.varianteId !== "ros");
    expect(accionDelEnter("lara", sin, buscarVendiblePrimero("lara", sin))).toEqual({ tipo: "elegir", conStock: false });
  });

  it("un código que no es de ninguna prenda: no-encontrada, con el código tal cual llegó", () => {
    expect(accionDelEnter("  CMS-9999-XXX-STD ", catalogo, lista("CMS-9999-XXX-STD"))).toEqual({ tipo: "no-encontrada", texto: "CMS-9999-XXX-STD" });
  });
});

describe("qué encuentra lo escrito (buscarVendiblePrimero)", () => {
  const blusas = [
    prenda({ varianteId: "alana-s", referencia: "Blusa Alana", talla: "S", color: "Cereza" }),
    prenda({ varianteId: "alana-m", referencia: "Blusa Alana", talla: "M", color: "Cereza", stockAqui: 0 }),
    prenda({ varianteId: "alana-marfil-s", referencia: "Blusa Alana", talla: "S", color: "Marfil" }),
    prenda({ varianteId: "amapola", referencia: "Blusa Amapola", talla: "M", color: "Café" }),
  ];
  const ids = (texto: string) => buscarVendiblePrimero(texto, blusas).map((v) => v.varianteId).sort();

  it("nombre y color, aunque entre los dos vaya la talla, y en cualquier orden", () => {
    expect(ids("blusa cereza")).toEqual(["alana-m", "alana-s"]);
    expect(ids("cereza blusa")).toEqual(["alana-m", "alana-s"]);
  });
  it("una talla del catálogo es la talla, no el comienzo de un color", () => {
    expect(ids("alana m")).toEqual(["alana-m"]);
  });
  it("sin tildes ni mayúsculas, palabra a medias", () => {
    expect(ids("amap caf")).toEqual(["amapola"]);
  });
  it("lo que no está en ninguna prenda no sale", () => {
    expect(ids("blusa verde")).toEqual([]);
  });
  it("con piso va primero", () => {
    expect(buscarVendiblePrimero("blusa cereza", blusas)[0]?.varianteId).toBe("alana-s");
  });
});

describe("las tarjetas de una búsqueda (prendasDeLaBusqueda)", () => {
  const base = { sku: "", codigosBarras: [] as string[], categoria: null, fotoUrl: null, precio: 50, talla: "Estándar" };
  const todas = [
    { ...base, varianteId: "a-negro", referencia: "Blusa Alana", color: "Negro", stockAqui: 1 },
    { ...base, varianteId: "a-terra", referencia: "Blusa Alana", color: "Terracota", stockAqui: 0, almacenAqui: 2 },
    { ...base, varianteId: "c-verde", referencia: "Blusa Camelia", color: "Verde", stockAqui: 0 },
    { ...base, varianteId: "z-rosa", referencia: "Blusa Zinnia", color: "Rosa", stockAqui: 3 },
  ];
  const buscar = (texto: string) => prendasDeLaBusqueda(buscarVendiblePrimero(texto, todas), todas);

  it("una por prenda, con lo vendible primero y lo sin stock al final", () => {
    expect(buscar("blusa").prendas.map((p) => p.referencia)).toEqual(["Blusa Alana", "Blusa Zinnia", "Blusa Camelia"]);
  });
  it("trae todos sus colores aunque la búsqueda nombre uno, y abre en ese", () => {
    const r = buscar("terracota");
    expect(r.prendas[0]?.colores.map((c) => c.color)).toEqual(["Negro", "Terracota"]);
    expect(r.colorPedido["Blusa Alana"]).toBe(r.prendas[0]?.colores[1]?.clave);
  });
  it("buscando por nombre, la tarjeta abre en el color de siempre", () => {
    const r = buscar("alana");
    expect(r.colorPedido["Blusa Alana"]).toBe(r.prendas[0]?.colores[0]?.clave);
  });
});

describe("escanear entra al ticket solo si hay en el piso (accionDelEnter + motivoNoCobrable)", () => {
  const alEscanear = (codigo: string) => {
    const a = accionDelEnter(codigo, catalogo, lista(codigo));
    if (!a || a.tipo === "no-encontrada" || a.tipo === "elegir") return "no-encontrada";
    return motivoNoCobrable(a.variante);
  };

  it("con piso: entra", () => {
    expect(alEscanear("CMS-0011-ROS-STD")).toBe("cobrable");
  });
  it("sin piso pero en el almacén de la tienda: no entra, y el motivo dice que está en el almacén", () => {
    expect(alEscanear("CMS-0011-BEI-STD")).toBe("en_almacen");
  });
  it("sin nada: no entra", () => {
    expect(alEscanear("CMS-0011-CEL-STD")).toBe("agotada");
  });
  it("un código desconocido no entra", () => {
    expect(alEscanear("CMS-9999-XXX-STD")).toBe("no-encontrada");
  });
});
