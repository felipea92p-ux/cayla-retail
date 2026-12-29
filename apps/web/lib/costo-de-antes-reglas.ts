// El costo de antes, al lado de la caja del costo cuando se recibe una prenda que ya existe (Felipe 2026-12-29: «al lado, caja vacía»).
//
// CONTRATO
//   PROMETE: dice cuánto costó la prenda la última vez y cuándo o, si nunca se registró una compra, lo que dice su ficha; y qué monto pone
//            «Costó igual». Un 0 no es un costo: es que no se sabe, y no se dice nada.
//   ASUME:   las compras vienen de `fn_costo_de_la_prenda` (la misma lectura de Historial ▸ Costo: sin las deshechas y con lo corregido) y los
//            costos de la ficha, de `fn_precio_referencia`, uno por cada talla o color que entra.
//            Una compra con factura se guarda SIN el IGV (S/ 38.14 por una falda de S/ 45) y aquí se dice lo que se pagó, que es lo que la persona
//            va a escribir.
//   NO HACE: no escribe el costo en la caja: quien recibe lo confirma. Si viniera puesto, una subida de precio pasaría sin que nadie la mire.
//
// Por qué la última compra y no el costo de hoy: el de hoy es un PROMEDIO de lo que había y lo que llegó, y puede ser un monto que nadie pagó
// (Pantalón Cayla Lino: se compró a S/ 28 y a S/ 45, y su ficha dice S/ 32.25 en unas tallas y S/ 40.75 en otras).

import type { CostoPrenda } from "./costo-prenda-reglas";
import type { ReferenciasDeCosto } from "./referencia-de-costo";
import { hoyLima } from "./fechas-lima";
import { diaLargo, etiquetaDia } from "./historial-prenda-reglas";

export type UltimaCompra = { costo: number; fecha: string };

export type CostoDeAntes = ({ de: "compra" } & UltimaCompra) | { de: "ficha"; desde: number; hasta: number };

/** La última compra de la prenda. Lo que hizo el Taller no cuenta: es lo que costó fabricarla, no lo que se le pagó a un proveedor. */
export function ultimaCompraDe(c: CostoPrenda | null): UltimaCompra | null {
  const ultima = (c?.compras ?? []).filter((x) => x.origen === "compra" && x.costoLlegaron > 0).at(-1);
  return ultima ? { costo: ultima.costoLlegaron, fecha: ultima.fecha } : null;
}

const aCentimos = (n: number) => Math.round(n * 100) / 100;

/** Lo que se pagó por algo que quedó guardado sin IGV: de los montos que dan ese neto, el más redondo (38.14 → 45, no 45.01). */
export function pagadoConFactura(neto: number, tasaIgv: number): number {
  const conIgv = neto * (1 + tasaIgv);
  for (const redondeo of [1, 10]) {
    const monto = Math.round(conIgv * redondeo) / redondeo;
    if (aCentimos(monto / (1 + tasaIgv)) === aCentimos(neto)) return monto;
  }
  return aCentimos(conIgv);
}

/**
 * Lo que se dice al lado de la caja: la última compra o, sin ninguna, lo que dice la ficha de las tallas y colores que entran.
 *
 * La última compra fue con factura si el costo de hoy «en la base del papel» (`fn_costo_anterior_en_papel`: le suma el IGV solo si su última entrada
 * fue con factura) es justo lo guardado más el IGV. Si después se mezcló con otra compra, la última ya no es esa y no hace falta.
 */
export function costoDeAntes(ultima: UltimaCompra | null, varianteIds: readonly string[], refs: Pick<ReferenciasDeCosto, "anterior" | "tasaIgv">): CostoDeAntes | null {
  const enPapel = varianteIds.map((id) => refs.anterior[id]);
  if (ultima) {
    const conFactura = refs.tasaIgv > 0 && enPapel.includes(aCentimos(ultima.costo * (1 + refs.tasaIgv)));
    return { de: "compra", fecha: ultima.fecha, costo: conFactura ? pagadoConFactura(ultima.costo, refs.tasaIgv) : ultima.costo };
  }
  const costos = enPapel.filter((n): n is number => typeof n === "number" && n > 0);
  return costos.length > 0 ? { de: "ficha", desde: Math.min(...costos), hasta: Math.max(...costos) } : null;
}

/** El monto que pone «Costó igual». `null`: las tallas tienen costos distintos y un toque no puede poner los dos. */
export function montoDeAntes(a: CostoDeAntes): number | null {
  if (a.de === "compra") return a.costo;
  return a.desde === a.hasta ? a.desde : null;
}

/** «hoy», «ayer», «el 3 de diciembre» (y el año, si es otro). */
function cuando(fecha: string, hoy: string): string {
  const dia = etiquetaDia(fecha, hoy);
  if (dia === "Hoy" || dia === "Ayer") return dia.toLowerCase();
  const anio = hoyLima(new Date(fecha)).slice(0, 4);
  return `el ${diaLargo(fecha)}${anio === hoy.slice(0, 4) ? "" : ` de ${anio}`}`;
}

/** La frase, en sus tres pedazos: el monto va en otro tono. `hoy` = `aaaa-mm-dd` en Lima. */
export function fraseDelCostoDeAntes(a: CostoDeAntes, hoy: string, soles: (n: number) => string): { antes: string; monto: string; despues: string } {
  if (a.de === "compra") return { antes: "La última vez costó", monto: soles(a.costo), despues: `, ${cuando(a.fecha, hoy)}.` };
  return { antes: a.desde === a.hasta ? "En su ficha cuesta" : "En su ficha cuesta de", monto: a.desde === a.hasta ? soles(a.desde) : `${soles(a.desde)} a ${soles(a.hasta)}`, despues: "." };
}
