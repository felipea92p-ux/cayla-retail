"use client";

import { useState } from "react";
import { Aviso } from "@/components/ui/Aviso";
import { soles } from "@/lib/compras-reglas";
import type { CostoPorCompletar as Lectura } from "@/lib/orden-costo-estimado-reglas";
import { CompletarCostoModal } from "./CompletarCostoModal";

// «Costo por completar» en la página de una orden (ADR-0734, 5a-2): la orden entró al almacén con costo estimado y falta anotar la tela que se usó. El
// aviso dice a cuánto entró y abre «Completar el costo». Ya completada, no dice nada: el costo de la orden muestra el real.
export function CostoPorCompletar({
  costo,
  produccionId,
  ubicacionId,
  ubicacionNombre,
  referencia,
}: {
  costo: Lectura | null;
  produccionId: string;
  ubicacionId: string;
  ubicacionNombre: string;
  referencia: string;
}) {
  const [abierta, setAbierta] = useState(false);
  if (!costo || !costo.porCompletar) return null;
  return (
    <div data-guia="prod-orden.costo-por-completar">
      <Aviso
        tono="atencion"
        titulo="Costo por completar"
        accion={
          <button type="button" className="btn-cayla btn-enlace" aria-haspopup="dialog" onClick={() => setAbierta(true)}>
            Completar el costo
          </button>
        }
      >
        Entró a {soles(costo.costoPorPrenda)} por prenda, sin su tela.
      </Aviso>
      {abierta && (
        <CompletarCostoModal
          produccionId={produccionId}
          ubicacionId={ubicacionId}
          ubicacionNombre={ubicacionNombre}
          referencia={referencia}
          costo={costo}
          onClose={() => setAbierta(false)}
        />
      )}
    </div>
  );
}
