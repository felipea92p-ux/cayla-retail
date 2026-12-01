"use client";

import { ArrowRight, Check, Truck } from "lucide-react";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { Boton } from "@/components/ui/campos";
import type { CuentaOpcion } from "@/lib/fondos-reglas";
import { EVENTO_MANDAR, PASOS_CORTOS_DE_LA_RONDA, loQueSigue, type MiPlata } from "@/lib/mi-plata-reglas";
import { avanceDeEnvios, type EnvioMio } from "@/lib/mis-envios-reglas";
import { BotonCerrarRonda } from "./TerminarDia";

// «Lo que sigue» (maqueta docs/maquetas/mis-compras-compacto-2026-11/, Felipe 2026-11-30: «más compacto, más entendible»): el camino de la
// ronda, «Para mandar» y «Cerrar la ronda» vivían en tres lugares de la pantalla —arriba, a la derecha de la lista y al pie—; aquí son UNA
// tarjeta: los cuatro pasos en rayitas, lo que toca ahora dicho en una frase y su botón. Mandar abre la hoja «Mandar a la tienda»
// (`MandarATienda`, montada en la pantalla) con `EVENTO_MANDAR`, como antes desde «Para mandar»; «Cerrar mi ronda» abre su hoja, que es la que
// dice «Antes, manda». La frase sale de `loQueSigue`: aquí no se decide nada.

export function LoQueSigue({
  plata,
  envios,
  hoy,
  cuentasDevolver,
}: {
  plata: Pick<MiPlata, "tiene" | "hoy" | "ronda" | "porMandar">;
  /** Los envíos de la ronda abierta; `null` si «Mis envíos» no se pudo leer. */
  envios: EnvioMio[] | null;
  hoy: string;
  cuentasDevolver: CuentaOpcion[];
}) {
  const s = loQueSigue(plata);
  if (!s) return null;
  const avance = s.paso === 2 ? avanceDeEnvios(plata.porMandar.filter((t) => t.unidades > 0), envios ?? []) : null;
  return (
    <section aria-label="Lo que sigue en tu ronda" data-guia="mi-plata.sigue" className="card-cayla flex min-w-0 flex-col gap-3.5 p-4 lg:p-5">
      <ol aria-label="Tu ronda, paso a paso" data-guia="mi-plata.camino" className="grid grid-cols-4 gap-2">
        {PASOS_CORTOS_DE_LA_RONDA.map((p, i) => {
          const hecho = i < s.paso;
          const enCurso = i === s.paso;
          return (
            <li
              key={p}
              aria-current={enCurso ? "step" : undefined}
              className={`flex min-w-0 flex-col gap-1.5 text-detalle leading-tight ${hecho ? "text-verde" : enCurso ? "font-semibold text-tinta" : "text-tenue"}`}
            >
              <span /* beige-fijo: pista del avance, la escala del dato */ aria-hidden className={`block h-1 w-full rounded-full ${hecho ? "bg-verde" : enCurso ? "bg-tinta" : "bg-sand"}`} />
              <span className="inline-flex items-center gap-1">
                {hecho && <Check className="h-3 w-3 shrink-0" aria-hidden />}
                {p}
                {hecho && <span className="sr-only"> (hecho)</span>}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="min-w-0">
        <p className="label-cayla text-xs text-tenue">Lo que sigue</p>
        <h2 className="mt-1 text-balance font-serif text-[1.75rem] leading-tight text-tinta">{s.titulo}</h2>
        {s.de && <p className="mt-1 text-sm text-secundario">{s.de}</p>}
      </div>
      {avance && (
        <div className="flex flex-col gap-1.5">
          <BarraAvance pct={avance.pct} etiqueta="Prendas de la ronda que ya mandaste" texto={avance.texto} />
          <p className="text-detalle tabular-nums text-secundario">{avance.texto}</p>
        </div>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-2.5">
        {s.mandar && (
          <Boton peso="primario" className="max-lg:w-full" data-guia="mi-plata.mandar" onClick={() => window.dispatchEvent(new Event(EVENTO_MANDAR))}>
            <span className="inline-flex items-center gap-2">
              <Truck className="h-4 w-4" aria-hidden />
              {s.mandar}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </span>
          </Boton>
        )}
        {/* Mientras falte mandar no se puede cerrar: el botón espera a que todo esté mandado (prueba ciega 2026-11-30: «¿puedo cerrar sin
            mandar?»). Antes se veía y la hoja que abría decía «Antes, manda». */}
        {s.paso !== 2 && (
        <BotonCerrarRonda
          plata={plata}
          envios={envios}
          hoy={hoy}
          cuentasDevolver={cuentasDevolver}
          peso={s.paso === 3 ? "primario" : "fantasma"}
          className="max-lg:w-full"
        />
        )}
      </div>
    </section>
  );
}
