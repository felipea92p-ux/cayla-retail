import { describe, expect, it } from "vitest";
import { ID_CARGO_ESPECIAL } from "./cargo-especial";
import {
  argumentosDelDescarte,
  carritoPasaElUmbral,
  conStockComprometidoDescontado,
  firmaDeVentaEncolada,
  llevaCanje,
  pasaElUmbralDeSobra,
  stockComprometido,
  totalEfectivoEncolado,
  ventasSubidasEntre,
  ventaTrasFallo,
  type VentaEncolada,
} from "./ventas-offline";
import { clasificarFalloDeSubida } from "./error-escritura";

// La aritmética de la cola offline: cuánto compromete, si el overlay se aplica bien
// sobre el stock que llega del servidor, y el umbral de "al menos 1 de sobra" (ADR-0013
// §C) que decide si una venta se puede encolar sin red.

function venta(parcial: Partial<VentaEncolada> & { items: VentaEncolada["items"] }): VentaEncolada {
  return {
    token: crypto.randomUUID(),
    ubicacionId: "sede-1",
    creadoEn: new Date().toISOString(),
    rechazo: null,
    params: {
      p_ubicacion_id: "sede-1",
      p_items: [],
      p_pagos: [],
      p_token: "t",
      p_tipo_comprobante: "boleta",
      p_cliente_tipo_doc: "sin_documento",
    },
    ...parcial,
  };
}

describe("stockComprometido", () => {
  it("suma la cantidad de una sola venta encolada", () => {
    const cola = [venta({ items: [{ varianteId: "v1", cantidad: 2 }] })];
    expect(stockComprometido(cola)).toEqual(new Map([["v1", 2]]));
  });
  it("suma entre DOS ventas de la misma variante, no se pisan", () => {
    const cola = [venta({ items: [{ varianteId: "v1", cantidad: 2 }] }), venta({ items: [{ varianteId: "v1", cantidad: 1 }] })];
    expect(stockComprometido(cola).get("v1")).toBe(3);
  });
  it("el Monto manual (ID_CARGO_ESPECIAL) nunca compromete stock", () => {
    const cola = [venta({ items: [{ varianteId: ID_CARGO_ESPECIAL, cantidad: 1 }] })];
    expect(stockComprometido(cola).size).toBe(0);
  });
  it("cola vacía no compromete nada", () => {
    expect(stockComprometido([]).size).toBe(0);
  });
  it("una venta RECHAZADA no compromete stock — el servidor la revirtió entera, no existe", () => {
    const cola = [venta({ items: [{ varianteId: "v1", cantidad: 2 }], rechazo: "Esta caja ya está cerrada" })];
    expect(stockComprometido(cola).size).toBe(0);
  });
});

describe("conStockComprometidoDescontado", () => {
  const variantes = [
    { varianteId: "v1", stockAqui: 5 },
    { varianteId: "v2", stockAqui: 3 },
  ];
  it("descuenta lo comprometido de la variante que corresponde", () => {
    const cola = [venta({ items: [{ varianteId: "v1", cantidad: 2 }] })];
    const resultado = conStockComprometidoDescontado(variantes, cola);
    expect(resultado.find((v) => v.varianteId === "v1")?.stockAqui).toBe(3);
    expect(resultado.find((v) => v.varianteId === "v2")?.stockAqui).toBe(3);
  });
  it("nunca deja stockAqui negativo aunque la cola comprometa más de lo que hay", () => {
    const cola = [venta({ items: [{ varianteId: "v1", cantidad: 99 }] })];
    expect(conStockComprometidoDescontado(variantes, cola).find((v) => v.varianteId === "v1")?.stockAqui).toBe(0);
  });
  it("cola vacía devuelve las variantes tal cual (mismo array, sin copiar de más)", () => {
    expect(conStockComprometidoDescontado(variantes, [])).toBe(variantes);
  });
});

describe("pasaElUmbralDeSobra — ADR-0013 §C: al menos 1 de sobra", () => {
  it("pasa cuando sobra exactamente 1", () => {
    expect(pasaElUmbralDeSobra(5, 4)).toBe(true);
  });
  it("no pasa cuando se lleva la última unidad", () => {
    expect(pasaElUmbralDeSobra(5, 5)).toBe(false);
  });
  it("no pasa si ya no hay stock", () => {
    expect(pasaElUmbralDeSobra(0, 1)).toBe(false);
  });
});

describe("carritoPasaElUmbral", () => {
  it("todo el carrito pasa si cada variante deja de sobra", () => {
    const mapa = new Map([
      ["v1", 5],
      ["v2", 3],
    ]);
    expect(carritoPasaElUmbral([{ varianteId: "v1", cantidad: 2 }, { varianteId: "v2", cantidad: 1 }], mapa)).toBe(true);
  });
  it("todo o nada: una sola línea sin sobra bloquea el carrito entero", () => {
    const mapa = new Map([
      ["v1", 5],
      ["v2", 3],
    ]);
    expect(carritoPasaElUmbral([{ varianteId: "v1", cantidad: 2 }, { varianteId: "v2", cantidad: 3 }], mapa)).toBe(false);
  });
  it("agrupa dos líneas de la MISMA variante antes de juzgar el umbral", () => {
    const mapa = new Map([["v1", 5]]);
    // 2 + 2 = 4, sobra 1: pasa. Si no agrupara (juzgara cada línea contra el bruto), pasaría igual pero por la razón equivocada.
    expect(carritoPasaElUmbral([{ varianteId: "v1", cantidad: 2 }, { varianteId: "v1", cantidad: 2 }], mapa)).toBe(true);
    expect(carritoPasaElUmbral([{ varianteId: "v1", cantidad: 3 }, { varianteId: "v1", cantidad: 2 }], mapa)).toBe(false);
  });
  it("el Monto manual nunca bloquea, aunque no esté en el mapa de stock", () => {
    expect(carritoPasaElUmbral([{ varianteId: ID_CARGO_ESPECIAL, cantidad: 500 }], new Map())).toBe(true);
  });
  it("una variante ausente del mapa cuenta como 0 de stock", () => {
    expect(carritoPasaElUmbral([{ varianteId: "fantasma", cantidad: 1 }], new Map())).toBe(false);
  });
});

describe("totalEfectivoEncolado", () => {
  it("suma solo los pagos en efectivo, no otros medios", () => {
    const cola = [
      venta({
        items: [],
        params: {
          p_ubicacion_id: "sede-1",
          p_items: [],
          p_pagos: [
            { metodo: "efectivo", monto: 30 },
            { metodo: "yape", monto: 20 },
          ],
          p_token: "t",
          p_tipo_comprobante: "boleta",
          p_cliente_tipo_doc: "sin_documento",
        },
      }),
    ];
    expect(totalEfectivoEncolado(cola)).toBe(30);
  });
  it("una venta rechazada (no es plata en camino) no se cuenta", () => {
    const cola = [
      venta({
        items: [],
        rechazo: "Esta caja ya está cerrada",
        params: {
          p_ubicacion_id: "sede-1",
          p_items: [],
          p_pagos: [{ metodo: "efectivo", monto: 50 }],
          p_token: "t",
          p_tipo_comprobante: "boleta",
          p_cliente_tipo_doc: "sin_documento",
        },
      }),
    ];
    expect(totalEfectivoEncolado(cola)).toBe(0);
  });
  it("cola vacía suma 0", () => {
    expect(totalEfectivoEncolado([])).toBe(0);
  });
});

describe("firmaDeVentaEncolada — el responsable viaja con la venta sin conexión (ADR-0161/0162)", () => {
  it("sube con el responsable elegido, la tienda de la venta y la HORA DE LA VENTA (x-momento), no la de subida", () => {
    const v = venta({ items: [], creadoEn: "2026-09-22T15:30:00.000Z" });
    v.params.p_asesora_id = "p-ana";
    expect(firmaDeVentaEncolada(v)).toEqual({ responsableId: "p-ana", ubicacionId: "sede-1", momento: "2026-09-22T15:30:00.000Z" });
  });

  it("una venta encolada antes del combo (sin responsable) sube sin firma, como antes", () => {
    expect(firmaDeVentaEncolada(venta({ items: [] }))).toBeNull();
  });
});

// ADR-0288 D-5: una venta con el canje del cumpleaños no se encola nunca. Basta cualquiera de las dos señales.
describe("llevaCanje: la venta con un cupón del Club no va a la cola", () => {
  const item = { variante_id: "v1", cantidad: 1, precio_unitario: 79.9, descuento_unitario: 0 };
  it("sin cupón, se puede encolar como siempre", () => {
    expect(llevaCanje({ p_items: [item] })).toBe(false);
    expect(llevaCanje({ p_items: [item], p_codigo_descuento: undefined })).toBe(false);
    expect(llevaCanje({ p_items: [{ ...item, descuento_club_unitario: 0 }] })).toBe(false);
  });
  it("con el código o con la parte del club en un ítem, no: otra caja podría gastarlo a la vez", () => {
    expect(llevaCanje({ p_items: [item], p_codigo_descuento: "CAY-4K7P-9H2M" })).toBe(true);
    expect(llevaCanje({ p_items: [{ ...item, descuento_unitario: 7.99, descuento_club_unitario: 7.99 }] })).toBe(true);
  });
});

// Una pasada de subida, reducida a lo que decide el destino de cada venta (la lógica de `PuntoDeVenta.tsx`): el error
// que devolvió la base y el estado HTTP → qué queda en la cola. «Pendiente» = sigue con `rechazo: null` y se repite.
function resultadoDeSubida(v: VentaEncolada, error: { message: string; code?: string | null }, status: number | null): VentaEncolada {
  return ventaTrasFallo(v, clasificarFalloDeSubida(error, status), "motivo traducido") ?? v;
}

describe("ventaTrasFallo — un error pasajero del servidor no marca la venta como rechazada", () => {
  const v = venta({ items: [{ varianteId: "v1", cantidad: 1 }] });

  it("un 504 sin código deja la venta «en cola» (rechazo null) y la pasada siguiente la repite", () => {
    const tras = resultadoDeSubida(v, { message: "upstream request timeout" }, 504);
    expect(tras.rechazo).toBeNull();
    // Sigue siendo lo que la próxima pasada reintenta (`rechazo === null`), con el MISMO token y el MISMO payload.
    expect(tras.token).toBe(v.token);
    expect(tras.params).toBe(v.params);
  });

  it("un deadlock (40P01) y un 5xx con código también la dejan en cola", () => {
    expect(resultadoDeSubida(v, { message: "deadlock detected", code: "40P01" }, 400).rechazo).toBeNull();
    expect(resultadoDeSubida(v, { message: "boom", code: "XX000" }, 503).rechazo).toBeNull();
  });

  it("sin red, no se toca", () => {
    expect(ventaTrasFallo(v, "red", "x")).toBeNull();
    expect(resultadoDeSubida(v, { message: "Failed to fetch" }, null).rechazo).toBeNull();
  });

  it("sin tope: 50 fallos pasajeros seguidos no la rechazan (un «Descartar» invitaría a cobrarla de nuevo a mano)", () => {
    let actual = v;
    for (let i = 0; i < 50; i++) actual = resultadoDeSubida(actual, { message: "Bad Gateway" }, 502);
    expect(actual.rechazo).toBeNull();
  });

  it("solo cuando la base RESPONDIÓ con un veredicto de negocio queda rechazada, con su motivo", () => {
    const tras = resultadoDeSubida(v, { message: "Esta caja ya está cerrada", code: "P0001" }, 400);
    expect(tras.rechazo).toBe("motivo traducido");
    expect(stockComprometido([tras]).size).toBe(0);
  });
});

describe("argumentosDelDescarte — lo que queda anotado al descartar (ADR-0780, act. 2026-12-30)", () => {
  const rechazada = venta({
    token: "t-1", creadoEn: "2026-12-30T18:42:00.000Z", rechazo: "No hay stock en el piso", items: [{ varianteId: "v1", cantidad: 2 }],
    params: {
      p_ubicacion_id: "sede-1", p_token: "t-1", p_tipo_comprobante: "boleta", p_cliente_tipo_doc: "dni", p_cliente_num_doc: "12345678", p_cliente_nombre: "Cliente Inventado",
      p_items: [{ variante_id: "v1", cantidad: 2, precio_unitario: 89.9, descuento_unitario: 10 }] as VentaEncolada["params"]["p_items"],
      p_pagos: [{ metodo: "efectivo", monto: 159.8, recibido: 200 }], p_asesora_id: "p1",
    },
  });

  it("lleva la hora de la venta, el total cobrado, los medios, el motivo y quién vendió", () => {
    expect(argumentosDelDescarte(rechazada)).toEqual({
      p_ubicacion_id: "sede-1", p_token: "t-1", p_vendida_en: "2026-12-30T18:42:00.000Z", p_total: 159.8, p_rechazo: "No hay stock en el piso", p_vendio: "p1",
      p_prendas: [{ variante_id: "v1", cantidad: 2, precio: 89.9, descuento: 10 }], p_pagos: [{ metodo: "efectivo", monto: 159.8 }],
    });
  });

  it("nunca manda el documento ni el nombre del cliente", () => {
    expect(JSON.stringify(argumentosDelDescarte(rechazada))).not.toMatch(/12345678|Cliente Inventado/);
  });
});

describe("ventasSubidasEntre — lo que otra pestaña subió", () => {
  const a = venta({ token: "a", items: [{ varianteId: "v1", cantidad: 2 }] });
  const b = venta({ token: "b", items: [{ varianteId: "v2", cantidad: 1 }] });

  it("la venta que esperaba y ya no está, subió: se descuenta del stock de esta pantalla", () => {
    expect(ventasSubidasEntre([a, b], [b]).map((v) => v.token)).toEqual(["a"]);
  });

  it("una venta nueva que entró a la cola no cuenta como subida", () => {
    expect(ventasSubidasEntre([a], [a, b])).toEqual([]);
  });

  it("descartar una rechazada no es una subida: la base nunca la registró", () => {
    const rechazada = { ...a, rechazo: "Esta caja ya está cerrada" };
    expect(ventasSubidasEntre([rechazada, b], [b])).toEqual([]);
  });

  it("una que pasó a rechazada sigue en la cola: no subió", () => {
    expect(ventasSubidasEntre([a], [{ ...a, rechazo: "x" }])).toEqual([]);
  });
});
