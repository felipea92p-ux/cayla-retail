"use client";

import { ArrowRight, Check } from "lucide-react";
import { seCierraJunto, textoAparte } from "@/lib/cerrar-juntos-reglas";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { Boton, BotonEnlace } from "@/components/ui/campos";
import { enviosPorCerrar, envioQueSigue, parteEnStock, sinNadaContado, textoAvance, titularDeLoQueSigue, type FilaDeEnvio } from "@/lib/envios-de-la-sede-reglas";
import { diaLima } from "@/lib/fechas-lima";
import { diaLargo } from "@/lib/ingresos-reglas";
import { PercheroDeFotos } from "./FotosDeEnvio";

// Lo que toca hacer, antes que la lista (ADR-0781, maqueta docs/maquetas/recibir-tres-toques-2026-12): «Sigue aquí», el envío que quedó a medias con
// lo que le falta en foto, y los que ya están completos y solo falta cerrar. El 2026-12-29 una tienda tenía 18 envíos abiertos y 13 no necesitaban
// más que cerrarse: en una lista de 18 filas iguales no se veía. Una placa sin nada que decir no sale: lo normal no se escribe.
// Estilos: app/estilos/vidrio/recibir-portada.css.

const n = (x: number) => x.toLocaleString("es-PE");

/** Cuántas fotos entran en «Sigue aquí» (72 px) y en los completos (54 px). */
const FOTOS_DE_LO_QUE_SIGUE = 8;
const FOTOS_DE_COMPLETOS = 6;

function SigueAqui({ envio, hoy }: { envio: FilaDeEnvio; hoy: string }) {
  const dia = diaLima(envio.instante);
  const parte = parteEnStock(envio);
  const cuando = dia ? `envío del ${diaLargo(dia, hoy)}` : (envio.numero ?? "");
  const resumen = envio.estado === "por_terminar" ? textoAvance(envio) : sinNadaContado(envio) ? null : `${n(envio.enStock)} de ${n(envio.enStock + envio.faltan)} en el stock`;
  const fotos = envio.prendas.slice(0, FOTOS_DE_LO_QUE_SIGUE);
  return (
    <section aria-labelledby="recibir-sigue" data-guia="recibir.sigue" className="rp-placa">
      <div>
        <p className="rp-ojo">Sigue aquí</p>
        <h2 id="recibir-sigue" className="rp-titulo">
          {titularDeLoQueSigue(envio)}
        </h2>
      </div>
      <PercheroDeFotos prendas={fotos} ancho={72} mas={envio.modelos - fotos.filter((p) => p.id).length} />
      {parte !== null && <BarraAvance pct={parte * 100} color="var(--color-avance-medio)" decorativa />}
      <div className="rp-pie">
        <BotonEnlace href={envio.href!} peso="primario" aria-label={`${envio.estado === "por_terminar" ? "Terminar" : "Seguir contando"} ${envio.numero ?? "el envío"}`}>
          {envio.estado === "por_terminar" ? "Terminar" : "Seguir contando"}
          <ArrowRight aria-hidden className="h-4 w-4" />
        </BotonEnlace>
        <p className="rp-sub">{[resumen, cuando].filter(Boolean).join(", ")}</p>
      </div>
    </section>
  );
}

function PorCerrar({ envios, onCerrar }: { envios: readonly FilaDeEnvio[]; onCerrar: () => void }) {
  const uno = envios.length === 1;
  const juntos = envios.filter(seCierraJunto).length;
  // Una prenda de cada envío: son las cajas que se reconocen, no trece fotos de la misma.
  const una = envios.flatMap((f) => f.prendas.slice(0, 1)).slice(0, FOTOS_DE_COMPLETOS);
  return (
    <section aria-labelledby="recibir-por-cerrar" data-guia="recibir.por-cerrar" className="rp-placa">
      <h2 id="recibir-por-cerrar" className="rp-cierra">
        <b>{n(envios.length)}</b>
        <span>
          {uno ? "envío ya está completo." : "envíos ya están completos."}
          <br />
          {uno ? "Solo falta cerrarlo." : "Solo falta cerrarlos."}
        </span>
      </h2>
      <PercheroDeFotos prendas={una} ancho={54} hechas mas={envios.length - una.length} />
      <div className="rp-pie">
        <Boton type="button" onClick={onCerrar}>
          <span className="flex items-center gap-1.5">
            <Check aria-hidden className="h-4 w-4" />
            {juntos === 0 ? "Ver qué falta" : uno ? "Cerrarlo" : juntos === envios.length ? `Cerrar los ${n(juntos)}` : `Cerrar ${n(juntos)}`}
          </span>
        </Boton>
        <p className="rp-sub">{textoAparte(envios) ?? `${n(envios.reduce((a, f) => a + f.enStock, 0))} prendas en el stock`}</p>
      </div>
    </section>
  );
}

export function PlacasDeRecibir({ filas, hoy, onCerrar }: { filas: readonly FilaDeEnvio[]; hoy: string; onCerrar: () => void }) {
  const sigue = envioQueSigue(filas);
  const porCerrar = enviosPorCerrar(filas);
  if (!sigue && porCerrar.length === 0) return null;
  return (
    <div className="rp-dos" data-dos={(sigue && porCerrar.length > 0) || undefined}>
      {sigue && <SigueAqui envio={sigue} hoy={hoy} />}
      {porCerrar.length > 0 && <PorCerrar envios={porCerrar} onCerrar={onCerrar} />}
    </div>
  );
}
