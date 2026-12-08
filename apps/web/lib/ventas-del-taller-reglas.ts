// «Ventas» del Taller (ADR-0739, actividad 9; ficha docs/milimetro/ventas-del-taller.md): lo que el Taller les vendió a las tiendas en un mes, para su
// teléfono. Lógica pura: leer lo que da la base (`fn_ventas_del_taller`), sumar y decir si lo cobrado alcanza para su mes. La cuenta del «¿alcanza?» es
// la misma del equilibrio de todo el ERP (`puntoDeEquilibrio`: gastos ÷ margen %), con el gasto de un mes del Taller en una sola cifra.

import { soles } from "./flujo-caja-reglas";
import { centenaQueAlcanza, puntoDeEquilibrio } from "./resultados-reglas";

export const RPC_VENTAS_DEL_TALLER = "fn_ventas_del_taller";

export type VentaATienda = { tiendaId: string; nombre: string; entregado: number; devuelto: number; cobrado: number; costo: number; aPrueba: number };
export type VentasDelTaller = {
  mes: string;
  hasta: string;
  porTienda: VentaATienda[];
  /** El gasto de un mes del Taller (planilla del último período cerrado más sus gastos), en una cifra; `null` sin planilla. */
  gastoMes: { monto: number; desde: string; hasta: string } | null;
};

const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : 0;
};
const r2 = (n: number) => Math.round(n * 100) / 100;

/** `null` si no tiene la forma esperada: la pantalla dice que no pudo leer, no inventa ventas. */
export function leerVentasDelTaller(crudo: unknown): VentasDelTaller | null {
  if (crudo === null || typeof crudo !== "object" || Array.isArray(crudo)) return null;
  const o = crudo as Record<string, unknown>;
  if (typeof o.mes !== "string" || !Array.isArray(o.por_tienda)) return null;
  const g = o.gasto_mes && typeof o.gasto_mes === "object" ? (o.gasto_mes as Record<string, unknown>) : null;
  return {
    mes: o.mes,
    hasta: typeof o.hasta === "string" ? o.hasta : o.mes,
    porTienda: o.por_tienda
      .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && typeof (x as Record<string, unknown>).tienda_id === "string")
      .map((x) => ({
        tiendaId: String(x.tienda_id),
        nombre: typeof x.nombre === "string" ? x.nombre : "",
        entregado: num(x.entregado),
        devuelto: num(x.devuelto),
        cobrado: num(x.cobrado),
        costo: num(x.costo),
        aPrueba: num(x.a_prueba),
      })),
    gastoMes: g && Number.isFinite(Number(g.monto)) ? { monto: num(g.monto), desde: String(g.desde ?? ""), hasta: String(g.hasta ?? "") } : null,
  };
}

export type TotalesDelTaller = { entregado: number; devuelto: number; cobrado: number; costo: number; aPrueba: number };

export function totalesDelTaller(v: Pick<VentasDelTaller, "porTienda">): TotalesDelTaller {
  const t = v.porTienda.reduce((a, x) => ({ entregado: a.entregado + x.entregado, devuelto: a.devuelto + x.devuelto, cobrado: a.cobrado + x.cobrado, costo: a.costo + x.costo, aPrueba: a.aPrueba + x.aPrueba }), {
    entregado: 0,
    devuelto: 0,
    cobrado: 0,
    costo: 0,
    aPrueba: 0,
  });
  return { entregado: r2(t.entregado), devuelto: r2(t.devuelto), cobrado: r2(t.cobrado), costo: r2(t.costo), aPrueba: r2(t.aPrueba) };
}

/** ¿Lo cobrado alcanza para el mes del Taller? La cifra de «hace falta» va a la centena de arriba, como en todo el ERP. */
export type Alcanza =
  | { tipo: "sin_dato"; motivo: string }
  | { tipo: "falta"; necesita: number; faltan: number }
  | { tipo: "cubre"; necesita: number };

export function alcanzaParaElMes(t: Pick<TotalesDelTaller, "cobrado" | "costo">, gastoMes: VentasDelTaller["gastoMes"]): Alcanza {
  if (!gastoMes) return { tipo: "sin_dato", motivo: "Falta la planilla del Taller para saberlo." };
  if (t.cobrado <= 0) return { tipo: "sin_dato", motivo: "Este mes todavía no cobraste nada." };
  const eq = puntoDeEquilibrio({ ventas: t.cobrado, margen: t.cobrado - t.costo, gastos: gastoMes.monto, detalleGastos: [] });
  if (!eq) return { tipo: "sin_dato", motivo: "Lo que cobras no deja margen: revisa tu precio." };
  const necesita = centenaQueAlcanza(eq.ventas);
  return t.cobrado >= eq.ventas ? { tipo: "cubre", necesita } : { tipo: "falta", necesita, faltan: r2(necesita - t.cobrado) };
}

/** La tarjeta «Para pagar tu mes»: su cifra (o `null`) y la línea de debajo. */
export function tarjetaAlcanza(a: Alcanza): { valor: string | null; pie: string } {
  if (a.tipo === "sin_dato") return { valor: null, pie: a.motivo };
  if (a.tipo === "cubre") return { valor: soles(a.necesita), pie: "ya lo cubres" };
  return { valor: soles(a.necesita), pie: `te faltan ${soles(a.faltan)}` };
}

/** Una celda de dinero: «—» si es cero (separar sin punto, ADR-0716: la celda vacía es la raya). */
export const celdaSoles = (n: number) => (Math.abs(n) < 0.005 ? "—" : soles(n));
