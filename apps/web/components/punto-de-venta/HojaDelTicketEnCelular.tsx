"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { MomentoTicket } from "@/lib/vender-reglas";

/** Lo de adentro de la hoja del ticket en el celular (ADR-0773). Ahí el ticket se arma en la pantalla, así que la hoja solo cobra,
 *  descuenta o muestra la espera: cuando la venta vuelve a «armar» (Volver, «Aplicar descuento», «Retomar»), la hoja se cierra con su
 *  salida de siempre y, mientras baja, sigue mostrando lo último que tenía. */
export function HojaDelTicketEnCelular({ momento, cerrar, children }: { momento: MomentoTicket; cerrar: () => void; children: (visto: MomentoTicket) => ReactNode }) {
  const [visto, setVisto] = useState(momento);
  if (momento !== "armar" && momento !== visto) setVisto(momento);
  const cerrarAhora = useRef(cerrar);
  useEffect(() => {
    cerrarAhora.current = cerrar;
  });
  useEffect(() => {
    if (momento === "armar") cerrarAhora.current();
  }, [momento]);
  return children(visto);
}
