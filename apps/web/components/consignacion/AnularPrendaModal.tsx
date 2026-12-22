"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Modal } from "@/components/ui/Modal";
import { Boton, CampoTexto } from "@/components/ui/campos";
import { Aviso, AvisoNoSeDeshace } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { useResponsable } from "@/lib/useResponsable";
import { fraseDelErrorAlCambiar, MAX_MOTIVO_ANULAR, MOTIVOS_ANULAR, motivoDeAnular, type MotivoAnular, type PrendaConsignada } from "@/lib/consignacion-reglas";
import { camposGuiaAnular } from "@/lib/consignacion-guia";
import { anularPrendaConsignada } from "@/lib/consignacion-acciones";

/**
 * Anular la etiqueta de una prenda en consignación hecha por error (ADR-0751): una de más, una prenda que no era. La prenda deja de estar en
 * tienda y su código no se vuelve a usar. El mismo día la anula quien etiqueta; de otro día, solo el líder (la base lo decide; el menú ya lo
 * avisa). Es la acción principal de esta hoja, así que va en negro, con «No se puede deshacer» justo encima (ADR-0358, «Lo peligroso»).
 */
export function AnularPrendaModal({
  prenda,
  ubicacionId,
  sede,
  onCerrar,
}: {
  prenda: PrendaConsignada;
  ubicacionId: string;
  sede: string;
  onCerrar: () => void;
}) {
  const router = useRouter();
  const responsable = useResponsable({ ubicacionId, etiqueta: sede });
  const [elegido, setElegido] = useState<MotivoAnular | null>(null);
  const [escrito, setEscrito] = useState("");
  const [anulando, setAnulando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guia = useGuiaCampos(camposGuiaAnular({ elegido, escrito }, responsable));

  async function anular() {
    setAnulando(true);
    setError(null);
    const { error: fallo } = await anularPrendaConsignada({ prendaId: prenda.id, motivo: motivoDeAnular(elegido, escrito) }, responsable.firma());
    setAnulando(false);
    responsable.despues(fallo);
    if (fallo) {
      setError(fraseDelErrorAlCambiar(fallo, "anular"));
      return;
    }
    avisar.exito(`La etiqueta ${prenda.codigo} quedó anulada.`);
    router.refresh();
    onCerrar();
  }

  return (
    <Modal titulo={`Anular ${prenda.codigo}`} subtitulo="Para una etiqueta hecha por error: la prenda deja de estar en la tienda." onClose={onCerrar} bloqueado={anulando}>
      <form
        className="space-y-4"
        onKeyDown={enterNoGuarda}
        onSubmit={(e) => {
          e.preventDefault();
          void anular();
        }}
      >
        <CampoGuiado id="motivo" guia={guia} titulo="¿Por qué se anula?" retiene="fila">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Motivo">
            {MOTIVOS_ANULAR.map((m) => (
              <button key={m} type="button" className="pildora-cayla" aria-pressed={elegido === m} onClick={() => setElegido(m)}>
                {m}
              </button>
            ))}
          </div>
          {elegido === "Otro" && (
            <div className="mt-3">
              <CampoTexto caja etiqueta="El motivo" value={escrito} onChange={(e) => setEscrito(e.target.value)} maxLength={MAX_MOTIVO_ANULAR} autoFocus />
            </div>
          )}
        </CampoGuiado>
        <CampoGuiado id="responsable" guia={guia}>
          <ComboResponsable control={responsable} deshabilitado={anulando} />
        </CampoGuiado>
        {error && (
          <Aviso tono="error" titulo="No se anuló">
            {error}
          </Aviso>
        )}
        <AvisoNoSeDeshace />
        <div className="pie-hoja-fijo flex flex-wrap items-center gap-x-3 gap-y-2 pt-2">
          <PieGuia guia={guia} listo="Todo listo para anular." />
          <div className="ml-auto pie-acciones">
            <Boton type="button" onClick={onCerrar}>
              Cancelar
            </Boton>
            <Boton type="submit" peso="primario" cargando={anulando} textoCargando="Anulando…" confirma={guia} className={guia.claseConfirmar}>
              Anular etiqueta
            </Boton>
          </div>
        </div>
      </form>
    </Modal>
  );
}
