// Lo que deja una venta en la base, leído de una vez (ADR-0723). Las pruebas de Vender lo comparan contra lo que se cobró.

import { expect } from "@playwright/test";
import { filas, ids, literal, nacieron } from "./base";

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
    comprobantes: filas<{ tipo: string; total: number; estado: string; enviado: boolean; cliente: string }>(
      `select tipo, total::float as total, estado, enviado_at is not null as enviado, cliente_tipo_doc as cliente
         from retail.comprobantes where venta_id = ${v}`,
    ),
  };
}

/** Una boleta sin DNI que espera a SUNAT: en la prueba no sale nada (sin `LUCODE_TOKEN`), así que nunca queda «enviada». */
export function esperarBoletaPendiente(comprobantes: ReturnType<typeof leerVenta>["comprobantes"], total: number) {
  expect(comprobantes, "una boleta por la venta").toHaveLength(1);
  expect(comprobantes[0]).toMatchObject({ tipo: "boleta", total, enviado: false, cliente: "sin_documento" });
  expect(["pendiente", "pendiente_reintento"], "la boleta espera a SUNAT: en la prueba no sale nada").toContain(comprobantes[0].estado);
}
