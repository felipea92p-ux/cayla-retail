"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import {
  VARIABLE_RESERVA,
  VENTANA_TRAS_CLIC_MS,
  esCambioDeVista,
  esChangeInmediatoAlClic,
  esContinuacionDeTecleo,
  flotaSobreOtraSuperficie,
  puedeSoltar,
  reservaNecesaria,
  reservaPublicada,
  sinReservaPorZona,
  ZONA_SIN_RESERVA_EN_CELULAR,
  type Medida,
} from "@/lib/pagina-estable-reglas";

/* ====================================================================
   PaginaEstable · la página no se encoge bajo el mouse (ADR-0185)

   Montado UNA vez en `app/layout.tsx`, como el loader general. Ninguna pantalla tiene que hacer nada: después de
   cada clic, `change` (un select, una casilla) o tecla escrita en un buscador, vigila el contenedor que se
   desplaza —la página o la ventana (`<Modal>`) donde ocurrió— y, si el navegador tuvo que recortar el scroll
   porque el contenido se acortó, reserva ese alto como aire al fondo y devuelve la vista adonde estaba.

   Dos redes, no una (2026-09-25). La primera revisión ocurre en un `queueMicrotask` disparado en el mismo tick
   del evento: cubre el caso más común —React ya repintó de forma síncrona (cerrar un panel, quitar una fila)— y
   se adelanta al `ResizeObserver`, que entrega sus avisos alineados a un cuadro de render y, medido, puede tardar
   varios cuadros más de lo que su nombre promete. El `ResizeObserver` sigue de guardia como red de seguridad para
   lo que tarda más que un tick (una animación de salida, un `fetch`, el filtrado con demora de un buscador).

   La reserva se suelta sola apenas queda fuera de la vista. La regla (qué es un recorte, qué es un scroll que
   pidió el código, y cuándo un evento continúa una vigilancia en vez de abrir otra) vive en
   `lib/pagina-estable-reglas.ts`, pura y probada.

   Lo que esto no reemplaza: un bloque que cambia de alto con cada opción (los datos de cada medio de pago) sigue
   reservando su propio lugar (`LineasPago`, `PagoPiezas`), para que ni siquiera aparezca aire.

   Dos cuidados al escribir la reserva (2026-11-18, ver `pintarReserva`): se escribe SIN transición, y en una ventana
   se publica además en `--reserva-abajo`, para que el pie pegado de la hoja (`.pie-hoja-fijo`) se quede al fondo.
   ==================================================================== */

type Reserva = { contenedor: Element; destino: HTMLElement; px: number; paddingInline: string };

const EVENTO_SOLTAR = "pagina-estable:soltar";

/** Para un clic que cambia de VISTA sin cambiar de URL (el ticket de Vender pasa a «Cobro» en el celular): la
 *  pantalla nueva es otra cosa, no un bloque que se acortó, igual que un enlace. Suelta la reserva y deja de
 *  vigilar, para que quien la llama lleve la vista adonde corresponde. Llamarla antes de pintar
 *  (`useLayoutEffect`), o el aire alcanza a verse un cuadro. */
export function soltarPaginaEstable() {
  window.dispatchEvent(new Event(EVENTO_SOLTAR));
}

/**
 * Escribe el relleno del fondo y, en una ventana, publica cuánto de él es reserva (`--reserva-abajo`).
 *
 * SIN TRANSICIÓN. Con las animaciones apagadas (el estado de fábrica, ADR-0625) todo elemento lleva una transición de
 * 0,01 ms: el relleno recién escrito no existía todavía para el navegador en este mismo tick, `llevarA` no podía
 * devolver la vista (seguía recortada), la reserva quedaba a la vista sin haber servido y se ponía y quitaba cuadro
 * por cuadro hasta el fin de la vigilancia (medido el 2026-11-18 en «Registrar proveedor»). Por eso se apaga la
 * transición de este elemento solo durante la escritura, y se le pide una medida para que el navegador la dé por hecha.
 *
 * LA VARIABLE. El pie pegado de una hoja mide su pegado desde el relleno de la hoja: con la reserva sumada quedaba esa
 * cantidad más arriba, encima del contenido. `.pie-hoja-fijo` (globals.css) la lee y baja lo mismo. Solo en una ventana
 * (`reservaPublicada`): una variable CSS se hereda, y puesta en el `body` le llegaría al pie de toda hoja abierta encima.
 */
function pintarReserva(destino: HTMLElement, relleno: string, reservaPx: number, enVentana: boolean) {
  const transicion = destino.style.transition;
  destino.style.transition = "none";
  destino.style.paddingBottom = relleno;
  const publicada = reservaPublicada(reservaPx, enVentana);
  if (publicada) destino.style.setProperty(VARIABLE_RESERVA, publicada);
  else destino.style.removeProperty(VARIABLE_RESERVA);
  void destino.offsetHeight;
  destino.style.transition = transicion;
}

/** Un campo donde se escribe: tocarlo solo pone el cursor. */
function esCajaDeTexto(el: EventTarget | null) {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el instanceof HTMLTextAreaElement) return true;
  return el instanceof HTMLInputElement && /^(text|search|email|tel|url|number|password|date|time|datetime-local|month)$/.test(el.type);
}

function esPagina(el: Element) {
  return el === document.scrollingElement || el === document.documentElement || el === document.body;
}

/** La capa donde `<Modal>` cuelga las listas flotantes de su hoja: la misma seña con que `useDestinoFlotante` (useAnclaje.ts) reconoce la hoja. */
const CAPA_DE_LO_QUE_FLOTA = ":scope > [data-capa-flotante]";

/** El contenedor que se desplaza y contiene al elemento tocado: una ventana con scroll propio, o la página. */
function contenedorDe(el: Element | null): Element {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    const estilo = getComputedStyle(n);
    // Una lista flotante (`fixed`: la de un combo) tiene scroll propio, pero lo que se acorta es lo de detrás. Una hoja llevada a pantalla
    // completa también es `fixed` y no flota: es la superficie (ver `flotaSobreOtraSuperficie`).
    const fija = estilo.position === "fixed";
    if (flotaSobreOtraSuperficie(fija, fija && n.querySelector(CAPA_DE_LO_QUE_FLOTA) !== null)) continue;
    const oy = estilo.overflowY;
    if ((oy === "auto" || oy === "scroll" || oy === "overlay") && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return document.scrollingElement ?? document.documentElement;
}

function medir(c: Element): Medida {
  return esPagina(c)
    ? { arriba: window.scrollY, alto: document.documentElement.scrollHeight, visible: window.innerHeight }
    : { arriba: c.scrollTop, alto: c.scrollHeight, visible: c.clientHeight };
}

function llevarA(c: Element, arriba: number) {
  if (esPagina(c)) window.scrollTo({ top: arriba, behavior: "instant" });
  else c.scrollTop = arriba;
}

/**
 * Marca su zona para que, en el celular, `<PaginaEstable>` no reserve aire al fondo: la página y sus hojas se recogen con su contenido
 * (`sinReservaPorZona`). Va una vez en el layout de la zona (hoy, Recibir); mientras está montada, la marca vive en `<html>`, que es lo que
 * también alcanza a las hojas, montadas en un portal fuera de la página. En la computadora no cambia nada.
 */
export function SinReservaEnCelular() {
  useEffect(() => {
    const raiz = document.documentElement;
    raiz.setAttribute(ZONA_SIN_RESERVA_EN_CELULAR, "");
    return () => raiz.removeAttribute(ZONA_SIN_RESERVA_EN_CELULAR);
  }, []);
  return null;
}

export function PaginaEstable() {
  const pathname = usePathname();
  const alNavegar = useRef<() => void>(() => {});

  useEffect(() => {
    let reserva: Reserva | null = null;
    let vigilancia: { contenedor: Element; alClic: Medida; url: string; ro: ResizeObserver; fin: number; inicio: number; objetivo: EventTarget | null } | null = null;

    function soltar() {
      if (!reserva) return;
      pintarReserva(reserva.destino, reserva.paddingInline, 0, false);
      reserva.contenedor.removeEventListener("scroll", alDesplazar);
      if (esPagina(reserva.contenedor)) window.removeEventListener("scroll", alDesplazar);
      reserva = null;
    }

    function alDesplazar() {
      if (reserva && puedeSoltar(medir(reserva.contenedor), reserva.px)) soltar();
    }

    function revisar() {
      if (!vigilancia) return;
      const { contenedor, alClic, url } = vigilancia;
      if (!contenedor.isConnected) return terminarVigilancia();
      // El clic fue un enlace: la pantalla nueva es otra cosa, no un bloque que se acortó.
      if (location.href !== url) return alNavegar.current();
      const ahora = medir(contenedor);
      // Tampoco es un bloque que se acortó si volver adonde estaba dejaría la pantalla casi sin contenido: lo que se veía ya no existe (la red, ver reglas).
      if (esCambioDeVista(alClic, ahora, reserva?.contenedor === contenedor ? reserva.px : 0)) return alNavegar.current();
      if (reserva && reserva.contenedor === contenedor && puedeSoltar(ahora, reserva.px)) soltar();
      const falta = reservaNecesaria(alClic, ahora);
      if (falta <= 0) return;

      if (!reserva || reserva.contenedor !== contenedor) {
        soltar();
        const destino = (esPagina(contenedor) ? document.body : contenedor) as HTMLElement;
        reserva = { contenedor, destino, px: 0, paddingInline: destino.style.paddingBottom };
        (esPagina(contenedor) ? window : contenedor).addEventListener("scroll", alDesplazar, { passive: true });
      }
      reserva.px += falta;
      const base = parseFloat(getComputedStyle(reserva.destino).paddingBottom) || 0;
      pintarReserva(reserva.destino, `${base + falta}px`, reserva.px, !esPagina(contenedor));
      llevarA(contenedor, alClic.arriba);
    }

    function terminarVigilancia() {
      if (!vigilancia) return;
      vigilancia.ro.disconnect();
      window.clearTimeout(vigilancia.fin);
      vigilancia = null;
    }

    function alInteractuar(e: Event) {
      // Un clic en una casilla dispara después su `change`, cuando React ya repintó: medir ahí tomaría la foto de
      // DESPUÉS del recorte. El `change` solo abre vigilancia propia si no viene pegado a un clic (un select con teclado).
      if (esChangeInmediatoAlClic(e.type, vigilancia ? performance.now() - vigilancia.inicio : null)) return;
      // Una zona que en el celular se recoge con su contenido (`<SinReservaEnCelular>`, hoy Recibir): ni vigila ni deja aire.
      if (sinReservaPorZona(document.documentElement.hasAttribute(ZONA_SIN_RESERVA_EN_CELULAR), window.innerWidth)) {
        terminarVigilancia();
        soltar();
        return;
      }
      // Medir menos (ADR-0623): una letra más en el mismo campo sigue la ráfaga sin volver a buscar su contenedor (recorrer los
      // ancestros con `getComputedStyle` en cada tecla era el costo), y un clic que solo pone el cursor en una caja de texto no
      // puede achicar nada.
      if (vigilancia && e.type === "input" && e.target === vigilancia.objetivo) {
        window.clearTimeout(vigilancia.fin);
        vigilancia.fin = window.setTimeout(terminarVigilancia, VENTANA_TRAS_CLIC_MS);
        return;
      }
      if (e.type === "click" && esCajaDeTexto(e.target)) return;
      const contenedor = contenedorDe(e.target instanceof Element ? e.target : null);
      // Una lista que scrollea por dentro y debe recogerse con su contenido (el ticket de Vender) no quiere aire al fondo.
      if (contenedor.hasAttribute("data-sin-reserva")) return terminarVigilancia();
      // Ráfaga de tecleo (buscador con filtrado en vivo): no reabrir vigilancia con cada letra —se perdería la
      // foto de «antes de escribir»— solo estirar el plazo. La vigilancia ya abierta (por la primera letra) sigue
      // corriendo su propio ResizeObserver y su propio microtask ya disparado; no hace falta otro por tecla.
      if (vigilancia && esContinuacionDeTecleo(e.type, true, vigilancia.contenedor === contenedor)) {
        window.clearTimeout(vigilancia.fin);
        vigilancia.fin = window.setTimeout(terminarVigilancia, VENTANA_TRAS_CLIC_MS);
        return;
      }
      terminarVigilancia();
      const ro = new ResizeObserver(revisar);
      // La página: el `body` cambia de alto con todo lo que hay dentro. Una ventana: ella y sus hijos directos
      // (su propio alto no cambia mientras el contenido pase del tope; el de sus hijos sí).
      if (esPagina(contenedor)) ro.observe(document.body);
      else [contenedor, ...Array.from(contenedor.children)].forEach((n) => ro.observe(n));
      vigilancia = { contenedor, alClic: medir(contenedor), url: location.href, ro, fin: window.setTimeout(terminarVigilancia, VENTANA_TRAS_CLIC_MS), inicio: performance.now(), objetivo: e.target };
      // Primera red (ver comentario de arriba del archivo): si React ya repintó de forma síncrona en este mismo
      // tick, este microtask lo detecta y corrige ANTES de que el navegador llegue a pintar la posición recortada
      // — medido: el ResizeObserver por sí solo puede tardar varios cuadros más. `revisar` no hace nada si
      // `reservaNecesaria` da 0 (nada se acortó todavía, o no hacía falta reservar), así que no cuesta de más
      // cuando la interacción no toca el alto de nada — el caso de casi todos los clics del sistema.
      queueMicrotask(revisar);
    }

    // Una navegación empieza arriba y sin reserva.
    alNavegar.current = () => {
      terminarVigilancia();
      soltar();
    };
    const alVolver = () => alNavegar.current();

    document.addEventListener("click", alInteractuar, true);
    document.addEventListener("change", alInteractuar, true);
    document.addEventListener("input", alInteractuar, true);
    window.addEventListener("popstate", alVolver);
    window.addEventListener(EVENTO_SOLTAR, alVolver);
    return () => {
      document.removeEventListener("click", alInteractuar, true);
      document.removeEventListener("change", alInteractuar, true);
      document.removeEventListener("input", alInteractuar, true);
      window.removeEventListener("popstate", alVolver);
      window.removeEventListener(EVENTO_SOLTAR, alVolver);
      terminarVigilancia();
      soltar();
    };
  }, []);

  useEffect(() => alNavegar.current(), [pathname]);

  return null;
}
