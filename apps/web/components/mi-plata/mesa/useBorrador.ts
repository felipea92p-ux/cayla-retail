"use client";

import { useSyncExternalStore } from "react";
import { useSedeActiva } from "@/components/SedeActiva";
import type { CompraPorBolsas } from "@/lib/corregir-bolsas-reglas";
import type { BorradorDeCompra } from "@/lib/mis-compras-mesa-reglas";
import { usePorOtra } from "../PorOtra";

// La compra a medias (ADR-0782): vive fuera de la pantalla, así se puede ir a mirar otra compra o volver a la portada y encontrarla como estaba, con su
// foto. Una por persona: quien anota por otra no le deja a medias lo suyo. Solo en la memoria de la pestaña: al recargar se pierde, como hasta hoy.
//
// La corrección de una compra ya anotada vive igual, aparte: corregir una no toca la que se estaba anotando.

export type Borrador = BorradorDeCompra<File>;

/** `retomar`: la dejó sin guardar y pidió seguir; la mesa se abre en ella. */
export type Correccion = { compra: CompraPorBolsas; b: Borrador; retomar?: boolean };

const guardados = new Map<string, Borrador>();
const correcciones = new Map<string, Correccion>();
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

export const leerCorreccion = (clave: string): Correccion | null => correcciones.get(clave) ?? null;

export function ponerCorreccion(clave: string, c: Correccion | null) {
  if (c) correcciones.set(clave, c);
  else correcciones.delete(clave);
  oyentes.forEach((avisar) => avisar());
}

export const useCorreccion = (clave: string): Correccion | null => useSyncExternalStore(suscribir, () => leerCorreccion(clave), () => null);

export const useBorrador = (clave: string): Borrador | null => useSyncExternalStore(suscribir, () => leerBorrador(clave), () => null);

/** De quién es el borrador: la persona por la que se anota, quien entró o, sin cuenta de persona, la terminal. */
export function useClaveDelBorrador(): string {
  const por = usePorOtra();
  const sede = useSedeActiva();
  return por?.personaId ?? sede?.personaSesionId ?? "terminal";
}
