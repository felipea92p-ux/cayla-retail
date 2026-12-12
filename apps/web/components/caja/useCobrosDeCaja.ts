"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { agruparCobros, leerCobrosDeCaja, type CobrosDeCaja, type GrupoDeCobros } from "@/lib/cobros-caja-reglas";

export type LecturaDeCobros = {
  /** `sin-funcion`: la base todavía no tiene `fn_cobros_de_caja` (la migración no se pegó). La pantalla queda como antes, sin el detalle. */
  estado: "leyendo" | "listo" | "fallo" | "sin-funcion";
  datos: CobrosDeCaja | null;
  grupos: GrupoDeCobros[];
  releer: () => void;
};

/** Los cobros de una caja por medio de pago (ADR-0740). Se piden al montar: solo los monta una hoja que alguien abrió. */
export function useCobrosDeCaja(cajaId: string): LecturaDeCobros {
  const [vuelta, setVuelta] = useState(0);
  const [lectura, setLectura] = useState<{ para: string; estado: LecturaDeCobros["estado"]; datos: CobrosDeCaja | null; grupos: GrupoDeCobros[] } | null>(null);
  const para = `${cajaId}:${vuelta}`;

  useEffect(() => {
    let vigente = true;
    createClient()
      .rpc("fn_cobros_de_caja" as never, { p_caja_id: cajaId } as never)
      .then(({ data, error }) => {
        if (!vigente) return;
        if (error) {
          setLectura({ para, estado: error.code === "PGRST202" ? "sin-funcion" : "fallo", datos: null, grupos: [] });
          return;
        }
        const datos = leerCobrosDeCaja(data);
        setLectura({ para, estado: "listo", datos, grupos: agruparCobros(datos) });
      });
    return () => {
      vigente = false;
    };
  }, [cajaId, para]);

  const releer = useCallback(() => setVuelta((v) => v + 1), []);
  const alDia = lectura?.para === para ? lectura : null;
  return { estado: alDia?.estado ?? "leyendo", datos: alDia?.datos ?? null, grupos: alDia?.grupos ?? [], releer };
}
