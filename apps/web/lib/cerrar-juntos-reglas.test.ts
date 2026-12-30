import { describe, expect, it } from "vitest";
import { armarCierre, porQueAparte, seCierraJunto, textoAparte } from "./cerrar-juntos-reglas";
import type { FilaDeEnvio } from "./envios-de-la-sede-reglas";
import { leerConteosDelEnvio, type ConteosDelEnvio } from "./recepcion-conteo-reglas";
import type { DetalleEnvio } from "./recepcion-envio-reglas";

const fila = (o: Partial<FilaDeEnvio> = {}): FilaDeEnvio => ({
  clave: "x", estado: "contando", numero: "ENV-000001", sinNumero: null, marcas: ["Kantu"], proveedores: ["Andina"], instante: "2026-11-16T15:00:00Z", unidades: null, contadas: 12, enStock: 12,
  faltan: 0, calza: true, version: 3, sinProveedor: [], prendas: [], modelos: 2, nombres: [], queFalta: [], creadoPorMi: false, sinAviso: true, bolsas: 0, href: "/recibir/envio/x",
  envio: { id: "x" } as FilaDeEnvio["envio"], orden: null, recibido: null, ...o,
} as FilaDeEnvio);

const conteo = (o: Record<string, unknown> = {}) => ({
  extra_posicion: 1, contadas: 12, en_stock: 12, version: 4, categoria: { id: "c1", nombre: "Blusas" }, marca: { id: "m1", nombre: "Kantu" }, proveedor: { id: "p1", nombre: "Andina" }, separado: { prendas: [], nuevas: [] }, ...o,
});
const conteos = (o: Record<string, unknown> = {}): ConteosDelEnvio => leerConteosDelEnvio({ despacho_id: "x", estado: "abierto", origen: "sin_aviso", conteos: [conteo()], ...o })!;

describe("cuáles se cierran juntos", () => {
  it("los completos que no piden decidir nada", () => {
    expect(seCierraJunto(fila())).toBe(true);
    expect(seCierraJunto(fila({ faltan: 1 }))).toBe(false);
    expect(seCierraJunto(fila({ contadas: 0, enStock: 0 }))).toBe(false);
  });
  it("uno de mi propia orden, sin versión o que no calza con su guía, no", () => {
    expect(seCierraJunto(fila({ creadoPorMi: true }))).toBe(false);
    expect(seCierraJunto(fila({ version: null }))).toBe(false);
    expect(seCierraJunto(fila({ calza: false }))).toBe(false);
  });
  it("si falta un proveedor, va aparte y dice de cuál marca", () => {
    const f = fila({ sinProveedor: ["Kantu", "Quena"] });
    expect(seCierraJunto(f)).toBe(false);
    expect(porQueAparte(f)).toBe("Falta el proveedor de Kantu y Quena");
  });
});

describe("lo que dice la portada al lado del botón", () => {
  it("nada si entran todos; si no, cuántos quedan aparte", () => {
    expect(textoAparte([fila(), fila()])).toBeNull();
    expect(textoAparte([fila(), fila({ sinProveedor: ["Kantu"] })])).toBe("A 1 le falta el proveedor");
    expect(textoAparte([fila({ sinProveedor: ["Kantu"] }), fila({ sinProveedor: ["Quena"] })])).toBe("A 2 les falta el proveedor");
    expect(textoAparte([fila({ calza: false }), fila({ sinProveedor: ["Quena"] })])).toBe("2 se cierran aparte");
  });
});

describe("con qué se cierra un envío recién leído", () => {
  it("sin aviso y completo: una línea por conteo, con la versión que se leyó, y sin costo que decidir", () => {
    expect(armarCierre(conteos(), null)).toEqual({
      proveedores: [],
      lineas: [{ extra_posicion: 1, version: 4, costo_unitario: null, confirma_costo: false, faltante_causa: null, sobrante_causa: null, nota: null }],
    });
  });
  it("el proveedor que la base propone para una marca se guarda antes", () => {
    const c = conteos({ conteos: [conteo({ proveedor: null })], sugeridos: [{ marca_id: "m1", proveedor: { id: "p9", nombre: "Sur" } }] });
    expect(armarCierre(c, null)?.proveedores).toEqual([{ marcaId: "m1", proveedorId: "p9" }]);
  });
  it("ya no se cierra solo si alguien contó una más, lo cerró o quedó una marca sin proveedor", () => {
    expect(armarCierre(conteos({ conteos: [conteo({ contadas: 13 })] }), null)).toBeNull();
    expect(armarCierre(conteos({ estado: "cerrado" }), null)).toBeNull();
    expect(armarCierre(conteos({ conteos: [conteo({ proveedor: null })] }), null)).toBeNull();
    expect(armarCierre(conteos({ conteos: [] }), null)).toBeNull();
  });
  it("lo sin marca no frena: lo completa Compras (ADR-0752)", () => {
    expect(armarCierre(conteos({ conteos: [conteo({ marca: null, proveedor: null })] }), null)).not.toBeNull();
  });
  it("uno de Compras se compara con su guía: calza y cierra; si llegó menos, no", () => {
    const linea = { id: "l1", enviado: 12, costoUnitario: 25, categoria: { id: "c1", nombre: "Blusas" }, marca: null, proveedor: { id: "p1", nombre: "Andina" } };
    const detalle = { lineas: [linea] } as unknown as Pick<DetalleEnvio, "lineas">;
    const c = conteos({ origen: "compra", conteos: [conteo({ extra_posicion: null, despacho_item_id: "l1" })] });
    expect(armarCierre(c, detalle)?.lineas).toMatchObject([{ despacho_item_id: "l1", version: 4, costo_unitario: 25, faltante_causa: null }]);
    expect(armarCierre(c, null)).toBeNull();
    expect(armarCierre(c, { lineas: [{ ...linea, enviado: 13 }] } as unknown as Pick<DetalleEnvio, "lineas">)).toBeNull();
  });
});
