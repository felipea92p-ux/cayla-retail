import { IGV_PORCENTAJE, redondear2, type MetodoPago } from "./comprobantes-produccion-reglas";
import { precioRaro, repartirLoPagado, separarIgv } from "./compra-pagada-reglas";

// «Llegó una compra» (ADR-0614, actividad 5; nació como P03 del «Análisis del Taller», Felipe 2026-11-02). Puro: sin React ni red.
//
// CONTRATO
//   PROMETE: decir qué falta antes de guardar una compra de insumo con su proveedor y su deuda (proveedor, papel, vencimiento o pago), calcular sus totales como los redondea la base y armar lo que se le
//            manda a `retail.registrar_compra_de_insumos` (que registra factura + un lote por línea en una transacción).
//   ASUME:   es un espejo de lo que ya exige la base (`registrar_comprobante_produccion` y `recibir_comprobante_produccion`): una regla que la base no tenga NO se inventa aquí; la base vuelve a exigir todo.
//   NO HACE: no valida cantidad ni costo (lo hace `ingresoListo`, que ya existe) ni cuentas de pago (las trae `MediosDePago`).

export type TipoPapel = "factura" | "boleta" | "nota_venta";

/** Un medio de pago ya con su monto leído (lo arma `mediosParaRpc`). */
export type MedioDeCompra = { metodo: MetodoPago; monto: number; /** El día del pago, `aaaa-mm-dd`: el de la compra. Sin dato, la base pone hoy. */ fecha?: string; referencia?: string; cuenta_id?: string };

export type CompraDeInsumo = {
  proveedorId: string;
  tipo: TipoPapel;
  serie: string;
  numero: string;
  /** «Todavía no tengo el papel»: la base la registra como nota de venta provisional (serie S/P). */
  sinPapel: boolean;
  /** «Ya la pagué» (al contado) o «Queda por pagar» (a crédito). */
  pagada: boolean;
  emision: string;
  vence: string;
  lineas: readonly LineaDelLibro[];
  /** Lo que dice el papel, sin IGV (lo escrito en kilos o rollos × su precio). Sin dato, la suma de las líneas. */
  subtotalDelPapel?: number;
  /** Lo que la persona dijo que costó la compra, con IGV si es factura («Sé el total», ADR-0707). Con dato, es lo que se debe en una factura. */
  totalDelPapel?: number;
  medios: MedioDeCompra[];
};

/** Una línea ya en la unidad del libro (metros, unidades): lo que entra al lote. */
export type LineaDelLibro = {
  insumoId: string;
  cantidad: number;
  /** Por unidad del libro, sin IGV, a 4 decimales. */
  costoUnitario: number;
  codigoLote?: string;
  /** «100 kg × 3.47 m/kg», si se compró en otra unidad. */
  nota?: string;
};

/** Cómo se escribe una línea en la hoja: en la unidad en que se compró. */
export type LineaEscrita = {
  clave: string;
  insumoId: string;
  como: "libro" | "kilo" | "rollo";
  cantidad: string;
  precio: string;
  /** Metros por kilo o por rollo. Sale de la ficha y se corrige si lo medido fue otro. */
  rinde: string;
  codigoLote: string;
};

/** Lo mismo que redondea la base: el subtotal por línea a centavos y el IGV solo en una factura. */
export function totalesDeCompra(cantidad: number, costoUnitario: number, tipo: TipoPapel): { subtotal: number; igv: number; total: number } {
  return totalesDeLineas([{ cantidad, costoUnitario }], tipo);
}

/** Los totales de todas las líneas, como los calcula la base. */
export function totalesDeLineas(lineas: readonly Pick<LineaDelLibro, "cantidad" | "costoUnitario">[], tipo: TipoPapel): { subtotal: number; igv: number; total: number } {
  const subtotal = redondear2(lineas.reduce((s, l) => s + redondear2(l.cantidad * l.costoUnitario), 0));
  const igv = tipo === "factura" ? redondear2((subtotal * IGV_PORCENTAJE) / 100) : 0;
  return { subtotal, igv, total: redondear2(subtotal + igv) };
}

/**
 * Lo que se debe. En una factura manda el papel: 100 kg a S/ 18 son S/ 1,800, aunque en metros, con el costo a 4 decimales, la cuenta dé S/ 1,799.99.
 * Sin IGV, la base exige que el total sea la suma de las líneas: ahí puede quedar un centavo de diferencia con el papel.
 */
export function totalAPagar(c: Pick<CompraDeInsumo, "lineas" | "subtotalDelPapel" | "totalDelPapel" | "tipo" | "sinPapel">): number {
  const tipo = c.sinPapel ? "nota_venta" : c.tipo;
  const deLineas = totalesDeLineas(c.lineas, tipo);
  // «Sé el total»: se debe lo que la persona escribió. `compraPorTotal` solo lo entrega si las líneas, como las redondea la base, suman
  // justo ese total sin IGV; en una factura la base acepta el total del papel con un céntimo de holgura por línea.
  if (c.totalDelPapel !== undefined) return c.totalDelPapel;
  if (tipo !== "factura" || c.subtotalDelPapel === undefined) return deLineas.total;
  return totalesDeCompra(1, c.subtotalDelPapel, "factura").total;
}

/** Emisión + el plazo de crédito del proveedor; sin plazo, 30 días. Fechas `aaaa-mm-dd` (el día de Lima ya viene escrito, sin zonas). */
export function vencimientoPorDefecto(emision: string, plazoDias: number | null): string {
  const [a, m, d] = emision.split("-").map(Number);
  const fecha = new Date(Date.UTC(a, m - 1, d + (plazoDias && plazoDias > 0 ? plazoDias : 30)));
  return fecha.toISOString().slice(0, 10);
}

export type ProblemaDeCompra = { campo: "lineas" | "proveedor" | "documento" | "vencimiento" | "pago"; texto: string };

/** Lo que falta para poder guardar, en el orden de la hoja. Nada de lo que ya está bien aparece. */
export function problemasDeCompra(c: CompraDeInsumo): ProblemaDeCompra[] {
  const p: ProblemaDeCompra[] = [];
  if (c.proveedorId.trim() === "") p.push({ campo: "proveedor", texto: "Elige a quién se la compraste: sin proveedor no hay a quién pagarle." });
  if (!c.sinPapel && (c.serie.trim() === "" || c.numero.trim() === "")) p.push({ campo: "documento", texto: "Escribe la serie y el número del papel, o marca «Todavía no tengo el papel»." });
  if (c.pagada) {
    const suma = redondear2(c.medios.reduce((s, m) => s + m.monto, 0));
    if (c.medios.length === 0 || suma !== totalAPagar(c)) p.push({ campo: "pago", texto: "Los medios de pago tienen que sumar justo lo que se pagó." });
  } else if (c.vence.trim() === "" || c.vence < c.emision) {
    p.push({ campo: "vencimiento", texto: c.vence.trim() === "" ? "Escribe cuándo vence: queda por pagar." : "El vencimiento no puede ser anterior a la emisión del papel." });
  }
  return p;
}

/** Lo que se le manda a `registrar_compra_de_insumos`. Los textos vacíos no se mandan (la base los toma como «no hay»). */
export function argsDeCompra(c: CompraDeInsumo, ids: { tallerId: string; nota: string; token: string }) {
  const esFactura = !c.sinPapel && c.tipo === "factura";
  return {
    p_ubicacion_id: ids.tallerId,
    p_proveedor_id: c.proveedorId,
    p_lineas: c.lineas.map((l) => ({
      insumo_id: l.insumoId,
      cantidad: l.cantidad,
      costo_unitario: l.costoUnitario,
      codigo_lote: l.codigoLote?.trim() || undefined,
      nota: l.nota,
    })),
    p_tipo: c.tipo,
    p_serie: c.sinPapel ? undefined : c.serie.trim() || undefined,
    p_numero: c.sinPapel ? undefined : c.numero.trim() || undefined,
    p_sin_papel: c.sinPapel,
    p_condicion: c.pagada ? "contado" : "credito",
    p_fecha_emision: c.emision,
    p_fecha_vencimiento: c.pagada ? undefined : c.vence,
    p_igv_porcentaje: IGV_PORCENTAJE,
    p_pago: c.pagada ? c.medios : undefined,
    p_nota: ids.nota.trim() || undefined,
    p_token: ids.token,
    p_total: esFactura ? totalAPagar(c) : undefined,
  };
}

const redondear3 = (n: number) => Math.round(n * 1000) / 1000;
const redondear4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Pasa una línea a la unidad del libro. 100 kg a S/ 18 con un rinde de 3.47 m/kg son 347 m a S/ 5.1873 el metro.
 * `null` si falta algo o no se entiende: la hoja lo dice por `problemasDeLineas`.
 */
export function lineaAlLibro(l: LineaEscrita, leer: Leer): LineaDelLibro | null {
  const precio = leer.precio(l.precio);
  const enLibro = cantidadAlLibro(l, leer);
  if (l.insumoId === "" || enLibro === null || precio === null || !(precio >= 0)) return null;
  const base = { insumoId: l.insumoId, codigoLote: l.codigoLote };
  if (l.como === "libro") return { ...base, cantidad: enLibro.cantidad, costoUnitario: precio };
  const q = leer.cantidad(l.cantidad)!;
  return { ...base, cantidad: enLibro.cantidad, costoUnitario: redondear4((q * precio) / enLibro.cantidad), nota: enLibro.nota };
}

type Leer = { cantidad: (t: string) => number | null; precio: (t: string) => number | null };

/** Lo escrito en una línea, en la unidad del libro, sin mirar el precio: 100 kg con un rinde de 3.47 m/kg son 347 m. `null` si falta algo. */
export function cantidadAlLibro(l: LineaEscrita, leer: Pick<Leer, "cantidad">): { cantidad: number; nota?: string } | null {
  const q = leer.cantidad(l.cantidad);
  if (q === null || !(q > 0)) return null;
  if (l.como === "libro") return { cantidad: q };
  const rinde = leer.cantidad(l.rinde);
  if (rinde === null || !(rinde > 0)) return null;
  const metros = redondear3(q * rinde);
  if (!(metros > 0)) return null;
  const unidad = l.como === "kilo" ? "kg" : "rollo" + (q === 1 ? "" : "s");
  const factor = l.como === "kilo" ? "m/kg" : "m/rollo";
  return { cantidad: metros, nota: `${q} ${unidad} × ${rinde} ${factor}` };
}

// «Sé el total» (ADR-0707, actividad 1b). Quien compra sabe cuánto llegó de cada color y cuánto costó todo; el precio por metro sin IGV lo
// saca la hoja. Cada línea se lleva su parte en proporción a su cantidad, así que todas tienen que medirse igual (metros con metros).

export type LineaPorTotal = LineaDelLibro & {
  clave: string;
  /** Su parte del total, sin IGV. */
  importe: number;
  /** El precio que salió se ve raro (un aviso, nunca un freno). Solo en telas. */
  raro: ReturnType<typeof precioRaro>;
};

export type CompraPorTotal = { ok: true; lineas: LineaPorTotal[]; costo: number; igv: number } | { ok: false; problemas: ProblemaPorTotal[] };

export type ProblemaPorTotal = { campo: "lineas" | "total"; texto: string };

/** De cada insumo, lo que la cuenta necesita saber: en qué se mide, si es tela y a cuánto entró la última vez. */
export type DatoDeInsumo = { unidad: string; esTela: boolean; ultimoCosto?: number | null };

/**
 * Arma las líneas del libro a partir de las cantidades y del total. `conIgv`: el total trae IGV (hay factura en la mano).
 * Lo que devuelve en `problemas` es lo que falta, en el orden de la hoja; la base vuelve a exigir todo.
 */
export function compraPorTotal(
  lineas: readonly LineaEscrita[],
  total: number | null,
  conIgv: boolean,
  leer: Pick<Leer, "cantidad">,
  datoDe: (insumoId: string) => DatoDeInsumo | null,
): CompraPorTotal {
  const p: ProblemaPorTotal[] = [];
  if (lineas.length === 0) p.push({ campo: "lineas", texto: "Agrega al menos una línea." });
  if (lineas.some((l) => l.insumoId === "")) p.push({ campo: "lineas", texto: "Elige qué llegó en cada línea." });
  const elegidos = lineas.map((l) => l.insumoId).filter(Boolean);
  if (new Set(elegidos).size !== elegidos.length) p.push({ campo: "lineas", texto: "Cada insumo va una sola vez." });
  const cantidades = lineas.map((l) => (l.insumoId === "" ? null : cantidadAlLibro(l, leer)));
  if (lineas.some((l, i) => l.insumoId !== "" && cantidades[i] === null)) p.push({ campo: "lineas", texto: "Escribe cuánto llegó en cada línea, y el rinde si la compraste por kilo o por rollo." });
  // Metros con metros y tela con tela: una cinta que se mide en metros no cuesta lo que la tela.
  const unidades = new Set(elegidos.map((id) => `${datoDe(id)?.unidad ?? ""}|${datoDe(id)?.esTela ?? ""}`));
  if (unidades.size > 1) p.push({ campo: "lineas", texto: "El total se reparte entre cosas que se miden igual: con telas y avíos juntos, escribe el precio de cada uno." });
  if (total === null || !(total > 0)) p.push({ campo: "total", texto: "Escribe el total de la compra." });
  if (p.length > 0 || total === null) return { ok: false, problemas: p };

  const { costo, igv } = separarIgv(total, conIgv ? "si" : "no");
  const reparto = repartirLoPagado(
    lineas.map((l, i) => ({ clave: l.clave, cantidad: cantidades[i]!.cantidad })),
    costo,
  );
  if (!reparto.ok) return { ok: false, problemas: [{ campo: "total", texto: "El total es muy chico para repartirlo entre las líneas: revísalo." }] };
  // La base guarda un costo por unidad a 4 decimales, no el importe. Con más de 100 unidades en una línea puede no existir un costo que
  // devuelva justo su parte: la base registraría otro total (o rechazaría la factura). Mejor decirlo aquí que guardar un total distinto.
  if (!reparto.cuadra) return { ok: false, problemas: [{ campo: "total", texto: "Con tanta cantidad este total no sale exacto: elige «El precio de cada uno» y escríbelo." }] };
  return {
    ok: true,
    costo,
    igv,
    lineas: lineas.map((l, i) => {
      const parte = reparto.partes[i]!;
      const dato = datoDe(l.insumoId);
      return {
        clave: l.clave,
        insumoId: l.insumoId,
        cantidad: cantidades[i]!.cantidad,
        costoUnitario: parte.costoUnitario,
        codigoLote: l.codigoLote,
        nota: cantidades[i]!.nota,
        importe: parte.importe,
        raro: dato?.esTela ? precioRaro(parte.costoUnitario, dato.ultimoCosto) : null,
      };
    }),
  };
}

/** Lo que dice el papel, sin IGV: lo escrito × su precio, sin pasar por metros. */
export function subtotalDelPapel(lineas: readonly LineaEscrita[], leer: { cantidad: (t: string) => number | null; precio: (t: string) => number | null }): number {
  return redondear2(lineas.reduce((s, l) => s + redondear2((leer.cantidad(l.cantidad) ?? 0) * (leer.precio(l.precio) ?? 0)), 0));
}

/** Qué le falta a la lista de líneas, en una frase. Vacío si se puede guardar. */
export function problemasDeLineas(lineas: readonly LineaEscrita[], leer: { cantidad: (t: string) => number | null; precio: (t: string) => number | null }): string[] {
  const p: string[] = [];
  if (lineas.length === 0) p.push("Agrega al menos una línea.");
  if (lineas.some((l) => l.insumoId === "")) p.push("Elige qué llegó en cada línea.");
  const elegidos = lineas.map((l) => l.insumoId).filter(Boolean);
  if (new Set(elegidos).size !== elegidos.length) p.push("Cada insumo va una sola vez: si llegó a dos precios, regístralo en dos compras.");
  if (lineas.some((l) => l.insumoId !== "" && lineaAlLibro(l, leer) === null)) p.push("Escribe la cantidad y el precio de cada línea, y el rinde si la compraste por kilo o por rollo.");
  return p;
}
