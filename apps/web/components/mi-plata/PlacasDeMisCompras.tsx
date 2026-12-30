"use client";

import { ArrowRight, Check, Plus } from "lucide-react";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { Boton, BotonEnlace } from "@/components/ui/campos";
import type { CuentaOpcion } from "@/lib/fondos-reglas";
import { EVENTO_MANDAR, type MiPlata, type UltimaRondaVista } from "@/lib/mi-plata-reglas";
import type { EnvioMio } from "@/lib/mis-envios-reglas";
import { percheroDe, placaDeLaPlata, placaDeLoQueSigue, type ParteDeLaPlata, type PorSalir, type Voz } from "@/lib/mis-compras-portada-reglas";
import { AnotarGasto } from "./AnotarGasto";
import { AnotarPlata } from "./AnotarPlata";
import { EtiquetaBolsa } from "./EtiquetaBolsa";
import { ReabrirRonda } from "./ReabrirRonda";
import { BotonCerrarRonda } from "./TerminarDia";

// Las dos placas de Mis compras (ADR-0782, docs/maquetas/mis-compras-mesa-2026-12): cuánto le queda a quien compra y qué sigue en su ronda. Qué
// dicen y con qué cifras lo decide lib/mis-compras-portada-reglas.ts; aquí solo se dibujan. Las medidas: estilos/vidrio/mis-compras.css.

export function PlacaDeLaPlata({
  plata,
  voz,
  bancos,
  cuentasDevolver,
  onVer,
}: {
  plata: MiPlata;
  voz: Voz;
  bancos: CuentaOpcion[];
  cuentasDevolver: CuentaOpcion[];
  /** Tocar una parte de la cuenta deja en la lista solo eso. */
  onVer: (que: NonNullable<ParteDeLaPlata["filtra"]>) => void;
}) {
  const p = placaDeLaPlata(plata, voz);
  return (
    <section className="mcs-placa mcs-plata" aria-label={voz.tuya ? "Tu plata" : "Su plata"} data-guia="mi-plata.tienes">
      <div>
        <p className="mcs-ojo">{p.rotulo}</p>
        <p className="mcs-cifra" data-larga={p.larga || undefined}>
          <span>S/</span>
          <b>{p.entero}</b>
          <span>.{p.centavos}</span>
        </p>
      </div>
      {p.partes.length > 0 ? (
        <div className="mcs-cuenta">
          {p.uso !== null && <BarraAvance pct={p.uso} tono={p.uso >= 100 ? "ambar" : "verde"} etiqueta="Lo que ya se usó de la plata de la ronda" texto={`${p.uso} %`} title={`Ya se usó el ${p.uso} %`} />}
          <div className="mcs-partes">
            {p.partes.map((x) =>
              x.filtra === null ? (
                <div key={x.clave} className="mcs-parte">
                  <Parte p={x} />
                </div>
              ) : (
                <button key={x.clave} type="button" className="mcs-parte" onClick={() => onVer(x.filtra!)} title="Verlo en la lista">
                  <Parte p={x} />
                </button>
              ),
            )}
          </div>
        </div>
      ) : (
        p.deDonde && <p className="mcs-sub">{p.deDonde}</p>
      )}
      <div className="mcs-pie">
        <AnotarPlata puedeYaTenia={plata.puedeYaTenia} bancos={bancos} cuentas={cuentasDevolver} />
        {plata.ronda.abierta && <AnotarGasto />}
      </div>
      {p.nota && (
        <p className="mcs-nota" data-guia="mi-plata.revisando">
          {p.nota}
        </p>
      )}
    </section>
  );
}

function Parte({ p }: { p: ParteDeLaPlata }) {
  return (
    <>
      <span>{p.rotulo}</span>
      <b>{p.monto}</b>
    </>
  );
}

const PASOS = ["Abre", "Anota", "Manda", "Cierra"] as const;

/** El camino de la ronda. Mientras falta mandar se puede seguir anotando: los dos pasos van encendidos. */
function Pasos({ paso }: { paso: 0 | 1 | 2 | 3 }) {
  return (
    <ol className="mcs-pasos" aria-label="La ronda, paso a paso" data-guia="mi-plata.camino">
      {PASOS.map((t, i) => {
        const va = i === paso || (paso === 2 && i === 1);
        const hecho = i < paso && !va;
        return (
          <li key={t} data-va={va || undefined} aria-current={i === paso ? "step" : undefined}>
            {hecho && <Check aria-hidden />}
            {t}
            {hecho && <span className="sr-only"> (hecho)</span>}
          </li>
        );
      })}
    </ol>
  );
}

export function PlacaDeLoQueSigue({
  plata,
  bolsas,
  voz,
  ultima,
  envios,
  hoy,
  cuentasDevolver,
  onBolsa,
  onUltima,
}: {
  plata: MiPlata;
  bolsas: readonly PorSalir[];
  voz: Voz;
  ultima: UltimaRondaVista | null;
  /** Los envíos de la ronda abierta; `null` si no se pudieron leer. */
  envios: EnvioMio[] | null;
  hoy: string;
  cuentasDevolver: CuentaOpcion[];
  /** Tocar una etiqueta abre su compra. `false` si esa compra no está en la lista: entonces se abre lo de mandar. */
  onBolsa: (papelId: string, origen: HTMLElement) => boolean;
  onUltima: (origen: HTMLElement) => void;
}) {
  const s = placaDeLoQueSigue(plata, bolsas, voz, ultima);
  const { ver, mas } = percheroDe(bolsas);
  const mandar = () => window.dispatchEvent(new Event(EVENTO_MANDAR));
  return (
    <section className="mcs-placa mcs-sigue" aria-label="Lo que sigue" data-guia={s.accion === "ultima" ? "mi-plata.ultima" : "mi-plata.sigue"}>
      {s.paso !== null && <Pasos paso={s.paso} />}
      <div>
        <h2 className="mcs-titulo">{s.titulo}</h2>
        <p className="mcs-detalle">{s.detalle}</p>
      </div>
      {s.accion === "mandar" && (
        <ul className="mcs-perchero" aria-label="Lo que falta mandar">
          {ver.map((b) => (
            <li key={b.clave}>
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`${b.sticker ? `Sticker ${b.sticker}, ` : ""}${b.marca}, ${b.prendas} ${b.prendas === 1 ? "prenda" : "prendas"} a ${b.tienda}`}
                onClick={(e) => {
                  if (!onBolsa(b.papelId, e.currentTarget)) mandar();
                }}
              >
                <EtiquetaBolsa sigla={b.sigla} sticker={b.sticker} prendas={b.prendas} marca={b.marca} />
              </button>
            </li>
          ))}
          {mas > 0 && <li className="mcs-mas">y {mas} más</li>}
        </ul>
      )}
      {s.accion !== null && (
        <div className="mcs-pie">
          {s.accion === "mandar" && (
            <Boton type="button" onClick={mandar} aria-haspopup="dialog" data-guia="mi-plata.mandar">
              <Avanza>{s.boton}</Avanza>
            </Boton>
          )}
          {s.accion === "anotar" && (
            <BotonEnlace href="/compras/mi-plata/bolsa">
              <span className="inline-flex items-center gap-2">
                <Plus aria-hidden className="h-4 w-4" />
                {s.boton}
              </span>
            </BotonEnlace>
          )}
          {s.accion === "cerrar" && <BotonCerrarRonda plata={plata} envios={envios} hoy={hoy} cuentasDevolver={cuentasDevolver} texto={<Avanza>{s.boton}</Avanza>} />}
          {s.accion === "ultima" && (
            <>
              <Boton type="button" onClick={(e) => onUltima(e.currentTarget)} aria-haspopup="dialog" data-guia="mi-plata.ultima-detalle">
                {s.boton}
              </Boton>
              {s.reabrir && <ReabrirRonda ultimaCerrada={plata.ronda.ultimaCerrada} />}
            </>
          )}
          {s.avance && <span className="mcs-sub">{s.avance}</span>}
        </div>
      )}
    </section>
  );
}

function Avanza({ children }: { children: string | null }) {
  return (
    <span className="inline-flex items-center gap-2">
      {children}
      <ArrowRight aria-hidden className="h-4 w-4" />
    </span>
  );
}
