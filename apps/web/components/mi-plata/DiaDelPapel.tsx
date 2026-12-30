"use client";

import { useEffect, useId, useRef } from "react";
import { CampoGuiado } from "@/components/guia-de-foco/CampoGuiado";
import type { GuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { CampoFecha } from "@/components/ui/CampoFecha";
import { diaMes, hoyLima } from "@/lib/fechas-lima";
import { limitesDelPapel, problemaFechaDelPapel, textoCompradoEl, textoCompradoHoy, type FechaDelPapel } from "@/lib/fecha-del-papel-reglas";

// El día de la compra al anotarla (20261215000000): la usan «Anotar una compra» (bolsa) y «Compré ropa». Casi siempre es hoy, así que a la
// vista queda una sola línea; el campo se abre solo si fue otro día. Con esa fecha quedan la compra y su pago. Al corregir una compra por bolsa
// (ADR-0782), la línea dice el día que ya tiene (`guardado`).

export function DiaDelPapel({
  guia,
  fecha,
  onFecha,
  guardado,
  disabled,
}: {
  guia: GuiaCampos;
  /** `null` = hoy; `""` = va a elegir otro día y todavía no lo escribió. */
  fecha: FechaDelPapel;
  onFecha: (fecha: FechaDelPapel) => void;
  /** Al corregir: el día que la compra ya tiene. Es la línea quieta, en vez de «hoy». */
  guardado?: string;
  disabled?: boolean;
}) {
  const hoy = hoyLima();
  const id = useId();
  const quieta = guardado === undefined ? fecha === null : fecha === guardado;
  // Al tocar «Cambiar el día», el botón desaparece: el cursor pasa a la fecha.
  const abrir = useRef(false);
  useEffect(() => {
    if (!abrir.current || quieta) return;
    abrir.current = false;
    document.getElementById(id)?.focus();
  }, [quieta, id]);

  return (
    // El rótulo lo pone la guía, como en los demás campos de estas dos pantallas; con «hoy» no hace falta ninguno.
    <CampoGuiado id="fecha" guia={guia} titulo={quieta ? undefined : "¿Qué día compraste?"} className="self-stretch!">
      <div data-guia="compra.fecha">
        {quieta ? (
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-secundario">
            {guardado === undefined ? textoCompradoHoy(hoy) : textoCompradoEl(guardado, hoy)}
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
              valor={fecha ?? ""}
              onValor={onFecha}
              {...limitesDelPapel(hoy)}
              motivoMax="No puede ser un día que todavía no llega."
              motivoMin="Ese día es de hace más de un año."
              // Con un día que no sirve, el pie se calla: si no, taparía el porqué que dice el propio campo.
              pie={problemaFechaDelPapel(fecha, hoy) ? undefined : "Compra y pago quedan con ese día."}
              // Lo escrito a medias se queda y se dice: con ese día quedan los libros.
              estricto
              required
              disabled={disabled}
            />
            <button type="button" className="btn-cayla btn-enlace min-h-7 self-start max-sm:min-h-11 pointer-coarse:min-h-11" disabled={disabled} onClick={() => onFecha(guardado ?? null)}>
              {guardado === undefined || guardado === hoy ? "Compré hoy" : `Dejar el ${diaMes(guardado)}`}
            </button>
          </div>
        )}
      </div>
    </CampoGuiado>
  );
}
