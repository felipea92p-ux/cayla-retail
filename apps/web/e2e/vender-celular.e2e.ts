// Vender en el celular con dos medios de pago (ADR-0723, y la regla de celular de Vender, PL-105): a 375 px, una clienta se
// lleva una falda de S/ 74,90 y paga S/ 30 por Yape y el resto en efectivo con un billete de S/ 50. Lo que más se rompe al
// dividir un pago es la plata: aquí se exige que los dos pagos sumen lo vendido y que la caja espere SOLO el efectivo (el Yape
// va a la cuenta del negocio, no al cajón).

import { asegurarCajaAbierta, asegurarEnPiso, esperadoDeCaja, idDeSede, idDeVariante, ids, literal, stockEn } from "./base";
import { expect, test } from "./fixtures";
import { esperarBoletaAceptada, leerVenta, ventaNueva } from "./venta";

const SEDE = "Tienda Lima";
const PRENDA = { sku: "FAL-RENA-BEI-M", boton: "Agregar Falda Renata Beige talla M", precio: 74.9 };
const YAPE = 30;
const EFECTIVO = 44.9;

test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

test("vender a 375 px con Yape y efectivo: los dos pagos suman lo vendido y la caja espera solo el efectivo", async ({ abrir }) => {
  const sede = idDeSede(SEDE);
  const variante = idDeVariante(PRENDA.sku);
  const caja = asegurarCajaAbierta(sede);
  asegurarEnPiso(sede, variante, 1);

  const antes = {
    ventas: ids("ventas", `ubicacion_id = ${literal(sede)}`),
    piso: stockEn(sede, variante, "piso_venta"),
    esperado: esperadoDeCaja(caja),
  };

  const pagina = await abrir("felipe", SEDE);
  await pagina.goto("/vender");
  // El mostrador del celular (ADR-0773): el catálogo es una hoja, y «Cobrar» queda siempre a la vista bajo las prendas.
  await pagina.getByRole("main").getByRole("button", { name: "Catálogo", exact: true }).click();
  const catalogo = pagina.getByRole("dialog", { name: "Catálogo" });
  await catalogo.getByRole("button", { name: PRENDA.boton }).click();
  await catalogo.getByRole("button", { name: /^Listo/ }).click();
  await expect(pagina.getByRole("heading", { name: "Falda Renata" })).toBeVisible();
  await pagina.getByRole("button", { name: /^Cobrar/ }).click();

  // En el celular el cobro vive en su hoja. Con dos medios tocados, el efectivo toma solo lo que falta.
  const hoja = pagina.getByRole("dialog", { name: "Cobro" });
  await hoja.getByRole("button", { name: "Efectivo" }).click();
  await hoja.getByRole("button", { name: "Yape" }).click();
  await hoja.getByRole("textbox", { name: "Monto en Yape" }).fill(String(YAPE));
  await expect(hoja.getByRole("textbox", { name: "Monto en Efectivo" })).toHaveValue("44.90");
  await hoja.getByRole("button", { name: "S/50" }).click();
  await expect(hoja).toContainText(/Vuelto\s*S\/5\.10/);
  await hoja.getByRole("button", { name: "Boleta" }).click();

  // Nada se sale del ancho del teléfono: un botón de cobrar fuera de la pantalla también es un cobro roto.
  expect(await pagina.evaluate(() => document.documentElement.scrollWidth), "la página no se desborda a lo ancho").toBeLessThanOrEqual(375);
  await hoja.getByRole("button", { name: /^Confirmar cobro/ }).click();

  const listo = pagina.getByRole("dialog").filter({ hasText: /Boleta B\d{3}-\d+/ });
  await expect(listo).toContainText("S/74.90");
  await expect(listo).toContainText(/Entregar vuelto\s*S\/5\.10/);

  const venta = leerVenta(ventaNueva(sede, antes.ventas));
  expect(venta.cabecera).toEqual({ estado: "completada", caja_id: caja });
  expect(venta.items).toEqual([{ variante_id: variante, cantidad: 1, subtotal: PRENDA.precio }]);
  expect(venta.pagos, "dos pagos: el efectivo con lo que entregó la clienta, y el Yape").toEqual([
    { metodo: "efectivo", monto: EFECTIVO, recibido: 50 },
    { metodo: "yape", monto: YAPE, recibido: null },
  ]);
  expect(venta.salidas).toEqual([{ tipo: "salida", cantidad: 1, sub: "piso_venta" }]);
  expect(stockEn(sede, variante, "piso_venta")).toBe(antes.piso - 1);
  await esperarBoletaAceptada(venta.comprobantes, PRENDA.precio);
  expect(esperadoDeCaja(caja), "la caja espera solo el efectivo: el Yape no entra al cajón").toBeCloseTo(antes.esperado + EFECTIVO, 2);
});
