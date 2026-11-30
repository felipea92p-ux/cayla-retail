"use client";

import type { ReactNode } from "react";
import type { FilaPorRegularizar } from "@/lib/por-regularizar";
import type { PrendaParaRegularizar } from "@/lib/por-regularizar-mesa";
import { resumenDeResuelta } from "@/lib/por-regularizar-resuelta";
import { Chip } from "@/components/ui/Chip";
import { Boton } from "@/components/ui/campos";
import { ImagenDePrenda } from "@/components/ui/ImagenDePrenda";
import { ParDato, Pares } from "@/components/ui/ParDato";
import { MosaicoDePrenda, MosaicoDeVenta, IconoVisto, soles } from "./piezas";

/**
 * Lo que pasó con una venta que ya no está pendiente, a la derecha de «Una a la vez» (Felipe 2026-11-30: «los filtros siguen mostrando la
 * interfaz anterior»; ficha `docs/milimetro/ventas-sin-registrar-una-a-la-vez.md`, «Ampliación»). Lo que dice cada estado sale de
 * `resumenDeResuelta` (lógica pura, con su prueba); aquí solo se dibuja:
 *
 *   regularizada         la prenda en que se identificó, con su foto (la misma forma que «Ver ficha»), si calza con lo que anotó caja, el
 *                        precio oficial, lo cobrado y la diferencia, cómo estaba, y quién y cuándo la identificó;
 *   cerrada sin prenda   por qué se cerró y cuándo, y «Reabrir» (`reabrir_prenda_cerrada`: quien ve Existencias, ADR-0534);
 *   anulada              que no hay nada que identificar.
 *
 * Solo lee: lo único que hace es abrir la hoja de «Reabrir». «Corregir lo anotado» vive a la izquierda, junto a lo anotado (`VentaDeTurno`).
 */
export function ResumenResuelta({
  fila,
  prenda,
  onReabrir,
}: {
  fila: FilaPorRegularizar;
  /** La prenda real de una regularizada, del catálogo de la pantalla. `null` si ya no está (desactivada) o la venta no se regularizó. */
  prenda: PrendaParaRegularizar | null;
  onReabrir: (f: FilaPorRegularizar) => void;
}) {
  const r = resumenDeResuelta(fila, prenda);
  if (r.estado === "cerrada") {
    return (
      <section className="vsr-rs vd-placa" aria-label="Venta cerrada sin identificar">
        <Cabecera rotulo="Cerrada sin identificar" chip={<Chip tono="pizarra">Cerrada</Chip>} />
        <Pares>
          <ParDato rotulo="Motivo" grande>
            {r.motivo}
          </ParDato>
          {r.cuando && (
            <ParDato rotulo="Se cerró" grande>
              {r.cuando}
            </ParDato>
          )}
        </Pares>
        <p className="vsr-rs-frase">El stock no cambió: se dio por hecha sin decir qué prenda era.</p>
        <Boton type="button" peso="fantasma" className="self-start" onClick={() => onReabrir(fila)}>
          Reabrir
        </Boton>
      </section>
    );
  }
  if (r.estado === "anulada") {
    return (
      <section className="vsr-rs vd-placa" aria-label="Venta anulada">
        <Cabecera rotulo="La venta se anuló" chip={<Chip tono="apagado">Anulada</Chip>} />
        <p className="vsr-rs-frase">Caja la anuló: no hay prenda que identificar.</p>
      </section>
    );
  }
  const sinFoto = <div className="absolute inset-0">{prenda ? <MosaicoDePrenda prenda={prenda} /> : <MosaicoDeVenta venta={fila} />}</div>;
  return (
    <section className="vsr-rs vd-placa" aria-label="Venta regularizada">
      <Cabecera rotulo="Se identificó como" chip={<Chip tono="verde">Regularizada</Chip>} />
      <div className="vsr-ficha vsr-rs-ficha">
        <div className="vsr-ficha-foto" data-color-dato>
          {prenda?.fotoUrl ? <ImagenDePrenda src={prenda.fotoUrl} alt={r.nombre} fill sizes="(max-width: 640px) 90vw, 288px" className="object-cover" fondo={prenda.colorHex} fallback={sinFoto} /> : sinFoto}
        </div>
        <div className="vsr-ficha-datos">
          <h3 className="vsr-rs-nombre">{r.nombre}</h3>
          {r.veredicto && (
            <p className="vsr-ficha-veredicto vsr-veredicto" data-tono={r.veredicto.tono}>
              {r.veredicto.texto}
            </p>
          )}
          {(r.talla || r.color) && (
            <Pares>
              {r.talla && (
                <ParDato rotulo="Talla" grande>
                  {r.talla}
                </ParDato>
              )}
              {r.color && (
                <ParDato rotulo="Color" grande>
                  {r.color}
                </ParDato>
              )}
            </Pares>
          )}
          <Pares>
            {r.precioOficial !== null && (
              <ParDato rotulo="Precio oficial" grande>
                {soles(r.precioOficial)}
              </ParDato>
            )}
            <ParDato rotulo="Se cobró" grande>
              {soles(r.cobrado)}
            </ParDato>
            <ParDato rotulo="Diferencia" grande tono={r.diferenciaTono}>
              {r.diferencia}
            </ParDato>
          </Pares>
          {r.comoEstaba && (
            <Pares>
              <ParDato rotulo="Cómo estaba" grande>
                {r.comoEstaba}
              </ParDato>
            </Pares>
          )}
          {r.quien && <p className="vsr-rs-frase">{r.quien}</p>}
        </div>
      </div>
    </section>
  );
}

function Cabecera({ rotulo, chip }: { rotulo: string; chip: ReactNode }) {
  return (
    <div className="vsr-vt-cab">
      <span className="vsr-vt-rot">{rotulo}</span>
      {chip}
    </div>
  );
}

/** No queda nada por identificar: el visto se dibuja una vez. */
export function TodoCuadrado({ sede }: { sede: string }) {
  return (
    <div className="vsr-celebra">
      <div className="vsr-celebra-ic">
        <IconoVisto className="h-9 w-9" />
      </div>
      <p className="font-display text-3xl text-tinta">Todo cuadrado</p>
      <p className="text-sm">El stock de {sede} ya coincide con lo que caja vendió.</p>
    </div>
  );
}
