// Una pistola de códigos de barras es un teclado: escribe el código donde esté el foco
// y remata con Enter. En Vender, si la encargada de sede tocó un chip, una tarjeta o
// «Quitar» antes de escanear, el foco quedó en ese botón: los caracteres se pierden y
// el Enter final ACTIVA el botón — puede cobrar a medio escaneo o quitar una línea.
//
// Esta regla decide, por cada tecla suelta que llega a la ventana, si hay que mover el
// foco al campo de escaneo antes de que el carácter caiga. El padre (`PuntoDeVenta`)
// la aplica en un `keydown` global, solo con la caja abierta y sin modal abierto — las
// dos guardas que dependen de su estado viven ahí, no acá.
//
// Sin DOM a propósito (tipos estructurales) para poder probarla sin navegador, igual
// que `panel-serie.ts`.

export type TeclaSuelta = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean };

/** `document.activeElement`: `isContentEditable` solo existe en HTMLElement, por eso opcional. */
export type ElementoActivo = { tagName: string; isContentEditable?: boolean } | null;

const CAMPOS_DE_TEXTO = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function teclaSueltaVaAlEscaner(tecla: TeclaSuelta, activo: ElementoActivo): boolean {
  // Atajos del navegador o del sistema (Ctrl+R, Alt+Tab…) no son escaneo.
  if (tecla.ctrlKey || tecla.metaKey || tecla.altKey) return false;
  // Solo caracteres imprimibles: Enter, Tab, flechas, Escape, F5 vienen con nombre largo.
  if (tecla.key.length !== 1) return false;
  // El espacio activa el botón enfocado (accesibilidad por teclado); ningún código empieza así.
  if (tecla.key === " ") return false;
  if (!activo) return true;
  // Un campo de texto con foco es dueño de la tecla: DNI de la clienta, cantidad, precio.
  if (CAMPOS_DE_TEXTO.has(activo.tagName.toUpperCase())) return false;
  if (activo.isContentEditable) return false;
  return true;
}

/** Tipos de `<input>` que NO reciben texto: con el foco en un radio o una casilla, las teclas de una lectura no se pierden en él. */
const INPUT_SIN_TEXTO = new Set(["radio", "checkbox", "button", "submit", "reset", "range", "color", "file", "image"]);

/**
 * ¿Este elemento se queda con las teclas que lleguen? Sí un campo de texto (de cualquier tipo que escriba), un textarea, un select
 * (escribir en él salta a la opción) y un contenteditable. No un radio, una casilla ni un botón: elegir con el mouse la prenda que trae el
 * cliente deja el foco en su radio, y el escáner tiene que seguir escuchando (Felipe 2026-12-15).
 */
export function esCampoParaEscribir(el: { tagName: string; type?: string; isContentEditable?: boolean } | null): boolean {
  if (!el) return false;
  if (el.isContentEditable) return true;
  const etiqueta = el.tagName.toUpperCase();
  if (etiqueta === "TEXTAREA" || etiqueta === "SELECT") return true;
  if (etiqueta === "INPUT") return !INPUT_SIN_TEXTO.has((el.type ?? "").toLowerCase());
  return false;
}
