import { describe, expect, it } from "vitest";
import type { VarianteSeparada } from "./recepcion-conteo-reglas";
import {
  MAXIMO_DETALLE,
  avisoDeLaTanda,
  OPCIONES_DE_CORRECCION,
  costoQueSeSolto,
  destinoDeLaCorreccion,
  escritoAlVolver,
  fraseDeLaTabla,
  motivoParaLaBase,
  paradaQueRecibio,
  resumenDeLaTanda,
  seGuardaAlVolver,
  sinVolverAlStock,
  soloSeMueve,
  subtituloDeCorregir,
  tablaQueVuelve,
} from "./recepcion-correccion-reglas";

const variante = (varianteId: string, cantidad: number, extra: Partial<VarianteSeparada> = {}): VarianteSeparada => ({
  varianteId,
  cantidad,
  danadas: 0,
  solucion: null,
  talla: null,
  color: null,
  codigo: null,
  ...extra,
});

describe("motivoParaLaBase", () => {
  it("guarda la opción elegida, con sus palabras", () => {
    expect(motivoParaLaBase("talla", "")).toBe("Talla");
    expect(motivoParaLaBase("precio", "")).toBe("Precio o costo");
    expect(motivoParaLaBase("otra-prenda", "")).toBe("Era otra prenda");
  });

  it("todas las opciones cerradas caben en lo que la base acepta (3 a 300 letras)", () => {
    for (const o of OPCIONES_DE_CORRECCION.filter((x) => x.clave !== "otra")) {
      const motivo = motivoParaLaBase(o.clave, "");
      expect(motivo?.length).toBeGreaterThanOrEqual(3);
      expect(motivo?.length).toBeLessThanOrEqual(300);
    }
  });

  it("«Otra cosa» pide lo escrito y lo guarda con su rótulo, para poder contarlas", () => {
    expect(motivoParaLaBase("otra", "  ")).toBeNull();
    expect(motivoParaLaBase("otra", "ok")).toBeNull();
    expect(motivoParaLaBase("otra", "  Era la muestra ")).toBe("Otra cosa: Era la muestra");
    expect(motivoParaLaBase("otra", "a".repeat(400))?.length).toBe(300);
    expect(MAXIMO_DETALLE).toBe(300 - "Otra cosa: ".length);
  });
});

describe("destinoDeLaCorreccion", () => {
  it("talla, color, cantidad y otra cosa vuelven a la tabla", () => {
    for (const q of ["talla", "color", "cantidad", "otra"] as const) expect(destinoDeLaCorreccion(q)).toBe("tabla");
  });
  it("precio o costo va directo a la confirmación; otra prenda, a elegirla", () => {
    expect(destinoDeLaCorreccion("precio")).toBe("precio");
    expect(destinoDeLaCorreccion("otra-prenda")).toBe("prenda");
  });
  it("otra prenda, pero de ese modelo quedaban más sin llevar: a la tabla, para no cambiarlas todas", () => {
    expect(destinoDeLaCorreccion("otra-prenda", true)).toBe("tabla");
    expect(destinoDeLaCorreccion("precio", true)).toBe("precio");
    expect(destinoDeLaCorreccion("talla", true)).toBe("tabla");
  });
});

describe("fraseDeLaTabla", () => {
  const unaTalla = [{ varianteId: "a", cantidad: 3, talla: "S", color: "Rosado" }];
  const dosTallas = [
    { varianteId: "a", cantidad: 2, talla: "S", color: "Rosado" },
    { varianteId: "b", cantidad: 1, talla: "M", color: "Rosado" },
  ];
  const dosColores = [
    { varianteId: "a", cantidad: 2, talla: "S", color: "Rosado" },
    { varianteId: "c", cantidad: 1, talla: "S", color: "Negro" },
  ];

  // Dos acciones, no una: con «Mueve las 3» la prueba a ciegas escribió 3 en M creyendo que S bajaba sola.
  it("si todo entró en una sola talla o color, dice de dónde quitarlas y que se ponen aparte", () => {
    expect(fraseDeLaTabla("talla", unaTalla)).toBe("Quítalas de S y ponlas donde van.");
    expect(fraseDeLaTabla("color", unaTalla)).toBe("Quítalas de Rosado y ponlas donde van.");
    expect(fraseDeLaTabla("talla", dosColores)).toBe("Quítalas de S y ponlas donde van.");
    expect(fraseDeLaTabla("color", dosTallas)).toBe("Quítalas de Rosado y ponlas donde van.");
  });
  it("una sola prenda no se dice en plural", () => {
    expect(fraseDeLaTabla("talla", [{ varianteId: "a", cantidad: 1, talla: "S" }])).toBe("Quítala de S y ponla donde va.");
  });
  it("sin nombre de talla o color, «de ahí»", () => {
    expect(fraseDeLaTabla("talla", [{ varianteId: "a", cantidad: 3, talla: null, color: "Rosado" }])).toBe("Quítalas de ahí y ponlas donde van.");
  });
  it("con varias, solo las mal puestas", () => {
    expect(fraseDeLaTabla("talla", dosTallas)).toBe("Quita las mal puestas y ponlas donde van.");
    expect(fraseDeLaTabla("color", dosColores)).toBe("Quita las mal puestas y ponlas donde van.");
  });
  it("otra prenda: se reparten las que sí son y la otra se agrega aparte", () => {
    expect(fraseDeLaTabla("otra-prenda", [{ varianteId: "a", cantidad: 1, talla: "S" }])).toBe("Reparte las que sí son; agrega la otra.");
    expect(fraseDeLaTabla("otra-prenda", unaTalla)).toBe("Reparte las que sí son; agrega las otras.");
  });
  it("cantidad y otra cosa", () => {
    expect(fraseDeLaTabla("cantidad", unaTalla)).toBe("Corrige la cantidad y vuelve a llevar.");
    expect(fraseDeLaTabla("otra", unaTalla)).toBe("Revisa y vuelve a llevar al stock.");
  });
  it("ninguna frase pasa de ocho palabras", () => {
    for (const o of OPCIONES_DE_CORRECCION) {
      for (const lineas of [unaTalla, dosTallas, dosColores]) expect(fraseDeLaTabla(o.clave, lineas).split(" ").length).toBeLessThanOrEqual(8);
    }
  });
});

describe("lo que se vuelve a guardar solo", () => {
  it("solo si el error fue de precio o costo: ahí las tallas estaban bien", () => {
    expect(seGuardaAlVolver("precio")).toBe(true);
    // Con lo demás, la tabla vuelve escrita pero sin guardar: si nadie la toca, entra al cerrar sin tallas, nunca con las equivocadas.
    for (const que of ["talla", "color", "cantidad", "otra-prenda", "otra"] as const) expect(seGuardaAlVolver(que)).toBe(false);
  });
});

describe("corregir sin cambiar el total", () => {
  it("solo talla y color mueven sin tocar lo contado: la cantidad, la otra prenda y «Otra cosa» sí lo pueden cambiar", () => {
    expect(OPCIONES_DE_CORRECCION.filter((o) => soloSeMueve(o.clave)).map((o) => o.clave)).toEqual(["talla", "color"]);
  });
});

describe("lo que sale del stock se dice", () => {
  it("la hoja avisa que sale hasta que se vuelva a llevar", () => {
    expect(subtituloDeCorregir("Top Flores", 3)).toBe("Top Flores: 3 salen del stock hasta que las lleves.");
    expect(subtituloDeCorregir("Top Flores", 1)).toBe("Top Flores: 1 sale del stock hasta que la lleves.");
    expect(subtituloDeCorregir("Polo", 1200)).toBe("Polo: 1,200 salen del stock hasta que las lleves.");
  });
  it("si se cierra sin llevarlas, la prenda lo sigue diciendo", () => {
    expect(sinVolverAlStock(3)).toBe("3 todavía no están en el stock");
    expect(sinVolverAlStock(1)).toBe("1 todavía no está en el stock");
  });
});

describe("escritoAlVolver", () => {
  it("junta lo que seguía repartido con lo que salió, por talla y color", () => {
    const antes = [variante("m", 2, { talla: "M", color: "Rosado" }), variante("s", 1, { talla: "S", color: "Rosado" })];
    const salidas = [{ varianteId: "s", cantidad: 3, talla: "S", color: "Rosado" }, { varianteId: "l", cantidad: 1, talla: "L", color: "Negro" }];
    expect(escritoAlVolver("talla", antes, salidas)).toEqual([
      variante("m", 2, { talla: "M", color: "Rosado" }),
      variante("s", 4, { talla: "S", color: "Rosado" }),
      variante("l", 1, { talla: "L", color: "Negro" }),
    ]);
  });
  it("sin nada repartido antes, vuelve lo que salió", () => {
    expect(escritoAlVolver("color", [], [{ varianteId: "s", cantidad: 3 }])).toEqual([variante("s", 3)]);
  });
  it("no cambia lo que recibe", () => {
    const antes = [variante("s", 1)];
    escritoAlVolver("cantidad", antes, [{ varianteId: "s", cantidad: 3 }]);
    expect(antes[0].cantidad).toBe(1);
  });
  it("si era otra prenda, lo que salió no vuelve escrito: solo lo que ya estaba repartido", () => {
    const antes = [variante("m", 2, { talla: "M", color: "Rosado" })];
    expect(escritoAlVolver("otra-prenda", antes, [{ varianteId: "s", cantidad: 1, talla: "S", color: "Rosado" }])).toEqual(antes);
    expect(escritoAlVolver("otra-prenda", [], [{ varianteId: "s", cantidad: 3 }])).toEqual([]);
  });
});

describe("paradaQueRecibio", () => {
  const antes = [{ clave: "g1::p", cantidad: 2, variantes: [variante("m", 2)] }];

  it("espera a que lo releído muestre las que volvieron", () => {
    expect(paradaQueRecibio(antes, [{ clave: "g1::p", cantidad: 2 }], 3)).toBeNull();
    expect(paradaQueRecibio(antes, [{ clave: "g1::p", cantidad: 5 }], 3)).toEqual(antes[0]);
  });
  it("si todo había entrado, la parada vuelve a aparecer", () => {
    expect(paradaQueRecibio([], [], 3)).toBeNull();
    expect(paradaQueRecibio([], [{ clave: "g1::p", cantidad: 3 }], 3)).toEqual({ clave: "g1::p", cantidad: 0, variantes: [] });
  });
  it("con la prenda en dos líneas, elige la que creció", () => {
    const dos = [antes[0], { clave: "g2::p", cantidad: 1, variantes: [] }];
    expect(paradaQueRecibio(dos, [{ clave: "g1::p", cantidad: 2 }, { clave: "g2::p", cantidad: 4 }], 3)).toEqual(dos[1]);
  });
});

describe("resumenDeLaTanda", () => {
  it("agrupa por color, con las tallas de la chica a la grande", () => {
    expect(
      resumenDeLaTanda([
        { cantidad: 1, talla: "L", color: "Rosado" },
        { cantidad: 2, talla: "S", color: "Rosado" },
        { cantidad: 1, talla: "M", color: "Negro" },
        { cantidad: 1, talla: "S", color: "Rosado" },
      ]),
    ).toEqual([
      { color: "Negro", tallas: [{ talla: "M", cantidad: 1 }] },
      { color: "Rosado", tallas: [{ talla: "S", cantidad: 3 }, { talla: "L", cantidad: 1 }] },
    ]);
  });
  it("sin color ni talla también se dice", () => {
    expect(resumenDeLaTanda([{ cantidad: 3 }])).toEqual([{ color: null, tallas: [{ talla: null, cantidad: 3 }] }]);
  });
});

describe("tablaQueVuelve", () => {
  const prenda = {
    variantes: [
      { id: "s-neg", tallaId: "s", talla: "S", colorCodigo: "NEG", color: "Negro", codigo: null, costo: null, precio: null },
      { id: "m-neg", tallaId: "m", talla: "M", colorCodigo: "NEG", color: "Negro", codigo: null, costo: null, precio: null },
      { id: "s-bei", tallaId: "s", talla: "S", colorCodigo: "BEI", color: "Beige", codigo: null, costo: null, precio: null },
      { id: "m-bei", tallaId: "m", talla: "M", colorCodigo: "BEI", color: "Beige", codigo: null, costo: null, precio: null },
    ],
  };
  const categoria = [{ id: "s", valor: "S", habitual: true }];

  it("trae lo escrito y solo sus colores: los demás esperan debajo del tablero", () => {
    const t = tablaQueVuelve(prenda, ["NEG", "BEI"], categoria, [variante("s-neg", 3)]);
    expect(t.conteo.cantidades).toEqual({ "s-neg": "3" });
    expect(t.colores).toEqual(["NEG"]);
  });
  it("las tallas de siempre más las que traen cantidad", () => {
    const t = tablaQueVuelve(prenda, ["NEG", "BEI"], categoria, [variante("m-neg", 2)]);
    expect([...t.tallas].sort()).toEqual(["m", "s"]);
  });
});

// ADR-0735 (act. 2026-12-07): al deshacer por «Precio o costo» la base suelta el costo con el que habían entrado, y la confirmación lo dice y ofrece usarlo.
describe("costoQueSeSolto", () => {
  it("dice con cuánto habían entrado cuando la confirmación ya no lo propone", () => {
    expect(costoQueSeSolto(33, "", "")).toBe(33);
  });

  it("también si volvió el costo de antes: se dice cuál se fue", () => {
    expect(costoQueSeSolto(33, "20.00", "20.00")).toBe(33);
  });

  it("calla si la confirmación sigue proponiendo el mismo (la base no lo soltó)", () => {
    expect(costoQueSeSolto(33, "33.00", "33.00")).toBeNull();
  });

  it("calla si no había costo o no se viene de corregir", () => {
    expect(costoQueSeSolto(null, "", "")).toBeNull();
    expect(costoQueSeSolto(undefined, "20.00", "20.00")).toBeNull();
  });

  it("calla cuando la persona ya escribió en la casilla", () => {
    expect(costoQueSeSolto(33, "", "3")).toBeNull();
    expect(costoQueSeSolto(33, "20.00", "")).toBeNull();
  });
});

describe("avisoDeLaTanda", () => {
  it("dice cuántas, de qué prenda y en cuántos colores", () => {
    const lineas = [
      { cantidad: 2, talla: "Estándar", color: "Blanco" },
      { cantidad: 1, talla: "Estándar", color: "Celeste" },
      { cantidad: 2, talla: "Estándar", color: "Chocolate" },
    ];
    expect(avisoDeLaTanda("Crop Manga Corta Cuello V", 5, lineas)).toEqual({ texto: "Acaba de entrar al stock", detalle: "5 de Crop Manga Corta Cuello V, en 3 colores" });
  });
  it("con un solo color, o sin color, no los cuenta", () => {
    expect(avisoDeLaTanda("Blusa Mar", 3, [{ cantidad: 3, talla: "M", color: "Negro" }]).detalle).toBe("3 de Blusa Mar");
    expect(avisoDeLaTanda("Blusa Mar", 3, [{ cantidad: 3 }]).detalle).toBe("3 de Blusa Mar");
    // Lo dañado va a la cuarentena: no se dice como stock.
    expect(avisoDeLaTanda("Falda Short", 6, [{ cantidad: 6 }], 1).detalle).toBe("5 de Falda Short. La dañada quedó aparte");
    expect(avisoDeLaTanda("Falda Short", 6, [{ cantidad: 6 }], 2).detalle).toBe("4 de Falda Short. Las 2 dañadas quedaron aparte");
    expect(avisoDeLaTanda("Falda Short", 1, [{ cantidad: 1 }], 1)).toEqual({ texto: "La dañada quedó aparte", detalle: "Falda Short: no entra al stock" });
  });
  it("un color sin prendas no cuenta, y los miles van con su separador", () => {
    const lineas = [
      { cantidad: 1200, color: "Negro" },
      { cantidad: 0, color: "Rojo" },
    ];
    expect(avisoDeLaTanda("Polo Base", 1200, lineas).detalle).toBe("1,200 de Polo Base");
  });
});
