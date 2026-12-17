"use client";

import { FileText } from "lucide-react";
import { Chip } from "@/components/ui/Chip";
import type { Borrador, FilaDelBorrador } from "@/lib/guias-remision-borrador";

// El borrador de la guía (Felipe 2026-12-17: «antes de emitir realizamos un borrador de cómo se vería la guía y luego pasamos a emitir, como
// hace SUNAT»): el último paso de la hoja, con todo lo que va a SUNAT en el orden de su papel (quién la emite, el traslado, de dónde sale y
// adónde llega, cómo viaja y qué lleva). Reemplaza a «Así sale la guía», que vivía al costado y le quitaba ancho a los campos. Es papel: no
// cambia con el modo oscuro (`.papel-fijo`, ADR-0336). Lo que arma cada línea es puro (`armarBorrador`); aquí solo se dibuja.

/** Un dato largo por fila: el rótulo a la izquierda y el valor en una línea (quién la emite, una dirección). */
function Filas({ filas, rotulo = "md" }: { filas: FilaDelBorrador[]; rotulo?: "md" | "chico" }) {
  return (
    <dl className="space-y-1.5">
      {filas.map((f) => (
        // En el celular el rótulo va arriba de su dato: al lado le quitaba el ancho y partía un RUC en dos.
        <div key={f.rotulo} className={`grid gap-x-3 ${rotulo === "chico" ? "grid-cols-[4.5rem_minmax(0,1fr)]" : "sm:grid-cols-[minmax(0,10.5rem)_minmax(0,1fr)]"}`}>
          <dt className="text-secundario">{f.rotulo}</dt>
          <dd className="min-w-0 text-tinta [overflow-wrap:anywhere]">{f.valor}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Datos cortos lado a lado: el rótulo arriba y el valor abajo (fechas, peso, bultos, el vehículo). */
function Celdas({ filas }: { filas: FilaDelBorrador[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))]">
      {filas.map((f) => (
        <div key={f.rotulo} className="min-w-0">
          <dt className="text-secundario">{f.rotulo}</dt>
          <dd className="text-tinta [overflow-wrap:anywhere]">{f.valor}</dd>
        </div>
      ))}
    </dl>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 space-y-2">
      <p className="campo-etiqueta">{titulo}</p>
      {children}
    </section>
  );
}

export function BorradorDeGuia({ borrador }: { borrador: Borrador }) {
  const b = borrador;
  return (
    // El papel que se imprime: fijo en los dos temas.
    <article
      className="papel-fijo space-y-5 rounded-sm border border-sand bg-papel p-5 text-detalle tabular-nums sm:p-6"
      aria-label="Borrador de la guía de remisión"
      data-guia="guia-remision.borrador"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-sand pb-4">
        <div className="flex min-w-0 items-start gap-3">
          <FileText aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-secundario" />
          <div className="min-w-0">
            <p className="text-sm font-semibold uppercase tracking-[0.06em] text-tinta">Guía de remisión electrónica remitente</p>
            <p className="text-secundario">{b.numero}</p>
          </div>
        </div>
        <Chip tono="ambar">Borrador</Chip>
      </header>

      <Filas filas={b.emisor} />

      <Seccion titulo="El traslado">
        <Celdas filas={b.traslado} />
      </Seccion>

      <div className="grid gap-5 md:grid-cols-2">
        <Seccion titulo="Punto de partida">
          <Filas filas={b.partida} rotulo="chico" />
        </Seccion>
        <Seccion titulo="Punto de llegada">
          <Filas filas={b.llegada} rotulo="chico" />
        </Seccion>
      </div>

      <Seccion titulo="Cómo viaja">
        <Celdas filas={b.transporte} />
      </Seccion>

      <div className="border-t border-sand pt-4">
        <Seccion titulo="Lo que lleva">
          {b.bienesEnFrase ? (
            <p className="text-tinta">{b.bienesEnFrase}</p>
          ) : (
            <div role="list" className="divide-y divide-sand rounded-sm border border-sand">
              {b.bienes.map((l) => (
                <div key={l.n} role="listitem" className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-baseline gap-x-3 px-3 py-2">
                  <span className="text-secundario">{l.n}</span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="text-tinta">{l.descripcion}</span>
                    {l.codigo !== "—" && <span className="ml-2 text-secundario">{l.codigo}</span>}
                  </span>
                  <span className="text-right text-tinta">{`${l.cantidad} ${l.cantidad === 1 ? "unidad" : "unidades"}`}</span>
                </div>
              ))}
            </div>
          )}
        </Seccion>
      </div>

      {b.nota && (
        <div className="border-t border-sand pt-4">
          <Seccion titulo="Nota">
            <p className="text-tinta [overflow-wrap:anywhere]">{b.nota}</p>
          </Seccion>
        </div>
      )}
    </article>
  );
}
