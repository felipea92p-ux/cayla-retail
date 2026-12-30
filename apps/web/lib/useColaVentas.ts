"use client";

import { useCallback, useEffect, useState } from "react";
import { claveColaVentas, esDeLaColaVentas, guardarVentaEncolada, leerColaVentas, mudarColaVieja, quitarVentaEncolada } from "@/lib/cola-ventas";
import { EVENTO_COLA } from "@/lib/useColaOffline";
import { createClient } from "@/lib/supabase/client";
import { argumentosDelDescarte, paraReintentar, ventasSubidasEntre, type ItemVentaEncolada, type VentaEncolada } from "@/lib/ventas-offline";

export type ControlColaVentas = {
  cola: VentaEncolada[];
  /** Guarda la venta en este navegador. `false` si no se pudo: el ticket no se vacía. */
  encolar: (venta: VentaEncolada) => boolean;
  /** «Reintentar» una que la base rechazó: vuelve a esperar turno, con su mismo token. */
  reintentar: (token: string) => void;
  /** La anota en Actividad y recién después la quita de este equipo. `false` si no se pudo anotar: la venta sigue aquí. */
  descartar: (token: string) => Promise<boolean>;
};

/** Avisa DENTRO de esta pestaña que la cola de una sede cambió (el evento `storage` solo les llega a las otras). */
export function avisarColaVentas(ubicacionId: string): void {
  window.dispatchEvent(new CustomEvent(EVENTO_COLA, { detail: claveColaVentas(ubicacionId) }));
}

/**
 * La cola de ventas sin conexión de UNA sede, siempre al día en pantalla (ADR-0780): la leen Vender y Caja. Antes cada una guardaba su copia:
 * Caja la leía una vez al abrir, y con una venta ya subida seguía diciendo «espera unos segundos» y no dejaba cerrar.
 *
 * No sube nada: eso lo hace `useSubirColaVentas`, montado una vez para toda la app. `alSubir` le dice a Vender qué prendas salieron del stock
 * porque una venta guardada entró a la base, la haya subido esta pestaña u otra. Un descarte no cuenta: lo descartado estaba rechazado.
 */
export function useColaVentas(ubicacionId: string, alSubir?: (items: ItemVentaEncolada[]) => void): ControlColaVentas {
  const [cola, setCola] = useState<VentaEncolada[]>([]);

  useEffect(() => {
    // `localStorage` no existe en el servidor: se lee al montar, nunca durante el render (rompería la hidratación).
    mudarColaVieja(ubicacionId);
    let previa = leerColaVentas(ubicacionId);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCola(previa);
    const releer = () => {
      const antes = previa;
      previa = leerColaVentas(ubicacionId);
      setCola(previa);
      const subidas = ventasSubidasEntre(antes, previa).flatMap((v) => v.items);
      if (subidas.length > 0) alSubir?.(subidas);
    };
    const aqui = (e: Event) => void ((e as CustomEvent<string>).detail === claveColaVentas(ubicacionId) && releer());
    const enOtraPestana = (e: StorageEvent) => void (esDeLaColaVentas(ubicacionId, e.key) && releer());
    window.addEventListener(EVENTO_COLA, aqui);
    window.addEventListener("storage", enOtraPestana);
    return () => {
      window.removeEventListener(EVENTO_COLA, aqui);
      window.removeEventListener("storage", enOtraPestana);
    };
  }, [ubicacionId, alSubir]);

  const encolar = useCallback((venta: VentaEncolada) => {
    if (!guardarVentaEncolada(venta)) return false;
    avisarColaVentas(venta.ubicacionId);
    return true;
  }, []);

  const reintentar = useCallback(
    (token: string) => {
      const venta = leerColaVentas(ubicacionId).find((v) => v.token === token);
      if (!venta) return;
      guardarVentaEncolada(paraReintentar(venta));
      avisarColaVentas(ubicacionId);
    },
    [ubicacionId],
  );

  const descartar = useCallback(
    async (token: string) => {
      const venta = leerColaVentas(ubicacionId).find((v) => v.token === token);
      if (!venta) return true;
      // Primero queda escrito, después se borra (ADR-0780, act. 2026-12-30): al revés, un corte de red se llevaba la venta sin dejar rastro.
      const { error } = await createClient().rpc("descartar_venta_guardada" as never, argumentosDelDescarte(venta) as never);
      if (error) return false;
      quitarVentaEncolada(ubicacionId, token);
      avisarColaVentas(ubicacionId);
      return true;
    },
    [ubicacionId],
  );

  return { cola, encolar, reintentar, descartar };
}
