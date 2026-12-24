"use client";

import { PlayCircle } from "lucide-react";

// «Demo» en la cabecera de una TERMINAL (ADR-0389, Felipe 2026-10-07): un aparato de tienda no tiene «Mi perfil», que es donde
// una persona repite las guías. Va en el lugar de «Actividad» (que una terminal nunca ve) y con su misma forma, y abre el mismo
// selector que el perfil (`ElegirDemoModal`).
export function BotonDemo({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-marco-accion="demo"
      aria-label="Demo: ver cómo funciona una pantalla"
      title="Ver la demo de un módulo, paso a paso"
      className="area-dedo flex h-9 items-center gap-1.5 rounded-lg px-2 text-tinta/65 transition-colors vd-pasa-gota hover:text-rojo sm:px-2.5"
    >
      <PlayCircle className="h-4 w-4" strokeWidth={1.5} aria-hidden />
      <span className="label-cayla hidden text-xs sm:inline">Demo</span>
    </button>
  );
}
