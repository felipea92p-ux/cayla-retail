import { describe, expect, it } from "vitest";
import {
  BORRADOR_VACIO,
  DESTINOS_SEGUNDA,
  MAX_NOTA_DESTINO,
  argsAnotarDestino,
  avisoDeMas,
  camposDeDestino,
  campoDelError,
  cantidadEscrita,
  etiquetaNota,
  fraseDeAnotacion,
  leerSegundasDeOrden,
  pideNota,
  pieCantidad,
  pieNota,
  primerProblema,
  problemasDestino,
  quienYCuando,
  subtituloSegundas,
  sugerenciaDeNota,
  textoAnotado,
  type BorradorDestino,
  type DestinoSegunda,
  botonDeSegundas,
  hayQueLeerSegundas,
} from "./destino-segundas-reglas";

// La hoja «Destino de las segundas» (ADR-0732, decisión 5). Lo de la base (cuenta, candados, token, permisos) lo prueba
// `scripts/pruebas/produccion_destino_de_segundas.mjs`; aquí, lo que la hoja decide sin ella.

const TODOS: DestinoSegunda[] = DESTINOS_SEGUNDA.map((d) => d.valor);
const borrador = (cambio: Partial<BorradorDestino>): BorradorDestino => ({ ...BORRADOR_VACIO, ...cambio });

/** Lo que devuelve `fn_segundas_de_orden` con 7 segundas (3 del Taller y 4 de la maquila) y 2 ya a remate. */
const RESPUESTA = {
  produccion_id: "00000000-0000-0000-0000-000000000001",
  estado: "en_proceso",
  total: 7,
  del_taller: 3,
  de_la_maquila: 4,
  por_destino: { remate: 2, kilo: 0, donacion: 0, destruccion: 0 },
  anotadas: 2,
  por_decidir: 5,
  de_mas: 0,
  puede_anotar: true,
  anotaciones: [
    { id: "a1", destino: "remate", cantidad: 2, nota: null, hecho_por: "p1", hecho_por_nombre: "Micaela Ríos", created_at: "2026-12-03T21:34:00+00:00" },
  ],
};

describe("leerSegundasDeOrden", () => {
  it("lee la respuesta de la base", () => {
    const s = leerSegundasDeOrden(RESPUESTA);
    expect(s).toEqual({
      total: 7,
      delTaller: 3,
      deLaMaquila: 4,
      porDestino: { remate: 2, kilo: 0, donacion: 0, destruccion: 0 },
      anotadas: 2,
      porDecidir: 5,
      deMas: 0,
      puedeAnotar: true,
      anotaciones: [{ id: "a1", destino: "remate", cantidad: 2, nota: null, quien: "Micaela Ríos", cuando: "2026-12-03T21:34:00+00:00" }],
      repetido: false,
    });
  });

  it("lo que no se parece a la respuesta es una falla de lectura, nunca «0 segundas»", () => {
    expect(leerSegundasDeOrden(null)).toBeNull();
    expect(leerSegundasDeOrden("hola")).toBeNull();
    expect(leerSegundasDeOrden({ ...RESPUESTA, total: "7" })).toBeNull();
    expect(leerSegundasDeOrden({ ...RESPUESTA, por_decidir: undefined })).toBeNull();
  });

  it("sin permiso explícito no puede anotar; el reintento se marca", () => {
    expect(leerSegundasDeOrden({ ...RESPUESTA, puede_anotar: undefined })?.puedeAnotar).toBe(false);
    expect(leerSegundasDeOrden({ ...RESPUESTA, repetido: true })?.repetido).toBe(true);
  });

  it("descarta una anotación que no se entiende, sin tumbar las demás", () => {
    const s = leerSegundasDeOrden({
      ...RESPUESTA,
      anotaciones: [...RESPUESTA.anotaciones, { id: "a2", destino: "regalo", cantidad: 1, created_at: "2026-12-03T21:00:00Z" }, { id: "a3", destino: "kilo", cantidad: -1, created_at: "x" }, null],
    });
    expect(s?.anotaciones.map((a) => a.id)).toEqual(["a1"]);
  });
});

describe("cantidadEscrita", () => {
  it("solo enteros de cero en adelante", () => {
    expect(cantidadEscrita(" 3 ")).toBe(3);
    expect(cantidadEscrita("0")).toBe(0);
    expect(cantidadEscrita("")).toBeNull();
    expect(cantidadEscrita("2.5")).toBeNull();
    expect(cantidadEscrita("-1")).toBeNull();
    expect(cantidadEscrita("dos")).toBeNull();
  });
});

describe("problemasDestino: los rechazos de la base, en palabras de la hoja", () => {
  it("vacío: falta el destino y cuántas; la nota no", () => {
    expect(problemasDestino(BORRADOR_VACIO, 5)).toEqual({ destino: "Elige a dónde van.", cantidad: "Escribe cuántas.", nota: null });
  });

  it("cuántas: ni cero, ni más de lo que queda, ni algo que no es número", () => {
    expect(problemasDestino(borrador({ destino: "remate", cantidad: "0" }), 5).cantidad).toBe("Escribe cuántas: por lo menos una.");
    expect(problemasDestino(borrador({ destino: "remate", cantidad: "6" }), 5).cantidad).toBe("Quedan 5 por decidir.");
    expect(problemasDestino(borrador({ destino: "remate", cantidad: "2" }), 1).cantidad).toBe("Queda 1 por decidir.");
    expect(problemasDestino(borrador({ destino: "remate", cantidad: "dos" }), 5).cantidad).toMatch(/no es una cantidad/);
    expect(problemasDestino(borrador({ destino: "remate", cantidad: "5" }), 5).cantidad).toBeNull();
  });

  it("la nota se pide en donación y destrucción, no en remate ni por kilo", () => {
    for (const destino of TODOS) {
      const p = problemasDestino(borrador({ destino, cantidad: "1" }), 5);
      expect(p.nota === null, destino).toBe(!pideNota(destino));
    }
    expect(problemasDestino(borrador({ destino: "donacion", cantidad: "1", nota: "  " }), 5).nota).toBe("Escribe a quién se donan.");
    expect(problemasDestino(borrador({ destino: "destruccion", cantidad: "1", nota: "acta 3" }), 5).nota).toBeNull();
  });

  it("la nota tiene el tope del CHECK de la base", () => {
    expect(problemasDestino(borrador({ destino: "remate", cantidad: "1", nota: "x".repeat(MAX_NOTA_DESTINO) }), 5).nota).toBeNull();
    expect(problemasDestino(borrador({ destino: "remate", cantidad: "1", nota: "x".repeat(MAX_NOTA_DESTINO + 1) }), 5).nota).toMatch(/muy larga/);
  });

  it("primerProblema sigue el orden de la hoja", () => {
    expect(primerProblema(BORRADOR_VACIO, 5)).toBe("Elige a dónde van.");
    expect(primerProblema(borrador({ destino: "donacion" }), 5)).toBe("Escribe cuántas.");
    expect(primerProblema(borrador({ destino: "donacion", cantidad: "1" }), 5)).toBe("Escribe a quién se donan.");
    expect(primerProblema(borrador({ destino: "donacion", cantidad: "1", nota: "Parroquia" }), 5)).toBeNull();
  });
});

describe("camposDeDestino: la guía sale de los mismos problemas (no agrega reglas)", () => {
  const ESCENARIOS: BorradorDestino[] = [
    BORRADOR_VACIO,
    ...TODOS.flatMap((destino) => [
      borrador({ destino }),
      borrador({ destino, cantidad: "0" }),
      borrador({ destino, cantidad: "9" }),
      borrador({ destino, cantidad: "2" }),
      borrador({ destino, cantidad: "2", nota: "algo" }),
      borrador({ destino, cantidad: "2", nota: "x".repeat(MAX_NOTA_DESTINO + 1) }),
    ]),
  ];

  it("cada campo requerido está hecho si y solo si no tiene problema", () => {
    for (const b of ESCENARIOS) {
      const p = problemasDestino(b, 5);
      const campos = camposDeDestino(b, 5, true);
      const por = (id: string) => campos.find((c) => c.id === id)!;
      expect(por("destino").hecho, JSON.stringify(b)).toBe(p.destino === null);
      expect(por("cantidad").hecho, JSON.stringify(b)).toBe(p.cantidad === null);
      if (por("nota").requerido) expect(por("nota").hecho, JSON.stringify(b)).toBe(p.nota === null);
      // Lo que la guía da por listo es exactamente lo que se puede anotar.
      const listo = campos.filter((c) => c.requerido).every((c) => c.hecho);
      expect(listo, JSON.stringify(b)).toBe(primerProblema(b, 5) === null);
    }
  });

  it("la nota solo cuenta cuando el destino la pide o cuando está mal escrita", () => {
    expect(camposDeDestino(borrador({ destino: "remate", cantidad: "1" }), 5, true).find((c) => c.id === "nota")?.requerido).toBe(false);
    expect(camposDeDestino(borrador({ destino: "donacion", cantidad: "1" }), 5, true).find((c) => c.id === "nota")?.requerido).toBe(true);
    expect(camposDeDestino(borrador({ destino: "kilo", cantidad: "1", nota: "x".repeat(MAX_NOTA_DESTINO + 1) }), 5, true).find((c) => c.id === "nota")?.requerido).toBe(true);
  });

  it("quién anota sigue al combo del responsable", () => {
    expect(camposDeDestino(BORRADOR_VACIO, 5, false).find((c) => c.id === "quien")?.hecho).toBe(false);
    expect(camposDeDestino(BORRADOR_VACIO, 5, true).find((c) => c.id === "quien")?.hecho).toBe(true);
  });
});

describe("sugerenciaDeNota (regla «Sugerencias coherentes», ADR-0290)", () => {
  it("totalidad: cada destino trae su ejemplo, que empieza con «Ej.»", () => {
    for (const destino of TODOS) expect(sugerenciaDeNota(destino), destino).toMatch(/^Ej\. \S/);
  });

  it("sin destino no promete el ejemplo de otro", () => {
    expect(sugerenciaDeNota(null)).toBe("");
  });

  it("sin contradicción: cada destino tiene su propio ejemplo", () => {
    expect(new Set(TODOS.map(sugerenciaDeNota)).size).toBe(TODOS.length);
  });

  it("sigue al control: A → B → A vuelve al mismo ejemplo, y es estable", () => {
    for (const a of TODOS) {
      for (const b of TODOS) {
        const ida = sugerenciaDeNota(a);
        sugerenciaDeNota(b);
        expect(sugerenciaDeNota(a)).toBe(ida);
      }
    }
  });

  it("cabe a 375 px: un ejemplo corto", () => {
    for (const destino of TODOS) expect(sugerenciaDeNota(destino).length, destino).toBeLessThanOrEqual(40);
  });
});

describe("los textos de la hoja", () => {
  it("la etiqueta y el pie de la nota siguen al destino", () => {
    expect(etiquetaNota(null)).toBe("Nota");
    expect(etiquetaNota("remate")).toBe("Nota");
    expect(etiquetaNota("donacion")).toBe("Para quién");
    expect(etiquetaNota("destruccion")).toBe("Acta o quién la vio");
    expect(pieNota("kilo")).toBe("Opcional");
    expect(pieNota("donacion")).toBe(`Se pide, hasta ${MAX_NOTA_DESTINO} letras`);
  });

  it("el pie de cuántas dice el rango", () => {
    expect(pieCantidad(5)).toBe("De 1 a 5");
    expect(pieCantidad(1)).toBe("Queda 1 por decidir");
  });

  it("la bajada dice cuántas quedan", () => {
    expect(subtituloSegundas({ total: 0, porDecidir: 0 })).toBe("Esta orden no tiene segundas.");
    expect(subtituloSegundas({ total: 1, porDecidir: 0 })).toBe("La segunda ya tiene destino.");
    expect(subtituloSegundas({ total: 7, porDecidir: 0 })).toBe("Las 7 segundas ya tienen destino.");
    expect(subtituloSegundas({ total: 7, porDecidir: 5 })).toBe("Quedan 5 de 7 por decidir.");
    expect(subtituloSegundas({ total: 7, porDecidir: 1 })).toBe("Queda 1 de 7 por decidir.");
    // Con todas por decidir no se cuenta «1 de 1» (/formidable 2026-12-04).
    expect(subtituloSegundas({ total: 1, porDecidir: 1 })).toBe("La segunda está por decidir.");
    expect(subtituloSegundas({ total: 7, porDecidir: 7 })).toBe("Las 7 segundas están por decidir.");
  });

  it("lo anotado de más dice qué hacer", () => {
    expect(avisoDeMas(0)).toBeNull();
    expect(avisoDeMas(-2)).toBeNull();
    expect(avisoDeMas(1)).toBe("Hay 1 anotada de más: deshaz una.");
    expect(avisoDeMas(3)).toBe("Hay 3 anotadas de más: deshaz las que sobran.");
  });

  it("cada anotación en una frase", () => {
    expect(fraseDeAnotacion({ destino: "remate", cantidad: 2 })).toBe("2 a remate");
    expect(fraseDeAnotacion({ destino: "kilo", cantidad: 1 })).toBe("1 por kilo");
    expect(fraseDeAnotacion({ destino: "donacion", cantidad: 3 })).toBe("3 en donación");
    expect(fraseDeAnotacion({ destino: "destruccion", cantidad: 1 })).toBe("1 a destrucción");
    expect(textoAnotado({ destino: "remate", cantidad: 2 })).toBe("Anotaste 2 a remate");
  });

  it("quién y cuándo, en hora de Lima", () => {
    expect(quienYCuando({ quien: "Micaela Ríos", cuando: "2026-12-03T21:34:00+00:00" })).toBe("Micaela Ríos el 03/12 a las 16:34");
    expect(quienYCuando({ quien: null, cuando: "2026-12-03T21:34:00+00:00" })).toBe("Alguien el 03/12 a las 16:34");
  });

  it("ningún texto separa datos con «·» (regla «Separar sin punto», ADR-0716)", () => {
    const textos = [
      ...TODOS.flatMap((d) => [sugerenciaDeNota(d), etiquetaNota(d), pieNota(d), fraseDeAnotacion({ destino: d, cantidad: 2 })]),
      pieCantidad(5),
      subtituloSegundas({ total: 7, porDecidir: 5 }),
      avisoDeMas(3) ?? "",
      quienYCuando({ quien: "Rosa", cuando: "2026-12-03T21:34:00Z" }),
      ...DESTINOS_SEGUNDA.map((d) => d.texto),
    ];
    for (const t of textos) expect(t, t).not.toMatch(/[·|]/);
  });
});

describe("argsAnotarDestino y campoDelError", () => {
  it("arma los argumentos con la nota vacía como null", () => {
    expect(argsAnotarDestino("op1", borrador({ destino: "kilo", cantidad: " 3 ", nota: "  " }), "tok")).toEqual({
      p_produccion_id: "op1",
      p_destino: "kilo",
      p_cantidad: 3,
      p_nota: null,
      p_token: "tok",
    });
    expect(argsAnotarDestino("op1", borrador({ destino: "donacion", cantidad: "1", nota: " Parroquia " }), "tok").p_nota).toBe("Parroquia");
  });

  it("cada error de un dato va bajo su campo; lo demás, al aviso", () => {
    expect(campoDelError("destino_invalido")).toBe("destino");
    expect(campoDelError("destino_cantidad_invalida")).toBe("cantidad");
    expect(campoDelError("destino_excede")).toBe("cantidad");
    expect(campoDelError("destino_sin_nota")).toBe("nota");
    expect(campoDelError("destino_nota_larga")).toBe("nota");
    expect(campoDelError("orden_anulada")).toBeNull();
    expect(campoDelError("responsable_requerido")).toBeNull();
    expect(campoDelError(null)).toBeNull();
    expect(campoDelError(undefined)).toBeNull();
  });
});

describe("el botón de la orden que abre la hoja", () => {
  const base = { total: 4, porDecidir: 3, puedeAnotar: true, anotaciones: [] };
  it("con segundas por decidir y permiso, dice cuántas faltan", () => {
    expect(botonDeSegundas(base)).toBe("Segundas por decidir (3)");
  });
  it("con todas decididas, o sin permiso para anotar, solo abre la hoja para mirar", () => {
    expect(botonDeSegundas({ ...base, porDecidir: 0 })).toBe("Destino de las segundas");
    expect(botonDeSegundas({ ...base, puedeAnotar: false })).toBe("Destino de las segundas");
  });
  it("sin segundas ni nada anotado no hay botón; sin lectura, tampoco", () => {
    expect(botonDeSegundas({ ...base, total: 0, porDecidir: 0 })).toBeNull();
    expect(botonDeSegundas(null)).toBeNull();
  });
  it("si una vuelta se anuló después de anotar, lo anotado sigue a la vista para deshacerlo", () => {
    expect(botonDeSegundas({ ...base, total: 0, porDecidir: 0, anotaciones: [{} as never] })).toBe("Destino de las segundas");
  });
});

describe("cuándo la página de la orden pide las segundas", () => {
  const fase = (o: Partial<{ empezada: boolean; hechas: number; salieron: number; segundas: number; fallas: number }> = {}) => ({
    empezada: o.empezada ?? false,
    hechas: o.hechas ?? 0,
    salieron: o.salieron ?? 0,
    segundas: o.segundas ?? 0,
    porVariante: [{ fallasSegundas: o.fallas ?? 0 }],
  });
  it("una orden que no empezó no las pide: no puede tener segundas ni destinos", () => {
    expect(hayQueLeerSegundas([fase(), fase()])).toBe(false);
  });
  it("con segundas de la maquila o del Taller, las pide", () => {
    expect(hayQueLeerSegundas([fase({ empezada: true, salieron: 10, segundas: 1 })])).toBe(true);
    expect(hayQueLeerSegundas([fase({ empezada: true, hechas: 9, fallas: 1 })])).toBe(true);
  });
  // /chaos 2026-12-03, semilla 2093: destino anotado y después la vuelta anulada. Hoy hay 0 segundas, pero la anotación sigue viva («1 de más»)
  // y solo la hoja deja deshacerla. Si la página no las pide, no hay botón y nadie la ve.
  it("con la vuelta anulada después de anotar el destino (0 segundas hoy), igual las pide", () => {
    expect(hayQueLeerSegundas([fase({ empezada: true, hechas: 10 }), fase({ empezada: true, salieron: 10 })])).toBe(true);
  });
  it("con la falla del Taller deshecha después de anotar, también", () => {
    expect(hayQueLeerSegundas([fase({ empezada: true, hechas: 9 })])).toBe(true);
  });
});
