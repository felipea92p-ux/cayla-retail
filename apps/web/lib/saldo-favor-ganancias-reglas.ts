// Ganancias y pérdidas: lo que paga tu saldo a favor de IGV (Felipe 2026-11-30, «dos líneas: libro y caja»; ADR-0729).
//
// EL PROBLEMA PRIMERO. El resultado resta todo el IGV de las ventas (ADR-0624: el libro y el contador lo restan). Pero mientras CAYLA tenga saldo a favor, ese IGV no sale
// de la caja: SUNAT lo descuenta del saldo. Noviembre decía «perdiste S/ 29,573» cuando la caja veía unos S/ 19,700 menos de pérdida, y Felipe lo marcó como error.
//
// PROMETE: `saldoQueCubre` dice cuánto bajó el saldo a favor en el mes (lo mismo que dice Impuestos: «tu saldo a favor bajó S/ X»), sin pasar del IGV de las ventas, y cuánto
// queda. El resultado del libro no cambia: la pantalla suma esto DEBAJO del resultado, como otra línea.
// ASUME: el mes sale de `fn_impuestos_panel` (`foco`), que es de CAYLA entera: solo se usa con la columna de todas las sedes.
// NO HACE: no reparte el saldo entre sedes ni inventa un saldo si Impuestos no se pudo leer (sin permiso o sin respuesta, la pantalla queda como antes).

import type { MesIgv } from "./impuestos-reglas";

export type SaldoQueCubre = {
  /** El IGV de las ventas del mes que pagó el saldo a favor: no salió de la caja. */
  usado: number;
  /** El saldo a favor que queda al cerrar el mes (o hasta hoy, si está en curso). */
  queda: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Cuánto del IGV de las ventas pagó el saldo a favor. `igvVentas` es el IGV de la fila «IGV de tus ventas» (`igvCobrado`): el saldo nunca paga más que eso, aunque Impuestos
 * (que cuenta por comprobantes) diga unos céntimos de más. `null` si no hay mes leído o el saldo no pagó nada: la línea no se dibuja.
 */
export function saldoQueCubre(mes: Pick<MesIgv, "saldoAnterior" | "saldoAFavor"> | null, igvVentas: number | null | undefined): SaldoQueCubre | null {
  if (!mes || igvVentas == null || igvVentas <= 0) return null;
  const bajo = Math.max(0, mes.saldoAnterior - mes.saldoAFavor);
  const usado = r2(Math.min(bajo, igvVentas));
  if (usado < 0.005) return null;
  return { usado, queda: r2(Math.max(0, mes.saldoAFavor)) };
}

/** El resultado con lo que pagó el saldo: lo que la caja ve del período. */
export const resultadoConSaldo = (resultado: number, s: SaldoQueCubre) => r2(resultado + s.usado);

/** Lo que pagó el saldo en un mes del historial de Impuestos, con el IGV de sus comprobantes como tope. `null` si ese mes no está o no pagó nada. */
export function saldoDelMes(historial: readonly Pick<MesIgv, "mes" | "saldoAnterior" | "saldoAFavor" | "debito">[], mes: string): SaldoQueCubre | null {
  const m = historial.find((x) => x.mes === mes);
  return m ? saldoQueCubre(m, m.debito) : null;
}
