"use client";

import { useRef, useState } from "react";
import type { PrendaTrafico } from "@/lib/trafico-reglas";
import { CajonPrendaTrafico } from "./CajonPrendaTrafico";

/**
 * El cajón de una prenda de Tráfico, igual desde «Qué prendas miran» y desde la vista de tabla: cuál está abierta, ↑ ↓ para pasar a la de al lado (en el
 * orden de la lista) y, al cerrar, el foco de vuelta al control de la última prenda que se miró (`data-prenda` dentro de `contenedor`).
 * Con ↑ ↓ esa puede no ser la que abrió el cajón, así que se le pide a `<Cajon>` con `alCerrarEnfocar`: él la enfoca cuando termina de
 * irse (ADR-0736). Un temporizador propio llegaría tarde: el cajón ya le habría devuelto el foco a la fila que lo abrió.
 */
export function usePrendaAbierta({
  prendas,
  vieron,
  base,
  periodo,
  antes,
}: {
  prendas: PrendaTrafico[];
  vieron: number;
  base: number[];
  periodo: string;
  antes: string;
}) {
  const contenedor = useRef<HTMLDivElement>(null);
  // La fila de la prenda que se miraba al cerrar. Se anota al cerrar, cuando se sabe cuál es, y se vacía al abrir: si el cajón se
  // va sin pasar por `cerrar`, no apunta a la de una vez anterior.
  const filaAlCerrar = useRef<HTMLElement | null>(null);
  const [abierta, setAbierta] = useState<number | null>(null);
  const p = abierta !== null ? prendas[abierta] : undefined;

  const abrir = (i: number) => {
    filaAlCerrar.current = null;
    setAbierta(i);
  };
  const cerrar = () => {
    filaAlCerrar.current = contenedor.current?.querySelector<HTMLElement>(`[data-prenda="${p?.id}"]`) ?? null;
    setAbierta(null);
  };

  const cajon =
    p && abierta !== null ? (
      <CajonPrendaTrafico
        p={p}
        puesto={abierta + 1}
        total={prendas.length}
        vieron={vieron}
        base={base}
        periodo={periodo}
        antes={antes}
        onCerrar={cerrar}
        alCerrarEnfocar={filaAlCerrar}
        onNavegar={(d) => setAbierta((i) => (i === null ? i : Math.min(prendas.length - 1, Math.max(0, i + d))))}
      />
    ) : null;

  return { contenedor, abrir, cajon };
}
