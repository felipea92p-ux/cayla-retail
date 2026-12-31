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
import { hoyDelPrecio, leerCostoCierre, leerPrecioNuevo, type LineaParaContar, type PrecioEditado } from "./recepcion-conteo-reglas";
import type { DiferenciaEnvio } from "./recepcion-envio-reglas";
import { nombreCortoSede } from "./stock-por-sede";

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
 * Se escribió un precio y «el de hoy» todavía se está leyendo (internet lento): sin él no se sabe si lo escrito es un cambio, y llevar en ese
 * rato metía la prenda al stock SIN guardar ese precio y sin decirlo (auditoría 2026-12-30, reproducido reteniendo la lectura). Se espera.
 */
export function precioSinElDeHoy(e: Pick<PrecioEditado, "actual" | "actualSede" | "valor" | "igual"> | undefined, alcance: "todas" | "sede"): boolean {
  return !!e && !e.igual && e.valor.trim() !== "" && hoyDelPrecio({ actual: e.actual, actualSede: e.actualSede, alcance }) === undefined;
}
export const TEXTO_ESPERA_EL_PRECIO = "Todavía se está leyendo el precio de hoy. Espera un momento y vuelve a tocar.";
/** Un reintento de algo que ya había entrado: quedó el precio de aquella vez, no el que se escribió después. */
export const TEXTO_PRECIO_DE_ANTES = "Esta prenda ya había entrado con el precio que escribiste antes. Si quieres otro, cámbialo en el catálogo.";

/**
 * Con qué precio se mide el margen de lo que entra: el escrito y, si no, el de hoy. Con «Queda igual» y tallas a precios distintos, el MÁS BAJO: si
 * ese llega al margen, llegan todos. Antes un rango no se medía, y la prenda entraba bajo su objetivo (o en pérdida) sin aviso (auditoría 2026-12-30).
 */
export function precioParaElMargen(escrito: number | null, hoy: { desde: number; hasta: number } | null | undefined, igual: boolean): { precio: number | null; esElMasBajo: boolean } {
  if (escrito !== null) return { precio: escrito, esElMasBajo: false };
  if (!hoy) return { precio: null, esElMasBajo: false };
  if (hoy.desde === hoy.hasta) return { precio: hoy.desde, esElMasBajo: false };
  return igual ? { precio: hoy.desde, esElMasBajo: true } : { precio: null, esElMasBajo: false };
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
  const donde = propio ? `Hoy en ${nombreCortoSede(sede)} se vende` : "Hoy se vende";
  return hoy.desde === hoy.hasta ? { antes: `${donde} a`, monto: soles(hoy.desde) } : { antes: `${donde} de`, monto: `${soles(hoy.desde)} a ${soles(hoy.hasta).replace(/^S\/\s*/, "")}` };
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
