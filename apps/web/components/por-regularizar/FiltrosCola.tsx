"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { CampoFecha } from "@/components/ui/CampoFecha";
import { CampoMonto, CampoSelect } from "@/components/ui/campos";
import { BotonLimpiar } from "@/components/ui/FiltrosPuestos";
import { cuantosFiltros, SIN_FILTROS, type FiltrosCola as Filtros } from "@/lib/por-regularizar-filtros";

type Opciones = { categorias: string[]; tallas: string[]; colores: string[]; motivos: string[]; vendedoras: string[] };

const TODAS = "";
const lista = (todas: string, valores: string[]) => [{ valor: TODAS, texto: todas }, ...valores.map((v) => ({ valor: v, texto: v }))];

/**
 * La hoja «Filtros» de Ventas sin registrar (Felipe 2026-11-30; innovación ventas-sin-registrar#8): cuándo se vendió (un día o un rango),
 * qué anotó caja (prenda, talla, color), cuánto se cobró, por qué se anotó a mano, quién vendió y si el sistema ya sugiere la prenda.
 * Cada control filtra al momento (no hay «Aplicar» que olvidar) y el pie dice cuántas ventas quedan; los precios se aplican al salir de
 * su caja (escribir «4» camino a «45» no debe vaciar la lista a medias). Las listas salen de lo que hay en la cola, no del catálogo.
 */
export function FiltrosCola({ filtros, opciones, quedan, onCambiar, onClose }: { filtros: Filtros; opciones: Opciones; quedan: number; onCambiar: (f: Filtros) => void; onClose: () => void }) {
  const poner = (cambio: Partial<Filtros>) => onCambiar({ ...filtros, ...cambio });
  const [pmin, setPmin] = useState(filtros.precioMin === null ? "" : String(filtros.precioMin));
  const [pmax, setPmax] = useState(filtros.precioMax === null ? "" : String(filtros.precioMax));
  const monto = (t: string) => {
    const n = Number(t.replace(",", "."));
    return t.trim() === "" || !Number.isFinite(n) || n < 0 ? null : Math.round(n * 100) / 100;
  };
  return (
    <Modal conCerrar titulo="Filtros" subtitulo={`${quedan} ${quedan === 1 ? "venta" : "ventas"} con estos filtros`} onClose={onClose} tamano="mediana">
      <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
        <CampoFecha etiqueta="Vendida desde" valor={filtros.desde ?? ""} onValor={(v) => poner({ desde: v || null })} />
        <CampoFecha etiqueta="Vendida hasta" valor={filtros.hasta ?? ""} onValor={(v) => poner({ hasta: v || null })} />
        <CampoSelect etiqueta="Prenda" valor={filtros.categoria ?? TODAS} onValor={(v) => poner({ categoria: v || null })} opciones={lista("Todas", opciones.categorias)} />
        <CampoSelect etiqueta="Talla" valor={filtros.talla ?? TODAS} onValor={(v) => poner({ talla: v || null })} opciones={lista("Todas", opciones.tallas)} />
        <CampoSelect etiqueta="Color" valor={filtros.color ?? TODAS} onValor={(v) => poner({ color: v || null })} opciones={lista("Todos", opciones.colores)} />
        <CampoSelect etiqueta="Vendió" valor={filtros.quien ?? TODAS} onValor={(v) => poner({ quien: v || null })} opciones={lista("Todas las colaboradoras", opciones.vendedoras)} />
        <CampoMonto etiqueta="Cobrado desde" inputMode="decimal" value={pmin} onChange={(e) => setPmin(e.target.value)} onBlur={() => poner({ precioMin: monto(pmin) })} />
        <CampoMonto etiqueta="Cobrado hasta" inputMode="decimal" value={pmax} onChange={(e) => setPmax(e.target.value)} onBlur={() => poner({ precioMax: monto(pmax) })} />
        {opciones.motivos.length > 0 && (
          <CampoSelect etiqueta="Por qué se anotó a mano" valor={filtros.motivo ?? TODAS} onValor={(v) => poner({ motivo: v || null })} opciones={lista("Cualquier motivo", opciones.motivos)} />
        )}
        <CampoSelect
          etiqueta="Prenda sugerida"
          valor={filtros.sugerida ?? TODAS}
          onValor={(v) => poner({ sugerida: v === "con" || v === "sin" ? v : null })}
          opciones={[
            { valor: TODAS, texto: "Con y sin sugerida" },
            { valor: "con", texto: "Con sugerida" },
            { valor: "sin", texto: "Sin sugerida" },
          ]}
        />
      </div>
      {cuantosFiltros(filtros) > 0 && (
        <div className="mt-3 flex justify-end">
          <BotonLimpiar
            onClick={() => {
              setPmin("");
              setPmax("");
              onCambiar(SIN_FILTROS);
            }}
          >
            Limpiar filtros
          </BotonLimpiar>
        </div>
      )}
    </Modal>
  );
}
