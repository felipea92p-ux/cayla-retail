"use client";

import { useState } from "react";
import { DevolverAlTallerModal } from "@/components/devolucion-taller/DevolverAlTallerModal";
import { Boton } from "@/components/ui/campos";
import { diaMes } from "@/lib/fechas-lima";
import type { ModeloPorDevolver } from "@/lib/devolucion-taller-reglas";

// Lo que la tienda le puede devolver al Taller (ADR-0738, 7c), un bloque por modelo: qué es, cuántas puede devolver y hasta cuándo, con
// «Devolver». Pocos a la vez (lo que llegó del Taller en 90 días), así que van como bloques, igual que «Lo que ofrece el Taller».

export function PorDevolverAlTaller({ modelos, sedeId, sedeNombre }: { modelos: ModeloPorDevolver[]; sedeId: string; sedeNombre: string }) {
  const [abierto, setAbierto] = useState<ModeloPorDevolver | null>(null);
  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-guia="devolver-taller.lista">
        {modelos.map((m) => (
          <li key={m.productoId} className="vd-placa space-y-3 rounded-tarjeta p-4">
            <div>
              <p className="text-lg font-semibold text-tinta">{m.referencia}</p>
              <p className="text-sm text-secundario">
                Puedes devolver {m.puede} {m.puede === 1 ? "prenda" : "prendas"}, hasta el {diaMes(m.vence)}
              </p>
            </div>
            <Boton type="button" peso="primario" aria-haspopup="dialog" data-guia="devolver-taller.devolver" onClick={() => setAbierto(m)}>
              Devolver
            </Boton>
          </li>
        ))}
      </ul>
      {abierto && <DevolverAlTallerModal modelo={abierto} sedeId={sedeId} sedeNombre={sedeNombre} onClose={() => setAbierto(null)} />}
    </>
  );
}
