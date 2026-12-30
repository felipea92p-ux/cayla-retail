"use client";

import { soles } from "@/lib/compras-reglas";
import { useContar } from "@/lib/useContar";
import { T_MOMENTO } from "@/lib/tiempos-con-nombre";

const FORMATO = {
  soles: (v: number) => soles(v),
  /** Un monto sin «S/», con 2 decimales: para columnas angostas (etiqueta de una barra). */
  monto: (v: number) => v.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  entero: (v: number) => Math.round(v).toLocaleString("es-PE"),
  porcentaje: (v: number) => `${Math.round(v)} %`,
  dias: (v: number) => `${Math.round(v)} ${Math.round(v) === 1 ? "día" : "días"}`,
} as const;

/**
 * Un número que cuenta hasta su valor nuevo cuando cambia (ver `useContar`). En reposo es solo el número.
 * `alMontar`: además cuenta desde 0 una vez al aparecer la pantalla. `desde`: al aparecer, cuenta desde ese número (el de antes de guardar).
 * `decimales`: una cantidad con esos decimales fijos (0.70 no es «1»), en vez de `formato`; la cantidad de un insumo pasa los de su unidad (`UNIDADES_INSUMO[…].vista`).
 */
export function CifraQueCuenta({ valor, formato = "entero", alMontar = false, desde, decimales }: { valor: number; formato?: keyof typeof FORMATO; alMontar?: boolean; desde?: number; decimales?: number }) {
  const v = useContar(valor, T_MOMENTO, alMontar, desde);
  return <>{decimales === undefined ? FORMATO[formato](v) : v.toLocaleString("es-PE", { minimumFractionDigits: decimales, maximumFractionDigits: decimales })}</>;
}
