"use client";

import type { ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";

// La hoja «Tallas y colores» (ADR-0645, Felipe 2026-11-11: «para agregar las tallas y los colores se abra un modal, para darle más espacio»). Adentro va la misma tabla que
// antes vivía en la placa (`TallasDeLaPlaca`): se guarda sola cuando lo repartido cuadra con lo contado, así que la hoja no tiene «Guardar»: se cierra con su ×. Al pie, lo que
// se puede hacer con lo repartido (llevarlo al stock).

export function HojaRepartir({
  nombre,
  children,
  pie,
  onCerrar,
  antesDeCerrar,
}: {
  nombre: string;
  children: ReactNode;
  /** Lo que se hace con lo repartido: va pegado abajo. */
  pie?: ReactNode;
  onCerrar: () => void;
  /** Mientras se agrega una talla o un color debajo de la tabla: lo que no se guardó se pregunta antes de cerrar. */
  antesDeCerrar?: (cerrar: () => void) => void;
}) {
  // Sin bajada (Felipe 2026-12-07: «texto mínimo»): la tabla ya dice cuántas faltan repartir, y se guarda sola.
  return (
    <Modal titulo={`Tallas y colores de ${nombre}`} tamano="ancha" conCerrar onClose={onCerrar} antesDeCerrar={antesDeCerrar}>
      <div className="rc-repartir">
        {children}
        {/* `data-pie-repartir`: con Enter en la última casilla de la tabla, el cursor viene a su primer botón (`TallasDeLaPlaca`). */}
        {pie && <div className="pie-hoja-fijo rc-repartir-pie" data-pie-repartir>{pie}</div>}
      </div>
    </Modal>
  );
}
