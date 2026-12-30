import { describe, expect, it } from "vitest";
import { borradorDeCorreccion, correccionParaBase, hayCorreccion, leerCompraPorBolsas, marcaQueTiene, type CompraPorBolsas } from "./corregir-bolsas-reglas";
import { leerCorrecciones, textoDeCambio } from "./corregir-compra-reglas";
import { camposDeLaMesa, plataEnVivo, verboDeAnotar, type BorradorDeCompra } from "./mis-compras-mesa-reglas";

const HOY = "2026-12-29";
const bolsa = (id: string, tienda: string, sticker: number, prendas: number, monto: number, envio: string | null = null, envio_estado: string | null = null) => ({
  id,
  tienda_id: tienda.toLowerCase(),
  tienda: `Tienda ${tienda}`,
  sticker,
  prendas,
  monto,
  marca: "Vera",
  envio,
  envio_estado,
});
const cruda = (bolsas: unknown[] = [bolsa("b1", "Trujillo", 412, 24, 360)], papel: Record<string, unknown> = {}) => ({
  se_puede: true,
  motivo: null,
  huella: "h1",
  papel: { id: "c1", proveedor_id: "p1", proveedor: "Sirena SAC", marca_id: "m1", tipo: "boleta", monto: 360, pagado: 360, medio_pago: "yape", fecha: "2026-12-28", con_foto: true, ...papel },
  bolsas,
});
const leer = (...a: Parameters<typeof cruda>): CompraPorBolsas => {
  const c = leerCompraPorBolsas(cruda(...a));
  if (!c) throw new Error("no se leyó");
  return c;
};
const DOS = [bolsa("b1", "Trujillo", 412, 20, 400, "ENV-000118", "en_camino"), bolsa("b2", "Lima", 413, 10, 200)];
const una = leer();
const dos = leer(DOS, { monto: 600, pagado: 300 });
const cambia = (c: CompraPorBolsas, cambio: Partial<BorradorDeCompra>): BorradorDeCompra => ({ ...borradorDeCorreccion(c), ...cambio });

describe("leer la compra para corregirla", () => {
  it("trae el papel, sus bolsas y lo que ya se movió", () => {
    expect(una).toMatchObject({ id: "c1", huella: "h1", sePuede: true, marcaId: "m1", marca: "Vera", conFoto: true, medioPago: "yape" });
    expect(leer([bolsa("b1", "Trujillo", 412, 24, 360, "ENV-000118", "abierto")]).bolsas[0]).toMatchObject({ tiendaId: "trujillo", envio: "ENV-000118", abierta: true });
    expect(dos.bolsas.map((b) => b.abierta)).toEqual([false, false]);
  });
  it("una lectura a medias no se corrige: borraría lo que falta", () => {
    expect(leerCompraPorBolsas(null)).toBeNull();
    expect(leerCompraPorBolsas(cruda([]))).toBeNull();
    expect(leerCompraPorBolsas({ ...cruda(), huella: null })).toBeNull();
    expect(leerCompraPorBolsas(cruda([bolsa("b1", "Trujillo", 412, 24, 360), { id: "b2" }]))).toBeNull();
    expect(leerCompraPorBolsas(cruda([{ ...bolsa("b1", "Trujillo", 412, 24, 360), tienda_id: null }]))).toBeNull();
    expect(leerCompraPorBolsas(cruda(undefined, { tipo: "otro" }))).toBeNull();
  });
});

describe("el formulario, ya lleno", () => {
  it("con una bolsa, todo va ahí; con varias, cada una con lo suyo y la que salió, fija", () => {
    expect(borradorDeCorreccion(una)).toMatchObject({ id: "c1", total: "360.00", prendas: "24", yaConFoto: true, pagadoPropio: false, fecha: "2026-12-28", bolsas: [{ tiendaId: "trujillo", sticker: "0412", id: "b1" }] });
    expect(borradorDeCorreccion(dos).bolsas).toEqual([
      { tiendaId: "trujillo", sticker: "0412", prendas: "20", monto: "400.00", id: "b1", salio: true },
      { tiendaId: "lima", sticker: "0413", prendas: "10", monto: "200.00", id: "b2" },
    ]);
  });
  it("lo que dejó sin pagar vuelve como «Aún no»; lo que pagó a medias no sigue al total", () => {
    expect(borradorDeCorreccion(leer(undefined, { pagado: 0, medio_pago: null })).pago).toEqual({ forma: "despues", pagado: "", medio: null });
    expect(borradorDeCorreccion(dos)).toMatchObject({ pagadoPropio: true, pago: { forma: "ahora", pagado: "300.00", medio: "yape" } });
  });
  it("está completo desde que se abre: el botón dice lo que hace", () => {
    const campos = camposDeLaMesa(borradorDeCorreccion(dos), marcaQueTiene(dos), new Map(), { esPersona: true, listo: true, motivo: null }, HOY);
    expect(verboDeAnotar(campos, "Guardar los cambios")).toBe("Guardar los cambios");
    expect(campos.find((c) => c.id === "foto")).toMatchObject({ hecho: true });
  });
  it("anotada sin marca, se nombra por quién la vendió", () => {
    expect(marcaQueTiene(leer([{ ...bolsa("b1", "Trujillo", 412, 24, 360), marca: null }], { marca_id: null }))).toMatchObject({ id: null, nombre: "Sirena" });
  });
});

describe("si algo cambió", () => {
  it("recién abierta, nada; lo mismo escrito de otra forma, tampoco", () => {
    expect(hayCorreccion(una, borradorDeCorreccion(una), HOY)).toBe(false);
    expect(hayCorreccion(dos, borradorDeCorreccion(dos), HOY)).toBe(false);
    expect(hayCorreccion(una, cambia(una, { total: "360", bolsas: [{ tiendaId: "trujillo", sticker: "412", id: "b1" }] }), HOY)).toBe(false);
  });
  it("cada dato cuenta, también la foto y el día", () => {
    const cambios: Partial<BorradorDeCompra>[] = [{ total: "380" }, { prendas: "12" }, { tipo: "factura" }, { fecha: null }, { foto: {} }, { proveedorId: "p2" }, { pago: { forma: "despues", pagado: "", medio: null } }];
    for (const c of cambios) expect(hayCorreccion(una, cambia(una, c), HOY)).toBe(true);
  });
});

describe("lo que va a la base", () => {
  it("la compra como debe quedar, con cada bolsa por su identificador", () => {
    expect(correccionParaBase(una, cambia(una, { total: "380", prendas: "12" }), marcaQueTiene(una), HOY)).toEqual({
      p_papel_id: "c1",
      p_huella: "h1",
      p_proveedor_id: "p1",
      p_marca_id: "m1",
      p_tipo: "boleta",
      p_monto: 380,
      p_pagado: 380,
      p_medio: "yape",
      p_bolsas: [{ id: "b1", destino_id: "trujillo", prendas: 12, monto: 380, sticker: 412 }],
    });
  });
  it("el día viaja solo si cambió, también cuando pasa a ser hoy", () => {
    expect(correccionParaBase(una, borradorDeCorreccion(una), marcaQueTiene(una), HOY)).not.toHaveProperty("p_fecha");
    expect(correccionParaBase(una, cambia(una, { fecha: HOY }), marcaQueTiene(una), HOY)).toMatchObject({ p_fecha: HOY });
  });
  it("una bolsa nueva va sin identificador; la que se quitó y volvió, con el suyo", () => {
    const con = (bolsas: BorradorDeCompra["bolsas"]) => correccionParaBase(dos, cambia(dos, { bolsas }), marcaQueTiene(dos), HOY).p_bolsas;
    const [tru] = borradorDeCorreccion(dos).bolsas;
    expect(con([tru, { tiendaId: "arequipa", sticker: "0500" }])).toEqual([
      { id: "b1", destino_id: "trujillo", prendas: 20, monto: 400, sticker: 412 },
      { destino_id: "arequipa", prendas: 10, monto: 200, sticker: 500 },
    ]);
    expect(con([tru, { tiendaId: "lima", sticker: "0413" }])[1]).toMatchObject({ id: "b2" });
  });
  it("una bolsa que cambió de tienda sigue siendo ella, aunque otra ocupe su lugar", () => {
    const p = correccionParaBase(una, cambia(una, { bolsas: [{ tiendaId: "lima", sticker: "0412", id: "b1" }, { tiendaId: "trujillo", sticker: "0413" }] }), marcaQueTiene(una), HOY);
    expect(p.p_bolsas.map((b) => ("id" in b ? b.id : null))).toEqual(["b1", null]);
  });
});

describe("la plata, mientras se corrige", () => {
  const voz = { tuya: true, nombre: "" } as Parameters<typeof plataEnVivo>[2];
  it("solo cuenta la diferencia con lo que ya había pagado", () => {
    expect(plataEnVivo({ tiene: 1000 }, borradorDeCorreccion(una), voz, 360)).toMatchObject({ queda: 1000, frase: "te quedan para comprar" });
    expect(plataEnVivo({ tiene: 1000 }, cambia(una, { total: "380" }), voz, 360)).toMatchObject({ queda: 980, frase: "te quedarán después de esta compra" });
    expect(plataEnVivo({ tiene: 1000 }, cambia(una, { pago: { forma: "despues", pagado: "", medio: null } }), voz, 360)).toMatchObject({ queda: 1360 });
    // Mientras lo pagado no se lee, no se inventa que devolvieron la plata.
    expect(plataEnVivo({ tiene: 1000 }, cambia(una, { total: "" }), voz, 360)).toMatchObject({ queda: 1000 });
  });
});

describe("el rastro de una compra por bolsa", () => {
  const plano = (t: string) => t.replaceAll("\u00a0", " ");
  const dichos = (cambios: Record<string, unknown>[]) =>
    leerCorrecciones([{ lote: "l1", cuando: "2026-12-29T15:00:00Z", quien: "Sandra", cambios: cambios.map((c) => ({ prenda: null, antes: null, despues: null, ...c })) }])[0].cambios.map((c) => plano(textoDeCambio(c)));
  it("primero el papel y después cada bolsa, en palabras", () => {
    expect(
      dichos([
        { campo: "prendas", bolsa: "Tienda Trujillo", antes: "24", despues: "12" },
        { campo: "bolsa_agregada", bolsa: "Tienda Lima", despues: "1" },
        { campo: "fecha", antes: "2026-12-29", despues: "2026-12-28" },
        { campo: "tipo", antes: "boleta", despues: "sin_comprobante" },
        { campo: "monto", antes: "360.00", despues: "380.00" },
        { campo: "foto", antes: "si", despues: "si" },
      ]),
    ).toEqual([
      "lo que dice el papel: S/ 360.00 → S/ 380.00",
      "qué papel dieron: Boleta → Sin papel",
      "el día: 29/12 → 28/12",
      "la foto del papel: se cambió por otra",
      "Bolsa de Lima: se agregó, con 1 prenda",
      "Bolsa de Trujillo, prendas: 24 → 12",
    ]);
  });
  it("la tienda, su parte del papel, una quitada y la primera foto", () => {
    expect(
      dichos([
        { campo: "tienda", bolsa: "Tienda Lima", antes: "Tienda Trujillo", despues: "Tienda Lima" },
        { campo: "monto", bolsa: "Tienda Lima", antes: "360.00", despues: "210.00" },
        { campo: "bolsa_quitada", bolsa: "Tienda Trujillo", antes: "10" },
        { campo: "foto", despues: "si" },
      ]),
    ).toEqual(["la foto del papel: se agregó", "Bolsa de Lima, tienda: Trujillo → Lima", "Bolsa de Lima, su parte del papel: S/ 360.00 → S/ 210.00", "Bolsa de Trujillo: se quitó, tenía 10 prendas"]);
  });
});
