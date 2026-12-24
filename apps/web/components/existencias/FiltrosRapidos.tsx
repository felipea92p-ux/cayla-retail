"use client";

import { type ComponentType } from "react";
import { LayoutGrid, PackageX, ShoppingBag, TriangleAlert } from "lucide-react";
import { IconoPercha } from "@/components/ui/IconoPercha";
import { Calculando } from "@/components/Esqueleto";
import { ATAJOS_RAPIDOS, atajoElegido, cuentaDeAtajo, rotuloDeAtajo, type ClaveRapida } from "@/lib/existencias-rapidos";
import type { ClaveUrl, ConteosFiltros, FiltrosElegidos } from "@/lib/existencias-filtros";

/* ====================================================================
   Atajos de filtro de Existencias (2026-10-05, maqueta `docs/maquetas/existencias-tactil-2026-10/`): cinco botones bajo el buscador
   para lo que más se pregunta en el piso (los dos «Recomendados» salieron el 2026-11-26, `docs/maquetas/existencias-sin-ruido-2026-11/`). Escriben los mismos filtros que el panel «Filtros» (`lib/existencias-rapidos.ts`).

   Siempre con su nombre a la vista (2026-10-06): el modo «solo iconos» obligaba a pasar el mouse o adivinar qué era cada figura, y en
   una tablet no hay mouse. Bajo 1280 px (tablet, celular, ventana angosta) la fila se desliza de lado, con el borde derecho desvanecido
   para avisar que sigue: partida en dos o tres líneas se veía amontonada. Desde 1280 px caben en una.

   Con el piso sin cuadrar (`enPausa` > 0), «Por colgar» no se dibuja (2026-11-26, «Existencias sin ruido»): el motor no manda a colgar
   nada porque podría ser algo que ya cuelga (ADR-0328, decisión 5), así que el botón no filtraba nada. Hasta entonces llevaba una pausa
   en vez de un «0» que parecía «todo listo»; el aviso del piso (la banda del barrido o la franja) ya dice por qué. Con un «Por colgar»
   ya elegido (un enlace viejo), el botón se queda para que se vea qué está puesto y se pueda volver a «Todo».

   En el celular (bajo 640 px, 2026-12-23) son botones de texto, sin ícono, que se reparten el ancho por igual: con cinco íconos y sus
   nombres la fila se cortaba y mostraba una barra de desplazamiento. «Apartadas» y «Dañadas» solo están si hay alguna (o si están
   puestas): un «Dañadas 0» no lleva a nada. Si aun así son más de tres, la fila se desliza con el dedo, sin barra a la vista.
   ==================================================================== */

/** Hasta cuántos atajos entran a lo ancho de un celular, repartidos en partes iguales; con más, la fila se desliza. */
const CABEN_EN_CELULAR = 3;

type Icono = ComponentType<{ className?: string; strokeWidth?: number; "aria-hidden"?: boolean }>;

const ICONO: Record<ClaveRapida, Icono> = {
  todo: LayoutGrid,
  por_colgar: IconoPercha,
  sin_stock_atras: PackageX,
  apartadas: ShoppingBag,
  danadas: TriangleAlert,
};

/** El tono de cada botón encendido: ámbar lo que hay que hacer, pizarra lo informativo (el rojo se reserva a lo vencido, ADR-0169). */
const TONO_ENCENDIDO: Record<ClaveRapida, string> = {
  todo: "border-tinta bg-tinta text-crema",
  por_colgar: "border-ambar/45 bg-ambar/[0.13] text-ambar-profundo",
  sin_stock_atras: "border-pizarra/40 bg-pizarra/10 text-pizarra",
  apartadas: "border-pizarra/40 bg-pizarra/10 text-pizarra",
  danadas: "border-ambar/45 bg-ambar/[0.13] text-ambar-profundo",
};

export function FiltrosRapidos({
  elegidos,
  conteos,
  onCambiar,
  enPausa = 0,
  pausaPrevista = false,
  calculando = false,
}: {
  elegidos: Pick<FiltrosElegidos, "hoy" | "condicion">;
  conteos: Pick<ConteosFiltros, "hoy" | "condicion">;
  onCambiar: (cambios: Partial<Record<ClaveUrl, string | null>>) => void;
  /** Tallas que esperan el cuadre del piso: «Por colgar» no se dibuja. */
  enPausa?: number;
  /** El piso nunca se cuadró, según la capacidad que llega con la lista: mientras el plan se calcula, «Por colgar» tampoco se dibuja
   *  (sin esto aparecía un instante y se iba, y los demás atajos saltaban a la izquierda; medido el 2026-11-26). */
  pausaPrevista?: boolean;
  /** «Hoy» viene en camino (Existencias en dos tiempos): «Por colgar» y «Sin stock atrás» guardan el lugar de su cifra, sin un 0 que no se sabe. */
  calculando?: boolean;
}) {
  const encendido = atajoElegido(elegidos);

  // En pausa el botón no filtraría nada (ver arriba). Si ya está puesto, se queda para poder quitarlo.
  const visibles = ATAJOS_RAPIDOS.filter((a) => a.clave !== "por_colgar" || encendido === a.clave || !(calculando ? pausaPrevista : enPausa > 0));
  /** En el celular, lo que no tiene ninguna no se dibuja (solo «Apartadas» y «Dañadas»: lo del plan del piso dice algo también en 0). */
  const vacio = (clave: ClaveRapida) => (clave === "apartadas" || clave === "danadas") && encendido !== clave && cuentaDeAtajo(clave, conteos) === 0;
  const seDesliza = visibles.filter((a) => !vacio(a.clave)).length > CABEN_EN_CELULAR;

  return (
    <div
      data-guia="existencias.atajos"
      role="group"
      aria-label="Atajos de filtro"
      className={`scroll-cayla -mx-1 flex min-w-0 items-center gap-1 overflow-x-auto px-1 py-0.5 max-sm:gap-2 max-sm:[scrollbar-width:none] max-sm:[&::-webkit-scrollbar]:hidden sm:max-xl:pr-8 sm:max-xl:[mask-image:linear-gradient(90deg,#000_calc(100%-2rem),transparent)] xl:flex-wrap xl:overflow-visible ${
        seDesliza ? "max-sm:pr-8 max-sm:[mask-image:linear-gradient(90deg,#000_calc(100%-2rem),transparent)]" : ""
      }`}
    >
      {visibles.map((a) => {
        const Icono = ICONO[a.clave];
        const cuenta = cuentaDeAtajo(a.clave, conteos);
        const puesto = encendido === a.clave;
        // Lo que cuenta el plan del piso: mientras llega, su cifra se calcula (el botón sigue sirviendo: la lista lo dice).
        const delPlan = a.clave === "por_colgar" || a.clave === "sin_stock_atras";
        const esperando = calculando && delPlan;
        const rotulo = esperando ? `${a.texto}: calculando` : rotuloDeAtajo(a, cuenta);
        return (
          <span key={a.clave} className="contents">
            <button
              type="button"
              aria-pressed={puesto}
              aria-label={rotulo}
              title={a.ayuda}
              onClick={() => onCambiar(a.cambios)}
              className={`area-dedo inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-full border pl-2.5 pr-2 text-sm transition-colors max-sm:px-3 max-sm:text-detalle max-sm:font-medium ${
                vacio(a.clave) ? "max-sm:hidden" : seDesliza ? "" : "max-sm:flex-auto"
              } ${
                puesto ? TONO_ENCENDIDO[a.clave] : "border-tinta/15 bg-papel text-tinta/75 hover:border-tinta/30 hover:text-tinta"
              }`}
            >
              <Icono aria-hidden className="h-4 w-4 shrink-0 max-sm:hidden" />
              <span className="whitespace-nowrap">{a.texto}</span>
              {esperando ? (
                <span aria-hidden className="ml-0.5 inline-flex">
                  <Calculando className="h-4 w-6 rounded-full" />
                </span>
              ) : (
                cuenta !== null && (
                  <b aria-hidden className={`ml-0.5 rounded-full px-[5px] text-sm font-semibold leading-[18px] tabular-nums ${puesto ? "bg-tinta/10" : "vd-gota-chica text-tinta/75"}`}>
                    {cuenta.toLocaleString("es-PE")}
                  </b>
                )
              )}
            </button>
          </span>
        );
      })}
    </div>
  );
}
