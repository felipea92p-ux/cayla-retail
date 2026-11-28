"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import { siSigueValiendo } from "@/lib/apartar-sede";

/**
 * El «Sí, estoy en …» del aviso de sede de Apartar (ADR-0720, act. 2026-11-28), recordado el día en este aparato (`lib/apartar-sede.ts`).
 *
 * `leido` es falso en el servidor y en el primer pintado: la pregunta no se dibuja hasta saber si ya se contestó, porque si no, a quien ya
 * dijo que sí le asomaría y se iría. Otra pestaña que contesta avisa por el evento `storage`; la propia, con su estado.
 */
export function useSiDeSede(clave: string | null, hoy: string): { leido: boolean; dicho: boolean; decirSi: () => void } {
  const suscribir = useCallback(
    (alCambiar: () => void) => {
      const entre = (e: StorageEvent) => {
        if (e.key === clave) alCambiar();
      };
      window.addEventListener("storage", entre);
      return () => window.removeEventListener("storage", entre);
    },
    [clave],
  );
  const guardado = useSyncExternalStore(suscribir, () => leerGuardado(clave), () => undefined);
  const [dichoAhora, setDichoAhora] = useState(false);
  const decirSi = useCallback(() => {
    setDichoAhora(true);
    if (!clave) return;
    try {
      window.localStorage.setItem(clave, hoy);
    } catch {
      // relleno-a-proposito: sin almacenamiento (ventana privada) el «Sí» vale solo para esta visita y al recargar se vuelve a preguntar
    }
  }, [clave, hoy]);
  return { leido: guardado !== undefined, dicho: dichoAhora || siSigueValiendo(guardado ?? null, hoy), decirSi };
}

function leerGuardado(clave: string | null): string | null {
  if (!clave) return null;
  try {
    return window.localStorage.getItem(clave);
  } catch {
    // relleno-a-proposito: sin almacenamiento se lee como «no contestó» y se pregunta; preguntar de más no guarda nada mal
    return null;
  }
}
