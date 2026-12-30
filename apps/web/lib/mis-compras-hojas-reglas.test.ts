import { describe, expect, it } from "vitest";
import type { CuentaOpcion } from "./fondos-reglas";
import { historialDeLaCompradora, leerMiPlata, movimientosDeLaCompradora, type MiPlata } from "./mi-plata-reglas";
import {
  avisoDelEnvio,
  camposCierre,
  cuadernoDelCierre,
  cuandoFue,
  deLaRonda,
  enviosDeLaRondaDichos,
  etiquetasDeLaTienda,
  faltaPagarDeLaRonda,
  loQueLlevaElEnvio,
  pasosDelEnvio,
  resumenDelEnvio,
  tiendasPorMandar,
  tituloDeLoQueSalio,
  verboDeCierre,
  verboDeGasto,
  verboDeMandar,
  verboDePlata,
} from "./mis-compras-hojas-reglas";
import { vozDe } from "./mis-compras-portada-reglas";
import type { EnvioMio } from "./mis-envios-reglas";

const HOY = "2026-12-29";
const MIA = vozDe(null);
const SUYA = vozDe({ nombre: "Rosa Quispe" });
const plano = (t: string | null) => t?.replace(/\u00a0/g, " ") ?? null;

const bolsa = (sticker: number, tienda: string, prendas: number, envio: string | null = null, marca: string | null = "Volga") => ({ id: `b${sticker}`, tienda, sticker, prendas, monto: 100, marca, envio });
const compra = (id: string, mas: Record<string, unknown> = {}) => ({
  id, proveedor: "Temu SAC", tipo: "nota_venta", monto: 500, pagado: 500, estado: "por_completar", fecha: HOY, creado_en: "2026-12-29T14:00:00Z", ronda_id: "r1", ronda: "RC-000011", prendas: 0, tiendas: [], por_mandar: [], bolsas: [], ...mas,
});
const leer = (mas: Record<string, unknown> = {}): MiPlata =>
  leerMiPlata({
    persona: true, saldo: 577, por_confirmar: 0, compras_por_completar: 0, gastos_por_completar: 0, anotada: [], compras: [], gastos: [], hoy: { fecha: HOY },
    ronda: { abierta: { id: "r1", texto: "RC-000011", abierta_en: "2026-12-28T13:00:00Z", compras: 0, prendas: 0, dieron: 3000, compraste: 2468, gastaste: 35, ...(mas.abierta as object) }, ultima_cerrada: null },
    ...mas,
  })!;

const envio = (mas: Partial<EnvioMio> = {}): EnvioMio => ({
  id: "e1", numero: "ENV-000120", estado: "en_camino", destinoId: "t", destino: "Tienda Trujillo", fardos: 1, salioEn: "2026-12-29T14:48:00Z", abiertoEn: null, cerradoEn: null, cerradoPor: null,
  anuladoEn: null, motivoAnulacion: null, prendas: 24, contadas: 0, faltaron: 0, sobraron: 0, lineas: [], papelIds: [], rondaId: "r1", ronda: "RC-000011", rondaCerradaEn: null, ...mas,
}) as EnvioMio;

describe("mandar a las tiendas", () => {
  const por = [
    { tiendaId: "t1", tienda: "Tienda Trujillo", unidades: 34, prendas: [1, 2, 3].map((n) => ({ papelId: `c${n}`, proveedor: "Temu SAC", nombre: `Bolsa 041${n}`, cantidad: 10, sticker: `041${n}` })) },
    { tiendaId: "t2", tienda: "Tienda Lima", unidades: 8, prendas: [{ papelId: "c1", proveedor: "Temu SAC", nombre: "Blusa", cantidad: 5 }, { papelId: "c2", proveedor: "Temu SAC", nombre: "Jean", cantidad: 3 }] },
    { tiendaId: "t3", tienda: "Tienda Arequipa", unidades: 0, prendas: [] },
  ];

  it("una tarjeta por tienda que espera: en bolsas si las tiene, si no en compras; la que no espera nada no sale", () => {
    expect(tiendasPorMandar(por).map((t) => [t.tienda, t.lleva])).toEqual([["Trujillo", "34 prendas en 3 bolsas"], ["Lima", "8 prendas de 2 compras"]]);
  });

  it("hasta seis etiquetas se ven todas; con más, cinco y cuántas quedan", () => {
    expect(etiquetasDeLaTienda([1, 2, 3, 4, 5, 6])).toEqual({ ver: [1, 2, 3, 4, 5, 6], mas: 0 });
    expect(etiquetasDeLaTienda([1, 2, 3, 4, 5, 6, 7])).toEqual({ ver: [1, 2, 3, 4, 5], mas: 2 });
  });

  it("el botón dice cuántas prendas salen, y sin ninguna tienda, qué falta", () => {
    expect(verboDeMandar([{ unidades: 34 }, { unidades: 8 }])).toBe("Mandar 42 prendas");
    expect(verboDeMandar([{ unidades: 1 }])).toBe("Mandar 1 prenda");
    expect(verboDeMandar([])).toBe("Elige una tienda");
  });

  it("lo que salió: a dónde, y dónde se escribe su código", () => {
    expect(tituloDeLoQueSalio([{ destino: "Tienda Lima", fardos: 1 }])).toEqual({ titulo: "Salió a Lima", bajada: "Escribe este código en el fardo" });
    expect(tituloDeLoQueSalio([{ destino: "Tienda Lima", fardos: 2 }]).bajada).toBe("Escribe este código en cada fardo");
    expect(tituloDeLoQueSalio([{ destino: "Tienda Lima", fardos: 1 }, { destino: "Tienda Trujillo", fardos: 1 }]).titulo).toBe("Salieron 2 envíos");
  });
});

describe("un envío", () => {
  it("cuándo fue, en hora de Lima", () => {
    expect(cuandoFue("2026-12-29T14:48:00Z", HOY)).toBe("Hoy, 09:48");
    // 03:00 UTC del 29 es la noche del 28 en Lima.
    expect(cuandoFue("2026-12-29T03:00:00Z", HOY)).toBe("Ayer, 22:00");
    expect(cuandoFue(null, HOY)).toBe("");
  });

  it("la bajada dice cuánto y de qué ronda; sin ronda, no la inventa", () => {
    expect(resumenDelEnvio(envio())).toBe("24 prendas en 1 fardo, ronda RC-000011");
    expect(resumenDelEnvio(envio({ ronda: null, fardos: 2 }))).toBe("24 prendas en 2 fardos");
  });

  it("los pasos: lo que todavía no pasa se dice como tal", () => {
    const hechos = (e: EnvioMio) => pasosDelEnvio(e, HOY).map((p) => [p.titulo, p.hecho]);
    expect(hechos(envio())).toEqual([["Salió", true], ["La tienda lo cuenta", false], ["Recibido", false]]);
    expect(hechos(envio({ estado: "abierto", contadas: 6 }))).toEqual([["Salió", true], ["La tienda lo está contando", true], ["Recibido", false]]);
    expect(hechos(envio({ estado: "cerrado", contadas: 24 }))).toEqual([["Salió", true], ["La tienda lo contó", true], ["Recibido", true]]);
    expect(hechos(envio({ estado: "anulado" }))).toEqual([["Salió", true], ["Anulado", true], ["Lo que llevaba", true]]);
    expect(pasosDelEnvio(envio(), HOY, "Felipe")[0].detalle).toBe("Hoy, 09:48, lo anotó Felipe");
  });

  it("avisa solo lo que pide algo: días sin abrir, o que la tienda contó otra cantidad", () => {
    expect(avisoDelEnvio(envio(), HOY)).toBeNull();
    expect(avisoDelEnvio(envio({ salioEn: "2026-12-23T14:00:00Z" }), HOY)).toEqual({ titulo: "Salió hace 6 días y nadie lo abrió", texto: "Avísale a Trujillo el código: lo busca en Recibir." });
    expect(avisoDelEnvio(envio({ estado: "cerrado", contadas: 23, faltaron: 1 }), HOY)).toEqual({ titulo: "La tienda contó 23 de 24", texto: "Faltó 1. El área de Compras lo revisa con el proveedor." });
    expect(avisoDelEnvio(envio({ estado: "cerrado", contadas: 24, faltaron: 2, sobraron: 2 }), HOY)?.texto).toBe("Faltaron 2 y llegaron 2 de más. El área de Compras lo revisa con el proveedor.");
    expect(avisoDelEnvio(envio({ estado: "cerrado", contadas: 24 }), HOY)).toBeNull();
  });

  it("lo que lleva: cada bolsa con su sticker, su marca y quién la vendió; una prenda suelta, con su nombre", () => {
    const compras = leer({ compras: [compra("c1", { bolsas: [bolsa(420, "Tienda Trujillo", 12, "ENV-000120")] })] }).compras;
    const lleva = loQueLlevaElEnvio(envio({ lineas: [{ nombre: "Bolsa 0420", cantidad: 12 }, { nombre: "Bolsa 0999", cantidad: 5 }, { nombre: "Blusa Emma", cantidad: 7 }] as EnvioMio["lineas"] }), compras);
    expect(lleva.map((l) => [l.sticker, l.titulo, l.detalle, l.cantidad])).toEqual([
      ["0420", "Volga", "Temu", 12],
      // De una compra que ya no llegó: conserva su número.
      ["0999", "Bolsa 0999", null, 5],
      [null, "Blusa Emma", null, 7],
    ]);
  });
});

describe("cerrar la ronda", () => {
  it("el cuaderno siempre cierra: lo que tenía, entró y salió da lo que queda", () => {
    const c = cuadernoDelCierre(leer({ abierta: { compras: 3 } }), MIA);
    expect(c.renglones.map((r) => [r.rotulo, r.detalle, r.monto])).toEqual([
      ["Tenías al abrirla", null, "80.00"],
      ["Te dieron", null, "+3,000.00"],
      ["Pagaste", "3 compras", "−2,468.00"],
      ["Otros gastos", null, "−35.00"],
    ]);
    expect([c.total.rotulo, plano(c.total.monto)]).toEqual(["Te queda", "S/ 577.00"]);
  });

  it("sin plata de antes no hay renglón de antes; en negativo dice que puso de su bolsillo, sin signo", () => {
    const c = cuadernoDelCierre(leer({ saldo: -40, abierta: { dieron: 100, compraste: 140, gastaste: 0 } }), SUYA);
    expect(c.renglones.map((r) => [r.rotulo, r.monto])).toEqual([
      ["Le dieron", "+100.00"],
      ["Pagó", "−140.00"],
      ["Otros gastos", "0.00"],
    ]);
    expect([c.total.rotulo, plano(c.total.monto)]).toEqual(["Puso de su bolsillo", "S/ 40.00"]);
  });

  it("lo que falta pagar a proveedores, solo si llegaron todas las compras de la ronda", () => {
    const compras = [compra("c1", { monto: 500, pagado: 300 }), compra("c2", { monto: 80, pagado: 0 })];
    expect(plano(faltaPagarDeLaRonda(leer({ compras, abierta: { compras: 2 } }), MIA))).toBe("Falta pagar S/ 280.00 a proveedores. Los paga el área de Compras, no salen de tu plata.");
    expect(faltaPagarDeLaRonda(leer({ compras, abierta: { compras: 5 } }), MIA)).toBeNull();
    expect(faltaPagarDeLaRonda(leer({ compras: [compra("c1")], abierta: { compras: 1 } }), MIA)).toBeNull();
  });

  it("los envíos de la ronda, por tienda; los anulados no cuentan", () => {
    expect(enviosDeLaRondaDichos([])).toBeNull();
    expect(enviosDeLaRondaDichos([envio()])).toBe("En esta ronda salió un envío a Trujillo.");
    expect(enviosDeLaRondaDichos([envio(), envio(), envio({ estado: "anulado" })])).toBe("En esta ronda salieron 2 envíos a Trujillo.");
    expect(enviosDeLaRondaDichos([envio(), envio(), envio({ destino: "Tienda Lima" })])).toBe("En esta ronda salieron 3 envíos: 2 a Trujillo y 1 a Lima.");
  });

  it("solo hay algo que elegir si queda plata y ya no falta mandar nada", () => {
    const cuentas = [{ id: "bcp", nombre: "BCP", tipo: "banco" }] as CuentaOpcion[];
    const v = { decision: null, cuentaId: null };
    expect(camposCierre(v, leer(), cuentas).map((c) => c.id)).toEqual(["decision"]);
    expect(camposCierre(v, leer({ saldo: 0 }), cuentas)).toEqual([]);
    expect(camposCierre(v, { tiene: 10, porMandar: [{ tiendaId: "t", tienda: "Lima", unidades: 1, prendas: [] }] }, cuentas)).toEqual([]);
    const verbo = (decision: "se_queda" | "devuelve" | null, cuentaId: string | null, c = cuentas) => verboDeCierre(camposCierre({ decision, cuentaId }, leer(), c));
    expect([verbo(null, null), verbo("devuelve", null), verbo("devuelve", "bcp"), verbo("se_queda", null)]).toEqual(["Elige una de las dos", "Falta la cuenta", "Cerrar la ronda", "Cerrar la ronda"]);
    // Sin cuentas que elegir no se frena.
    expect(verbo("devuelve", null, [])).toBe("Cerrar la ronda");
  });

  it("una ronda cerrada: lo que pagó en compras y en otros gastos", () => {
    const p = leer({
      ronda: { abierta: null, ultima_cerrada: null, cerradas: [] },
      compras: [compra("c1", { ronda_id: "r0", ronda: "RC-000010", pagado: 300 }), compra("c2", { ronda_id: "r0", ronda: "RC-000010", pagado: 120.5 })],
      gastos: [{ id: "g", concepto: "taxi", monto: 12, estado: "por_completar", fecha: "2026-12-20", creado_en: "2026-12-20T10:00:00Z", con_foto: false, ronda_id: "r0", ronda: "RC-000010" }],
    });
    const [ronda] = historialDeLaCompradora([...movimientosDeLaCompradora(p).actuales, ...movimientosDeLaCompradora(p).antes], []);
    expect(ronda.tipo === "ronda" && deLaRonda(ronda).renglones.map((r) => [r.rotulo, r.detalle, r.monto])).toEqual([["Compras", "2 compras", "−420.50"], ["Otros gastos", "1 gasto", "−12.00"]]);
  });
});

describe("el botón negro dice lo primero que falta", () => {
  const campo = (id: string, hecho: boolean, requerido = true) => ({ id, nombre: id, requerido, hecho, pendiente: `Falta ${id}.` });

  it("la plata: cómo, cuánto, de dónde y el día; un monto escrito que no sirve se revisa", () => {
    expect(verboDePlata([campo("medio", false), campo("monto", false)], "", "Anotar")).toBe("Falta cómo se dio");
    expect(verboDePlata([campo("medio", true), campo("monto", false)], "", "Anotar")).toBe("Falta cuánto");
    expect(verboDePlata([campo("medio", true), campo("monto", false)], "0", "Anotar")).toBe("Revisa el monto");
    expect(verboDePlata([campo("monto", true), campo("banco", false)], "10", "Anotar")).toBe("Falta de qué banco salió");
    expect(verboDePlata([campo("monto", true), campo("dia", false)], "10", "Anotar")).toBe("Revisa el día");
    // Lo que no frena no cambia el botón.
    expect(verboDePlata([campo("monto", true), campo("foto", false, false)], "10", "Anotar S/ 10.00")).toBe("Anotar S/ 10.00");
  });

  it("el gasto: en qué, qué fue, cuánto y el RUC que no cuadra", () => {
    expect(verboDeGasto([campo("concepto", false)], "", "Anotar")).toBe("Elige en qué fue el gasto");
    expect(verboDeGasto([campo("concepto", true), campo("nota", false)], "", "Anotar")).toBe("Escribe qué fue");
    expect(verboDeGasto([campo("monto", true), campo("ruc", false)], "5", "Anotar")).toBe("Revisa el RUC");
  });
});
