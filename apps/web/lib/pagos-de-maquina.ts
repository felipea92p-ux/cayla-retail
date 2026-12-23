import { leerTodas } from "./resultado";

// Los cobros de una máquina para depositar, TODOS. La función de la base devuelve también los ya depositados y PostgREST corta la respuesta
// en 1.000 filas sin avisar: con la máquina que más cobra, dos meses pasan de ese tope (visto el 2026-12-22 en producción), la hoja
// recibía solo los más viejos y ningún día reciente se podía abrir pago por pago. `hora` + `origen_id` es un orden único: sin él, una página repite o salta filas.

type ErrorDeLectura = { message: string };
type Respuesta = { data: Record<string, unknown>[] | null; error: ErrorDeLectura | null };

type Consulta = {
  eq: (columna: string, valor: boolean) => Consulta;
  order: (columna: string) => Consulta;
  range: (desde: number, hasta: number) => PromiseLike<Respuesta>;
};

/** `soloPorDepositar`: a la hoja solo le sirve lo que falta depositar de los días que tienen detalle (`armarDias` da lo mismo sin el resto), y así
 *  cabe en una sola página. Importa: cada página vuelve a calcular la función entera, que tarda varios segundos, y la hoja espera ese detalle. */
export function leerPagosPorDepositar(
  cliente: { rpc: unknown },
  cuentaId: string,
  desde: string,
  hasta: string,
  { soloPorDepositar = false }: { soloPorDepositar?: boolean } = {},
): Promise<Respuesta> {
  const rpc = (cliente.rpc as (fn: string, args: Record<string, unknown>) => Consulta).bind(cliente);
  return leerTodas<Record<string, unknown>, ErrorDeLectura>(
    (a, b) => {
      const consulta = rpc("fn_pos_pagos_por_depositar", { p_cuenta_id: cuentaId, p_desde: desde, p_hasta: hasta });
      const pedida = soloPorDepositar ? consulta.eq("depositado", false).eq("dia_sin_detalle", false) : consulta;
      return pedida.order("hora").order("origen_id").range(a, b);
    },
    // Cada página vuelve a calcular la función entera: de una en una.
    { enParalelo: 1 },
  );
}
