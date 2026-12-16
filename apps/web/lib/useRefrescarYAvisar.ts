"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Vuelve a leer la pantalla y DESPUÉS dice lo que pasó. Es el mismo patrón de Sellos. Vive en quien NO se cierra con el aviso
 * pendiente (la pantalla, no la hoja). Desde el 2026-12-16 ya no hace falta para que el aviso se lea (`lib/avisos-reglas.ts` no lo da
 * por visto al pintarlo): una pantalla nueva llama `avisar.*` y `router.refresh()` a secas.
 */
export function useRefrescarYAvisar(): (aviso: () => void) => void {
  const router = useRouter();
  const [refrescando, iniciarRefresco] = useTransition();
  const pendiente = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (refrescando || !pendiente.current) return;
    const aviso = pendiente.current;
    pendiente.current = null;
    aviso();
  }, [refrescando]);
  return (aviso) => {
    pendiente.current = aviso;
    iniciarRefresco(() => router.refresh());
  };
}
