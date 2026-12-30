"use client";

import type { RefObject } from "react";
import { Flag } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import { Modal } from "@/components/ui/Modal";
import { Boton } from "@/components/ui/campos";
import { Vacio } from "@/components/ui/Vacio";
import { nombreCortoTienda } from "@/lib/compra-rapida-reglas";
import { siglaTienda, type EntradaHistorial } from "@/lib/mi-plata-reglas";
import { cuandoFue, deLaRonda } from "@/lib/mis-compras-hojas-reglas";
import type { FilaDeRonda } from "@/lib/mis-compras-lista-reglas";
import { ESTADO_ENVIO, type EnvioMio } from "@/lib/mis-envios-reglas";
import { EtiquetaDeEnvio } from "./EtiquetaBolsa";
import { ICONO_MOVIMIENTO } from "./iconos";

// Una ronda cerrada (ADR-0782, parte 4): lo que compró y gastó, cómo cerró, sus envíos con su código y todo lo que anotó. La abren su fila en «Rondas
// anteriores» y el botón de la última ronda. Solo se lee.

export function HojaDeRonda({
  e,
  fila,
  envios,
  hoy,
  onClose,
  onVerEnvios,
  volverA,
}: {
  e: Extract<EntradaHistorial, { tipo: "ronda" }>;
  /** Su fila en la lista: los días dichos, el código, cuántas prendas y cómo cerró. */
  fila: Extract<FilaDeRonda, { tipo: "ronda" }> | undefined;
  envios: EnvioMio[];
  hoy: string;
  onClose: () => void;
  /** Lleva a sus envíos en la lista, donde se abren con copiar y compartir: aquí serían una hoja sobre otra. */
  onVerEnvios?: () => void;
  volverA?: RefObject<HTMLElement | null>;
}) {
  const d = deLaRonda(e);
  return (
    <Modal
      titulo={fila?.titulo ?? e.titulo}
      subtitulo={<span className="block max-sm:pr-8">{fila ? [fila.codigo, fila.prendas ? `${fila.compras} y ${fila.prendas}` : fila.compras].filter(Boolean).join(", ") : e.detalle}</span>}
      onClose={onClose}
      variante="hoja"
      tamano="ancha"
      conCerrar
      alCerrarEnfocar={volverA}
    >
      <div className="mch">
        <dl className="mch-cuaderno">
          {d.renglones.map((r) => (
            <div key={r.clave}>
              <dt>
                {r.rotulo}
                {r.detalle && <small>{r.detalle}</small>}
              </dt>
              <dd>{r.monto}</dd>
            </div>
          ))}
          <div>
            <dt>Salió de la plata</dt>
            <dd>{e.monto}</dd>
          </div>
        </dl>
        {(fila || e.cierre) && (
          <p className="mch-suelto">
            <span className="text-base text-tinta">{fila ? `${fila.cierre}.` : e.cierre}</span>
            {fila?.enRevision && (
              <Chip tono="ambar" versalitas={false}>
                Compras la revisa
              </Chip>
            )}
          </p>
        )}
        {envios.length > 0 && (
          <section>
            <h3 className="mch-t">Envíos</h3>
            <ul className="mch-filas">
              {envios.map((x) => (
                <li key={x.id}>
                  <EtiquetaDeEnvio sigla={siglaTienda(x.destino)} prendas={x.prendas} />
                  <span className="mch-que">
                    <b>{nombreCortoTienda(x.destino)}</b>
                    <span>{x.numero}</span>
                  </span>
                  <Chip tono={ESTADO_ENVIO[x.estado].tono} versalitas={false}>
                    {ESTADO_ENVIO[x.estado].texto}
                  </Chip>
                </li>
              ))}
            </ul>
            {onVerEnvios && (
              <Boton type="button" peso="discreto" onClick={onVerEnvios}>
                Abrirlos en la lista
              </Boton>
            )}
          </section>
        )}
        {e.movimientos.length > 0 ? (
          <section>
            <h3 className="mch-t">Lo anotado</h3>
            <ul className="mch-filas">
              {e.movimientos.map((m) => {
                const Icono = ICONO_MOVIMIENTO[m.icono];
                return (
                  <li key={m.clave}>
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full vd-lente text-tinta">
                      <Icono className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="mch-que">
                      <b>{m.titulo}</b>
                      <span>{cuandoFue(m.creadoEn, hoy)}</span>
                    </span>
                    {m.estado.pendiente && (
                      <span className="mch-sello">
                        <Chip tono="pizarra" versalitas={false} title={m.estado.detalle}>
                          {m.estado.texto}
                        </Chip>
                      </span>
                    )}
                    <strong>
                      {m.entra ? "+" : "−"}
                      {m.monto}
                    </strong>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : (
          <Vacio icono={<Flag aria-hidden />} tamano="chico">
            En esta ronda no hay compras ni gastos.
          </Vacio>
        )}
      </div>
    </Modal>
  );
}
