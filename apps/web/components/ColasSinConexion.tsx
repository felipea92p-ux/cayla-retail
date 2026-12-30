"use client";

import { useSedeActiva } from "@/components/SedeActiva";
import { useColaProductos } from "@/lib/useColaProductos";
import { useColaRecibir } from "@/lib/useColaRecibir";
import { useSubirColaVentas } from "@/lib/useSubirColaVentas";

/**
 * El sincronizador de las colas sin conexión (ADR-0210), montado UNA vez en `app/(app)/layout.tsx`: sube lo guardado
 * sin red desde cualquier pantalla, no solo desde la que lo guardó. No pinta nada; el aviso de cada cola lo pone su
 * pantalla (`ColaOfflineAviso`). La venta también sube desde aquí (ADR-0780): con su propia cola, una llave por venta, y
 * solo la de la sede activa; Vender descuenta del stock en pantalla lo que ve salir de la cola (`useColaVentas`).
 */
export function ColasSinConexion() {
  useColaRecibir({ subir: true });
  useColaProductos({ subir: true });
  useSubirColaVentas(useSedeActiva()?.ubicacionId ?? null);
  return null;
}
