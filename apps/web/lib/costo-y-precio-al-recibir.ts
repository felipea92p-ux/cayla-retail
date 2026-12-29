// Sin costo y sin precio de venta, una prenda no entra al stock (Felipe 2026-12-29: «el costo debe ser ingresado manualmente siempre y el precio
// de venta también, pero que muestre los últimos»; y si nadie sabe el costo, «no entra al stock»).
//
// CONTRATO
//   PROMETE: dice si a una prenda que va a entrar le falta el costo o el precio, o si alguno está mal escrito, con las palabras de la pantalla, y arma
//            los campos de la guía de foco con eso (los mismos que frenan el botón).
//   ASUME:   quien toca «Queda igual» deja `PrecioEditado.igual` puesto; quien llama sabe si el costo tiene una duda sin confirmar (`dudaDeCosto`).
//   NO HACE: no pregunta a la base si acepta el precio (`validar_precio_en_recepcion`). La base tiene el mismo candado en su puerta al stock
//            (`retail.fn_recepcion_lo_que_falta`, migración 20261229232000): si una regla cambia aquí, cambia allá.
//
// Por qué un costo de S/ 0 tampoco pasa: en el catálogo un 0 es «no se sabe», y así entraron 75 de 108 reposiciones desde el 2026-12-08. El regalo de
// fuera de la guía sí entra en S/ 0: se dice que es un regalo al cerrar el envío, y vale también si sus tallas se detallan después (`quedoComoRegalo`).
//
// Por qué el precio de hoy vale aunque sea S/ 0: la bolsa de obsequio se vende a S/ 0 a propósito (ADR-0384), y la base no deja ese precio en otra categoría.

import type { CampoDeGuia } from "./guia-campos";
import { costoDePrendaTexto, esRegaloFuera, hoyDelPrecio, idCampoCierre, leerCostoCierre, leerPrecioNuevo, type ClaveLinea, type CostosDePrendas, type DecisionCierre, type LineaParaContar, type PrecioEditado } from "./recepcion-conteo-reglas";
import type { DiferenciaEnvio } from "./recepcion-envio-reglas";
import { entranAlCerrar, lineaDeLaPrenda, type GrupoDeLineas } from "./recepcion-grupos-reglas";

/** `null`: está bien. Si no, qué falta o qué está mal, como se dice en la pantalla. */
export type LoQueFalta = string | null;

export const FALTA_EL_COSTO = "Falta el costo.";
export const FALTA_EL_PRECIO = "Falta el precio.";

/** El costo de lo que entra: obligatorio, mayor que cero y, si se ve raro, confirmado. */
export function faltaDelCosto(texto: string, enDuda = false): LoQueFalta {
  const { valor, problema } = leerCostoCierre(texto);
  if (problema) return problema;
  if (valor === null) return FALTA_EL_COSTO;
  if (valor <= 0) return "El costo tiene que ser mayor que cero";
  return enDuda ? "Confirma lo que pagaste." : null;
}

/**
 * El precio de venta de lo que entra: escrito, o «Queda igual». `yaEscrito` (ver `precioYaEscritoAqui`): mientras se lee el precio de hoy no falta nada,
 * porque va a llegar puesto.
 */
export function faltaDelPrecio(e: PrecioEditado | undefined, yaEscrito = false): LoQueFalta {
  // El motivo de la base ya va escrito bajo las cajas: aquí solo se dice qué hacer.
  if (e?.rechazo) return "Cambia el precio de venta.";
  const hoy = e ? hoyDelPrecio(e) : undefined;
  if (e?.igual && hoy) return null;
  if (!e || e.valor.trim() === "") return yaEscrito && hoy === undefined ? null : FALTA_EL_PRECIO;
  // El de hoy siempre sirve, también la bolsa de S/ 0.
  if (hoy && hoy.desde === hoy.hasta && leerCostoCierre(e.valor).valor === hoy.desde) return null;
  return leerPrecioNuevo(e.valor).problema;
}

/**
 * ¿El precio de hoy llega ya puesto en su caja? Solo si se escribió para ESTA mercadería: al crear la prenda en este envío, en otra tanda del mismo
 * modelo, o antes de deshacer la tanda que se corrige. En una reposición la caja sale vacía, como la del costo: quien recibe dice cuánto es.
 */
export function precioYaEscritoAqui(p: { creadaAqui: boolean; vieneDeCorregir: boolean; costoDeEsteEnvio: boolean }): boolean {
  return p.creadaAqui || p.vieneDeCorregir || p.costoDeEsteEnvio;
}

/** Lo que se dice al lado de la caja del precio: «Hoy se vende a S/ 59.90». `null`: no hay un precio de hoy que decir. */
export function fraseDelPrecioDeHoy(e: PrecioEditado, sede: string, soles: (n: number) => string): { antes: string; monto: string } | null {
  const hoy = hoyDelPrecio(e);
  if (!hoy) return null;
  // La tienda tiene su propio precio: se dice de cuál es, porque «Todas las sedes» mostraría otro.
  const propio = e.alcance === "sede" && !!e.actual && (e.actual.desde !== hoy.desde || e.actual.hasta !== hoy.hasta);
  const donde = propio ? `Hoy en ${sede} se vende` : "Hoy se vende";
  return hoy.desde === hoy.hasta ? { antes: `${donde} a`, monto: soles(hoy.desde) } : { antes: `${donde} de`, monto: `${soles(hoy.desde)} a ${soles(hoy.hasta)}` };
}

export const idCampoCosto = (productoId: string) => `costo-${productoId}`;
export const idCampoPrecio = (productoId: string) => `precio-${productoId}`;

/**
 * ¿Lo que quedó «para después» en esta línea llegó de regalo? Se dijo al cerrar: la causa de lo que llegó sin estar en la guía. Entra a S/ 0, así que
 * su costo no se pide ni se escribe. En una línea de la guía, el regalo que sobró sigue con el costo de su orden (como `esRegaloFuera`).
 */
export function quedoComoRegalo(l: Pick<LineaParaContar, "clave" | "linea"> | null, diferencias: readonly Pick<DiferenciaEnvio, "extra" | "tipo" | "causa">[] | null): boolean {
  return !!l && !l.linea && (diferencias ?? []).some((d) => d.tipo === "sobrante" && d.causa === "regalo" && d.extra !== null && `extra:${d.extra}` === l.clave);
}

/** Los campos de la guía de foco de lo que va a entrar: primero el costo y después el precio de cada prenda. Con una sola, sin repetir su nombre. Un
 *  `regalo` entra a S/ 0: solo se le pide el precio. */
export function camposDeLoQueEntra(prendas: readonly { productoId: string; nombre: string; costo: LoQueFalta; precio: LoQueFalta }[], regalo = false): CampoDeGuia[] {
  const de = (que: string, nombre: string) => (prendas.length === 1 ? que : `${que} de ${nombre}`);
  return prendas.flatMap((p) => [
    ...(regalo ? [] : [{ id: idCampoCosto(p.productoId), nombre: de("Costo", p.nombre), requerido: true, hecho: p.costo === null, pendiente: p.costo ?? "" }]),
    { id: idCampoPrecio(p.productoId), nombre: de("Precio de venta", p.nombre), requerido: true, hecho: p.precio === null, pendiente: p.precio ?? "" },
  ]);
}

/** El campo del costo de una prenda en «Revisa y cierra»: vive en la línea que la anotó. */
export const idCampoCostoAlCerrar = (linea: ClaveLinea, productoId: string) => `${idCampoCierre("costo", linea)}-${productoId}`;

/**
 * El costo de cada prenda que entra al stock al CERRAR el envío (identificada y con sus tallas): el suyo, el de su línea si no tiene, o el de cada talla.
 * Un regalo entra a S/ 0 a propósito y no lo pide. Lo que falta en la línea entera ya lo dice `camposDelCierre` y no se repite. El precio no se pide aquí:
 * toda prenda del catálogo tiene uno y al cerrar se ve el de hoy.
 */
export function camposDeCostoAlCerrar(
  grupos: readonly GrupoDeLineas[],
  p: {
    decisionDe: (clave: ClaveLinea) => DecisionCierre;
    costosPrenda: Readonly<Record<string, CostosDePrendas>>;
    /** El costo propio de una talla y color (`{ variante_id: costo }`). */
    cambiosCosto: Readonly<Record<string, number>>;
    sinAviso: boolean;
  },
): CampoDeGuia[] {
  return grupos.flatMap((g) => {
    if (esRegaloFuera(g.principal, p.decisionDe(g.principal.clave))) return [];
    const entran = g.lineas.flatMap(entranAlCerrar);
    return [...new Map(entran.map((x) => [x.productoId, x])).values()].flatMap((prenda): CampoDeGuia[] => {
      const linea = lineaDeLaPrenda(g, { productoId: prenda.productoId });
      const deLaLinea = p.decisionDe(linea.clave).costo;
      const costo = costoDePrendaTexto(deLaLinea, p.costosPrenda[linea.clave], prenda.productoId).trim() || deLaLinea;
      if (!p.sinAviso && !linea.linea && leerCostoCierre(deLaLinea).valor === null) return [];
      const variantes = entran.filter((x) => x.productoId === prenda.productoId).flatMap((x) => (x.variantes ?? []).filter((v) => v.cantidad > 0));
      const falta = variantes.map((v) => faltaDelCosto(Object.hasOwn(p.cambiosCosto, v.varianteId) ? String(p.cambiosCosto[v.varianteId]) : costo)).find((x) => x !== null) ?? null;
      const nombre = prenda.nombre ?? prenda.codigo ?? "la prenda";
      return [{ id: idCampoCostoAlCerrar(linea.clave, prenda.productoId), nombre: `Costo de ${nombre}`, requerido: true, hecho: falta === null, pendiente: falta ?? "" }];
    });
  });
}
