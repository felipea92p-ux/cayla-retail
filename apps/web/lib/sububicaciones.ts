import { cache } from "react";
import { leerSububicaciones } from "@/lib/vocabularios";
import { sububicacionesDe } from "@/lib/vocabularios-reglas";

// Equivalente V2 de `ubicaciones.ts`, un nivel más abajo. `tipo` es texto
// libre a propósito (retail.sububicaciones no tiene CHECK): 'piso_venta',
// 'almacen_tienda' y 'cuarentena' son los tres únicos valores que el motor
// de inventario entiende (20260914230000_inventario_piso_almacen.sql,
// 20260917095000_cuarentena_prendas_danadas.sql), pero una ubicación como
// Taller puede seguir usando lo que quiera ("rack", sin tipo, etc.) sin que
// este archivo tenga que saber de esos nombres.
export type Sububicacion = {
  id: string;
  nombre: string;
  tipo: string | null;
};

// Salen del vocabulario guardado (ADR-0765): las de todas las sedes se leen una vez y cada sede saca las suyas. Con la copia al día,
// ninguna consulta. Lanza si no se pueden leer, como antes.
export const getSububicaciones = cache(async (ubicacionId: string): Promise<Sububicacion[]> => sububicacionesDe(await leerSububicaciones(), ubicacionId));

/** La sububicación de piso/almacén/cuarentena de una ubicación, si las usa — null si no. */
export function encontrarPorTipo(sububicaciones: Sububicacion[], tipo: "piso_venta" | "almacen_tienda" | "cuarentena"): Sububicacion | null {
  return sububicaciones.find((s) => s.tipo === tipo) ?? null;
}
