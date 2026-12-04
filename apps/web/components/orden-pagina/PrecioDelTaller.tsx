"use client";

import { useState } from "react";
import { PrecioDelTallerModal } from "@/components/orden-pagina/PrecioDelTallerModal";
import { ParDato, Pares } from "@/components/ui/ParDato";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import type { OrdenPagina } from "@/lib/orden-pagina-reglas";
import { tarjetaDelPrecio, type ContextoPrecioTaller } from "@/lib/precio-taller-reglas";

// El precio del Taller en la página de la orden (ADR-0733, actividad 1): a cuánto le entrega el Taller este modelo a las tiendas, bajo «Costo». Solo en una orden de lote ya guardada en el
// almacén y para quien ve los costos del Taller (la página decide si la dibuja). Si la base no respondió, lo dice: nunca «Sin precio», que llevaría a fijar uno que quizá ya existe.

export function PrecioDelTaller({ datos, contexto, falla }: { datos: OrdenPagina; contexto: ContextoPrecioTaller | null; falla: boolean }) {
  const [abierta, setAbierta] = useState(false);
  const tarjeta = contexto ? tarjetaDelPrecio(contexto) : null;
  return (
    <section data-guia="prod-orden.precio" aria-label="Precio del Taller" className="op-bloque">
      <TituloSeccion
        ayuda="A cuánto le entrega el Taller este modelo a las tiendas. Lo fija el Taller con ayuda de un sugerido: lo que costó la orden, más el gasto del Taller por prenda, más un margen. Un cambio pide su porqué y no toca las prendas ya entregadas."
        accion={
          tarjeta ? (
            <button type="button" data-guia="prod-orden.poner-precio" className="btn-cayla btn-enlace" aria-haspopup="dialog" onClick={() => setAbierta(true)}>
              {tarjeta.accion}
            </button>
          ) : undefined
        }
      >
        Precio del Taller
      </TituloSeccion>
      {tarjeta ? (
        <div className="space-y-1.5">
          <Pares>
            <ParDato rotulo="A las tiendas" grande>
              {tarjeta.valor}
            </ParDato>
          </Pares>
          {tarjeta.pie && <p className="text-sm text-secundario">{tarjeta.pie}</p>}
        </div>
      ) : (
        falla && <p className="text-sm text-secundario">No pude leer el precio. Recarga la página para volver a intentarlo.</p>
      )}
      {abierta && <PrecioDelTallerModal produccionId={datos.orden.id} ubicacionId={datos.orden.ubicacionId} ubicacionNombre={datos.orden.ubicacionNombre} onClose={() => setAbierta(false)} />}
    </section>
  );
}
