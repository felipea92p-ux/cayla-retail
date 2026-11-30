"use client";

import type { CSSProperties } from "react";
import { rotuloDeDiferencia, type Candidata } from "@/lib/por-regularizar-mesa";
import { Barcode, Expand, Palette, Ruler } from "lucide-react";
import { LineaDeDatos } from "@/components/ui/LineaDeDatos";
import { ImagenDePrenda } from "@/components/ui/ImagenDePrenda";
import { MosaicoDePrenda, Veredicto, soles } from "./piezas";

/** Una prenda del catálogo entre las que se elige (ADR-0360): su foto (o el ícono de su categoría sobre su color), cuánto cuesta, cuántas
 *  hay libres en la tienda de la venta y qué calza con lo que anotó caja (`Veredicto`). */
export function TarjetaCandidata({
  candidata,
  sugerida,
  seleccionada,
  indice,
  sede,
  onElegir,
  onVerFicha,
}: {
  candidata: Candidata;
  sugerida: boolean;
  seleccionada: boolean;
  indice: number;
  /** La tienda de la venta, corta («TRU»). */
  sede: string;
  onElegir: (id: string) => void;
  /** «Ver ficha»: la foto grande y todo el detalle (Felipe 2026-11-30). Sin esto, la tarjeta no ofrece ficha. */
  onVerFicha?: (id: string) => void;
}) {
  const { prenda: p, calce, disponible, diferencia } = candidata;
  const hay = disponible === null ? null : disponible > 0 ? `${disponible} en ${sede}` : "Sin unidades libres";
  const sinFoto = <MosaicoDePrenda prenda={p} />;
  return (
    <div className="vsr-ct-caja" style={{ "--i": indice } as CSSProperties}>
    <button
      type="button"
      className="vsr-ct"
      data-guia="regularizar.candidata"
      data-vsr-prenda={p.id}
      data-sin-unidades={disponible === 0 ? "" : undefined}
      aria-pressed={seleccionada}
      onClick={() => onElegir(p.id)}
    >
      <span className="vsr-ct-foto">
        {p.fotoUrl ? <ImagenDePrenda src={p.fotoUrl} alt="" fill sizes="220px" className="object-cover" fondo={p.colorHex} fallback={sinFoto} /> : sinFoto}
        {sugerida && <span className="vsr-sug">Sugerida</span>}
        <span className="vsr-dif">{rotuloDeDiferencia(diferencia)}</span>
      </span>
      <b>{p.nombre}</b>
      {/* Talla, color y código, cada uno en su pieza (ADR-0716: sin «·»). */}
      <LineaDeDatos
        className="vsr-ct-datos"
        datos={[
          { icono: Ruler, rotulo: "Talla", valor: p.talla },
          { icono: Palette, rotulo: "Color", valor: p.color },
          { icono: Barcode, rotulo: "Código", valor: p.codigo },
        ]}
      />
      <span className="vsr-ct-pr">
        <b>{soles(p.precio)}</b>
        {hay && <span>{hay}</span>}
      </span>
      <Veredicto calce={calce} />
      {/* Lo que hace tocarla, dicho (Felipe 2026-11-30, «Una a la vez»): elegir no guarda; une la prenda a la venta. */}
      <span className="vsr-ct-es" aria-hidden>{seleccionada ? "Elegida" : "Es esta"}</span>
    </button>
    {onVerFicha && (
      <button type="button" className="vsr-ct-ficha area-dedo" onClick={() => onVerFicha(p.id)} aria-label={`Ver ficha de ${p.nombre}`} title="Ver ficha">
        <Expand aria-hidden className="h-4 w-4" />
      </button>
    )}
    </div>
  );
}
