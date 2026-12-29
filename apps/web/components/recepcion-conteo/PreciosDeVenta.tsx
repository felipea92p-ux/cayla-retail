"use client";

import type { GuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { TituloGrupo } from "@/components/ui/TituloSeccion";
import type { CostoDeAntes, UltimaCompra } from "@/lib/costo-de-antes-reglas";
import type { PrendaSeparada } from "@/lib/recepcion-conteo-reglas";
import { PrecioDePrenda, type CostoDePrenda } from "./PrecioDePrenda";
import type { usePreciosDeVenta } from "./usePreciosDeVenta";
import { useUltimaCompra } from "./useUltimaCompra";

// El costo y el precio de venta de las prendas que se acaban de identificar en «Para después» (Felipe 2026-10-26/27). Al contar «5 blusas» sin
// decir cuáles, el cierre no puede ofrecer el costo ni el precio de nadie; aquí, con la prenda ya identificada, sí. Desde el 2026-12-29 la que entra
// al stock los lleva los dos (`entran`); la que sigue sin tallas, todavía no. NO guarda aquí: el cambio se aplica al guardar la hoja, después de
// confirmarlo, y rige hacia adelante (lo ya vendido guarda su precio; el costo es el de lo que entra ahora).

type Prenda = Pick<PrendaSeparada, "productoId" | "nombre" | "codigo">;

export type CostoYPrecioDe = {
  /** El nombre de la sede que recibe: «Solo Tienda Lima». */
  sede: string;
  /** Una terminal (ADR-0531): el precio vale solo en su sede. */
  soloSede: boolean;
  sedeId: string | null;
  precios: ReturnType<typeof usePreciosDeVenta>;
  /** El costo de compra de cada prenda: el que ya tiene en el conteo o el de su línea; si no, vacío. */
  costoDe: (productoId: string) => CostoDePrenda;
  /** Lo que costó antes, para decirlo al lado de la caja vacía. `ultima`: la última compra ya leída. `undefined`: todavía falta leer algo. */
  deAntes: (productoId: string, ultima: { leida: boolean; compra: UltimaCompra | null }) => CostoDeAntes | null | undefined;
  /** El precio de hoy de esta prenda se escribió para esta mercadería: llega puesto. */
  precioYaEscrito: (productoId: string) => boolean;
  onCosto: (productoId: string, valor: string) => void;
  /** Se dijo que es un regalo al cerrar (`quedoComoRegalo`): entra a S/ 0 y su costo no se pide. */
  regalo: boolean;
};

export function PreciosDeVenta({
  prendas,
  entran,
  guia,
  sinNombre = false,
  ...datos
}: CostoYPrecioDe & {
  prendas: readonly Prenda[];
  /** Las que entran al stock al guardar: solo a ellas la guía les pide el costo y el precio. */
  entran: ReadonlySet<string>;
  guia: GuiaCampos;
  /** Una sola prenda y la hoja ya dice cuál es (Tallas y colores): no se repite su nombre. */
  sinNombre?: boolean;
}) {
  if (prendas.length === 0) return null;
  const titulo = datos.regalo ? "Precio de venta" : "Costo y precio de venta";
  return (
    <section className="space-y-2.5" aria-label={titulo} data-precios-de-venta>
      <TituloGrupo>{titulo}</TituloGrupo>
      <p className="text-sm text-secundario" data-regalo-sin-costo={datos.regalo || undefined}>
        {datos.regalo ? "Es un regalo: entra con costo S/\u00a00.00." : "Sin los dos, no entra al stock."}
      </p>
      <div className="space-y-3">
        {prendas.map((pr) => (
          <Fila key={pr.productoId} prenda={pr} guia={entran.has(pr.productoId) ? guia : undefined} sinNombre={sinNombre} {...datos} />
        ))}
      </div>
    </section>
  );
}

function Fila({ prenda, guia, sinNombre, sede, soloSede, sedeId, precios, costoDe, deAntes, precioYaEscrito, onCosto, regalo }: CostoYPrecioDe & { prenda: Prenda; guia: GuiaCampos | undefined; sinNombre: boolean }) {
  const { productoId } = prenda;
  const costo = costoDe(productoId);
  const sinCostoPropuesto = !regalo && costo.deLaLinea === "";
  const ultima = useUltimaCompra(productoId, sinCostoPropuesto);
  return (
    <PrecioDePrenda
      prenda={prenda}
      sede={sede}
      soloSede={soloSede}
      sedeId={sedeId}
      editado={precios.ventas[productoId]}
      costo={regalo ? undefined : { ...costo, deAntes: sinCostoPropuesto ? deAntes(productoId, ultima) : null }}
      onCosto={(valor) => onCosto(productoId, valor)}
      guia={guia}
      sinNombre={sinNombre}
      onActual={(general, enSede) => precios.ponerActual(productoId, general, enSede, precioYaEscrito(productoId))}
      onValor={(valor) => precios.cambiarVenta(productoId, { valor })}
      onIgual={() => precios.dejarIgual(productoId)}
      onAlcance={(alcance) => precios.cambiarVenta(productoId, { alcance })}
    />
  );
}
