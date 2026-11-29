// Cerrar la caja (ADR-0723): al final del turno en Tienda Trujillo, la encargada cuenta el efectivo del cajón, ve que cuadra y la
// cierra sin trasladar. La caja es donde el dinero de todo el día se vuelve una sola cifra: si «Debería haber» no es lo que la base
// calcula, o el cierre guarda otra cosa, el descuadre aparece días después y nadie sabe de dónde salió. Se cierra Trujillo y no
// Lima para no cerrarle la caja a las pruebas de Vender y Devolver.

import { asegurarCajaAbierta, asegurarEnPiso, esperadoDeCaja, filas, idDeSede, idDeVariante, literal, valor } from "./base";
import { expect, test } from "./fixtures";
import { venderPorLaBase } from "./venta";

const SEDE = "Tienda Trujillo";
const PRENDA = { sku: "BLU-VALE-BLA-M", precio: 69.9 };

/** «S/ 1,613.50» → 1613.5 */
const montoDe = (texto: string) => Number(texto.replace(/[^\d.]/g, ""));

test("cerrar la caja contando lo esperado: la pantalla dice lo que calcula la base y el cierre cuadra sin diferencia", async ({ abrir }) => {
  const sede = idDeSede(SEDE);
  const caja = asegurarCajaAbierta(sede);
  // Una venta en efectivo en el turno, para que el cierre tenga algo más que la apertura.
  const variante = idDeVariante(PRENDA.sku);
  asegurarEnPiso(sede, variante, 1);
  venderPorLaBase(sede, variante, PRENDA.precio, { boleta: false });
  const esperado = esperadoDeCaja(caja);

  const pagina = await abrir("felipe", SEDE);
  await pagina.goto("/caja");
  await pagina.getByRole("button", { name: "Cerrar caja" }).first().click();

  const contar = pagina.getByRole("dialog", { name: "Cerrar caja" });
  const sistema = contar.getByRole("region", { name: "Según el sistema" });
  await expect(sistema.getByText("Debería haber")).toBeVisible();
  const deberia = await sistema.getByRole("definition").last().innerText();
  expect(montoDe(deberia), "«Debería haber» es lo que calcula la base (fn_calcular_esperado_caja)").toBeCloseTo(esperado, 2);

  await contar.getByRole("textbox", { name: "Contado en físico" }).fill(esperado.toFixed(2));
  await expect(contar.getByRole("status")).toContainText("Cuadra exacto");
  await contar.getByRole("button", { name: "Continuar" }).click();

  const efectivo = pagina.getByRole("dialog", { name: "¿Qué haces con el efectivo?" });
  await expect(efectivo).toContainText(/Queda en el cajón\s*para el próximo turno/);
  await efectivo.getByRole("button", { name: "Cerrar caja sin trasladar" }).click();

  await expect.poll(() => valor(`select estado from retail.cajas where id = ${literal(caja)}`), { message: "la caja queda cerrada" }).toBe("cerrada");
  const [cierre] = filas<{ sistema: number; real: number; diferencia: number; fondo: number }>(
    `select monto_cierre_sistema::float as sistema, monto_cierre_real::float as real, diferencia::float as diferencia, monto_fondo::float as fondo
       from retail.cajas where id = ${literal(caja)}`,
  );
  expect(cierre.sistema, "el cierre guarda lo que la caja esperaba").toBeCloseTo(esperado, 2);
  expect(cierre.real, "y lo que se contó").toBeCloseTo(esperado, 2);
  expect(cierre.diferencia, "sin diferencia").toBeCloseTo(0, 2);
  expect(cierre.fondo, "sin trasladar, todo queda en el cajón para el próximo turno").toBeCloseTo(esperado, 2);
});
