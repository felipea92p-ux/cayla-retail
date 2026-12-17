import { describe, expect, it } from "vitest";
import { abrirDesdeLectura, busquedaDesdeLectura, elEscanerEsperaSolo, hrefPedirTraslado, sedesDeOrigen, textoTicketCambio } from "./cambios-atajos-reglas";

describe("busquedaDesdeLectura", () => {
  it("la etiqueta de una prenda se busca tal cual", () => {
    expect(busquedaDesdeLectura("  CMS-0001-NEG-M \n")).toBe("CMS-0001-NEG-M");
  });

  // La pistola Zebra de Trujillo escribe el guion como apóstrofo (teclado en español, `guionDeLaPistola`): Vender y el paso «Reemplazo»
  // ya lo leen como guion, pero esta búsqueda sale al SERVIDOR (`buscarVarianteIdsPorCodigo`, comparación exacta), donde
  // «CMS'0001'NEG'M» no es el código de ninguna prenda y la lectura caía a «no encontramos la compra».
  it("el guion que la pistola escribe como apóstrofo vuelve a ser guion", () => {
    expect(busquedaDesdeLectura("CMS'0001'NEG'M")).toBe("CMS-0001-NEG-M");
    expect(busquedaDesdeLectura("  cms'0001'neg'm \n")).toBe("cms-0001-neg-m");
  });

  it("el apóstrofo también se corrige en lo que lee la cámara de una boleta", () => {
    expect(busquedaDesdeLectura("B004'31")).toBe("B004-31");
  });

  it("el QR de SUNAT de una boleta se busca por serie y número", () => {
    expect(busquedaDesdeLectura("20612345678|03|B004|00000031|15.25|98.00|2026-09-26|1|33333333|")).toBe("B004-31");
  });

  it("el de una factura también", () => {
    expect(busquedaDesdeLectura("20612345678|01|F001|00000120|18.00|118.00|2026-09-26|6|20111111111|")).toBe("F001-120");
  });

  it("un texto con barras que no es de SUNAT no se toca", () => {
    expect(busquedaDesdeLectura("hola|mundo|B004|1")).toBe("hola|mundo|B004|1");
    expect(busquedaDesdeLectura("20612345678|03|B004|cero")).toBe("20612345678|03|B004|cero");
  });
});

describe("elEscanerEsperaSolo", () => {
  it("espera la pistola mientras se ve la búsqueda con un mouse", () => {
    expect(elEscanerEsperaSolo({ hayFlujo: false, hayCamara: false, tactil: false })).toBe(true);
  });

  it("no le roba el foco a un cambio abierto ni a la cámara", () => {
    expect(elEscanerEsperaSolo({ hayFlujo: true, hayCamara: false, tactil: false })).toBe(false);
    expect(elEscanerEsperaSolo({ hayFlujo: false, hayCamara: true, tactil: false })).toBe(false);
  });

  it("con pantalla táctil no abre el teclado del teléfono", () => {
    expect(elEscanerEsperaSolo({ hayFlujo: false, hayCamara: false, tactil: true })).toBe(false);
  });
});

describe("sedesDeOrigen", () => {
  const sedes = [
    { id: "aqp", nombre: "Tienda AQP" },
    { id: "lim", nombre: "Tienda LIM" },
    { id: "alm", nombre: "Almacén LIM" },
  ];

  it("cruza el nombre corto con el id y respeta el orden", () => {
    expect(
      sedesDeOrigen(
        [
          { sede: "AQP", cantidad: 2 },
          { sede: "Almacén LIM", cantidad: 1 },
        ],
        sedes,
      ),
    ).toEqual([
      { id: "aqp", sede: "AQP", cantidad: 2 },
      { id: "alm", sede: "Almacén LIM", cantidad: 1 },
    ]);
  });

  it("una sede que no se reconoce o sin unidades no se ofrece", () => {
    expect(
      sedesDeOrigen(
        [
          { sede: "Cusco", cantidad: 3 },
          { sede: "LIM", cantidad: 0 },
        ],
        sedes,
      ),
    ).toEqual([]);
  });
});

describe("hrefPedirTraslado", () => {
  it("prellena origen, destino, prenda y cantidad (mínimo 1)", () => {
    expect(hrefPedirTraslado("aqp", "tru", "v1", 0)).toBe("/inventario/mover?origen=aqp&destino=tru&variante=v1&cantidad=1");
    expect(hrefPedirTraslado("aqp", "tru", "v1", 2)).toBe("/inventario/mover?origen=aqp&destino=tru&variante=v1&cantidad=2");
  });
});

describe("textoTicketCambio", () => {
  const base = { operacion: "3F9A21C0", comprobante: "Boleta B004-000031", devolvio: "Blusa Valentina · S", sellevo: "Blusa Valentina · M", sede: "Tienda TRU" };

  it("sin diferencia lo dice y aclara que no es comprobante", () => {
    const t = textoTicketCambio({ ...base, diferencia: 0 });
    expect(t).toContain("Cambio N.º 3F9A21C0 · de la Boleta B004-000031");
    expect(t).toContain("Sin diferencia de precio");
    expect(t).toContain("no es un comprobante de pago");
  });

  it("lo cobrado y lo devuelto, en palabras de la clienta", () => {
    expect(textoTicketCambio({ ...base, diferencia: 20 })).toContain("Pagaste S/\u00a020.00 de diferencia");
    expect(textoTicketCambio({ ...base, comprobante: null, diferencia: -15.5 })).toContain("Te devolvimos S/\u00a015.50");
  });

  it("con comprobantes del cambio (ADR-0671) los nombra y ya no dice que no hay comprobante", () => {
    const t = textoTicketCambio({ ...base, diferencia: 20, documentos: ["Boleta B004-000040", "Nota de cr\u00e9dito BC04-000003"] });
    expect(t).toContain("Comprobantes: Boleta B004-000040 \u00b7 Nota de cr\u00e9dito BC04-000003");
    expect(t).not.toContain("no es un comprobante de pago");
  });

  it("con la lista vac\u00eda es como sin comprobantes", () => {
    expect(textoTicketCambio({ ...base, diferencia: 20, documentos: [] })).toContain("no es un comprobante de pago");
  });
});

describe("abrirDesdeLectura", () => {
  const l = (ventaId: string, ventaItemId: string, coincideConBusqueda = false) => ({ ventaId, ventaItemId, coincideConBusqueda });
  it("una sola compra: entra con la prenda leída marcada", () => {
    expect(abrirDesdeLectura([l("v1", "a"), l("v1", "b", true)], () => true)).toEqual({ venta: [l("v1", "a"), l("v1", "b", true)], lineaId: "b" });
  });
  it("una prenda que ya no se puede: entra sin nada marcado", () => {
    expect(abrirDesdeLectura([l("v1", "a", true)], () => false)?.lineaId).toBeNull();
  });
  it("la boleta (ninguna prenda resaltada): entra sin nada marcado", () => {
    expect(abrirDesdeLectura([l("v1", "a"), l("v1", "b")], () => true)?.lineaId).toBeNull();
  });
  it("dos compras o ninguna: no abre nada", () => {
    expect(abrirDesdeLectura([l("v1", "a", true), l("v2", "b", true)], () => true)).toBeNull();
    expect(abrirDesdeLectura([], () => true)).toBeNull();
  });
});
