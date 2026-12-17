"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2 } from "lucide-react";
import { Boton } from "@/components/ui/campos";
import { HojaEmitirGuia } from "@/components/guia-remision/HojaEmitirGuia";
import { rutaDeUnaGuia } from "@/lib/traslados-guia-reglas";
import type { DatosParaHoja } from "@/lib/guias-remision-lecturas";

// «Nueva guía de remisión» (ADR-0748), dentro de la lista de guías: lo que el Taller manda sin registrarlo como traslado. Abre la hoja en sus
// dos fases (qué va, cómo viaja); al emitir lleva a la guía, donde se imprime cuando SUNAT la acepta. No mueve el stock.
export function EmitirGuiaSinTraslado({ paraHoja, hoy }: { paraHoja: DatosParaHoja; hoy: string }) {
  const router = useRouter();
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <Boton type="button" peso="primario" aria-haspopup="dialog" onClick={() => setAbierta(true)} data-guia="guias.emitir">
        <span className="flex items-center gap-2">
          <FilePlus2 aria-hidden className="h-4 w-4 shrink-0" />
          <span className="sm:hidden">Nueva guía</span>
          <span className="hidden sm:inline">Nueva guía de remisión</span>
        </span>
      </Boton>
      {abierta && (
        <HojaEmitirGuia
          contexto={{ tipo: "suelta", sedes: paraHoja.sedes, categorias: paraHoja.categorias }}
          hoy={hoy}
          transportistas={paraHoja.transportistas}
          vehiculos={paraHoja.vehiculos}
          conductores={paraHoja.conductores}
          papel={{ empresa: paraHoja.empresa, fiscales: paraHoja.fiscales }}
          alCambiar={(aviso) => aviso()}
          alEmitir={(g) => router.push(rutaDeUnaGuia(g.guiaId))}
          onClose={() => setAbierta(false)}
        />
      )}
    </>
  );
}
