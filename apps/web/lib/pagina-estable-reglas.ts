/**
 * La página no se encoge bajo el mouse (ADR-0185) — la parte pura, sin DOM, para poder probarla.
 *
 * EL PROBLEMA. Un clic (o una tecla, en un buscador con filtrado en vivo) cambia un bloque del final por otro
 * más corto (Contado → Crédito, una pestaña, «Volver sin cerrar», un medio de pago que no muestra datos, una
 * lista que se achica al escribir). Si la persona estaba abajo del todo, la página o la ventana pierde alto y el
 * navegador no puede dejarla más abajo que el nuevo final: recorta el scroll y la vista «se sube sola». No es un
 * scroll que alguien pidió: es el piso que se movió.
 *
 * LA REGLA. Durante un momento después de la interacción, si el contenedor que se desplaza (la página o una
 * ventana) se acortó Y el navegador tuvo que recortar el scroll (quedó pegado al nuevo final), se reserva al
 * fondo exactamente lo que se recortó y se devuelve la vista adonde estaba. La reserva es aire vacío al final; se
 * suelta sola en cuanto queda fuera de la vista (la persona sube, o el contenido vuelve a crecer).
 *
 * QUÉ NO ES. Un scroll pedido por el código (llevar a un campo con error, volver arriba al cambiar de página) no
 * deja la vista pegada al final, así que no cumple la condición y se respeta.
 *
 * LA RED (2026-11-05). Un clic que cambia de VISTA sin cambiar de URL (un formulario largo por un aviso de éxito) también
 * cumple las tres condiciones. Ahí no hay nada que mantener: lo que se veía ya no existe, y reservar deja a la persona
 * mirando aire. `esCambioDeVista` lo detecta aunque la pantalla no haya llamado a `soltarPaginaEstable`.
 *
 * TRES EVENTOS, NO UNO (2026-09-25). `click` y `change` abren vigilancia siempre. `input` (cada letra de un
 * buscador) es distinto: una ráfaga de tecleo dispara un evento por letra, y reabrir la vigilancia en cada uno
 * perdería la foto de «antes de escribir» — la única válida para medir cuánto se acortó — además de crear y
 * destruir el `ResizeObserver` sin necesidad. `esContinuacionDeTecleo` decide cuándo un `input` debe limitarse a
 * extender el plazo de la vigilancia ya abierta, no reabrirla.
 */

/** Cuánto dura la vigilancia después de una interacción: cubre el colapso animado de 240 ms, un render algo
 *  lento, y —para un buscador— la pausa típica entre letras mientras la persona sigue escribiendo. */
export const VENTANA_TRAS_CLIC_MS = 1200;

/**
 * La variable CSS donde `<PaginaEstable>` publica la reserva vigente de una ventana (una hoja de `<Modal>`), en px.
 * La lee el pie pegado (`.pie-hoja-fijo`, globals.css) para quedarse al fondo visible de la hoja: su pegado se mide
 * desde el relleno de la hoja, y la reserva es relleno. Sin reserva la variable no existe (vale 0 px para quien la lee).
 */
export const VARIABLE_RESERVA = "--reserva-abajo";

/**
 * Lo que se publica en `VARIABLE_RESERVA`, o `null` si no debe existir. Solo en una ventana y solo mientras hay reserva:
 * una variable CSS se hereda, y puesta en el `body` (la reserva de la PÁGINA) le llegaría al pie de toda hoja abierta
 * encima, que bajaría sin que su propia hoja haya reservado nada. El pie de una página no la necesita: su pegado se mide
 * desde la pantalla, no desde un relleno.
 */
export function reservaPublicada(reservaPx: number, enVentana: boolean): string | null {
  return enVentana && reservaPx > 0 ? `${Math.round(reservaPx)}px` : null;
}

/**
 * La marca que una zona pone en `<html>` mientras está montada para que, en el celular, nada reserve aire al fondo (`<SinReservaEnCelular>`).
 * Hoy la pone Recibir (Felipe 2026-12-21: «deja mucho espacio sin usar justo debajo, cuando el sistema debería autoajustar el espacio»).
 */
export const ZONA_SIN_RESERVA_EN_CELULAR = "data-sin-reserva-en-celular";

/** El ancho bajo el cual una pantalla es de celular: el mismo corte de `CELULAR` (`useEnCelular.ts`) y de las hojas que suben desde el borde. */
const ANCHO_CELULAR = 640;

/**
 * ¿Esta interacción no debe reservar aire? Solo si la zona lo pidió y la pantalla es de celular.
 *
 * ADR-0185 nació del mouse: con él quieto sobre una fila, lo de abajo subía bajo el puntero y el clic siguiente caía en otra cosa. Con el dedo
 * no hay puntero que se quede encima, y la hoja del celular va pegada abajo: si su contenido se acorta, lo natural es que la hoja se recoja con
 * él. El aire reservado se veía como un hueco al fondo de la lista, justo bajo «Agregar lo que llegó» (Recibir, al quitar un modelo). En la
 * computadora la reserva sigue igual, también en Recibir.
 */
export function sinReservaPorZona(zonaMarcada: boolean, anchoVentana: number): boolean {
  return zonaMarcada && anchoVentana < ANCHO_CELULAR;
}

/**
 * Al buscar el contenedor que se desliza bajo el clic, ¿se salta este ancestro porque FLOTA sobre otra superficie?
 *
 * Lo `position: fixed` con scroll propio suele ser la lista de un combo: elegir en ella acorta lo de DETRÁS (la hoja o la página), no
 * la lista, así que se sigue subiendo hasta la superficie que la hospeda. Pero `fixed` no siempre es flotar (2026-11-19): la hoja de
 * «Prendas parecidas» pasa a pantalla completa bajo 1280 px con `position: fixed`, y ella ES la superficie. Saltarla dejaba vigilando
 * la página de atrás, que no se mueve: al plegar una tarjeta la vista subía sola sin reserva (medido: 208 px a 1024 × 768 y 229 px a
 * 375 × 812).
 *
 * La diferencia no se lee del estilo (las dos son `fixed` y se deslizan) sino del papel: la hoja de un `<Modal>` es quien hospeda la
 * capa de las listas flotantes (`[data-capa-flotante]`, donde `useDestinoFlotante` cuelga la lista de todo combo). Quien hospeda lo
 * que flota no flota. Una lista, un calendario o un globo no hospedan esa capa: se siguen saltando, como siempre.
 */
export function flotaSobreOtraSuperficie(fija: boolean, hospedaLoQueFlota: boolean): boolean {
  return fija && !hospedaLoQueFlota;
}

export type Medida = {
  /** `scrollTop` del contenedor. */
  arriba: number;
  /** `scrollHeight` del contenedor. */
  alto: number;
  /** `clientHeight` del contenedor: lo que se ve. */
  visible: number;
};

/**
 * Cuánto hay que reservar al fondo para que la vista vuelva adonde estaba al hacer clic, o 0 si no hace falta.
 * Solo cuando fue el navegador el que recortó: el contenido se acortó y la vista quedó pegada al nuevo final.
 */
export function reservaNecesaria(alClic: Medida, ahora: Medida): number {
  const seAcorto = ahora.alto < alClic.alto - 0.5;
  const subio = ahora.arriba < alClic.arriba - 0.5;
  const pegadaAlFinal = ahora.arriba + ahora.visible >= ahora.alto - 1;
  if (!seAcorto || !subio || !pegadaAlFinal) return 0;
  return Math.round(alClic.arriba - ahora.arriba);
}

/** Lo mínimo de contenido que tiene que quedar a la vista para que valga la pena volver adonde estaba. Es un cuarto y no menos porque, medido a
 *  375 px, la cabecera fija y el margen del final ya se comen unos 100 px de los 203 que da: bajo esto, lo que se ve es prácticamente nada. */
const FRACCION_MINIMA_A_LA_VISTA = 1 / 4;

/**
 * El clic cambió de vista, no acortó un bloque: si la vista volviera adonde estaba, quedaría casi sin contenido. El navegador ya la dejó en
 * lo último que hay, que es lo que la persona tiene que ver. `yaReservado` es el aire de un clic anterior: está en `alto`, pero no es contenido.
 * No reemplaza a `soltarPaginaEstable`: con contenido a la vista no salta, y el título de la vista nueva puede seguir fuera de la pantalla.
 */
export function esCambioDeVista(alClic: Medida, ahora: Medida, yaReservado = 0): boolean {
  const seAcorto = ahora.alto < alClic.alto - 0.5;
  const contenidoAlVolver = ahora.alto - yaReservado - alClic.arriba;
  return seAcorto && contenidoAlVolver < ahora.visible * FRACCION_MINIMA_A_LA_VISTA;
}

/** La reserva ya no se ve (quedó entera por debajo de lo visible): se puede quitar sin que nada se mueva. */
export function puedeSoltar(ahora: Medida, reserva: number): boolean {
  return ahora.arriba + ahora.visible <= ahora.alto - reserva + 0.5;
}

/**
 * Un `change` que llega pegado a un clic muy reciente (<300 ms) ya fue capturado por ese clic: no abre
 * vigilancia propia. Medir en ese `change` tomaría la foto de DESPUÉS del recorte (React ya repintó).
 */
export function esChangeInmediatoAlClic(tipoEvento: string, msDesdeUltimoClic: number | null): boolean {
  return tipoEvento === "change" && msDesdeUltimoClic !== null && msDesdeUltimoClic < 300;
}

/**
 * Un `input` (una tecla en un buscador con filtrado en vivo) que llega mientras ya hay una vigilancia abierta
 * sobre el MISMO contenedor no debe reabrirla: perdería la foto de «antes de escribir», la única que sirve para
 * medir cuánto se acortó la lista al terminar de escribir. Solo se le da más tiempo (ver `VENTANA_TRAS_CLIC_MS`).
 * Un `input` sin vigilancia previa, o sobre OTRO contenedor, sí abre una nueva — es la primera letra, o el
 * campo cambió.
 */
export function esContinuacionDeTecleo(tipoEvento: string, hayVigilanciaAbierta: boolean, mismoContenedor: boolean): boolean {
  return tipoEvento === "input" && hayVigilanciaAbierta && mismoContenedor;
}
