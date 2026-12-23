"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { atributosDeFiesta } from "@/lib/fiestas";

/**
 * Mantiene al día los adornos de fin de año (lib/fiestas.ts): al pasar de una página a otra pone el de la que viene, y una pestaña que se quedó
 * abierta cambia de temporada sola a la medianoche. El primero lo pone el script del `<head>`, antes de pintar. No dibuja nada.
 */
export function VigiaDeFiestas() {
  const ruta = usePathname();
  useEffect(() => {
    const raiz = document.documentElement;
    const poner = () => {
      for (const [nombre, valor] of Object.entries(atributosDeFiesta(Date.now(), ruta))) {
        if (valor === null) raiz.removeAttribute(nombre);
        else if (raiz.getAttribute(nombre) !== valor) raiz.setAttribute(nombre, valor);
      }
    };
    poner();
    const reloj = setInterval(poner, 30_000);
    return () => clearInterval(reloj);
  }, [ruta]);
  // La entrada (las esferas que se mecen, las luces que se prenden) es una sola por visita: no se repite en cada página.
  useEffect(() => {
    const fin = setTimeout(() => document.documentElement.removeAttribute("data-fiesta-llega"), 5000);
    return () => clearTimeout(fin);
  }, []);
  return null;
}
