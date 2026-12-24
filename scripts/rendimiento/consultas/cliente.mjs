/**
 * Lo que el servidor ve de un archivo `"use client"`: una referencia, no el componente (ADR-0767). El recorrido la reconoce por su
 * marca y no entra; llamarla falla como en Next, que es la regla «Server Components y archivos "use client"» del repo.
 */
export const DE_CLIENTE = Symbol.for("react.client.reference");

export function referenciaDeCliente(archivo, nombre) {
  const referencia = function () {
    throw new Error(`Se llamó desde el servidor a «${nombre}» de ${archivo}, que es un archivo "use client": la lógica pura va en lib/*.ts.`);
  };
  referencia.$$typeof = DE_CLIENTE;
  referencia.$$id = `${archivo}#${nombre}`;
  return referencia;
}
