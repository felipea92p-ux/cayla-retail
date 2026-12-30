import { describe, expect, it } from "vitest";
import { contarPendientes } from "./cola-offline";
import { claveColaVentas, esDeLaColaVentas, guardarVentaEncolada, leerColaVentas, mudarColaVieja, quitarVentaEncolada, type AlmacenVentas } from "./cola-ventas";
import type { VentaEncolada } from "./ventas-offline";

const SEDE = "11111111-1111-4111-8111-111111111111";
const venta = (token: string, extra: Partial<VentaEncolada> = {}): VentaEncolada => ({
  token,
  ubicacionId: SEDE,
  creadoEn: `2026-12-29T18:00:0${token.length % 10}.000Z`,
  items: [{ varianteId: "v1", cantidad: 1 }],
  params: { p_ubicacion_id: SEDE, p_items: [], p_pagos: [], p_token: token, p_tipo_comprobante: "boleta", p_cliente_tipo_doc: "sin_documento" } as unknown as VentaEncolada["params"],
  rechazo: null,
  ...extra,
});

/** Un `localStorage` de mentira. `tope`: cuántas llaves NUEVAS entran antes de «cuota llena». */
function almacen(inicial: Record<string, string> = {}, tope = Infinity): AlmacenVentas & { datos: Map<string, string> } {
  const datos = new Map(Object.entries(inicial));
  let nuevas = 0;
  return {
    datos,
    get length() {
      return datos.size;
    },
    key: (i) => [...datos.keys()][i] ?? null,
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => {
      if (!datos.has(k) && ++nuevas > tope) throw new DOMException("lleno", "QuotaExceededError");
      datos.set(k, v);
    },
    removeItem: (k) => void datos.delete(k),
  };
}

describe("una venta, una llave (ADR-0780)", () => {
  it("dos pestañas que encolan con la MISMA foto vieja de la cola: quedan las dos ventas", () => {
    const s = almacen();
    // Las dos leyeron la cola vacía antes de que la otra escribiera; antes, la segunda escritura borraba la primera.
    expect(leerColaVentas(SEDE, s)).toEqual([]);
    guardarVentaEncolada(venta("a"), s);
    guardarVentaEncolada(venta("bb"), s);
    expect(leerColaVentas(SEDE, s).map((v) => v.token)).toEqual(["a", "bb"]);
  });

  it("sacar una venta no toca las demás, aunque otra haya entrado a mitad de la subida", () => {
    const s = almacen();
    guardarVentaEncolada(venta("a"), s);
    guardarVentaEncolada(venta("bb"), s);
    quitarVentaEncolada(SEDE, "a", s);
    expect(leerColaVentas(SEDE, s).map((v) => v.token)).toEqual(["bb"]);
  });

  it("guardar dos veces el mismo token es UNA venta (reemplaza)", () => {
    const s = almacen();
    guardarVentaEncolada(venta("a"), s);
    guardarVentaEncolada(venta("a", { rechazo: "sin stock" }), s);
    expect(leerColaVentas(SEDE, s)).toHaveLength(1);
    expect(leerColaVentas(SEDE, s)[0]!.rechazo).toBe("sin stock");
  });

  it("se leen de la más vieja a la más nueva y solo las de esta sede", () => {
    const s = almacen();
    guardarVentaEncolada(venta("z", { creadoEn: "2026-12-29T10:00:00.000Z" }), s);
    guardarVentaEncolada(venta("a", { creadoEn: "2026-12-29T11:00:00.000Z" }), s);
    guardarVentaEncolada(venta("o", { ubicacionId: "otra-sede" }), s);
    expect(leerColaVentas(SEDE, s).map((v) => v.token)).toEqual(["z", "a"]);
  });

  it("un texto roto daña una venta, no la cola, y nadie lo borra", () => {
    const s = almacen({ [`${claveColaVentas(SEDE)}:rota`]: "{no es json" });
    guardarVentaEncolada(venta("a"), s);
    expect(leerColaVentas(SEDE, s).map((v) => v.token)).toEqual(["a"]);
    expect(s.datos.get(`${claveColaVentas(SEDE)}:rota`)).toBe("{no es json");
  });

  it("cuota llena: dice que no y lo que ya estaba queda intacto", () => {
    const s = almacen({}, 1);
    expect(guardarVentaEncolada(venta("a"), s)).toBe(true);
    expect(guardarVentaEncolada(venta("bb"), s)).toBe(false);
    expect(leerColaVentas(SEDE, s).map((v) => v.token)).toEqual(["a"]);
  });

  it("sin almacén (servidor, bloqueado) no lanza", () => {
    expect(leerColaVentas(SEDE, null)).toEqual([]);
    expect(guardarVentaEncolada(venta("a"), null)).toBe(false);
    expect(() => (quitarVentaEncolada(SEDE, "a", null), mudarColaVieja(SEDE, null))).not.toThrow();
  });
});

describe("las ventas guardadas con el formato de antes no se pierden", () => {
  const vieja = (...v: VentaEncolada[]) => ({ [claveColaVentas(SEDE)]: JSON.stringify(v) });

  it("se leen aunque todavía no se hayan mudado, y se pueden sacar", () => {
    const s = almacen(vieja(venta("a"), venta("bb")));
    expect(leerColaVentas(SEDE, s).map((v) => v.token)).toEqual(["a", "bb"]);
    quitarVentaEncolada(SEDE, "a", s);
    expect(leerColaVentas(SEDE, s).map((v) => v.token)).toEqual(["bb"]);
  });

  it("al mudarlas, cada una queda en su llave y la lista desaparece", () => {
    const s = almacen(vieja(venta("a"), venta("bb", { rechazo: "caja cerrada" })));
    mudarColaVieja(SEDE, s);
    expect(s.datos.has(claveColaVentas(SEDE))).toBe(false);
    expect(leerColaVentas(SEDE, s).map((v) => [v.token, v.rechazo])).toEqual([["a", null], ["bb", "caja cerrada"]]);
  });

  it("si no entran todas, la lista se queda: ninguna se pierde", () => {
    const s = almacen(vieja(venta("a"), venta("bb")), 1);
    mudarColaVieja(SEDE, s);
    expect(s.datos.has(claveColaVentas(SEDE))).toBe(true);
    expect(leerColaVentas(SEDE, s).map((v) => v.token)).toEqual(["a", "bb"]);
  });

  it("una lista vieja rota se deja donde está", () => {
    const s = almacen({ [claveColaVentas(SEDE)]: "[{" });
    mudarColaVieja(SEDE, s);
    expect(s.datos.get(claveColaVentas(SEDE))).toBe("[{");
  });

  it("lo que ya tenía su llave manda sobre la copia de la lista", () => {
    const s = almacen(vieja(venta("a")));
    guardarVentaEncolada(venta("a", { rechazo: "sin stock" }), s);
    mudarColaVieja(SEDE, s);
    expect(leerColaVentas(SEDE, s)[0]!.rechazo).toBe("sin stock");
  });
});

describe("quién más mira la cola", () => {
  it("un cambio de otra pestaña: la lista vieja, una venta de esta sede o el almacén borrado; nunca otra sede", () => {
    expect(esDeLaColaVentas(SEDE, claveColaVentas(SEDE))).toBe(true);
    expect(esDeLaColaVentas(SEDE, `${claveColaVentas(SEDE)}:a`)).toBe(true);
    expect(esDeLaColaVentas(SEDE, null)).toBe(true);
    expect(esDeLaColaVentas(SEDE, `${claveColaVentas("otra")}:a`)).toBe(false);
    expect(esDeLaColaVentas(SEDE, "cayla:recibir:cola")).toBe(false);
  });

  it("el contador de la cabecera las cuenta, una por llave", () => {
    const s = almacen();
    guardarVentaEncolada(venta("a"), s);
    guardarVentaEncolada(venta("bb", { rechazo: "sin stock" }), s);
    expect(contarPendientes([...s.datos.entries()])).toEqual({ pendientes: 1, rechazadas: 1 });
  });
});
