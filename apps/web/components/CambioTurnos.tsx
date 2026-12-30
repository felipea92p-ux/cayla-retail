"use client";

import { Check } from "lucide-react";
import { MiniaturaPrenda } from "@/components/ui/PrendaCelda";
import { varianteLegible } from "@/lib/cambios-reglas";
import { lasN } from "@/lib/cambio-tanda-reglas";
import type { LineaVentaReciente } from "@/lib/ventas-v2";

// Cambiar varias prendas de una boleta POR TURNOS (ADR-0747, Felipe 2026-12-15): «Prenda 1 de 2», «Prenda 2 de 2». Cada turno es la misma pantalla
// de un cambio de una prenda, así que no hay nada nuevo que aprender: la tira de arriba dice en cuál va y cuáles faltan, y el aviso de «Esta compra
// tiene otra prenda» propone cambiarlas todas desde el primer momento, sin ir a buscar un «Agregar prenda».

export type Turno = { id: string; linea: LineaVentaReciente; completa: boolean; /** Vuelve sin llevarse otra por ella (ADR-0747): la ficha lo dice. */ sinReemplazo?: boolean };

/** La tira de los turnos: una ficha por prenda que trae, la actual marcada y las listas con su ✓. Tocar una ficha va a su turno. */
export function TurnosDeLaTanda({
  turnos,
  actual,
  onIr,
  onCambiarPrendas,
  onQuitar,
}: {
  turnos: readonly Turno[];
  actual: number;
  onIr: (indice: number) => void;
  /** Vuelve a «Prenda» para marcar o quitar las que trae. */
  onCambiarPrendas: () => void;
  /** Saca la prenda de este turno de la tanda (no se cambia: si quiere su plata, va a Devoluciones). */
  onQuitar: () => void;
}) {
  return (
    <nav data-guia="cambios.turnos" aria-label="Prendas que trae el cliente" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="font-display text-xl text-tinta" aria-live="polite">
          Prenda {actual + 1} de {turnos.length}
        </p>
        <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 max-sm:w-full max-sm:justify-between">
          <button type="button" onClick={onQuitar} title="La deja fuera de este cambio: el cliente se la queda." className="btn-enlace text-sm">
            Esta no se cambia
          </button>
          <button type="button" onClick={onCambiarPrendas} className="btn-enlace text-sm">
            Cambiar prendas
          </button>
        </span>
      </div>
      <ol className="flex flex-wrap gap-2">
        {turnos.map((t, i) => {
          const esActual = i === actual;
          return (
            <li key={t.id} className="min-w-0 flex-1 basis-44">
              <button
                type="button"
                onClick={() => onIr(i)}
                aria-current={esActual ? "step" : undefined}
                className={`flex w-full items-center gap-3 rounded-campo p-2.5 text-left transition-colors duration-(--t-resp) ${esActual ? "vd-marca border border-tinta" : "vd-placa vd-pasa"}`}
              >
                <MiniaturaPrenda fotoUrl={t.linea.fotoUrl} colorHex={t.linea.colorHex} tamano="md" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-tinta">{t.linea.referencia}</span>
                  <span className="block truncate text-sm text-secundario">{t.sinReemplazo ? "Sin prenda nueva" : varianteLegible(t.linea)}</span>
                </span>
                {t.completa ? (
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-verde-profundo text-crema-fija">
                    <Check className="h-3.5 w-3.5" aria-hidden />
                    <span className="sr-only">Lista</span>
                  </span>
                ) : (
                  <span className="sr-only">Falta terminarla</span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * El aviso de una compra con más de una prenda que se puede cambiar, cuando la persona llegó directo a una sola (desde la lista o con la
 * pistola): propone cambiarlas todas, que es lo que se espera de una compra de varias prendas. Toda la decisión es un toque.
 */
export function OfertaDeTanda({
  total,
  onCambiarTodas,
  onSoloEsta,
}: {
  /** Cuántas prendas serían en total (la que ya se cambia más las otras que se pueden). */
  total: number;
  onCambiarTodas: () => void;
  onSoloEsta: () => void;
}) {
  return (
    <section data-guia="cambios.oferta-tanda" aria-label="Esta compra tiene más prendas" className="vd-placa flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-tarjeta p-4 sm:p-5">
      <p className="text-sm font-semibold text-tinta">{total === 2 ? "Esta compra tiene otra prenda" : `Esta compra tiene ${total - 1} prendas más`}</p>
      <span className="flex flex-wrap gap-2">
        <button type="button" onClick={onCambiarTodas} className="btn-cayla btn-primario">
          Cambiar {lasN(total)}
        </button>
        <button type="button" onClick={onSoloEsta} className="btn-cayla btn-secundario">
          Solo esta
        </button>
      </span>
    </section>
  );
}
