"use client";

import { useState } from "react";
import { CloudOff, TriangleAlert } from "lucide-react";
import { Boton } from "@/components/ui/campos";
import { diaLima, diaYHoraLima } from "@/lib/fechas-lima";
import { money } from "@/lib/money";
import { type VentaEncolada } from "@/lib/ventas-offline";
import { totalDeLineas } from "@/lib/vender-reglas";

type Props = {
  cola: VentaEncolada[];
  onReintentar: (token: string) => void;
  /** `false`: no se pudo anotar, y la venta sigue en el equipo. */
  onDescartar: (token: string) => Promise<boolean>;
};

function totalDe(venta: VentaEncolada): number {
  return totalDeLineas(venta.params.p_items.map((it) => ({ cantidad: it.cantidad, precioUnitario: it.precio_unitario, descuentoUnitario: it.descuento_unitario })));
}

/** «de las 18:42», o «del 28/12 a las 18:42» si no es de hoy: para reconocerla entre los papeles del mostrador. */
function cuandoFue(venta: VentaEncolada): string {
  const { dia, hora } = diaYHoraLima(venta.creadoEn);
  return diaLima(venta.creadoEn) === diaLima(new Date().toISOString()) ? `de las ${hora}` : `del ${dia} a las ${hora}`;
}

/**
 * Banner de la cola offline (BACKLOG "resiliencia sin internet"; diseño ADR-0036 de V1,
 * adaptado). Separa dos estados bien distintos: lo que espera subir (`useSubirColaVentas`
 * lo reintenta solo, nada que hacer acá) y lo que la base rechazó de verdad (ej. ya no hay
 * stock) — eso NO se reintenta solo (repetiría el mismo rechazo cada 30 s sin decir nada
 * útil) y espera a una persona: «Reintentar» cuando arregló lo que faltaba, o «Descartar»
 * (ADR-0780: antes solo se podía descartar, y la venta ya cobrada se perdía).
 *
 * Sin estado de negocio propio — todo llega por props, mismo patrón que
 * `PuntoDeVentaTicket`/`PuntoDeVentaCatalogo` (ADR-0043). El único estado local es la
 * confirmación de dos pasos de "Descartar": nunca un solo click borra una venta. Al confirmar queda anotada en Actividad
 * (quién, cuánto y por qué) y recién entonces se quita; sin red no se descarta.
 */
export function PuntoDeVentaColaOffline({ cola, onReintentar, onDescartar }: Props) {
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [descartando, setDescartando] = useState(false);
  const [noSePudo, setNoSePudo] = useState<string | null>(null);
  if (cola.length === 0) return null;

  async function confirmarDescarte(token: string) {
    setDescartando(true);
    setNoSePudo(null);
    const listo = await onDescartar(token);
    setDescartando(false);
    if (listo) setConfirmando(null);
    else setNoSePudo(token);
  }

  const pendientes = cola.filter((v) => v.rechazo === null);
  const rechazadas = cola.filter((v) => v.rechazo !== null);

  return (
    <div className="anim-revelar space-y-2 border-b border-sand bg-ambar/10 px-4 py-3 sm:px-6">
      {pendientes.length > 0 && (
        <p className="flex items-center gap-2 text-sm text-ambar-profundo">
          <CloudOff className="h-4 w-4 shrink-0" aria-hidden />
          {pendientes.length === 1
            ? "1 venta guardada en este equipo. Sube sola cuando vuelva la conexión: no hace falta cobrarla otra vez."
            : `${pendientes.length} ventas guardadas en este equipo. Suben solas cuando vuelva la conexión: no hace falta cobrarlas otra vez.`}
        </p>
      )}
      {rechazadas.map((venta) => (
        <div key={venta.token} className="flex flex-wrap items-center gap-2 rounded-lg border border-rojo/30 bg-crema px-3 py-2 text-sm text-rojo-profundo">
          <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />
          {/* `basis-56`: en el celular el motivo toma todo el ancho y los botones bajan a su propia línea. */}
          <span className="min-w-0 flex-1 basis-56">
            La venta de {money(totalDe(venta))} {cuandoFue(venta)} no pudo subir: {venta.rechazo}
          </span>
          {confirmando === venta.token ? (
            <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
              <span className="text-tinta/70" role={noSePudo === venta.token ? "alert" : undefined}>
                {noSePudo === venta.token
                  ? "No se pudo anotar, así que sigue aquí. Revisa la conexión y vuelve a intentar."
                  : "¿Descartarla? No entra a la caja ni al stock. Queda anotada en Actividad."}
              </span>
              {/* «Cancelar» antes de la acción, como en el pie de una hoja (ADR-0358, ronda 11). */}
              <button
                type="button"
                disabled={descartando}
                onClick={() => {
                  setConfirmando(null);
                  setNoSePudo(null);
                }}
                className="btn-cayla btn-secundario h-7 px-2.5 text-xs leading-tight"
              >
                Cancelar
              </button>
              <Boton
                type="button"
                peso="peligro"
                cargando={descartando}
                textoCargando="Descartando…"
                onClick={() => void confirmarDescarte(venta.token)}
                className="h-7 px-2.5 text-xs leading-tight"
              >
                Sí, descartar
              </Boton>
            </span>
          ) : (
            <span className="ml-auto flex shrink-0 items-center gap-2">
              <button type="button" onClick={() => onReintentar(venta.token)} className="btn-cayla btn-secundario h-7 px-2.5 text-xs leading-tight">
                Reintentar
              </button>
              <button type="button" onClick={() => setConfirmando(venta.token)} className="btn-cayla btn-peligro h-7 px-2.5 text-xs leading-tight">
                Descartar
              </button>
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
