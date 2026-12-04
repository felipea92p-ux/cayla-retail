import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { CampoDeGuia } from "./guia-campos";
import type { FasePagina } from "./orden-pagina-reglas";
import {
  arregloTotal,
  buenasAlAnotarAparte,
  cobroParaLaBase,
  conCampoDeCobro,
  debidoAntesDelCobro,
  fraseDelErrorDeVuelta,
  leerVueltaConCobro,
  lineaDelDescuento,
  montoDelCobro,
  notaConArreglo,
  OPCIONES_DE_COBRO,
  materialQueSeCobra,
  preguntaDeCobro,
  preguntaDeCobroSegundas,
  prendasCobradas,
  problemasDeVueltaConArreglo,
  RPC_REGISTRAR_VUELTA_CON_COBRO,
  RPC_VALOR_MATERIAL_POR_PRENDA,
} from "./cobro-de-faltantes-reglas";
import { esRpcDeLectura } from "./espera-reglas";
import { vistaDelEnvio } from "./intento-reglas";
import { lineasDeVuelta } from "./orden-pagina-reglas";
import { fotoFormulario } from "./salida-sin-guardar";

const SQL = readFileSync(join(__dirname, "..", "..", "..", "supabase", "migrations", "20261203213000_faltantes_cobrables_en_la_vuelta.sql"), "utf8");
const sinEspacioDuro = (s: string | null) => s?.replace(/ /g, " ") ?? null;

describe("lo que la hoja le manda a la base", () => {
  it("las dos funciones existen en la migración con los nombres que usa la hoja; la del valor cuenta como lectura para el loader", () => {
    expect(SQL).toContain(`create or replace function retail.${RPC_REGISTRAR_VUELTA_CON_COBRO}(`);
    expect(SQL).toContain(`create or replace function retail.${RPC_VALOR_MATERIAL_POR_PRENDA}(p_produccion_id uuid)`);
    for (const p of ["p_fase_id uuid", "p_lineas jsonb", "p_guia text", "p_nota text", "p_cobrar_faltantes boolean", "p_cobrar_segundas boolean", "p_token uuid"]) expect(SQL).toContain(p);
    expect(esRpcDeLectura(RPC_VALOR_MATERIAL_POR_PRENDA)).toBe(true);
    expect(esRpcDeLectura(RPC_REGISTRAR_VUELTA_CON_COBRO)).toBe(false);
  });

  it("sin prendas de ese tipo no se manda decisión; con ellas, sí o no; sin decidir, null (la base lo rechaza con decidir_faltantes o decidir_segundas)", () => {
    expect(cobroParaLaBase(0, "si")).toBeNull();
    expect(cobroParaLaBase(2, "si")).toBe(true);
    expect(cobroParaLaBase(2, "no")).toBe(false);
    expect(cobroParaLaBase(2, null)).toBeNull();
    expect(SQL).toContain("hint = 'decidir_faltantes'");
    expect(SQL).toContain("hint = 'decidir_segundas'");
  });

  it("las dos decisiones se guardan aparte en la fila del cobro, con el monto total", () => {
    for (const c of ["cobrar_faltantes boolean", "segundas integer not null default 0", "cobrar_segundas boolean"]) expect(SQL).toContain(c);
    expect(SQL).toContain("case when cobrar_faltantes then faltantes else 0 end + case when cobrar_segundas then segundas else 0 end");
  });

  it("ninguna opción viene elegida de fábrica: las dos se leen y la primera es el sí", () => {
    expect(OPCIONES_DE_COBRO.map((o) => o.clave)).toEqual(["si", "no"]);
  });
});

describe("la pregunta y el monto", () => {
  it("nombra al servicio y cuántas no volvieron, en singular y en plural, con las palabras del segmento (/formidable 2026-12-04)", () => {
    expect(preguntaDeCobro("Costura Rosa", 1)).toBe("¿Le cobras a Costura Rosa la tela y los avíos de la prenda que no volvió?");
    expect(preguntaDeCobro("Costura Rosa", 3)).toBe("¿Le cobras a Costura Rosa la tela y los avíos de las 3 prendas que no volvieron?");
  });

  it("dice solo lo que la orden lleva: sin tela no pregunta por su tela (/formidable 2026-12-04)", () => {
    expect(materialQueSeCobra([{ tipo: "tela" }, { tipo: "avio" }])).toBe("la tela y los avíos");
    expect(materialQueSeCobra([{ tipo: "tela" }])).toBe("la tela");
    expect(materialQueSeCobra([{ tipo: "avio" }, { tipo: "avio" }])).toBe("los avíos");
    expect(materialQueSeCobra([])).toBe("el material");
    expect(preguntaDeCobro("Costura Rosa", 1, "los avíos")).toBe("¿Le cobras a Costura Rosa los avíos de la prenda que no volvió?");
    expect(preguntaDeCobroSegundas("Costura Rosa", 2, "la tela")).toBe("¿Le cobras a Costura Rosa la tela de las 2 segundas?");
    expect(lineaDelDescuento(72, 48, "los avíos")).toBe("Se descuenta S/\u00a048.00, todo lo que se le debe por ahora. Los avíos valen S/\u00a072.00.");
    expect(lineaDelDescuento(72, 48, "la tela")).toBe("Se descuenta S/\u00a048.00, todo lo que se le debe por ahora. La tela vale S/\u00a072.00.");
    expect(lineaDelDescuento(72, 48, "el material")).toBe("Se descuenta S/\u00a048.00, todo lo que se le debe por ahora. El material vale S/\u00a072.00.");
  });

  it("la de las segundas es otra pregunta, en singular y en plural", () => {
    expect(preguntaDeCobroSegundas("Costura Rosa", 1)).toBe("¿Le cobras a Costura Rosa la tela y los avíos de la segunda?");
    expect(preguntaDeCobroSegundas("Costura Rosa", 3)).toBe("¿Le cobras a Costura Rosa la tela y los avíos de las 3 segundas?");
  });

  it("se cobran las que faltan si a ellas se dijo sí, más las segundas si a ellas se dijo sí", () => {
    const base = { faltantes: 2, segundas: 3 };
    expect(prendasCobradas({ ...base, decision: "si", decisionSegundas: "no" })).toBe(2);
    expect(prendasCobradas({ ...base, decision: "no", decisionSegundas: "si" })).toBe(3);
    expect(prendasCobradas({ ...base, decision: "si", decisionSegundas: "si" })).toBe(5);
    expect(prendasCobradas({ ...base, decision: null, decisionSegundas: null })).toBe(0);
    // Los mismos montos que la prueba de la base (S2): 18 por prenda.
    expect(montoDelCobro(18, prendasCobradas({ ...base, decision: "si", decisionSegundas: "si" }))).toBe(90);
  });

  it("el monto es el valor por prenda × las que faltan, a dos decimales (como lo congela la base)", () => {
    expect(montoDelCobro(18, 2)).toBe(36);
    expect(montoDelCobro(10.92, 3)).toBe(32.76);
    expect(montoDelCobro(0.1, 3)).toBe(0.3);
    expect(montoDelCobro(null, 2)).toBeNull();
    expect(montoDelCobro(18, 0)).toBeNull();
    expect(montoDelCobro(Number.NaN, 2)).toBeNull();
  });

  it("lo que se le debe antes del cobro: lo de antes, más las buenas de esta vuelta por su tarifa, más el fijo si es la primera vuelta", () => {
    const fase = { devengado: 0, tarifaPrenda: 8, fijoOrden: 5, salieron: 20, afuera: 20 };
    expect(debidoAntesDelCobro(fase, 18)).toBe(149);
    // Ya volvieron 10 antes (el fijo ya está en lo devengado).
    expect(debidoAntesDelCobro({ ...fase, devengado: 85, afuera: 10 }, 8)).toBe(149);
    expect(debidoAntesDelCobro({ ...fase, tarifaPrenda: null }, 18)).toBe(5);
    // Quien no ve los costos no recibe lo devengado.
    expect(debidoAntesDelCobro({ ...fase, devengado: null }, 18)).toBeNull();
  });

  it("dice cuánto se descuenta; si la tela y los avíos valen más de lo que se le debe, se descuenta lo que se le debe y lo dice", () => {
    expect(sinEspacioDuro(lineaDelDescuento(36, 144))).toBe("Se descuenta S/ 36.00 de lo que le pagas.");
    expect(sinEspacioDuro(lineaDelDescuento(36, null))).toBe("Se descuenta S/ 36.00 de lo que le pagas.");
    expect(sinEspacioDuro(lineaDelDescuento(72, 48))).toBe("Se descuenta S/ 48.00, todo lo que se le debe por ahora. La tela y los avíos valen S/ 72.00.");
    expect(lineaDelDescuento(null, 144)).toBeNull();
  });

  it("el tope es el de la base: lo devengado nunca baja de cero", () => {
    expect(SQL).toContain("greatest(round(v_buenas * coalesce(v_f.tarifa_prenda, 0) + v_f.fijo_orden, 2) - v_cobrado, 0)");
  });

  it("ningún texto separa datos con «·»", () => {
    const textos = [
      preguntaDeCobro("Costura", 2),
      preguntaDeCobroSegundas("Costura", 2),
      lineaDelDescuento(72, 48),
      lineaDelDescuento(36, 144),
      notaConArreglo(3, "Costura floja"),
      ...OPCIONES_DE_COBRO.map((o) => o.etiqueta),
    ];
    for (const t of textos) expect(t).not.toContain("·");
  });
});

describe("la guía de foco", () => {
  const campos: CampoDeGuia[] = [
    { id: "cantidades", nombre: "Cuántas volvieron", requerido: true, hecho: true, pendiente: "" },
    { id: "motivo", nombre: "Qué pasó", requerido: true, hecho: true, pendiente: "" },
    { id: "quien", nombre: "Quién lo anota", requerido: true, hecho: false, pendiente: "" },
  ];

  const nada = { faltantes: 0, decision: null, segundas: 0, decisionSegundas: null, servicio: "Costura Rosa" } as const;

  it("sin segundas ni faltantes, la guía queda igual", () => {
    expect(conCampoDeCobro(campos, nada)).toBe(campos);
  });

  it("con faltantes, «Si se le cobra lo que no volvió» entra antes de «Quién lo anota», requerido y hecho solo al decidir", () => {
    const sin = conCampoDeCobro(campos, { ...nada, faltantes: 2 });
    expect(sin.map((c) => c.id)).toEqual(["cantidades", "motivo", "cobro", "quien"]);
    expect(sin[2]).toMatchObject({ requerido: true, hecho: false, pendiente: "Decide si le cobras a Costura Rosa lo que no volvió." });
    expect(conCampoDeCobro(campos, { ...nada, faltantes: 2, decision: "no" })[2].hecho).toBe(true);
  });

  it("con segundas y faltantes, son dos campos aparte, en el orden de la hoja (segundas primero, como el segmento)", () => {
    const sin = conCampoDeCobro(campos, { ...nada, faltantes: 2, segundas: 3 });
    expect(sin.map((c) => c.id)).toEqual(["cantidades", "motivo", "cobro_segundas", "cobro", "quien"]);
    expect(sin[2]).toMatchObject({ requerido: true, hecho: false, pendiente: "Decide si le cobras a Costura Rosa las segundas." });
    // Decidir una no decide la otra.
    const media = conCampoDeCobro(campos, { ...nada, faltantes: 2, segundas: 3, decision: "si" });
    expect(media.find((c) => c.id === "cobro")?.hecho).toBe(true);
    expect(media.find((c) => c.id === "cobro_segundas")?.hecho).toBe(false);
  });

  it("sin «quien», van al final", () => {
    expect(conCampoDeCobro(campos.slice(0, 2), { ...nada, faltantes: 1, decision: "si" }).map((c) => c.id)).toEqual(["cantidades", "motivo", "cobro"]);
  });
});

describe("la respuesta y los errores", () => {
  it("lee si era un reintento y las fases (lo que devolvía registrar_vuelta)", () => {
    const fases = [{ id: "f1", devengado: 108 }];
    expect(leerVueltaConCobro({ repetido: false, fases, vuelta_id: "v1", cobro: null })).toEqual({ repetido: false, fases });
    expect(leerVueltaConCobro({ repetido: true, fases })).toEqual({ repetido: true, fases });
    expect(leerVueltaConCobro(fases)).toEqual({ repetido: false, fases: null });
    expect(leerVueltaConCobro(null)).toEqual({ repetido: false, fases: null });
  });

  it("los rechazos del cobro dicen su mensaje, aunque lleguen con 42501", () => {
    expect(fraseDelErrorDeVuelta({ code: "P0001", hint: "decidir_faltantes", message: "Decide si le cobras a Costura la tela y los avíos de 2 prendas" }, "anotar")).toBe(
      "Decide si le cobras a Costura la tela y los avíos de 2 prendas"
    );
    expect(fraseDelErrorDeVuelta({ code: "P0001", hint: "decidir_segundas", message: "Decide si le cobras a Costura la tela y los avíos de 3 segundas." }, "anotar")).toBe(
      "Decide si le cobras a Costura la tela y los avíos de 3 segundas."
    );
    expect(fraseDelErrorDeVuelta({ code: "42501", hint: "cobro_sin_costos", message: "No puedes ver lo que vale la tela" }, "anotar")).toBe("No puedes ver lo que vale la tela");
  });

  it("una respuesta que no llegó pide volver a apretar «Anotar vuelta» (el token no la anota dos veces)", () => {
    expect(fraseDelErrorDeVuelta({ message: "TypeError: Failed to fetch" }, "anotar lo que volvió de Costura")).toContain("Vuelve a apretar «Anotar vuelta»");
  });
});

describe("vuelven a arreglo", () => {
  // Una fase con dos tallas afuera: 10 de M y 4 de L; la talla S no tiene nada afuera.
  const fase = {
    porVariante: [
      { varianteId: "m", afuera: 10 },
      { varianteId: "l", afuera: 4 },
      { varianteId: "s", afuera: 0 },
    ],
  } as unknown as FasePagina;
  const nombreDe = (id: string) => `talla ${id.toUpperCase()}`;
  const vacio = { buenas: {}, segundas: {}, faltantes: {}, arreglo: {} };

  it("anotar las que vuelven a arreglo baja las buenas de su celda, como las segundas y las que faltan", () => {
    const celda = { afuera: 10, buenas: "10", segundas: "", faltantes: "", arreglo: "" };
    expect(buenasAlAnotarAparte(celda, { arreglo: "3" })).toBe("7");
    expect(buenasAlAnotarAparte({ ...celda, buenas: "7", arreglo: "3" }, { segundas: "2" })).toBe("5");
    expect(buenasAlAnotarAparte({ ...celda, buenas: "5", segundas: "2", arreglo: "3" }, { faltantes: "1" })).toBe("4");
    // Quitar las de arreglo las devuelve a buenas.
    expect(buenasAlAnotarAparte({ ...celda, buenas: "7", arreglo: "3" }, { arreglo: "" })).toBe("10");
    // Una celda que la persona ya dejó sin cuadrar no se toca.
    expect(buenasAlAnotarAparte({ ...celda, buenas: "4" }, { arreglo: "3" })).toBe("4");
    // Nunca negativo.
    expect(buenasAlAnotarAparte(celda, { arreglo: "15" })).toBe("0");
  });

  it("cuenta cuántas vuelven a arreglo, solo de las tallas y colores de la fase", () => {
    expect(arregloTotal(fase, { m: "3", l: "1", otra: "9" })).toBe(4);
    expect(arregloTotal(fase, { m: "", l: "x" })).toBe(0);
  });

  it("el tope de cada talla y color cuenta también las que vuelven a arreglo", () => {
    const c = { ...vacio, buenas: { m: "8", l: "4" }, arreglo: { m: "3" } };
    expect(problemasDeVueltaConArreglo(fase, c, "", nombreDe, "Costura")).toEqual([{ hint: "vuelta_excede", texto: "De talla M hay 10 afuera: anotaste 11." }]);
    const bien = { ...vacio, buenas: { m: "7", l: "4" }, arreglo: { m: "3" } };
    expect(problemasDeVueltaConArreglo(fase, bien, "", nombreDe, "Costura")).toEqual([]);
  });

  it("si todo vuelve a arreglo, no hay nada que anotar y se dice así", () => {
    const c = { ...vacio, arreglo: { m: "10", l: "4" } };
    expect(problemasDeVueltaConArreglo(fase, c, "", nombreDe, "Costura")).toEqual([{ hint: "vuelta_sin_lineas", texto: "Si todo vuelve a arreglo, no hay nada que anotar: sigue afuera con Costura." }]);
  });

  it("los demás rechazos siguen igual (segundas sin decir qué pasó)", () => {
    const c = { ...vacio, buenas: { m: "5" }, segundas: { m: "2" }, arreglo: { m: "3" } };
    expect(problemasDeVueltaConArreglo(fase, c, "", nombreDe, "Costura").map((p) => p.hint)).toEqual(["vuelta_sin_motivo"]);
  });

  it("la nota dice cuántas vuelven para arreglo, delante de lo que se escribió", () => {
    expect(notaConArreglo(0, "")).toBeNull();
    expect(notaConArreglo(0, "  Llegó tarde ")).toBe("Llegó tarde");
    expect(notaConArreglo(1, "")).toBe("1 vuelve para arreglo");
    expect(notaConArreglo(3, "")).toBe("3 vuelven para arreglo");
    expect(notaConArreglo(3, "Llegó tarde")).toBe("3 vuelven para arreglo. Llegó tarde");
  });
});

describe("el reintento tras una respuesta perdida (/chaos 2026-12-03, semilla 2093)", () => {
  // La base guardó la vuelta (1 faltante de L) y la respuesta no llegó. La pantalla se rehízo sola con la orden nueva (`RefrescoTrasCorte`): ya no queda nada
  // afuera de L. El aviso dice «vuelve a apretar», y la hoja frenaba ese reintento con «De talla L no hay nada afuera»: nunca llegaba el «Ya estaba anotado».
  const alMandar = { porVariante: [{ varianteId: "l", afuera: 1 }] } as unknown as FasePagina;
  const rehecha = { porVariante: [{ varianteId: "l", afuera: 0 }] } as unknown as FasePagina;
  const nombreDe = (id: string) => `talla ${id.toUpperCase()}`;
  const escritas = { buenas: { l: "0" }, segundas: {}, faltantes: { l: "1" }, arreglo: {} };
  const foto = fotoFormulario({ escritas, motivo: "Se perdió", decision: "cobrar" });
  const enDuda = { foto, fase: alMandar };

  it("con la orden rehecha, la validación de siempre frena el reintento (lo que pasaba)", () => {
    expect(problemasDeVueltaConArreglo(rehecha, escritas, "Se perdió", nombreDe, "Costura").map((p) => p.texto)).toEqual(["De talla L no hay nada afuera."]);
  });

  it("si lo escrito no cambió, la hoja sigue mirando la orden como estaba al mandar: no frena y arma las mismas líneas", () => {
    const vista = vistaDelEnvio(rehecha, enDuda, foto);
    expect(vista).toBe(alMandar);
    expect(problemasDeVueltaConArreglo(vista, escritas, "Se perdió", nombreDe, "Costura")).toEqual([]);
    // Lo mismo que se mandó, con el mismo token: la base contesta «repetido» y la hoja dice «Ya estaba anotado».
    expect(lineasDeVuelta(vista, escritas, "Se perdió")).toEqual(lineasDeVuelta(alMandar, escritas, "Se perdió"));
  });

  it("si la persona cambió algo, es otro envío: se valida contra la orden nueva", () => {
    const otra = fotoFormulario({ escritas, motivo: "Se perdió en el taxi", decision: "cobrar" });
    expect(vistaDelEnvio(rehecha, enDuda, otra)).toBe(rehecha);
  });

  it("sin nada en duda, la orden de siempre", () => {
    expect(vistaDelEnvio(rehecha, null, foto)).toBe(rehecha);
  });
});
