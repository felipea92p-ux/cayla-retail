"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ComboResponsable } from "@/components/ComboResponsable";
import { avisar } from "@/components/ui/Avisos";
import { Boton } from "@/components/ui/campos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Modal } from "@/components/ui/Modal";
import { TituloGrupo } from "@/components/ui/TituloSeccion";
import { traducirError } from "@/lib/error-escritura";
import { faseTrasError } from "@/lib/intento-reglas";
import { listaDicha } from "@/lib/lista-dicha";
import type { OrdenPagina } from "@/lib/orden-pagina-reglas";
import { RPC_OFRECER_A_LAS_SEDES, ofertasParaLaBase, type Propuesta, type RepartoDelTaller } from "@/lib/reparto-taller-reglas";
import { firmar } from "@/lib/responsable-reglas";
import { createClient } from "@/lib/supabase/client";
import { useResponsable } from "@/lib/useResponsable";

// «Ofrecer a las tiendas» (ADR-0738, corte 7a): la propuesta del sistema, tienda por tienda, y lo que se queda en el Taller. El Taller la ofrece
// tal cual; cada tienda la pide entera, menos o nada desde su teléfono. La base vuelve a contar lo libre bajo su candado y frena si ya no alcanza
// (otra oferta o un pedido llegó entre tanto). Un doble clic no ofrece dos veces: token, como todo lo que guarda.

/** «Negro: 2 de la S, 3 de la M y 1 de la L», un renglón por color, en el orden de la base. Con tallas de número, «28 32» no se entendía. */
function renglonesDeLaSede(lineas: Propuesta["sedes"][number]["lineas"], reparto: RepartoDelTaller): string[] {
  const porVariante = new Map(reparto.variantes.map((v) => [v.varianteId, v] as const));
  const porColor = new Map<string, string[]>();
  for (const l of lineas) {
    const v = porVariante.get(l.varianteId);
    const color = v?.color ?? "Sin color";
    porColor.set(color, [...(porColor.get(color) ?? []), v?.talla ? `${l.cantidad} de la ${v.talla}` : `${l.cantidad} de talla única`]);
  }
  return [...porColor].map(([color, tallas]) => `${color}: ${listaDicha(tallas)}`);
}

export function OfrecerALasSedesModal({ datos, propuesta, reparto, onClose }: { datos: OrdenPagina; propuesta: Propuesta; reparto: RepartoDelTaller; onClose: () => void }) {
  const router = useRouter();
  const responsable = useResponsable({ ubicacionId: datos.orden.ubicacionId, etiqueta: datos.orden.ubicacionNombre });
  const [cargando, setCargando] = useState(false);
  const enVuelo = useRef(false);
  const token = useRef<string>(crypto.randomUUID());
  const total = propuesta.sedes.reduce((a, s) => a + s.total, 0);

  async function ofrecer(e: React.FormEvent) {
    e.preventDefault();
    if (enVuelo.current) return;
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    enVuelo.current = true;
    setCargando(true);
    let resultado;
    try {
      resultado = await firmar(
        createClient().rpc(RPC_OFRECER_A_LAS_SEDES as never, {
          p_taller_id: datos.orden.ubicacionId,
          p_producto_id: datos.orden.producto.id,
          p_ofertas: ofertasParaLaBase(propuesta),
          p_token: token.current,
        } as never),
        responsable.firma()
      );
    } finally {
      enVuelo.current = false;
    }
    const { error } = resultado;
    responsable.despues(error);
    setCargando(false);
    if (error) {
      if (faseTrasError(error) === "libre") token.current = crypto.randomUUID();
      avisar.error(traducirError(error, "ofrecer las prendas a las tiendas"));
      return;
    }
    avisar.exito(`Ofreciste ${total} ${total === 1 ? "prenda" : "prendas"}`, {
      detalle: `A ${listaDicha(propuesta.sedes.map((s) => s.nombre))}. Cada tienda lo pide o dice que no; solo lo que pide se manda.`,
    });
    onClose();
    router.refresh();
  }

  return (
    <Modal titulo="Ofrecer a las tiendas" subtitulo={datos.orden.producto.referencia} tamano="mediana" onClose={onClose} bloqueado={cargando}>
      <form onSubmit={ofrecer} onKeyDown={enterNoGuarda} className="mt-3.5 space-y-5">
        <div data-guia="prod-orden-ofrecer.propuesta" className="space-y-4">
          {propuesta.sedes.map((s) => (
            <div key={s.sedeId} className="space-y-1">
              <TituloGrupo cuenta={s.total}>{s.nombre}</TituloGrupo>
              {renglonesDeLaSede(s.lineas, reparto).map((r) => (
                <p key={r} className="text-sm text-tinta">
                  {r}
                </p>
              ))}
            </div>
          ))}
          <p className="text-sm text-secundario">
            {propuesta.reserva > 0 ? `Se quedan ${propuesta.reserva} en el Taller.` : "No queda nada en el Taller."}
          </p>
        </div>
        <ComboResponsable control={responsable} deshabilitado={cargando} compacto />
        <div className="pie-hoja-fijo">
          <div className="pie-acciones border-t border-sand pt-3">
            <Boton type="button" onClick={onClose} disabled={cargando}>
              Cancelar
            </Boton>
            <Boton type="submit" peso="primario" cargando={cargando} textoCargando="Ofreciendo…" title={responsable.motivo ?? undefined} data-guia="prod-orden-ofrecer.confirmar">
              Ofrecer {total}
            </Boton>
          </div>
        </div>
      </form>
    </Modal>
  );
}
