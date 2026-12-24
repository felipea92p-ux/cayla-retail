/**
 * Recorre lo que devuelve una pantalla y corre cada Server Component que encuentra, como hace React al armarla en el servidor
 * (ADR-0767). No dibuja nada: solo hace que la carga de datos de cada componente corra, que es lo que se quiere contar.
 *
 * LA REGLA. Una función es un Server Component: se llama con sus props y se sigue por lo que devuelve. Una referencia de cliente
 * (un archivo `"use client"`, `next/link`…) no se llama: se sigue por sus props, porque el servidor le puede haber pasado otros
 * componentes suyos (`<AppShell>{children}</AppShell>`, `acciones={<Boton… />}`). Los hermanos van a la vez, como en React, y cada
 * aparición de un componente corre (no se recuerda cuál ya se vio).
 * Lo que lanza un componente sube tal cual: si la pantalla no se puede armar con los datos de mentira, la medida falla y lo dice.
 */
import { DE_CLIENTE } from "./cliente.mjs";

const ELEMENTO = new Set([Symbol.for("react.transitional.element"), Symbol.for("react.element")]);
const esPlano = (x) => Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null;
/** Un árbol de pantalla no llega ni cerca: es el freno para un dato que se apunta a sí mismo. */
const HONDURA_MAXIMA = 200;

export async function recorrer(nodo, hondura = 0) {
  if (nodo === null || typeof nodo !== "object") return;
  if (hondura > HONDURA_MAXIMA) throw new Error(`El árbol de la pantalla pasa de ${HONDURA_MAXIMA} niveles: ¿un dato que se apunta a sí mismo en las props?`);
  if (typeof nodo.then === "function") return recorrer(await nodo, hondura);
  if (ELEMENTO.has(nodo.$$typeof)) {
    const { type, props } = nodo;
    if (typeof type === "function" && type.$$typeof !== DE_CLIENTE) return recorrer(await type(props ?? {}), hondura + 1);
    // Una etiqueta (`div`), un Fragment, un Suspense o una referencia de cliente: se sigue por lo que recibió.
    return recorrer(props, hondura + 1);
  }
  // Listas y objetos de props (`{ celda: <Precio … /> }`) pueden llevar componentes adentro. Una fecha, un Map o una instancia no se abren.
  if (Array.isArray(nodo)) await Promise.all(nodo.map((hijo) => recorrer(hijo, hondura + 1)));
  else if (esPlano(nodo)) await Promise.all(Object.values(nodo).map((valor) => recorrer(valor, hondura + 1)));
}
