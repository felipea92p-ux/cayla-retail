"use client";

import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { TrasladoMiniaturas } from "@/components/TrasladoMiniaturas";
import { LetrasQueGiran } from "@/components/traslados-pases/LetrasQueGiran";
import { LineaViaje } from "@/components/traslados-pases/LineaViaje";
import { SelloPase, glifoDeTono } from "@/components/traslados-pases/SelloPase";
import { QrDeLaGuia } from "@/components/traslados-guia/QrDeLaGuia";
import { Chip } from "@/components/ui/Chip";
import { AYUDA_CAJA_DE_FALLA, type VistaPase } from "@/lib/traslados-pases-reglas";

/** El sello de goma que cae sobre el pase (RECIBIDA, CON NOTA, ANULADA…). `cae`: recién puesto, con su animación. */
export type SelloPuesto = { texto: string; tono: VistaPase["tono"]; fecha: string; cae?: boolean };

// El frente del pase (ADR-0355): de qué sede a cuál en grande, el camión, tres datos, quién envía y UN botón (`accion`).
/** Bajo el código, el nombre entero de la sede; si el código ya ES el nombre (el Taller), no se repite. Un espacio duro
 *  conserva el alto de la línea para que los dos lados queden alineados. */
function subtituloDeSede(nombre: string, codigo: string, soy: boolean): string {
  const repetido = nombre.trim().toLowerCase() === codigo.trim().toLowerCase();
  if (repetido) return soy ? "tú" : "\u00a0";
  return soy ? `${nombre} · tú` : nombre;
}

/** El vidrio del pase (ADR-0596, Felipe 2026-11-02) recorta los huecos de la perforación con una máscara: esta es su altura. Se mide de
 *  nuevo cada vez que el pase cambia de alto (los datos, la letra que carga, el ancho), porque lo de arriba empuja la perforación. */
function useAlturaDeLaPerforacion() {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const pase = ref.current;
    const perfo = pase?.querySelector<HTMLElement>(":scope > .tp-perfo");
    if (!pase || !perfo) return;
    const medir = () => pase.style.setProperty("--tp-perfo-y", `${perfo.offsetTop + perfo.offsetHeight / 2}px`);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(pase);
    return () => observador.disconnect();
  }, []);
  return ref;
}

export function PaseFrente({ vista, accion, sello }: { vista: VistaPase; accion: ReactNode; sello?: SelloPuesto | null }) {
  const estampa = sello === undefined ? vista.sello : sello;
  const ref = useAlturaDeLaPerforacion();
  return (
    <article ref={ref} data-guia="pase.frente" className="tp-pase" data-tp-tono={vista.tono} data-clase={vista.clase} aria-label={`${vista.rotulo}${vista.falla ? ", falla" : ""}: ${vista.nombre}`}>
      <header className="tp-banda">
        <SelloPase glifo={glifoDeTono(vista.tono)} tono={vista.tono} />
        <span className="tp-banda-nombre">{vista.nombre}</span>
        {/* La caja marcada «Falla» (ADR-0734, 3c): contorno de tinta y no ámbar, porque la franja ya es ámbar cuando la caja se atrasa. */}
        {vista.falla && (
          <Chip tono="tinta" title={AYUDA_CAJA_DE_FALLA}>
            Falla
          </Chip>
        )}
        <span className="tp-banda-num">{vista.rotulo}</span>
      </header>
      {/* Cuántas letras suman las dos sedes: con nombres largos («Taller» y «Trujillo») la letra se achica para que la línea y su camión
          quepan entre los dos y no se monten sobre el texto (Felipe 2026-12-16). */}
      <div
        data-guia="pase.ruta"
        className="tp-ruta"
        style={{ "--tp-letras": Math.max(6, vista.codigoOrigen.length + vista.codigoDestino.length) } as CSSProperties}
      >
        <div>
          <b className="tp-cod" data-largo={vista.codigoOrigen.length > 3 ? "" : undefined}>
            <LetrasQueGiran texto={vista.codigoOrigen} />
          </b>
          <span className="tp-sede">{subtituloDeSede(vista.sedeOrigen, vista.codigoOrigen, vista.soyOrigen)}</span>
        </div>
        <LineaViaje progreso={vista.progreso} conCamion={vista.conCamion} tarde={vista.tarde} />
        <div className="tp-der">
          <b className="tp-cod" data-largo={vista.codigoDestino.length > 3 ? "" : undefined}>
            <LetrasQueGiran texto={vista.codigoDestino} demora={140} />
          </b>
          <span className="tp-sede">{subtituloDeSede(vista.sedeDestino, vista.codigoDestino, vista.soyDestino)}</span>
        </div>
      </div>
      <dl data-guia="pase.campos" className="tp-campos">
        {vista.campos.map((c) => (
          <div key={c.etiqueta} data-tarde={c.tarde ? "" : undefined}>
            <dt>
              <small>{c.etiqueta}</small>
            </dt>
            <dd>
              <b>{c.valor}</b>
              {c.detalle && <em>{c.detalle}</em>}
            </dd>
          </div>
        ))}
      </dl>
      <div className="tp-perfo" aria-hidden>
        <i />
        <i />
      </div>
      <div data-guia="pase.pie" className="tp-pie">
        <div>
          <TrasladoMiniaturas fotos={vista.fotos} colores={vista.colores} />
          {vista.enviaNombre && (
            <div className="tp-envia">
              <i aria-hidden>{vista.enviaNombre.charAt(0)}</i>Envía {vista.enviaNombre}
            </div>
          )}
        </div>
        {/* La guía de la caja (ADR-0242 D-3): solo quien la envió, mientras viaja (`llevaGuia`). */}
        {vista.conGuia && <QrDeLaGuia id={vista.id} numero={vista.numero} />}
      </div>
      {accion}
      {estampa && (
        <div className="tp-estampa" data-tp-tono={estampa.tono} data-cae={"cae" in estampa && estampa.cae ? "" : undefined} role="img" aria-label={`Sello: ${estampa.texto}`}>
          {estampa.texto}
          {estampa.fecha && <small>{estampa.fecha}</small>}
        </div>
      )}
    </article>
  );
}
