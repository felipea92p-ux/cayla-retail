"use client";

import { useState } from "react";
import { piezasQueSaltan } from "@/lib/cifra-salta";

/** Una cifra que SALTA con rebote y desenfoque (excepción de ADR-0136, act. 2026-12-29): solo en las cuatro cifras de Compras ▸ Por pagar,
 *  donde cambia unas pocas veces al día. En lo demás sigue `CifraQueCuenta`; antes de llevarla a otra pantalla, lo decide Felipe.
 *  Recibe el texto ya formateado. Lo que se lee sale SIEMPRE de `texto`; el estado solo recuerda la cifra de antes, para que se vaya. El lector
 *  de pantalla lee la cifra entera, nunca los dígitos sueltos. CSS: `app/estilos/comprobantes-rebote.css`. */
export function CifraQueSalta({ texto }: { texto: string }) {
  const [paso, setPaso] = useState<{ ahora: string; antes: string | null; vuelta: number }>({ ahora: texto, antes: null, vuelta: 0 });
  if (paso.ahora !== texto) setPaso({ ahora: texto, antes: paso.ahora, vuelta: paso.vuelta + 1 });
  return (
    <>
      <span aria-hidden className="cifra-salta">
        {piezasQueSaltan(paso.antes, texto).map((p) =>
          p.salta ? (
            // La vuelta va en la clave: cada cambio monta el dígito de nuevo y su salto corre otra vez.
            <span key={`${p.clave}-${paso.vuelta}`} className="cifra-salta-lugar" style={{ ["--salta-turno" as string]: p.turno }}>
              {p.viejo !== null && <span className="cifra-salta-viejo">{p.viejo}</span>}
              <span className="cifra-salta-nuevo">{p.texto}</span>
            </span>
          ) : (
            <span key={p.clave}>{p.texto}</span>
          ),
        )}
      </span>
      <span className="sr-only">{texto}</span>
    </>
  );
}
