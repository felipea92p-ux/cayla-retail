/**
 * El aviso de sede de Apartar (ADR-0720, actualización 2026-11-28; Felipe: «Sí, agrega el aviso de sede al apartar»).
 *
 * El 28/10 una líder de Arequipa apartó una prenda con Trujillo elegido en la cabecera (APT-TRU-0007). Como la prenda no estaba en
 * Trujillo, le sumó una unidad allá con un ajuste, y nada la frenó. Ahora, si quien aparta tiene una tienda propia y la elegida es
 * otra, Apartar pregunta «¿Estás en Tienda TRU?» antes de cobrar. Quien no tiene tienda propia (el Admin, una terminal) no ve nada.
 *
 * La tienda propia sale de `fn_mi_sede_de_partida()` (20261128225000), nunca de la «sede propia» del marco: a un líder sin sede el marco
 * le da la primera tienda de la lista, de relleno, y con ella el aviso le preguntaría al Admin en cualquier otra.
 *
 * Lógica pura: la pantalla solo la llama.
 */

export type SedeConNombre = { id: string; nombre: string };

export type PreguntaDeSede = {
  /** «¿Estás en Tienda TRU?» */
  titulo: string;
  /** «Trabajas en Tienda AQP.» */
  detalle: string;
  /** El botón de quien de verdad está en la tienda elegida. */
  si: string;
  /** El botón que lleva a su tienda. */
  cambiar: string;
};

/** La pregunta, o `null` si no hay nada que preguntar: quien no tiene tienda propia, o ya está parado en ella. */
export function preguntaDeSede(elegida: SedeConNombre, propia: SedeConNombre | null): PreguntaDeSede | null {
  if (!propia || propia.id === elegida.id) return null;
  return {
    titulo: `¿Estás en ${elegida.nombre}?`,
    detalle: `Trabajas en ${propia.nombre}.`,
    si: `Sí, estoy en ${elegida.nombre}`,
    cambiar: `Cambiar a ${propia.nombre}`,
  };
}

/**
 * Dónde se recuerda el «Sí» en este aparato: por persona y por tienda elegida. Sin persona (una terminal) no se recuerda, aunque
 * tampoco se le pregunta: no tiene tienda propia.
 */
export function claveDelSi(personaId: string | null, sedeId: string): string | null {
  return personaId ? `cayla-apartar-sede:${personaId}:${sedeId}` : null;
}

/**
 * El «Sí» vale el día en que se dijo. Quien cubre otra tienda un sábado contesta una vez ese día, y el lunes se le vuelve a preguntar
 * si sigue con esa tienda elegida.
 */
export function siSigueValiendo(guardado: string | null, hoy: string): boolean {
  return guardado !== null && guardado === hoy;
}
