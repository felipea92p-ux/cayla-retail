// Vender y cobrar (ADR-0723): una clienta se lleva un vestido en Tienda Lima, paga en efectivo con S/ 200 y pide boleta sin dar
// su DNI. Lo que se mira no es solo que la pantalla diga «listo», sino lo que quedó en la base: una venta, sus pagos que suman lo
// vendido, la prenda que sale del piso, la boleta pendiente de enviar (nada salió a SUNAT) y la caja que espera ese efectivo.

import { asegurarCajaAbierta, asegurarEnPiso, esperadoDeCaja, filas, idDeSede, idDeVariante, ids, literal, nacieron, stockEn } from "./base";
import { expect, test } from "./fixtures";

const SEDE = "Tienda Lima";
const PRENDA = { sku: "VES-SOFI-NEG-M", boton: "Agregar Vestido Sofía Negro talla M", precio: 149.9 };

test("vender en efectivo con boleta: la venta, sus pagos, el stock, la boleta y la caja cuadran", async ({ abrir }) => {
  const sede = idDeSede(SEDE);
  const variante = idDeVariante(PRENDA.sku);
  const caja = asegurarCajaAbierta(sede);
  asegurarEnPiso(sede, variante, 1);

  const antes = {
    ventas: ids("ventas", `ubicacion_id = ${literal(sede)}`),
    piso: stockEn(sede, variante, "piso_venta"),
    almacen: stockEn(sede, variante, "almacen_tienda"),
    esperado: esperadoDeCaja(caja),
  };

  const pagina = await abrir("felipe", SEDE);
  await pagina.goto("/vender");
  const ticket = pagina.locator('[data-guia="vender.ticket"]');
  await pagina.getByRole("button", { name: PRENDA.boton }).click();
  await expect(ticket.getByRole("heading", { name: "Vestido Sofía" })).toBeVisible();
  await ticket.getByRole("button", { name: /^Cobrar/ }).click();

  const cobro = pagina.getByRole("region", { name: "Cobro" });
  await cobro.getByRole("button", { name: "Efectivo" }).click();
  await cobro.getByRole("button", { name: "S/200" }).click();
  await cobro.getByRole("button", { name: "Boleta" }).click();
  await cobro.getByRole("button", { name: /^Confirmar cobro/ }).click();

  const listo = pagina.getByRole("dialog").filter({ hasText: /Boleta B\d{3}-\d+/ });
  await expect(listo).toContainText("S/149.90");
  await expect(listo).toContainText(/Entregar vuelto\s*S\/50\.10/);

  // La base: exactamente una venta nueva en la sede, y todo lo que cuelga de ella cuadra.
  const nuevas = nacieron(antes.ventas, ids("ventas", `ubicacion_id = ${literal(sede)}`));
  expect(nuevas, "una venta nueva, ni cero ni dos").toHaveLength(1);
  const venta = nuevas[0];

  const [cabecera] = filas<{ estado: string; caja_id: string }>(`select estado, caja_id from retail.ventas where id = ${literal(venta)}`);
  expect(cabecera).toEqual({ estado: "completada", caja_id: caja });

  const items = filas<{ variante_id: string; cantidad: number; subtotal: number }>(
    `select variante_id, cantidad, subtotal::float as subtotal from retail.venta_items where venta_id = ${literal(venta)}`,
  );
  expect(items).toEqual([{ variante_id: variante, cantidad: 1, subtotal: PRENDA.precio }]);

  const pagos = filas<{ metodo: string; monto: number; recibido: number }>(
    `select metodo, monto::float as monto, recibido::float as recibido from retail.venta_pagos where venta_id = ${literal(venta)}`,
  );
  expect(pagos, "un pago en efectivo por lo vendido, con lo que entregó la clienta").toEqual([{ metodo: "efectivo", monto: PRENDA.precio, recibido: 200 }]);

  const salidas = filas<{ tipo: string; cantidad: number; sub: string }>(
    `select m.tipo, m.cantidad, s.tipo as sub from retail.movimientos m join retail.venta_items i on i.id = m.venta_item_id
       left join retail.sububicaciones s on s.id = m.sububicacion_id where i.venta_id = ${literal(venta)}`,
  );
  expect(salidas, "la prenda sale del piso de venta por un movimiento").toEqual([{ tipo: "salida", cantidad: 1, sub: "piso_venta" }]);
  expect(stockEn(sede, variante, "piso_venta")).toBe(antes.piso - 1);
  expect(stockEn(sede, variante, "almacen_tienda")).toBe(antes.almacen);

  const comprobantes = filas<{ tipo: string; total: number; estado: string; enviado: boolean; cliente: string }>(
    `select tipo, total::float as total, estado, enviado_at is not null as enviado, cliente_tipo_doc as cliente
       from retail.comprobantes where venta_id = ${literal(venta)}`,
  );
  expect(comprobantes).toHaveLength(1);
  expect(comprobantes[0]).toMatchObject({ tipo: "boleta", total: PRENDA.precio, enviado: false, cliente: "sin_documento" });
  expect(["pendiente", "pendiente_reintento"], "la boleta espera a SUNAT: en la prueba no sale nada").toContain(comprobantes[0].estado);

  expect(esperadoDeCaja(caja), "la caja espera el efectivo de la venta (no el vuelto)").toBeCloseTo(antes.esperado + PRENDA.precio, 2);

  // Y la pantalla queda lista para la siguiente clienta.
  await listo.getByRole("button", { name: "Nueva venta" }).click();
  await expect(ticket.getByText("El ticket está vacío")).toBeVisible();
});
