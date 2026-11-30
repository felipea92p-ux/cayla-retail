"use client";

import { useState } from "react";
import { Banknote, CalendarDays, MessageSquare, Palette, Ruler, Shirt, Sparkles, UserRound } from "lucide-react";
import { DesplegablePildora, FilaPildoras, PanelPildoras } from "@/components/ui/FiltrosPildora";
import { CampoFecha } from "@/components/ui/CampoFecha";
import { hoyLima } from "@/lib/fechas-lima";
import {
  fechasDePeriodo,
  periodoDeFiltros,
  precioDeFiltros,
  PERIODOS_COLA,
  PRECIOS_COLA,
  type FiltrosCola as Filtros,
  type PeriodoCola,
} from "@/lib/por-regularizar-filtros";

type Opciones = { categorias: string[]; tallas: string[]; colores: string[]; motivos: string[]; vendedoras: string[] };

const TODAS = "";
const lista = (todas: string, valores: string[]) => [{ valor: TODAS, texto: todas }, ...valores.map((v) => ({ valor: v, texto: v }))];

/**
 * Los filtros de Ventas sin registrar, con la cara de los filtros del ERP (Felipe 2026-11-30: «ese modal desentona muchísimo»): el panel
 * de píldoras que abre «Filtros» en la misma página, como Productos, Existencias y Análisis (`PanelPildoras` + `FilaPildoras` +
 * `DesplegablePildora`, ADR-0358 «Filtro que se abre»). Tres filas con nombre: cuándo se vendió, qué anotó caja y cómo fue la venta. La
 * fecha y el precio también son píldoras (períodos y tramos); «Un día o un rango» abre sus dos fechas al lado. Cada cambio filtra al
 * momento. Las listas salen de lo que hay en la cola, no del catálogo.
 */
export function FiltrosCola({ filtros, opciones, onCambiar }: { filtros: Filtros; opciones: Opciones; onCambiar: (f: Filtros) => void }) {
  const poner = (cambio: Partial<Filtros>) => onCambiar({ ...filtros, ...cambio });
  const hoy = hoyLima();
  const periodo = periodoDeFiltros(filtros, hoy);
  // «Un día o un rango» elegido pero sin fechas todavía: las dos cajas se muestran igual, para escribirlas.
  const [conFechas, setConFechas] = useState(periodo === "rango");
  const verFechas = conFechas || periodo === "rango";
  const precio = precioDeFiltros(filtros);

  function elegirPeriodo(p: string) {
    if (p === "rango") {
      setConFechas(true);
      return;
    }
    setConFechas(false);
    poner(fechasDePeriodo(p as Exclude<PeriodoCola, "rango">, hoy));
  }

  return (
    <PanelPildoras filas>
      <FilaPildoras titulo="Cuándo">
        <DesplegablePildora icono={CalendarDays} etiqueta="Vendida" valor={verFechas ? "rango" : periodo} valorPorDefecto="todas" onValor={elegirPeriodo} opciones={PERIODOS_COLA} />
        {verFechas && (
          <span className="anim-revelar flex flex-wrap items-end gap-x-3">
            <span className="w-40">
              <CampoFecha etiqueta="Desde" valor={filtros.desde ?? ""} onValor={(v) => poner({ desde: v || null })} />
            </span>
            <span className="w-40">
              <CampoFecha etiqueta="Hasta" valor={filtros.hasta ?? ""} onValor={(v) => poner({ hasta: v || null })} />
            </span>
          </span>
        )}
      </FilaPildoras>
      <FilaPildoras titulo="Prenda">
        <DesplegablePildora icono={Shirt} etiqueta="Prenda" valor={filtros.categoria ?? TODAS} valorPorDefecto={TODAS} onValor={(v) => poner({ categoria: v || null })} opciones={lista("Todas", opciones.categorias)} />
        <DesplegablePildora icono={Ruler} etiqueta="Talla" valor={filtros.talla ?? TODAS} valorPorDefecto={TODAS} onValor={(v) => poner({ talla: v || null })} opciones={lista("Todas", opciones.tallas)} />
        <DesplegablePildora icono={Palette} etiqueta="Color" valor={filtros.color ?? TODAS} valorPorDefecto={TODAS} onValor={(v) => poner({ color: v || null })} opciones={lista("Todos", opciones.colores)} />
      </FilaPildoras>
      <FilaPildoras titulo="Venta">
        <DesplegablePildora
          icono={Banknote}
          etiqueta="Cobrado"
          valor={precio}
          valorPorDefecto="todos"
          onValor={(v) => {
            const t = PRECIOS_COLA.find((x) => x.valor === v);
            if (t) poner({ precioMin: t.min, precioMax: t.max });
          }}
          opciones={precio === "otro" ? [...PRECIOS_COLA, { valor: "otro", texto: "Otro rango (del enlace)" }] : PRECIOS_COLA}
        />
        <DesplegablePildora icono={UserRound} etiqueta="Vendió" valor={filtros.quien ?? TODAS} valorPorDefecto={TODAS} onValor={(v) => poner({ quien: v || null })} opciones={lista("Todas las colaboradoras", opciones.vendedoras)} />
        {opciones.motivos.length > 0 && (
          <DesplegablePildora icono={MessageSquare} etiqueta="Por qué a mano" valor={filtros.motivo ?? TODAS} valorPorDefecto={TODAS} onValor={(v) => poner({ motivo: v || null })} opciones={lista("Cualquier motivo", opciones.motivos)} />
        )}
        <DesplegablePildora
          icono={Sparkles}
          etiqueta="Sugerida"
          valor={filtros.sugerida ?? TODAS}
          valorPorDefecto={TODAS}
          onValor={(v) => poner({ sugerida: v === "con" || v === "sin" ? v : null })}
          opciones={[
            { valor: TODAS, texto: "Con y sin sugerida" },
            { valor: "con", texto: "Con sugerida" },
            { valor: "sin", texto: "Sin sugerida" },
          ]}
        />
      </FilaPildoras>
    </PanelPildoras>
  );
}
