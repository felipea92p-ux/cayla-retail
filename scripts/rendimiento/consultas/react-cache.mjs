// `cache()` de React como se porta mientras se arma una pantalla (ADR-0767): una vez por petición y por argumentos (los primitivos
// por valor, los objetos por identidad; lo que lanzó, vuelve a lanzar). Fuera de una petición no recuerda nada, igual que React
// fuera de un armado. Es lo mismo que mira el contador para saber si Next junta las lecturas idénticas.
import { peticionEnCurso } from "./peticion.mjs";

const nodoNuevo = () => ({ hijos: new Map(), estado: 0, valor: undefined });

export function cache(fn) {
  return function (...argumentos) {
    const peticion = peticionEnCurso();
    if (!peticion) return fn.apply(null, argumentos);
    let nodo = peticion.recordado.get(fn);
    if (!nodo) peticion.recordado.set(fn, (nodo = nodoNuevo()));
    for (const argumento of argumentos) {
      let hijo = nodo.hijos.get(argumento);
      if (!hijo) nodo.hijos.set(argumento, (hijo = nodoNuevo()));
      nodo = hijo;
    }
    if (nodo.estado === 1) return nodo.valor;
    if (nodo.estado === 2) throw nodo.valor;
    try {
      nodo.valor = fn.apply(null, argumentos);
      nodo.estado = 1;
      return nodo.valor;
    } catch (error) {
      nodo.estado = 2;
      nodo.valor = error;
      throw error;
    }
  };
}
