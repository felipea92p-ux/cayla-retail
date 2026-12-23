"use client";

import { useRef, type KeyboardEvent } from "react";
import { Check } from "lucide-react";
import type { MetodoPagoVenta } from "@cayla-retail/shared";
import { iconoMetodo } from "@/components/punto-de-venta/iconoMetodo";

/**
 * Las fichas de medio de pago, ACOSTADAS (50 px): las mismas de la hoja de cobro de Vender —el ícono y el color de cada medio, se
 * rellenan al elegir—, sin ocupar tanto espacio (Felipe 2026-10-12, «similar al de cobrar»). Nació en el gasto rápido de Caja
 * («¿Cómo lo pagaste?», `GastoRapidoModal`, que todavía tiene su copia local) y aquí queda como pieza para toda hoja que pregunta
 * cómo se pagó: hoy, el pago de un pedido web (ADR-0408, actividad 9). Estilos: `.hoja-cobro-medio.es-acostada` (globals.css).
 *
 * Un radiogroup: una sola parada de Tab (la elegida o, sin ninguna, la primera) y las flechas cambian de medio. `valor` null: todavía
 * no se eligió ninguno (la guía de foco lo pide). `guia(clave)`: el `data-guia` de cada ficha, para que la demo la toque.
 */
export function FichasMedio<M extends MetodoPagoVenta>({
  opciones,
  valor,
  onValor,
  etiqueta,
  className = "grid grid-cols-3 gap-2",
  guia,
  deshabilitado = false,
}: {
  /** `corta`: el nombre en una ficha angosta (un celular): «Transf.» en vez de «Transferencia», que no cabe acostada. */
  opciones: readonly { clave: M; etiqueta: string; corta?: string }[];
  valor: M | null;
  onValor: (m: M) => void;
  /** Para el lector de pantalla: «Cómo pagó». */
  etiqueta: string;
  /** La grilla (cuántas por fila). */
  className?: string;
  guia?: (clave: M) => string | undefined;
  deshabilitado?: boolean;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  function alTeclado(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!delta || deshabilitado) return;
    e.preventDefault();
    const siguiente = (i + delta + opciones.length) % opciones.length;
    onValor(opciones[siguiente]!.clave);
    refs.current[siguiente]?.focus();
  }
  const hayElegida = opciones.some((o) => o.clave === valor);
  return (
    <div role="radiogroup" aria-label={etiqueta} className={className}>
      {opciones.map((o, i) => {
        const elegida = o.clave === valor;
        return (
          <button
            key={o.clave}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={elegida}
            tabIndex={elegida || (!hayElegida && i === 0) ? 0 : -1}
            disabled={deshabilitado}
            data-guia={guia?.(o.clave)}
            onClick={() => onValor(o.clave)}
            onKeyDown={(e) => alTeclado(e, i)}
            className={`metodo-${o.clave} hoja-cobro-medio es-acostada ${elegida ? "es-elegido" : ""}`}
          >
            <DentroDeLaFicha ficha={o} elegida={elegida} />
          </button>
        );
      })}
    </div>
  );
}

/** Lo que lleva cada ficha: la marca si está elegida, el ícono del medio y su nombre (el corto donde el largo no cabe). */
function DentroDeLaFicha<M extends MetodoPagoVenta>({ ficha: o, elegida }: { ficha: { clave: M; etiqueta: string; corta?: string }; elegida: boolean }) {
  return (
    <>
      {elegida && (
        <span className="hoja-cobro-marca">
          <Check /* unificar-fijo: la marca sobre un punto lleno lleva trazo 3, como la casilla (ronda 15) */ className="h-3 w-3" strokeWidth={3} aria-hidden />
        </span>
      )}
      <span className="hoja-cobro-acostada">
        <span className="hoja-cobro-icono">{iconoMetodo(o.clave, "h-full w-full")}</span>
        <span className="hoja-cobro-nombre label-cayla font-bold leading-none">
          {o.corta ? (
            // El corto sale en el celular y también en una ficha angosta en cualquier pantalla (la ficha es su propio contenedor, como
            // en la hoja de cobro): mirando solo el ancho de la pantalla, una ficha angosta en un computador recortaba «TRANSFERENCIA».
            <>
              <span className="hoja-cobro-nombre-largo max-sm:hidden">{o.etiqueta}</span>
              <span className="hoja-cobro-nombre-corto max-sm:inline">{o.corta}</span>
            </>
          ) : (
            o.etiqueta
          )}
        </span>
      </span>
    </>
  );
}

/**
 * Las mismas fichas cuando se puede elegir MÁS de una: la cuenta se parte entre dos medios, como en la hoja de cobro de Vender (Cambios, ADR-0753).
 * Tocar una la suma; tocarla otra vez la quita. Cada ficha es un botón que dice si está puesta (`aria-pressed`) y todas entran con Tab: aquí las
 * flechas no eligen, porque elegir una no suelta la otra.
 */
export function FichasMedioVarias<M extends MetodoPagoVenta>({
  opciones,
  elegidas,
  onTocar,
  etiqueta,
  className = "grid grid-cols-3 gap-2",
  deshabilitado = false,
}: {
  opciones: readonly { clave: M; etiqueta: string; corta?: string }[];
  elegidas: readonly M[];
  onTocar: (m: M) => void;
  etiqueta: string;
  className?: string;
  deshabilitado?: boolean;
}) {
  return (
    <div role="group" aria-label={etiqueta} className={className}>
      {opciones.map((o) => {
        const elegida = elegidas.includes(o.clave);
        return (
          <button
            key={o.clave}
            type="button"
            aria-pressed={elegida}
            disabled={deshabilitado}
            onClick={() => onTocar(o.clave)}
            className={`metodo-${o.clave} hoja-cobro-medio es-acostada ${elegida ? "es-elegido" : ""}`}
          >
            <DentroDeLaFicha ficha={o} elegida={elegida} />
          </button>
        );
      })}
    </div>
  );
}
