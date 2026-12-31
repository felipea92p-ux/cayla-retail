"use client";

import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Modal } from "@/components/ui/Modal";
import { useDestinoFlotante, usePosicionLista } from "@/components/ui/useAnclaje";
import { useEnCelular } from "@/components/ui/useEnCelular";

// La lista que abre un campo de Recibir (ADR-0781): cuelga de su botón y, en el celular, es la hoja que sube desde abajo (`<Modal>`). Todo cierre —«Listo», tocar
// afuera, Escape, bajarla con el dedo, «atrás»— pasa por `alCerrar`, que guarda y dice si ya puede irse. CSS: app/estilos/vidrio/recibir-campo.css.

type Cierre = "listo" | "afuera";
type Props = {
  /** De dónde cuelga: el foco vuelve ahí al cerrar. */
  control: RefObject<HTMLElement | null>;
  titulo: string;
  /** La carta, de colores o de telas: más ancha. */
  carta?: boolean;
  /** Alto máximo de la lista. */
  alto?: number;
  ancho?: number;
  /** Mientras guarda no se cierra. */
  bloqueado?: boolean;
  alCerrar?: (desde: Cierre) => boolean | Promise<boolean>;
  onCerrar: () => void;
  /** Recibe «Listo»: guarda y, si se pudo, cierra. */
  children: (listo: () => void) => ReactNode;
};

const AIRE = 10;
const SEPARACION = 8;
const ANCHO_DE_LA_CARTA = 640;

export function PanelDeCampo(props: Props) {
  const { titulo, carta = false, bloqueado = false, alCerrar, onCerrar, children } = props;
  const enCelular = useEnCelular();
  const pedir = (desde: Cierre, cerrar: () => void) => {
    const puede = alCerrar?.(desde) ?? true;
    if (typeof puede === "boolean") return puede ? cerrar() : undefined;
    void puede.then((si) => si && cerrar());
  };
  if (!enCelular) return <Colgado {...props} onPedir={(desde) => !bloqueado && pedir(desde, onCerrar)} />;
  return (
    <Modal titulo={titulo} focoEnLaHoja bloqueado={bloqueado} antesDeCerrar={(cerrar) => pedir("afuera", cerrar)} onClose={onCerrar}>
      {(cerrar) => (
        <div className="rf-hoja" data-carta={carta || undefined} onKeyDown={(e) => moverPorOpciones(e, e.currentTarget)}>
          {children(() => pedir("listo", cerrar))}
        </div>
      )}
    </Modal>
  );
}

function Colgado({ control, titulo, carta = false, alto = 430, ancho = 330, onPedir, children }: Props & { onPedir: (desde: Cierre) => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const destino = useDestinoFlotante(control, true);
  const pos = usePosicionLista(control, true, alto, SEPARACION);

  // El foco entra a la caja de buscar (o a la primera opción) y al cerrar vuelve a quien la abrió. Con el dedo entra al panel: el teclado de la pantalla no
  // salta encima, y el de una tableta sigue cerrando con Escape.
  const lista = destino !== null && pos !== null;
  useEffect(() => {
    if (!lista) return;
    const vuelve = control.current?.querySelector<HTMLElement>("button") ?? control.current;
    const conMouse = window.matchMedia("(pointer: fine)").matches;
    const destinoDelFoco = conMouse ? (panel.current?.querySelector<HTMLElement>("input") ?? panel.current?.querySelector<HTMLElement>("[data-op]")) : panel.current;
    destinoDelFoco?.focus({ preventScroll: true });
    return () => vuelve?.focus({ preventScroll: true });
  }, [lista, control]);

  // Entra entera: debajo de su botón si cabe, encima si no, y si tampoco (la carta), corrida lo justo. El alto con que se abrió se queda: al escribir en
  // la búsqueda quedan menos opciones y la caja donde se escribe no puede moverse.
  const abrio = useRef({ modo: "", alto: 0 });
  useLayoutEffect(() => {
    const p = panel.current;
    const boton = control.current?.getBoundingClientRect();
    if (!p || !boton) return;
    const modo = `${carta} ${alto}`;
    if (abrio.current.modo !== modo) {
      p.style.height = "";
      abrio.current = { modo, alto: p.offsetHeight };
    }
    const h = Math.min(abrio.current.alto, window.innerHeight - AIRE * 2);
    p.style.height = `${h}px`;
    const [debajo, encima, tope] = [boton.bottom + SEPARACION, boton.top - SEPARACION - h, window.innerHeight - AIRE - h];
    p.style.top = `${debajo <= tope ? debajo : !carta && encima >= AIRE ? encima : Math.max(AIRE, tope)}px`;
  });

  if (!destino || !pos) return null;
  const w = Math.min(carta ? ANCHO_DE_LA_CARTA : Math.min(380, Math.max(ancho, pos.width)), window.innerWidth - AIRE * 2);
  const left = Math.max(AIRE, Math.min(pos.left, window.innerWidth - w - AIRE));
  return createPortal(
    <>
      <div
        ref={panel}
        role="dialog"
        aria-label={titulo}
        tabIndex={-1}
        className="anim-revelar lista-flotante rf-panel outline-none" // unificar-fijo: elige varios y arma mezclas (ADR-0781)
        data-carta={carta || undefined}
        style={{ position: "fixed", maxHeight: carta ? `calc(100dvh - ${AIRE * 2}px)` : `min(${alto}px, calc(100dvh - ${AIRE * 2}px))`, left, width: w }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onPedir("afuera");
          } else if (e.key === "Tab") atraparTab(e, e.currentTarget);
          else moverPorOpciones(e, e.currentTarget);
        }}
      >
        {children(() => onPedir("listo"))}
      </div>
      <div aria-hidden className="rf-fondo" onClick={() => onPedir("afuera")} />
    </>,
    destino,
  );
}

/** El Tab da la vuelta dentro de la lista: afuera hay una pantalla que no se puede tocar mientras está abierta. */
function atraparTab(e: KeyboardEvent, caja: HTMLElement) {
  const tocables = [...caja.querySelectorAll<HTMLElement>("input, button")].filter((x) => !x.hasAttribute("disabled") && x.tabIndex >= 0);
  const [primero, ultimo] = [tocables[0], tocables.at(-1)];
  const activo = document.activeElement;
  if (!primero || !ultimo || activo !== (e.shiftKey ? primero : ultimo)) return;
  e.preventDefault();
  (e.shiftKey ? ultimo : primero).focus();
}

/** Las flechas van de la caja de buscar a las opciones y entre ellas. */
function moverPorOpciones(e: KeyboardEvent, caja: HTMLElement) {
  const enLaCarta = !!document.activeElement?.matches(".rf-tono, .rf-tela");
  const paso = e.key === "ArrowDown" || (e.key === "ArrowRight" && enLaCarta) ? 1 : e.key === "ArrowUp" || (e.key === "ArrowLeft" && enLaCarta) ? -1 : 0;
  if (!paso) return;
  const ops = [...caja.querySelectorAll<HTMLElement>("[data-op]:not(:disabled)")];
  if (ops.length === 0) return;
  e.preventDefault();
  const i = ops.indexOf(document.activeElement as HTMLElement);
  if (i === 0 && paso === -1) return caja.querySelector<HTMLElement>("input")?.focus();
  ops[i < 0 ? (paso === 1 ? 0 : ops.length - 1) : Math.min(ops.length - 1, i + paso)]?.focus();
}
