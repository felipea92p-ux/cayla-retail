"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * El panel de cobro queda quieto donde empieza (en escritorio; `.ap-ticket[data-cobro]` en `app/estilos/vidrio/vender.css`): se mide su lugar
 * en la página y su alto llega hasta el borde de la pantalla, con lo de en medio corriendo por dentro. Así el responsable y el botón que cobra
 * («Entregar y cobrar», «Confirmar y cobrar») siempre están a la vista (ADR-0720, la Mínima). `clave`: se vuelve a medir cuando cambia (otro
 * apartado, otro paso).
 */
export function useTopeDelCobro<T extends HTMLElement>(clave: unknown) {
  const panel = useRef<T>(null);
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    const medir = () => {
      el.style.removeProperty("--cobro-tope");
      el.style.setProperty("--cobro-tope", `${Math.round(el.getBoundingClientRect().top + window.scrollY)}px`);
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [clave]);
  return panel;
}
