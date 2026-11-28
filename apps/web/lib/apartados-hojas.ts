import { money } from "./money";
import { formatoCelular, soloDigitos, type Apartado } from "./separaciones-reglas";

/**
 * Lo que dicen las dos hojas finales de Apartados, «Apartado registrado» y «Apartado entregado» (ADR-0720, la Mínima, actividad 8): primero
 * lo que hay que hacer con la prenda en la mano, después las cifras dichas con su nombre («Dejó hoy», «Le falta … de …»), sin «·» (ADR-0716).
 * Lógica pura: no cambia nada de lo que se guarda ni de lo que se imprime.
 */

/** Las tres tareas con la prenda en la mano, en el orden en que se hacen. */
export function pasosConLaPrenda(a: Pick<Apartado, "codigo" | "estante" | "celular">, constancia: boolean): string[] {
  const papel = constancia ? "la constancia" : "la boleta";
  const celular = soloDigitos(a.celular);
  return [
    `Pega la etiqueta del apartado ${a.codigo} en la prenda.`,
    a.estante ? `Guárdala en el estante ${a.estante} de Apartados, no en el piso.` : "Guárdala en «Apartados» del almacén, no en el piso.",
    // Sin celular (ADR-0367) no hay a dónde enviarla: el papel impreso es el que se lleva.
    celular ? `Envía ${papel} por WhatsApp al ${formatoCelular(celular)}.` : `Entrégale ${papel} impresa: no dejó celular.`,
  ];
}

/** La cifra grande de «Apartado registrado»: lo que dejó hoy y, debajo, cuánto le falta de cuánto. */
export function loQueDejo(a: Pick<Apartado, "adelanto" | "total">): { monto: number; detalle: string } {
  const falta = Math.round((a.total - a.adelanto) * 100) / 100;
  return { monto: a.adelanto, detalle: falta > 0 ? `Le falta ${money(falta)} de ${money(a.total)}` : `Pagó todo: ${money(a.total)}` };
}

/** «Si no viene, se le devuelve por Yape al 987 222 333.»: a dónde va su adelanto, dicho como frase. */
export function siNoViene(a: Pick<Apartado, "devolucionMedio" | "devolucionNumero" | "devolucionCciFinal">): string {
  if (a.devolucionMedio === "transferencia") {
    return a.devolucionCciFinal ? `Si no viene, se le devuelve por transferencia, a la cuenta con CCI terminado en ${a.devolucionCciFinal}.` : "Si no viene, se le devuelve por transferencia.";
  }
  const medio = a.devolucionMedio === "plin" ? "Plin" : "Yape";
  const numero = soloDigitos(a.devolucionNumero ?? "");
  return `Si no viene, se le devuelve por ${medio}${numero ? ` al ${formatoCelular(numero)}` : ""}.`;
}

/** «Carmen pagó S/100.00 de adelanto y S/119.90 hoy»: la línea bajo «Liquidado». «Adelanto» es lo que ya dejó (con sus abonos), la misma
 *  palabra de la cuenta de abajo. */
export function comoPagoAlEntregar(a: Pick<Apartado, "nombres" | "adelanto" | "total">, pagadoHoy: readonly { monto: number }[]): string {
  const hoy = Math.round(pagadoHoy.reduce((s, p) => s + p.monto, 0) * 100) / 100;
  const nombre = a.nombres.trim().split(/\s+/)[0] || "El cliente";
  if (hoy <= 0) return `${nombre} ya había pagado los ${money(a.total)}`;
  return `${nombre} pagó ${money(a.adelanto)} de adelanto y ${money(hoy)} hoy`;
}

/** «Hoy, por Yape», «Hoy, en efectivo», «Hoy, con tarjeta»: cada pago de hoy en la cuenta de «Apartado entregado». */
export function hoyPor(nombreDelMedio: string): string {
  const m = nombreDelMedio.trim();
  const clave = m.toLocaleLowerCase("es");
  if (clave === "efectivo") return "Hoy, en efectivo";
  if (clave === "tarjeta") return "Hoy, con tarjeta";
  if (clave === "transferencia") return "Hoy, por transferencia";
  return `Hoy, por ${m}`;
}

export type MedioParaDevolver = "yape" | "plin" | "transferencia" | "efectivo" | "tarjeta";

/**
 * «Devolver el adelanto» dice qué hacer, no solo qué anotar (la Mínima, ADR-0720; una ciega: «no sé si ya devuelvo la plata o solo la
 * anoto»): «Mándaselo por Yape 987 041 107 y anota aquí el número de operación». En efectivo no hay número de operación: sale de la caja.
 * `destaque` va en negrita; `operacion` es el ejemplo de su campo (null: no se pide).
 */
export function comoDevolver(medio: MedioParaDevolver, d: { numero: string | null; celular: string; adelanto: number }): {
  antes: string;
  destaque: string | null;
  despues: string;
  operacion: string | null;
} {
  if (medio === "efectivo") return { antes: "Dale ", destaque: money(d.adelanto), despues: " en efectivo, de la caja.", operacion: null };
  if (medio === "transferencia") return { antes: "Hazle la transferencia y anota aquí el número de operación.", destaque: null, despues: "", operacion: "Lo da el banco" };
  if (medio === "tarjeta") return { antes: "Se le devuelve a su tarjeta: anota aquí el número de operación.", destaque: null, despues: "", operacion: "Lo da el POS" };
  const nombre = medio === "yape" ? "Yape" : "Plin";
  const n = soloDigitos(d.numero ?? "") || soloDigitos(d.celular);
  return {
    antes: "Mándaselo por ",
    destaque: n ? `${nombre} ${formatoCelular(n)}` : nombre,
    despues: " y anota aquí el número de operación.",
    operacion: `Lo da el ${nombre}`,
  };
}
