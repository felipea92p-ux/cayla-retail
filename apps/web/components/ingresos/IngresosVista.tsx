import { PackageCheck } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Vacio } from "@/components/ui/Vacio";
import type { IngresosDeLaSede } from "@/lib/ingresos";
import type { GrupoCrudo } from "@/lib/ingresos-envio-reglas";
import { conPreposicion, type AgrupacionIngresos, type RangoIngresos } from "@/lib/ingresos-reglas";
import { IngresosPorEnvio } from "./IngresosPorEnvio";
import { IngresosTabla } from "./IngresosTabla";
import { SelectorRangoIngresos } from "./SelectorRangoIngresos";

// La pestaña «Ingresos» de Movimientos: qué prendas entraron a la sede entre dos fechas, repartidas por el envío en el que llegaron (ADR-0752) o
// sumadas en UNA línea por modelo, con su foto.
// Es la pregunta de la persona de compras cuando llega un fardo; el libro de Movimientos la responde fila por fila, color por
// talla, y no suma por modelo. Solo lectura: cuenta lo que ENTRÓ (stock inicial y mercadería recibida).

export function IngresosVista({
  ingresos,
  porEnvio,
  agrupar,
  puedeRecibir,
  rango,
  sede,
  hoy,
}: {
  ingresos: IngresosDeLaSede | null;
  /** Las mismas entradas repartidas por envío: solo se leen con «Por envío». `null`: no se pudo leer. */
  porEnvio: GrupoCrudo[] | null;
  agrupar: AgrupacionIngresos;
  /** La cuenta ve Recibir: el envío abierto lleva su enlace. */
  puedeRecibir: boolean;
  rango: RangoIngresos;
  sede: string;
  /** El día de Lima. */
  hoy: string;
}) {
  return (
    <div className="space-y-4">
      <SelectorRangoIngresos periodo={rango.periodo} desde={rango.desde} hasta={rango.hasta} agrupar={agrupar} />
      {ingresos === null ? (
        <Aviso tono="error" titulo="No se pudieron leer los ingresos">
          La base no respondió. Prueba otra vez en un momento; no se perdió ni cambió nada.
        </Aviso>
      ) : ingresos.resumen.modelos.length === 0 ? (
        <div className="card-cayla">
          <Vacio icono={<PackageCheck />} titulo={`No entró nada ${conPreposicion(rango.texto)}`}>
            Prueba con más días.
          </Vacio>
        </div>
      ) : agrupar === "envio" && porEnvio !== null ? (
        <IngresosPorEnvio crudos={porEnvio} modelos={ingresos.resumen.modelos} apariencia={ingresos.apariencia} veCosto={ingresos.resumen.veCosto} puedeRecibir={puedeRecibir} sede={sede} hoy={hoy} />
      ) : (
        <>
          {agrupar === "envio" && (
            <Aviso tono="atencion" titulo="No se pudo repartir por envío">
              Abajo está lo mismo, sumado por modelo. Prueba otra vez en un momento.
            </Aviso>
          )}
          <IngresosTabla
            modelos={ingresos.resumen.modelos}
            apariencia={ingresos.apariencia}
            veCosto={ingresos.resumen.veCosto}
            rangoTexto={rango.texto}
            sede={sede}
            desde={rango.desde}
            hasta={rango.hasta}
            hoy={hoy}
          />
        </>
      )}
      <p data-guia="movimientos.ingresos-nota" className="nota-cayla">
        <b>Qué cuenta:</b> el stock inicial y la mercadería recibida. Los ajustes están en Movimientos.
      </p>
    </div>
  );
}
