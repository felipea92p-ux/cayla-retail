// Lo que deja una venta en la base, leído de una vez (ADR-0723). Las pruebas de Vender lo comparan contra lo que se cobró.

import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { como, filas, ids, literal, nacieron, valor } from "./base";
import { enviosDe } from "./lucode";

/**
 * Una venta en efectivo, hecha por la base con `registrar_venta` (la misma función que llama Vender), para que la prueba de otro
 * camino (devolver, cerrar la caja) no dependa de la de Vender. Con boleta sin DNI, o sin comprobante (`boleta: false`): el seed
 * le da a Tienda Trujillo la misma serie B001 que a Lima, así que su primera boleta choca con una de Lima (en producción cada sede
 * tiene la suya y `registrar_serie_comprobante` no deja repetirla). Devuelve el id de la venta.
 */
export function venderPorLaBase(sedeId: string, varianteId: string, precio: number, { boleta = true } = {}): string {
  const token = randomUUID();
  como(
    "felipe",
    `select retail.registrar_venta(${literal(sedeId)},
       jsonb_build_array(jsonb_build_object('variante_id', ${literal(varianteId)}, 'cantidad', 1, 'precio_unitario', ${precio}, 'descuento_unitario', 0)),
       jsonb_build_array(jsonb_build_object('metodo', 'efectivo', 'monto', ${precio})), null, ${literal(token)}, ${boleta ? "'boleta'" : "null"});`,
  );
  const id = valor(`select id from retail.ventas where token_cliente = ${literal(token)}`);
  if (!id) throw new Error("La venta preparada para la prueba no quedó en la base.");
  return id;
}

/** La única venta que nació en la sede desde la foto `antes`. Falla si nacieron cero o dos: un doble cobro también es un error. */
export function ventaNueva(sedeId: string, antes: Set<string>): string {
  const nuevas = nacieron(antes, ids("ventas", `ubicacion_id = ${literal(sedeId)}`));
  expect(nuevas, "una venta nueva, ni cero ni dos").toHaveLength(1);
  return nuevas[0];
}

/** La cabecera, las prendas, los pagos, las salidas de stock y el comprobante de una venta. Montos como números. */
export function leerVenta(venta: string) {
  const v = literal(venta);
  return {
    cabecera: filas<{ estado: string; caja_id: string }>(`select estado, caja_id from retail.ventas where id = ${v}`)[0],
    items: filas<{ variante_id: string; cantidad: number; subtotal: number }>(
      `select variante_id, cantidad, subtotal::float as subtotal from retail.venta_items where venta_id = ${v} order by variante_id`,
    ),
    pagos: filas<{ metodo: string; monto: number; recibido: number | null }>(
      `select metodo, monto::float as monto, recibido::float as recibido from retail.venta_pagos where venta_id = ${v} order by metodo`,
    ),
    salidas: filas<{ tipo: string; cantidad: number; sub: string }>(
      `select m.tipo, m.cantidad, s.tipo as sub from retail.movimientos m join retail.venta_items i on i.id = m.venta_item_id
         left join retail.sububicaciones s on s.id = m.sububicacion_id where i.venta_id = ${v}`,
    ),
    comprobantes: filas<Comprobante>(
      `select id, tipo, serie, numero, total::float as total, estado, cliente_tipo_doc as cliente from retail.comprobantes where venta_id = ${v}`,
    ),
  };
}

type Comprobante = { id: string; tipo: string; serie: string; numero: number; total: number; estado: string; cliente: string };

/** El estado de un comprobante ahora mismo. */
export const estadoDe = (comprobanteId: string) => filas<{ estado: string }>(`select estado from retail.comprobantes where id = ${literal(comprobanteId)}`)[0]?.estado;

/**
 * Un comprobante que el ERP mandó a «SUNAT» (el Lucode falso) UNA sola vez y que quedó aceptado. El envío sale solo, después de
 * guardar (Vender lo pide al cobrar; una devolución, al aprobarla), así que se espera a que llegue la respuesta.
 */
export async function esperarAceptadoUnaVez(comprobante: Comprobante) {
  await expect.poll(() => estadoDe(comprobante.id), { message: `${comprobante.serie}-${comprobante.numero} aceptado por el Lucode falso`, timeout: 30_000 }).toBe("aceptado");
  expect(await enviosDe(comprobante.serie, comprobante.numero), `${comprobante.serie}-${comprobante.numero} se envió una sola vez`).toBe(1);
}

/** Una boleta sin DNI («Cliente varios») por el total de la venta, aceptada y enviada una sola vez. */
export async function esperarBoletaAceptada(comprobantes: Comprobante[], total: number) {
  expect(comprobantes, "una boleta por la venta").toHaveLength(1);
  expect(comprobantes[0]).toMatchObject({ tipo: "boleta", total, cliente: "sin_documento" });
  await esperarAceptadoUnaVez(comprobantes[0]);
}
