import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contarRequierenAccion } from "./traslados-reglas";
import {
  anilloDelDia,
  textoDelAnillo,
  botonDelPase,
  camposDelPase,
  cifraDelPase,
  codigoDeSede,
  buscableDelPase,
  duracionCorta,
  esCajaDeFalla,
  esCiego,
  esHechaHoy,
  llevaGuia,
  nombreDelPase,
  paseAlSellar,
  paseInicial,
  PREFIJO_NOTA_FALLA,
  primeroPorHacer,
  vecinosEnPestana,
  pestanaDelPase,
  progresoDelViaje,
  selloDelPase,
  tonoDelPase,
  vistaDelPase,
  trasladoTrasDesenlace,
  datosDeDetalle,
  type DatosPase,
  type DesenlacePase,
} from "./traslados-pases-reglas";
import type { LineaTraslado, TrasladoDetalle } from "./traslados";
import type { SobranteTraslado } from "./traslados-sobrantes-reglas";
import { modoDelReverso } from "./traslados-reverso-reglas";
import { coincideBusqueda, type ContextoTraslados } from "./traslados-reglas";

// Martes 6 de octubre de 2026, 10:40 en Lima (15:40 UTC). Mismo día y hora que las maquetas.
const AHORA = "2026-10-06T15:40:00.000Z";
const TRU = "tru";
const LIM = "lim";
const TALLER = "taller";
const ctx: ContextoTraslados = { miUbicacionId: TRU, puedeCerrarDiferencia: true, ahoraIso: AHORA };
const iso = (dia: number, hhmm: string) => new Date(`2026-10-${String(dia).padStart(2, "0")}T${hhmm}:00-05:00`).toISOString();

function pase(p: Partial<DatosPase> = {}): DatosPase {
  return {
    id: "t1",
    numero: 32,
    ubicacionOrigenId: TALLER,
    ubicacionOrigenNombre: "Taller",
    ubicacionDestinoId: TRU,
    ubicacionDestinoNombre: "Tienda TRU",
    estado: "en_transito",
    fechaEstimadaLlegada: iso(7, "11:00"),
    creadoEn: iso(6, "08:10"),
    confirmadoEn: null,
    cerradoEn: null,
    anuladoEn: null,
    nota: null,
    unidadesEnviadas: 8,
    unidadesRecibidas: 0,
    lineas: 4,
    lineasContadas: 0,
    cerradoConDiferencia: false,
    creadoPorNombre: "Marco A.",
    fotos: [],
    colores: [],
    referencias: ["Pantalón Chala"],
    skus: ["PAN-1"],
    ...p,
  };
}

describe("codigoDeSede", () => {
  it("producción: la última palabra en mayúsculas («Tienda TRU» → TRU)", () => {
    expect(codigoDeSede({ nombre: "Tienda TRU", tipo: "tienda" })).toBe("TRU");
    expect(codigoDeSede({ nombre: "Tienda AQP", tipo: "tienda" })).toBe("AQP");
    expect(codigoDeSede({ nombre: "Tienda LIM", tipo: "tienda" })).toBe("LIM");
  });
  it("el Taller va entero (TAL no se entendió en la prueba ciega)", () => {
    expect(codigoDeSede({ nombre: "Taller", tipo: "taller" })).toBe("Taller");
  });
  it("sin código en el nombre, el nombre sin «Tienda»", () => {
    expect(codigoDeSede({ nombre: "Tienda Lima", tipo: "tienda" })).toBe("Lima");
    expect(codigoDeSede({ nombre: "Tienda Trujillo" })).toBe("Trujillo");
  });
});

describe("duracionCorta", () => {
  it("minutos, horas con minutos redondeados a 5, días", () => {
    expect(duracionCorta(40 * 60_000)).toBe("40 min");
    expect(duracionCorta(70 * 60_000)).toBe("1 h 10");
    expect(duracionCorta(3 * 3_600_000)).toBe("3 h");
    expect(duracionCorta(3 * 86_400_000)).toBe("3 días");
  });
});

describe("lo que le toca a quien mira", () => {
  it("viene hacia ti, a tiempo: «Viene hacia ti», hora de llegada y un botón que no da por hecho que llegó", () => {
    const t = pase();
    expect(tonoDelPase(t, ctx)).toBe("llega");
    expect(nombreDelPase(t, ctx, "TRU")).toBe("Viene hacia ti");
    expect(cifraDelPase(t, ctx)).toEqual({ grande: "11:00", chica: "llega mañana", tarde: false });
    expect(botonDelPase(t, ctx)).toEqual({ texto: "Si ya llegó, ábrela y cuéntala", principal: false });
    expect(pestanaDelPase(t, ctx)).toBe("llegan");
  });

  it("atrasada: «Atrasada», cuánto atraso y el botón fuerte", () => {
    const t = pase({ fechaEstimadaLlegada: iso(6, "09:30"), creadoEn: iso(5, "16:00") });
    expect(tonoDelPase(t, ctx)).toBe("atraso");
    expect(nombreDelPase(t, ctx, "TRU")).toBe("Atrasada");
    expect(cifraDelPase(t, ctx)).toEqual({ grande: "1 h 10", chica: "de atraso", tarde: true });
    expect(botonDelPase(t, ctx)).toEqual({ texto: "Ya llegó: abrir y contar", principal: true });
    expect(progresoDelViaje(t, AHORA)).toBe(1);
  });

  it("contándose: deja de viajar y dice cuántos tipos van contados", () => {
    const t = pase({ ubicacionOrigenId: LIM, ubicacionOrigenNombre: "Tienda LIM", lineas: 3, lineasContadas: 2 });
    expect(tonoDelPase(t, ctx)).toBe("contando");
    expect(nombreDelPase(t, ctx, "TRU")).toBe("Contando");
    expect(cifraDelPase(t, ctx).grande).toBe("2/3");
    expect(botonDelPase(t, ctx).texto).toBe("Seguir contando");
    // Desde la sede que envió: la otra sede la está contando.
    const desdeLim = { ...ctx, miUbicacionId: LIM };
    expect(nombreDelPase(t, desdeLim, "TRU")).toBe("TRU la está contando");
    expect(pestanaDelPase(t, desdeLim)).toBe("envias");
  });

  it("con diferencia: el líder de la sede que recibió la revisa; quien envió solo la ve", () => {
    const t = pase({ estado: "recibido_con_diferencia", confirmadoEn: iso(6, "09:12"), lineasContadas: 4, unidadesRecibidas: 7 });
    expect(tonoDelPase(t, ctx)).toBe("revisar");
    expect(nombreDelPase(t, ctx, "TRU")).toBe("Falta revisar");
    expect(cifraDelPase(t, ctx)).toEqual({ grande: "−1", chica: "faltó", tarde: false });
    expect(botonDelPase(t, ctx)).toEqual({ texto: "Revisar lo que faltó", principal: true });
    const desdeTaller = { ...ctx, miUbicacionId: TALLER };
    expect(nombreDelPase(t, desdeTaller, "TRU")).toBe("Faltó algo · la revisa TRU");
    expect(botonDelPase(t, desdeTaller).principal).toBe(false);
  });

  it("terminadas: cada una con su sello", () => {
    const completa = pase({ estado: "cerrada", cerradoEn: iso(4, "16:15"), lineasContadas: 4, unidadesRecibidas: 8 });
    expect(selloDelPase(completa, ctx)).toEqual({ texto: "RECIBIDA", tono: "cerrado", fecha: "4 OCT · 16:15" });
    expect(cifraDelPase(completa, ctx)).toEqual({ grande: "+8", chica: "entraron", tarde: false });
    const conNota = pase({ estado: "cerrada", cerradoEn: iso(5, "18:00"), cerradoConDiferencia: true, unidadesRecibidas: 7 });
    expect(selloDelPase(conNota, ctx)?.texto).toBe("CON NOTA");
    const anulada = pase({ estado: "anulada", anuladoEn: iso(3, "10:30") });
    expect(selloDelPase(anulada, ctx)?.texto).toBe("ANULADA");
    expect(progresoDelViaje(anulada, AHORA)).toBe(0);
    for (const t of [completa, conNota, anulada]) expect(pestanaDelPase(t, ctx)).toBe("terminadas");
  });

  it("enviada desde la sede que mira: va en «Envías» y sí dice cuántas prendas van", () => {
    const t = pase({ ubicacionOrigenId: TRU, ubicacionOrigenNombre: "Tienda TRU", ubicacionDestinoId: LIM, ubicacionDestinoNombre: "Tienda LIM", unidadesEnviadas: 10 });
    expect(tonoDelPase(t, ctx)).toBe("sale");
    expect(pestanaDelPase(t, ctx)).toBe("envias");
    expect(camposDelPase(t, ctx, "TRU")[2]).toEqual({ etiqueta: "Prendas", valor: "10", detalle: "4 tipos de prenda" });
  });
});

describe("conteo a ciegas (ADR-0239 D-130)", () => {
  it("una caja que viene hacia quien mira nunca dice cuántas prendas trae", () => {
    const t = pase({ unidadesEnviadas: 17 });
    expect(esCiego(t, ctx)).toBe(true);
    const v = vistaDelPase(t, ctx, { origen: "Taller", destino: "TRU" });
    const todo = JSON.stringify([v.campos, v.cifra, v.nombre, v.boton]);
    expect(todo).not.toContain("17");
    expect(v.campos[2]).toEqual({ etiqueta: "Prendas", valor: "4 tipos", detalle: "las cuentas al llegar" });
  });
  it("tampoco mientras se cuenta", () => {
    const t = pase({ unidadesEnviadas: 17, lineasContadas: 1 });
    expect(JSON.stringify(camposDelPase(t, ctx, "Taller"))).not.toContain("17");
  });
});

describe("la caja de una falla (ADR-0734, 3c)", () => {
  const sql = readFileSync(join(__dirname, "..", "..", "..", "supabase", "migrations", "20261205003000_falla_vuelve_al_taller.sql"), "utf8").replace(
    /--[^\n]*/g,
    "",
  );
  it("«Devolver al Taller» escribe la nota con el mismo comienzo que la pantalla lee", () => {
    expect(PREFIJO_NOTA_FALLA).toBe("Falla: ");
    expect(sql).toContain(`left('${PREFIJO_NOTA_FALLA}' || coalesce(`);
  });
  it("se marca por cómo empieza su nota, no porque diga «falla» en otro lado", () => {
    expect(esCajaDeFalla("Falla: costura abierta")).toBe(true);
    expect(esCajaDeFalla("Falla: vuelve al Taller")).toBe(true);
    expect(esCajaDeFalla(null)).toBe(false);
    expect(esCajaDeFalla("")).toBe(false);
    expect(esCajaDeFalla("Van dos con falla de costura")).toBe(false);
    expect(esCajaDeFalla("falla: en minúscula")).toBe(false);
  });
  it("la ven quien recibe y quien envía; a quien recibe no le dice cuántas vienen (conteo a ciegas)", () => {
    const vuelta = pase({ ubicacionOrigenId: TRU, ubicacionOrigenNombre: "Tienda TRU", ubicacionDestinoId: TALLER, ubicacionDestinoNombre: "Taller", nota: "Falla: las 17 con costura abierta", unidadesEnviadas: 17 });
    const enElTaller = vistaDelPase(vuelta, { ...ctx, miUbicacionId: TALLER }, { origen: "TRU", destino: "Taller" });
    expect(enElTaller.falla).toBe(true);
    expect(enElTaller.ciego).toBe(true);
    // Lo que el frente dibuja no trae la nota: la marca dice «Falla» y nada más; la nota se lee al terminar de contar.
    expect(JSON.stringify([enElTaller.rotulo, enElTaller.nombre, enElTaller.campos, enElTaller.cifra, enElTaller.boton])).not.toMatch(/17|costura/);
    expect(vistaDelPase(vuelta, ctx, { origen: "TRU", destino: "Taller" }).falla).toBe(true);
    expect(vistaDelPase(pase(), ctx, { origen: "Taller", destino: "TRU" }).falla).toBe(false);
  });
});

describe("el QR de la guía en el frente (ADR-0242 D-3)", () => {
  const sale = (p: Partial<DatosPase> = {}) => pase({ ubicacionOrigenId: TRU, ubicacionOrigenNombre: "Tienda TRU", ubicacionDestinoId: LIM, ubicacionDestinoNombre: "Tienda LIM", ...p });
  it("quien envía lo ve mientras la caja viaja, también si la otra sede ya empezó a contar", () => {
    expect(llevaGuia(sale(), ctx)).toBe(true);
    expect(llevaGuia(sale({ lineasContadas: 2 }), ctx)).toBe(true);
    expect(vistaDelPase(sale(), ctx, { origen: "TRU", destino: "LIM" }).conGuia).toBe(true);
  });
  it("quien recibe nunca: su pase es para contar, no para pegar papeles", () => {
    expect(llevaGuia(pase(), ctx)).toBe(false);
  });
  it("una sede que solo mira (ni envía ni recibe), tampoco", () => {
    expect(llevaGuia(sale({ ubicacionOrigenId: TALLER }), ctx)).toBe(false);
  });
  it.each(["anulada", "recibido", "recibido_con_diferencia", "cerrado"])("terminada (%s): la caja ya no viaja", (estado) => {
    expect(llevaGuia(sale({ estado }), ctx)).toBe(false);
  });
});

describe("la billetera", () => {
  it("hechas hoy: lo que la sede confirmó o cerró hoy y lo que anuló hoy", () => {
    const ts = [
      pase({ id: "1", estado: "cerrada", cerradoEn: iso(6, "09:00") }),
      pase({ id: "2", estado: "cerrada", cerradoEn: iso(5, "09:00") }),
      pase({ id: "3", estado: "recibido_con_diferencia", confirmadoEn: iso(6, "09:12") }),
      pase({ id: "4", estado: "anulada", ubicacionOrigenId: TRU, ubicacionDestinoId: LIM, anuladoEn: iso(6, "10:00") }),
      pase({ id: "5", estado: "anulada", anuladoEn: iso(6, "10:00") }),
    ];
    expect(ts.filter((t) => esHechaHoy(t, ctx)).map((t) => t.id)).toEqual(["1", "4"]);
  });

  it("lo que el anillo cuenta como por recibir es lo mismo que cuenta el menú (contarRequierenAccion)", () => {
    const ts = [
      pase({ id: "1" }),
      pase({ id: "2", fechaEstimadaLlegada: iso(5, "10:00") }),
      pase({ id: "3", lineasContadas: 2 }),
      pase({ id: "4", estado: "recibido_con_diferencia", confirmadoEn: iso(6, "09:00") }),
      pase({ id: "5", estado: "cerrada", cerradoEn: iso(6, "09:00") }),
      pase({ id: "6", ubicacionOrigenId: TRU, ubicacionDestinoId: LIM }),
      pase({ id: "7", estado: "anulada", anuladoEn: iso(6, "10:00") }),
    ];
    for (const c of [ctx, { ...ctx, puedeCerrarDiferencia: false }]) {
      const enElAnillo = ts.map((t) => vistaDelPase(t, c, { origen: "TAL", destino: "TRU" })).filter((v) => v.pestana === "llegan" && v.porHacer).length;
      expect(enElAnillo).toBe(contarRequierenAccion(ts, c));
    }
  });

  it("el anillo suma lo mismo que el menú: por recibir + te piden", () => {
    expect(anilloDelDia({ porRecibir: 4, tePiden: 1, hechas: 0 })).toEqual({ hechas: 0, total: 5, pendientes: 5, fraccion: 0, porRecibir: 4, tePiden: 1 });
    expect(anilloDelDia({ porRecibir: 0, tePiden: 0, hechas: 0 }).fraccion).toBe(1);
    expect(anilloDelDia({ porRecibir: 3, tePiden: 0, hechas: 1 }).fraccion).toBe(0.25);
  });

  it("el buscador encuentra por número, por código de sede y por prenda", () => {
    const t = pase({ numero: 287 });
    const cod = { origen: "Taller", destino: "TRU" };
    const b = buscableDelPase(t, cod);
    expect(coincideBusqueda(b, "287")).toBe(true);
    expect(coincideBusqueda(b, "nº 287")).toBe(true);
    expect(coincideBusqueda(b, "tru")).toBe(true);
    expect(coincideBusqueda(b, "pantalon")).toBe(true);
    expect(coincideBusqueda(b, "vestido")).toBe(false);
  });
});

describe("paseInicial y vecinos", () => {
  const p = (id: string, porHacer = false) => ({ id, porHacer });
  it("abre lo primero que te toca; si no hay, el primero", () => {
    expect(paseInicial({ llegan: [p("a"), p("b", true)], envias: [p("c", true)], terminadas: [] })?.id).toBe("b");
    expect(paseInicial({ llegan: [p("a")], envias: [p("c", true)], terminadas: [] })?.id).toBe("c");
    expect(paseInicial({ llegan: [], envias: [], terminadas: [p("z")] })?.id).toBe("z");
    expect(paseInicial({ llegan: [], envias: [], terminadas: [] })).toBeNull();
  });
  it("lo primero que te toca: lo que llega, después lo que te piden; nunca una caja sin nada por hacer", () => {
    expect(primeroPorHacer({ llegan: [p("a"), p("b", true)], envias: [p("c", true)], terminadas: [] })?.id).toBe("b");
    expect(primeroPorHacer({ llegan: [p("a")], envias: [p("c"), p("d", true)], terminadas: [] })?.id).toBe("d");
    // Sin nada por hacer no hay a dónde llevar: el anillo queda como dibujo. `paseInicial` sí abre la primera caja.
    expect(primeroPorHacer({ llegan: [p("a")], envias: [p("c")], terminadas: [p("z")] })).toBeNull();
    expect(paseInicial({ llegan: [p("a")], envias: [p("c")], terminadas: [p("z")] })?.id).toBe("a");
    // Una terminada nunca «te toca», aunque viniera marcada.
    expect(primeroPorHacer({ llegan: [], envias: [], terminadas: [p("z", true)] })).toBeNull();
  });
  it("anterior y siguiente dentro de la pestaña", () => {
    const l = [p("a"), p("b"), p("c")];
    expect(vecinosEnPestana(l, "b")).toEqual({ anterior: l[0], siguiente: l[2], posicion: 1 });
    expect(vecinosEnPestana(l, "x").posicion).toBe(-1);
  });
});

describe("el anillo en palabras", () => {
  it("nombra cajas y pedidos, y cuánto llevas del día", () => {
    expect(textoDelAnillo(anilloDelDia({ porRecibir: 1, tePiden: 0, hechas: 3 }))).toEqual({ titulo: "Te toca 1 caja hoy", detalle: "Ya hiciste 3 de 4" });
    expect(textoDelAnillo(anilloDelDia({ porRecibir: 2, tePiden: 1, hechas: 0 }))).toEqual({ titulo: "Te tocan 2 cajas y 1 pedido hoy", detalle: "Empieza por la primera" });
    expect(textoDelAnillo(anilloDelDia({ porRecibir: 0, tePiden: 2, hechas: 1 })).titulo).toBe("Te tocan 2 pedidos hoy");
    expect(textoDelAnillo(anilloDelDia({ porRecibir: 0, tePiden: 0, hechas: 0 }))).toEqual({ titulo: "Nada pendiente hoy", detalle: "Todo al día" });
  });
});

describe("el pase con algo de más por revisar (ADR-0404)", () => {
  const cerrado = pase({ estado: "cerrada", confirmadoEn: iso(7, "10:00"), cerradoEn: iso(7, "11:00"), unidadesRecibidas: 9, lineasContadas: 4, cerradoConDiferencia: true, sobrantesPorRevisar: 1 });
  it("a quien lo revisa: «Llegó de más · revísala», en Llegan y con su botón principal", () => {
    expect(tonoDelPase(cerrado, ctx)).toBe("revisar");
    expect(nombreDelPase(cerrado, ctx, "TRU")).toBe("Llegó de más · revísala");
    expect(botonDelPase(cerrado, ctx)).toEqual({ texto: "Revisar lo que sobró", principal: true });
    expect(pestanaDelPase(cerrado, ctx)).toBe("llegan");
    expect(camposDelPase(cerrado, ctx, "TAL")[2]).toEqual({ etiqueta: "De más", valor: "1 prenda", detalle: "por revisar" });
  });
  it("a la sede que envió: lo ve, pero lo revisa la otra", () => {
    const desdeTaller = { ...ctx, miUbicacionId: TALLER };
    expect(nombreDelPase(cerrado, desdeTaller, "TRU")).toBe("Llegó de más · la revisa TRU");
    expect(botonDelPase(cerrado, desdeTaller)).toEqual({ texto: "Ver lo que sobró", principal: false });
  });
  it("ya revisado, vuelve al historial", () => {
    expect(pestanaDelPase({ ...cerrado, sobrantesPorRevisar: 0 }, ctx)).toBe("terminadas");
  });
});

describe("al sellar, el frente y el reverso dicen lo mismo que la página nueva desde que cae el sello (2026-12-05)", () => {
  // El 2026-12-04 la caja recibida mostraba RECIBIDA con «Viene hacia ti» y «Si ya llegó, ábrela y cuéntala» hasta que llegaba la
  // página nueva, y «Ver lo que llegó» abría el reverso de contar. Ahora la caja sellada sale de lo que la base guardó (lo mismo
  // que leerá la página nueva). La caja Nº 32 viene del Taller a TRU con 4 tipos de prenda, 2 de cada uno; quien mira está en
  // TRU y puede cerrar con diferencia. `enLaBase` es la caja como la escribe cada función de la base, armada a mano.
  const codigos = { origen: "Taller", destino: "TRU" };
  const TIPOS = ["a", "b", "c", "d"];
  const linea = (varianteId: string, p: Partial<LineaTraslado> = {}): LineaTraslado => ({
    varianteId,
    sku: `PAN-${varianteId}`,
    referencia: "Pantalón Chala",
    talla: "M",
    color: "Negro",
    codigo: null,
    cantidadEnviada: 2,
    cantidadRecibida: null,
    diferencia: -2,
    ingresado: false,
    colorHex: null,
    fotoUrl: null,
    ...p,
  });
  const contada = (n: number, ingresado: boolean) => ({ cantidadRecibida: n, diferencia: n - 2, ingresado });
  function detalle(p: Partial<TrasladoDetalle> = {}): TrasladoDetalle {
    return {
      id: "t1",
      numero: 32,
      ubicacionOrigenId: TALLER,
      ubicacionOrigenNombre: "Taller",
      ubicacionDestinoId: TRU,
      ubicacionDestinoNombre: "Tienda TRU",
      estado: "en_transito",
      fechaEstimadaLlegada: iso(7, "11:00"),
      creadoEn: iso(6, "08:10"),
      confirmadoEn: null,
      cerradoEn: null,
      nota: null,
      notaCierre: null,
      creadoPorNombre: "Marco A.",
      confirmadoPorNombre: null,
      cerradoPorNombre: null,
      sububicacionDestinoId: null,
      anuladoEn: null,
      anuladoPorNombre: null,
      motivoAnulacion: null,
      lineas: TIPOS.map((v) => linea(v)),
      sobrantes: [],
      ...p,
    };
  }
  const todoBien = { a: 2, b: 2, c: 2, d: 2 };
  const viene = detalle();
  // Confirmada con una prenda de menos: tres tipos entraron al stock y la «d» espera al líder.
  const faltaUna = detalle({
    estado: "recibido_con_diferencia",
    confirmadoEn: iso(6, "09:12"),
    lineas: [linea("a", contada(2, true)), linea("b", contada(2, true)), linea("c", contada(2, true)), linea("d", contada(1, false))],
  });
  // Confirmada con una prenda de más en la «a».
  const sobraUna = detalle({
    estado: "recibido_con_diferencia",
    confirmadoEn: iso(6, "09:12"),
    lineas: [linea("a", contada(3, false)), linea("b", contada(2, true)), linea("c", contada(2, true)), linea("d", contada(2, true))],
  });
  const nuevoSobrante: SobranteTraslado = { id: "s-nuevo", varianteId: "a", cantidad: 1, estado: "por_revisar", creadoEn: AHORA, revisadoEn: null, revisadoPorNombre: null, nota: null };

  const casos: { nombre: string; antes: TrasladoDetalle; d: DesenlacePase; enLaBase: TrasladoDetalle; reverso: string }[] = [
    {
      nombre: "confirmada y todo coincidió",
      antes: viene,
      d: { accion: "confirmar", resultado: "cerrada", conteos: todoBien },
      enLaBase: detalle({ estado: "cerrada", confirmadoEn: AHORA, cerradoEn: AHORA, lineas: TIPOS.map((v) => linea(v, contada(2, true))) }),
      reverso: "llegada",
    },
    {
      nombre: "confirmada con una de menos",
      antes: viene,
      d: { accion: "confirmar", resultado: "recibido_con_diferencia", conteos: { ...todoBien, d: 1 } },
      enLaBase: { ...faltaUna, confirmadoEn: AHORA },
      reverso: "revisar",
    },
    {
      nombre: "confirmada con una de más",
      antes: viene,
      d: { accion: "confirmar", resultado: "recibido_con_diferencia", conteos: { ...todoBien, a: 3 } },
      enLaBase: { ...sobraUna, confirmadoEn: AHORA },
      reverso: "revisar",
    },
    {
      nombre: "cerrada con nota por la que faltó",
      antes: faltaUna,
      d: { accion: "cerrar-con-nota", conteos: {}, nota: "Se cayó en el bus" },
      enLaBase: { ...faltaUna, estado: "cerrada", cerradoEn: AHORA, notaCierre: "Se cayó en el bus", lineas: [...faltaUna.lineas.slice(0, 3), linea("d", contada(1, true))] },
      reverso: "llegada",
    },
    {
      nombre: "cerrada con nota con una de más (queda por revisar fuera del stock)",
      antes: sobraUna,
      d: { accion: "cerrar-con-nota", conteos: {}, nota: "Vino de más" },
      enLaBase: { ...sobraUna, estado: "cerrada", cerradoEn: AHORA, notaCierre: "Vino de más", lineas: [linea("a", contada(3, true)), ...sobraUna.lineas.slice(1)], sobrantes: [nuevoSobrante] },
      reverso: "llegada",
    },
    {
      nombre: "el líder corrigió lo contado al revisar y ya todo cuadra",
      antes: faltaUna,
      d: { accion: "cerrar-con-nota", conteos: { d: 2 }, nota: "Estaba debajo" },
      enLaBase: { ...faltaUna, estado: "cerrada", cerradoEn: AHORA, notaCierre: "Estaba debajo", lineas: TIPOS.map((v) => linea(v, contada(2, true))) },
      reverso: "llegada",
    },
    {
      nombre: "anulada por quien la envió",
      antes: viene,
      d: { accion: "anular", motivo: "  Se armó con otra sede  " },
      enLaBase: detalle({ estado: "anulada", anuladoEn: AHORA, motivoAnulacion: "Se armó con otra sede" }),
      reverso: "anulada",
    },
  ];
  const quienes: [string, ContextoTraslados][] = [
    ["TRU, que puede cerrar", ctx],
    ["TRU, que no puede cerrar", { ...ctx, puedeCerrarDiferencia: false }],
    ["el Taller, que la envió", { ...ctx, miUbicacionId: TALLER }],
    ["LIM, que no es de la caja", { ...ctx, miUbicacionId: LIM }],
  ];

  it.each(casos)("$nombre: la caja queda como la escribe la base (salvo la fila nueva de sobrante, que la base numera)", ({ antes, d, enLaBase }) => {
    const { traslado, deMasPorRevisar } = trasladoTrasDesenlace(antes, d, AHORA);
    expect(traslado).toEqual({ ...enLaBase, sobrantes: antes.sobrantes });
    expect(deMasPorRevisar).toBe(enLaBase.sobrantes.length === antes.sobrantes.length ? 0 : nuevoSobrante.cantidad);
  });

  it.each(casos)("$nombre: el pase sellado es el que armará la página nueva, desde cualquier sede", ({ antes, d, enLaBase }) => {
    for (const [, c] of quienes) {
      const { datos, frente } = paseAlSellar(antes, d, c, codigos);
      const pagina = datosDeDetalle(enLaBase);
      expect(datos).toEqual(pagina);
      expect(frente).toEqual(vistaDelPase(pagina, c, codigos));
    }
  });

  it.each(casos)("$nombre: el reverso que abre su botón ya no es el de contar", ({ antes, d, reverso }) => {
    const { traslado } = paseAlSellar(antes, d, ctx, codigos);
    expect(modoDelReverso({ estado: traslado.estado, esDestino: true, terminoDeContar: false })).toBe(reverso);
  });

  it("confirmada y todo coincidió: «Recibida completa», «Ver lo que llegó» y RECIBIDA, ya sin camión ni conteo a ciegas", () => {
    expect(vistaDelPase(datosDeDetalle(viene), ctx, codigos).nombre).toBe("Viene hacia ti");
    const { frente, sello } = paseAlSellar(viene, casos[0].d, ctx, codigos);
    expect(sello).toEqual({ texto: "RECIBIDA", tono: "cerrado" });
    expect(frente.nombre).toBe("Recibida completa");
    expect(frente.boton).toEqual({ texto: "Ver lo que llegó", principal: false });
    expect(frente.sello).toEqual({ texto: "RECIBIDA", tono: "cerrado", fecha: "6 OCT · 10:40" });
    expect(frente.campos[1]).toEqual({ etiqueta: "Llegó", valor: "hoy 10:40", detalle: null });
    expect(frente.campos[2]).toEqual({ etiqueta: "Entraron", valor: "8 prendas", detalle: null });
    expect(frente.cifra).toEqual({ grande: "+8", chica: "entraron", tarde: false });
    expect([frente.conCamion, frente.ciego, frente.porHacer, frente.pestana]).toEqual([false, false, false, "terminadas"]);
  });

  it("confirmada con diferencia: FALTÓ ALGO con el nombre y el botón de quien la revisa, o de quien espera al líder", () => {
    const lider = paseAlSellar(viene, casos[1].d, ctx, codigos);
    expect(lider.sello).toEqual({ texto: "FALTÓ ALGO", tono: "revisar" });
    expect([lider.frente.nombre, lider.frente.boton.texto, lider.frente.cifra.grande]).toEqual(["Falta revisar", "Revisar lo que faltó", "−1"]);
    // Un aviso, no el sello de una terminada: se levanta con la página nueva.
    expect(lider.frente.sello).toBeNull();
    const integrante = paseAlSellar(viene, casos[1].d, { ...ctx, puedeCerrarDiferencia: false }, codigos);
    expect([integrante.frente.nombre, integrante.frente.boton.texto]).toEqual(["Faltó algo · espera a un líder", "Ver la diferencia"]);
  });

  it("cerrada con nota: «Cerrada con nota», «Ver la nota» y CON NOTA; con prendas de más sigue por revisar (ADR-0404)", () => {
    const conNota = paseAlSellar(faltaUna, casos[3].d, ctx, codigos);
    expect(conNota.sello).toEqual({ texto: "CON NOTA", tono: "dif" });
    expect(conNota.frente.campos[2]).toEqual({ etiqueta: "Faltó", valor: "1 prenda", detalle: "cerrada con nota" });
    const deMas = paseAlSellar(sobraUna, casos[4].d, ctx, codigos);
    expect([deMas.frente.nombre, deMas.frente.boton.texto, deMas.frente.sello]).toEqual(["Llegó de más · revísala", "Revisar lo que sobró", null]);
    expect(deMas.sello).toEqual({ texto: "LLEGÓ DE MÁS", tono: "revisar" });
  });

  it("anulada: «Anulada», «Ver por qué se anuló», ANULADA, ya sin el QR de la guía, y el motivo que se escribió", () => {
    const desdeTaller = { ...ctx, miUbicacionId: TALLER };
    expect(vistaDelPase(datosDeDetalle(viene), desdeTaller, codigos).conGuia).toBe(true);
    const { frente, sello, traslado } = paseAlSellar(viene, casos[6].d, desdeTaller, codigos);
    expect(sello).toEqual({ texto: "ANULADA", tono: "anulado" });
    expect([frente.nombre, frente.boton.texto, frente.conGuia]).toEqual(["Anulada", "Ver por qué se anuló", false]);
    expect(traslado.motivoAnulacion).toBe("Se armó con otra sede");
  });

  it("con cualquier desenlace y desde cualquier sede, el sello tiene el tono del frente y, si la caja terminó, es su mismo sello", () => {
    for (const { antes, d } of casos) {
      for (const [, c] of quienes) {
        const { frente, sello } = paseAlSellar(antes, d, c, codigos);
        expect(sello.tono).toBe(frente.tono);
        if (frente.sello) expect(sello.texto).toBe(frente.sello.texto);
        expect(frente.conCamion).toBe(false);
        expect(["Viene hacia ti", "Atrasada", "Contando", "Enviada"]).not.toContain(frente.nombre);
      }
    }
  });
});
