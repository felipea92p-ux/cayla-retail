"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { enviosAbiertosDesdeJson, SIN_ENVIOS_ABIERTOS, type EnviosAbiertos } from "@/lib/ajuste-envio-abierto";

/**
 * De qué envíos abiertos entraron las prendas que se están ajustando: lo usan las dos hojas de «Ajustar stock». Lectura opcional, como
 * `fn_faltantes_de_conteo`: si falla, o si la función todavía no está en la base (la web salió antes que el SQL), no hay aviso y el
 * ajuste se porta como antes. `x-espera: no`: de fondo, sin el loader (ADR-0149). Se vuelve a leer cuando cambian las prendas (también
 * tras guardar: lo restado puede haber dejado la tanda sin poder deshacerse).
 */
export function useEnviosAbiertos(ubicacionId: string, variantes: readonly { varianteId: string }[] | null): EnviosAbiertos {
  const [abiertos, setAbiertos] = useState<EnviosAbiertos>(SIN_ENVIOS_ABIERTOS);
  useEffect(() => {
    if (!variantes || variantes.length === 0) return;
    let vigente = true;
    createClient()
      .rpc("fn_envios_abiertos_de_las_prendas", { p_ubicacion_id: ubicacionId, p_variante_ids: variantes.map((v) => v.varianteId) })
      .setHeader("x-espera", "no")
      .then(({ data, error }) => {
        if (vigente) setAbiertos(error ? SIN_ENVIOS_ABIERTOS : enviosAbiertosDesdeJson(data));
      });
    return () => {
      vigente = false;
    };
  }, [variantes, ubicacionId]);
  return abiertos;
}
