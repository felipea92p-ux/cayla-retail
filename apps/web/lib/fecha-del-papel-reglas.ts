import type { CampoDeGuia } from "./guia-campos";
import { diaMes } from "./fechas-lima";

// La fecha del papel al anotar una compra en «Mis compras» (20261215000000): el día en que de verdad compró. De ahí salen la fecha de la
// compra en los libros, su IGV y la del pago. Después solo la cambia quien la anotó, corrigiendo una compra por bolsa que Compras todavía no
// completa (ADR-0782).
//
// Nace en «hoy» (`null`) y solo viaja a la base si la persona eligió otro día: sin tocarla se manda lo de siempre. «Hoy» es el de cuando se
// guarda, no el de cuando se abrió la pantalla (puede haber pasado la medianoche). La base tiene la última palabra (un mes cerrado, o una
// plata que empieza a contarse después, se rechazan allá con su frase): aquí solo lo que se sabe sin ella.

/** `null` = hoy; `""` = va a elegir otro día y todavía no lo escribió (la guía no deja guardar así). */
export type FechaDelPapel = string | null;

/** Los rechazos de la base que son sobre la fecha elegida: se dicen junto al campo. */
export const PISTAS_DE_LA_FECHA: ReadonlySet<string> = new Set(["papel_fecha_futura", "papel_fecha_vieja", "papel_antes_del_saldo", "periodo_cerrado"]);

const dos = (n: number) => String(n).padStart(2, "0");

/** Lo mismo que rechaza la base: ni de mañana ni de hace más de un año (con «hoy - 1 año», el 29 de febrero cae en el 28). */
export function limitesDelPapel(hoy: string): { min: string; max: string } {
  const [a, m, d] = hoy.split("-").map(Number);
  const diasDelMes = new Date(Date.UTC(a - 1, m, 0)).getUTCDate();
  return { min: `${a - 1}-${dos(m)}-${dos(Math.min(d, diasDelMes))}`, max: hoy };
}

/** Lo que está mal de la fecha elegida, en una frase. null si está bien. */
export function problemaFechaDelPapel(fecha: FechaDelPapel, hoy: string): string | null {
  if (fecha === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return "Elige el día en que compraste.";
  const { min, max } = limitesDelPapel(hoy);
  if (fecha > max) return "La fecha del papel no puede ser futura.";
  if (fecha < min) return "Esa fecha es de hace más de un año: revisa el año.";
  return null;
}

/** El campo en la guía de foco: viene hecho con «hoy» y solo falta si lo que se eligió no sirve. */
export function campoFechaDelPapel(fecha: FechaDelPapel, hoy: string): CampoDeGuia {
  const problema = problemaFechaDelPapel(fecha, hoy);
  return { id: "fecha", nombre: "El día de la compra", requerido: true, hecho: problema === null, pendiente: problema ?? "" };
}

/** Lo que viaja a la base: nada si es hoy. Un día que no sirve se manda igual (la base lo rechaza): nunca se cambia por hoy en silencio. */
export function fechaDelPapelParaBase(fecha: FechaDelPapel, hoy: string): { p_fecha?: string } {
  return fecha === null || fecha === hoy ? {} : { p_fecha: fecha };
}

/** La línea que se ve sin abrir el campo: «Compraste hoy, 14/12». */
export const textoCompradoHoy = (hoy: string): string => `Compraste hoy, ${diaMes(hoy)}`;

/** Lo mismo al corregir: el día que ya tiene. */
export const textoCompradoEl = (fecha: string, hoy: string): string => (fecha === hoy ? textoCompradoHoy(hoy) : `Compraste el ${diaMes(fecha)}`);
