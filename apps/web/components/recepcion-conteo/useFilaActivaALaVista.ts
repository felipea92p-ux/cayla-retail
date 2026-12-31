"use client";

import { useEffect, useRef } from "react";

const AIRE = 8;

/**
 * Una lista con su propio scroll deja a la vista su fila activa (`data-activa`) cuando esta cambia: al llevar una prenda al stock se pasa a la que sigue, que puede
 * haber quedado abajo. Mueve solo el scroll de la lista, nunca el de la página (`scrollIntoView` podría llevarse la página entera).
 */
export function useFilaActivaALaVista<T extends HTMLElement>(...claves: readonly (string | null)[]) {
  const lista = useRef<T>(null);
  const clave = claves.join("|");
  useEffect(() => {
    const cuadro = requestAnimationFrame(() => {
      const caja = lista.current;
      const fila = caja?.querySelector<HTMLElement>("[data-activa]");
      if (!caja || !fila) return;
      const c = caja.getBoundingClientRect();
      const f = fila.getBoundingClientRect();
      if (f.top < c.top + AIRE) caja.scrollTop -= c.top + AIRE - f.top;
      else if (f.bottom > c.bottom - AIRE) caja.scrollTop += f.bottom - c.bottom + AIRE;
    });
    return () => cancelAnimationFrame(cuadro);
  }, [clave]);
  return lista;
}
