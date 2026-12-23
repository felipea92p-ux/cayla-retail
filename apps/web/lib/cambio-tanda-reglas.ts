// Cambiar VARIAS prendas que trae el cliente en una tanda, con una sola cuenta (ADR-0747, Felipe 2026-12-15) — puro, sin React ni Supabase.
//
// La base guarda una tanda como un cambio de los de siempre por cada prenda que trae (`registrar_cambio_tanda` llama a `registrar_cambio_varias` una
// vez por cada una), y los documentos salen una vez para el conjunto. La pantalla la arma POR TURNOS: «Prenda 1 de 2», «Prenda 2 de 2», cada una con
// su propio motivo, su estado, lo que se lleva por ella (una o varias prendas) y su diferencia: la misma pantalla de un cambio de una prenda, repetida.
// Aquí solo se suma: cada fila se calcula con las mismas reglas de siempre (`derivarReemplazo`, `totalesDelCambio`), la cuenta de la tanda es la suma
// de sus filas, y lo que se manda a la base es exactamente lo que cada fila ya muestra.
//
// Los límites que decidió Felipe: todas las prendas son de la misma boleta, y alguna se lleva algo. Una prenda puede volver SIN llevarse otra por ella
// («traer dos y llevarse una más cara»): su valor se resta de la cuenta del conjunto (`sinReemplazo`). La que se queda con el cliente se saca de la tanda.

import type { LineaVentaReciente } from "./ventas-v2";
import { primerBloqueo, unidadesDisponibles, validarCambio, type Validacion } from "./cambios-reglas";
import { problemaDePagos, usaEfectivo, type PagoDiferencia } from "./cambio-pagos-reglas";
import {
  derivarExtra,
  derivarReemplazo,
  extrasDe,
  salidasParaBase,
  totalesDelCambio,
  totalesSinReemplazo,
  validarPrendasExtra,
  type Reemplazo,
  type SalidaDelCambio,
  type Seleccion,
  type TotalesDelCambio,
  type VarianteCatalogo,
} from "./cambio-reemplazo-reglas";
import { valorPagado } from "./devoluciones-reglas";
import { varianteLegible } from "./cambios-reglas";

/** La base acepta hasta 10 prendas que trae el cliente en una tanda (`registrar_cambio_tanda`). */
export const MAX_PRENDAS_TANDA = 10;

const aCentimos = (n: number) => Math.round(n * 100) / 100;

/** Una prenda que trae el cliente con todo lo que se decidió por ella: lo que se lleva, su estado, su motivo y lo que da su cuenta. */
export type FilaDeTanda = {
  linea: LineaVentaReciente;
  seleccion: Seleccion;
  r: Reemplazo;
  extrasR: Reemplazo[];
  totales: TotalesDelCambio;
  /** Vuelve SIN llevarse otra por ella: su cuenta es menos lo que pagó, y no tiene prenda nueva (ADR-0747). */
  sinReemplazo: boolean;
};

/** Cada prenda que trae, en el orden de `ids`, con su cuenta. Una que ya no está en la boleta o sin selección se descarta. */
export function filasDeLaTanda(
  ids: readonly string[],
  venta: readonly LineaVentaReciente[],
  selecciones: Readonly<Record<string, Seleccion | undefined>>,
  porProducto: Map<string, VarianteCatalogo[]>,
): FilaDeTanda[] {
  return ids.flatMap((id): FilaDeTanda[] => {
    const linea = venta.find((l) => l.ventaItemId === id);
    const seleccion = selecciones[id];
    if (!linea || !seleccion) return [];
    const r = derivarReemplazo(linea, porProducto, seleccion);
    // «Sin reemplazo» solo vale dentro de una tanda (dos o más prendas): con una sola es un cambio de siempre y se ignora.
    if (ids.length >= 2 && seleccion.sinReemplazo === true) {
      return [{ linea, seleccion, r, extrasR: [], totales: totalesSinReemplazo(linea, seleccion.cantidad), sinReemplazo: true }];
    }
    const extrasR = extrasDe(seleccion).map((x) => derivarExtra(linea, porProducto, seleccion, x));
    return [{ linea, seleccion, r, extrasR, totales: totalesDelCambio(linea, seleccion, r, extrasR), sinReemplazo: false }];
  });
}

/** La cuenta de toda la tanda: la suma de sus filas. `pagado` es lo que el cliente pagó por todo lo que trae; `salidas`, todo lo que se lleva. */
export function totalesDeLaTanda(filas: readonly FilaDeTanda[]) {
  const suma = (f: (x: FilaDeTanda) => number) => aCentimos(filas.reduce((n, x) => n + f(x), 0));
  return {
    diferencia: suma((f) => f.totales.diferencia),
    valorNuevo: suma((f) => f.totales.valorNuevo),
    pagado: suma((f) => valorPagado(f.linea, f.seleccion.cantidad)),
    salidas: filas.flatMap((f) => f.totales.salidas) as SalidaDelCambio[],
  };
}


/** Lo que recibe `registrar_cambio_tanda` en `p_cambios`: una entrada por prenda que trae, con su motivo, su estado y lo que se lleva por ella. */
export function paramsDeLaTanda(filas: readonly FilaDeTanda[]) {
  return filas.map((f) => ({
    venta_item_id: f.linea.ventaItemId,
    cantidad: f.seleccion.cantidad,
    condicion: f.r.condicion,
    motivo: f.seleccion.motivo,
    salidas: salidasParaBase(f.totales.salidas),
  }));
}

/** Lo que se sabe de la compra y de la sede para revisar una fila. */
export type ContextoDeRevision = {
  compra: { comprobante: string | null; creadoEn: string; anulada: boolean };
  ahora: Date;
  sede: string;
  cajaAbierta: boolean;
};

/**
 * Las revisiones de UNA prenda que trae, con la diferencia y los pagos que se le pasen (`diferencia`, `pagos`): las mismas de un cambio de
 * una prenda, más las de las otras prendas que se lleva por ella. En una tanda cada fila se revisa con diferencia 0 (la caja es de la cuenta del
 * conjunto, `validarTanda`).
 */
export function validacionesDeLaFila(f: FilaDeTanda, c: ContextoDeRevision & { diferencia: number; pagos: readonly PagoDiferencia[] }): Validacion[] {
  // Una prenda que vuelve sin reemplazo no tiene prenda nueva que revisar: lo demás (compra, plazo, motivo) es lo de siempre.
  if (f.sinReemplazo) {
    return validarCambio({
      venta: c.compra,
      ahora: c.ahora,
      cantidadComprada: f.linea.cantidad,
      disponible: unidadesDisponibles(f.linea),
      motivo: f.seleccion.motivo,
      eligioPrenda: true,
      nueva: { descripcion: "", stockAqui: 1, apartadoAqui: 0, otrasSedes: null, precio: 1 },
      sede: c.sede,
      diferencia: c.diferencia,
      pagos: c.pagos,
      cajaAbierta: c.cajaAbierta,
    }).map((v) => (v.clave === "stock" ? { clave: "stock", estado: "ok" as const, titulo: "Su valor se resta de la cuenta" } : v));
  }
  return validarCambio({
    venta: c.compra,
    ahora: c.ahora,
    cantidadComprada: f.linea.cantidad,
    disponible: unidadesDisponibles(f.linea),
    motivo: f.seleccion.motivo,
    eligioPrenda: f.r.eligioTodo,
    nueva: f.r.varianteNueva
      ? {
          descripcion: f.r.descripcionNueva,
          stockAqui: f.r.varianteNueva.stockAqui,
          apartadoAqui: f.r.varianteNueva.apartadoAqui,
          otrasSedes: f.r.otrasSedes,
          precio: f.r.precioNueva ?? f.r.varianteNueva.precio,
        }
      : null,
    sede: c.sede,
    diferencia: c.diferencia,
    pagos: c.pagos,
    cajaAbierta: c.cajaAbierta,
  }).concat(validarPrendasExtra({ extras: extrasDe(f.seleccion), extrasR: f.extrasR, salidas: f.totales.salidas, sede: c.sede }));
}

/** ¿Esta prenda ya tiene todo lo que hace falta para guardarse? (nada que la frene). */
export function filaCompleta(f: FilaDeTanda, c: ContextoDeRevision): boolean {
  return primerBloqueo(validacionesDeLaFila(f, { ...c, diferencia: 0, pagos: [] })) === null;
}

/**
 * Lo que frena a la tanda ENTERA, además de lo de cada prenda: una prenda que todavía no está lista (se dice cuál y por qué), la misma prenda pedida
 * en dos turnos sin piso para las dos (la base lo rechazaría al mover el stock) el medio de pago sin elegir o sin repartir, y la caja cerrada con una diferencia en efectivo. Los dos últimos se resuelven en la confirmación.
 */
export function validarTanda(filas: readonly FilaDeTanda[], c: ContextoDeRevision & { diferencia: number; pagos: readonly PagoDiferencia[] }): Validacion[] {
  const lista: Validacion[] = [];
  // Si nadie se lleva nada, no es un cambio: es una devolución (la base lo rechaza con `tanda_sin_prenda_nueva`).
  if (filas.length > 0 && filas.every((f) => f.sinReemplazo)) {
    lista.push({ clave: "prenda", estado: "alerta", titulo: "Alguna prenda tiene que llevarse algo", detalle: "Si el cliente no se lleva nada, es una devolución." });
  }
  for (const f of filas) {
    const frena = primerBloqueo(validacionesDeLaFila(f, { ...c, diferencia: 0, pagos: [] }));
    if (frena) {
      lista.push({
        clave: "prenda",
        estado: "pendiente",
        titulo: `Falta terminar ${f.linea.referencia}`,
        detalle: frena.detalle ? `${frena.titulo}. ${frena.detalle}` : `${frena.titulo}.`,
      });
    }
  }
  // Una misma prenda que se lleva en dos turnos: lo que piden entre las dos no puede pasar de lo que hay en el piso.
  const pedidas = new Map<string, { variante: VarianteCatalogo; cantidad: number }>();
  for (const x of filas.flatMap((f) => f.totales.salidas)) {
    const previa = pedidas.get(x.variante.varianteId);
    pedidas.set(x.variante.varianteId, { variante: x.variante, cantidad: (previa?.cantidad ?? 0) + x.cantidad });
  }
  for (const { variante, cantidad } of pedidas.values()) {
    if (cantidad > Math.max(0, variante.stockAqui) && variante.stockAqui > 0) {
      const detalle = varianteLegible(variante);
      lista.push({
        clave: "stock",
        estado: "alerta",
        titulo: `Pides ${cantidad} de ${variante.referencia}${detalle ? ` · ${detalle}` : ""} y en el piso de ${c.sede} hay ${variante.stockAqui}`,
      });
    }
  }
  // Con el neto en cero pero filas que suben y bajan en efectivo, cada fila igual pide la caja abierta (la base lo revisa por fila).
  const mueve = c.diferencia !== 0 || filas.some((f) => f.totales.diferencia !== 0);
  const falta = problemaDePagos(c.pagos, c.diferencia, mueve);
  if (falta) lista.push({ clave: "medio", estado: "pendiente", titulo: falta });
  if (mueve && usaEfectivo(c.pagos) && !c.cajaAbierta) {
    lista.push({ clave: "caja", estado: "alerta", titulo: "La caja está cerrada", detalle: "Ábrela en Caja, o cobra la diferencia con otro método." });
  }
  return lista;
}

/** Las líneas de la boleta que se pueden marcar, en su orden, según `cambiable`: de las que se parte por defecto cuando se abre una compra de varias prendas. */
export function marcadasPorDefecto(venta: readonly LineaVentaReciente[], cambiable: (l: LineaVentaReciente) => boolean): string[] {
  return venta.filter(cambiable).map((l) => l.ventaItemId).slice(0, MAX_PRENDAS_TANDA);
}

/** Las marcadas en el orden de la boleta (el orden de los turnos). */
export function marcadasEnOrden(venta: readonly LineaVentaReciente[], marcadas: readonly string[]): string[] {
  return venta.filter((l) => marcadas.includes(l.ventaItemId)).map((l) => l.ventaItemId);
}

/** «las dos», «las tres», «las 12»: cuántas prendas se proponen cambiar juntas, dicho como se habla en el mostrador. */
export function lasN(n: number): string {
  const palabras: Record<number, string> = { 2: "dos", 3: "tres", 4: "cuatro", 5: "cinco" };
  return `las ${palabras[n] ?? n}`;
}

/** Qué turno queda al sacar una prenda de la tanda: el mismo número si todavía hay una ahí (la siguiente ocupa su lugar), el último si se sacó la última. */
export function turnoTrasQuitar(ids: readonly string[], turno: number, id: string): number {
  const resto = ids.filter((x) => x !== id);
  if (resto.length === 0) return 0;
  const idx = ids.indexOf(id);
  if (idx === -1) return Math.min(turno, resto.length - 1);
  // Si se quitó una anterior a la que se mira, la que se mira sube un lugar; si se quitó la que se mira, queda la siguiente (o la última).
  const nuevo = idx < turno ? turno - 1 : turno;
  return Math.max(0, Math.min(nuevo, resto.length - 1));
}

/** Las prendas de la boleta que se pueden sumar a la que ya se está cambiando, en el orden de la boleta: lo que propone el aviso «Esta compra tiene otra prenda». */
export function otrasQueSePuedenTraer(venta: readonly LineaVentaReciente[], ids: readonly string[], cambiable: (l: LineaVentaReciente) => boolean): LineaVentaReciente[] {
  return venta.filter((l) => !ids.includes(l.ventaItemId) && cambiable(l));
}

/** Las prendas de la tanda si la persona acepta «cambiar las dos»: la que ya tenía primero y, tras ella, las demás en el orden de la boleta (sin pasar del tope). */
export function idsAlSumarOtras(venta: readonly LineaVentaReciente[], ids: readonly string[], cambiable: (l: LineaVentaReciente) => boolean): string[] {
  return [...ids, ...otrasQueSePuedenTraer(venta, ids, cambiable).map((l) => l.ventaItemId)].slice(0, MAX_PRENDAS_TANDA);
}

/** ¿Esta prenda puede volver sin llevarse otra por ella? Solo en una tanda, y si alguna OTRA sí se lleva algo (si no, nadie se lleva nada y es una devolución).
 *  Una que ya está así siempre puede dejar de estarlo. */
export function puedeVolverSinReemplazo(ids: readonly string[], selecciones: Readonly<Record<string, Seleccion | undefined>>, id: string): boolean {
  return ids.length >= 2 && ids.some((x) => x !== id && selecciones[x]?.sinReemplazo !== true);
}
