import { describe, expect, it } from "vitest";
import { apunteParaBase, type MarcaDeLaBolsa } from "./compra-bolsas-reglas";
import type { CompraAnotada, MovimientoCompradora } from "./mi-plata-reglas";
import type { FilaMovimiento } from "./mis-compras-lista-reglas";
import {
  apunteDe,
  camposDeLaMesa,
  compraNueva,
  costoDeCadaUna,
  cuandoSeAnoto,
  detalleEnLaMesa,
  estaAMedias,
  loAnotadoEnLaMesa,
  loQueQuedaConElProveedor,
  pagoVigente,
  plataEnVivo,
  bolsasVigentes,
  proximoSticker,
  stickerRepetido,
  stickersUsados,
  sumaDeLasBolsas,
  ultimaTienda,
  ultimoSticker,
  verboDeAnotar,
  type BorradorDeCompra,
} from "./mis-compras-mesa-reglas";

const HOY = "2026-12-29";
const PERSONA = { esPersona: true, listo: true, motivo: null };
const TIENDAS = [
  { id: "aqp", nombre: "Tienda Arequipa" },
  { id: "tru", nombre: "Tienda Trujillo" },
];
const VERA: MarcaDeLaBolsa = { id: "m1", nombre: "Vera", proveedorId: "p1", proveedorNombre: "Julio Mamani" };
const nueva = (cambio: Partial<BorradorDeCompra> = {}): BorradorDeCompra => ({ ...compraNueva("c1", "tru"), ...cambio });
const LLENA = nueva({ foto: {}, marcaId: "m1", proveedorId: "p1", total: "384", prendas: "12", pago: { forma: "ahora", pagado: "", medio: "yape" }, bolsas: [{ tiendaId: "tru", sticker: "0411" }], tipo: "boleta" });
const DOS = { ...LLENA, bolsas: [{ tiendaId: "tru", sticker: "0411" }, { tiendaId: "aqp", sticker: "0412" }] };
const plano = (t: string | undefined | null) => t?.replaceAll("\u00a0", " ");

const compra = (id: string, creadoEn: string, bolsas: [string, number, string | null][]): CompraAnotada => ({
  id,
  proveedor: "Sirena SAC",
  tipo: "boleta",
  monto: 100,
  pagado: 100,
  medioPago: "yape",
  porCompletar: true,
  fecha: creadoEn.slice(0, 10),
  creadoEn,
  rondaId: "r1",
  ronda: "RC-000011",
  prendas: 10,
  tiendas: bolsas.map(([t]) => t),
  porMandar: [],
  bolsas: bolsas.map(([tienda, sticker, envio]) => ({ id: `${id}-${sticker}`, tienda, sticker, prendas: 5, monto: 50, marca: "Sirena", envio })),
});
const COMPRAS = [compra("b", "2026-12-29T15:00:00Z", [["Tienda Trujillo", 409, null]]), compra("a", "2026-12-28T15:00:00Z", [["Tienda Arequipa", 410, "ENV-000118"]])];
const USADOS = stickersUsados(COMPRAS, new Map());

describe("la compra a medias", () => {
  it("la tienda que vino puesta no cuenta como algo escrito", () => {
    expect(estaAMedias(null)).toBe(false);
    expect(estaAMedias(nueva())).toBe(false);
    expect(estaAMedias(nueva({ total: "3" }))).toBe(true);
    expect(estaAMedias(nueva({ bolsas: [{ tiendaId: "tru", sticker: "4" }] }))).toBe(true);
    expect(estaAMedias(nueva({ pago: { forma: "despues", pagado: "", medio: null } }))).toBe(true);
  });
  it("lo pagado sigue al total hasta que alguien lo cambia", () => {
    expect(pagoVigente(LLENA).pagado).toBe("384");
    expect(pagoVigente({ ...LLENA, pagadoPropio: true, pago: { ...LLENA.pago, pagado: "200" } }).pagado).toBe("200");
  });
  it("va a la base igual que antes: una bolsa con todo, o repartida", () => {
    expect(apunteParaBase(apunteDe(LLENA, VERA, HOY))).toEqual({
      p_proveedor_id: "p1", p_marca_id: "m1", p_tipo: "boleta", p_monto: 384, p_pagado: 384, p_medio: "yape",
      p_bolsas: [{ destino_id: "tru", prendas: 12, monto: 384, sticker: 411 }],
    });
    expect(apunteParaBase(apunteDe(DOS, VERA, HOY)).p_bolsas).toEqual([
      { destino_id: "tru", prendas: 6, monto: 192, sticker: 411 },
      { destino_id: "aqp", prendas: 6, monto: 192, sticker: 412 },
    ]);
  });
});

describe("el sticker", () => {
  it("ofrece el que sigue del último pegado, saltando los usados y los de esta compra", () => {
    expect(ultimoSticker(COMPRAS)).toBe(409);
    expect(ultimoSticker([])).toBeNull();
    // El 0410 ya se usó en la compra de ayer.
    expect(proximoSticker([{ tiendaId: "tru", sticker: "" }], 0, USADOS, 409)).toBe(411);
    expect(proximoSticker([{ tiendaId: "tru", sticker: "0411" }, { tiendaId: "aqp", sticker: "" }], 1, USADOS, 409)).toBe(412);
    // Con las dos vacías, cada una ofrece el suyo.
    const vacias = [{ tiendaId: "tru", sticker: "" }, { tiendaId: "aqp", sticker: "" }];
    expect(vacias.map((_, i) => proximoSticker(vacias, i, new Map(), 500))).toEqual([501, 502]);
  });
  it("sin ninguna bolsa antes, o al final del rollo, no adivina", () => {
    expect(proximoSticker([{ tiendaId: "tru", sticker: "" }], 0, USADOS, null)).toBeNull();
    expect(proximoSticker([{ tiendaId: "tru", sticker: "" }], 0, new Map(), 999999)).toBeNull();
  });
  it("la caja nace con el que sigue, y lo escrito o borrado se respeta", () => {
    // Una compra nueva: la caja trae el que sigue, y el borrador sigue en blanco.
    const enBlanco = nueva();
    expect(bolsasVigentes(enBlanco.bolsas, USADOS, 409)).toEqual([{ tiendaId: "tru", sticker: "0411" }]);
    expect(enBlanco.bolsas[0].sticker).toBe("");
    expect(estaAMedias(enBlanco)).toBe(false);
    // Dos bolsas sin tocar: cada una el suyo.
    expect(bolsasVigentes([{ tiendaId: "tru", sticker: "" }, { tiendaId: "aqp", sticker: "" }], new Map(), 500).map((x) => x.sticker)).toEqual(["0501", "0502"]);
    // Lo que alguien escribió no se pisa, y la otra sigue desde ahí.
    expect(bolsasVigentes([{ tiendaId: "tru", sticker: "0600", stickerPropio: true }, { tiendaId: "aqp", sticker: "" }], new Map(), 500).map((x) => x.sticker)).toEqual(["0600", "0601"]);
    // Lo que alguien borró se queda vacío: no vuelve solo.
    expect(bolsasVigentes([{ tiendaId: "tru", sticker: "", stickerPropio: true }], new Map(), 500)[0].sticker).toBe("");
    // Sin ninguna bolsa antes no hay de dónde seguir.
    expect(bolsasVigentes(enBlanco.bolsas, USADOS, null)[0].sticker).toBe("");
  });
  it("uno repetido dice en qué bolsa está", () => {
    expect(stickerRepetido([{ tiendaId: "tru", sticker: "409" }], 0, USADOS)).toBe("El 0409 ya está en la bolsa de Sirena, a Trujillo.");
    expect(stickerRepetido([{ tiendaId: "tru", sticker: "0410" }], 0, USADOS)).toBe("El 0410 ya salió en otra bolsa, de Sirena.");
    expect(stickerRepetido([{ tiendaId: "tru", sticker: "7" }, { tiendaId: "aqp", sticker: "0007" }], 1, USADOS)).toBe("Cada bolsa lleva su propio sticker.");
    expect(stickerRepetido([{ tiendaId: "tru", sticker: "411" }], 0, USADOS)).toBeNull();
  });
  it("la tienda viene puesta con la última; si ya no está, no se inventa", () => {
    expect(ultimaTienda(COMPRAS, TIENDAS)).toBe("tru");
    expect(ultimaTienda(COMPRAS, [TIENDAS[0], { id: "lim", nombre: "Tienda Lima" }])).toBeNull();
    expect(ultimaTienda([], TIENDAS)).toBeNull();
    expect(ultimaTienda([], [TIENDAS[0]])).toBe("aqp");
  });
});

describe("qué falta, dicho en el botón", () => {
  const dice = (b: BorradorDeCompra, marca: MarcaDeLaBolsa | null = VERA) => verboDeAnotar(camposDeLaMesa(b, marca, USADOS, PERSONA, HOY));
  it("va en el orden de la pantalla", () => {
    expect(camposDeLaMesa(nueva(), null, USADOS, { esPersona: false, listo: false, motivo: null }, HOY).map((c) => c.id)).toEqual([
      "foto", "marca", "total", "prendas", "pago", "bolsas", "tipo", "fecha", "responsable",
    ]);
    expect(dice(nueva(), null)).toBe("Falta la marca");
    expect(dice(nueva({ marcaId: "m1" }), null)).toBe("Falta quién la vendió");
    expect(dice(nueva())).toBe("Falta el total");
    expect(dice(nueva({ total: "0" }))).toBe("Revisa el total");
    expect(dice(nueva({ total: "384" }))).toBe("Falta cuántas prendas");
    expect(dice(nueva({ total: "384", prendas: "2.5" }))).toBe("Revisa las prendas");
    expect(dice(nueva({ total: "384", prendas: "12" }))).toBe("Falta cómo se pagó");
    expect(dice({ ...LLENA, pagadoPropio: true, pago: { forma: "ahora", pagado: "900", medio: "yape" } })).toBe("Revisa lo pagado");
    expect(dice({ ...LLENA, bolsas: [{ tiendaId: null, sticker: "" }] })).toBe("Falta la tienda");
    expect(dice({ ...LLENA, bolsas: [{ tiendaId: "tru", sticker: "" }] })).toBe("Falta el sticker");
    expect(dice({ ...LLENA, bolsas: [{ tiendaId: "tru", sticker: "A1" }] })).toBe("Revisa el sticker");
    expect(dice({ ...LLENA, bolsas: [{ tiendaId: "tru", sticker: "409" }] })).toBe("Cambia el sticker");
    expect(dice({ ...DOS, bolsas: [{ ...DOS.bolsas[0], prendas: "9" }, { ...DOS.bolsas[1], prendas: "9" }] })).toBe("Las bolsas no suman");
    expect(dice({ ...LLENA, tipo: null })).toBe("Falta qué papel dieron");
    expect(dice({ ...LLENA, fecha: "" })).toBe("Revisa el día");
    expect(dice(LLENA)).toBe("Anotar la compra");
    expect(dice(DOS)).toBe("Anotar la compra");
  });
  it("la foto conviene y no frena; sin papel, ni se pide", () => {
    const foto = (b: BorradorDeCompra) => camposDeLaMesa(b, VERA, USADOS, PERSONA, HOY)[0];
    expect(foto({ ...LLENA, foto: null })).toMatchObject({ requerido: false, sugerido: true, hecho: false });
    expect(foto({ ...LLENA, foto: null, sinFoto: true }).sugerido).toBe(false);
    expect(foto({ ...LLENA, foto: null, tipo: "sin_comprobante" }).sugerido).toBe(false);
  });
  it("«Aún no» se paga y no pide cuánto ni cómo", () => {
    expect(dice({ ...LLENA, pago: { forma: "despues", pagado: "", medio: null } })).toBe("Anotar la compra");
  });
});

describe("los números al lado de lo que se escribe", () => {
  it("cuánto salió cada una y qué queda con el proveedor", () => {
    expect(plano(costoDeCadaUna("384", "12"))).toBe("S/ 32.00 cada una");
    expect(costoDeCadaUna("", "12")).toBeNull();
    const pago = (pagado: string) => ({ forma: "ahora" as const, pagado, medio: "yape" as const });
    expect(loQueQuedaConElProveedor("384", pago("384"), "Julio Mamani")).toEqual({ texto: "Pagado completo a Julio Mamani", mal: false });
    expect(plano(loQueQuedaConElProveedor("384", pago("200"), "Julio Mamani")?.texto)).toBe("El área de Compras le paga S/ 184.00 a Julio Mamani");
    expect(loQueQuedaConElProveedor("384", pago("400"), null)).toEqual({ texto: "Es más que el total del papel", mal: true });
    expect(loQueQuedaConElProveedor("", pago("400"), null)).toBeNull();
  });
  it("las bolsas suman lo mismo que el papel, o dice cuánto suman", () => {
    expect(sumaDeLasBolsas(LLENA)).toBeNull();
    expect(sumaDeLasBolsas(DOS)).toEqual({ cuadra: true, texto: "Suman lo mismo que el papel" });
    expect(sumaDeLasBolsas({ ...DOS, bolsas: [{ ...DOS.bolsas[0], prendas: "9" }, { ...DOS.bolsas[1], prendas: "9" }] })?.texto).toBe("Suman 18 prendas y el papel dice 12");
    expect(plano(sumaDeLasBolsas({ ...DOS, bolsas: [{ ...DOS.bolsas[0], monto: "100" }, { ...DOS.bolsas[1], monto: "100" }] })?.texto)).toBe("Suman S/ 200.00 y el papel dice S/ 384.00");
  });
  it("la plata que queda, en vivo; bajo cero, de su bolsillo", () => {
    const di = (tiene: number, b: BorradorDeCompra | null, tuya = true) => {
      const r = plataEnVivo({ tiene }, b, { tuya, nombre: tuya ? null : "Rosa" } as never);
      return `${plano(r.monto)} ${r.frase}`;
    };
    expect(di(577, null)).toBe("S/ 577.00 te quedan para comprar");
    expect(di(577, LLENA)).toBe("S/ 193.00 te quedarán después de esta compra");
    expect(di(100, LLENA)).toBe("S/ 284.00 pondrías de tu bolsillo");
    expect(di(-20, null)).toBe("S/ 20.00 pusiste de tu bolsillo");
    // Un total negativo no le suma plata: el campo ya dice que hay que revisarlo.
    expect(di(577, { ...LLENA, total: "-5" })).toBe("S/ 577.00 te quedan para comprar");
    expect(di(577, { ...LLENA, pago: { forma: "despues", pagado: "", medio: null } }, false)).toBe("S/ 577.00 le quedan para comprar");
  });
});

describe("lo anotado, a la izquierda", () => {
  const fila = (clave: string, creadoEn: string, faltaMandar: boolean, prendas: number, tipo: "compra" | "gasto" = "compra") =>
    ({ clave, faltaMandar, prendas, tiendas: ["Trujillo"], stickers: [], m: { tipo, creadoEn, fecha: creadoEn.slice(0, 10) } as MovimientoCompradora }) as unknown as FilaMovimiento;
  it("lo que falta mandar va suelto; lo que ya salió, por día y con sus prendas", () => {
    const r = loAnotadoEnLaMesa(
      [fila("a", "2026-12-29T15:00:00Z", true, 14), fila("g", "2026-12-29T15:00:00Z", false, 0, "gasto"), fila("b", "2026-12-28T15:00:00Z", false, 40), fila("c", "2026-12-28T14:00:00Z", false, 22), fila("d", "2026-12-21T14:00:00Z", false, 5)],
      HOY,
    );
    expect(r.porMandar.map((f) => f.clave)).toEqual(["a"]);
    expect(r.yaSalio.map((d) => [d.nombre, d.filas.length, d.prendas])).toEqual([["Ayer", 2, 62], ["Lunes 21", 1, 5]]);
  });
  it("qué dice cada fila", () => {
    expect(detalleEnLaMesa({ tiendas: ["Trujillo"], stickers: [{ texto: "0409", tienda: "Trujillo", salio: false }] })).toBe("Trujillo, 0409");
    expect(detalleEnLaMesa({ tiendas: ["Trujillo", "Arequipa"], stickers: [{ texto: "0407", tienda: "Trujillo", salio: false }, { texto: "0408", tienda: "Arequipa", salio: false }] })).toBe("TRU, ARE, 2 bolsas");
    expect(detalleEnLaMesa({ tiendas: ["Trujillo"], stickers: [] })).toBe("Trujillo");
    expect(detalleEnLaMesa({ tiendas: ["Trujillo", "Arequipa"], stickers: [{ texto: "0407", tienda: "Trujillo", salio: true }, { texto: "0408", tienda: "Arequipa", salio: false }] })).toBe("Arequipa, 0408");
  });
  it("cuándo se anotó", () => {
    expect(cuandoSeAnoto("2026-12-29T15:20:00Z", HOY, "10:20")).toBe("Hoy, martes 29, 10:20");
    expect(cuandoSeAnoto("2026-12-21T15:20:00Z", HOY, "10:20")).toBe("Lunes 21 de diciembre, 10:20");
  });
});
