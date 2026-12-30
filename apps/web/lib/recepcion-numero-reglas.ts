// El número de una prenda en Recibir: cuándo se abre para escribirlo y cuándo un toque en la lista no debe quitarle el cursor.

/**
 * ¿Elegir este modelo en la lista deja su número abierto para escribir? (tarea 4 de las 30 de Recibir, 2026-11-14). Lo que se pidió abrir a propósito (`pidio`: «empezar por el
 * primero»), sí. Lo que todavía no se contó, sí, pero solo con mouse: con el dedo, abrir el número levanta el teclado del aparato y tapa la pantalla. Lo ya contado, no: se eligió
 * para mirarlo o repartir sus tallas.
 */
export const abreAlElegir = ({ pidio, contada, conMouse }: { pidio: boolean; contada: boolean; conMouse: boolean }): boolean => pidio || (!contada && conMouse);

/**
 * ¿El toque en la fila de la lista se queda sin el cursor, para que la caja del número lo conserve? (Felipe 2026-11-14). Con «4» a medio escribir, tocar la fila del MISMO
 * modelo le quitaba el cursor a la caja: se guardaba 4 y el «7» que seguía no entraba en ningún lado. Solo la fila del modelo que se cuenta (`filaActiva`), con el número
 * abierto y el botón principal del mouse: la fila de otro modelo, el ✓ y el basurero siguen igual, y salir de la caja guarda. El teclado no pasa por `mousedown`; con el lector de
 * pantalla no se probó.
 */
export const conservaLaCifra = ({ filaActiva, numeroAbierto, botonPrincipal }: { filaActiva: boolean; numeroAbierto: boolean; botonPrincipal: boolean }): boolean =>
  filaActiva && numeroAbierto && botonPrincipal;
