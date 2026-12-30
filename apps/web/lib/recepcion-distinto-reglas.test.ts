import { describe, expect, it } from "vitest";
import {
  abrirDistinto,
  cambiaAlgunPrecio,
  casillasPorLlenar,
  conCostoEnFilas,
  conPreciosGuardados,
  filaSinSuDato,
  filasDistintas,
  guardarDistinto,
  hoyDeLaFila,
  preciosDistintos,
  problemaDeCasilla,
  puedeSerDistinto,
  rangoDeLoEscrito,
  tandasPorCosto,
  unirSalidas,
  type Distinto,
} from "./recepcion-distinto-reglas";

const v = (t: string, c: string) => ({ id: `${t}-${c}`, tallaId: t || null, talla: t ? t.toUpperCase() : null, colorCodigo: c || null, color: c ? `Color ${c}` : null });
const PRENDA = ["s", "m", "l"].flatMap((t) => [v(t, "neg"), v(t, "cre"), v(t, "azu")]);
const sale = (ids: Record<string, number>) => Object.entries(ids).map(([varianteId, cantidad]) => ({ varianteId, cantidad }));
const ORDEN = { tallas: ["s", "m", "l"], colores: ["cre", "neg", "azu"] };
const hex = (c: string) => (c === "neg" ? "#000000" : null);
const SALEN = sale({ "s-neg": 2, "m-neg": 1, "m-cre": 3, "l-azu": 0 });
const color = filasDistintas("color", PRENDA, SALEN, ORDEN, hex);
const talla = filasDistintas("talla", PRENDA, SALEN, ORDEN, hex);
const escrito = (valores: Distinto["valores"], modo: Distinto["modo"] = "color"): Distinto => ({ modo, valores });

describe("las filas de la hoja", () => {
  it("solo lo que sale, en el orden del tablero", () => {
    expect(color.map((f) => [f.nombre, f.hex, f.varianteIds])).toEqual([
      ["Color cre", null, ["m-cre"]],
      ["Color neg", "#000000", ["s-neg", "m-neg"]],
    ]);
    expect(talla.map((f) => [f.nombre, f.varianteIds])).toEqual([["S", ["s-neg"]], ["M", ["m-neg", "m-cre"]]]);
  });

  it("con nada contado, las del tablero; sin talla o sin color se dice", () => {
    expect(filasDistintas("color", PRENDA, [], { tallas: ["s"], colores: ["azu", "neg"] }, hex).map((f) => f.clave)).toEqual(["color:azu", "color:neg"]);
    const unica = [v("", "")];
    expect(filasDistintas("color", unica, sale({ "-": 1 }), { tallas: [""], colores: [""] }, hex)[0].nombre).toBe("Sin color");
    expect(filasDistintas("talla", unica, sale({ "-": 1 }), { tallas: [""], colores: [""] }, hex)[0].nombre).toBe("Única");
  });

  it("con un solo color y una sola talla no hay nada distinto que decir", () => {
    const una = filasDistintas("color", PRENDA, sale({ "s-neg": 4 }), ORDEN, hex);
    expect(puedeSerDistinto(una, filasDistintas("talla", PRENDA, sale({ "s-neg": 4 }), ORDEN, hex))).toBe(false);
    expect(puedeSerDistinto(una, talla)).toBe(true);
  });
});

describe("abrir y guardar la hoja", () => {
  it("la primera vez trae lo del pie en cada fila; después, lo que se había puesto", () => {
    const d = abrirDistinto(null, { costo: "20", precio: "" }, { color, talla });
    expect(d.modo).toBe("color");
    expect(d.valores["color:neg"]).toEqual({ costo: "20", precio: "" });
    expect(d.valores["talla:m"]).toEqual({ costo: "20", precio: "" });
    expect(abrirDistinto(d, { costo: "9", precio: "9" }, { color, talla })).toBe(d);
  });

  it("con un solo color se abre por talla", () => {
    expect(abrirDistinto(null, { costo: "", precio: "" }, { color: color.slice(0, 1), talla }).modo).toBe("talla");
  });

  it("guarda solo las filas del modo elegido", () => {
    const d = escrito({ "color:neg": { costo: "20", precio: "59" }, "talla:m": { costo: "1", precio: "1" } });
    expect(guardarDistinto(color, d).valores).toEqual({ "color:cre": { costo: "", precio: "" }, "color:neg": { costo: "20", precio: "59" } });
  });
});

describe("qué falta", () => {
  it("cuenta las casillas vacías o mal escritas", () => {
    expect(casillasPorLlenar(color, escrito({}))).toBe(4);
    expect(casillasPorLlenar(color, escrito({ "color:neg": { costo: "20", precio: "59.90" }, "color:cre": { costo: "0", precio: "veinte" } }))).toBe(2);
    expect(casillasPorLlenar(color, escrito({ "color:neg": { costo: "20", precio: "59.90" }, "color:cre": { costo: "22", precio: "69.90" } }))).toBe(0);
  });

  it("el pie nombra la primera sin su dato: también el color que se contó después de guardar la hoja", () => {
    const d = escrito({ "color:neg": { costo: "20", precio: "59.90" } });
    expect(filaSinSuDato("costo", color, d)?.nombre).toBe("Color cre");
    expect(filaSinSuDato("precio", color.slice(1), d)).toBeNull();
  });

  it("un costo en cero no pasa; vacío no es un error mientras se escribe", () => {
    expect(problemaDeCasilla("costo", "0")).toMatch(/mayor que cero/);
    expect(problemaDeCasilla("costo", "")).toBeNull();
    expect(problemaDeCasilla("precio", "0")).not.toBeNull();
  });
});

describe("lo que se manda a la base", () => {
  const d = escrito({ "color:neg": { costo: "20", precio: "59.90" }, "color:cre": { costo: "22.50", precio: "69.90" } });

  it("una tanda por costo, y entre todas suman lo que sale: ni una de más ni una de menos", () => {
    const t = tandasPorCosto(color, d, SALEN);
    expect(t.map((x) => [x.costo, x.variantes.map((y) => [y.varianteId, y.cantidad])])).toEqual([
      [22.5, [["m-cre", 3]]],
      [20, [["s-neg", 2], ["m-neg", 1]]],
    ]);
    expect(t.flatMap((x) => x.variantes).reduce((a, x) => a + x.cantidad, 0)).toBe(6);
  });

  it("dos filas con el mismo costo van juntas, aunque se haya escrito distinto", () => {
    const igual = escrito({ "color:neg": { costo: "20", precio: "59.90" }, "color:cre": { costo: "20.00", precio: "69.90" } });
    expect(tandasPorCosto(color, igual, SALEN)).toHaveLength(1);
  });

  it("un precio por combinación, solo de las que salen", () => {
    expect(preciosDistintos(color, d, SALEN)).toEqual({ "m-cre": 69.9, "s-neg": 59.9, "m-neg": 59.9 });
  });

  it("solo se manda si alguno cambia lo que hoy se cobra donde vale", () => {
    const hoy = { "m-cre": { general: 69.9, sede: 75 }, "s-neg": { general: 59.9, sede: 59.9 }, "m-neg": { general: 59.9, sede: 59.9 } };
    const p = preciosDistintos(color, d, SALEN);
    expect(cambiaAlgunPrecio(p, hoy, "todas")).toBe(false);
    expect(cambiaAlgunPrecio(p, hoy, "sede")).toBe(true);
    expect(cambiaAlgunPrecio(p, null, "todas")).toBe(true);
  });

  it("«Queda igual» de una fila: solo si todas las suyas valen lo mismo", () => {
    const hoy = { "s-neg": { general: 59.9, sede: 50 }, "m-neg": { general: 64.9, sede: 50 } };
    expect(hoyDeLaFila(color[1], hoy, "todas")).toBeNull();
    expect(hoyDeLaFila(color[1], hoy, "sede")).toBe(50);
    expect(hoyDeLaFila(color[0], hoy, "todas")).toBeNull();
  });

  it("«Usar S/ 44» cambia el costo de esas filas y nada más", () => {
    expect(conCostoEnFilas(d, ["color:neg"], "21.00").valores).toEqual({ "color:neg": { costo: "21.00", precio: "59.90" }, "color:cre": { costo: "22.50", precio: "69.90" } });
  });

  it("el pie dice de cuánto a cuánto", () => {
    expect(rangoDeLoEscrito("costo", color, d)).toEqual({ desde: 20, hasta: 22.5 });
    expect(rangoDeLoEscrito("precio", color, escrito({}))).toBeNull();
  });
});

describe("después de guardar", () => {
  const e = {
    actual: { desde: 59.9, hasta: 59.9 },
    actualSede: { desde: 50, hasta: 59.9 },
    valor: "",
    alcance: "sede" as const,
    rechazo: "No",
    porVariante: { a: { general: 59.9, sede: 59.9 }, b: { general: 59.9, sede: 50 }, c: { general: 59.9, sede: 59.9 } },
  };

  it("en la sede: solo cambia lo de la sede, y el rango cuenta también las que no salieron", () => {
    const n = conPreciosGuardados(e, { a: 70 }, "sede");
    expect([n.actual, n.actualSede, n.rechazo]).toEqual([{ desde: 59.9, hasta: 59.9 }, { desde: 50, hasta: 70 }, null]);
    expect(cambiaAlgunPrecio({ a: 70 }, n.porVariante!, "sede")).toBe(false);
    // Volver al de antes es un cambio: si se diera por igual, la prenda se quedaría en 70.
    expect(cambiaAlgunPrecio({ a: 59.9 }, n.porVariante!, "sede")).toBe(true);
  });

  it("en todas: el general mueve el de la sede solo donde la sede no tenía uno propio", () => {
    const n = conPreciosGuardados(e, { a: 70, b: 70 }, "todas");
    expect(n.porVariante).toEqual({ a: { general: 70, sede: 70 }, b: { general: 70, sede: 50 }, c: { general: 59.9, sede: 59.9 } });
    expect([n.actual, n.actualSede]).toEqual([{ desde: 59.9, hasta: 70 }, { desde: 50, hasta: 70 }]);
  });

  it("sin saber los de antes, el rango es el de lo guardado", () => {
    const n = conPreciosGuardados({ actual: undefined, valor: "", alcance: "todas" }, { a: 60, b: 70 }, "todas");
    expect([n.actual, n.actualSede]).toEqual([{ desde: 60, hasta: 70 }, undefined]);
  });

  it("dos tandas se cuentan como una; una sola queda igual", () => {
    const t = (salidaId: string, unidades: number, varianteId: string) => ({ salidaId, unidades, lineas: [{ varianteId, cantidad: unidades }], repetido: false });
    expect(unirSalidas([t("s1", 3, "a"), t("s2", 2, "b")])).toEqual({ salidaId: "s2", unidades: 5, lineas: [{ varianteId: "a", cantidad: 3 }, { varianteId: "b", cantidad: 2 }], repetido: false, tandas: 2 });
    expect(unirSalidas([t("s1", 3, "a")])).toEqual(t("s1", 3, "a"));
  });
});
