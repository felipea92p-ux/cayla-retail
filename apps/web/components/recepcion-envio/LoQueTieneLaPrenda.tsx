"use client";

import { Fragment } from "react";
import { Ayuda } from "@/components/Ayuda";
import { useMargenObjetivo, useReglasDePrecio } from "@/components/ReglasDePrecio";
import { IconoDeRasgoDibujado } from "@/components/QueTieneLaPrenda";
import type { Rasgo } from "@/lib/margen-por-rasgos";

// ADR-0700 en Recibir (Felipe 2026-11-29: «solo a la vista»): lo que tiene la prenda nueva, que sube su margen objetivo. Lo marcó quien compró en
// «Compré ropa»; la tela llega por el tejido que se elige en esta hoja y la marca por la lista del Admin. Aquí no se corrige: al crear la prenda la
// base la deja con lo de su línea (`preparar_prenda_al_recibir`) y se corrige en Editar producto. Sin nada que sume, no se dibuja.
// Versión A (Felipe 2026-11-29): cada casilla con el mismo ícono que en «¿Qué tiene esta prenda?», y al final el objetivo que da.

export function LoQueTieneLaPrenda({ rasgos, className = "" }: { rasgos: readonly Rasgo[]; className?: string }) {
  const { casillas } = useReglasDePrecio();
  const objetivo = useMargenObjetivo(rasgos);
  const tiene = casillas.filter((c) => rasgos.includes(c.codigo));
  if (tiene.length === 0) return null;
  return (
    <p className={`flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-detalle text-secundario ${className}`}>
      <span>Tiene</span>
      {tiene.map((c, i) => (
        // «a, b y c» como `listaDicha()`, con el ícono de cada una delante (separar sin punto, ADR-0716).
        <Fragment key={c.codigo}>
          <span className="inline-flex items-center gap-1 text-tinta">
            <IconoDeRasgoDibujado codigo={c.codigo} className="h-3.5 w-3.5 text-secundario" />
            {c.nombre}
            {i < tiene.length - 2 && ","}
          </span>
          {i === tiene.length - 2 && <span>y</span>}
        </Fragment>
      ))}
      <span className="tabular-nums">(objetivo {objetivo} %)</span>
      <Ayuda titulo="Lo que tiene">Lo marcó quien compró. Sube el precio sugerido. Si no es así, se corrige en Editar producto.</Ayuda>
    </p>
  );
}
