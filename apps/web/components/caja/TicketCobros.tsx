"use client";

import { createPortal } from "react-dom";
import { LogoCayla } from "@/components/ui/LogoCayla";
import { fechaHoraLima } from "@/lib/recibo-reglas";
import { cuandoFue, diaDe, documentoDeCobro, enOrden, textoPrendas, type CobrosDeCaja, type GrupoDeCobros, type OrdenCobros } from "@/lib/cobros-caja-reglas";

const s = (n: number) => `S/ ${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * El papel de los cobros de un medio (ADR-0740), para ponerlo al lado del que imprime la máquina (Izipay, Vendemás): una línea por cobro, en
 * el mismo orden, con su hora, su boleta, sus prendas y su monto. Sale por la misma térmica de las boletas (`#comprobante-print`, reglas
 * `rt-*` de `globals.css`) y por eso se monta SOLO mientras se imprime. No es un comprobante: no lleva RUC ni QR, y lo dice al pie.
 */
export function TicketCobros({ datos, grupo, orden, impresoEn }: { datos: CobrosDeCaja; grupo: GrupoDeCobros; orden: OrdenCobros; impresoEn: string }) {
  if (typeof document === "undefined") return null;
  const desde = fechaHoraLima(datos.abiertaEn);
  const hasta = fechaHoraLima(datos.cerradaEn ?? impresoEn);
  const mismoDia = diaDe(datos.abiertaEn) === diaDe(datos.cerradaEn ?? impresoEn);
  return createPortal(
    <div id="comprobante-print" data-testid="ticket-cobros">
      <header className="rt-centro">
        <LogoCayla tinta="negro" className="rt-logo" />
        <p className="rt-tienda">{datos.sede}</p>
      </header>
      <div className="rt-doble" />
      <p className="rt-centro rt-titulo">COBROS CON {grupo.nombre.toUpperCase()}</p>
      {grupo.maquina && <p className="rt-centro rt-numero">{grupo.maquina}</p>}
      <div className="rt-doble" />
      <dl className="rt-datos">
        <dt>Desde</dt>
        <dd>
          {desde.fecha} a las {desde.hora}
        </dd>
        <dt>Hasta</dt>
        <dd>{mismoDia ? `las ${hasta.hora}` : `${hasta.fecha} a las ${hasta.hora}`}</dd>
      </dl>
      <div className="rt-tabla-cab">
        <span>N.º</span>
        <span>Cobro</span>
        <span>Monto</span>
      </div>
      {enOrden(grupo.cobros, orden).map(({ n, cobro }) => (
        <div key={cobro.pagoId} className="rt-item">
          <span className="rt-cant">{n}</span>
          <span className="rt-desc">
            {documentoDeCobro(cobro)}
            <span className="rt-detalle">
              {cuandoFue(cobro.hora, grupo.cobros)}
              {"   "}
              {textoPrendas(cobro.prendas)}
            </span>
          </span>
          <span className="rt-imp">{cobro.monto.toFixed(2)}</span>
        </div>
      ))}
      <div className="rt-fila rt-total">
        <span>TOTAL</span>
        <span>{s(grupo.total)}</span>
      </div>
      <div className="rt-fila">
        <span>Cobros</span>
        <span>{grupo.cobros.length}</span>
      </div>
      <div className="rt-fila">
        <span>Prendas</span>
        <span>{grupo.prendas}</span>
      </div>
      {grupo.anulados.length > 0 && (
        <>
          <div className="rt-linea" />
          <p className="rt-subtitulo">Anuladas en el sistema, no suman</p>
          {grupo.anulados.map((c) => (
            <div key={c.pagoId} className="rt-fila">
              <span>
                {cuandoFue(c.hora, [...grupo.cobros, ...grupo.anulados])}
                {"   "}
                {documentoDeCobro(c)}
              </span>
              <span>{c.monto.toFixed(2)}</span>
            </div>
          ))}
        </>
      )}
      <div className="rt-linea" />
      <p className="rt-centro rt-detalle">Control interno de caja, no es comprobante de pago.</p>
    </div>,
    document.body,
  );
}
