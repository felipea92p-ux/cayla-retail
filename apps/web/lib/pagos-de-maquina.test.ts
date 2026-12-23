import { describe, expect, it } from "vitest";
import { leerPagosPorDepositar } from "./pagos-de-maquina";

type Fila = { hora: string; origen_id: string };

/** Un PostgREST de mentira: como el de verdad, nunca entrega más de 1.000 filas y no avisa que cortó. */
function clienteConTope(filas: Fila[], falla: { message: string } | null = null) {
  const pedidos: { fn: string; args: Record<string, unknown>; orden: string[] }[] = [];
  const cliente = {
    rpc(fn: string, args: Record<string, unknown>) {
      const pedido = { fn, args, orden: [] as string[] };
      pedidos.push(pedido);
      const consulta = {
        order(columna: string) {
          pedido.orden.push(columna);
          return consulta;
        },
        range(desde: number, hasta: number) {
          if (falla) return Promise.resolve({ data: null, error: falla });
          return Promise.resolve({ data: filas.slice(desde, Math.min(hasta + 1, desde + 1000)), error: null });
        },
      };
      return consulta;
    },
  };
  return { cliente, pedidos };
}

const filas = (n: number): Fila[] => Array.from({ length: n }, (_, i) => ({ hora: `h${String(i).padStart(5, "0")}`, origen_id: `o${i}` }));

describe("leerPagosPorDepositar", () => {
  it("trae todos los cobros aunque pasen de mil (antes llegaban solo los más viejos)", async () => {
    const { cliente, pedidos } = clienteConTope(filas(2300));
    const { data, error } = await leerPagosPorDepositar(cliente, "cuenta-1", "2026-01-01", "2026-03-01");
    expect(error).toBeNull();
    expect(data).toHaveLength(2300);
    expect(data?.at(-1)).toEqual({ hora: "h02299", origen_id: "o2299" });
    expect(pedidos).toHaveLength(3);
  });

  it("pide la función con la cuenta y las fechas, en un orden estable entre páginas", async () => {
    const { cliente, pedidos } = clienteConTope(filas(3));
    await leerPagosPorDepositar(cliente, "cuenta-1", "2026-01-01", "2026-03-01");
    expect(pedidos).toEqual([
      { fn: "fn_pos_pagos_por_depositar", args: { p_cuenta_id: "cuenta-1", p_desde: "2026-01-01", p_hasta: "2026-03-01" }, orden: ["hora", "origen_id"] },
    ]);
  });

  it("si una página falla no entrega media lista", async () => {
    const { cliente } = clienteConTope(filas(5), { message: "sin red" });
    const { data, error } = await leerPagosPorDepositar(cliente, "cuenta-1", "2026-01-01", "2026-03-01");
    expect(data).toBeNull();
    expect(error).toEqual({ message: "sin red" });
  });
});
