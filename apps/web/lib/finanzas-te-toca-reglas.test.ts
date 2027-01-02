import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  agruparPendientes,
  cierreDeTeToca,
  claveDeTeToca,
  crearMemoriaDeTeToca,
  frasesDeTeToca,
  hayQueVolverAPreguntar,
  listaDeHoy,
  momentoDeTeToca,
  pendientesDeFijos,
  pendientesDeGastos,
  pendientesDeImpuestos,
  type MiradaDeTeToca,
  type PendienteTelar,
  type RespuestaDeTeToca,
} from "./finanzas-te-toca-reglas";
import type { Aviso } from "./resumen-finanzas-reglas";
import type { PendienteImpuesto } from "./impuestos-antes-reglas";

const vacio = { egresosSinClasificar: 0, egresosSinClasificarMonto: 0, sinComprobante: 0, igvSinComprobante: 0, nPorPagar: 0, porPagar: 0 };

describe("los pendientes de Gastos", () => {
  it("sin nada pendiente, nada", () => {
    expect(pendientesDeGastos(vacio, "")).toEqual([]);
  });

  it("cada cifra que pide algo es un pendiente que lleva a su lugar, con la sede elegida", () => {
    const p = pendientesDeGastos({ egresosSinClasificar: 2, egresosSinClasificarMonto: 120, sinComprobante: 1, igvSinComprobante: 68.64, nPorPagar: 0, porPagar: 0 }, "sede=l");
    expect(p.map((x) => [x.titulo, x.href])).toEqual([
      ["2 salidas de caja sin clasificar", "/finanzas/gastos?sede=l&tab=egresos"],
      ["1 gasto de S/\u00a0300 o más sin boleta ni factura", "/finanzas/gastos?sede=l"],
    ]);
    // Lo mismo que dice la bandeja de Gastos: el IGV que se recuperaría con factura (en soles redondos, como el resto del cajón).
    expect(p[1]!.detalle).toBe("Con factura recuperarías S/\u00a069 de IGV");
  });

  it("sin sede elegida la dirección queda limpia", () => {
    expect(pendientesDeGastos({ ...vacio, egresosSinClasificar: 1, egresosSinClasificarMonto: 20 }, "")[0]!.href).toBe("/finanzas/gastos?tab=egresos");
    expect(pendientesDeGastos({ ...vacio, sinComprobante: 2 }, "")[0]!.href).toBe("/finanzas/gastos");
  });
});

describe("el cajón agrupa por submódulo", () => {
  const SUB = [
    { clave: "finanzas.resumen", etiqueta: "Resumen" },
    { clave: "finanzas.gastos", etiqueta: "Gastos" },
    { clave: "finanzas.cierre", etiqueta: "Cierre de mes" },
  ];
  const p = (submodulo: string, id: string, estado: "frena" | "avisa"): PendienteTelar => ({ submodulo, id, estado, titulo: id, detalle: "", verbo: "Ver", href: "/" });

  it("el submódulo donde se está va primero, los vacíos no salen y lo que frena va arriba", () => {
    const g = agruparPendientes([p("finanzas.gastos", "a", "avisa"), p("finanzas.cierre", "b", "avisa"), p("finanzas.cierre", "c", "frena")], SUB, "finanzas.cierre");
    expect(g.map((x) => [x.etiqueta, x.pendientes.map((y) => y.id)])).toEqual([
      ["Cierre de mes", ["c", "b"]],
      ["Gastos", ["a"]],
    ]);
  });
});

describe("pendientesDeImpuestos", () => {
  const lista: PendienteImpuesto[] = [
    { modulo: "impuestos", id: "rechazados", estado: "frena", titulo: "1 comprobante rechazado", detalle: "…", verbo: "Ver en Comprobantes", href: "/vender/comprobantes" },
    { modulo: "impuestos", id: "aviso_umbral", estado: "avisa", titulo: "Llevas…", detalle: "…", verbo: null, href: null },
  ];

  it("toma la forma de «Te toca»: su submódulo, id con prefijo, siempre un verbo y un destino", () => {
    expect(pendientesDeImpuestos(lista, "sede=lim")).toEqual([
      { submodulo: "finanzas.impuestos", id: "impuestos.rechazados", estado: "frena", titulo: "1 comprobante rechazado", detalle: "…", verbo: "Ver en Comprobantes", href: "/vender/comprobantes" },
      { submodulo: "finanzas.impuestos", id: "impuestos.aviso_umbral", estado: "avisa", titulo: "Llevas…", detalle: "…", verbo: "Ver", href: "/finanzas/impuestos?sede=lim" },
    ]);
  });

  it("sin consulta, lleva a Impuestos a secas", () => {
    expect(pendientesDeImpuestos([lista[1]!], "")[0]!.href).toBe("/finanzas/impuestos");
  });
});

describe("pendientes nuevos del cajón (tarea 1)", () => {
  it("los fijos que faltan se juntan en uno, con su monto y su pestaña", () => {
    expect(pendientesDeFijos([], "")).toEqual([]);
    const [p] = pendientesDeFijos([{ monto: 100 }, { monto: 50 }], "sede=a");
    expect(p!.titulo).toContain("2 gastos fijos");
    expect(p!.href).toBe("/finanzas/gastos?sede=a&tab=fijos");
  });
  it("el mes anterior abierto se dice con su nombre; cerrado, nada", () => {
    expect(cierreDeTeToca({ mes: "2026-10", mesNombre: "octubre", clave: "tru", lectura: { datos: ["tru"], falla: null } }).pendientes).toEqual([]);
    const [p] = cierreDeTeToca({ mes: "2026-10", mesNombre: "octubre", clave: "tru", lectura: { datos: ["lim"], falla: null } }).pendientes;
    expect(p!.titulo).toBe("Octubre sigue abierto");
    expect(p!.submodulo).toBe("finanzas.cierreDeMes");
  });
});

describe("el cierre en Te toca distingue «falló» de «no hay cerrados» (tarea 155)", () => {
  const base = { mes: "2026-10", mesNombre: "octubre", clave: "consolidado" };
  it("con la lectura caída no afirma que sigue abierto: marca el cajón incompleto", () => {
    expect(cierreDeTeToca({ ...base, lectura: { datos: [], falla: "No se pudo leer los meses cerrados: boom" } })).toEqual({ pendientes: [], incompleto: true });
  });
  it("leído y sin cerrar, avisa; leído y cerrado, nada", () => {
    const abierto = cierreDeTeToca({ ...base, lectura: { datos: [], falla: null } });
    expect(abierto.incompleto).toBe(false);
    expect(abierto.pendientes[0]!.titulo).toBe("Octubre sigue abierto");
    expect(cierreDeTeToca({ ...base, lectura: { datos: ["consolidado"], falla: null } })).toEqual({ pendientes: [], incompleto: false });
  });
});

describe("cuándo se vuelve a preguntar «Te toca» (2026-12-30: ya no en cada pantalla de Finanzas)", () => {
  const MIN = 60_000;
  const entera = (haceMs: number) => ({ entera: true, haceMs });
  const aMedias = (haceMs: number) => ({ entera: false, haceMs });

  it("sin respuesta todavía para esa sede, siempre: al abrir Finanzas o al elegir una sede nueva", () => {
    for (const momento of ["ruta", "sede", "guardado", "foco"] as const) expect(hayQueVolverAPreguntar(momento, null), momento).toBe(true);
  });

  it("al cambiar de pantalla dentro de Finanzas se reutiliza la última respuesta, tenga el tiempo que tenga", () => {
    expect(hayQueVolverAPreguntar("ruta", entera(0))).toBe(false);
    expect(hayQueVolverAPreguntar("ruta", entera(5 * MIN))).toBe(false);
    expect(hayQueVolverAPreguntar("ruta", entera(180 * MIN))).toBe(false);
  });

  it("al cambiar de sede y tras un guardado se pregunta siempre, aunque la respuesta sea de recién", () => {
    expect(hayQueVolverAPreguntar("sede", entera(0))).toBe(true);
    expect(hayQueVolverAPreguntar("guardado", entera(0))).toBe(true);
  });

  it("al volver a la pestaña, solo si pasaron 5 minutos desde la última respuesta (antes: 1 minuto desde la última pregunta)", () => {
    expect(hayQueVolverAPreguntar("foco", entera(MIN))).toBe(false);
    expect(hayQueVolverAPreguntar("foco", entera(5 * MIN - 1))).toBe(false);
    expect(hayQueVolverAPreguntar("foco", entera(5 * MIN))).toBe(true);
  });

  it("si no respondió o respondió a medias se reintenta con el siguiente movimiento, una vez por minuto como máximo", () => {
    for (const momento of ["ruta", "foco"] as const) {
      expect(hayQueVolverAPreguntar(momento, aMedias(MIN - 1)), momento).toBe(false);
      expect(hayQueVolverAPreguntar(momento, aMedias(MIN)), momento).toBe(true);
    }
  });

  it("si la hora del equipo retrocedió no se sabe cuánto hace: se pregunta (más lento, nunca viejo)", () => {
    expect(hayQueVolverAPreguntar("ruta", entera(-1))).toBe(true);
    expect(hayQueVolverAPreguntar("foco", aMedias(-60 * MIN))).toBe(true);
  });
});

describe("qué pasó desde la última vez que una pieza miró «Te toca»", () => {
  const mesa = (clave: string, marca: number): MiradaDeTeToca => ({ clave, marca });

  it("una pieza que recién se dibuja, o la misma sede en otra pantalla, es un cambio de pantalla", () => {
    expect(momentoDeTeToca(null, mesa("todas", 1), 1)).toBe("ruta");
    expect(momentoDeTeToca(mesa("todas", 1), mesa("todas", 1), 1)).toBe("ruta");
    expect(momentoDeTeToca({ clave: "todas" }, { clave: "todas" }, 1)).toBe("ruta");
  });

  it("otra sede es un cambio de sede", () => {
    expect(momentoDeTeToca(mesa("todas", 1), mesa("lim", 1), 1)).toBe("sede");
    expect(momentoDeTeToca({ clave: "todas" }, { clave: "lim" }, 1)).toBe("sede");
  });

  it("si el servidor volvió a dibujar Finanzas (la mesa trae otra marca que la que la pestaña vio) lo de antes no vale, y gana aunque también cambie la sede", () => {
    expect(momentoDeTeToca(mesa("todas", 1), mesa("todas", 2), 1)).toBe("guardado");
    expect(momentoDeTeToca(mesa("todas", 1), mesa("lim", 2), 1)).toBe("guardado");
  });

  it("también al volver a abrir Finanzas: la mesa se dibuja de nuevo, pero la pestaña recuerda la marca de la vez anterior", () => {
    expect(momentoDeTeToca(null, mesa("todas", 2), 1)).toBe("guardado");
    // La copia que guardó el navegador trae la marca de siempre: nadie guardó nada desde entonces.
    expect(momentoDeTeToca(null, mesa("todas", 1), 1)).toBe("ruta");
  });

  it("la primera marca que ve la pestaña no invalida nada: no hay un antes", () => {
    expect(momentoDeTeToca(null, mesa("todas", 1), undefined)).toBe("ruta");
    expect(momentoDeTeToca({ clave: "todas" }, mesa("todas", 1), undefined)).toBe("ruta");
  });

  it("una pieza sin marca («Hoy te toca») nunca dice que se guardó", () => {
    expect(momentoDeTeToca({ clave: "todas" }, { clave: "todas" }, undefined)).toBe("ruta");
    expect(momentoDeTeToca(null, { clave: "todas" }, 5)).toBe("ruta");
  });
});

describe("la clave con que la pestaña guarda cada respuesta de «Te toca»", () => {
  const base = { cuenta: "persona-1", sedeActiva: "tru", sede: "todas" };
  it("es distinta por sede elegida, por sede activa y por cuenta: nadie ve lo que se le respondió a otro", () => {
    const claves = [base, { ...base, sede: "lim" }, { ...base, sedeActiva: "lim" }, { ...base, cuenta: "persona-2" }].map(claveDeTeToca);
    expect(new Set(claves).size).toBe(4);
  });
  it("es la misma para lo mismo, y dos datos pegados no se confunden con otros dos", () => {
    expect(claveDeTeToca(base)).toBe(claveDeTeToca({ ...base }));
    expect(claveDeTeToca({ cuenta: "a", sedeActiva: "b c", sede: "d" })).not.toBe(claveDeTeToca({ cuenta: "a b", sedeActiva: "c", sede: "d" }));
  });
});

describe("la memoria de «Te toca» de la pestaña (2026-12-30)", () => {
  const URL_TODAS = "/api/finanzas/te-toca";
  const URL_LIM = "/api/finanzas/te-toca?sede=lim";
  const lista = (n: number): RespuestaDeTeToca => ({
    pendientes: Array.from({ length: n }, (_, i) => ({ submodulo: "finanzas.gastos", id: `p${i}`, estado: "avisa" as const, titulo: `p${i}`, detalle: "", verbo: "Ver", href: "/" })),
    incompleto: false,
  });
  /** Deja correr lo que quedó esperando a que una pregunta responda. */
  const asentar = () => new Promise<void>((listo) => setTimeout(listo, 0));

  function armar() {
    let reloj = 1_000_000;
    const preguntas: { url: string; responder: (r: RespuestaDeTeToca | null) => Promise<void>; reventar: () => Promise<void> }[] = [];
    const memoria = crearMemoriaDeTeToca({
      pedir: (url) =>
        new Promise<RespuestaDeTeToca | null>((resolver, rechazar) => {
          preguntas.push({
            url,
            responder: async (r) => {
              resolver(r);
              await asentar();
            },
            reventar: async () => {
              rechazar(new Error("boom"));
              await asentar();
            },
          });
        }),
      ahora: () => reloj,
    });
    let avisos = 0;
    const soltar = memoria.suscribir(() => {
      avisos += 1;
    });
    return { memoria, preguntas, soltar, pasan: (ms: number) => void (reloj += ms), avisos: () => avisos };
  }

  it("el recorrido de ejemplo: Resumen, Ganancias, Balance y volver a la pestaña al minuto preguntan UNA vez (antes, cuatro)", async () => {
    const { memoria, preguntas, pasan } = armar();
    // Abre el Resumen: la mesa de mando y «Hoy te toca» se dibujan a la vez y miran la misma sede.
    let mesa = memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS);
    memoria.mirar(null, { clave: "todas" }, URL_TODAS);
    expect(preguntas).toHaveLength(1);
    await preguntas[0]!.responder(lista(3));
    // Va a Ganancias y después al Balance: la mesa sigue montada y solo cambia la pantalla.
    mesa = memoria.mirar(mesa, { clave: "todas", marca: 1 }, URL_TODAS);
    mesa = memoria.mirar(mesa, { clave: "todas", marca: 1 }, URL_TODAS);
    // Cambia de pestaña del navegador y vuelve al minuto.
    pasan(60_000);
    memoria.alVolver("todas", URL_TODAS);
    expect(preguntas).toHaveLength(1);
    expect(memoria.leer("todas")?.respuesta?.pendientes).toHaveLength(3);
    expect(mesa).toEqual({ clave: "todas", marca: 1 });
  });

  it("avisa a quien mira cuando llega la respuesta, y guarda cuándo llegó", async () => {
    const { memoria, preguntas, pasan, avisos } = armar();
    memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS);
    expect(memoria.leer("todas")).toBeNull();
    pasan(2_000);
    await preguntas[0]!.responder(lista(1));
    expect(avisos()).toBe(1);
    expect(memoria.leer("todas")).toEqual({ respuesta: lista(1), cuando: 1_002_000 });
    // La misma referencia mientras no llegue otra: `useSyncExternalStore` compara por identidad.
    expect(memoria.leer("todas")).toBe(memoria.leer("todas"));
  });

  it("al cambiar de sede pregunta por esa sede; al volver a una ya vista se ve lo guardado mientras llega la nueva", async () => {
    const { memoria, preguntas } = armar();
    let mesa = memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS);
    await preguntas[0]!.responder(lista(3));
    mesa = memoria.mirar(mesa, { clave: "lim", marca: 1 }, URL_LIM);
    expect(preguntas.map((p) => p.url)).toEqual([URL_TODAS, URL_LIM]);
    expect(memoria.leer("lim")).toBeNull();
    await preguntas[1]!.responder(lista(5));
    memoria.mirar(mesa, { clave: "todas", marca: 1 }, URL_TODAS);
    expect(preguntas).toHaveLength(3);
    expect(memoria.leer("todas")?.respuesta?.pendientes).toHaveLength(3);
    await preguntas[2]!.responder(lista(2));
    expect(memoria.leer("todas")?.respuesta?.pendientes).toHaveLength(2);
    expect(memoria.leer("lim")?.respuesta?.pendientes).toHaveLength(5);
  });

  it("tras un guardado nada de lo guardado vale, tampoco lo que venía en camino; y nunca van dos preguntas a la vez por la misma sede", async () => {
    const { memoria, preguntas, avisos } = armar();
    let mesa = memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS);
    await preguntas[0]!.responder(lista(3));
    mesa = memoria.mirar(mesa, { clave: "lim", marca: 1 }, URL_LIM); // la de Lima queda en camino…
    mesa = memoria.mirar(mesa, { clave: "lim", marca: 2 }, URL_LIM); // …y un guardado vuelve a dibujar Finanzas
    expect(memoria.leer("todas")).toBeNull();
    expect(preguntas).toHaveLength(2); // no sale otra mientras la de Lima siga en camino
    const antes = avisos();
    await preguntas[1]!.responder(lista(9)); // la de antes del guardado llega: no se guarda ni avisa…
    expect(memoria.leer("lim")).toBeNull();
    expect(avisos()).toBe(antes);
    expect(preguntas.map((p) => p.url)).toEqual([URL_TODAS, URL_LIM, URL_LIM]); // …y recién ahí se pregunta de nuevo
    await preguntas[2]!.responder(lista(4));
    expect(memoria.leer("lim")?.respuesta?.pendientes).toHaveLength(4);
    // «Hoy te toca», que no ve la marca, no vuelve a preguntar por su cuenta: toma la que pidió la mesa.
    memoria.mirar({ clave: "lim" }, { clave: "lim" }, URL_LIM);
    expect(preguntas).toHaveLength(3);
    expect(mesa).toEqual({ clave: "lim", marca: 2 });
  });

  it("diez guardados seguidos (la pila de la bandeja de Gastos) no son diez preguntas: una en camino y, cuando llega, una más", async () => {
    const { memoria, preguntas } = armar();
    let mesa = memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS);
    await preguntas[0]!.responder(lista(10));
    for (let marca = 2; marca <= 11; marca += 1) mesa = memoria.mirar(mesa, { clave: "todas", marca }, URL_TODAS);
    expect(preguntas).toHaveLength(2); // la del primer guardado; los otros nueve esperan a que llegue
    await preguntas[1]!.responder(lista(9)); // trae lo de después del primer guardado, no del décimo: no se guarda
    expect(memoria.leer("todas")).toBeNull();
    expect(preguntas).toHaveLength(3);
    await preguntas[2]!.responder(lista(0));
    expect(memoria.leer("todas")?.respuesta?.pendientes).toHaveLength(0);
    expect(preguntas).toHaveLength(3);
    expect(mesa.marca).toBe(11);
  });

  it("la respuesta de OTRA sede que venía en camino al guardar se descarta, y no se vuelve a pedir si nadie la pide", async () => {
    const { memoria, preguntas } = armar();
    const mesa = memoria.mirar(null, { clave: "lim", marca: 1 }, URL_LIM); // Lima en camino…
    memoria.mirar(mesa, { clave: "todas", marca: 2 }, URL_TODAS); // …y la pantalla se vuelve a leer mirando «Todas»
    expect(preguntas.map((p) => p.url)).toEqual([URL_LIM, URL_TODAS]);
    await preguntas[0]!.responder(lista(9));
    expect(memoria.leer("lim")).toBeNull();
    await preguntas[1]!.responder(lista(2));
    expect(memoria.leer("todas")?.respuesta?.pendientes).toHaveLength(2);
    expect(preguntas).toHaveLength(2);
  });

  it("si la persona ya salió de Finanzas cuando llega la respuesta que no valía, no se vuelve a preguntar", async () => {
    const { memoria, preguntas, soltar } = armar();
    const mesa = memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS);
    memoria.mirar(mesa, { clave: "todas", marca: 2 }, URL_TODAS); // guarda con la pregunta en camino…
    soltar(); // …y sale de Finanzas
    await preguntas[0]!.responder(lista(3));
    expect(preguntas).toHaveLength(1);
    expect(memoria.leer("todas")).toBeNull();
  });

  it("al volver a la pestaña pregunta recién a los 5 minutos de la última respuesta, y una sola vez aunque miren dos piezas", async () => {
    const { memoria, preguntas, pasan } = armar();
    memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS);
    pasan(10_000); // la respuesta tarda: los 5 minutos corren desde que llega, no desde que se pidió
    await preguntas[0]!.responder(lista(3));
    pasan(5 * 60_000 - 1);
    memoria.alVolver("todas", URL_TODAS);
    expect(preguntas).toHaveLength(1);
    pasan(1);
    memoria.alVolver("todas", URL_TODAS);
    memoria.alVolver("todas", URL_TODAS);
    expect(preguntas).toHaveLength(2);
  });

  it("si no respondió lo deja dicho, y reintenta con el siguiente movimiento pasado un minuto; nunca por su cuenta", async () => {
    const { memoria, preguntas, pasan } = armar();
    let mesa = memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS);
    await preguntas[0]!.responder(null);
    expect(memoria.leer("todas")).toEqual({ respuesta: null, cuando: 1_000_000 });
    pasan(59_999);
    mesa = memoria.mirar(mesa, { clave: "todas", marca: 1 }, URL_TODAS);
    expect(preguntas).toHaveLength(1);
    pasan(1);
    mesa = memoria.mirar(mesa, { clave: "todas", marca: 1 }, URL_TODAS);
    expect(preguntas).toHaveLength(2);
    // Una respuesta a medias (una parte de Finanzas no respondió) se trata igual: se ve, y se vuelve a pedir.
    await preguntas[1]!.responder({ ...lista(2), incompleto: true });
    expect(memoria.leer("todas")?.respuesta?.pendientes).toHaveLength(2);
    pasan(60_000);
    memoria.alVolver("todas", URL_TODAS);
    expect(preguntas).toHaveLength(3);
    expect(mesa.clave).toBe("todas");
  });

  it("si la pregunta revienta cuenta como que no respondió, y la sede no queda trabada", async () => {
    const { memoria, preguntas, pasan } = armar();
    const mesa = memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS);
    await preguntas[0]!.reventar();
    expect(memoria.leer("todas")).toEqual({ respuesta: null, cuando: 1_000_000 });
    pasan(60_000);
    memoria.mirar(mesa, { clave: "todas", marca: 1 }, URL_TODAS);
    expect(preguntas).toHaveLength(2);
  });

  it("al salir de Finanzas (ya nadie mira) suelta lo guardado: al volver a abrirla pregunta de nuevo", async () => {
    const { memoria, preguntas, soltar } = armar();
    memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS);
    await preguntas[0]!.responder(lista(3));
    soltar();
    expect(memoria.leer("todas")).toBeNull();
    const otraVez = memoria.suscribir(() => {});
    memoria.mirar(null, { clave: "todas", marca: 7 }, URL_TODAS);
    expect(preguntas).toHaveLength(2);
    otraVez();
  });

  it("una respuesta que llega cuando ya nadie mira no se guarda", async () => {
    const { memoria, preguntas, soltar } = armar();
    memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS);
    soltar();
    await preguntas[0]!.responder(lista(3));
    expect(memoria.leer("todas")).toBeNull();
    // …y la sede no queda trabada: al volver a abrir Finanzas se pregunta.
    memoria.suscribir(() => {});
    memoria.mirar(null, { clave: "todas", marca: 2 }, URL_TODAS);
    expect(preguntas).toHaveLength(2);
  });

  it("al volver a abrir Finanzas dibujada de nuevo, la respuesta que venía en camino desde antes de salir no vale: se pregunta otra vez cuando llega", async () => {
    const { memoria, preguntas, soltar } = armar();
    memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS); // abre Finanzas y la pregunta queda en camino…
    soltar(); // …sale a otra pantalla (donde pudo guardar algo que cambia los pendientes)…
    memoria.suscribir(() => {});
    memoria.mirar(null, { clave: "todas", marca: 2 }, URL_TODAS); // …y vuelve: el servidor dibuja Finanzas otra vez
    expect(preguntas).toHaveLength(1);
    await preguntas[0]!.responder(lista(9));
    expect(memoria.leer("todas")).toBeNull();
    expect(preguntas).toHaveLength(2);
    await preguntas[1]!.responder(lista(4));
    expect(memoria.leer("todas")?.respuesta?.pendientes).toHaveLength(4);
  });

  it("si vuelve a la copia de Finanzas que guardó el navegador (la misma marca), nadie guardó nada: la que venía en camino sirve", async () => {
    const { memoria, preguntas, soltar } = armar();
    memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS);
    soltar();
    memoria.suscribir(() => {});
    memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS);
    await preguntas[0]!.responder(lista(3));
    expect(memoria.leer("todas")?.respuesta?.pendientes).toHaveLength(3);
    expect(preguntas).toHaveLength(1);
  });

  it("la primera vez en la pestaña, si «Hoy te toca» se dibuja antes que la mesa, su pregunta sirve para las dos", async () => {
    const { memoria, preguntas } = armar();
    memoria.mirar(null, { clave: "todas" }, URL_TODAS);
    memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS);
    await preguntas[0]!.responder(lista(3));
    expect(memoria.leer("todas")?.respuesta?.pendientes).toHaveLength(3);
    expect(preguntas).toHaveLength(1);
  });

  it("si una pieza deja de mirar y otra sigue, lo guardado se queda (el Resumen se va, la mesa sigue)", async () => {
    const { memoria, preguntas } = armar();
    const hoyTeToca = memoria.suscribir(() => {});
    memoria.mirar(null, { clave: "todas", marca: 1 }, URL_TODAS);
    await preguntas[0]!.responder(lista(3));
    hoyTeToca();
    expect(memoria.leer("todas")?.respuesta?.pendientes).toHaveLength(3);
  });
});

// Las reglas están probadas arriba; esto vigila que el gancho las SIGA usando. Sin estas líneas «Te toca» vuelve a pedir sus ~22
// lecturas en cada pantalla de Finanzas, que fue uno de los multiplicadores del 2026-12-30.
describe("usePendientesTelar.ts pregunta por la memoria de la pestaña, no por su cuenta", () => {
  const fuente = readFileSync(new URL("../components/finanzas/telar/usePendientesTelar.ts", import.meta.url), "utf8");
  const sinComentarios = fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  it("arma UNA memoria fuera del componente, y el único `fetch` del archivo es el que ella usa para preguntar", () => {
    expect(sinComentarios.split("crearMemoriaDeTeToca(").length - 1).toBe(1);
    expect(sinComentarios.indexOf("crearMemoriaDeTeToca(")).toBeLessThan(sinComentarios.indexOf("export function usePendientesTelar"));
    expect(sinComentarios.split("fetch(").length - 1).toBe(1);
    expect(sinComentarios.indexOf("fetch(")).toBeLessThan(sinComentarios.indexOf("export function usePendientesTelar"));
  });

  it("dentro del gancho solo pregunta la memoria: al mirar (pantalla, sede, guardado) y al volver a la pestaña", () => {
    const gancho = sinComentarios.slice(sinComentarios.indexOf("export function usePendientesTelar"));
    expect(gancho).toContain("memoria.mirar(");
    expect(gancho).toContain("memoria.alVolver(");
    expect(gancho).toContain("claveDeTeToca(");
    expect(gancho).not.toContain("fetch(");
  });

  it("no guarda nada en el navegador: vive en la memoria de la pestaña", () => {
    for (const archivo of [fuente, readFileSync(new URL("./finanzas-te-toca-reglas.ts", import.meta.url), "utf8")]) {
      expect(archivo).not.toMatch(/localStorage|sessionStorage|indexedDB|document\.cookie/);
    }
  });
});

describe("lo que dice el cajón según las sedes marcadas (tarea 143)", () => {
  it("con una sede o todas habla de la sede elegida", () => {
    expect(frasesDeTeToca(false)).toEqual({ frase: "Lo que conviene hacer hoy en Finanzas, para la sede que elegiste arriba.", vacio: "Nada te toca en Finanzas para esta sede." });
  });
  it("con varias marcadas no finge filtrar: dice que son de todas las sedes", () => {
    expect(frasesDeTeToca(true)).toEqual({ frase: "Lo que conviene hacer hoy en Finanzas, de todas las sedes.", vacio: "Nada te toca en Finanzas en ninguna sede." });
  });
});

describe("listaDeHoy: una sola lista con el cajón (tarea 1)", () => {
  const aviso = (clave: string, tono: Aviso["tono"] = "ambar"): Aviso => ({ clave, tono, titulo: clave, detalle: "", impacto: null, href: null, boton: "", origen: "", orden: 5, peso: 0 });
  const pend = (id: string, estado: PendienteTelar["estado"] = "avisa"): PendienteTelar => ({ submodulo: "s", id, estado, titulo: id, detalle: "", verbo: "Ver", href: "/x" });
  const claves = (as: readonly Aviso[]) => as.map((a) => a.clave);
  it("lo que el cajón ya dice no se repite; la lectura del Resumen se queda", () => {
    const lista = listaDeHoy([pend("dinero.vencidas", "frena"), pend("dinero.planilla")], false, [aviso("vencida:1", "rojo"), aviso("minimo", "rojo"), aviso("egresos"), aviso("cierre"), aviso("pierde:a")]);
    expect(claves(lista)).toEqual(expect.arrayContaining(["dinero.vencidas", "dinero.planilla", "minimo", "pierde:a"]));
    expect(claves(lista)).not.toContain("vencida:1");
    expect(claves(lista)).not.toContain("egresos");
    expect(claves(lista)).not.toContain("cierre");
  });
  it("lo que frena va en rojo, antes que lo que avisa", () => {
    const lista = listaDeHoy([pend("dinero.planilla"), pend("dinero.vencidas", "frena")], false, []);
    expect(lista[0]!.clave).toBe("dinero.vencidas");
    expect(lista[0]!.tono).toBe("rojo");
  });
  it("si el cajón no respondió, los avisos del Resumen siguen: nunca se calla lo vencido", () => {
    expect(claves(listaDeHoy(null, true, [aviso("vencida:1", "rojo")]))).toEqual(["vencida:1"]);
  });
  it("si respondió a medias, se suman sin repetir lo que el Resumen ya dice", () => {
    const lista = listaDeHoy([pend("dinero.vencidas", "frena"), pend("dinero.planilla")], true, [aviso("vencida:1", "rojo")]);
    expect(claves(lista).sort()).toEqual(["dinero.planilla", "vencida:1"]);
  });
});
