/**
 * Lo que se siente al tocar (Felipe 2026-12-21, Recibir en el teléfono: «a veces no se sabe si se hizo clic correctamente»). Solo corre en el
 * navegador. Vibrar es una comodidad: el iPhone no tiene `navigator.vibrate` y ahí lo que confirma es el destello de la casilla.
 */

/** Cuánto vibra un toque que cambia una cantidad: un golpecito, no un aviso (el aviso del escáner vibra más, `lib/sonido-conteo.ts`). */
const MS_VIBRAR_AL_TOCAR = 10;

/** Un golpecito al sumar o restar uno. Nunca lanza. */
export function vibrarAlTocar(): void {
  try {
    navigator.vibrate?.(MS_VIBRAR_AL_TOCAR);
  } catch {
    // relleno-a-proposito: sin vibración el toque igual se guarda y la casilla igual destella
  }
}
