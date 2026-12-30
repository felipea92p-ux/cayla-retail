/** Al cambiar lo que muestra la mesa, el lector y el teclado empiezan en su título. Vive aquí, y no en cada componente, para ser siempre la misma función:
 *  una nueva en cada dibujo volvería a llevarse el foco. */
export const alTitulo = (h: HTMLHeadingElement | null) => h?.focus({ preventScroll: true });
