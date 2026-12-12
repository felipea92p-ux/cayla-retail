"use client";

import { DetalleDeCobros } from "@/components/caja/DetalleDeCobros";
import { useCobrosDeCaja } from "@/components/caja/useCobrosDeCaja";
import { Modal } from "@/components/ui/Modal";

/** Caja ▸ «Ver por medio de pago»: los cobros del turno y su ticket, sin entrar a cerrar (ADR-0740). Solo se lee. */
export function CobrosCajaModal({ cajaId, onClose }: { cajaId: string; onClose: () => void }) {
  const lectura = useCobrosDeCaja(cajaId);
  return (
    <Modal conCerrar titulo="Cobros por medio de pago" subtitulo="Para comparar con el papel del POS." onClose={onClose} tamano="mediana">
      {lectura.estado === "sin-funcion" ? <p className="texto-detalle py-3">Este detalle todavía no está disponible.</p> : <DetalleDeCobros lectura={lectura} />}
    </Modal>
  );
}
