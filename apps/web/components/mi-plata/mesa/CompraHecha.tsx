"use client";

import { Plus, Truck } from "lucide-react";
import { Boton } from "@/components/ui/campos";
import { textoSticker, type BolsaDelPapel } from "@/lib/compra-bolsas-reglas";
import { nombreCortoTienda } from "@/lib/compra-rapida-reglas";
import { siglaTienda } from "@/lib/mi-plata-reglas";
import { prendasDichas } from "@/lib/mis-compras-portada-reglas";
import { EtiquetaBolsa } from "../EtiquetaBolsa";

/** Recién guardada (ADR-0782): el número que va pegado en la bolsa, grande, y lo que sigue a un toque. */
export function CompraHecha({
  bolsas,
  marca,
  porMandar,
  onMandar,
  onOtra,
}: {
  bolsas: readonly BolsaDelPapel[];
  marca: string;
  /** Cuántas prendas faltan mandar; `null` desde una terminal, que no manda. */
  porMandar: number | null;
  onMandar: () => void;
  onOtra: () => void;
}) {
  const varias = bolsas.length > 1;
  return (
    <div className="mcm-hecha">
      <div className="mcm-etiquetas" data-varias={varias || undefined}>
        {bolsas.map((b) => (
          <EtiquetaBolsa key={b.id} sigla={siglaTienda(b.tienda)} sticker={textoSticker(b.sticker)} prendas={b.prendas} marca={b.marca ?? marca} />
        ))}
      </div>
      <h2 tabIndex={-1} ref={(h) => h?.focus({ preventScroll: true })}>
        {varias ? "Pega cada sticker en su bolsa" : "Pega el sticker en la bolsa"}
      </h2>
      <p>{varias ? "Cada tienda ya sabe que le va a llegar. Falta mandarlas." : `${bolsas[0] ? nombreCortoTienda(bolsas[0].tienda) : "La tienda"} ya sabe que le va a llegar. Falta mandarla.`}</p>
      <div className="mcm-hecha-pie">
        {porMandar !== null && porMandar > 0 && (
          <Boton type="button" onClick={onMandar}>
            <span className="inline-flex items-center gap-2">
              <Truck aria-hidden className="h-4 w-4" />
              Mandar {prendasDichas(porMandar)}
            </span>
          </Boton>
        )}
        <Boton type="button" peso="primario" onClick={onOtra}>
          <span className="inline-flex items-center gap-2">
            <Plus aria-hidden className="h-4 w-4" />
            Otra compra
          </span>
        </Boton>
      </div>
    </div>
  );
}
