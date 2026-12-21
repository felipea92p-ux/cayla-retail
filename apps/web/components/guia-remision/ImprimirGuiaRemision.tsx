"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { BotonImprimir } from "@/components/ui/BotonImprimir";
import { Aviso } from "@/components/ui/Aviso";
import { ParDato, Pares } from "@/components/ui/ParDato";
import { TituloGrupo } from "@/components/ui/TituloSeccion";
import { imprimirAqui } from "@/components/impresion/imprimirEnEstaVentana";
import { GuiaImpresa } from "@/components/guia-remision/GuiaImpresa";
import { useTituloDeImpresion } from "@/lib/useTituloDeImpresion";
import type { Borrador } from "@/lib/guias-remision-borrador";
import type { QrDeGuia } from "@/lib/guia-impresa-reglas";

const sinSuscripcion = () => () => {};

/** Lo que la guía deja para el contador, ya con su dirección (el PDF de Lucode pasa por el servidor). */
export type EnlacesDeGuia = { xml: string | null; constancia: string | null; pdfLucode: string | null };

/**
 * Imprimir la guía de remisión con el papel de CAYLA (Felipe 2026-12-17): se ve la hoja tal cual sale y se imprime o se guarda en PDF desde la
 * ventana de impresión, como la boleta A4. Mientras está a la vista, el documento se llama como la guía («Guia-de-remision-T003-2»), así el PDF
 * sale con ese nombre. La hoja de impresión (`#guia-remision-print`) va pegada a <body> con un portal: Ctrl+P también imprime la guía.
 *
 * La vista previa es la hoja A4 ENTERA, achicada para que quepa en la pantalla de una vez, con lo que sirve al imprimir a su lado (Felipe
 * 2026-12-17: «se ocupa demasiado espacio para mostrar eso y se desperdicia mucho espacio»). Antes era la hoja a tamaño real dentro de un marco
 * ancho, con el aviso del QR en una franja de lado a lado: había que bajar para verla y sobraban los costados.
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
  enlaces,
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
  enlaces: EnlacesDeGuia;
}) {
  const montado = useSyncExternalStore(sinSuscripcion, () => true, () => false);
  useTituloDeImpresion(titulo);
  const papel = <GuiaImpresa borrador={borrador} ruc={ruc} qr={qr} hash={hash} dePrueba={dePrueba} />;
  const hayEnlaces = Boolean(enlaces.xml || enlaces.constancia || enlaces.pdfLucode);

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

      {/* La hoja a la izquierda, del alto de la pantalla; a su lado, lo que hace falta al imprimir. En el celular, uno debajo del otro. */}
      <div className="grid items-start gap-6 lg:grid-cols-[auto_minmax(18rem,1fr)]">
        <section aria-label="Así sale">
          <HojaAEscala>{papel}</HojaAEscala>
        </section>

        <aside className="space-y-4 lg:sticky lg:top-24">
          {qr && !qr.deSunat && (
            <Aviso tono="atencion" chico titulo="El QR abre la guía en Lucode">
              La constancia de SUNAT no trajo su código. Ante un control, basta el RUC, la serie y el número.
            </Aviso>
          )}
          <div className="vd-placa space-y-3 rounded-tarjeta p-5">
            <TituloGrupo>Al imprimir</TituloGrupo>
            {/* Lo que se elige en la ventana de impresión. «Márgenes» en «Ninguno» la pega a los bordes: la hoja ya trae los suyos. */}
            <Pares>
              <ParDato rotulo="Papel">A4</ParDato>
              <ParDato rotulo="Márgenes">Predeterminados</ParDato>
              <ParDato rotulo="El PDF se llama">{`${titulo}.pdf`}</ParDato>
            </Pares>
          </div>
          {hayEnlaces && (
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-sm text-secundario">
              <span>Para el contador:</span>
              {enlaces.xml && (
                <a href={enlaces.xml} target="_blank" rel="noreferrer" className="btn-enlace">
                  XML
                </a>
              )}
              {enlaces.constancia && (
                <a href={enlaces.constancia} target="_blank" rel="noreferrer" className="btn-enlace">
                  Constancia de SUNAT
                </a>
              )}
              {enlaces.pdfLucode && (
                <a href={enlaces.pdfLucode} download className="btn-enlace">
                  PDF de Lucode
                </a>
              )}
            </p>
          )}
        </aside>
      </div>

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

/** Lo que queda de la pantalla bajo la hoja, para que no toque el borde de abajo. */
const AIRE_ABAJO_PX = 24;
/** Más chica que esto ya no se distingue nada: en una pantalla baja, la hoja se recorre con el desplazamiento. */
const ALTO_MINIMO_PX = 520;
/** El ancho mínimo de la columna de al lado en escritorio (18 rem) más la separación (1,5 rem). */
const LADO_PX = 288 + 24;

/**
 * La hoja A4 a la escala que cabe: en escritorio, del alto que queda en la pantalla (la hoja entera de una vez) sin comerse la columna de al
 * lado; en el celular, del ancho. Nunca más grande que la real. Se mide la hoja tal cual (210 × 297 mm, o más si la guía es larga) y se achica
 * con `transform`, que no cambia cómo se imprime: lo impreso es la copia del portal.
 */
function HojaAEscala({ children }: { children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  const hoja = useRef<HTMLDivElement>(null);
  const [medida, setMedida] = useState<{ escala: number; ancho: number; alto: number } | null>(null);

  useLayoutEffect(() => {
    const c = caja.current;
    const h = hoja.current;
    // La fila entera (la grilla): en escritorio la hoja le deja su lugar a la columna de al lado.
    const fila = c?.parentElement?.parentElement;
    if (!c || !h || !fila) return;
    const medir = () => {
      const ancho = h.offsetWidth;
      const alto = h.offsetHeight;
      if (!ancho || !alto) return;
      const escritorio = window.matchMedia("(min-width: 1024px)").matches;
      const arriba = c.getBoundingClientRect().top + window.scrollY;
      const altoLibre = Math.max(ALTO_MINIMO_PX, window.innerHeight - arriba - AIRE_ABAJO_PX);
      const escala = escritorio ? Math.min(1, altoLibre / alto, (fila.clientWidth - LADO_PX) / ancho) : Math.min(1, fila.clientWidth / ancho);
      setMedida({ escala, ancho, alto });
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(h);
    observador.observe(fila);
    window.addEventListener("resize", medir);
    return () => {
      observador.disconnect();
      window.removeEventListener("resize", medir);
    };
  }, []);

  return (
    <div
      ref={caja}
      className="mx-auto overflow-hidden shadow-[0_12px_32px_-20px_color-mix(in_srgb,var(--color-sombra)_45%,transparent)]"
      // Antes de medir, el lugar de una hoja A4 parecida (lo de al lado no salta al medir) sin mostrarla: a tamaño real taparía la pantalla.
      style={
        medida ? { width: medida.ancho * medida.escala, height: medida.alto * medida.escala } : { width: "min(100%, 28rem)", aspectRatio: "210 / 297", visibility: "hidden" }
      }
    >
      <div ref={hoja} className="gri-hoja papel-fijo origin-top-left" style={{ transform: `scale(${medida?.escala ?? 1})` }}>
        {children}
      </div>
    </div>
  );
}
