"use client";

import { Modal } from "@/components/ui/Modal";

/** «Cómo se cuenta», desde el «⋯» del envío: lo que pasa con lo que se anota y lo que falta para cerrar. Mientras se cuenta no ocupa una franja (ADR-0699). */
export function ComoSeCuenta({ alCerrar, faltaFotoDeFactura, comproQuienMira, onCerrar }: { alCerrar: string; faltaFotoDeFactura: boolean; comproQuienMira: boolean; onCerrar: () => void }) {
  return (
    <Modal titulo="Cómo se cuenta" onClose={onCerrar} tamano="mediana" conCerrar>
      <div className="flex flex-col gap-3 text-sm text-secundario">
        <p>Lo que cuentas se guarda solo, a nombre de quien lo contó. Varias personas pueden contar a la vez, y firma quien cierra.</p>
        <p>
          {alCerrar}
          {faltaFotoDeFactura && " La foto de las facturas no frena el cierre."}
        </p>
        {comproQuienMira && <p>Compraste esto tú: lo puedes recibir porque eres Admin, y quien revise las compras verá que lo recibió quien compró.</p>}
      </div>
    </Modal>
  );
}
