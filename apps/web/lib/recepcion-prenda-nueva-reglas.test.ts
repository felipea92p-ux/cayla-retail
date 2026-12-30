import { describe, expect, it } from "vitest";
import { SIN_MARCA } from "./recepcion-cual-es-reglas";
import type { CategoriaParaRecibir } from "./recepcion-envio-reglas";
import { camposDeLaNueva, conCategoria, conNombre, contextoDe, empezarNueva, marcaDe, retomarNueva, tallasEnOrden, tieneAlgo } from "./recepcion-prenda-nueva-reglas";

const talla = (id: string, valor = id) => ({ id, valor });
const categoria = (o: Partial<CategoriaParaRecibir> & { id: string }): CategoriaParaRecibir => ({ nombre: o.id, prefijo: null, familia: "indumentaria", tallas: [], exigeTejidoPatron: true, tejidos: [], patrones: [], ...o });
const TOPS = categoria({ id: "tops", prefijo: "TOP", tallas: [talla("S"), talla("M")], tejidos: [{ id: "rib", texto: "Rib" }] });
const CASACAS = categoria({ id: "casacas", prefijo: "CAS", tallas: [talla("M"), talla("L")], tejidos: [{ id: "cuero", texto: "Cuerina" }] });
const nueva = (o: Partial<Parameters<typeof empezarNueva>[0]> = {}) => empezarNueva({ token: "t", categoria: null, marcaId: "", ...o });
const TODO = { foto: "falta", preguntaProveedor: false, costo: { problema: null } } as const;

describe("prenda nueva al recibir", () => {
  it("lo que se buscó llena el nombre: el tipo lo pone la categoría, sin repetirse", () => {
    expect(nueva({ categoria: CASACAS, escrito: "Casaca Lea" })).toMatchObject({ tipo: "Casaca", propio: "Lea", prenda: { nombre: "Casaca Lea" } });
    expect(nueva({ categoria: CASACAS, escrito: "lea" }).prenda.nombre.toLowerCase()).toBe("casaca lea");
    expect(nueva({ escrito: "Casaca Lea" })).toMatchObject({ tipo: "", propio: "Casaca Lea" });
  });

  it("al elegir la categoría después, el nombre ya escrito encuentra su tipo", () => {
    expect(conCategoria(nueva({ escrito: "Casaca Lea" }), CASACAS)).toMatchObject({ categoriaId: "casacas", tipo: "Casaca", propio: "Lea" });
  });

  it("cambiar de categoría suelta lo que la nueva no usa y conserva lo demás", () => {
    const antes = nueva({ categoria: TOPS, escrito: "Lea", marcaId: "m" });
    const llena = { ...antes, costo: "20", prenda: { ...antes.prenda, tallaIds: ["S", "M"], colorCodigos: ["NEG"], tejidoId: "rib", precio: "59.90" } };
    const n = conCategoria(llena, CASACAS);
    expect(n).toMatchObject({ tipo: "Casaca", propio: "Lea", marcaId: "m", costo: "20", prenda: { nombre: "Casaca Lea", tallaIds: ["M"], colorCodigos: ["NEG"], tejidoId: "", precio: "59.90" } });
    expect(conCategoria(n, CASACAS)).toBe(n);
  });

  it("se pide en el orden de la página, y solo frena lo que la base exige", () => {
    const n = nueva({ categoria: TOPS });
    const campos = camposDeLaNueva(n, contextoDe(TOPS), TODO);
    expect(campos.map((c) => c.id).slice(0, 10)).toEqual(["prenda-foto", "prenda-categoria", "prenda-marca", "prenda-nombre", "prenda-tejido", "prenda-patron", "prenda-costo", "prenda-precio", "prenda-colores", "prenda-tallas"]);
    expect(campos.filter((c) => c.requerido && !c.hecho).map((c) => c.id)).toEqual(["prenda-marca", "prenda-nombre", "prenda-precio", "prenda-tallas"]);
    expect(campos.filter((c) => c.sugerido && !c.hecho).map((c) => c.id)).toEqual(["prenda-foto", "prenda-costo", "prenda-colores"]);
    expect(campos.every((c) => c.hecho || !(c.requerido || c.sugerido) || c.pendiente !== "")).toBe(true);
  });

  it("un costo mal escrito sí frena; «sin foto por ahora» y «sin marca» valen como respuesta", () => {
    const n = { ...nueva({ categoria: TOPS, marcaId: SIN_MARCA }), costo: "abc", sinFoto: true };
    const de = (id: string) => camposDeLaNueva(n, contextoDe(TOPS), { ...TODO, costo: { problema: "Escribe el costo con punto." } }).find((c) => c.id === id);
    expect(de("prenda-costo")).toMatchObject({ requerido: true, hecho: false });
    expect(de("prenda-foto")?.hecho).toBe(true);
    expect(de("prenda-marca")?.hecho).toBe(true);
    expect(marcaDe(n)).toBeNull();
    expect(marcaDe({ ...n, marcaId: "m" })).toBe("m");
  });

  it("la foto que todavía está llegando sí frena: creada en ese rato, la foto llegaba después y se perdía", () => {
    const foto = (n: ReturnType<typeof nueva>) => camposDeLaNueva(n, contextoDe(TOPS), { ...TODO, foto: "llegando" }).find((c) => c.id === "prenda-foto");
    expect(foto(nueva({ categoria: TOPS }))).toMatchObject({ requerido: true, hecho: false });
    // Ni «sin foto por ahora» la da por hecha: la foto ya viene.
    expect(foto({ ...nueva({ categoria: TOPS }), sinFoto: true })).toMatchObject({ requerido: true, hecho: false });
    expect(foto(nueva({ categoria: TOPS }))?.pendiente).toContain("llegando");
  });

  it("sin ver el costo no se pide, y el proveedor solo cuando la marca no lo dice", () => {
    const ids = (o: Parameters<typeof camposDeLaNueva>[2]) => camposDeLaNueva(nueva({ categoria: TOPS }), contextoDe(TOPS), o).map((c) => c.id);
    expect(ids({ ...TODO, foto: "no-se-pide", costo: null })).not.toContain("prenda-costo");
    expect(ids({ ...TODO, foto: "no-se-pide" })).not.toContain("prenda-foto");
    expect(ids({ ...TODO, preguntaProveedor: true })).toContain("prenda-proveedor");
  });

  it("la categoría y la marca de la fila no cuentan como algo escrito", () => {
    const n = nueva({ categoria: TOPS, marcaId: "m" });
    expect(tieneAlgo(n)).toBe(false);
    expect(tieneAlgo(conNombre(n, "Top", "Lea"))).toBe(true);
  });

  it("las tallas elegidas van en el orden de la curva", () => {
    expect(tallasEnOrden([talla("l", "L"), talla("s", "S"), talla("m", "M")], ["l", "s"]).map((t) => t.valor)).toEqual(["S", "L"]);
  });
});

describe("«Es nueva» otra vez, con una a medio llenar", () => {
  const aMedias = () => {
    const n = nueva({ categoria: TOPS, escrito: "Lea", marcaId: "m" });
    return { ...n, costo: "20", prenda: { ...n.prenda, tallaIds: ["S", "M"], colorCodigos: ["NEG"], precio: "59.90" } };
  };
  it("sin elegir ni escribir nada nuevo, sigue tal cual", () => {
    const n = aMedias();
    expect(retomarNueva(n, { categoria: null, escrito: "  " })).toBe(n);
  });
  it("lo que se buscó ahora cambia el nombre, y nada de lo demás se pierde", () => {
    expect(retomarNueva(aMedias(), { categoria: TOPS, escrito: "Amaya" })).toMatchObject({ propio: "Amaya", costo: "20", marcaId: "m", prenda: { tallaIds: ["S", "M"], colorCodigos: ["NEG"], precio: "59.90" } });
  });
  it("con otra categoría, suelta solo las tallas que esa no usa", () => {
    expect(retomarNueva(aMedias(), { categoria: CASACAS, escrito: "" })).toMatchObject({ categoriaId: "casacas", tipo: "Casaca", propio: "Lea", costo: "20", prenda: { tallaIds: ["M"], colorCodigos: ["NEG"] } });
  });
});
