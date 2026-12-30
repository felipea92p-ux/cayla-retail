"use client";

import { useEffect, useRef, useState, type Ref, type RefObject } from "react";
import { Lock } from "lucide-react";
import type { EstadoBotonCierre } from "@/lib/caja-cierre-boton-reglas";

// El botón «Cerrar caja» que se nota (ADR-0318), una sola vez a la vista (ADR-0785). Dos piezas que dicen lo mismo con el mismo estado:
//  · `BotonCerrarCaja`: el de la cabecera —grande, ahumado, con candado—.
//  · `BarraCierreCaja`: la isla pegada abajo en escritorio. Durante el turno aparece cuando el botón de la cabecera deja de verse (se bajó
//    la página); desde la hora de cierre está siempre, y sube de color.
// En el celular lo hace el cuadrado «Cerrar» de `BarraCajaMovil` (ya es una barra fija). No es el recordatorio: la «Isla»
// (ADR-0305) avisa desde otra pantalla; esto es que el propio botón esté a la vista dentro de Caja, todo el día.

export function BotonCerrarCaja({ onCerrar, ref }: { onCerrar: () => void; ref?: Ref<HTMLButtonElement> }) {
  return (
    <button ref={ref} type="button" data-guia="caja.cerrar" onClick={onCerrar} className="cc-boton cc-boton-cabecera">
      <Lock size={16} aria-hidden /> Cerrar caja
    </button>
  );
}

/** ¿El botón de la cabecera se fue de la vista? Se descuenta la barra del ERP (64 px), que lo tapa al bajar. */
function useFueraDeVista(boton: RefObject<HTMLElement | null>, mirar: boolean): boolean {
  const [fuera, setFuera] = useState(false);
  useEffect(() => {
    const el = boton.current;
    if (!mirar || !el) return;
    const ojo = new IntersectionObserver(([e]) => setFuera(!!e && !e.isIntersecting), { rootMargin: "-64px 0px 0px 0px" });
    ojo.observe(el);
    return () => ojo.disconnect();
  }, [boton, mirar]);
  return fuera;
}

export function BarraCierreCaja({
  estado,
  botonArriba,
  onCerrar,
}: {
  estado: EstadoBotonCierre | null;
  /** El «Cerrar caja» de la cabecera: mientras se ve, la barra no lo repite. */
  botonArriba: RefObject<HTMLButtonElement | null>;
  onCerrar: (() => void) | null;
}) {
  const botonRef = useRef<HTMLButtonElement>(null);
  const nivelAnterior = useRef<number | null>(null);
  // Un destello al subir de nivel (no en el primer pintado): responde a algo que pasó, no es un adorno.
  useEffect(() => {
    if (!estado) return;
    const antes = nivelAnterior.current;
    nivelAnterior.current = estado.nivel;
    if (antes === null || antes === estado.nivel) return;
    const b = botonRef.current;
    if (!b) return;
    b.classList.remove("cc-destello");
    void b.offsetWidth; // reinicia la animación si ya estaba puesta
    b.classList.add("cc-destello");
  }, [estado]);

  const enTurno = estado?.nivel === 0;
  const arribaNoSeVe = useFueraDeVista(botonArriba, enTurno && onCerrar !== null);

  // Durante el turno, a quien no puede cerrar la barra no le sirve: quién cierra ya lo dice la cabecera.
  if (!estado || (enTurno && !onCerrar)) return null;
  return (
    <div className="cc-barra-pie hidden sm:block" data-ver={!enTurno || arribaNoSeVe}>
      {/* Se anuncia en voz alta solo cuando ya es hora: durante el turno aparece y se va con cada bajada de la página. */}
      <div className="cc-barra" data-nivel={estado.nivel} role={enTurno ? undefined : "status"}>
        <div>
          <b>{estado.titulo}</b>
          {estado.bajada && <span className="cc-bajada">{estado.bajada}</span>}
        </div>
        {onCerrar && (
          // La barra es una isla (vidrio/caja.css) y su bajada no se ve: lo que decía (la hora de cierre, qué pasa si no se cierra) va
          // en el `title` del botón para quien pasa el mouse; un lector de pantalla la sigue leyendo en la barra.
          <button ref={botonRef} type="button" onClick={onCerrar} className="cc-boton" title={estado.bajada || undefined}>
            <Lock size={16} aria-hidden /> Cerrar caja
          </button>
        )}
      </div>
    </div>
  );
}
