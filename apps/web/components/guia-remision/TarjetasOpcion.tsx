"use client";

import { useRef, type ReactNode } from "react";
import { Check, Plus } from "lucide-react";

// Elegir UNA de pocas opciones (de qué sede sale, a cuál llega, cómo viaja la caja, qué empresa, qué vehículo, quién maneja, qué día;
// ADR-0748): una tarjeta en una fila, con su ícono en un círculo a la izquierda, su nombre y, si hace falta, una línea. Es baja (56 px) para
// que quepan varias a lo ancho sin dejar hueco a la derecha (Felipe 2026-12-17: «esas cards ocupan demasiado espacio cuando puede ser más
// chico todo ese detalle»); la elegida lleva el borde de tinta y su ✓ sobre el círculo. Un nombre largo se corta en dos líneas y entero queda
// en su globo (`completo`). Es un `radiogroup`: solo la elegida (o la primera) entra al orden de Tab y las flechas mueven la elección y el
// foco juntos.
//
// `agregar` pone, en la MISMA fila y con la misma forma, la tarjeta punteada que da de alta otra opción («Otro vehículo»): antes era un enlace
// suelto bajo el combo, poco notorio y con su propio renglón (Felipe 2026-12-17: «no están muy notorios, aparte que desperdician espacio»).
// No es una opción del grupo (no se elige: abre un formulario), así que va fuera del `radiogroup`, aunque se vea en la misma fila.

export type OpcionTarjeta = { valor: string; titulo: string; linea?: string; icono?: ReactNode; /** El nombre entero, si el título es corto. */ completo?: string };

export type AgregarTarjeta = { titulo: string; linea?: string; abierto: boolean; onClick: () => void };

/** Flechas de un `radiogroup`: el índice al que se pasa (con vuelta) o `null` si la tecla no es una flecha. */
function flechaDeRadio(tecla: string, i: number, total: number): number | null {
  const paso = tecla === "ArrowRight" || tecla === "ArrowDown" ? 1 : tecla === "ArrowLeft" || tecla === "ArrowUp" ? -1 : 0;
  return paso === 0 ? null : (i + paso + total) % total;
}

/**
 * Cuánto pide cada tarjeta. «chico»: el nombre de una sede, de a dos en el celular y a lo ancho de la hoja desde 640 px (a 8,5 rem «Tienda
 * Trujillo» partía en dos y sobraba la derecha). «medio»: una placa, una persona o un día, de a dos también en media hoja. «ancho»: un nombre
 * largo (una empresa) o una opción con su línea (cómo viaja): una por fila en el celular, las que quepan desde 640 px.
 */
const COLUMNAS = {
  chico: "grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(12rem,1fr))]",
  medio: "grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]",
  ancho: "grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]",
} as const;

const CARA =
  "flex min-h-14 min-w-0 items-center gap-2.5 rounded-campo border px-3 py-2 text-left transition-[border-color,background-color,box-shadow] duration-(--t-resp) ease-cayla disabled:cursor-default";

/** El círculo del ícono. Elegida, lleva su ✓ en el canto: la marca no le quita el lugar al nombre. */
function Circulo({ children, activa = false }: { children: ReactNode; activa?: boolean }) {
  return (
    <span className={`vd-lente relative grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors duration-(--t-resp) ${activa ? "text-tinta" : "text-secundario"}`}>
      {children}
      <span
        aria-hidden
        className={`absolute -bottom-0.5 -right-0.5 grid h-4 w-4 place-items-center rounded-full bg-tinta text-crema transition-[opacity,transform] duration-(--t-cambio) ease-cayla ${
          activa ? "scale-100 opacity-100" : "scale-[0.6] opacity-0"
        }`}
      >
        <Check className="h-3 w-3" strokeWidth={3} /> {/* unificar-fijo: la marca sobre un punto lleno lleva trazo 3 */}
      </span>
    </span>
  );
}

function Textos({ titulo, linea }: { titulo: string; linea?: string }) {
  return (
    <span className="min-w-0">
      <span className="line-clamp-2 text-sm font-medium leading-snug text-tinta [overflow-wrap:anywhere]">{titulo}</span>
      {linea && <span className="block truncate text-detalle text-secundario">{linea}</span>}
    </span>
  );
}

export function TarjetasOpcion({
  etiqueta,
  valor,
  onValor,
  opciones,
  deshabilitado = false,
  ancho = "chico",
  agregar,
}: {
  etiqueta: string;
  valor: string;
  onValor: (v: string) => void;
  opciones: readonly OpcionTarjeta[];
  deshabilitado?: boolean;
  ancho?: keyof typeof COLUMNAS;
  agregar?: AgregarTarjeta;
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
    <div className={`grid gap-2 ${COLUMNAS[ancho]}`}>
      {/* `contents`: el grupo no ocupa lugar en la grilla, y la tarjeta de agregar queda en la misma fila que las opciones. */}
      <div role="radiogroup" aria-label={etiqueta} className="contents">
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
              title={o.completo}
              onClick={() => onValor(o.valor)}
              onKeyDown={(e) => alTeclado(e, i)}
              className={`${CARA} ${activa ? "border-tinta vd-marca shadow-[inset_0_0_0_1px_var(--color-tinta)]" : "border-sand bg-papel hover:border-taupe/45"}`}
            >
              {o.icono && <Circulo activa={activa}>{o.icono}</Circulo>}
              <Textos titulo={o.titulo} linea={o.linea} />
            </button>
          );
        })}
      </div>
      {agregar && (
        <button
          type="button"
          aria-expanded={agregar.abierto}
          disabled={deshabilitado}
          onClick={agregar.onClick}
          className={`${CARA} border-dashed ${agregar.abierto ? "border-tinta vd-marca" : "border-borde-control bg-papel hover:border-tinta"}`}
        >
          <Circulo>
            <Plus aria-hidden className="h-5 w-5 text-tinta" />
          </Circulo>
          <Textos titulo={agregar.titulo} linea={agregar.linea} />
        </button>
      )}
    </div>
  );
}
