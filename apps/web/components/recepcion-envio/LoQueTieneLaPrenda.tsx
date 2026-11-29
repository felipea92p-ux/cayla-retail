"use client";

import { Ayuda } from "@/components/Ayuda";
import { useReglasDePrecio } from "@/components/ReglasDePrecio";
import { listaDicha } from "@/lib/lista-dicha";
import type { Rasgo } from "@/lib/margen-por-rasgos";

// ADR-0700 en Recibir (Felipe 2026-11-29: «solo a la vista»): lo que tiene la prenda nueva, que sube su margen objetivo. Lo marcó quien compró en
// «Compré ropa»; la tela llega por el tejido que se elige en esta hoja y la marca por la lista del Admin. Aquí no se corrige: al crear la prenda la
// base la deja con lo de su línea (`preparar_prenda_al_recibir`) y se corrige en Editar producto. Sin nada que sume, no se dibuja.

export function LoQueTieneLaPrenda({ rasgos, className = "" }: { rasgos: readonly Rasgo[]; className?: string }) {
  const { casillas } = useReglasDePrecio();
  const tiene = casillas.filter((c) => rasgos.includes(c.codigo));
  if (tiene.length === 0) return null;
  const suma = tiene.reduce((t, c) => t + c.puntos, 0);
  return (
    <p className={`flex min-w-0 items-center gap-1.5 text-detalle text-secundario ${className}`}>
      <span className="min-w-0">
        Tiene {listaDicha(tiene.map((c) => c.nombre))} <span className="tabular-nums">(+{suma} %)</span>
      </span>
      <Ayuda titulo="Lo que tiene">Lo marcó quien compró. Sube el precio sugerido. Si no es así, se corrige en Editar producto.</Ayuda>
    </p>
  );
}
