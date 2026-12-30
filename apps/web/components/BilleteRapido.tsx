"use client";

/** Un billete de verde salvia muy suave, el mismo para toda denominación: la sección tiene que
 *  verse sobria junto al resto del sistema (crema, tinta y un solo acento), no un puñado de
 *  billetes de colores. Lo único que cambia es el número. El texto (#4a5732) sobre el fondo
 *  (#e6ebdb) da 6:1. */
const SALVIA = "#e6ebdb";
const OLIVO = "#4a5732";
const HILO_OLIVO = "#aebb95";

/** Las líneas finas cruzadas de un billete (la «guilloche»), casi invisibles. */
const TRAMA_BILLETE = "repeating-linear-gradient(135deg, rgb(74 87 50 / 0.05) 0 1px, transparent 1px 4px)";

/** Un billete que SUMA su valor a lo recibido al tocarlo (S/100 + S/50 = 150). Se levanta un
 *  poco al pasar el cursor y se aplasta al tocarlo, como un billete de verdad. */
export function BilleteRapido({ valor, onSumar, disabled }: { valor: number; onSumar: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onSumar}
      disabled={disabled}
      aria-label={`Sumar S/${valor}`}
      className="@container w-full transition-transform duration-(--t-cambio) hover:-translate-y-0.5 hover:-rotate-1 active:scale-95 disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:rotate-0"
    >
      <span
        style={{ backgroundColor: SALVIA, backgroundImage: TRAMA_BILLETE, borderColor: HILO_OLIVO, color: OLIVO, outlineColor: `${HILO_OLIVO}99` }}
        className="font-display relative flex h-10 w-full items-center justify-center rounded-sm border pl-3 text-lg @max-[76px]:pt-3.5 pointer-coarse:h-11 leading-none outline-1 -outline-offset-[4px]"
      >
        {/* El óvalo del costado, como el retrato de un billete. */}
        <span aria-hidden style={{ borderColor: HILO_OLIVO }} className="absolute top-1/2 left-1.5 h-2.5 w-1.5 -translate-y-1/2 rounded-full border" />
        {valor}
        {/* El «S/» va en la esquina de arriba. En un billete angosto (los cinco en un celular) no cabe al lado de «100»: la cifra baja
            para dejarle la esquina, y con el dedo el billete crece a 44 px (ADR-0611). */}
        <span aria-hidden className="absolute top-0.5 right-1 font-sans text-xs leading-none">
          S/
        </span>
      </span>
    </button>
  );
}
