"use client";

import { useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Vuelve a leer la pantalla y DESPUÉS dice lo que pasó. Al revés no se lee: el aviso alcanza a verse un instante, el refresco ocupa la
 * pantalla y la pila retira lo que ya se vio (`lib/avisos-reglas.ts`). Es el mismo patrón de Sellos. Vive en quien NO se cierra con el
 * aviso pendiente (la pantalla, no la hoja).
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
