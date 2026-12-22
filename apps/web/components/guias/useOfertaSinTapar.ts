"use client";

// La oferta de la guía de la primera vez no tapa (2026-12-22). En Finanzas ▸ Dinero, a 1440 × 900, la tarjeta tapaba la punta de la barra de
// abajo y, con la página al fondo, los chips «Sin cuenta» y «Ver todas con filtros» quedaban debajo sin forma de sacarlos. Dos cosas:
//   1. Se apoya encima de lo que ya flota abajo en su columna (la barra de Finanzas, la isla del celular, la insignia de una estación):
//      `--guia-oferta-piso`, en la propia oferta.
//   2. Mientras está abierta, la pantalla deja ese alto de aire al final, como la barra de Finanzas (`telar.css`): `--guia-oferta-reserva`,
//      en `<html>`, que lee `estilos/guias.css`. Al cerrarse, el aire se va; si se cerró con un clic, `<PaginaEstable>` evita el salto.
// Las cuentas son puras (`pisoDeLaOferta`, `reservaDeLaOferta`, lib/guias/reglas.ts, con su prueba). Aquí solo se mide.

import { useLayoutEffect } from "react";
import { flotaAbajo, pisoDeLaOferta, reservaDeLaOferta, type Caja, type Ventana } from "@/lib/guias/reglas";

/** Las piezas fijas a la vista que flotan contra el borde de abajo, fuera de la oferta y de la demo. Recorre la pantalla una vez por medida:
 *  la oferta sale una vez por persona y por pantalla. */
function loQueFlotaAbajo(oferta: HTMLElement, ventana: Ventana): Caja[] {
  const salida: Caja[] = [];
  const recorrido = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
  for (let n = recorrido.nextNode(); n; n = recorrido.nextNode()) {
    const el = n as HTMLElement;
    // El botón de desarrollo de Next (solo en local) no es del ERP.
    if (el === oferta || oferta.contains(el) || el.closest(".guia-capa") || el.tagName === "NEXTJS-PORTAL") continue;
    if (getComputedStyle(el).position !== "fixed") continue;
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = el.getBoundingClientRect();
    const caja = { top: r.top, left: r.left, width: r.width, height: r.height };
    if (flotaAbajo(caja, ventana)) salida.push(caja);
  }
  return salida;
}

export function useOfertaSinTapar(oferta: HTMLElement | null) {
  useLayoutEffect(() => {
    if (!oferta) return;
    const raiz = document.documentElement;
    const medir = () => {
      const ventana = { ancho: raiz.clientWidth, alto: raiz.clientHeight };
      const caja = oferta.getBoundingClientRect();
      const piso = pisoDeLaOferta({ left: caja.left, right: caja.right }, loQueFlotaAbajo(oferta, ventana), ventana);
      oferta.style.setProperty("--guia-oferta-piso", `${piso}px`);
      raiz.style.setProperty("--guia-oferta-reserva", `${reservaDeLaOferta(piso, caja.height)}px`);
    };
    // Antes de pintar: la oferta aparece ya en su lugar, sin saltar.
    medir();
    let cuadro = 0;
    const otraVez = () => {
      cancelAnimationFrame(cuadro);
      cuadro = requestAnimationFrame(medir);
    };
    const observador = new ResizeObserver(otraVez);
    observador.observe(oferta);
    window.addEventListener("resize", otraVez);
    return () => {
      cancelAnimationFrame(cuadro);
      observador.disconnect();
      window.removeEventListener("resize", otraVez);
      raiz.style.removeProperty("--guia-oferta-reserva");
    };
  }, [oferta]);
}
