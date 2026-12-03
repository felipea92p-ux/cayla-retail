"use client";

import { BarraAvance } from "@/components/ui/BarraAvance";
import { Chip } from "@/components/ui/Chip";
import { ParDato, Pares } from "@/components/ui/ParDato";
import { Encabezado, Tabla, celda, fila, type Columna } from "@/components/ui/Tabla";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { ETIQUETA_ESTADO_MODELO } from "@/lib/produccion-decisiones";
import { AYUDA_MODELOS } from "@/lib/produccion-en-orden";
import type { HojaDeModelo } from "@/lib/produccion-hoja-modelo";
import type { PresentacionDeModelo } from "@/lib/produccion-presentacion";
import type { FilaDeLaTabla } from "@/lib/produccion-tabla-modelos";
import { TONO_ESTADO_MODELO } from "./estado-modelo";
import { FilaQueAbreLaHoja } from "./FilaQueAbreLaHoja";
import { FotoModelo } from "./FotoModelo";
import { usePanelYaAbierto } from "./LoDemasEnOrden";

// «Los demás modelos»: lo que despliega el recuadro de modelos de «Lo demás está en orden». Los que hoy no piden fabricar (los de «Producir ya» están en «Qué fabricar primero»), con
// la tabla del sistema y encabezados en palabras completas («Se venden por semana», no «Ventas/sem.»). Cada fila abre la hoja «Ver el modelo».
//
// Se dibuja en el navegador y RECIÉN al abrir su recuadro (`usePanelYaAbierto`): es casi todo el catálogo (744 modelos en producción, 2026-12-03) y viene plegada. Cuando el
// servidor la dibujaba con la página, el Resumen mandaba y armaba ~4 MB y ~15.000 nodos que nadie había pedido ver. Las cifras y los textos de cada fila llegan resueltos
// (`lib/produccion-tabla-modelos.ts`).

const PLANTILLA = "sm:grid-cols-[minmax(0,1.6fr)_5.5rem_8.5rem_minmax(10rem,1.2fr)_6.5rem_10.5rem]";

const COLUMNAS: Columna[] = [
  { titulo: "Modelo" },
  { titulo: "En tiendas", alinear: "der" },
  { titulo: "Se venden por semana", alinear: "der" },
  { titulo: "Cuánto dura" },
  { titulo: "Fabricándose", alinear: "der" },
  { titulo: "Qué hacer" },
];

function FilaDeModelo({ m, hoja, presentaciones }: { m: FilaDeLaTabla; hoja: HojaDeModelo; presentaciones: Record<string, PresentacionDeModelo> }) {
  return (
    <FilaQueAbreLaHoja hoja={hoja} presentacion={presentaciones[m.productoId]} className={fila(PLANTILLA, "w-full cursor-pointer text-left focus-visible:-outline-offset-2 sm:items-center!")}>
      <span className="flex min-w-0 items-center gap-3">
        <FotoModelo productoId={m.productoId} presentaciones={presentaciones} ancho={40} className="w-10" />
        <span className="min-w-0">
          <span className="line-clamp-2 break-words text-sm font-medium leading-snug text-tinta">{m.referencia}</span>
          {/* De quién es y a quién se le compra: a la vista en la lista, sin abrir la hoja (Felipe 2026-10-15). Dos piezas, sin punto medio. */}
          {m.origen && (
            <span data-origen className="flex flex-wrap gap-x-3 text-detalle text-tenue">
              <span className="break-words">{m.origen.marca}</span>
              <span className="break-words">{m.origen.proveedor}</span>
            </span>
          )}
          {m.agotadas && (
            <span className="mt-0.5 flex items-start gap-1.5 text-detalle leading-snug text-ambar">
              <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-ambar" />
              <span className="min-w-0">{m.agotadas}</span>
            </span>
          )}
          {/* En la forma angosta de la tabla las columnas de cifras se esconden: sus datos van aquí, cada uno con su nombre. */}
          <Pares className="mt-2 sm:hidden">
            <ParDato rotulo="En tiendas">{m.stockRed}</ParDato>
            <ParDato rotulo="Se venden por semana">{m.porSemana ?? "Sin ventas"}</ParDato>
            {m.enProduccion > 0 && <ParDato rotulo="Fabricándose">{m.enProduccion}</ParDato>}
          </Pares>
        </span>
      </span>
      <span className={celda("der", "hidden text-sm text-tinta sm:block")}>{m.stockRed}</span>
      <span className={celda("der", "hidden text-sm text-tinta sm:block")}>
        {m.porSemana ?? <span className="text-tenue">Sin ventas</span>}
        {m.pocaBase && (
          <span className="mt-1 block">
            <Chip tono="pizarra">Poca base</Chip>
          </span>
        )}
      </span>
      <span className="min-w-0">
        {/* Días de stock en las tiendas, con las rayitas de 7 y 30 días: una medida, no un avance (nunca pasa a verde). El texto de al lado ya lo dice. */}
        {m.barra && <BarraAvance pct={m.barra.pct} tono="tinta" marca={m.barra.marcas} decorativa />}
        <span className={`block text-detalle tabular-nums ${m.agotadoEnTiendas ? "text-ambar" : "text-secundario"} ${m.barra ? "mt-1" : ""}`}>{m.dura}</span>
        {m.stockTaller > 0 && <span className="block text-detalle tabular-nums text-tenue">Además, {m.stockTaller} en el Taller</span>}
      </span>
      <span className={celda("der", "hidden text-sm text-tinta sm:block")}>{m.enProduccion > 0 ? m.enProduccion : <span className="text-tenue">Nada</span>}</span>
      <span className="min-w-0">
        <Chip tono={TONO_ESTADO_MODELO[m.estado]}>{ETIQUETA_ESTADO_MODELO[m.estado]}</Chip>
      </span>
    </FilaQueAbreLaHoja>
  );
}

export function TablaDeModelos({ filas, hojas, presentaciones }: { filas: readonly FilaDeLaTabla[]; hojas: Record<string, HojaDeModelo>; presentaciones: Record<string, PresentacionDeModelo> }) {
  const abierta = usePanelYaAbierto();
  return (
    <div data-guia="prod-resumen.demas-modelos" className="space-y-2.5">
      <TituloSeccion nivel={3} cuenta={filas.length} ayuda={AYUDA_MODELOS}>
        Los demás modelos
      </TituloSeccion>
      {abierta && (
        <Tabla>
          <Encabezado columnas={COLUMNAS} plantilla={PLANTILLA} />
          {filas.map((m) => (
            <FilaDeModelo key={m.productoId} m={m} hoja={hojas[m.productoId]} presentaciones={presentaciones} />
          ))}
        </Tabla>
      )}
    </div>
  );
}
