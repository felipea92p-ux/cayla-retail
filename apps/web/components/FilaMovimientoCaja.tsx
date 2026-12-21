"use client";

import { ArrowLeftRight, CircleMinus, CirclePlus, Receipt, ShoppingBag, Undo2, type LucideIcon } from "lucide-react";
import type { MetodoRitmo } from "@/lib/caja-panel-reglas";
import type { ClaseMovimiento } from "@/lib/caja-tablero-reglas";
import { solesCentimos } from "@/lib/flujo-caja-reglas";

export type EventoCaja = {
  id: string;
  /** El instante, en milisegundos: ordena la lista (la más reciente arriba), también si la caja viene de ayer. */
  instante: number;
  /** «16:04», o «Ayer 20:14» si no fue hoy (`horaEnElTurno`). */
  horaTexto: string;
  /** Qué fue: decide el ícono y en qué opción del combo «Ver» cae (`lib/caja-tablero-reglas.ts`). */
  clase: ClaseMovimiento;
  /** ¿Movió plata del cajón? Lo que cuenta «Mueve el cajón». */
  efectivo: boolean;
  titulo: string;
  meta: string;
  monto: number;
  color: string;
  /** Con qué medios se pagó la venta (vacío o ausente en un ingreso/egreso manual): lo que usa el filtro por medio de pago. */
  metodos?: readonly MetodoRitmo[];
  /** Un cambio o una devolución abren la venta de la que salió la prenda: su detalle es el de esa venta. */
  ventaId?: string | null;
};

/** El ícono de cada clase: un gasto lleva la boleta, no el «−» de un retiro; un cambio y una devolución, los de Posventa. */
const ICONO: Record<ClaseMovimiento, LucideIcon> = {
  venta: ShoppingBag,
  gasto: Receipt,
  entrada: CirclePlus,
  salida: CircleMinus,
  devolucion: Undo2,
  cambio: ArrowLeftRight,
};

// «S/ 1,713.20»: con el espacio que no se parte y el separador de miles, como la tarjeta del efectivo con la que se cuadra (antes
// «S/1713.20»; auditoría al milímetro del 2026-12-21).
const money = solesCentimos;

/** Una fila de «Movimientos recientes» y de «Ver todo». TODA fila abre su detalle (Felipe, 2026-10-12: un gasto que al
 *  tocarlo no abría nada se lee como una pantalla rota, no como «no hay más que ver»): la venta abre el suyo, la entrada
 *  o la salida del cajón, el suyo, y un cambio o una devolución, la venta de la que salió la prenda. */
export function FilaMovimientoCaja({ e, nuevo, onAbrir }: { e: EventoCaja; nuevo: boolean; onAbrir: (e: EventoCaja) => void }) {
  const Icono = ICONO[e.clase];
  const posventa = e.clase === "cambio" || e.clase === "devolucion";
  return (
    <button
      type="button"
      onClick={() => onAbrir(e)}
      aria-label={`${posventa ? "Ver la venta de" : "Ver el detalle de"} ${e.titulo}, ${money(Math.abs(e.monto))}, ${e.horaTexto}`}
      className="anim-revelar relative isolate flex w-full cursor-pointer items-center gap-3 py-2.5 text-left transition-colors vd-pasa @[640px]:break-inside-avoid"
    >
      {/* `isolate` + el velo en `-z-10`: el resaltado de una fila nueva queda DETRÁS de su texto. */}
      {nuevo && <span aria-hidden className="anim-vivo-fila pointer-events-none absolute -inset-x-2 inset-y-0.5 -z-10 rounded-lg bg-verde/15" />}
      <div
        aria-hidden
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
        style={{ backgroundColor: `color-mix(in srgb, ${e.color} 14%, transparent)`, color: e.color }}
      >
        <Icono size={16} />
      </div>
      <div className="min-w-0 flex-1">
        {/* Ronda 19: la fila se lee a 15 px y su detalle a 14 (antes 13,5 y 11,5, gris tenue). */}
        <p className="truncate text-sm font-semibold text-tinta">{e.titulo}</p>
        <p className="texto-detalle truncate">
          {e.horaTexto} · {e.meta}
        </p>
      </div>
      {/* Un cambio sin diferencia de precio no movió plata: va sin signo y en el tono de lo que acompaña. */}
      <p key={e.monto} className={`anim-asentar shrink-0 text-base font-bold tabular-nums ${e.monto < 0 ? "text-rojo" : e.monto > 0 ? "text-verde-profundo" : "text-secundario"}`}>
        {e.monto < 0 ? "−" : e.monto > 0 ? "+" : ""}
        {money(Math.abs(e.monto))}
      </p>
    </button>
  );
}
