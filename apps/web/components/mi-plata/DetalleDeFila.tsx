"use client";

import { useState, type RefObject } from "react";
import { Chip } from "@/components/ui/Chip";
import { Modal } from "@/components/ui/Modal";
import { BotonEditar } from "@/components/ui/BotonEditar";
import { CorreccionesDeCompra } from "./CorreccionesDeCompra";
import { HojaCorregirCompra } from "./HojaCorregirCompra";
import { HojaCorregirGasto } from "./HojaCorregirGasto";
import { queHaraCompras, type MovimientoCompradora } from "@/lib/mi-plata-reglas";
import { cuandoFue } from "@/lib/mis-compras-hojas-reglas";

/** La hoja de algo anotado que no se ve en la mesa (un gasto, la plata que dieron, una compra de otra ronda): cuánto, sus datos y qué hará Compras. */
export function DetalleDeFila({ m, hoy, onClose, volverA }: { m: MovimientoCompradora; hoy: string; onClose: () => void; volverA: RefObject<HTMLElement | null> }) {
  // Corregir una compra (ADR-0561): una compra que Compras aún no completa. «Corregir» cambia esta hoja por la de corregir (nunca una hoja sobre
  // otra: el «atrás» del teléfono cierra de a una); la base vuelve a decidir al abrirla (ronda abierta, sin envíos que lo impidan…).
  const [corrigiendo, setCorrigiendo] = useState(false);
  const corregible = m.tipo === "compra" && m.estado.pendiente && m.compraId !== undefined;
  // Y un gasto de «otra cosa» (ADR-0572): igual, mientras Compras no lo revise. La hoja le dice por qué si la base ya no lo deja (ronda cerrada…).
  const gastoCorregible = m.tipo === "gasto" && m.estado.pendiente && m.gastoId !== undefined;
  if (corrigiendo && m.compraId) return <HojaCorregirCompra papelId={m.compraId} onClose={onClose} volverA={volverA} />;
  if (corrigiendo && m.gastoId) return <HojaCorregirGasto gastoId={m.gastoId} onClose={onClose} volverA={volverA} />;
  return (
    <Modal titulo={m.titulo} subtitulo={cuandoFue(m.creadoEn, hoy) || undefined} onClose={onClose} variante="hoja" tamano="mediana" conCerrar alCerrarEnfocar={volverA}>
      <div className="mch">
        <p className="mch-suelto">
          <strong className="mch-cifra">
            {m.entra ? "+" : "−"}
            {m.monto}
          </strong>
          <Chip tono={m.estado.pendiente ? "pizarra" : "verde"} versalitas={false} title={m.estado.detalle}>
            {m.estado.texto}
          </Chip>
        </p>
        <dl className="mch-datos">
          {m.datos.map((d) => (
            <div key={d.rotulo} className="contents">
              <dt>{d.rotulo}</dt>
              <dd>{d.valor}</dd>
            </div>
          ))}
        </dl>
        <p className="mch-nota">{queHaraCompras(m)}</p>
        {m.compraId && <CorreccionesDeCompra papelId={m.compraId} />}
        {m.gastoId && <CorreccionesDeCompra gastoId={m.gastoId} />}
        {(corregible || gastoCorregible) && (
          <div className="pie-hoja-fijo pie-acciones">
            <BotonEditar onClick={() => setCorrigiendo(true)}>{corregible ? "Corregir esta compra" : "Corregir este gasto"}</BotonEditar>
          </div>
        )}
      </div>
    </Modal>
  );
}
