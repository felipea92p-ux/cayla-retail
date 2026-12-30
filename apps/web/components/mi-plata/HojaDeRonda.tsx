"use client";

import type { RefObject } from "react";
import { Flag } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { Modal } from "@/components/ui/Modal";
import { Boton } from "@/components/ui/campos";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { Vacio } from "@/components/ui/Vacio";
import { diaMes } from "@/lib/fechas-lima";
import type { EntradaHistorial, MovimientoCompradora } from "@/lib/mi-plata-reglas";
import { ESTADO_ENVIO, detalleDeEnvio, resumenDeEnvios, type EnvioMio } from "@/lib/mis-envios-reglas";
import { ICONO_MOVIMIENTO } from "./iconos";

// La hoja de una ronda cerrada: lo que compró y gastó en ella, lo que salió de su plata, cómo cerró y sus envíos con su código. La abren su fila en
// «Rondas anteriores» y el botón de la última ronda (Felipe 2026-10-23: «que se cargue un modal», no que se despliegue en la lista). Solo se lee.

export function HojaDeRonda({
  e,
  envios,
  hoy,
  onClose,
  onVerEnvios,
  volverA,
}: {
  e: Extract<EntradaHistorial, { tipo: "ronda" }>;
  envios: EnvioMio[];
  hoy?: string;
  onClose: () => void;
  /** Lleva a sus envíos en la lista, donde se abren con copiar y compartir: aquí serían una hoja sobre otra. */
  onVerEnvios?: () => void;
  volverA?: RefObject<HTMLElement | null>;
}) {
  const resumen = resumenDeEnvios(envios, hoy);
  return (
    <Modal titulo={e.titulo} subtitulo={e.detalle} onClose={onClose} variante="hoja" tamano="mediana" conCerrar alCerrarEnfocar={volverA}>
      <div className="space-y-4">
        {e.movimientos.length > 0 ? (
          <ul className="divide-y divide-sand">
            {e.movimientos.map((m) => (
              <FilaDeMovimiento key={m.clave} m={m} />
            ))}
          </ul>
        ) : (
          <Vacio icono={<Flag aria-hidden />} titulo="Nada anotado" tamano="chico">
            En esta ronda no anotaste compras ni gastos.
          </Vacio>
        )}
        <p className="flex items-baseline justify-between gap-3 border-t border-sand pt-3 text-sm">
          <span className="text-secundario">Salió de tu plata</span>
          <span className="font-serif text-2xl tabular-nums text-tinta">{e.monto}</span>
        </p>
        {e.cierre && <p className="nota-cayla text-sm">{e.cierre}</p>}
        {envios.length > 0 && (
          <div className="space-y-1">
            <TituloSeccion nivel={3} cuenta={envios.length} accion={resumen.chip ? <Chip tono={resumen.chip.tono}>{resumen.chip.texto}</Chip> : undefined}>
              Envíos de esta ronda
            </TituloSeccion>
            <ul className="divide-y divide-sand">
              {envios.map((x) => (
                <li key={x.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-tinta">{x.destino}</span>
                    <span className="block text-detalle tabular-nums text-secundario">
                      {x.numero}, {detalleDeEnvio(x, hoy)}
                    </span>
                  </span>
                  <Chip tono={ESTADO_ENVIO[x.estado].tono}>{ESTADO_ENVIO[x.estado].texto}</Chip>
                </li>
              ))}
            </ul>
            {onVerEnvios && (
              <Boton type="button" peso="discreto" onClick={onVerEnvios}>
                Abrirlos en Mis envíos
              </Boton>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

function FilaDeMovimiento({ m }: { m: MovimientoCompradora }) {
  const Icono = ICONO_MOVIMIENTO[m.icono];
  return (
    <li className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-2.5 py-2.5">
      <span className="grid h-9 w-9 place-items-center rounded-full vd-lente text-tinta">
        <Icono className="h-4 w-4" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="line-clamp-2 block text-sm font-medium text-tinta">{m.titulo}</span>
        <span className="line-clamp-2 block text-detalle text-secundario">{[m.fecha ? diaMes(m.fecha) : null, m.detalle].filter(Boolean).join(", ")}</span>
      </span>
      <span className="flex flex-col items-end gap-1">
        <span className={`whitespace-nowrap text-sm tabular-nums ${m.entra ? "text-verde" : "text-tinta"}`}>
          {m.entra ? "+" : "−"} {m.monto}
        </span>
        {m.estado.pendiente && (
          <Chip tono="pizarra" title={m.estado.detalle}>
            {m.estado.texto}
          </Chip>
        )}
      </span>
    </li>
  );
}
