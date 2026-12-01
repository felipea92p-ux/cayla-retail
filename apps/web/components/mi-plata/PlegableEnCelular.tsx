"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Globito } from "@/components/ui/Globito";
import { TituloSeccion } from "@/components/ui/TituloSeccion";

// Una tarjeta de la columna de lo pendiente de Mis compras («Envíos de esta ronda», «Por definir»; maqueta
// docs/maquetas/mis-compras-compacto-2026-11/, Felipe 2026-11-30). En PC se ve entera, con su título. En el celular (bajo `lg`) se pliega en
// UNA fila que se toca —ícono, nombre, una línea de lo que hay y su cuenta— y se abre en su lugar: lo pendiente no empuja la lista hacia abajo.
// El contenido está siempre en el DOM; plegado solo se oculta.

export function PlegableEnCelular({
  icono,
  titulo,
  resumen,
  cuenta,
  guia,
  ayuda,
  children,
}: {
  icono: ReactNode;
  titulo: string;
  /** La línea bajo el nombre en el celular: «1 en camino», «Opcional: categoría o precio». */
  resumen: string;
  cuenta?: number;
  guia?: string;
  /** Lo que explica el bloque: detrás del «?» de su título, nunca a la vista. */
  ayuda?: ReactNode;
  children: ReactNode;
}) {
  const [abierta, setAbierta] = useState(false);
  const Flecha = abierta ? ChevronUp : ChevronDown;
  return (
    <section aria-label={titulo} data-guia={guia} className="card-cayla min-w-0">
      <button type="button" aria-expanded={abierta} onClick={() => setAbierta((a) => !a)} className="flex min-h-14 w-full items-center gap-3 px-3.5 py-2.5 text-left lg:hidden">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full vd-lente text-tinta">{icono}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-tinta">{titulo}</span>
          <span className="block truncate text-detalle text-secundario">{resumen}</span>
        </span>
        {cuenta !== undefined && <Globito n={cuenta} />}
        <Flecha className="h-4 w-4 shrink-0 text-tenue" aria-hidden />
      </button>
      <div className={`flex flex-col gap-3 px-4 pb-4 lg:p-5 ${abierta ? "" : "max-lg:hidden"}`}>
        <div className="max-lg:hidden">
          {/* En PC, lo que dice el resumen va a la derecha del título («Opcional»): la prueba ciega lo leía como un pendiente urgente. */}
          <TituloSeccion cuenta={cuenta} ayuda={ayuda} dato={<span className="text-detalle text-secundario">{resumen}</span>}>
            {titulo}
          </TituloSeccion>
        </div>
        {children}
      </div>
    </section>
  );
}
