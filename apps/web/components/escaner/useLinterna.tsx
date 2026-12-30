"use client";

import { useCallback, useRef, useState } from "react";
import { Flashlight, FlashlightOff } from "lucide-react";

/** El botón redondo que va sobre el video de una cámara: crema translúcido, 44 px. */
export const BOTON_SOBRE_VIDEO =
  "grid h-11 w-11 shrink-0 place-items-center rounded-full bg-crema/15 text-crema backdrop-blur-md transition-[background-color,transform] duration-(--t-cambio) ease-cayla hover:bg-crema/25 active:scale-95";

/**
 * La linterna del teléfono, para leer una etiqueta en un almacén oscuro. Solo existe en algunos teléfonos: donde no, el botón no
 * aparece. La cámara le entrega su pista con `conectar` apenas abre; al cerrarse la cámara, la linterna se apaga con ella.
 */
export function useLinterna() {
  const pista = useRef<MediaStreamTrack | null>(null);
  const [linterna, setLinterna] = useState<{ disponible: boolean; encendida: boolean }>({ disponible: false, encendida: false });

  const conectar = useCallback((flujo: MediaStream | null) => {
    pista.current = flujo?.getVideoTracks()[0] ?? null;
    const capacidades = (pista.current?.getCapabilities?.() ?? {}) as { torch?: boolean };
    if (capacidades.torch) setLinterna({ disponible: true, encendida: false });
  }, []);

  async function alternar() {
    if (!pista.current) return;
    const encendida = !linterna.encendida;
    try {
      await pista.current.applyConstraints({ advanced: [{ torch: encendida } as MediaTrackConstraintSet] });
      setLinterna({ disponible: true, encendida });
    } catch {
      // El teléfono dijo que la tenía y no la dejó prender: el botón se va, la cámara sigue leyendo.
      setLinterna({ disponible: false, encendida: false });
    }
  }

  return { linterna, conectar, alternar };
}

export function BotonLinterna({ encendida, onClick, className = "" }: { encendida: boolean; onClick: () => void; className?: string }) {
  const Icono = encendida ? FlashlightOff : Flashlight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={encendida}
      aria-label={encendida ? "Apagar la linterna" : "Encender la linterna"}
      className={`${BOTON_SOBRE_VIDEO} ${encendida ? "!bg-crema !text-tinta" : ""} ${className}`}
    >
      <Icono aria-hidden className="h-5 w-5" />
    </button>
  );
}
