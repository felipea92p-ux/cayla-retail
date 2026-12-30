"use client";

import { useRef, useState, type ReactNode } from "react";
import { Globito } from "@/components/ui/Globito";
import Link from "next/link";
import { ArrowUpDown, Bandage, Bookmark, Ellipsis, FileText, History, LayoutGrid, Undo2, Wallet, type LucideIcon } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { TituloGrupo } from "@/components/ui/TituloSeccion";
import { accesosDeMas, accesosDeMasEnCelular, type AccesoVenta, type IconoAcceso } from "@/lib/vender-accesos";

const ICONO: Record<IconoAcceso, LucideIcon> = {
  caja: Wallet,
  apartados: Bookmark,
  cambios: ArrowUpDown,
  devoluciones: Undo2,
  historial: History,
  proformas: FileText,
  danada: Bandage,
};

export const BOTON_ACCESO =
  "area-dedo inline-flex h-9 items-center gap-1.5 rounded-lg border border-sand bg-crema px-2.5 text-sm text-tinta/80 transition-[background-color,border-color,color,transform] duration-(--t-cambio) ease-[var(--ease-cayla)] hover:border-taupe hover:text-tinta active:translate-y-px";

/**
 * «Más» del Punto de venta (spike «el ticket a lo alto», `docs/maquetas/punto-venta-ticket-alto-2026-09/`, Felipe
 * 2026-09-26): la franja de ancho completo de arriba ya no existe —le quitaba alto al ticket— y todo lo que tenía vive
 * aquí: «Hoy» arriba (`arriba`), las pantallas vecinas que el rol abre (salvo Apartados, que va a la vista) y, al pie,
 * «Cerrar caja» (`pie`).
 */
export function MasDeLaTienda({ accesos, arriba, pie }: { accesos: readonly AccesoVenta[]; arriba?: ReactNode; pie?: (cerrar: () => void) => ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  const enMas = accesosDeMas(accesos);

  return (
    <>
      <button type="button" data-guia="vender.mas" onClick={() => setAbierto(true)} className={BOTON_ACCESO} aria-haspopup="dialog">
        <LayoutGrid className="h-4 w-4" aria-hidden />
        Más
      </button>

      {abierto && (
        <Modal conCerrar titulo="Más de la tienda" subtitulo="Lo que trabaja de la mano con la venta." variante="hoja" onClose={() => setAbierto(false)}>
          {(cerrar) => (
            <div data-guia="vender.mas-panel">
              {arriba}
              {enMas.length > 0 && (
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {enMas.map((a) => {
                    const Icono = ICONO[a.icono];
                    return (
                      <Link
                        key={a.href}
                        href={a.href}
                        onClick={cerrar}
                        className="flex flex-col items-center gap-2 rounded-xl border border-sand bg-crema px-2 py-4 text-center text-sm text-tinta transition-colors hover:border-taupe active:translate-y-px"
                      >
                        <Icono className="h-5 w-5 text-tinta/70" aria-hidden />
                        {a.texto}
                      </Link>
                    );
                  })}
                </div>
              )}
              {pie?.(cerrar)}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}

/** Algo que se le hace a la venta en curso desde «Más». */
export type AccionDeVenta = { texto: string; icono: LucideIcon; alTocar: () => void; guia?: string; ocupado?: boolean };

/** El botón «Más» de la barra de abajo del celular y su hoja (ADR-0773): primero lo que se le hace a esta venta y después las otras pantallas
 *  de la tienda, con «Separé una dañada» y la impresión adentro. `pendientes`: boletas de este equipo que la caja todavía no imprime; se
 *  avisan sin abrir la hoja. */
export function MasDelMostrador({
  accesos,
  deLaVenta,
  impresion,
  pendientes,
  pie,
}: {
  accesos: readonly AccesoVenta[];
  deLaVenta: readonly AccionDeVenta[];
  impresion: ReactNode;
  pendientes: number;
  pie?: (cerrar: () => void) => ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  // La acción corre cuando la hoja ya se fue: varias abren otra hoja, y «Nota» le pone el cursor a su campo.
  const alCerrarse = useRef<(() => void) | null>(null);
  return (
    <>
      <button type="button" data-guia="vender.mas" onClick={() => setAbierto(true)} className="mv-destino" aria-haspopup="dialog">
        <span className="relative">
          <Ellipsis className="h-5 w-5" aria-hidden /> {/* unificar-fijo: es un destino de la barra de abajo con su palabra, no el menú «⋯» de una fila (ADR-0773) */}
          <Globito n={pendientes} esquina pide etiqueta="en cola de impresión" className="absolute -right-2.5 -top-1.5" />
        </span>
        Más
      </button>
      {abierto && (
        <Modal
          conCerrar
          titulo="Más"
          variante="hoja"
          onClose={() => {
            setAbierto(false);
            const accion = alCerrarse.current;
            alCerrarse.current = null;
            accion?.();
          }}
        >
          {(cerrar) => (
            <div data-guia="vender.mas-panel" className="mv-hoja">
              {deLaVenta.length > 0 && (
                <section data-guia="vender.mas-venta" className="mb-5">
                  <TituloGrupo>Esta venta</TituloGrupo>
                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                    {deLaVenta.map(({ texto, icono: Icono, alTocar, guia, ocupado }) => (
                      <button
                        key={texto}
                        type="button"
                        data-guia={guia}
                        disabled={ocupado}
                        onClick={() => {
                          alCerrarse.current = alTocar;
                          cerrar();
                        }}
                        className="mv-loseta"
                      >
                        <Icono className="h-5 w-5" aria-hidden />
                        {texto}
                      </button>
                    ))}
                  </div>
                </section>
              )}
              <TituloGrupo>La tienda</TituloGrupo>
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                {accesosDeMasEnCelular(accesos).map((a) => {
                  const Icono = ICONO[a.icono];
                  return (
                    <Link key={a.href} href={a.href} onClick={cerrar} data-guia={a.icono === "danada" ? "vender.danada" : undefined} className="mv-loseta">
                      <Icono className="h-5 w-5" aria-hidden />
                      {a.texto}
                    </Link>
                  );
                })}
                {impresion}
              </div>
              {pie?.(cerrar)}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}

/**
 * «Separé una dañada» a la vista (ADR-0564, actividad 3): la prenda que se ve dañada en el piso se separa en el momento. Lleva a
 * Existencias con el buscador de «¿Qué prenda está dañada?» abierto; el ticket en curso se queda guardado como con cualquier otro acceso.
 */
export function BotonSepararDanada({ href }: { href: string }) {
  return (
    <Link href={href} data-guia="vender.danada" className={BOTON_ACCESO}>
      <Bandage className="h-4 w-4" aria-hidden />
      Separé una dañada
    </Link>
  );
}

/**
 * «Apartados» a la vista (spike «el ticket a lo alto»): es el único acceso que se lleva el ticket. Con prendas dice
 * «Apartar N» y, al tocarlo, las lleva a Apartados ya cargadas (`onApartar`, `lib/apartar-desde-ticket.ts`) —antes eso
 * era un botón aparte en el pie del ticket—; con el ticket vacío abre Apartados tal cual.
 */
export function BotonApartados({ prendas, onApartar, deshabilitado }: { prendas: number; onApartar: () => void; deshabilitado: boolean }) {
  if (prendas > 0) {
    return (
      <button
        type="button"
        onClick={onApartar}
        data-guia="vender.apartados"
        disabled={deshabilitado}
        title={`Lleva ${prendas === 1 ? "la prenda" : `las ${prendas} prendas`} del ticket a Apartados`}
        className="area-dedo inline-flex h-9 items-center gap-1.5 rounded-lg bg-tinta px-3 text-sm text-crema transition-[background-color,transform] duration-(--t-cambio) ease-[var(--ease-cayla)] hover:bg-rojo-profundo active:translate-y-px disabled:opacity-50"
      >
        <Bookmark className="h-4 w-4" aria-hidden />
        Apartar
        <Globito n={prendas} sobreOscuro />
      </button>
    );
  }
  return (
    <Link href="/vender/apartados" data-guia="vender.apartados" className={BOTON_ACCESO}>
      <Bookmark className="h-4 w-4" aria-hidden />
      Apartados
    </Link>
  );
}
