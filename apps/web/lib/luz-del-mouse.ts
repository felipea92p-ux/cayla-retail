// La luz que sigue al mouse en las vistas de Configuración (ADR-0136): a qué bloques les toca, como lógica pura.
//
// El brillo es un círculo alrededor del mouse que se apaga antes de los 231 px (320 px al 72 %, `.vs-liquido::after` en
// app/estilos/vidrio/vitrinas-sedes.css; el del filo, 240 px al 70 %, llega menos). Un bloque más lejos que eso no muestra luz: volver a
// escribirle dónde está el mouse en cada cuadro solo hacía que el navegador lo repintara entero, vidrio incluido, para verse igual.

/** Hasta dónde llega la luz fuera de un bloque, en px: los 231 del círculo más grande, con un respiro. */
export const ALCANCE_DE_LA_LUZ = 240;

type Caja = { left: number; top: number; right: number; bottom: number };

/** ¿La luz de un mouse en (x, y) alcanza a este bloque? */
export function laLuzAlcanza(caja: Caja, x: number, y: number): boolean {
  const dx = Math.max(caja.left - x, 0, x - caja.right);
  const dy = Math.max(caja.top - y, 0, y - caja.bottom);
  return Math.hypot(dx, dy) <= ALCANCE_DE_LA_LUZ;
}
