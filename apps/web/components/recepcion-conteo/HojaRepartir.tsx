"use client";

import type { ReactNode } from "react";
import { Aviso } from "@/components/ui/Aviso";
import { Modal } from "@/components/ui/Modal";
import { AVISO_ETIQUETAS } from "@/lib/recepcion-correccion-reglas";

// La hoja «Tallas y colores» (ADR-0645, Felipe 2026-11-11: «para agregar las tallas y los colores se abra un modal, para darle más espacio»). Adentro va la misma tabla que
// antes vivía en la placa (`TallasDeLaPlaca`): se guarda sola cuando lo repartido cuadra con lo contado, así que la hoja no tiene «Guardar»: se cierra con su ×. Al pie, lo que
// se puede hacer con lo repartido (llevarlo al stock).

export function HojaRepartir({
  nombre,
  vuelve,
  children,
  pie,
  onCerrar,
  antesDeCerrar,
}: {
  nombre: string;
  /** Vuelve de «Corregir»: la tabla llega como estaba; esta frase dice qué mover. */
  vuelve?: string;
  children: ReactNode;
  /** Lo que se hace con lo repartido: va pegado abajo. */
  pie?: ReactNode;
  onCerrar: () => void;
  /** Mientras se agrega una talla o un color debajo de la tabla: lo que no se guardó se pregunta antes de cerrar. */
  antesDeCerrar?: (cerrar: () => void) => void;
}) {
  // Sin bajada (Felipe 2026-12-07: «texto mínimo»): la tabla ya dice cuántas faltan repartir, y se guarda sola. Al volver de «Corregir», la
  // bajada es lo que hay que mover (`vuelve`).
  return (
    <Modal titulo={`Tallas y colores de ${nombre}`} subtitulo={vuelve} tamano="ancha" conCerrar onClose={onCerrar} antesDeCerrar={antesDeCerrar}>
      {/* Sin bajada, el aire que ella deja: la cifra de arriba quedaba pegada al título (2026-12-21). */}
      <div className={`rc-repartir ${vuelve ? "" : "mt-3"}`}>
        {vuelve && <Aviso tono="atencion" chico titulo={AVISO_ETIQUETAS} className="mb-3" />}
        {children}
        {/* `data-pie-repartir`: con Enter en la última casilla de la tabla, el cursor viene a su primer botón (`TallasDeLaPlaca`). */}
        {pie && <div className="pie-hoja-fijo rc-repartir-pie" data-pie-repartir>{pie}</div>}
      </div>
    </Modal>
  );
}
