// Vender y cobrar (ADR-0723): una clienta se lleva un vestido en Tienda Lima, paga en efectivo con S/ 200 y pide boleta sin dar
// su DNI. Lo que se mira no es solo que la pantalla diga «listo», sino lo que quedó en la base: una venta, sus pagos que suman lo
// vendido, la prenda que sale del piso, la boleta que sale una sola vez al Lucode falso (nada llega a SUNAT) y la caja que espera
// ese efectivo.

import { asegurarCajaAbierta, asegurarEnPiso, esperadoDeCaja, idDeSede, idDeVariante, ids, literal, stockEn } from "./base";
import { expect, test } from "./fixtures";
import { esperarBoletaAceptada, leerVenta, ventaNueva } from "./venta";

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
  const venta = leerVenta(ventaNueva(sede, antes.ventas));
  expect(venta.cabecera).toEqual({ estado: "completada", caja_id: caja });
  expect(venta.items).toEqual([{ variante_id: variante, cantidad: 1, subtotal: PRENDA.precio }]);
  expect(venta.pagos, "un pago en efectivo por lo vendido, con lo que entregó la clienta").toEqual([{ metodo: "efectivo", monto: PRENDA.precio, recibido: 200 }]);
  expect(venta.salidas, "la prenda sale del piso de venta por un movimiento").toEqual([{ tipo: "salida", cantidad: 1, sub: "piso_venta" }]);
  expect(stockEn(sede, variante, "piso_venta")).toBe(antes.piso - 1);
  expect(stockEn(sede, variante, "almacen_tienda")).toBe(antes.almacen);
  await esperarBoletaAceptada(venta.comprobantes, PRENDA.precio);
  expect(esperadoDeCaja(caja), "la caja espera el efectivo de la venta (no el vuelto)").toBeCloseTo(antes.esperado + PRENDA.precio, 2);

  // Y la pantalla queda lista para la siguiente clienta.
  await listo.getByRole("button", { name: "Nueva venta" }).click();
  await expect(ticket.getByText("El ticket está vacío")).toBeVisible();
});
