"use client";

import "@/app/estilos/por-pantalla/rotulos.css";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { EtiquetaPrecio } from "@/components/EtiquetaPrecio";
import { RotuloAnaquel } from "@/components/RotuloAnaquel";
import { useMedirNombre } from "@/components/rotulos/useMedirNombre";
import { rolloConRotulos, type EtiquetaPrecio as DatosEtiqueta } from "@/lib/etiqueta-precio-reglas";
import type { Rotulo } from "@/lib/rotulos-reglas";

/** El id que `globals.css` conoce (#etiquetas-precio-print): al imprimir desaparece todo lo demás y cada etiqueta va en su página. */
export const ID_HOJA_ETIQUETAS = "etiquetas-precio-print";

/** Cómo viaja la hoja al driver: `girada` (62 × 40,1, la etiqueta rotada adentro) o `derecha` (40,1 × 62). Cada computadora gira distinto. */
export type ModoDeEtiquetas = "girada" | "derecha";

const CLAVE_MODO = "cayla.etiquetas.modo";

/** La forma con que ESTA computadora manda las etiquetas a la Brother. Se elige en Etiquetas de precio y la usa todo lo que imprime en ese papel. */
export function modoDeEtiquetasGuardado(): ModoDeEtiquetas {
  try {
    return localStorage.getItem(CLAVE_MODO) === "derecha" ? "derecha" : "girada";
  } catch {
    return "girada";
  }
}

export function guardarModoDeEtiquetas(modo: ModoDeEtiquetas) {
  try {
    localStorage.setItem(CLAVE_MODO, modo);
  } catch {}
}

const CLAVE_ROTULO = "cayla.etiquetas.rotulo";

/**
 * «Imprimir rótulo de la prenda» (Felipe 2026-12-07): apagado de fábrica y recordado en ESTA computadora, como la forma A o B. Quien
 * pega rótulos en el anaquel lo deja prendido; quien solo reimprime precios no tiene que acordarse de apagarlo cada vez.
 */
export function useImprimirRotulo(): [boolean, (v: boolean) => void] {
  const [prendido, setPrendido] = useState(false);
  useEffect(() => {
    let guardado = false;
    try {
      guardado = localStorage.getItem(CLAVE_ROTULO) === "1";
    } catch {
      // relleno-a-proposito: sin almacenamiento (ventana privada) arranca apagado, como de fábrica.
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- se lee una vez del aparato, después de hidratar
    setPrendido(guardado);
  }, []);
  function cambiar(v: boolean) {
    setPrendido(v);
    try {
      localStorage.setItem(CLAVE_ROTULO, v ? "1" : "0");
    } catch {
      // relleno-a-proposito: sin almacenamiento la opción vale hasta recargar.
    }
  }
  return [prendido, cambiar];
}

/**
 * La hoja que va a la impresora (ADR-0180): una etiqueta por unidad, cada una en su hoja del tamaño del corte. Va pegada a <body> con un portal —como
 * la boleta A4— y en pantalla no se ve. La comparten la pantalla de Etiquetas de precio y la hoja de Recibir que imprime la tanda recién llevada al
 * stock (tarea 6, 2026-11-14): una sola hoja, para que el papel salga igual se imprima desde donde se imprima.
 *
 * Necesita `document`: quien la dibuja espera a estar montado (`useImpresionBrother().montado`).
 */
export function HojaEtiquetasPrecio({
  hoja,
  impreso,
  modo,
  rotulos,
  estacion = false,
  rotulosSueltos = [],
}: {
  hoja: readonly DatosEtiqueta[];
  impreso: string;
  modo: ModoDeEtiquetas;
  /** «Imprimir rótulo de la prenda» (Felipe 2026-12-07): el rótulo de cada modelo, por su `productoId`, sale justo antes de sus etiquetas, en
   *  el mismo papel y la misma impresión. Sin él, solo etiquetas, como siempre. */
  rotulos?: ReadonlyMap<string, Rotulo>;
  /** La hoja de la estación de etiquetas del almacén (2026-12-21): mientras la estación imprime, `globals.css` esconde las demás hojas de
   *  etiquetas montadas (la de la pantalla de Etiquetas, que queda siempre puesta para Ctrl+P) y sale solo esta. */
  estacion?: boolean;
  /** Rótulos de anaquel sueltos, sin etiquetas (la estación imprime una tanda de rótulos pedida desde el celular): salen en este mismo
   *  papel y con la misma forma, porque `#etiquetas-precio-print .rot-hoja` ya los sabe imprimir (`rotulo.css`). */
  rotulosSueltos?: readonly Rotulo[];
}) {
  // El nombre del rótulo se mide con la letra de esta computadora, como en la pantalla de Rótulos: lo que se ve es lo que sale.
  const medir = useMedirNombre();
  const rollo = rolloConRotulos(hoja, rotulos ? (id) => rotulos.get(id) ?? null : null);
  return createPortal(
    <div id={ID_HOJA_ETIQUETAS} data-modo={modo} data-estacion={estacion || undefined} aria-hidden>
      {rotulosSueltos.map((r, i) => (
        <div key={`suelto:${i}`} className="rot-hoja">
          <RotuloAnaquel rotulo={r} medir={medir} />
        </div>
      ))}
      {rollo.map((p, i) =>
        p.rotulo ? (
          // El rótulo ya está acostado (62 × 40,1): `rotulo.css` lo deja derecho en la forma A y lo gira en la B.
          <div key={i} className="rot-hoja">
            <RotuloAnaquel rotulo={p.rotulo} medir={medir} />
          </div>
        ) : (
          // Cada etiqueta en su hoja del tamaño del corte: `globals.css` (.etq-hoja) la gira o la deja derecha según el modo.
          <div key={i} className="etq-hoja">
            <EtiquetaPrecio etiqueta={p.etiqueta} impreso={impreso} />
          </div>
        ),
      )}
    </div>,
    document.body,
  );
}
