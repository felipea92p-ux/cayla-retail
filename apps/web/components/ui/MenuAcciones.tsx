"use client";

import { Check, MoreHorizontal } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Globito } from "@/components/ui/Globito";
import { useDestinoFlotante } from "@/components/ui/useAnclaje";

export type ItemMenu = {
  clave: string;
  etiqueta: string;
  onSelect: () => void;
  /** Baja definitiva o algo que no se deshace solo: el texto va en rojo profundo. */
  peligro?: boolean;
  /** La opción se ve pero no se elige, y dice por qué debajo («ya se vendió: solo un líder la corrige», ADR-0263). Sigue
   *  alcanzable con las flechas (`aria-disabled`, no `disabled`): un lector de pantalla también tiene que oír el porqué. */
  motivo?: string;
  /** El `data-guia` de la opción, si la guía interactiva de la pantalla la toca para abrir lo que abre (ADR-0389): como `items[].guia` de `<Pestanas>`. */
  guia?: string;
  /** Un ícono de 16 px (o la muestra de un color) delante del nombre: para un menú que reúne lo que antes eran botones de ícono. */
  icono?: ReactNode;
  /** Cuántos esperan en esa opción («Por regularizar» 3): el globito ámbar a la derecha. Con 0 no se dibuja. */
  n?: number;
  /** Lo que oye el lector junto al número («por regularizar»). */
  queCuenta?: string;
  /** La opción puesta (el color que se ve): lleva su ✓. */
  elegida?: boolean;
};

const ANCHO = 208; // w-52
const ALTO_ITEM = 40;
const MARGEN = 8;

type Posicion = { top: number; left: number; maxHeight?: number };

/**
 * Dónde va un menú de `alto` px junto al botón `r`: abajo si cabe; si no, arriba si cabe; si no cabe en ninguno, del lado
 * con más lugar y con alto máximo (se desplaza por dentro). Nunca queda una opción fuera de la pantalla.
 */
function colocar(r: DOMRect, alto: number): Posicion {
  // Alineado al borde derecho del botón (su lugar de siempre, a la derecha de una fila); si el botón está en la mitad izquierda de la pantalla,
  // al borde izquierdo: si no, la lista se corre hasta el margen y se monta sobre el menú lateral.
  const alineado = r.left + r.width / 2 < window.innerWidth / 2 ? r.left : r.right - ANCHO;
  const left = Math.min(Math.max(MARGEN, alineado), window.innerWidth - ANCHO - MARGEN);
  const abajo = window.innerHeight - r.bottom - 4 - MARGEN;
  const arriba = r.top - 4 - MARGEN;
  if (alto <= abajo) return { top: r.bottom + 4, left };
  if (alto <= arriba) return { top: r.top - 4 - alto, left };
  return abajo >= arriba ? { top: r.bottom + 4, left, maxHeight: Math.max(ALTO_ITEM, abajo) } : { top: MARGEN, left, maxHeight: Math.max(ALTO_ITEM, arriba) };
}

/**
 * El menú «⋯» de una fila. Se dibuja en un portal con `position: fixed` (una tabla con `overflow-x-auto` recortaría
 * un menú absoluto) y se recoloca sobre el botón: hacia abajo si cabe, hacia arriba si no. Primero se ubica con un alto
 * estimado y, ya montado, con su alto REAL: una opción con `motivo` ocupa varias líneas, y con el estimado el menú se
 * abría hacia abajo y «Desactivar» quedaba fuera de la pantalla del celular (revisión 2026-09-28). Se cierra con Escape,
 * con un clic afuera, al desplazarse la página (no el propio menú) o al cambiar el tamaño de la ventana, y devuelve el
 * foco al botón. Flechas arriba y abajo recorren las opciones. La lista entra como la de un combo (`anim-revelar`): es
 * un menú, no un modal.
 *
 * Con el vidrio (ADR-0596, «A · La lista del combo», Felipe 2026-11-01) la lista ES la de un combo: la misma `lista-flotante` y la misma
 * gota (`opcion-activa`) en la opción donde estás, con el mouse o con las flechas (el mouse también le da el foco, así las flechas siguen
 * desde ahí). Sobre lo peligroso («Anular»), la gota se tiñe de rojo; lo que no se puede no la recibe. Las piezas, en
 * app/estilos/vidrio/notas-avisos-combos.css.
 *
 * El menú «Más» es una sola pieza (ADR-0358, ronda 13, Felipe eligió P1 el 2026-10-15; registro: docs/unificar/accion.menu.md):
 * donde cabe la palabra —la cabecera, una tarjeta, una barra—, `texto="Más"`: el secundario «Más ▾» (Clientes, 2026-09-30). En una
 * fila de una lista (muchas iguales: los roles, los comprobantes), sin `texto`: el «⋯» solo de 32 px, sin borde, como el lápiz de
 * Editar, con `etiqueta` («Más acciones de Vendedora») al pasar el mouse y para el lector.
 */
/** La cara del «⋯» de una fila: el ícono solo de 32 px, como el lápiz de Editar; su gota redonda con el filo de lo que se toca aparece
 *  al pasar el mouse, con el foco y mientras su menú está abierto (`icono-fila`, «A · Gota al pasar», ADR-0596). */
const CLASE_PUNTOS = "icono-fila grid h-8 w-8 shrink-0 place-items-center disabled:cursor-not-allowed disabled:opacity-45";

/** El «⋯» con círculo (`redondo`): la misma medida y el mismo gesto que «Volver», con el borde de lo que se toca. */
const CLASE_REDONDO =
  // Con el dedo, su zona llega a 44 px como la de «Volver» (34 + 2 × 5 desde adentro del borde): se dibuja igual (/milimetro 2026-12-21: medía 34).
  "relative grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full border border-borde-control bg-papel text-tinta transition-colors hover:border-tinta/50 aria-expanded:border-tinta/50 disabled:cursor-not-allowed disabled:opacity-50 after:absolute after:inset-0 after:rounded-full after:content-[''] pointer-coarse:after:-inset-[6px]";

/** El «⋯» de la cabecera de una pantalla en el celular: del alto de los botones que reemplaza (44 px dibujados, ADR-0611). */
const CLASE_CABECERA =
  "relative grid h-11 w-11 shrink-0 place-items-center rounded-full border border-borde-control bg-papel text-tinta transition-colors hover:border-tinta/50 aria-expanded:border-tinta/50 disabled:cursor-not-allowed disabled:opacity-50";

/** El mismo «⋯» cuando abre una hoja en vez de una lista (las opciones de un comprobante): `que` va en «Más acciones de <que>». */
export function BotonPuntos({ que, onClick, className = "", guia }: { que: string; onClick: () => void; className?: string; guia?: string }) {
  const nombre = `Más acciones de ${que}`;
  return (
    <button type="button" aria-label={nombre} title={nombre} aria-haspopup="dialog" onClick={onClick} data-guia={guia} className={`${CLASE_PUNTOS} ${className}`}>
      <MoreHorizontal aria-hidden className="h-4 w-4" />
    </button>
  );
}

export function MenuAcciones({
  etiqueta,
  items,
  deshabilitado = false,
  texto,
  guia,
  redondo = false,
  pendientes = 0,
  cara,
}: {
  etiqueta: string;
  items: ItemMenu[];
  deshabilitado?: boolean;
  /** Si viene, el botón dice esto (con la forma de un botón secundario) en vez de «⋯». */
  texto?: string;
  /** El `data-guia` del botón, si la guía interactiva de la pantalla lo enciende. */
  guia?: string;
  /** El «⋯» con su círculo a la vista, como la flecha de «Volver» (34 px, borde y papel): para el que está solo en una cabecera, donde
   *  el de 32 px sin borde de las filas se pierde junto al resto (Recibir ▸ Contar, Felipe 2026-11-03). */
  redondo?: boolean | "cabecera";
  /** Cuánto espera adentro, sumado: el número en ámbar en la esquina del «⋯», para que agrupar no esconda lo pendiente. */
  pendientes?: number;
  /** El botón con la cara de quien lo usa (su clase y su contenido) en vez de «Más ▾» o «⋯»: «Añadir foto», que con el dedo
   *  pregunta «Tomar foto» o «Elegir de la galería» (`BotonFoto`, Felipe 2026-12-21). */
  cara?: { clase: string; contenido: ReactNode };
}) {
  const [abierto, setAbierto] = useState(false);
  const [pos, setPos] = useState<Posicion | null>(null);
  // La opción donde está la gota: la que tiene el foco (el mouse también se lo da). -1: ninguna.
  const [activo, setActivo] = useState(-1);
  const boton = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  // Abierto con el teclado (Enter o espacio): la gota arranca en la primera opción. Con el mouse no: una lista de una sola opción
  // peligrosa nacía ya teñida de rojo, como si alguien la hubiera elegido.
  const conTeclado = useRef(false);
  // Dentro de una hoja, la lista cuelga de su capa de listas (como los combos, ADR-0211): en `document.body` quedaba fuera de la hoja, el foco
  // seguía atrapado en ella y el Escape que debía cerrar solo el menú cerraba la hoja entera (/chaos del modal de Existencias, 2026-11-24).
  const destino = useDestinoFlotante(boton, abierto);

  const cerrar = useCallback((devolverFoco: boolean) => {
    setAbierto(false);
    setActivo(-1);
    if (devolverFoco) boton.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!abierto || !boton.current) return;
    setPos(colocar(boton.current.getBoundingClientRect(), items.length * ALTO_ITEM + 12));
  }, [abierto, items.length]);

  // El menú existe recién cuando ya hay posición (segundo render): el foco a la primera opción se pide entonces,
  // no al abrir — si no, `menu.current` todavía es nulo y el teclado se queda en el botón.
  const montado = abierto && pos !== null;

  // Ya montado, se mide su alto de verdad (antes de pintar: no se ve el salto) y se recoloca si el estimado no alcanzaba.
  useLayoutEffect(() => {
    if (!montado || !menu.current || !boton.current) return;
    const alto = Math.max(menu.current.scrollHeight, menu.current.getBoundingClientRect().height);
    const real = colocar(boton.current.getBoundingClientRect(), alto);
    setPos((p) => (p && p.top === real.top && p.left === real.left && p.maxHeight === real.maxHeight ? p : real));
  }, [montado]);

  useEffect(() => {
    if (!montado) return;
    if (conTeclado.current) menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    else menu.current?.focus({ preventScroll: true });
  }, [montado]);

  useEffect(() => {
    if (!abierto) return;
    const afuera = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !boton.current?.contains(t)) cerrar(false);
    };
    const cierra = () => cerrar(false);
    // Desplazar la página cierra el menú (quedaría flotando lejos de su botón); desplazar el propio menú, no.
    const alDesplazar = (e: Event) => {
      if (e.target instanceof Node && menu.current?.contains(e.target)) return;
      cerrar(false);
    };
    document.addEventListener("pointerdown", afuera);
    window.addEventListener("resize", cierra);
    window.addEventListener("scroll", alDesplazar, true);
    return () => {
      document.removeEventListener("pointerdown", afuera);
      window.removeEventListener("resize", cierra);
      window.removeEventListener("scroll", alDesplazar, true);
    };
  }, [abierto, cerrar]);

  function alTeclear(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      // Este Escape cerró el menú: que no siga hasta un modal o un atajo de la pantalla (useEscapeLibre.ts).
      e.stopPropagation();
      cerrar(true);
    } else if (e.key === "Tab") {
      cerrar(false);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const filas = Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
      const i = filas.indexOf(document.activeElement as HTMLElement);
      const sig = e.key === "ArrowDown" ? (i + 1) % filas.length : i < 0 ? filas.length - 1 : (i - 1 + filas.length) % filas.length;
      filas[sig]?.focus();
    }
  }

  return (
    <>
      <button
        ref={boton}
        type="button"
        aria-label={pendientes > 0 ? `${etiqueta}: ${pendientes} ${pendientes === 1 ? "pendiente" : "pendientes"}` : etiqueta}
        aria-haspopup="menu"
        aria-expanded={abierto}
        disabled={deshabilitado}
        data-guia={guia}
        title={texto || cara ? undefined : etiqueta}
        onClick={(e) => {
          conTeclado.current = e.detail === 0;
          setAbierto((a) => !a);
        }}
        className={cara ? cara.clase : texto ? "btn-cayla btn-secundario inline-flex items-center gap-2" : redondo === "cabecera" ? CLASE_CABECERA : redondo ? CLASE_REDONDO : CLASE_PUNTOS}
      >
        {cara || texto ? (
          // La palabra (o la cara de quien lo usa) con su «▾», que da media vuelta al abrirse: dice que abre una lista y que está abierta.
          <>
            {cara ? cara.contenido : texto}
            <svg aria-hidden viewBox="0 0 10 6" className={`h-1.5 w-2.5 shrink-0 transition-transform duration-(--t-cambio) ease-cayla motion-reduce:transition-none ${abierto ? "-rotate-180" : ""}`}>
              <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
            </svg>
          </>
        ) : (
          <MoreHorizontal aria-hidden className={redondo === "cabecera" ? "h-5 w-5" : "h-4 w-4"} />
        )}
        {pendientes > 0 && <Globito n={pendientes} pide esquina className="absolute -right-1 -top-1" />}
      </button>
      {abierto &&
        pos &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            tabIndex={-1}
            aria-label={etiqueta}
            onKeyDown={alTeclear}
            style={{ top: pos.top, left: pos.left, width: ANCHO, maxHeight: pos.maxHeight }}
            className={`lista-flotante lista-menu anim-revelar fixed z-[60] py-1.5 text-sm focus:outline-none ${pos.maxHeight ? "overflow-y-auto overscroll-contain" : ""}`}
          >
            {items.map((it, i) => (
              <button
                key={it.clave}
                type="button"
                role="menuitem"
                aria-disabled={it.motivo ? true : undefined}
                aria-current={it.elegida || undefined}
                data-peligro={it.peligro || undefined}
                data-guia={it.guia}
                onMouseEnter={(e) => e.currentTarget.focus({ preventScroll: true })}
                onFocus={() => setActivo(i)}
                onClick={() => {
                  if (it.motivo) return;
                  // El foco vuelve al botón ANTES de la acción (el «menú de acciones» de WAI-ARIA): la opción desaparece con el menú,
                  // y la hoja que abra la acción recuerda este botón para devolverle el foco al cerrarse (ADR-0736).
                  cerrar(true);
                  it.onSelect();
                }}
                // Como las filas de la lista de un combo (`Desplegable`): entran en cascada, 30 ms una de otra.
                style={{ animationDelay: `${i * 30}ms` }}
                className={`anim-revelar mx-1.5 block w-[calc(100%-0.75rem)] px-2.5 py-2 text-left focus:outline-none ${
                  it.motivo
                    ? "cursor-not-allowed text-tinta/45 focus-visible:bg-tinta/[0.03]"
                    : `${i === activo ? "opcion-activa" : ""} ${it.peligro ? "text-rojo-profundo" : "text-tinta"}`
                }`}
              >
                {it.icono || it.n || it.elegida ? (
                  <span className="flex items-center gap-2.5">
                    {it.icono}
                    <span className="min-w-0 flex-1">{it.etiqueta}</span>
                    {it.n ? <Globito n={it.n} pide etiqueta={it.queCuenta} /> : null}
                    {it.elegida && <Check aria-hidden className="h-4 w-4 shrink-0" />}
                  </span>
                ) : (
                  it.etiqueta
                )}
                {it.motivo && <span className="mt-0.5 block text-xs leading-snug text-tinta/60">{it.motivo}</span>}
              </button>
            ))}
          </div>,
          destino ?? document.body
        )}
    </>
  );
}
