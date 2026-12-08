"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";

// La foto chica que se ve entera al tocarla (Felipe 2026-12-07, maqueta `docs/maquetas/recibir-sin-aviso-2026-12/`: «que la foto sea más
// chica pero se pueda ver completa si se hace clic en la imagen»). Dentro de una hoja, la foto cubre la hoja misma, sin abrir otra hoja
// encima (otra hoja confundía: «es como si me abriera un nuevo modal»); un toque o Escape la devuelve. Fuera de una hoja (una pantalla
// entera), se abre en la hoja del sistema, como la foto de Existencias. La usan «Fotos y colores», «¿Esta prenda ya existe?» y «Llevar al stock».

type Abierta = { capa: HTMLElement; arriba: number; alto: number } | "hoja";

export function FotoQueSeAgranda({
  src,
  nombre,
  className = "",
  children,
}: {
  /** La foto entera (una dirección o un `blob:` de una foto que todavía no se sube). */
  src: string;
  /** Qué es: el lector de pantalla lo dice en el botón, y se lee bajo la foto grande. */
  nombre: string;
  /** La medida y la esquina de la miniatura (la pone quien la usa). */
  className?: string;
  /** La miniatura. */
  children: ReactNode;
}) {
  const boton = useRef<HTMLButtonElement>(null);
  const [abierta, setAbierta] = useState<Abierta | null>(null);

  function abrir() {
    const hoja = boton.current?.closest<HTMLElement>('[role="dialog"]');
    // La capa de las listas flotantes es hija directa de la hoja y está fuera de la cascada (`<Modal>`): lo que cuelga ahí se ubica contra la hoja.
    const capa = hoja?.querySelector<HTMLElement>(":scope > [data-capa-flotante]");
    if (!hoja || !capa) return setAbierta("hoja");
    setAbierta({ capa, arriba: hoja.scrollTop, alto: hoja.clientHeight });
  }

  function cerrar() {
    setAbierta(null);
    boton.current?.focus({ preventScroll: true });
  }

  // Mientras la foto cubre la hoja, la hoja no se desplaza: la foto quedaría quieta y el contenido pasaría por detrás.
  useEffect(() => {
    if (!abierta || abierta === "hoja") return;
    const hoja = boton.current?.closest<HTMLElement>('[role="dialog"]');
    if (!hoja) return;
    const antes = hoja.style.overflowY;
    hoja.style.overflowY = "hidden";
    return () => {
      hoja.style.overflowY = antes;
    };
  }, [abierta]);

  return (
    <>
      <button ref={boton} type="button" onClick={abrir} aria-label={`Ver ${nombre} en grande`} title="Ver en grande" className={`cursor-zoom-in ${className}`}>
        {children}
      </button>
      {abierta === "hoja" && (
        <Modal titulo={nombre} variante="hoja" tamano="ancha" conCerrar focoEnLaHoja onClose={cerrar}>
          <div className="grid place-items-center overflow-hidden rounded-campo vd-hundido">
            {/* Una foto que todavía no se sube (`blob:`) no pasa por next/image. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={nombre} className="h-auto max-h-[72dvh] w-auto max-w-full object-contain" />
          </div>
        </Modal>
      )}
      {abierta && abierta !== "hoja" && createPortal(<Visor src={src} nombre={nombre} arriba={abierta.arriba} alto={abierta.alto} onCerrar={cerrar} />, abierta.capa)}
    </>
  );
}

function Visor({ src, nombre, arriba, alto, onCerrar }: { src: string; nombre: string; arriba: number; alto: number; onCerrar: () => void }) {
  const cerrarBoton = useRef<HTMLButtonElement>(null);
  useEffect(() => cerrarBoton.current?.focus({ preventScroll: true }), []);
  return (
    <div
      role="group"
      aria-label={nombre}
      // El Escape es de la foto: la cierra a ella y no a la hoja (`useEscapeLibre`).
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onCerrar();
      }}
      onClick={onCerrar}
      style={{ top: arriba, height: alto }}
      className="anim-revelar absolute inset-x-0 z-20 grid cursor-zoom-out grid-rows-[minmax(0,1fr)_auto] justify-items-center gap-3 px-6 pb-5 pt-14 vd-pegado"
    >
      <button
        ref={cerrarBoton}
        type="button"
        aria-label="Cerrar la foto"
        onClick={(e) => {
          e.stopPropagation();
          onCerrar();
        }}
        className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full border border-borde-control vd-gota"
      >
        <X aria-hidden className="h-4 w-4" />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={nombre} className="h-full min-h-0 w-auto max-w-full rounded-campo object-contain" />
      <p className="text-sm font-medium text-tinta">{nombre}</p>
    </div>
  );
}
