import { describe, expect, it } from "vitest";
import {
  FILAS_SIN_BUSCAR,
  coloresYTallasDelModelo,
  frasesDelMolde,
  moldeDelModelo,
  listaDeModelos,
  ordenesParaLaLista,
  textoUrgencia,
  tipoAlElegir,
  tipoElegidoAMano,
  urgentesDeLaRed,
  type ModeloParaLista,
} from "./orden-modelo-reglas";
import type { DemandaVariante } from "./produccion-decision-reglas";

// «El modelo primero» (ADR-0396, A1): el tipo se deduce del modelo, «Se están acabando» sale de la MISMA regla que las tarjetas «Abrir orden sugerida» del Resumen y la
// lista se busca sin tildes ni orden de palabras. Todo puro: sin red ni azar que no sea una semilla fija.

const modelo = (id: string, referencia: string, categoria: string | null = "Faldas"): ModeloParaLista => ({
  productoId: id,
  referencia,
  categoria,
  variantes: [{ varianteId: `${id}-v1` }, { varianteId: `${id}-v2` }],
});

const demanda = (m: ModeloParaLista, stockRed: number, ritmoDia: number | null): DemandaVariante[] =>
  m.variantes.map((v) => ({
    varianteId: v.varianteId,
    productoId: m.productoId,
    stockRed: stockRed / m.variantes.length,
    stockTaller: 0,
    enCamino: 0,
    ritmoDia: ritmoDia === null ? null : ritmoDia / m.variantes.length,
    sedesConRitmo: ritmoDia === null ? 0 : 1,
    ventasNetas: 0,
    ventasBase: 0,
    cobertura: undefined as never,
    banda: undefined as never,
  }));

describe("tipoAlElegir", () => {
  it("un modelo que ya existe se fabrica como producción; uno nuevo NO trae tipo: la persona lo elige (ADR-0396, act. 2026-10-30)", () => {
    expect(tipoAlElegir({ eleccion: "existente", tipoActual: "muestra", aMano: false })).toBe("produccion");
    expect(tipoAlElegir({ eleccion: "nuevo", tipoActual: "produccion", aMano: false })).toBeNull();
    expect(tipoAlElegir({ eleccion: "nuevo", tipoActual: null, aMano: false })).toBeNull();
    expect(tipoAlElegir({ eleccion: "existente", tipoActual: null, aMano: false })).toBe("produccion");
  });
  it("lo que la persona tocó (o trajo en la URL) no se pisa", () => {
    expect(tipoAlElegir({ eleccion: "existente", tipoActual: "muestra", aMano: true })).toBe("muestra");
    expect(tipoAlElegir({ eleccion: "nuevo", tipoActual: "produccion", aMano: true })).toBe("produccion");
    expect(tipoAlElegir({ eleccion: "nuevo", tipoActual: "muestra", aMano: true })).toBe("muestra");
  });
  it("un modelo que ya existe nunca queda sin tipo, aunque venga de uno nuevo sin elegir", () => {
    expect(tipoAlElegir({ eleccion: "existente", tipoActual: null, aMano: true })).toBe("produccion");
  });
});

describe("tipoElegidoAMano", () => {
  it("sin partida, solo un `?tipo=muestra` es una elección (el lote es el de fábrica de un modelo que existe)", () => {
    expect(tipoElegidoAMano({ partida: null, otraDespues: false, tipoInicial: "muestra" })).toBe(true);
    expect(tipoElegidoAMano({ partida: null, otraDespues: false, tipoInicial: "produccion" })).toBe(false);
    expect(tipoElegidoAMano({ partida: null, otraDespues: false, tipoInicial: null })).toBe(false);
  });
  it("en una partida, la muestra siempre se eligió; el lote, si era de un modelo nuevo o si es «crear otra»", () => {
    expect(tipoElegidoAMano({ partida: { tipo: "muestra", modoModelo: "existe" }, otraDespues: false, tipoInicial: null })).toBe(true);
    expect(tipoElegidoAMano({ partida: { tipo: "produccion", modoModelo: "nuevo" }, otraDespues: false, tipoInicial: null })).toBe(true);
    expect(tipoElegidoAMano({ partida: { tipo: "produccion" }, otraDespues: true, tipoInicial: null })).toBe(true);
    expect(tipoElegidoAMano({ partida: { tipo: "produccion", modoModelo: "existe" }, otraDespues: false, tipoInicial: null })).toBe(false);
  });
  it("un modelo nuevo guardado sin tipo sigue sin tipo: nadie lo eligió", () => {
    expect(tipoElegidoAMano({ partida: { tipo: null, modoModelo: "nuevo" }, otraDespues: false, tipoInicial: null })).toBe(false);
    expect(tipoElegidoAMano({ partida: {}, otraDespues: false, tipoInicial: "muestra" })).toBe(false);
  });
});

describe("urgentesDeLaRed", () => {
  const falda = modelo("falda", "Falda Celeste");
  const blusa = modelo("blusa", "Blusa Lino", "Blusas");
  const casaca = modelo("casaca", "Casaca Bomber", "Casacas");
  const short = modelo("short", "Short Denim", "Shorts");

  it("marca los que se agotan en el plazo de riesgo y no tienen orden abierta, con los días redondeados", () => {
    // 6 en tiendas a 1 por día → 6 días (≤ 7): urgente
    const filas = [...demanda(falda, 6, 1), ...demanda(blusa, 40, 1), ...demanda(casaca, 6, null)];
    const r = urgentesDeLaRed({ modelos: [falda, blusa, casaca], demanda: filas, enProduccion: {} });
    expect([...r.keys()]).toEqual(["falda"]);
    expect(r.get("falda")).toEqual({ dias: 6 });
  });
  it("sigue la regla del Resumen: una orden abierta que NO alcanza no apaga la urgencia (una de 12 no cubre una falta de 27), una que CUBRE todo sí", () => {
    const noAlcanza = urgentesDeLaRed({ modelos: [short], demanda: demanda(short, 3, 1), enProduccion: { "short-v1": 12 } });
    expect([...noAlcanza.keys()]).toEqual(["short"]);
    const cubre = urgentesDeLaRed({ modelos: [short], demanda: demanda(short, 3, 1), enProduccion: { "short-v1": 100, "short-v2": 100 } });
    expect(cubre.size).toBe(0);
  });
  it("sin ritmo medido no se opina", () => {
    expect(urgentesDeLaRed({ modelos: [casaca], demanda: demanda(casaca, 0, null), enProduccion: {} }).size).toBe(0);
  });
  it("nunca dice «0 días»: lo que se acaba hoy dice 1", () => {
    const r = urgentesDeLaRed({ modelos: [falda], demanda: demanda(falda, 0.2, 1), enProduccion: {} });
    expect(r.get("falda")).toEqual({ dias: 1 });
    expect(textoUrgencia({ dias: 1 })).toBe("Se acaba en 1 día");
    expect(textoUrgencia({ dias: 9 })).toBe("Se acaba en 9 días");
  });
});

describe("listaDeModelos", () => {
  const catalogo: ModeloParaLista[] = [
    modelo("m1", "Blusa Lino", "Blusas"),
    modelo("m2", "Bolso Tote", "Bolsos"),
    modelo("m3", "Casaca Bomber", "Casacas"),
    modelo("m4", "Falda Celeste", "Faldas"),
    modelo("m5", "Falda Plisada Marina", "Faldas"),
    modelo("m6", "Short Denim", "Shorts"),
    modelo("m7", "Vestido Midi Floral", "Vestidos"),
    modelo("m8", "Vestido Camisero", "Vestidos"),
  ];
  const sinNada = { urgentes: new Map(), recientes: [] as string[] };

  it("sin buscar y sin ningún dato (el Taller de hoy: 0 órdenes), muestra el catálogo por orden, no una lista vacía", () => {
    const r = listaDeModelos({ modelos: catalogo, consulta: "", ...sinNada });
    expect(r.grupos).toHaveLength(1);
    expect(r.grupos[0].clave).toBe("catalogo");
    expect(r.grupos[0].modelos).toHaveLength(FILAS_SIN_BUSCAR);
    expect(r.grupos[0].modelos[0].referencia).toBe("Blusa Lino");
    expect(r.grupos[0].cuenta).toBe(`${FILAS_SIN_BUSCAR} de 8`);
  });

  it("arriba van los que se están acabando (los más urgentes primero), después los recientes sin repetir, y el catálogo rellena", () => {
    const r = listaDeModelos({
      modelos: catalogo,
      consulta: "",
      urgentes: new Map([
        ["m6", { dias: 5 }],
        ["m4", { dias: 2 }],
      ]),
      recientes: ["m4", "m3", "m3"],
    });
    expect(r.grupos.map((g) => g.clave)).toEqual(["acabando", "recientes", "catalogo"]);
    expect(r.grupos[0].modelos.map((m) => m.productoId)).toEqual(["m4", "m6"]);
    expect(r.grupos[1].modelos.map((m) => m.productoId)).toEqual(["m3"]);
    const ids = r.grupos.flatMap((g) => g.modelos.map((m) => m.productoId));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(FILAS_SIN_BUSCAR);
  });

  it("si ya hay suficientes filas arriba no agrega el catálogo", () => {
    const urgentes = new Map(catalogo.slice(0, 6).map((m, i) => [m.productoId, { dias: i + 1 }] as const));
    const r = listaDeModelos({ modelos: catalogo, consulta: "", urgentes, recientes: [] });
    expect(r.grupos.map((g) => g.clave)).toEqual(["acabando"]);
  });

  it("un reciente que ya no está en el catálogo (se desactivó) se ignora, sin romper", () => {
    const r = listaDeModelos({ modelos: catalogo, consulta: "", urgentes: new Map(), recientes: ["fantasma", "m2"] });
    expect(r.grupos[0].clave).toBe("recientes");
    expect(r.grupos[0].modelos.map((m) => m.productoId)).toEqual(["m2"]);
  });

  it("busca sin tildes, sin mayúsculas, sin importar el orden de las palabras y también por categoría", () => {
    expect(listaDeModelos({ modelos: catalogo, consulta: "FALDA celeste", ...sinNada }).grupos[0].modelos.map((m) => m.productoId)).toEqual(["m4"]);
    expect(listaDeModelos({ modelos: catalogo, consulta: "celeste falda", ...sinNada }).grupos[0].modelos.map((m) => m.productoId)).toEqual(["m4"]);
    expect(listaDeModelos({ modelos: catalogo, consulta: "vestidos", ...sinNada }).grupos[0].modelos.map((m) => m.productoId)).toEqual(["m8", "m7"]);
    expect(listaDeModelos({ modelos: [modelo("x", "Camisón Algodón")], consulta: "camison algodon", ...sinNada }).coinciden).toBe(1);
  });

  it("al buscar, los que EMPIEZAN con lo escrito van antes que los que solo lo contienen", () => {
    const r = listaDeModelos({ modelos: catalogo, consulta: "ca", ...sinNada });
    // «Casaca Bomber» y «Vestido Camisero» contienen «ca»; la que empieza con «ca» va primero
    expect(r.grupos[0].modelos[0].productoId).toBe("m3");
    expect(r.coinciden).toBe(r.grupos[0].modelos.length);
  });

  it("sin coincidencias no hay grupos, y lo dice con la cuenta en 0", () => {
    const r = listaDeModelos({ modelos: catalogo, consulta: "zzz", ...sinNada });
    expect(r.grupos).toEqual([]);
    expect(r.coinciden).toBe(0);
  });

  it("al buscar no se corta a media lista: salen todos los que coinciden (la lista se desplaza)", () => {
    const muchos = Array.from({ length: 80 }, (_, i) => modelo(`p${i}`, `Falda ${String(i).padStart(2, "0")}`));
    const r = listaDeModelos({ modelos: muchos, consulta: "falda", ...sinNada });
    expect(r.grupos[0].modelos).toHaveLength(80);
    expect(r.coinciden).toBe(80);
  });

  it("(semilla fija) todo modelo se encuentra escribiendo su propio nombre, con o sin tildes y en mayúsculas", () => {
    let s = 20261013;
    const azar = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const nombres = ["Camisón Algodón", "Falda Plisada Marina", "Vestido Midi Floral", "Blusa Manga Globo", "Bolso Tote Lona", "Cinturón Trenzado", "Pantalón Palazzo"];
    const lista = nombres.map((n, i) => modelo(`q${i}`, n));
    for (let i = 0; i < 400; i++) {
      const m = lista[Math.floor(azar() * lista.length)];
      const sinTilde = m.referencia.normalize("NFD").replace(/[̀-ͯ]/g, "");
      const consulta = azar() < 0.5 ? sinTilde.toUpperCase() : sinTilde.toLowerCase();
      const r = listaDeModelos({ modelos: lista, consulta, ...sinNada });
      expect(r.grupos[0]?.modelos.some((x) => x.productoId === m.productoId)).toBe(true);
    }
  });
});

describe("ordenesParaLaLista", () => {
  const o = (productoId: string, estado: string, creadoEn: string) => ({ productoId, estado, creadoEn });
  it("cuenta las órdenes en proceso de cada modelo y ordena los recientes, sin repetir y sin las anuladas", () => {
    const r = ordenesParaLaLista([
      o("a", "terminada", "2026-09-01T10:00:00Z"),
      o("b", "en_proceso", "2026-10-05T10:00:00Z"),
      o("a", "en_proceso", "2026-10-09T10:00:00Z"),
      o("b", "en_proceso", "2026-10-02T10:00:00Z"),
      o("c", "anulada", "2026-10-12T10:00:00Z"),
    ]);
    expect(r.abiertas.get("a")).toBe(1);
    expect(r.abiertas.get("b")).toBe(2);
    expect(r.abiertas.has("c")).toBe(false);
    expect(r.recientes).toEqual(["a", "b"]);
  });
  it("sin órdenes (el Taller de hoy) no hay nada, y no rompe", () => {
    const r = ordenesParaLaLista([]);
    expect(r.abiertas.size).toBe(0);
    expect(r.recientes).toEqual([]);
  });
});

describe("moldeDelModelo", () => {
  const o = (estado: string, esMuestra: boolean, etapas: Record<string, string> | null = null, productoId = "p1") => ({ productoId, estado, esMuestra, etapas });

  it("sin ninguna orden del modelo no hay historia", () => {
    expect(moldeDelModelo([], "p1")).toEqual({ estado: "sin_historia" });
    expect(moldeDelModelo([o("terminada", false, null, "otro")], "p1")).toEqual({ estado: "sin_historia" });
  });
  it("una muestra terminada, o con su escalado hecho, deja el molde listo", () => {
    expect(moldeDelModelo([o("terminada", true)], "p1")).toEqual({ estado: "listo", por: "muestra" });
    expect(moldeDelModelo([o("en_proceso", true, { patronaje: "hecho", muestra: "hecho", escalado: "hecho" })], "p1")).toEqual({ estado: "listo", por: "muestra" });
  });
  it("una muestra en proceso que no llegó al escalado está en desarrollo", () => {
    expect(moldeDelModelo([o("en_proceso", true, { patronaje: "hecho" })], "p1")).toEqual({ estado: "en_desarrollo" });
    expect(moldeDelModelo([o("en_proceso", true)], "p1")).toEqual({ estado: "en_desarrollo" });
  });
  it("un lote, abierto o cerrado, supone que el molde existía", () => {
    expect(moldeDelModelo([o("en_proceso", false)], "p1")).toEqual({ estado: "listo", por: "lote" });
    expect(moldeDelModelo([o("terminada", false), o("terminada", true)], "p1")).toEqual({ estado: "listo", por: "lote" });
  });
  it("una orden anulada no cuenta: se abrió por error", () => {
    expect(moldeDelModelo([o("anulada", false), o("anulada", true)], "p1")).toEqual({ estado: "sin_historia" });
  });
  it("una muestra terminada gana sobre otra a medias", () => {
    expect(moldeDelModelo([o("en_proceso", true), o("terminada", true)], "p1")).toEqual({ estado: "listo", por: "muestra" });
  });
});

describe("frasesDelMolde", () => {
  it("un modelo nuevo sin tipo pregunta lo que decide (¿se va a vender?) y qué hace cada uno al cerrar, sin dar ninguno por hecho", () => {
    const r = frasesDelMolde({ tipo: null, esNuevo: true, molde: { estado: "sin_historia" } });
    expect(r.pregunta).toBe(true);
    expect(r.texto).toMatch(/^¿Se va a vender\? Para vender/);
    expect(r.texto).toMatch(/¿Es una prueba del modelo\? Muestra/);
    expect(r.texto).toMatch(/se guarda en el almacén del Taller/);
    expect(r.texto).toMatch(/no entra al stock/);
    expect(r.texto).not.toMatch(/arranca como/);
  });
  it("con un modelo nuevo ninguna frase pregunta por el molde: su tarea no siempre lo dice (la prueba ciega dudó ahí)", () => {
    for (const tipo of ["produccion", "muestra", null] as const) {
      expect(frasesDelMolde({ tipo, esNuevo: true, molde: { estado: "sin_historia" } }).texto, String(tipo)).not.toMatch(/molde/);
    }
  });
  it("un modelo nuevo con Muestra elegida dice que no entra al stock y cómo pasar a lote", () => {
    const r = frasesDelMolde({ tipo: "muestra", esNuevo: true, molde: { estado: "sin_historia" } });
    expect(r.pregunta).toBe(false);
    expect(r.texto).toMatch(/no entra al stock/);
    expect(r.texto).toMatch(/Si se va a vender, elige Para vender/);
    expect(r.texto).not.toMatch(/arranca como/);
  });
  it("un modelo nuevo con Lote elegido dice que se fabrica para vender y se guarda en el almacén del Taller", () => {
    const r = frasesDelMolde({ tipo: "produccion", esNuevo: true, molde: { estado: "sin_historia" } });
    expect(r.pregunta).toBe(false);
    expect(r.texto).toMatch(/^Se fabrica para vender/);
    expect(r.texto).toMatch(/se guarda en el almacén del Taller/);
    expect(r.texto).toMatch(/elige Muestra/);
  });
  it("con el molde listo lo dice y no pregunta", () => {
    const lote = frasesDelMolde({ tipo: "produccion", esNuevo: false, molde: { estado: "listo", por: "muestra" } });
    expect(lote).toMatchObject({ pregunta: false });
    expect(lote.texto).toMatch(/Ya hicieron la muestra/);
    expect(frasesDelMolde({ tipo: "produccion", esNuevo: false, molde: { estado: "listo", por: "lote" } }).texto).toMatch(/Ya fabricaron un lote/);
  });
  it("si eligió Muestra con el molde listo, avisa que solo hace falta si el molde cambia", () => {
    expect(frasesDelMolde({ tipo: "muestra", esNuevo: false, molde: { estado: "listo", por: "muestra" } }).texto).toMatch(/solo hace falta si cambia el molde/);
  });
  it("sin lectura del historial pregunta sin afirmar que no hay órdenes", () => {
    const r = frasesDelMolde({ tipo: "produccion", esNuevo: false, molde: { estado: "sin_lectura" } });
    expect(r.pregunta).toBe(true);
    expect(r.texto).toMatch(/No pude revisar/);
    expect(r.texto).not.toMatch(/todavía no ha hecho/);
  });
  it("sin historia o con la muestra a medias pregunta", () => {
    for (const molde of [{ estado: "sin_historia" }, { estado: "en_desarrollo" }] as const) {
      const r = frasesDelMolde({ tipo: "produccion", esNuevo: false, molde });
      expect(r.pregunta).toBe(true);
      expect(r.texto).toMatch(/¿Ya tienen el molde\?/);
    }
  });
  it("el tipo se llama «Para vender», nunca «Lote de producción» (Felipe 2026-11-26)", () => {
    for (const esNuevo of [true, false]) {
      for (const tipo of ["produccion", "muestra", null] as const) {
        for (const molde of [{ estado: "sin_historia" }, { estado: "en_desarrollo" }, { estado: "sin_lectura" }, { estado: "listo", por: "muestra" }, { estado: "listo", por: "lote" }] as const) {
          const r = frasesDelMolde({ tipo, esNuevo, molde });
          expect(`${r.texto} ${r.corta ?? ""}`).not.toMatch(/Lote de producción/);
        }
      }
    }
  });
  it("a la vista queda una línea de ocho palabras o menos; la explicación completa va al «?»", () => {
    const palabras = (t: string) => t.split(/\s+/).filter(Boolean).length;
    for (const esNuevo of [true, false]) {
      for (const tipo of ["produccion", "muestra", null] as const) {
        for (const molde of [{ estado: "sin_historia" }, { estado: "en_desarrollo" }, { estado: "sin_lectura" }, { estado: "listo", por: "muestra" }, { estado: "listo", por: "lote" }] as const) {
          const r = frasesDelMolde({ tipo, esNuevo, molde });
          if (r.corta !== null) expect(palabras(r.corta), r.corta).toBeLessThanOrEqual(8);
          // Lo que es una pregunta nunca se esconde: la línea corta la hace a la vista.
          if (r.pregunta) expect(r.corta, r.texto).toMatch(/^¿.*\?$/);
          expect(r.texto.length).toBeGreaterThan((r.corta ?? "").length);
        }
      }
    }
  });
  it("una muestra dice a la vista que no entra al stock; «Para vender» con el molde listo no necesita decir nada", () => {
    expect(frasesDelMolde({ tipo: "muestra", esNuevo: true, molde: { estado: "sin_historia" } }).corta).toMatch(/no entra al stock/);
    expect(frasesDelMolde({ tipo: "muestra", esNuevo: false, molde: { estado: "listo", por: "lote" } }).corta).toMatch(/no entra al stock/);
    expect(frasesDelMolde({ tipo: "produccion", esNuevo: false, molde: { estado: "listo", por: "muestra" } }).corta).toBeNull();
    expect(frasesDelMolde({ tipo: "produccion", esNuevo: true, molde: { estado: "sin_historia" } }).corta).toBeNull();
  });
});

describe("coloresYTallasDelModelo", () => {
  it("cuenta los colores y las tallas distintas; sin color cuenta cero y sin talla, una", () => {
    expect(coloresYTallasDelModelo([{ color: "Vino", talla: "S" }, { color: "Vino", talla: "M" }, { color: "Negro", talla: "S" }])).toEqual({ colores: 2, tallas: 2 });
    expect(coloresYTallasDelModelo([{ color: null, talla: null }])).toEqual({ colores: 0, tallas: 1 });
    expect(coloresYTallasDelModelo([])).toEqual({ colores: 0, tallas: 0 });
  });
});
