import { describe, it, expect } from "vitest";
import { agruparPorOperacion, ETIQUETA_PROCESO, type Movimiento, type OperacionMovimiento } from "./movimientos-reglas";
import { construirDetalleBajadas, construirDetalleCajon, formaDeOperacion, fraseDeAjuste, fraseDeMovimiento, pasoDeRegularizacion, pasosDeOperacion, vistaDeOperacion, type ContextoCajon } from "./movimientos-cajon";

function movimiento(parcial: Partial<Movimiento>): Movimiento {
  return {
    id: "m1",
    creadoEn: "2026-09-28T10:59:00.000000+00:00",
    fecha: "2026-09-28",
    hora: "10:59",
    tipo: "entrada",
    categoria: "entrada",
    motivo: "recepcion",
    cantidad: 3,
    delta: 3,
    esSistema: false,
    nota: null,
    varianteId: "v1",
    sku: "BLU-EMMA-NEG-M",
    referencia: "Blusa Emma",
    talla: "M",
    color: "Negro",
    ubicacionId: "u-lima",
    ubicacion: "Tienda Lima",
    ubicacionDestinoId: null,
    ubicacionDestino: null,
    sububicacion: null,
    sububicacionDestino: null,
    usuarioId: "p1",
    usuario: "Felipe Alvarez",
    venta: null,
    lote: null,
    compra: null,
    transferencia: null,
    conteo: null,
    devolucion: null,
    cambio: null,
    ...parcial,
  };
}

const CTX_BASE: ContextoCajon = {
  prendas: { v1: { productoId: "p1", fotoUrl: "https://cdn/foto.jpg" }, v2: { productoId: "p2", fotoUrl: null }, v3: { productoId: "p1", fotoUrl: null } },
  saldos: { m1: 5 },
  apartados: {},
  enlaceVentas: true,
  enlaceCompras: true,
  modulosVisibles: ["apartados"],
  hoyLima: "2026-09-28",
};

function operacion(filas: Movimiento[]): OperacionMovimiento {
  return agruparPorOperacion(filas)[0];
}

describe("formaDeOperacion", () => {
  it("un cambio (entra + sale en la misma operación) es «cambio», sin importar cuántas filas", () => {
    const op = operacion([
      movimiento({ id: "a", motivo: "cambio", categoria: "entrada", delta: 1, cantidad: 1, varianteId: "v2" }),
      movimiento({ id: "b", motivo: "cambio", categoria: "salida", delta: -1, cantidad: -1, varianteId: "v1" }),
    ]);
    expect(formaDeOperacion(op)).toBe("cambio");
  });

  it("una operación interna (piso ↔ almacén) es «interno» aunque tenga una sola fila", () => {
    const op = operacion([movimiento({ categoria: "interno", motivo: "movimiento_interno", delta: 0, cantidad: 3 })]);
    expect(formaDeOperacion(op)).toBe("interno");
  });

  it("un ajuste es «ajuste» aunque tenga una sola fila", () => {
    const op = operacion([movimiento({ categoria: "ajuste", motivo: "conteo", delta: -1, cantidad: -1 })]);
    expect(formaDeOperacion(op)).toBe("ajuste");
  });

  it("una operación de más de una fila que no es cambio/interno/ajuste es «grupo»", () => {
    const op = operacion([
      movimiento({ id: "a", varianteId: "v1" }),
      movimiento({ id: "b", varianteId: "v2", creadoEn: movimiento({}).creadoEn }),
    ]);
    expect(formaDeOperacion(op)).toBe("grupo");
  });

  it("una operación de una sola fila que no es interno/ajuste/cambio es «individual»", () => {
    const op = operacion([movimiento({ categoria: "salida", motivo: "venta", delta: -1, cantidad: -1 })]);
    expect(formaDeOperacion(op)).toBe("individual");
  });
});

describe("fraseDeMovimiento — la frase grande de cada movimiento, en palabras de tienda", () => {
  const fila = (parcial: Partial<Movimiento>) => movimiento(parcial);

  it("una venta, una devolución y una anulación dicen qué le pasó a la prenda", () => {
    expect(fraseDeMovimiento(fila({ motivo: "venta", delta: -1 }), 1)).toBe("prenda vendida");
    expect(fraseDeMovimiento(fila({ motivo: "venta", delta: -3 }), 3)).toBe("prendas vendidas");
    expect(fraseDeMovimiento(fila({ motivo: "devolucion", delta: 1 }), 1)).toBe("prenda devuelta por un cliente");
    expect(fraseDeMovimiento(fila({ motivo: "anulacion_venta", delta: 1 }), 2)).toBe("prendas volvieron a la tienda: se anuló la venta");
  });

  it("un traslado dice de dónde llegó o hacia dónde salió, con el nombre de la otra tienda", () => {
    const recibido = fila({ categoria: "transferencia", motivo: "traslado_entrada", delta: 6, ubicacion: "Tienda Lima", ubicacionDestino: "Tienda Trujillo" });
    expect(fraseDeMovimiento(recibido, 6)).toBe("prendas llegaron desde Tienda Lima");
    expect(fraseDeMovimiento(recibido, 1)).toBe("prenda llegó desde Tienda Lima");
    const enviado = fila({ categoria: "transferencia", motivo: "traslado_salida", delta: -2, ubicacion: "Tienda Trujillo", ubicacionDestino: "Tienda Lima" });
    expect(fraseDeMovimiento(enviado, 2)).toBe("prendas salieron hacia Tienda Lima");
    expect(fraseDeMovimiento(fila({ categoria: "transferencia", motivo: "traslado_anulado", delta: 2 }), 2)).toBe("prendas volvieron a la tienda: se anuló el envío");
  });

  it("una recepción dice el proveedor si lo hay, y «un proveedor» si no", () => {
    const lote = (proveedor: string | null) => fila({ motivo: "recepcion", delta: 4, lote: { id: "l1", guia: null, nota: null, proveedor } });
    expect(fraseDeMovimiento(lote("Textiles Andinos"), 4)).toBe("prendas llegaron de Textiles Andinos");
    expect(fraseDeMovimiento(lote(null), 4)).toBe("prendas llegaron de un proveedor");
  });

  it("apartar no suma ni resta: dice que la prenda quedó apartada o libre", () => {
    expect(fraseDeMovimiento(fila({ categoria: "apartado", motivo: "apartado", delta: 0, cantidad: 1 }), 1)).toBe("prenda apartada para un cliente");
    expect(fraseDeMovimiento(fila({ categoria: "liberacion_apartado", motivo: "liberacion_apartado", delta: 0, cantidad: 2 }), 2)).toBe("prendas liberadas: vuelven a estar a la venta");
  });

  it("TODO proceso que existe tiene una frase, entre sumar y restar, en singular y en plural", () => {
    for (const motivo of Object.keys(ETIQUETA_PROCESO)) {
      for (const delta of [1, -1]) {
        for (const n of [1, 3]) {
          const frase = fraseDeMovimiento(fila({ motivo, delta: delta * n, cantidad: delta * n }), n);
          expect(frase, `${motivo} ${delta} ${n}`).toMatch(/^prendas? /);
          expect(frase).not.toMatch(/undefined|null|\{|_/);
        }
      }
    }
  });

  it("un motivo que no conocemos no rompe: dice al menos hacia dónde fue el stock", () => {
    expect(fraseDeMovimiento(fila({ motivo: "algo_nuevo", delta: 2 }), 2)).toBe("prendas entraron a la tienda");
    expect(fraseDeMovimiento(fila({ motivo: null, delta: -1 }), 1)).toBe("prenda salió de la tienda");
  });
});

describe("fraseDeAjuste", () => {
  it("dice más o menos y DÓNDE (el piso o el almacén), sin signos; sin lugar, «en la tienda»", () => {
    expect(fraseDeAjuste(1, "el almacén")).toBe("prenda más en el almacén");
    expect(fraseDeAjuste(-5, "el piso")).toBe("prendas menos en el piso");
    expect(fraseDeAjuste(-1)).toBe("prenda menos en la tienda");
  });
});

describe("construirDetalleCajon — Venta (individual)", () => {
  const venta = { id: "v1", nota: null, comprobante: { tipo: "boleta" as const, numero: "B001-000001", estado: "aceptado" as const } };
  const op = operacion([movimiento({ id: "m1", categoria: "salida", motivo: "venta", delta: -1, cantidad: -1, venta })]);
  const d = construirDetalleCajon(op, CTX_BASE);

  it("se llama como el movimiento, dice cuándo, y muestra la prenda con su foto real", () => {
    expect(d.forma).toBe("individual");
    expect(d.titulo).toBe("Venta");
    expect(d.cuando).toBe("Hoy, a las 10:59");
    expect(d.prenda).toEqual({ referencia: "Blusa Emma", variante: "Negro, talla M", fotoUrl: "https://cdn/foto.jpg" });
  });

  it("la frase lleva el número grande y dice qué pasó; abajo dice quién", () => {
    expect([d.cifra, d.frase]).toEqual(["1", "prenda vendida"]);
    expect(d.quien).toBe("Felipe Alvarez");
  });

  it("dice lo que había y lo que hay en la tienda, derivado del saldo real — nunca inventa un número", () => {
    // quedan 5 tras esta venta de −1: antes tenía que haber 6.
    expect(d.enTienda).toEqual({ antes: 6, despues: 5 });
    expect(construirDetalleCajon(op, { ...CTX_BASE, saldos: null }).enTienda).toBeNull();
  });

  it("el documento es la boleta y, si quien mira ve Historial de ventas, la abre en el modal existente", () => {
    expect(d.consultar[0]).toEqual({ clave: "documento", texto: "Boleta B001-000001", detalle: null, onClick: "abrir_venta" });
    // Sin el módulo, la línea dice cuál es la boleta pero no se abre.
    const sinPermiso = construirDetalleCajon(op, { ...CTX_BASE, enlaceVentas: false });
    expect(sinPermiso.consultar[0]).toEqual({ clave: "documento", texto: "Boleta B001-000001", detalle: null });
  });

  it("ofrece el historial de la prenda", () => {
    expect(d.consultar.find((c) => c.clave === "historial")).toEqual({ clave: "historial", texto: "Historial de esta prenda", href: "/productos/p1/historial" });
  });

  it("quién lo hizo nunca queda vacío: «Automático» si lo hizo el sistema solo, «Sin responsable» si nadie lo firmó (ADR-0776)", () => {
    const liberado = { tipo: "liberacion_apartado", categoria: "liberacion_apartado", motivo: "liberacion_apartado", cantidad: 1, delta: 0, usuarioId: null, usuario: null } as const;
    expect(construirDetalleCajon(operacion([movimiento({ ...liberado, esSistema: true })]), CTX_BASE).quien).toBe("Automático");
    expect(construirDetalleCajon(operacion([movimiento({ ...liberado, esSistema: false })]), CTX_BASE).quien).toBe("Sin responsable");
    // Un pedido web de dos prendas que se anuló solo es una operación de dos filas: se dice una vez.
    const dos = operacion([movimiento({ ...liberado, id: "a", esSistema: true }), movimiento({ ...liberado, id: "b", varianteId: "v2", esSistema: true })]);
    expect(dos.filas).toHaveLength(2);
    expect(construirDetalleCajon(dos, CTX_BASE).quien).toBe("Automático");
  });

  it("una venta de otro día dice «Ayer» o la fecha, no solo la hora", () => {
    expect(construirDetalleCajon(op, { ...CTX_BASE, hoyLima: "2026-09-29" }).cuando).toBe("Ayer, a las 10:59");
    expect(construirDetalleCajon(op, { ...CTX_BASE, hoyLima: "2026-10-05" }).cuando).toMatch(/^Lunes,? 28 de (septiembre|setiembre), a las 10:59$/);
  });
});

describe("construirDetalleCajon — Traslado recibido (grupo)", () => {
  const traslado = { id: "t1", estado: "completado", nota: null, numero: 1 };
  const fila = (id: string, varianteId: string, referencia: string) =>
    movimiento({ id, varianteId, referencia, categoria: "transferencia", motivo: "traslado_entrada", delta: 6, cantidad: 6, ubicacion: "Tienda Lima", ubicacionDestino: "Tienda Trujillo", transferencia: traslado });
  const d = construirDetalleCajon(operacion([fila("a", "v1", "Vestido Sofía"), fila("b", "v2", "Falda Renata")]), CTX_BASE);

  it("se llama «Traslado recibido» y dice en una frase cuántas llegaron y de dónde", () => {
    expect(d.forma).toBe("grupo");
    expect(d.titulo).toBe("Traslado recibido");
    expect([d.cifra, d.frase]).toEqual(["12", "prendas llegaron desde Tienda Lima"]);
  });

  it("lista cada prenda con cuántas, y no dice «antes/después» (no hay un número honesto para varias)", () => {
    expect(d.items).toEqual([
      expect.objectContaining({ referencia: "Vestido Sofía", cantidad: "6 prendas" }),
      expect.objectContaining({ referencia: "Falda Renata", cantidad: "6 prendas" }),
    ]);
    expect(d.enTienda).toBeNull();
  });

  it("el documento lleva al traslado real; con productos distintos no hay historial (llevaría al de uno solo)", () => {
    expect(d.consultar).toEqual([{ clave: "documento", texto: "Traslado 1", detalle: null, href: "/inventario/traslados/t1" }]);
  });

  it("si todas son del mismo producto, el historial es de ese producto", () => {
    const mismo = construirDetalleCajon(operacion([fila("a", "v1", "Vestido Sofía"), fila("b", "v3", "Vestido Sofía")]), CTX_BASE);
    expect(mismo.consultar.find((c) => c.clave === "historial")).toEqual(expect.objectContaining({ texto: "Historial de estas prendas", href: "/productos/p1/historial" }));
  });
});

describe("construirDetalleCajon — Ajuste", () => {
  const conteo = { id: "c1", sistema: 6, contado: 5, numero: 24 };
  const op = operacion([movimiento({ id: "m1", categoria: "ajuste", motivo: "conteo", delta: -1, cantidad: -1, conteo })]);
  const d = construirDetalleCajon(op, CTX_BASE);

  it("un ajuste por conteo dice cuántas prendas menos hay en el stock, con la prenda y el motivo", () => {
    expect(d.titulo).toBe("Ajuste por conteo");
    expect([d.cifra, d.frase]).toEqual(["1", "prenda menos en la tienda"]);
    expect(d.prenda).toEqual(expect.objectContaining({ referencia: "Blusa Emma" }));
    expect(d.motivo).toBe("Diferencia detectada en conteo físico");
    expect(d.enTienda).toEqual({ antes: 6, despues: 5 });
    expect(d.consultar[0]).toEqual(expect.objectContaining({ texto: "Conteo 24", href: "/inventario/conteo/c1" }));
  });

  it("un ajuste manual (sin conteo) usa su propia nota, no inventa «conteo físico»", () => {
    const manual = construirDetalleCajon(operacion([movimiento({ categoria: "ajuste", motivo: "merma", delta: -1, cantidad: -1, nota: "Prenda con mancha irreversible" })]), CTX_BASE);
    expect(manual.titulo).not.toBe("Ajuste por conteo");
    expect(manual.motivo).toBe("Prenda con mancha irreversible");
    expect(manual.consultar.some((c) => c.clave === "documento")).toBe(false);
  });

  it("un conteo de varias prendas las lista TODAS, cada una con cuánto más o menos (antes solo se veía la primera)", () => {
    const filas = [
      movimiento({ id: "a", varianteId: "v1", referencia: "Casaca Luciana", categoria: "ajuste", motivo: "conteo", delta: 1, cantidad: 1, conteo }),
      movimiento({ id: "b", varianteId: "v2", referencia: "Blusa Emma", categoria: "ajuste", motivo: "conteo", delta: -5, cantidad: -5, conteo }),
    ];
    const multi = construirDetalleCajon(operacion(filas), CTX_BASE);
    expect([multi.cifra, multi.frase]).toEqual(["2", "prendas se corrigieron"]);
    expect(multi.prenda).toBeNull();
    expect(multi.enTienda).toBeNull();
    expect(multi.items).toEqual([
      expect.objectContaining({ referencia: "Casaca Luciana", cantidad: "1 más", tono: "verde" }),
      expect.objectContaining({ referencia: "Blusa Emma", cantidad: "5 menos", tono: "rojo" }),
    ]);
  });
});

describe("construirDetalleCajon — Dónde pasó (piso o almacén)", () => {
  const piso = { id: "sp", nombre: "Piso de venta", tipo: "piso_venta" };
  const almacen = { id: "sa", nombre: "Almacén", tipo: "almacen_tienda" };

  it("un ajuste dice en qué parte se hizo, en la frase y en la línea «Dónde» (el «había/ahora hay» es de toda la tienda)", () => {
    const enAlmacen = construirDetalleCajon(operacion([movimiento({ id: "m1", categoria: "ajuste", motivo: "conteo_fisico", delta: 1, cantidad: 1, sububicacion: almacen })]), CTX_BASE);
    expect(enAlmacen.frase).toBe("prenda más en el almacén");
    expect(enAlmacen.donde).toBe("Almacén");
    const enPiso = construirDetalleCajon(operacion([movimiento({ id: "m1", categoria: "ajuste", motivo: "merma", delta: -2, cantidad: 2, sububicacion: piso })]), CTX_BASE);
    expect(enPiso.frase).toBe("prendas menos en el piso");
    expect(enPiso.donde).toBe("Piso de venta");
  });

  it("una venta dice de dónde salió y un traslado recibido, dónde llegó", () => {
    expect(construirDetalleCajon(operacion([movimiento({ categoria: "salida", motivo: "venta", delta: -1, cantidad: -1, sububicacion: piso })]), CTX_BASE).donde).toBe("Piso de venta");
    expect(construirDetalleCajon(operacion([movimiento({ categoria: "transferencia", motivo: "traslado_entrada", delta: 3, cantidad: 3, sububicacion: almacen })]), CTX_BASE).donde).toBe("Almacén");
  });

  it("otra sububicación va con su nombre, varias lugares los dice todos, y sin lugar la línea se omite", () => {
    expect(construirDetalleCajon(operacion([movimiento({ sububicacion: { id: "sc", nombre: "Cuarentena", tipo: "cuarentena" } })]), CTX_BASE).donde).toBe("Cuarentena");
    const dos = construirDetalleCajon(operacion([movimiento({ id: "a", varianteId: "v1", sububicacion: piso }), movimiento({ id: "b", varianteId: "v2", sububicacion: almacen })]), CTX_BASE);
    expect(dos.donde).toBe("Piso de venta y Almacén");
    expect(construirDetalleCajon(operacion([movimiento({ sububicacion: null })]), CTX_BASE).donde).toBeNull();
  });
});

describe("construirDetalleCajon — Cambio", () => {
  const op = operacion([
    movimiento({ id: "a", varianteId: "v1", referencia: "Blusa Emma", talla: "M", color: "Negro", motivo: "cambio", categoria: "salida", delta: -1, cantidad: -1 }),
    movimiento({ id: "b", varianteId: "v2", referencia: "Blusa Emma", talla: "M", color: "Beige", motivo: "cambio", categoria: "entrada", delta: 1, cantidad: 1 }),
  ]);
  const d = construirDetalleCajon(op, CTX_BASE);

  it("dice lo que la clienta devolvió y lo que se llevó, sin «sale/entra» (que suena a stock)", () => {
    expect(d.devolvio).toEqual([expect.objectContaining({ varianteId: "v2", variante: "Beige, talla M", cantidad: "1 prenda" })]);
    expect(d.llevo).toEqual([expect.objectContaining({ varianteId: "v1", variante: "Negro, talla M", cantidad: "1 prenda" })]);
  });

  it("la frase dice que una prenda se cambió por otra; con cantidades distintas lo dice con números", () => {
    expect([d.cifra, d.frase]).toEqual(["1", "prenda cambiada por otra"]);
    const dos = operacion([
      movimiento({ id: "a", varianteId: "v1", motivo: "cambio", categoria: "salida", delta: -1, cantidad: -1 }),
      movimiento({ id: "b", varianteId: "v2", motivo: "cambio", categoria: "entrada", delta: 2, cantidad: 2 }),
    ]);
    expect([construirDetalleCajon(dos, CTX_BASE).cifra, construirDetalleCajon(dos, CTX_BASE).frase]).toEqual(["2", "prendas devueltas por 1 prenda"]);
  });
});

describe("construirDetalleCajon — Apartado (individual que no cambia el stock)", () => {
  const apartada = movimiento({ id: "m1", categoria: "apartado", motivo: "apartado", delta: 0, cantidad: 1 });
  const ctx: ContextoCajon = { ...CTX_BASE, apartados: { m1: { codigo: "AP-0001", clienta: "María Pérez", separacionId: "s1" } as ContextoCajon["apartados"][string] } };

  it("dice que quedó apartada, sin «había/ahora hay» (apartar no cambia el total), y el apartado abre si el rol lo ve", () => {
    const d = construirDetalleCajon(operacion([apartada]), ctx);
    expect([d.cifra, d.frase]).toEqual(["1", "prenda apartada para un cliente"]);
    expect(d.enTienda).toBeNull();
    expect(d.consultar[0]).toEqual({ clave: "documento", texto: "Apartado AP-0001", detalle: "María Pérez", href: "/vender/apartados?abrir=s1" });
    expect(construirDetalleCajon(operacion([apartada]), { ...ctx, modulosVisibles: [] }).consultar[0].href).toBeUndefined();
  });
});

describe("vistaDeOperacion — un movimiento interno se lee con el cajón de las bajadas", () => {
  const interna = (parcial: Partial<Movimiento> = {}) =>
    movimiento({
      categoria: "interno",
      motivo: "movimiento_interno",
      tipo: "traslado",
      delta: 0,
      cantidad: 3,
      sububicacion: { id: "sa", nombre: "Almacén", tipo: "almacen_tienda" },
      sububicacionDestino: { id: "sp", nombre: "Piso de venta", tipo: "piso_venta" },
      ...parcial,
    });

  it("una colgada suelta se llama «Colgada en piso» (en singular), dice cuántas pasaron, y no repite la hora en cada fila", () => {
    const v = vistaDeOperacion(operacion([interna()]), CTX_BASE);
    expect(v.tipo).toBe("bajadas");
    if (v.tipo !== "bajadas") return;
    expect(v.detalle).toMatchObject({ titulo: "Colgada en piso", cuando: "Hoy, a las 10:59", cifra: "3", frase: "prendas se colgaron en el piso, desde el almacén", mostrarHora: false });
  });

  it("el mismo par al revés es «Guardada en almacén» y dice que se guardaron", () => {
    const v = vistaDeOperacion(operacion([interna({ sububicacion: { id: "sp", nombre: "Piso de venta", tipo: "piso_venta" }, sububicacionDestino: { id: "sa", nombre: "Almacén", tipo: "almacen_tienda" } })]), CTX_BASE);
    if (v.tipo !== "bajadas") throw new Error("esperaba bajadas");
    expect(v.detalle).toMatchObject({ titulo: "Guardada en almacén", frase: "prendas se guardaron en el almacén, desde el piso" });
    expect(v.detalle.filas[0].sentido).toBeNull();
  });

  it("cualquier otra operación se lee con el cajón de una operación", () => {
    expect(vistaDeOperacion(operacion([movimiento({})]), CTX_BASE).tipo).toBe("operacion");
  });
});

describe("construirDetalleBajadas (el cajón de las bajadas del día)", () => {
  const bajada = (id: string, hora: string, varianteId: string, parcial: Partial<Movimiento> = {}) =>
    movimiento({
      id,
      hora,
      creadoEn: `2026-09-28T${hora}:00+00:00`,
      varianteId,
      tipo: "traslado",
      categoria: "interno",
      motivo: "movimiento_interno",
      cantidad: 1,
      delta: 0,
      sububicacion: { id: "sa", nombre: "Almacén", tipo: "almacen_tienda" },
      sububicacionDestino: { id: "sp", nombre: "Piso de venta", tipo: "piso_venta" },
      ...parcial,
    });
  const ops = (filas: Movimiento[]) => agruparPorOperacion(filas);

  it("dice en una frase qué pasó, cuándo y cuántas, con la más reciente primero", () => {
    const d = construirDetalleBajadas("bajadas-2026-09-28", ops([bajada("b1", "10:41", "v1"), bajada("b2", "10:30", "v2", { cantidad: 2 }), bajada("b3", "10:04", "v1")]), CTX_BASE);
    expect(d.titulo).toBe("Colgadas en piso");
    expect(d.cuando).toBe("Hoy, de 10:04 a 10:41");
    expect(d.cifra).toBe("4");
    expect(d.frase).toBe("prendas se colgaron en el piso, desde el almacén");
    expect(d.mostrarHora).toBe(true);
    expect(d.filas.map((f) => [f.hora, f.cantidad])).toEqual([["10:41", "1 prenda"], ["10:30", "2 prendas"], ["10:04", "1 prenda"]]);
  });

  it("una fila por prenda, con su variante y su foto; sin dirección porque todas son bajadas", () => {
    const d = construirDetalleBajadas("b", ops([bajada("b1", "10:41", "v1"), bajada("b2", "10:30", "v2")]), CTX_BASE);
    expect(d.filas[0]).toMatchObject({ id: "b1", referencia: "Blusa Emma", variante: "Negro, talla M", fotoUrl: "https://cdn/foto.jpg", sentido: null });
    expect(d.filas[1]).toMatchObject({ fotoUrl: null, sentido: null });
  });

  it("una operación de varias prendas guardadas juntas da una fila por prenda, todas con su hora", () => {
    const d = construirDetalleBajadas("b", ops([bajada("b1", "10:41", "v1"), bajada("b2", "10:41", "v2"), bajada("b3", "10:04", "v1")]), CTX_BASE);
    expect(d.filas.map((f) => f.hora)).toEqual(["10:41", "10:41", "10:04"]);
    expect(d.cifra).toBe("3");
  });

  it("con todas a la misma hora, dice «a las»; de otro día, dice «Ayer»; con una sola prenda, en singular", () => {
    const d = construirDetalleBajadas("b", ops([bajada("b1", "10:41", "v1")]), { ...CTX_BASE, hoyLima: "2026-09-29" });
    expect(d.cuando).toBe("Ayer, a las 10:41");
    expect(d.cifra).toBe("1");
    expect(d.frase).toBe("prenda se colgó en el piso, desde el almacén");
  });

  it("si alguna no fue una bajada al piso, la frase y cada fila dicen hacia dónde fue", () => {
    const retiro = bajada("b2", "10:30", "v2", { sububicacion: { id: "sp", nombre: "Piso de venta", tipo: "piso_venta" }, sububicacionDestino: { id: "sa", nombre: "Almacén", tipo: "almacen_tienda" } });
    const d = construirDetalleBajadas("b", ops([bajada("b1", "10:41", "v1"), retiro]), CTX_BASE);
    expect(d.titulo).toBe("Movido dentro de la sede");
    expect(d.frase).toBe("prendas cambiaron de lugar dentro de la tienda");
    expect(d.filas.map((f) => f.sentido)).toEqual(["Almacén → Piso", "Piso → Almacén"]);
  });

  it("quién las hizo: los nombres distintos juntos con «y»; sin nadie que firme, lo dice", () => {
    const dos = ops([bajada("b1", "10:41", "v1", { usuario: "Carla" }), bajada("b2", "10:30", "v2", { usuario: "Luis" }), bajada("b3", "10:04", "v1", { usuario: "Carla" })]);
    expect(construirDetalleBajadas("b", dos, CTX_BASE).quien).toBe("Carla y Luis");
    const tres = ops([bajada("b1", "10:41", "v1", { usuario: "Carla" }), bajada("b2", "10:30", "v2", { usuario: "Luis" }), bajada("b3", "10:04", "v1", { usuario: "Ana" })]);
    expect(construirDetalleBajadas("b", tres, CTX_BASE).quien).toBe("Carla, Luis y Ana");
    const nadie = ops([bajada("b1", "10:41", "v1", { usuarioId: null, usuario: null }), bajada("b2", "10:30", "v2", { usuarioId: null, usuario: null })]);
    expect(construirDetalleBajadas("b", nadie, CTX_BASE).quien).toBe("Sin responsable");
    // Con una firmada y otra no, los nombres mandan.
    const una = ops([bajada("b1", "10:41", "v1", { usuario: "Carla" }), bajada("b2", "10:30", "v2", { usuarioId: null, usuario: null })]);
    expect(construirDetalleBajadas("b", una, CTX_BASE).quien).toBe("Carla");
  });
});

describe("el cajón dice de qué tipo es, por dónde fue y qué pasó (ADR-0353)", () => {
  const piso = { id: "sp", nombre: "Piso de venta", tipo: "piso_venta" };
  const almacen = { id: "sa", nombre: "Almacén", tipo: "almacen_tienda" };
  const una = (parcial: Partial<Movimiento>) => agruparPorOperacion([movimiento(parcial)])[0];

  it("una venta: tipo venta, ruta Piso → Cliente y tres pasos con la boleta", () => {
    const op = una({ tipo: "salida", categoria: "salida", motivo: "venta", cantidad: 2, delta: -2, sububicacion: piso, venta: { id: "v", nota: null, comprobante: { tipo: "boleta", numero: "B001-000412", estado: "aceptado" } } });
    const d = construirDetalleCajon(op, CTX_BASE);
    expect(d.tipo).toBe("venta");
    expect(d.ruta).toEqual({ origen: "Piso", destino: "Cliente", motivo: "venta" });
    expect(d.pasos.map((p) => p.texto)).toEqual(["Se cobró en caja (Boleta B001-000412)", "Salió del piso: 2 prendas", "Se entregó al cliente"]);
    expect(d.pasos.every((p) => p.hecho)).toBe(true);
  });

  it("una colgada suelta: ruta Almacén → Piso y sus pasos", () => {
    const op = una({ tipo: "traslado", categoria: "interno", motivo: "movimiento_interno", cantidad: 3, delta: 0, ubicacionDestinoId: "u-lima", sububicacion: almacen, sububicacionDestino: piso });
    const v = vistaDeOperacion(op, CTX_BASE);
    if (v.tipo !== "bajadas") throw new Error("esperaba bajadas");
    expect(v.detalle.tipo).toBe("colgada");
    expect(v.detalle.ruta).toEqual({ origen: "Almacén", destino: "Piso", motivo: "movimiento_interno" });
    expect(v.detalle.pasos.map((p) => p.texto)).toEqual(["Estaban en el almacén", "Se colgaron en el piso: 3 prendas", "Ya se pueden vender desde el piso"]);
  });

  it("una guardada: ruta Piso → Almacén", () => {
    const op = una({ tipo: "traslado", categoria: "interno", motivo: "movimiento_interno", cantidad: 1, delta: 0, ubicacionDestinoId: "u-lima", sububicacion: piso, sububicacionDestino: almacen });
    const v = vistaDeOperacion(op, CTX_BASE);
    if (v.tipo !== "bajadas") throw new Error("esperaba bajadas");
    expect(v.detalle.tipo).toBe("guardada");
    expect(v.detalle.ruta).toMatchObject({ origen: "Piso", destino: "Almacén" });
    expect(v.detalle.pasos[1].texto).toBe("Se guardaron en el almacén: 1 prenda");
  });

  it("un traslado en camino deja el último paso por hacer; uno cerrado, hecho", () => {
    const enviado = (estado: string) =>
      una({ tipo: "salida", categoria: "transferencia", motivo: "traslado_salida", cantidad: 6, delta: -6, ubicacionDestino: "Tienda Lima", transferencia: { id: "t", estado, nota: null, numero: 31 } });
    const camino = pasosDeOperacion(enviado("en_transito"));
    expect(camino.map((p) => p.hecho)).toEqual([true, true, false]);
    expect(camino[2].texto).toMatch(/^Falta que .* las cuente$/);
    expect(pasosDeOperacion(enviado("cerrada")).map((p) => p.hecho)).toEqual([true, true, true]);
  });

  it("una llegada dice de dónde vino SOLO si el proceso lo dice: un stock inicial no inventa un origen", () => {
    const llegada = (motivo: string, parcial: Partial<Movimiento> = {}) => una({ tipo: "entrada", categoria: "entrada", motivo, cantidad: 13, delta: 13, sububicacion: almacen, ...parcial });
    expect(pasosDeOperacion(llegada("carga_inicial")).map((p) => p.texto)).toEqual(["Ya estaban en la tienda al pasarla al sistema", "Se registraron en la tienda: 13 prendas", "Quedaron en el almacén"]);
    expect(pasosDeOperacion(llegada("recepcion", { lote: { id: "l", guia: null, nota: null, proveedor: "Textiles Andinos" } }))[0].texto).toBe("Llegaron de Textiles Andinos");
    expect(pasosDeOperacion(llegada("recepcion"))[0].texto).toBe("Llegaron de un proveedor");
    expect(pasosDeOperacion(llegada("algo_nuevo")).map((p) => p.texto)).toEqual(["Se registraron en la tienda: 13 prendas", "Quedaron en el almacén"]);
  });

  it("un conteo dice lo contado y lo que decía el sistema; sin esos datos, no los inventa", () => {
    const base = { tipo: "ajuste", categoria: "ajuste", motivo: "conteo", cantidad: 1, delta: -1, sububicacion: piso } as const;
    expect(pasosDeOperacion(una({ ...base, conteo: { id: "c", sistema: 4, contado: 3, numero: 14 } }))[1].texto).toBe("Se contó 3 y el sistema decía 4");
    expect(pasosDeOperacion(una({ ...base, conteo: { id: "c", sistema: null, contado: null, numero: 14 } }))[1].texto).toBe("Lo contado y el sistema no coincidían");
  });

  it("un cambio dice la diferencia solo si la hay", () => {
    const filas = (diferencia: number | null) =>
      agruparPorOperacion([
        movimiento({ id: "e", tipo: "entrada", categoria: "entrada", motivo: "cambio", cantidad: 1, delta: 1, cambio: { id: "c", diferencia } }),
        movimiento({ id: "s", tipo: "salida", categoria: "salida", motivo: "cambio", cantidad: 1, delta: -1, varianteId: "v2", cambio: { id: "c", diferencia } }),
      ])[0];
    expect(pasosDeOperacion(filas(0))[2].texto).toBe("Sin diferencia de precio");
    expect(pasosDeOperacion(filas(15))[2].texto).toBe("Diferencia: S/\u00a015.00");
  });

  it("los tipos sin pasos propios (apartado, dañado) no muestran «Qué pasó»", () => {
    expect(pasosDeOperacion(una({ tipo: "apartado", categoria: "apartado", motivo: "apartado", cantidad: 1, delta: 0 }))).toEqual([]);
    expect(pasosDeOperacion(una({ tipo: "salida", categoria: "salida", motivo: "cuarentena_donada", cantidad: 1, delta: -1 }))).toEqual([]);
  });
});

// Felipe 2026-11-30: la salida de una venta sin registrar lleva la hora de la venta (20261130145000); el detalle suma cuándo se
// regularizó. El instante viene de la base en UTC: 15:05 UTC son las 10:05 de Lima.
describe("pasoDeRegularizacion", () => {
  // Una salida nueva: su hora ES la de la venta (domingo 27-sep, 18:40 de Lima = 23:40 UTC).
  const VENDIDA = "2026-09-27T23:40:00+00:00";
  const venta = movimiento({ id: "r1", motivo: "venta", categoria: "salida", delta: -1, cantidad: -1, creadoEn: VENDIDA });
  const con = (regularizadoEn: string) => ({ ...CTX_BASE, regularizaciones: { r1: { vendidoEn: VENDIDA, regularizadoEn } } });
  it("sin dato de regularización no suma ningún paso", () => {
    expect(pasoDeRegularizacion(operacion([venta]), CTX_BASE)).toEqual([]);
  });
  it("regularizada hoy: «Se regularizó hoy, a las 10:05», en hora de Lima", () => {
    expect(pasoDeRegularizacion(operacion([venta]), con("2026-09-28T15:05:00+00:00"))).toEqual([{ texto: "Se regularizó hoy, a las 10:05", hecho: true }]);
  });
  it("de noche en Lima ya es otro día en UTC: cuenta el día de Lima («ayer»)", () => {
    expect(pasoDeRegularizacion(operacion([venta]), con("2026-09-28T02:30:00+00:00"))[0].texto).toBe("Se regularizó ayer, a las 21:30");
  });
  it("de días atrás dice el día con su nombre", () => {
    expect(pasoDeRegularizacion(operacion([venta]), con("2026-09-21T15:05:00+00:00"))[0].texto).toMatch(/^Se regularizó el lunes, 21 de se(p)?tiembre, a las 10:05$/);
  });
  it("una salida de antes del cambio (con la hora de regularizar) dice también cuándo se vendió", () => {
    const vieja = movimiento({ id: "r1", motivo: "venta", categoria: "salida", delta: -1, cantidad: -1, creadoEn: "2026-09-28T15:05:00+00:00" });
    expect(pasoDeRegularizacion(operacion([vieja]), con("2026-09-28T15:05:00+00:00")).map((p) => p.texto)).toEqual([
      "Se vendió ayer, a las 18:40",
      "Se regularizó hoy, a las 10:05",
    ]);
  });
  it("el detalle de la venta lleva el paso al final de «Qué pasó»", () => {
    expect(construirDetalleCajon(operacion([venta]), con("2026-09-28T15:05:00+00:00")).pasos.at(-1)?.texto).toBe("Se regularizó hoy, a las 10:05");
  });
});
