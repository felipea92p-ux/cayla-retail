// Devolver con nota de crédito (ADR-0723): una clienta devuelve en Tienda Lima un pantalón que compró con boleta y se le reembolsa
// todo en efectivo. Una devolución mueve las tres cosas más caras de descuadrar a la vez: el stock (la prenda vuelve al piso), la
// caja (el efectivo sale del cajón) y SUNAT (una nota de crédito que anula la boleta por lo devuelto). Las tres se miran en la base.

import { asegurarCajaAbierta, asegurarEnPiso, asegurarSerieDeNotaDeCredito, esperadoDeCaja, filas, idDeSede, idDeVariante, ids, literal, nacieron, stockEn } from "./base";
import { expect, test } from "./fixtures";
import { enviosDe } from "./lucode";
import { esperarAceptadoUnaVez, leerVenta, venderPorLaBase } from "./venta";

const SEDE = "Tienda Lima";
const PRENDA = { sku: "PAN-CARL-NEG-30", nombre: "Pantalón Carla Negro", precio: 99.9 };

test("devolver con nota de crédito y reembolso en efectivo: la prenda vuelve al piso, la caja lo resta y la nota anula lo devuelto", async ({ abrir }) => {
  const sede = idDeSede(SEDE);
  const variante = idDeVariante(PRENDA.sku);
  const caja = asegurarCajaAbierta(sede);
  asegurarSerieDeNotaDeCredito(sede);

  // El punto de partida: una venta con boleta YA aceptada por SUNAT (sin eso no sale la nota de crédito). Se vende por la base y
  // la boleta se manda a emitir con la misma llamada que hace Vender al cobrar.
  asegurarEnPiso(sede, variante, 1);
  const venta = venderPorLaBase(sede, variante, PRENDA.precio);
  const pagina = await abrir("felipe", SEDE);
  const emitir = await pagina.request.post("/api/lucode/emitir", { data: { venta_id: venta } });
  expect(emitir.ok(), "la boleta de la venta preparada sale al Lucode falso").toBe(true);
  const [boleta] = leerVenta(venta).comprobantes;
  await esperarAceptadoUnaVez(boleta);
  const documento = `${boleta.serie}-${String(boleta.numero).padStart(6, "0")}`;

  const antes = {
    devoluciones: ids("devoluciones", `venta_id = ${literal(venta)}`),
    piso: stockEn(sede, variante, "piso_venta"),
    esperado: esperadoDeCaja(caja),
  };

  await pagina.goto("/devoluciones");
  await pagina.getByRole("searchbox", { name: /Buscar la venta/ }).fill(documento);
  await pagina.getByRole("article").filter({ hasText: documento }).getByRole("button", { name: "Devolver" }).click();
  await pagina.getByRole("checkbox", { name: new RegExp(`Devolver ${PRENDA.nombre}`) }).check();
  await pagina.getByRole("button", { name: "Continuar" }).click();
  await pagina.getByRole("button", { name: "No le gustó" }).click();
  await expect(pagina.getByRole("button", { name: /^Impecable/ })).toHaveAttribute("aria-pressed", "true");
  await pagina.getByRole("button", { name: "Revisar la devolución" }).click();
  await expect(pagina.getByRole("region", { name: "Documento que se emite" })).toContainText("Nota de crédito");
  await pagina.getByRole("button", { name: /^Todo \(S\// }).click();
  await expect(pagina.getByRole("combobox", { name: "¿Cómo se le devuelve?" })).toContainText("Efectivo");
  await pagina.getByRole("button", { name: /^Registrar y aprobar/ }).click();

  await expect(pagina.getByRole("heading", { name: "Devolución aprobada" })).toBeVisible();
  await expect(pagina.getByText(/Nota de crédito B[A-Z0-9]{3}-\d{6} reservada/)).toBeVisible();

  // La base: una devolución aprobada, con su reembolso desde esta caja y su nota de crédito.
  const nuevas = nacieron(antes.devoluciones, ids("devoluciones", `venta_id = ${literal(venta)}`));
  expect(nuevas, "una devolución nueva de esa venta").toHaveLength(1);
  const [devolucion] = filas<{ estado: string; reembolso_monto: number; reembolso_metodo: string; caja_id: string; nota_credito_id: string }>(
    `select estado, reembolso_monto::float as reembolso_monto, reembolso_metodo, caja_id, nota_credito_id from retail.devoluciones where id = ${literal(nuevas[0])}`,
  );
  expect(devolucion).toMatchObject({ estado: "aprobada", reembolso_monto: PRENDA.precio, reembolso_metodo: "efectivo", caja_id: caja });

  const [nota] = filas<{ tipo: string; serie: string; numero: number; total: number; original: string; estado: string }>(
    `select tipo, serie, numero, total::float as total, comprobante_original_id as original, estado from retail.comprobantes
      where id = ${literal(devolucion.nota_credito_id)}`,
  );
  expect(nota, "la nota de crédito anula la boleta por lo devuelto").toMatchObject({ tipo: "nota_credito", total: PRENDA.precio, original: boleta.id });
  // La nota queda reservada y la manda el barrido de la cola (`/api/lucode/reintentar`): lo que no puede pasar es que salga dos veces.
  expect(["pendiente", "pendiente_reintento", "aceptado"]).toContain(nota.estado);
  expect(await enviosDe(nota.serie, nota.numero), "la nota de crédito no salió dos veces").toBeLessThanOrEqual(1);

  const entradas = filas<{ tipo: string; cantidad: number; sub: string }>(
    `select m.tipo, m.cantidad, s.tipo as sub from retail.movimientos m join retail.devolucion_items i on i.id = m.devolucion_item_id
       left join retail.sububicaciones s on s.id = m.sububicacion_id where i.devolucion_id = ${literal(nuevas[0])}`,
  );
  expect(entradas, "la prenda impecable vuelve al piso de venta por un movimiento").toEqual([{ tipo: "entrada", cantidad: 1, sub: "piso_venta" }]);
  expect(stockEn(sede, variante, "piso_venta")).toBe(antes.piso + 1);
  expect(esperadoDeCaja(caja), "el reembolso en efectivo sale del cajón").toBeCloseTo(antes.esperado - PRENDA.precio, 2);
});
