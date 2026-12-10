"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MatrizCantidades } from "@/components/alta-producto/MatrizCantidades";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { avisar } from "@/components/ui/Avisos";
import { Boton } from "@/components/ui/campos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Modal, campoEtiqueta } from "@/components/ui/Modal";
import { traducirError } from "@/lib/error-escritura";
import { faseTrasError } from "@/lib/intento-reglas";
import { lineasDeModeloExistente, tablaDeModeloExistente } from "@/lib/orden-tabla-reglas";
import { RPC_RESPONDER_OFERTA, estadoDeLaRespuesta, textoPedir, type OfertaDeLaSede } from "@/lib/reparto-taller-reglas";
import { firmar } from "@/lib/responsable-reglas";
import { createClient } from "@/lib/supabase/client";
import { useResponsable } from "@/lib/useResponsable";

// «Revisar y pedir» (ADR-0738, corte 7a): la tienda ve lo que el sistema le propone del Taller, ya escrito, y pide entero, menos o nada. Lo que
// pide es un pedido de siempre (`pedir_a_otra_sede`, con el Taller como origen) y le llega por Traslados cuando el Taller lo mande. «No, gracias»
// cierra la oferta sin pedir nada (el Taller puede volver a ofrecerla); «Cancelar» solo cierra la hoja. Más de lo ofrecido no se puede: la base lo frena igual. Un doble clic no
// pide dos veces (token). Firma quien está de turno, con el combo de siempre.

export function ResponderOfertaModal({ oferta, sedeId, sedeNombre, onClose }: { oferta: OfertaDeLaSede; sedeId: string; sedeNombre: string; onClose: () => void }) {
  const router = useRouter();
  const responsable = useResponsable({ ubicacionId: sedeId, etiqueta: sedeNombre });
  const [cantidades, setCantidades] = useState<Record<string, string>>(() => Object.fromEntries(oferta.lineas.map((l) => [l.varianteId, String(l.propuesta)])));
  const [cargando, setCargando] = useState<"pedir" | "no" | null>(null);
  const enVuelo = useRef(false);
  const token = useRef<string>(crypto.randomUUID());
  const frenoCantidades = useRef<() => boolean>(null);

  const tabla = useMemo(() => tablaDeModeloExistente(oferta.lineas.map((l) => ({ varianteId: l.varianteId, talla: l.talla, color: l.color, colorHex: l.colorHex }))), [oferta.lineas]);
  const ofrecida = useMemo(() => new Map(oferta.lineas.map((l) => [l.varianteId, l.propuesta] as const)), [oferta.lineas]);
  const lineas = lineasDeModeloExistente(oferta.lineas, cantidades);
  const total = lineas.reduce((a, l) => a + l.cantidad, 0);
  const deMas = lineas.find((l) => l.cantidad > (ofrecida.get(l.variante_id) ?? 0));
  const problema = deMas ? `Te ofrecen ${ofrecida.get(deMas.variante_id) ?? 0} de una talla y escribiste ${deMas.cantidad}: no puedes pedir más.` : null;

  const guia = useGuiaCampos([
    { id: "cantidades", nombre: "Cuántas pides", requerido: true, hecho: total > 0 && !problema, pendiente: problema ?? "Escribe cuántas pides, o toca «No, gracias»." },
    { id: "quien", nombre: "Quién pide", requerido: true, hecho: responsable.listo, pendiente: "Elige quién pide." },
  ]);

  async function responder(paraPedir: typeof lineas) {
    if (enVuelo.current) return;
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    enVuelo.current = true;
    setCargando(paraPedir.length > 0 ? "pedir" : "no");
    let resultado;
    try {
      resultado = await firmar(
        createClient().rpc(RPC_RESPONDER_OFERTA as never, { p_oferta_id: oferta.id, p_lineas: paraPedir, p_token: token.current } as never),
        responsable.firma()
      );
    } finally {
      enVuelo.current = false;
    }
    const { data, error } = resultado as { data: { estado?: string } | null; error: Parameters<typeof traducirError>[0] };
    responsable.despues(error);
    setCargando(null);
    if (error) {
      if (faseTrasError(error) === "libre") token.current = crypto.randomUUID();
      avisar.error(traducirError(error, paraPedir.length > 0 ? "pedir al Taller" : "responder al Taller"));
      return;
    }
    // El aviso dice lo que quedó en la base, no lo que se mandó: si otra persona ya la había respondido, la base devuelve SU respuesta (/chaos 2026-12-10).
    const quedo = estadoDeLaRespuesta(data?.estado ?? null, paraPedir.length > 0);
    if (quedo === "ya-respondida") {
      avisar.aviso(`${oferta.referencia}: alguien de tu tienda ya la había respondido (${data?.estado === "pedida" ? "la pidió" : "dijo que no"}). No se cambió nada.`);
    } else if (paraPedir.length > 0) {
      const n = paraPedir.reduce((a, l) => a + l.cantidad, 0);
      avisar.exito(`Pediste ${n} ${n === 1 ? "prenda" : "prendas"} al Taller`, { detalle: `${oferta.referencia}. Te llegan por Traslados cuando el Taller las mande.` });
    } else {
      avisar.exito("Le dijiste que no al Taller", { detalle: `${oferta.referencia}. Si cambias de idea, el Taller te lo puede volver a ofrecer.` });
    }
    onClose();
    router.refresh();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (frenoCantidades.current?.()) return;
    if (problema) {
      avisar.error(problema);
      return;
    }
    if (total <= 0) {
      avisar.error("Escribe cuántas pides, o toca «No, gracias».");
      return;
    }
    await responder(lineas);
  }

  return (
    <Modal titulo={oferta.referencia} subtitulo={`El Taller te ofrece ${oferta.total}. Pide lo que quieres en tu tienda.`} variante="hoja" tamano="mediana" onClose={onClose} bloqueado={cargando !== null}>
      <form onSubmit={onSubmit} onKeyDown={enterNoGuarda} className="mt-3.5 space-y-5">
        <div data-guia="ofertas-taller-pedir.cantidades">
          <CampoGuiado id="cantidades" guia={guia} className="space-y-2">
            <span className={campoEtiqueta}>{guia.etiqueta("cantidades", "Cuántas pides, por talla y color")}</span>
            <MatrizCantidades
              freno={frenoCantidades}
              soloCantidades
              teclado
              celdas={tabla.celdas}
              tallas={tabla.tallas}
              colores={tabla.colores}
              excluidas={tabla.excluidas}
              cantidades={cantidades}
              onCantidad={(clave, valor) => setCantidades((c) => ({ ...c, [clave]: valor }))}
              preguntaCelda="Cuántas pides de"
              fantasma={(clave) => String(ofrecida.get(clave) ?? 0)}
              tituloDe={(clave) => `Te ofrecen ${ofrecida.get(clave) ?? 0}`}
            />
          </CampoGuiado>
        </div>
        <div data-guia="ofertas-taller-pedir.cierre" className="space-y-3">
          <CampoGuiado id="quien" guia={guia}>
            <ComboResponsable control={responsable} deshabilitado={cargando !== null} compacto />
          </CampoGuiado>
          <PieGuia guia={guia} listo="Todo listo para pedir." conFrase />
        </div>
        <div className="pie-hoja-fijo">
          <div className="pie-acciones border-t border-sand pt-3">
            {/* «No, gracias» responde (cierra la oferta): va solo a la izquierda, y «Cancelar» es la salida que no escribe nada (/milimetro 2026-12-10). */}
            <div className="pie-acciones-izq">
              <Boton type="button" onClick={() => void responder([])} cargando={cargando === "no"} textoCargando="Respondiendo…" disabled={cargando === "pedir"} data-guia="ofertas-taller-pedir.no">
                No, gracias
              </Boton>
            </div>
            <Boton type="button" peso="fantasma" onClick={onClose} disabled={cargando !== null}>
              Cancelar
            </Boton>
            <Boton
              type="submit"
              peso="primario"
              cargando={cargando === "pedir"}
              textoCargando="Pidiendo…"
              disabled={cargando === "no"}
              confirma={guia}
              title={guia.frase ?? undefined}
              className={guia.claseConfirmar}
            >
              {textoPedir(total)}
            </Boton>
          </div>
        </div>
      </form>
    </Modal>
  );
}

