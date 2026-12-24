"use client";

import type { MarcaDelFiltro } from "@/components/existencias/PanelTalla";
import { MuestraEstampado } from "@/components/ui/MuestraEstampado";
import { fondoDelPunto } from "@/lib/color-combinado";
import { fotoQueDistingue } from "@/lib/color-estampado-reglas";
import { marcaDeColor } from "@/lib/existencias-panel-talla";
import type { PrendaAgrupada } from "@/lib/existencias-prendas";
import type { FilaExistencias } from "@/lib/inventario-v2";

type Prenda = PrendaAgrupada<FilaExistencias>;

/** El punto del color con un filtro puesto: los mismos tonos que en las tarjetas (`ExistenciasTarjetas`). */
const TONO_PUNTO = { ambar: "bg-ambar", pizarra: "bg-pizarra", tinta: "bg-tinta" } as const;

/** Los colores del modelo en puntos que se tocan: en el modal de la prenda y, en el celular, en su ficha (`DetalleEnCelular`). */
export function ColoresDelModelo({
  colores,
  clave,
  faltan,
  enPausa,
  marcaDelFiltro,
  separa,
  onElegir,
}: {
  colores: readonly Prenda[];
  /** El color que se está viendo. */
  clave: string;
  /** Las tallas que faltan en el piso (`loQueFaltaEnElPiso`), sin las que el piso en pausa no deja afirmar. */
  faltan: ReadonlySet<string>;
  enPausa: boolean;
  marcaDelFiltro: MarcaDelFiltro | null;
  separa: boolean;
  onElegir: (c: Prenda) => void;
}) {
  const fotos = colores.map((x) => x.fotoUrl);
  return (
    <div role="radiogroup" aria-label="Color" className="flex flex-wrap items-center gap-2">
      {colores.map((c) => {
        // Con un filtro, si alguna talla lo cumple; sin filtro, si le falta algo en el piso o si otra sede tiene lo que aquí se agotó.
        const marca = marcaDeColor(c.tallas, { faltan, coincide: marcaDelFiltro?.coincide ?? null, separa });
        const punto = marca === "filtro" ? TONO_PUNTO[marcaDelFiltro?.tono ?? "tinta"] : marca === "falta" ? "bg-ambar" : marca === "afuera" ? "bg-pizarra" : null;
        const dice = marca === "filtro" ? marcaDelFiltro?.etiqueta : marca === "falta" ? (enPausa ? "tallas sin colgar, según el sistema" : "faltan tallas en el piso") : marca === "afuera" ? "una agotada aquí la tiene otra sede" : null;
        const lectura = `${c.color ?? "Sin color"}${dice ? `: ${dice}` : ""}`;
        const foto = c.colorEstampado ? fotoQueDistingue(c.fotoUrl, fotos) : null;
        return (
          <button
            key={c.clave}
            type="button"
            role="radio"
            aria-checked={c.clave === clave}
            aria-label={lectura}
            title={lectura}
            onClick={() => onElegir(c)}
            style={{ background: fondoDelPunto(c.colorHex, c.colorTonos) ?? "var(--color-hueso)" }} /* beige-fijo: muestra de la prenda sin color: el beige es el dato */
            className="area-dedo relative h-[30px] w-[30px] rounded-full border-2 border-papel shadow-[0_0_0_1px_var(--color-sand)] aria-checked:shadow-[0_0_0_2px_var(--color-tinta)]"
          >
            {foto && (
              <span className="absolute inset-0 overflow-hidden rounded-full">
                <MuestraEstampado fotoUrl={foto} hex={c.colorHex} />
              </span>
            )}
            {punto && <i aria-hidden className={`absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-papel ${punto}`} />}
          </button>
        );
      })}
    </div>
  );
}
