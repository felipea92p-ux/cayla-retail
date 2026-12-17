"use client";

import { ChevronDown } from "lucide-react";
import { useEnCelular } from "@/components/ui/useEnCelular";
import { diaDicho } from "@/lib/guias-remision-reglas";

// «Así sale la guía» (ADR-0748): el papel tal como va a SUNAT, a la derecha de la hoja, que se llena mientras se escribe (el modelo es «Así
// queda» de «Registrar gasto»). Es papel: no cambia con el modo oscuro (`.papel-fijo`, ADR-0336). Lo que falta dice «—»: nunca inventa un dato.
// En el teléfono va ARRIBA de la hoja y plegado, en una línea («Taller a Tienda Lima, 18 prendas»): se abre con un toque y no empuja los
// campos hacia abajo (Felipe 2026-12-16: «aprovechando al máximo el espacio»).

type Props = {
  /** «T001-5» si se corrige; null en una guía nueva (el número sale al emitir). */
  numero: string | null;
  origen: string | null;
  destino: string | null;
  /** Una guía sin traslado: sus categorías. null en la de un traslado (dice cuántas prendas). */
  lineas: { texto: string; cantidad: number }[] | null;
  prendas: number;
  transporte: string | null;
  privado: boolean;
  fecha: string | null;
  hoy: string;
  pesoKg: number | null;
  bultos: number | null;
};

const VISIBLES = 4;

export function AsiSaleLaGuia({ numero, origen, destino, lineas, prendas, transporte, privado, fecha, hoy, pesoKg, bultos }: Props) {
  const dia = fecha ? (fecha === hoy ? `Hoy, ${diaDicho(fecha)}` : `Mañana, ${diaDicho(fecha)}`) : null;
  const filas: { etiqueta: string; valor: string | null }[] = [
    { etiqueta: "Guía", valor: numero ?? "El número sale al emitir" },
    { etiqueta: "Sale de", valor: origen },
    { etiqueta: "Llega a", valor: destino },
    { etiqueta: privado ? "Viaja en" : "La lleva", valor: transporte },
    { etiqueta: privado ? "Sale" : "Se entrega", valor: dia },
    {
      etiqueta: "Peso",
      valor: pesoKg !== null && bultos !== null ? `${Number(pesoKg.toFixed(3))} kg, ${bultos} ${bultos === 1 ? "bulto" : "bultos"}` : null,
    },
  ];
  const sobran = lineas ? Math.max(0, lineas.length - VISIBLES) : 0;
  const enCelular = useEnCelular();
  const unidades = lineas ? lineas.reduce((acc, l) => acc + l.cantidad, 0) : prendas;
  const resumen = origen && destino ? `${origen} a ${destino}, ${unidades} ${unidades === 1 ? "prenda" : "prendas"}` : "Elige de dónde sale y adónde llega";
  const papel = (
      // El papel que se imprime: fijo en los dos temas.
      <div className="papel-fijo rounded-sm border border-sand bg-papel p-4 text-detalle text-tinta tabular-nums">
        <dl className="space-y-1.5">
          {filas.map((f) => (
            <div key={f.etiqueta} className="flex justify-between gap-3">
              <dt className="shrink-0 whitespace-nowrap text-secundario">{f.etiqueta}</dt>
              <dd className="min-w-0 text-right [overflow-wrap:anywhere]">{f.valor ?? "—"}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 border-t border-dashed border-sand pt-3">
          {lineas === null ? (
            <p className="flex justify-between gap-3">
              <span className="text-secundario">Prendas</span>
              <span>{prendas}</span>
            </p>
          ) : lineas.length === 0 ? (
            <p className="text-secundario">Las categorías que elijas aparecen aquí.</p>
          ) : (
            <ul className="space-y-1">
              {lineas.slice(0, VISIBLES).map((l, i) => (
                <li key={`${l.texto}-${i}`} className="flex justify-between gap-3">
                  <span className="min-w-0 [overflow-wrap:anywhere]">{l.texto}</span>
                  <span>× {l.cantidad}</span>
                </li>
              ))}
              {sobran > 0 && <li className="text-secundario">y {sobran} más</li>}
            </ul>
          )}
        </div>
      </div>
  );
  const aviso = <p className="text-detalle text-secundario">Entrega la caja recién cuando la guía diga «Aceptada por SUNAT».</p>;
  if (enCelular) {
    return (
      <details className="group order-first rounded-campo border border-sand px-3.5 py-2.5" data-guia="guia-remision.asi-sale">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <span className="campo-etiqueta block">Así sale la guía</span>
            <span className="block truncate text-detalle text-tinta">{resumen}</span>
          </span>
          <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-secundario transition-transform duration-200 ease-cayla group-open:rotate-180" />
        </summary>
        <div className="mt-3 space-y-2.5">
          {papel}
          {aviso}
        </div>
      </details>
    );
  }
  return (
    <aside className="space-y-2.5 md:sticky md:top-0 md:self-start" aria-label="Así sale la guía" data-guia="guia-remision.asi-sale">
      <p className="campo-etiqueta">Así sale la guía</p>
      {papel}
      {aviso}
    </aside>
  );
}
