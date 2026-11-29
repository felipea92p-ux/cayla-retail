// Trasladar (ADR-0723): el Taller manda dos blusas a Tienda Trujillo, y Trujillo abre la caja, la cuenta a ciegas y la recibe en
// el piso. En un traslado el stock vive un rato «en camino»: sale del Taller al enviar y entra a Trujillo al confirmar el conteo.
// Lo que no puede pasar es que en ese camino aparezca o desaparezca una prenda: las que salen tienen que ser las que entran.

import { asegurarEnTaller, filas, idDeSede, idDeVariante, ids, literal, nacieron, stockEn, stockTotal, valor } from "./base";
import { expect, test } from "./fixtures";

const ORIGEN = "Taller";
const DESTINO = "Tienda Trujillo";
const PRENDA = { sku: "BLU-EMMA-NEG-M", opcion: /Blusa Emma · M · Negro/, contado: "Contado de Blusa Emma talla M" };
const CANTIDAD = 2;

/** Mañana a las 10:00 en Lima, como lo pide el campo «Llega aproximadamente» (`datetime-local`). */
function mananaEnLima() {
  const manana = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const fecha = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" }).format(manana);
  return `${fecha}T10:00`;
}

/** Lo que movió un traslado: las salidas del origen (al enviar) y las entradas del destino (al recibir). */
const movidoPor = (traslado: string) => ({
  salidas: filas<{ tipo: string; cantidad: number; motivo: string }>(
    `select m.tipo, m.cantidad, m.motivo from retail.movimientos m join retail.transferencia_items i on i.id = m.transferencia_item_id
      where i.transferencia_id = ${literal(traslado)}`,
  ),
  entradas: filas<{ tipo: string; cantidad: number; motivo: string; sub: string }>(
    `select m.tipo, m.cantidad, m.motivo, s.tipo as sub from retail.movimientos m
       join retail.transferencia_recepciones r on r.id = m.transferencia_recepcion_id
       left join retail.sububicaciones s on s.id = m.sububicacion_id where r.transferencia_id = ${literal(traslado)}`,
  ),
});

test("trasladar del Taller a una tienda: lo que sale es lo que entra, y llega al piso", async ({ abrir }) => {
  const origen = idDeSede(ORIGEN);
  const destino = idDeSede(DESTINO);
  const variante = idDeVariante(PRENDA.sku);
  asegurarEnTaller(origen, variante, CANTIDAD);

  const antes = {
    traslados: ids("transferencias", `ubicacion_origen_id = ${literal(origen)} and ubicacion_destino_id = ${literal(destino)}`),
    origen: stockTotal(origen, variante),
    destinoPiso: stockEn(destino, variante, "piso_venta"),
  };

  // El Taller envía.
  const taller = await abrir("felipe", ORIGEN);
  await taller.goto("/inventario/traslados/nuevo");
  await taller.getByRole("combobox", { name: "Hacia" }).click();
  await taller.getByRole("option", { name: DESTINO }).click();
  await taller.getByRole("combobox", { name: "Prenda 1" }).click();
  await taller.keyboard.type("Blusa Emma");
  await taller.getByRole("option", { name: PRENDA.opcion }).click();
  await taller.getByRole("textbox", { name: "Cantidad" }).fill(String(CANTIDAD));
  await taller.getByRole("textbox", { name: "Llega aproximadamente" }).fill(mananaEnLima());
  await taller.getByRole("button", { name: `Enviar a ${DESTINO}` }).click();
  await expect(taller.getByText("Traslado enviado")).toBeVisible();

  const nuevos = nacieron(antes.traslados, ids("transferencias", `ubicacion_origen_id = ${literal(origen)} and ubicacion_destino_id = ${literal(destino)}`));
  expect(nuevos, "un traslado nuevo del Taller a Trujillo").toHaveLength(1);
  const traslado = nuevos[0];
  expect(valor(`select estado from retail.transferencias where id = ${literal(traslado)}`)).toBe("en_transito");
  expect(movidoPor(traslado).salidas, "las prendas salen del Taller al enviar").toEqual([{ tipo: "salida", cantidad: CANTIDAD, motivo: "traslado_salida" }]);
  expect(stockTotal(origen, variante)).toBe(antes.origen - CANTIDAD);
  expect(stockEn(destino, variante, "piso_venta"), "en camino: Trujillo todavía no las tiene").toBe(antes.destinoPiso);

  // Trujillo abre la caja, la cuenta a ciegas y la recibe en el piso.
  const tienda = await abrir("felipe", DESTINO);
  await tienda.goto(`/inventario/traslados/${traslado}`);
  const caja = tienda.getByRole("region", { name: "La caja abierta" });
  await caja.getByRole("button", { name: "Si ya llegó, ábrela y cuéntala" }).click();
  await caja.getByRole("textbox", { name: PRENDA.contado }).fill(String(CANTIDAD));
  await caja.getByRole("button", { name: "Terminé de contar" }).click();
  await expect(caja.getByRole("heading", { name: "Todo coincide" })).toBeVisible();
  await expect(caja.getByRole("button", { name: "Al piso" })).toHaveAttribute("aria-pressed", "true");
  await caja.getByRole("button", { name: "Confirmar" }).click();

  await expect.poll(() => valor(`select estado from retail.transferencias where id = ${literal(traslado)}`), { message: "el traslado se cierra al confirmar" }).toBe("cerrada");
  const movido = movidoPor(traslado);
  expect(movido.entradas, "las mismas prendas entran al piso de Trujillo").toEqual([{ tipo: "entrada", cantidad: CANTIDAD, motivo: "traslado_entrada", sub: "piso_venta" }]);
  expect(stockEn(destino, variante, "piso_venta")).toBe(antes.destinoPiso + CANTIDAD);
  expect(stockTotal(origen, variante), "el Taller no las vuelve a perder ni a ganar al recibir").toBe(antes.origen - CANTIDAD);
});
