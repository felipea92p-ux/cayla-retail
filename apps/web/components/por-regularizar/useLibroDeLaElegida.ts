"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { libroDesdeFilas, type FilaDelLibro, type LibroPorVenta } from "@/lib/por-regularizar-deduccion";

/**
 * El libro de la prenda ELEGIDA cuando no vino en el de siempre (innovación ventas-sin-registrar#6, migración 20261130165000). El libro de
 * `getLibroPorVenta` sale de `fn_candidatas_por_regularizar`, que solo trae prendas con unidades libres; justo la que tiene 0 —donde
 * «¿Cómo estaba?» más necesita su sugerencia— se quedaba sin nada. Esto la pide a `fn_libro_de_prenda_en_venta`, una venta y una prenda.
 *
 * CONTRATO
 *   PROMETE: el libro de siempre, con la prenda elegida sumada si se pudo leer. Mientras no vuelve, o si falla, el de siempre tal cual.
 *   ASUME:   solo se pregunta (`preguntar`) cuando la prenda NO está en el libro de siempre para esa venta.
 *   SE DEGRADA: nunca lanza ni frena nada; sin respuesta, el puente queda como antes (sin sugerencia). `x-espera: no`: es de fondo.
 */
export function useLibroDeLaElegida(libro: LibroPorVenta | null, ventaId: string | null, prendaId: string | null, preguntar: boolean): LibroPorVenta | null {
  const clave = preguntar && ventaId && prendaId ? `${ventaId}|${prendaId}` : null;
  const [leido, setLeido] = useState<{ clave: string; libro: LibroPorVenta } | null>(null);

  useEffect(() => {
    if (!clave || !ventaId || !prendaId) return;
    let vigente = true;
    void createClient()
      .rpc("fn_libro_de_prenda_en_venta" as never, { p_id: ventaId, p_variante_id: prendaId } as never)
      .setHeader("x-espera", "no")
      .then(
        ({ data, error }) => {
          if (!vigente || error || !Array.isArray(data)) return;
          const filas = (data as Omit<FilaDelLibro, "prenda_id" | "variante_id">[]).map((f) => ({ ...f, prenda_id: ventaId, variante_id: prendaId }));
          setLeido({ clave, libro: libroDesdeFilas(filas) });
        },
        // relleno-a-proposito: sin respuesta, «¿Cómo estaba?» queda sin sugerencia, como antes de esta lectura; la base decide al guardar
        () => {},
      );
    return () => {
      vigente = false;
    };
  }, [clave, ventaId, prendaId]);

  if (!clave || leido?.clave !== clave || !ventaId) return libro;
  const deLaVenta = { ...(libro?.[ventaId] ?? {}), ...(leido.libro[ventaId] ?? {}) };
  return { ...(libro ?? {}), [ventaId]: deLaVenta };
}
