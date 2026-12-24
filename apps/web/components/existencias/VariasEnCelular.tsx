"use client";

import { useState, type InputHTMLAttributes } from "react";
import { PasoCantidad } from "@/components/ui/PasoCantidad";
import { fondoDelPunto } from "@/lib/color-combinado";
import { celdaColgarVarias, celdaSubirVarias } from "@/lib/colgar-varias-tabla";
import type { FilaExistencias } from "@/lib/inventario-v2";
import type { PrendaAgrupada } from "@/lib/existencias-prendas";

/* ====================================================================
   «Colgar varias» y «Subir varias» en el celular (2026-12-23): un color a la vez y una fila por talla

   La tabla de colores × tallas pide 387 px y en un celular de 375 quedaba en 275: la talla L cortada, los − y + de 20 px y dos
   desplazamientos cruzados (de lado y hacia abajo). Aquí los colores son botones arriba, con cuántas prendas llevas de cada uno, y cada
   talla es una fila con sus teclas de 44 px. Es la MISMA lista de cantidades y las MISMAS reglas de la tabla (`celdaColgarVarias`,
   `celdaSubirVarias`): cambiar de color no pierde nada, y se guarda todo junto.
   ==================================================================== */
export function VariasEnCelular({
  colores,
  inicial,
  subiendo,
  faltan,
  cant,
  porColor,
  onValor,
  cajaDe,
}: {
  colores: readonly PrendaAgrupada<FilaExistencias>[];
  /** El color desde el que se abrió. */
  inicial: string;
  subiendo: boolean;
  faltan: ReadonlySet<string>;
  cant: Readonly<Record<string, number>>;
  porColor: Readonly<Record<string, number>>;
  onValor: (varianteId: string, n: number, max: number) => void;
  cajaDe: (varianteId: string, n: number, tope: number) => InputHTMLAttributes<HTMLInputElement>;
}) {
  const [clave, setClave] = useState(inicial);
  const color = colores.find((c) => c.clave === clave) ?? colores[0];
  if (!color) return null;
  return (
    <div>
      {colores.length > 1 && (
        // Enter sobre el color ya puesto no sigue el flujo (`FlujoTalla` toma Enter sobre lo elegido como «Colgar»): aquí solo se mira otro color.
        <div role="group" aria-label="Color" className="mb-3 flex flex-wrap gap-2" onKeyDown={(e) => e.key === "Enter" && e.stopPropagation()}>
          {colores.map((c) => {
            const puesto = c.clave === color.clave;
            const llevas = porColor[c.clave] ?? 0;
            return (
              <button
                key={c.clave}
                type="button"
                aria-pressed={puesto}
                aria-label={`${c.color ?? "Sin color"}${llevas ? `: llevas ${llevas}` : ""}`}
                onClick={() => setClave(c.clave)}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-detalle font-medium transition-colors ${puesto ? "border-tinta bg-tinta text-crema" : "border-borde-control bg-papel text-tinta"}`}
              >
                <i aria-hidden data-color-dato className="h-3.5 w-3.5 shrink-0 rounded-full border border-borde-control" style={{ background: fondoDelPunto(c.colorHex, c.colorTonos) ?? "var(--color-papel)" }} />
                {c.color ?? "Sin color"}
                {llevas > 0 && (
                  <b aria-hidden className="font-semibold tabular-nums">
                    {llevas}
                  </b>
                )}
              </button>
            );
          })}
        </div>
      )}
      <ul className="divide-y divide-sand rounded-campo border border-sand bg-papel">
        {color.tallas.map((t) => {
          const nombre = t.talla ?? "Única";
          const etiqueta = `${color.color ?? ""} ${nombre}`.trim();
          const piso = Math.max(0, t.pisoDisponible ?? 0);
          const almacen = Math.max(0, t.almacenDisponible ?? 0);
          const celda = subiendo ? celdaSubirVarias(t) : celdaColgarVarias(t, faltan);
          const falta = "falta" in celda && celda.falta;
          const tope = subiendo ? piso : almacen;
          const n = cant[t.varianteId] ?? 0;
          const campo = celda.tipo === "editable" ? cajaDe(t.varianteId, n, tope) : null;
          const invalida = Boolean(campo?.["aria-invalid"]);
          return (
            <li key={t.varianteId} className="flex min-h-15 items-center gap-2 px-3 py-2">
              <b className="min-w-7 shrink-0 text-lg font-semibold text-tinta">{nombre}</b>
              <span className="min-w-0 flex-1 whitespace-nowrap text-detalle leading-snug tabular-nums text-secundario">
                <span className={`block ${falta ? "font-semibold text-ambar-profundo" : ""}`}>{piso} en piso</span>
                <span className="block">{almacen} en almacén</span>
              </span>
              {campo ? (
                <PasoCantidad
                  tamano="fila"
                  tono={invalida ? "error" : falta ? "atencion" : undefined}
                  menos={{ onClick: () => onValor(t.varianteId, n - 1, tope), deshabilitado: n <= 0, etiqueta: `Una menos de ${etiqueta}` }}
                  mas={{ onClick: () => onValor(t.varianteId, n + 1, tope), deshabilitado: n >= tope, etiqueta: `Una más de ${etiqueta}` }}
                  campo={{
                    inputMode: "numeric",
                    "aria-label": subiendo ? `Cuántas descuelgas de ${etiqueta}: hay ${tope} en el piso` : `Cuántas cuelgas de ${etiqueta}: hay ${tope} en almacén`,
                    placeholder: "0",
                    ...campo,
                    className: n > 0 && !invalida ? "text-verde" : "",
                  }}
                />
              ) : (
                <span className={`shrink-0 text-detalle ${celda.tipo === "acabo" ? "font-semibold text-rojo-profundo" : "text-tenue"}`}>{celda.tipo === "acabo" ? "Se acabó" : subiendo ? "Nada que subir" : "Nada que colgar"}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
