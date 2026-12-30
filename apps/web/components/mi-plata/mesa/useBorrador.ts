"use client";

import { useSyncExternalStore } from "react";
import { useSedeActiva } from "@/components/SedeActiva";
import type { BorradorDeCompra } from "@/lib/mis-compras-mesa-reglas";
import { usePorOtra } from "../PorOtra";

// La compra a medias (ADR-0782): vive fuera de la pantalla, así se puede ir a mirar otra compra o volver a la portada y encontrarla como estaba, con su
// foto. Una por persona: quien anota por otra no le deja a medias lo suyo. Solo en la memoria de la pestaña: al recargar se pierde, como hasta hoy.

export type Borrador = BorradorDeCompra<File>;

const guardados = new Map<string, Borrador>();
const oyentes = new Set<() => void>();

function suscribir(alCambiar: () => void) {
  oyentes.add(alCambiar);
  return () => {
    oyentes.delete(alCambiar);
  };
}

export const leerBorrador = (clave: string): Borrador | null => guardados.get(clave) ?? null;

export function ponerBorrador(clave: string, b: Borrador | null) {
  if (b) guardados.set(clave, b);
  else guardados.delete(clave);
  oyentes.forEach((avisar) => avisar());
}

export const useBorrador = (clave: string): Borrador | null => useSyncExternalStore(suscribir, () => leerBorrador(clave), () => null);

/** De quién es el borrador: la persona por la que se anota, quien entró o, sin cuenta de persona, la terminal. */
export function useClaveDelBorrador(): string {
  const por = usePorOtra();
  const sede = useSedeActiva();
  return por?.personaId ?? sede?.personaSesionId ?? "terminal";
}
