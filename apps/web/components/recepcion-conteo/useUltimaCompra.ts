"use client";

import { useEffect, useState } from "react";
import { leerUltimaCompra } from "@/lib/recepcion-conteo-acciones";
import type { UltimaCompra } from "@/lib/costo-de-antes-reglas";

/**
 * La última compra de una prenda, leída cada vez que la hoja se abre (`activo`): otra tanda del mismo modelo pudo entrar hace un minuto. `leida: false`
 * mientras viaja. Si la base no responde se da por leída y sin compra: la caja del costo sale igual, sin referencia (principio 9).
 */
export function useUltimaCompra(productoId: string, activo: boolean): { leida: boolean; compra: UltimaCompra | null } {
  const [estado, setEstado] = useState<{ productoId: string; compra: UltimaCompra | null } | null>(null);
  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    void leerUltimaCompra(productoId).then((compra) => {
      if (vivo) setEstado({ productoId, compra });
    });
    return () => {
      vivo = false;
    };
  }, [productoId, activo]);
  return estado?.productoId === productoId ? { leida: true, compra: estado.compra } : { leida: false, compra: null };
}
