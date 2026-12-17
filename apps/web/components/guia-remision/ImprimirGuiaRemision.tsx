"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { BotonImprimir } from "@/components/ui/BotonImprimir";
import { Aviso } from "@/components/ui/Aviso";
import { imprimirAqui } from "@/components/impresion/imprimirEnEstaVentana";
import { GuiaImpresa } from "@/components/guia-remision/GuiaImpresa";
import { useTituloDeImpresion } from "@/lib/useTituloDeImpresion";
import type { Borrador } from "@/lib/guias-remision-borrador";
import type { QrDeGuia } from "@/lib/guia-impresa-reglas";

const sinSuscripcion = () => () => {};

/**
 * Imprimir la guía de remisión con el papel de CAYLA (Felipe 2026-12-17): se ve la hoja tal cual sale y se imprime o se guarda en PDF desde la
 * ventana de impresión, como la boleta A4. Mientras está a la vista, el documento se llama como la guía («Guia-de-remision-T003-2»), así el PDF
 * sale con ese nombre. La hoja de impresión (`#guia-remision-print`) va pegada a <body> con un portal: Ctrl+P también imprime la guía.
 */
export function ImprimirGuiaRemision({
  borrador,
  ruc,
  qr,
  hash,
  dePrueba,
  titulo,
  sede,
  volver,
}: {
  borrador: Borrador;
  ruc: string;
  qr: QrDeGuia | null;
  hash: string | null;
  dePrueba: boolean;
  /** El nombre del PDF: «Guia-de-remision-T003-2». */
  titulo: string;
  sede: string;
  volver: ReactNode;
}) {
  const montado = useSyncExternalStore(sinSuscripcion, () => true, () => false);
  useTituloDeImpresion(titulo);
  const papel = <GuiaImpresa borrador={borrador} ruc={ruc} qr={qr} hash={hash} dePrueba={dePrueba} />;

  return (
    <div className="space-y-6">
      <EncabezadoPagina
        sede={sede}
        titulo={`Guía ${borrador.numero}`}
        subtitulo="Imprímela o guárdala en PDF desde la ventana de impresión."
        volver={volver}
        acciones={
          <BotonImprimir peso="primario" onClick={() => imprimirAqui("hoja")} title="Para imprimirla o guardarla en PDF">
            Imprimir la guía
          </BotonImprimir>
        }
      />

      {qr && !qr.deSunat && (
        <Aviso tono="atencion" chico titulo="El QR abre la guía en Lucode">
          La constancia de SUNAT no trajo su código. Ante un control, basta el RUC, la serie y el número.
        </Aviso>
      )}

      {/* El papel mide 186 mm como el impreso: en una pantalla angosta se recorre de lado (centrado con `mx-auto`, no con `justify-center`,
          que lo cortaba por la izquierda). */}
      <section aria-label="Así sale" className="overflow-x-auto rounded-tarjeta border border-sand vd-placa p-4 sm:p-6">
        <div className="mx-auto w-fit shadow-[0_12px_32px_-20px_color-mix(in_srgb,var(--color-sombra)_45%,transparent)]">{papel}</div>
      </section>

      {montado &&
        createPortal(
          <div id="guia-remision-print" className="papel-fijo" aria-hidden>
            {papel}
          </div>,
          document.body,
        )}
    </div>
  );
}
