"use client";

import type { ReactNode } from "react";
import { Check, TriangleAlert } from "lucide-react";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { Chip } from "@/components/ui/Chip";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { Volver } from "@/components/ui/Volver";
import { colorDeAvance } from "@/lib/avance-color";
import { hoyLima } from "@/lib/fechas-lima";
import { diaLargo } from "@/lib/ingresos-reglas";
import { conMiles } from "@/lib/recepcion-modelos-reglas";
import { tituloDelEnvio } from "@/lib/recepcion-mesa-reglas";

// La cabecera de un envío mientras se recibe (ADR-0781): cuál es, cuántas ya están en el stock, quién lo está recibiendo y «Cerrar envío». Una sola fila en vez del
// título del módulo, el trayecto y su frase, para que las tallas queden a la vista sin bajar. Medidas: app/estilos/vidrio/recibir-prenda.css (`rm-cab`).

/** Qué se ve en el celular: la prenda que se cuenta o lo que ya está registrado. En la computadora se ven las dos a la vez. */
export type CaraDeLaMesa = "contar" | "lista";

export function CabeceraDeLaMesa({
  fecha,
  datos,
  enStock,
  total,
  falta,
  onFalta,
  sinGuardar = 0,
  onReintentar,
  cara,
  onCara,
  primera = "Contar",
  quien,
  acciones,
  cierre,
}: {
  /** El día que llegó (AAAA-MM-DD); sin él, el envío se nombra por su número. */
  fecha: string | null;
  /** El número y de quién: «ENV-000052», «Totora». */
  datos: readonly string[];
  /** Cuántas ya entraron y cuántas trae (o, sin aviso, cuántas se contaron). */
  enStock: number;
  total: number;
  /** Lo que falta llevar. Con 0 y algo adentro, el envío está completo. */
  falta: number;
  /** «Faltan 12»: lleva a la primera prenda por terminar. */
  onFalta?: () => void;
  /**
   * Líneas que la red no dejó guardar. Se dicen en el lugar de la cifra y no en una franja propia: una franja que aparece mientras se cuenta baja la tabla, y el
   * toque siguiente cae en otro color (prueba ciega, 2026-12-30).
   */
  sinGuardar?: number;
  onReintentar?: () => void;
  cara: CaraDeLaMesa;
  onCara: (cara: CaraDeLaMesa) => void;
  /** Cómo se llama la primera cara en el celular: «Contar», o «Resumen» en un envío cerrado. */
  primera?: string;
  quien?: ReactNode;
  acciones?: ReactNode;
  /** «Cerrar envío»; en uno ya cerrado no va. */
  cierre?: ReactNode;
}) {
  const hoy = hoyLima();
  const titulo = tituloDelEnvio(fecha, hoy, (f) => diaLargo(f, hoy));
  const pct = total > 0 ? Math.min(100, (enStock / total) * 100) : 0;
  return (
    <header className="rm-cab" data-cara={cara}>
      <Volver href="/recibir" a="Recibir mercadería" />
      <div className="rm-cab-tit">
        <h1 title={`${titulo.antes}${titulo.resto}`}>
          {titulo.antes}
          <span className="rm-cab-mes">{titulo.resto}</span>
        </h1>
        <p className="rm-cab-datos">
          {datos.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </p>
      </div>
      <div className="rm-caras">
        <SegmentoDeslizante
          forma="modo"
          etiqueta="Qué ver del envío"
          valor={cara}
          onCambio={(c) => onCara(c as CaraDeLaMesa)}
          opciones={[
            { clave: "contar", etiqueta: primera, guia: "recepcion.cara-contar" },
            { clave: "lista", etiqueta: "Registradas", conteo: enStock, guia: "recepcion.cara-lista" },
          ]}
        />
      </div>
      <div className="rm-avance" data-guia="recepcion.cifra" aria-live="polite">
        {sinGuardar > 0 ? (
          <p role="alert" className="rm-avance-cifra rm-avance-mal">
            <TriangleAlert aria-hidden className="h-4 w-4 shrink-0" />
            <span>{sinGuardar === 1 ? "No se guardó 1 línea" : `No se guardaron ${conMiles(sinGuardar)} líneas`}</span>
            <button type="button" className="btn-cayla btn-enlace area-dedo" onClick={onReintentar}>
              Reintentar
            </button>
          </p>
        ) : (
        <p className="rm-avance-cifra">
          <b>{conMiles(enStock)}</b>
          <span>
            de {conMiles(total)} <span className="rm-avance-que">en el stock</span>
          </span>
          {falta > 0 && onFalta ? (
            <button type="button" className="rm-falta" title="Ir a la primera por terminar" onClick={onFalta}>
              <Chip tono="ambar" versalitas={false}>
                Faltan {conMiles(falta)}
              </Chip>
            </button>
          ) : total > 0 && falta === 0 ? (
            <Chip tono="verde" versalitas={false}>
              <Check aria-hidden className="h-3 w-3" />
              Completo
            </Chip>
          ) : null}
        </p>
        )}
        <BarraAvance pct={pct} alto="normal" color={colorDeAvance(pct)} decorativa />
      </div>
      <div className="rm-cab-der">
        {quien}
        {acciones}
        {cierre}
      </div>
    </header>
  );
}
