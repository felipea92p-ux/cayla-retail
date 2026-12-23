// Reglas puras del comprobante IMPRESO de una venta (ticket de 80 mm de la térmica).
// Sin DOM, sin React, sin `createClient`: lo que la pantalla y la impresora dibujan sale de
// acá, así se prueba sin navegador ni impresora.
//
// De dónde salen los números: de la MISMA venta que la cajera acaba de cobrar (ítems, descuentos
// y pagos del ticket) más lo que la base asignó (serie, número, fecha). No se recalcula nada
// aparte: `subtotal + IGV = total` al centavo con la misma cuenta que emite el comprobante
// (`desgloseIgv`), y la suma de los importes de las líneas ES el total.

import type { MetodoPagoVenta } from "@cayla-retail/shared";
import { CODIGO_SUNAT_DOCUMENTO, llevaDocumento, type TipoDocComprobante } from "./documento-comprobante-reglas";
import { desgloseIgv, vueltoDe, type PagoAplicado } from "./vender-reglas";

/** Solo lo que Vender emite hoy. Una nota de venta (sin valor tributario) no existe todavía
 *  como opción en la pantalla — ver ADR-0114. */
// Lo que se imprime al cobrar. La nota de venta (ADR-0164) no es un comprobante de pago: mismo papel, pero sin
// IGV desglosado, sin QR de SUNAT y con la leyenda «Documento sin valor tributario» (`desglosaIgv`).
export type TipoReciboFiscal = "boleta" | "factura" | "nota_venta";

/** Si el papel separa el IGV y lleva lo que SUNAT pide (QR, «representación impresa»). La nota de venta no. */
export const desglosaIgv = (tipo: TipoReciboFiscal): boolean => tipo !== "nota_venta";
/** El documento de quien compra, como lo guarda el comprobante (con carné y pasaporte desde ADR-0288 D-3). */
export type TipoDocCliente = TipoDocComprobante;

export type LineaRecibo = {
  cantidad: number;
  descripcion: string;
  codigo: string | null;
  /** «M · Negro»: talla y color, solo para el A4 (el ticket no lo imprime). Ausente si no se sabe. */
  detalle?: string;
  precioUnitario: number;
  descuentoUnitario: number;
  /** cantidad × (precio − descuento), a 2 decimales. */
  importe: number;
};

export type PagoRecibo = { metodo: MetodoPagoVenta; monto: number; recibido: number | null; vuelto: number };

export type ReciboVenta = {
  tipo: TipoReciboFiscal;
  serie: string;
  numero: number;
  /** ISO de `comprobantes.created_at`. */
  emitidoEn: string;
  /** La tienda donde se vendió («Tienda Lima»). */
  sede: string;
  cliente: { tipoDoc: TipoDocCliente; numDoc: string | null; nombre: string | null };
  lineas: LineaRecibo[];
  subtotal: number;
  igv: number;
  total: number;
  pagos: PagoRecibo[];
  /** Lo que no se cobró por redondear el efectivo al múltiplo de S/ 0.10, hacia abajo (ADR-0311): de 0.00 a 0.09, y 0 o ausente sin
   *  redondeo. NO es una forma de pago ni toca el comprobante: `total`, `igv`, `subtotal` y el QR de SUNAT son por el precio exacto.
   *  `pagos` trae el efectivo ya redondeado, así que `Σ pagos + redondeo = total`. */
  redondeo?: number;
  vueltoTotal: number;
  /** Quién atendió a la clienta (nombre corto), si la caja lo sabe. Ausente/`null` en las ventas anteriores o sin elección. */
  atendio?: string | null;
  /** El cupón del Club que usó la venta (programa de puntos): el descuento de cada prenda ya lo trae (es el TOTAL de `venta_items`), y
   *  el papel dice cuánto de eso es del cupón. Ausente/`null` sin cupón o en una reimpresión (el historial no lo lee todavía). */
  cupon?: { monto: number } | null;
  /** El comprobante nuevo de un cambio con diferencia (ADR-0671): no se pagó solo con plata. Su forma de pago es la prenda devuelta (la
   *  nota de crédito sobre la compra) más lo cobrado de diferencia, o menos lo que se le devolvió. `pagos` va vacío. Ausente en una venta. */
  cambio?: PagoDelCambio | null;
};

/** Cómo se pagó el comprobante nuevo de un cambio: `credito.monto + Σ cobrado − Σ devuelto = total`, al céntimo (`armarReciboDeCambio`). */
export type PagoDelCambio = {
  /** «Nota de crédito BC05-000012» (o la compra, si la nota todavía espera a SUNAT) y lo que vale lo devuelto. */
  credito: { texto: string; monto: number };
  /** La diferencia que se cobró, un renglón por medio (ADR-0753). Vacía si no se cobró nada. */
  cobrado: { metodo: MetodoPagoVenta; monto: number }[];
  /** Lo que se le devolvió al cliente porque lo nuevo vale menos, un renglón por medio. */
  devuelto: { metodo: MetodoPagoVenta; monto: number }[];
  /** El pie del papel: «Cambio de Boleta B001-000002 · Nota de crédito BC01-000001». */
  referencia: string;
};

const redondear2 = (n: number) => Math.round(n * 100) / 100;

/** Cómo se llama cada medio de pago frente a la clienta (en pantalla y en el papel). */
export const NOMBRE_METODO: Record<MetodoPagoVenta, string> = {
  efectivo: "Efectivo",
  tarjeta: "Tarjeta",
  qr: "QR",
  yape: "Yape",
  plin: "Plin",
  transferencia: "Transferencia",
};

/** El nombre de un medio en una ficha muy angosta: «Transferencia» no cabe entera a un tamaño legible. La hoja de cobro de Vender lleva
 *  los dos nombres y su CSS (`.hoja-cobro-nombre-corto`) muestra el corto bajo 6 rem de ficha (una tablet a 1024 px); la grilla de cinco
 *  medios de Apartados (unos 50 px por ficha) lleva solo el corto. */
export const NOMBRE_CORTO: Partial<Record<MetodoPagoVenta, string>> = { transferencia: "Transf." };

/** Cómo se nombra un medio dentro de una frase: las marcas con mayúscula, lo demás en minúscula («Venta · efectivo», «Con Yape»). */
const MEDIO_EN_FRASE: Record<string, string> = { efectivo: "efectivo", tarjeta: "tarjeta", yape: "Yape", plin: "Plin", transferencia: "transferencia", qr: "QR" };
export const medioEnFrase = (metodo: string): string => MEDIO_EN_FRASE[metodo] ?? metodo;

/** Cómo se dice el redondeo del efectivo en el papel y en las pantallas de la venta (ADR-0311). */
export const TEXTO_REDONDEO = "Redondeo de efectivo";
export const LEY_REDONDEO = "Ley 29571: el efectivo se cobra al múltiplo de S/\u00a00.10, hacia abajo";
/** Lo mismo, corto: una línea del ticket de 80 mm no pasa de ~44 caracteres sin salirse del papel. */
export const LEY_REDONDEO_TICKET = "Ley 29571: múltiplo de S/\u00a00.10, hacia abajo";

/** `B001-000002`: el mismo formato de 6 dígitos que ya muestra el resto de la app. */
export function textoNumeroRecibo(r: { serie: string; numero: number }): string {
  return `${r.serie}-${String(r.numero).padStart(6, "0")}`;
}

export const TITULO_DOCUMENTO: Record<TipoReciboFiscal, string> = {
  boleta: "BOLETA DE VENTA ELECTRÓNICA",
  factura: "FACTURA ELECTRÓNICA",
  nota_venta: "NOTA DE VENTA",
};

export function armarRecibo(entrada: {
  comprobante: { tipo: TipoReciboFiscal; serie: string; numero: number; created_at: string };
  sede: string;
  cliente: ReciboVenta["cliente"];
  lineas: { cantidad: number; referencia: string; codigo: string | null; precioUnitario: number; descuentoUnitario: number; detalle?: string }[];
  /** Los pagos TAL COMO SE REGISTRARON: con el efectivo ya redondeado si hubo redondeo. */
  pagos: readonly PagoAplicado[];
  /** Lo que no se cobró por redondear el efectivo (ADR-0311). Ausente o 0 sin redondeo. */
  redondeo?: number;
  tasaIgv: number;
  /** Nombre y apellido de quien atendió; ver `atendioDelTicket` en `vender-reglas.ts`. */
  atendio?: string | null;
  /** El cupón del Club usado en esta venta: las líneas ya traen su descuento total (con la parte del cupón). */
  cupon?: { monto: number } | null;
}): ReciboVenta {
  const lineas: LineaRecibo[] = entrada.lineas.map((l) => ({
    cantidad: l.cantidad,
    descripcion: l.referencia,
    codigo: l.codigo,
    ...(l.detalle ? { detalle: l.detalle } : {}),
    precioUnitario: l.precioUnitario,
    descuentoUnitario: l.descuentoUnitario,
    importe: redondear2(l.cantidad * (l.precioUnitario - l.descuentoUnitario)),
  }));
  const total = redondear2(lineas.reduce((acc, l) => acc + l.importe, 0));
  // 1A (Felipe, 2026-09-22): la clienta paga lo mismo; la nota de venta solo no separa el IGV.
  const { subtotal, igv } = desglosaIgv(entrada.comprobante.tipo) ? desgloseIgv(total, entrada.tasaIgv) : { subtotal: total, igv: 0 };
  // Solo los medios que cubrieron algo: una fila en 0 no se cobró por ahí.
  const pagos: PagoRecibo[] = entrada.pagos
    .filter((p) => p.monto > 0)
    .map((p) => ({ metodo: p.metodo, monto: p.monto, recibido: p.recibido ?? null, vuelto: vueltoDe(p) }));
  return {
    tipo: entrada.comprobante.tipo,
    serie: entrada.comprobante.serie,
    numero: entrada.comprobante.numero,
    emitidoEn: entrada.comprobante.created_at,
    sede: entrada.sede,
    cliente: entrada.cliente,
    lineas,
    subtotal,
    igv,
    total,
    pagos,
    redondeo: redondear2(Math.max(0, entrada.redondeo ?? 0)),
    vueltoTotal: redondear2(pagos.reduce((acc, p) => acc + p.vuelto, 0)),
    atendio: entrada.atendio ?? null,
    cupon: entrada.cupon && entrada.cupon.monto > 0 ? entrada.cupon : null,
  };
}

/**
 * El papel del comprobante nuevo de un cambio con diferencia (ADR-0671). Las cifras son las del comprobante que emitió la base (subtotal,
 * IGV y total: no se recalculan), y las líneas, sus ítems. La forma de pago se arma para que sume el total: lo devuelto vale
 * `total − diferencia` (lo que pagó por la prenda que trajo), y la diferencia se cobró (o se devolvió) con sus medios.
 */
export function armarReciboDeCambio(entrada: {
  comprobante: { tipo: TipoReciboFiscal; serie: string; numero: number; created_at: string; subtotal: number; igv: number; total: number };
  sede: string;
  cliente: ReciboVenta["cliente"];
  lineas: { cantidad: number; referencia: string; codigo: string | null; precioUnitario: number; descuentoUnitario: number; detalle?: string }[];
  /** Qué respalda lo devuelto: «Nota de crédito BC05-000012». */
  credito: string;
  /** Lo que se cobró (positiva) o se devolvió (negativa) por la diferencia. */
  diferencia: number;
  /** Con qué medios se movió esa diferencia, en positivo: suman su valor. */
  pagos: readonly { metodo: MetodoPagoVenta; monto: number }[];
  atendio?: string | null;
  /** El documento de la compra que se cambió («Boleta B001-000002»), para el pie del papel. */
  compra?: string | null;
}): ReciboVenta {
  const lineas: LineaRecibo[] = entrada.lineas.map((l) => ({
    cantidad: l.cantidad,
    descripcion: l.referencia,
    codigo: l.codigo,
    ...(l.detalle ? { detalle: l.detalle } : {}),
    precioUnitario: l.precioUnitario,
    descuentoUnitario: l.descuentoUnitario,
    importe: redondear2(l.cantidad * (l.precioUnitario - l.descuentoUnitario)),
  }));
  const total = redondear2(entrada.comprobante.total);
  const diferencia = redondear2(entrada.diferencia);
  const fiscal = desglosaIgv(entrada.comprobante.tipo);
  return {
    tipo: entrada.comprobante.tipo,
    serie: entrada.comprobante.serie,
    numero: entrada.comprobante.numero,
    emitidoEn: entrada.comprobante.created_at,
    sede: entrada.sede,
    cliente: entrada.cliente,
    lineas,
    subtotal: fiscal ? redondear2(entrada.comprobante.subtotal) : total,
    igv: fiscal ? redondear2(entrada.comprobante.igv) : 0,
    total,
    pagos: [],
    redondeo: 0,
    vueltoTotal: 0,
    atendio: entrada.atendio ?? null,
    cupon: null,
    cambio: {
      credito: { texto: entrada.credito, monto: redondear2(total - diferencia) },
      cobrado: diferencia > 0 ? entrada.pagos.map(({ metodo, monto }) => ({ metodo, monto })) : [],
      devuelto: diferencia < 0 ? entrada.pagos.map(({ metodo, monto }) => ({ metodo, monto })) : [],
      referencia: [entrada.compra ? `Cambio de ${entrada.compra}` : "Cambio", entrada.credito].filter(Boolean).join(" · "),
    },
  };
}

/** Fecha y hora en Lima, sin importar la zona del equipo ni la del servidor. */
export function fechaHoraLima(iso: string): { fecha: string; hora: string; fechaIso: string } {
  const d = new Date(iso);
  const zona = "America/Lima";
  return {
    fecha: d.toLocaleDateString("es-PE", { timeZone: zona, day: "2-digit", month: "2-digit", year: "numeric" }),
    hora: d.toLocaleTimeString("es-PE", { timeZone: zona, hour: "2-digit", minute: "2-digit", hour12: false }),
    fechaIso: d.toLocaleDateString("en-CA", { timeZone: zona }),
  };
}

/**
 * Texto del QR del comprobante, en el orden que SUNAT pide para su representación impresa:
 * RUC emisor | tipo (01 factura, 03 boleta) | serie | correlativo | IGV | total | fecha |
 * tipo de documento del cliente (catálogo 06: 1 DNI, 4 carné de extranjería, 6 RUC, 7 pasaporte; «-» sin documento) |
 * número | (cierra con «|»).
 * Con esto quien escanee puede cotejar el documento aunque nuestro sistema no responda.
 */
export function textoQrSunat(r: ReciboVenta, rucEmisor: string): string {
  const cli = r.cliente;
  // La guarda va dentro del ternario (y no en una constante aparte) para que TypeScript sepa que el tipo no es «sin documento».
  const codigoDoc = llevaDocumento(cli.tipoDoc, cli.numDoc) ? CODIGO_SUNAT_DOCUMENTO[cli.tipoDoc] : null;
  return [
    rucEmisor,
    r.tipo === "factura" ? "01" : "03",
    r.serie,
    String(r.numero).padStart(8, "0"),
    r.igv.toFixed(2),
    r.total.toFixed(2),
    fechaHoraLima(r.emitidoEn).fechaIso,
    codigoDoc ?? "-",
    codigoDoc ? cli.numDoc : "-",
    "",
  ].join("|");
}

// ---- «SON: … CON 81/100 SOLES» ------------------------------------------------------------

const UNIDADES = [
  "", "UNO", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE", "DIEZ", "ONCE", "DOCE", "TRECE",
  "CATORCE", "QUINCE", "DIECISEIS", "DIECISIETE", "DIECIOCHO", "DIECINUEVE", "VEINTE", "VEINTIUNO", "VEINTIDOS",
  "VEINTITRES", "VEINTICUATRO", "VEINTICINCO", "VEINTISEIS", "VEINTISIETE", "VEINTIOCHO", "VEINTINUEVE",
];
const DECENAS = ["", "", "", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA", "OCHENTA", "NOVENTA"];
const CENTENAS = ["", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS", "SEISCIENTOS", "SETECIENTOS", "OCHOCIENTOS", "NOVECIENTOS"];

/** 1..999 */
function menorDeMil(n: number): string {
  if (n === 100) return "CIEN";
  const c = Math.floor(n / 100);
  const r = n % 100;
  const partes = [CENTENAS[c]];
  if (r > 0) {
    if (r < 30) partes.push(UNIDADES[r]);
    else {
      const d = Math.floor(r / 10);
      const u = r % 10;
      partes.push(u ? `${DECENAS[d]} Y ${UNIDADES[u]}` : DECENAS[d]);
    }
  }
  return partes.filter(Boolean).join(" ");
}

/** 0..999 999 */
function enLetras(n: number): string {
  if (n === 0) return "CERO";
  const miles = Math.floor(n / 1000);
  const resto = n % 1000;
  const partes: string[] = [];
  if (miles > 0) partes.push(miles === 1 ? "MIL" : `${menorDeMil(miles).replace(/UNO$/, "UN")} MIL`);
  if (resto > 0) partes.push(menorDeMil(resto));
  return partes.join(" ");
}

/** «DOSCIENTOS TREINTA Y NUEVE CON 81/100 SOLES». Sobre un millón imprime las cifras en
 *  número: una venta de tienda de ropa no llega ahí y no vale la pena más tabla. */
export function montoEnLetras(monto: number): string {
  const centavos = Math.round(monto * 100);
  const soles = Math.floor(centavos / 100);
  const resto = String(centavos % 100).padStart(2, "0");
  return `${soles < 1_000_000 ? enLetras(soles) : String(soles)} CON ${resto}/100 SOLES`;
}
