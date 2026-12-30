"use client";

import { useRef } from "react";
import { Ayuda } from "@/components/Ayuda";

/** El «?» junto a «Costo» en Recibir: qué se escribe ahí. Se abre al pasar el mouse por el círculo (Felipe 2026-12-30) y, con el dedo o el teclado, al tocarlo. */
export function AyudaDelCosto() {
  const circulo = useRef<HTMLSpanElement>(null);
  return (
    <span ref={circulo} className="font-normal">
      <Ayuda titulo="Costo" abrirAlPasar={circulo} mas={<p>El precio de venta es otro: lo que paga el cliente.</p>}>
        Lo que CAYLA pagó por cada prenda, como dice la boleta o la factura. Si 10 prendas costaron S/&nbsp;450, el costo es S/&nbsp;45.
      </Ayuda>
    </span>
  );
}
