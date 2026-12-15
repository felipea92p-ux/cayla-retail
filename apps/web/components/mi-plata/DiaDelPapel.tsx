"use client";

import { useEffect, useId, useRef } from "react";
import { CampoGuiado } from "@/components/guia-de-foco/CampoGuiado";
import type { GuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { CampoFecha } from "@/components/ui/CampoFecha";
import { hoyLima } from "@/lib/fechas-lima";
import { limitesDelPapel, problemaFechaDelPapel, textoCompradoHoy, type FechaDelPapel } from "@/lib/fecha-del-papel-reglas";

// El día de la compra al anotarla (20261215000000): la usan «Anotar una compra» (bolsa) y «Compré ropa». Casi siempre es hoy, así que a la
// vista queda una sola línea; el campo se abre solo si fue otro día. Con esa fecha quedan la compra y su pago, y después no se cambia.

export function DiaDelPapel({
  guia,
  fecha,
  onFecha,
  disabled,
}: {
  guia: GuiaCampos;
  /** `null` = hoy; `""` = va a elegir otro día y todavía no lo escribió. */
  fecha: FechaDelPapel;
  onFecha: (fecha: FechaDelPapel) => void;
  disabled?: boolean;
}) {
  const hoy = hoyLima();
  const id = useId();
  // Al tocar «Cambiar el día», el botón desaparece: el cursor pasa a la fecha.
  const abrir = useRef(false);
  useEffect(() => {
    if (!abrir.current || fecha === null) return;
    abrir.current = false;
    document.getElementById(id)?.focus();
  }, [fecha, id]);

  return (
    // El rótulo lo pone la guía, como en los demás campos de estas dos pantallas; con «hoy» no hace falta ninguno.
    <CampoGuiado id="fecha" guia={guia} titulo={fecha === null ? undefined : "¿Qué día compraste?"} className="self-stretch!">
      <div data-guia="compra.fecha">
        {fecha === null ? (
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-secundario">
            {textoCompradoHoy(hoy)}
            <button
              type="button"
              className="btn-cayla btn-enlace min-h-7 max-sm:min-h-11 pointer-coarse:min-h-11"
              disabled={disabled}
              onClick={() => {
                // Se abre vacía: con la de hoy puesta, lo tecleado se perdía y se podía guardar «hoy» sin querer.
                abrir.current = true;
                onFecha("");
              }}
            >
              Cambiar el día
            </button>
          </p>
        ) : (
          <div className="flex flex-col gap-1">
            <CampoFecha
              id={id}
              etiqueta="¿Qué día compraste?"
              caja
              valor={fecha}
              onValor={onFecha}
              {...limitesDelPapel(hoy)}
              motivoMax="No puede ser un día que todavía no llega."
              motivoMin="Ese día es de hace más de un año."
              // Con un día que no sirve, el pie se calla: si no, taparía el porqué que dice el propio campo.
              pie={problemaFechaDelPapel(fecha, hoy) ? undefined : "Compra y pago quedan con ese día."}
              // Lo escrito a medias se queda y se dice: este día no se puede corregir después de guardar.
              estricto
              required
              disabled={disabled}
            />
            <button type="button" className="btn-cayla btn-enlace min-h-7 self-start max-sm:min-h-11 pointer-coarse:min-h-11" disabled={disabled} onClick={() => onFecha(null)}>
              Compré hoy
            </button>
          </div>
        )}
      </div>
    </CampoGuiado>
  );
}
