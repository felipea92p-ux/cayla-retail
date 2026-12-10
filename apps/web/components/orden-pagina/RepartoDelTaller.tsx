"use client";

import { useState } from "react";
import { OfrecerALasSedesModal } from "@/components/orden-pagina/OfrecerALasSedesModal";
import { ParDato, Pares } from "@/components/ui/ParDato";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import type { OrdenPagina } from "@/lib/orden-pagina-reglas";
import { estadoDeLaOferta, propuestaDeReparto, type RepartoDelTaller as Reparto } from "@/lib/reparto-taller-reglas";

// «Repartir a las tiendas» (ADR-0738, corte 7a): el Taller decide cuándo ofrece este modelo de su almacén; el sistema propone cuánto le toca a
// cada tienda y cada tienda lo pide o dice que no. Aquí se ve cómo quedó cada tienda y se abre la oferta. La página la dibuja solo en un lote
// ya guardado, para quien opera el Taller, y si la base respondió.

export function RepartoDelTaller({ datos, reparto }: { datos: OrdenPagina; reparto: Reparto }) {
  const [abierta, setAbierta] = useState(false);
  // Una reposición ya sabe a qué tienda va (ADR-0730, decisión 7).
  const propuesta = propuestaDeReparto(reparto, datos.orden.tiendaDestinoId);
  const conOferta = reparto.sedes.filter((s) => s.oferta);
  if (propuesta.sedes.length === 0 && conOferta.length === 0) return null;
  return (
    <section data-guia="prod-orden.reparto" aria-label="Repartir a las tiendas" className="op-bloque">
      <TituloSeccion
        ayuda="El sistema propone cuánto le toca a cada tienda con lo que vende de esta categoría, y guarda alrededor del 30 % en el Taller. Cada tienda lo pide entero, menos o nada; solo lo que pide se le manda."
        accion={
          propuesta.sedes.length > 0 ? (
            <button type="button" data-guia="prod-orden.ofrecer" className="btn-cayla btn-enlace" aria-haspopup="dialog" onClick={() => setAbierta(true)}>
              Ofrecer a las tiendas
            </button>
          ) : undefined
        }
      >
        Repartir a las tiendas
      </TituloSeccion>
      {conOferta.length > 0 ? (
        <Pares>
          {conOferta.map((s) => (
            <ParDato key={s.sedeId} rotulo={s.nombre} tono={s.oferta?.estado === "ofrecida" ? "ambar" : undefined}>
              {estadoDeLaOferta(s.oferta)}
            </ParDato>
          ))}
        </Pares>
      ) : (
        <p className="text-sm text-secundario">Libres en el almacén: {propuesta.libre}.</p>
      )}
      {abierta && <OfrecerALasSedesModal datos={datos} propuesta={propuesta} reparto={reparto} onClose={() => setAbierta(false)} />}
    </section>
  );
}
