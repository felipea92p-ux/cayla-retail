import { describe, expect, it } from "vitest";
import type { LotePendiente } from "./cuentas-dinero-reglas";
import { armarDias } from "./deposito-pago-por-pago";
import { leerPagoMaquina } from "./emparejar-maquinas";
import { leerDepositosDeMaquina, leerPagosPorDepositar } from "./pagos-de-maquina";

type Fila = { hora: string; origen_id: string };

/** Un PostgREST de mentira: como el de verdad, nunca entrega más de 1.000 filas y no avisa que cortó. */
function clienteConTope(filas: Fila[], falla: { message: string } | null = null) {
  const pedidos: { fn: string; args: Record<string, unknown>; orden: string[]; filtros: [string, boolean][] }[] = [];
  const cliente = {
    rpc(fn: string, args: Record<string, unknown>) {
      const pedido = { fn, args, orden: [] as string[], filtros: [] as [string, boolean][] };
      pedidos.push(pedido);
      const consulta = {
        eq(columna: string, valor: boolean) {
          pedido.filtros.push([columna, valor]);
          return consulta;
        },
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
      { fn: "fn_pos_pagos_por_depositar", args: { p_cuenta_id: "cuenta-1", p_desde: "2026-01-01", p_hasta: "2026-03-01" }, orden: ["hora", "origen_id"], filtros: [] },
    ]);
  });

  it("si una página falla no entrega media lista", async () => {
    const { cliente } = clienteConTope(filas(5), { message: "sin red" });
    const { data, error } = await leerPagosPorDepositar(cliente, "cuenta-1", "2026-01-01", "2026-03-01");
    expect(data).toBeNull();
    expect(error).toEqual({ message: "sin red" });
  });

  it("para la hoja pide solo lo que falta depositar de los días con detalle", async () => {
    const { cliente, pedidos } = clienteConTope(filas(3));
    await leerPagosPorDepositar(cliente, "cuenta-1", "2026-01-01", "2026-03-01", { soloPorDepositar: true });
    expect(pedidos[0]?.filtros).toEqual([
      ["depositado", false],
      ["dia_sin_detalle", false],
    ]);
  });

  it("con ese recorte la hoja arma los mismos días", () => {
    const fila = (id: string, clave: string, monto: number, extra: Record<string, unknown> = {}) => ({
      origen: "venta_pago", origen_id: id, clave, hora: `2026-01-05T1${id.length}:00:00Z`, monto, depositado: false, dia_sin_detalle: false, ...extra,
    });
    const todas = [
      fila("a", "dia-entero", 10),
      fila("bb", "dia-a-medias", 20, { depositado: true }),
      fila("ccc", "dia-a-medias", 30),
      fila("d", "dia-sin-detalle", 40, { dia_sin_detalle: true }),
      fila("ee", "dia-ya-depositado", 50, { depositado: true }),
    ];
    const lote = (clave: string, bruto: number) => ({ clave, bruto }) as LotePendiente;
    const lotes = [lote("dia-entero", 10), lote("dia-a-medias", 30), lote("dia-sin-detalle", 40), lote("dia-ya-depositado", 5)];
    const recortadas = todas.filter((f) => !f.depositado && !f.dia_sin_detalle);
    expect(armarDias(lotes, recortadas.map(leerPagoMaquina))).toEqual(armarDias(lotes, todas.map(leerPagoMaquina)));
    expect(armarDias(lotes, recortadas.map(leerPagoMaquina)).map((d) => d.conDetalle)).toEqual([true, true, false, false]);
  });
});

type Movimiento = { id: string; tipo: string; estado: string; cuenta_origen_id: string; fecha: string; monto: number };

/** El libro de dinero en un PostgREST de mentira: filtra en la base y, como el de verdad, entrega 1.000 filas y no avisa. */
function libroConTope(movimientos: Movimiento[], falla: { message: string } | null = null) {
  const cliente = {
    rpc() {
      let quedan = [...movimientos];
      const consulta = {
        eq(columna: keyof Movimiento, valor: string) {
          quedan = quedan.filter((m) => m[columna] === valor);
          return consulta;
        },
        order: () => consulta,
        range: (desde: number, hasta: number) =>
          Promise.resolve(falla ? { data: null, error: falla } : { data: quedan.slice(desde, Math.min(hasta + 1, desde + 1000)), error: null }),
      };
      return consulta;
    },
  };
  return cliente;
}

const movimiento = (i: number, extra: Partial<Movimiento> = {}): Movimiento => ({
  id: `m${i}`, tipo: "gasto", estado: "vigente", cuenta_origen_id: "caja", fecha: "2026-01-05", monto: 10, ...extra,
});
const deposito = (i: number, extra: Partial<Movimiento> = {}) => movimiento(i, { tipo: "abono_tarjeta", cuenta_origen_id: "maquina", monto: 45.9, ...extra });

describe("leerDepositosDeMaquina", () => {
  it("encuentra el depósito aunque el libro de dinero pase de mil filas", async () => {
    const libro = [...Array.from({ length: 1500 }, (_, i) => movimiento(i)), deposito(1500)];
    expect(await leerDepositosDeMaquina(libroConTope(libro), "maquina")).toEqual([{ fecha: "2026-01-05", centimos: 4590 }]);
  });

  it("trae todos los depósitos de la máquina aunque sean más de mil", async () => {
    const libro = Array.from({ length: 2300 }, (_, i) => deposito(i));
    expect(await leerDepositosDeMaquina(libroConTope(libro), "maquina")).toHaveLength(2300);
  });

  it("no cuenta los anulados, los de otra máquina ni los otros movimientos", async () => {
    const libro = [deposito(1, { estado: "anulado" }), deposito(2, { cuenta_origen_id: "otra" }), movimiento(3, { cuenta_origen_id: "maquina" })];
    expect(await leerDepositosDeMaquina(libroConTope(libro), "maquina")).toEqual([]);
  });

  it("si no se pudo leer devuelve null, no una lista vacía", async () => {
    expect(await leerDepositosDeMaquina(libroConTope([deposito(1)], { message: "sin red" }), "maquina")).toBeNull();
  });
});
