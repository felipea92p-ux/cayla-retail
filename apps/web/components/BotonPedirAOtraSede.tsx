"use client";

import { PackagePlus } from "lucide-react";
import { useState } from "react";
import { PedirAOtraSedeModal } from "@/components/PedirAOtraSedeModal";
import { Boton } from "@/components/ui/campos";

// El botón «Pedir a otra sede» de Traslados (ADR-0242 D-7, 2026-10-03): abre el modal con la tienda y las prendas por elegir.
// Sin tiendas a quienes pedirles (quien mira es el Taller, o no hay otra tienda activa) no se dibuja: un botón que solo
// puede fallar es peor que ninguno. `sedes` sale de `sedesParaPedir` (lib/pedidos-entre-sedes-reglas.ts).
export function BotonPedirAOtraSede({ ubicacionId, sedes }: { ubicacionId: string; sedes: { id: string; nombre: string }[] }) {
  const [abierto, setAbierto] = useState(false);
  if (sedes.length === 0) return null;
  return (
    <>
      {/* En el celular, solo el ícono (44 px), como «Nuevo traslado» y «Devolver al Taller»: los botones de la cabecera caben en una fila. */}
      <Boton type="button" data-guia="traslados.pedir" aria-haspopup="dialog" onClick={() => setAbierto(true)} title="Pedir a otra sede" className="max-sm:min-w-11 max-sm:!px-3">
        <span className="flex items-center gap-1.5">
          <PackagePlus aria-hidden className="h-3.5 w-3.5 max-sm:h-4 max-sm:w-4" />
          <span className="max-sm:sr-only">Pedir a otra sede</span>
        </span>
      </Boton>
      <PedirAOtraSedeModal ubicacionId={ubicacionId} sedesParaElegir={sedes} abierto={abierto} onCerrar={() => setAbierto(false)} />
    </>
  );
}
