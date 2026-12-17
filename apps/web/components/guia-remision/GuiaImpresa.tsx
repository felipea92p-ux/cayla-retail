"use client";

import { QRCodeSVG } from "qrcode.react";
import { LogoCayla } from "@/components/ui/LogoCayla";
import { EMISOR } from "@/lib/emisor";
import type { Borrador, FilaDelBorrador } from "@/lib/guias-remision-borrador";
import type { QrDeGuia } from "@/lib/guia-impresa-reglas";

// La guía de remisión impresa por el ERP (Felipe 2026-12-17: «un PDF más elaborado como se hace con las boletas, manteniendo todos los datos
// relevantes y sobre todo el QR»): la hoja A4 con la marca de CAYLA, como `BoletaA4`, que se imprime o se guarda en PDF desde el navegador.
// Lo que dice sale de la guía tal como se guardó al emitirse (`entradaDelPapel` → `armarBorrador`, lo mismo que el borrador de la hoja), y el
// QR es el de SUNAT, sacado de su constancia (`qrDeLaConstancia`); si la constancia no lo trae, el enlace a la guía en Lucode, y lo dice.
// Es papel (`.papel-fijo`, `app/estilos/guia-remision-impresa.css`): no cambia con el modo oscuro.

function Filas({ filas, angosto = false }: { filas: FilaDelBorrador[]; angosto?: boolean }) {
  return (
    <dl className={`gri-filas${angosto ? " gri-angosto" : ""}`}>
      {filas.map((f) => (
        <div key={f.rotulo}>
          <dt>{f.rotulo}</dt>
          <dd>{f.valor}</dd>
        </div>
      ))}
    </dl>
  );
}

function Celdas({ filas }: { filas: FilaDelBorrador[] }) {
  return (
    <dl className="gri-celdas">
      {filas.map((f) => (
        <div key={f.rotulo}>
          <dt>{f.rotulo}</dt>
          <dd>{f.valor}</dd>
        </div>
      ))}
    </dl>
  );
}

export function GuiaImpresa({
  borrador,
  ruc,
  qr,
  hash,
  dePrueba,
}: {
  borrador: Borrador;
  /** El RUC de la empresa que la emitió, como lo guardó la guía. */
  ruc: string;
  qr: QrDeGuia | null;
  hash: string | null;
  dePrueba: boolean;
}) {
  const b = borrador;
  // En el papel no va «Placa y conductor: no van»: basta decir que es un auto o una moto (lo que SUNAT recibió).
  const transporte = b.transporte.filter((f) => f.rotulo !== "Placa y conductor");
  return (
    <article className="gri papel-fijo" aria-label={`Guía de remisión ${b.numero}`}>
      <header className="gri-cab">
        <div className="min-w-0">
          {/* El logo oficial (ADR-0446) en el rojo de marca, como la boleta; nunca «CAYLA» escrito con una letra del sistema. */}
          <LogoCayla className="gri-marca" />
          <p className="sr-only">{EMISOR.nombreComercial}</p>
          <p className="gri-empresa">{EMISOR.razonSocial}</p>
          {EMISOR.direccion.map((l) => (
            <p key={l} className="gri-direccion">
              {l}
            </p>
          ))}
        </div>
        <div className="gri-caja">
          <p className="gri-ruc">RUC {ruc}</p>
          <p className="gri-documento">Guía de remisión remitente electrónica</p>
          <p className="gri-numero">{b.numero}</p>
        </div>
      </header>

      {dePrueba && <p className="gri-prueba">De prueba: sin valor legal</p>}

      <section className="gri-bloque">
        <Filas filas={b.emisor} />
      </section>

      <section className="gri-bloque">
        <p className="gri-titulo">Datos del traslado</p>
        <Celdas filas={b.traslado} />
      </section>

      <div className="gri-dos">
        <section className="gri-bloque">
          <p className="gri-titulo">Punto de partida</p>
          <Filas filas={b.partida} angosto />
        </section>
        <section className="gri-bloque">
          <p className="gri-titulo">Punto de llegada</p>
          <Filas filas={b.llegada} angosto />
        </section>
      </div>

      <section className="gri-bloque">
        <p className="gri-titulo">Datos del transporte</p>
        <Celdas filas={transporte} />
      </section>

      <div className="gri-bienes" role="list" aria-label="Bienes que se trasladan">
        <div className="gri-bienes-cab" role="listitem">
          <span className="gri-centro">N.º</span>
          <span>Código</span>
          <span>Descripción</span>
          <span className="gri-centro">Unidad</span>
          <span className="gri-derecha">Cantidad</span>
        </div>
        {b.bienes.map((l) => (
          <div key={l.n} role="listitem">
            <span className="gri-centro">{l.n}</span>
            <span>{l.codigo}</span>
            <span>{l.descripcion}</span>
            <span className="gri-centro">{l.unidad}</span>
            <span className="gri-derecha">{l.cantidad}</span>
          </div>
        ))}
      </div>

      {b.nota && (
        <section className="gri-bloque">
          <p className="gri-titulo">Observaciones</p>
          <p>{b.nota}</p>
        </section>
      )}

      <footer className="gri-pie">
        {qr ? <QRCodeSVG value={qr.texto} size={256} level="M" marginSize={0} className="gri-qr" /> : <span aria-hidden />}
        <div>
          <p className="gri-leyenda">Representación impresa de la guía de remisión remitente electrónica</p>
          <p className="gri-nota">
            {qr?.deSunat
              ? "Escanea el código QR para ver esta guía en SUNAT."
              : qr
                ? "Escanea el código QR para ver esta guía en línea."
                : "Consulta esta guía en SUNAT con el RUC, la serie y el número."}
          </p>
          {hash && <p className="gri-hash">Código de verificación: {hash}</p>}
        </div>
      </footer>
    </article>
  );
}
