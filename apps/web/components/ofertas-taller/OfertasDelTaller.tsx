"use client";

import { useState } from "react";
import { ResponderOfertaModal } from "@/components/ofertas-taller/ResponderOfertaModal";
import { Boton } from "@/components/ui/campos";
import { diaLima, diaMes } from "@/lib/fechas-lima";
import type { OfertaDeLaSede } from "@/lib/reparto-taller-reglas";

// Las ofertas del Taller a esta tienda (ADR-0738, 7a), una por modelo: qué es, cuántas y desde cuándo, con «Revisar y pedir». Pocas a la vez (una
// por modelo que el Taller ofrece), así que van como bloques de la pantalla, no como tabla.

export function OfertasDelTaller({ ofertas, sedeId, sedeNombre }: { ofertas: OfertaDeLaSede[]; sedeId: string; sedeNombre: string }) {
  const [abierta, setAbierta] = useState<OfertaDeLaSede | null>(null);
  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-guia="ofertas-taller.lista">
        {ofertas.map((o) => (
          <li key={o.id} className="vd-placa space-y-3 rounded-tarjeta p-4">
            <div>
              <p className="text-lg font-semibold text-tinta">{o.referencia}</p>
              <p className="text-sm text-secundario">
                El Taller te ofrece {o.total} {o.total === 1 ? "prenda" : "prendas"}, desde el {diaMes(diaLima(o.ofrecidaEn))}
              </p>
            </div>
            <Boton type="button" peso="primario" aria-haspopup="dialog" data-guia="ofertas-taller.revisar" onClick={() => setAbierta(o)}>
              Revisar y pedir
            </Boton>
          </li>
        ))}
      </ul>
      {abierta && <ResponderOfertaModal oferta={abierta} sedeId={sedeId} sedeNombre={sedeNombre} onClose={() => setAbierta(null)} />}
    </>
  );
}
