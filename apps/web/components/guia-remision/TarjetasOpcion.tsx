"use client";

import { useRef, type ReactNode } from "react";
import { Check } from "lucide-react";

// Elegir UNA de pocas opciones grandes (de qué sede sale, a cuál llega, cómo viaja la caja; ADR-0748): la tarjeta de «Abrir conteo», con su
// ícono, su nombre y, si hace falta, una línea. Un dedo las alcanza y en el teléfono se reparten a lo ancho sin cortarse (el segmento se salía
// del borde, Felipe 2026-12-16: «súper optimizado para teléfono»). Es un `radiogroup`: solo la elegida (o la primera) entra al orden de Tab y
// las flechas mueven la elección y el foco juntos.

export type OpcionTarjeta = { valor: string; titulo: string; linea?: string; icono?: ReactNode };

/** Flechas de un `radiogroup`: el índice al que se pasa (con vuelta) o `null` si la tecla no es una flecha. */
function flechaDeRadio(tecla: string, i: number, total: number): number | null {
  const paso = tecla === "ArrowRight" || tecla === "ArrowDown" ? 1 : tecla === "ArrowLeft" || tecla === "ArrowUp" ? -1 : 0;
  return paso === 0 ? null : (i + paso + total) % total;
}

export function TarjetasOpcion({
  etiqueta,
  valor,
  onValor,
  opciones,
  deshabilitado = false,
}: {
  etiqueta: string;
  valor: string;
  onValor: (v: string) => void;
  opciones: readonly OpcionTarjeta[];
  deshabilitado?: boolean;
}) {
  const botones = useRef<(HTMLButtonElement | null)[]>([]);
  const elegida = opciones.findIndex((o) => o.valor === valor);

  function alTeclado(e: React.KeyboardEvent<HTMLButtonElement>, i: number) {
    const j = flechaDeRadio(e.key, i, opciones.length);
    if (j === null) return;
    e.preventDefault();
    onValor(opciones[j].valor);
    botones.current[j]?.focus();
  }

  return (
    <div role="radiogroup" aria-label={etiqueta} className="grid grid-cols-[repeat(auto-fit,minmax(5.75rem,1fr))] gap-2">
      {opciones.map((o, i) => {
        const activa = o.valor === valor;
        return (
          <button
            key={o.valor}
            ref={(el) => {
              botones.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={activa}
            tabIndex={(elegida === -1 ? i === 0 : activa) ? 0 : -1}
            disabled={deshabilitado}
            onClick={() => onValor(o.valor)}
            onKeyDown={(e) => alTeclado(e, i)}
            className={`relative flex min-h-[4.75rem] flex-col items-start justify-center rounded-campo border px-3.5 py-3 text-left transition-[border-color,background-color,box-shadow] duration-200 ease-cayla disabled:cursor-default ${
              activa ? "border-tinta vd-marca shadow-[inset_0_0_0_1px_var(--color-tinta)]" : "border-sand bg-papel hover:border-taupe/45"
            }`}
          >
            {o.icono && <span className={`mb-1.5 transition-colors duration-200 ${activa ? "text-tinta" : "text-secundario"}`}>{o.icono}</span>}
            <span className="block pr-5 text-sm font-medium leading-snug text-tinta">{o.titulo}</span>
            {o.linea && <span className="block text-detalle text-secundario">{o.linea}</span>}
            <span
              aria-hidden
              className={`absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full bg-tinta text-crema transition-[opacity,transform] duration-200 ease-cayla ${
                activa ? "scale-100 opacity-100" : "scale-[0.6] opacity-0"
              }`}
            >
              <Check className="h-3 w-3" strokeWidth={3} /> {/* unificar-fijo: la marca sobre un punto lleno lleva trazo 3 */}
            </span>
          </button>
        );
      })}
    </div>
  );
}
