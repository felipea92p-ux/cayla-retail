"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Modal } from "@/components/ui/Modal";
import { Boton } from "@/components/ui/campos";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { CamposPrenda } from "@/components/consignacion/CamposPrenda";
import { useResponsable } from "@/lib/useResponsable";
import { fraseDelErrorAlCambiar, hayCambios, prendaEnFormaDe, prendaLista, type PrendaConsignada, type PrendaEnForma } from "@/lib/consignacion-reglas";
import { camposGuiaCorregir } from "@/lib/consignacion-guia";
import { preciosSugeridos } from "@/lib/sugerencias-consignacion";
import { corregirPrendaConsignada } from "@/lib/consignacion-acciones";
import type { ListasPrendaLibre } from "@/lib/prenda-sin-registrar-reglas";

/**
 * Corregir una prenda en consignación que sigue en tienda (ADR-0751): lo que se etiquetó mal —categoría, talla, color o precio—, con los
 * mismos campos de «Etiquetar». Al guardar sale su etiqueta de nuevo (`onCorregida`), con el mismo código: la de antes deja de valer.
 */
export function CorregirPrendaModal({
  prenda,
  ubicacionId,
  sede,
  listas,
  enTienda,
  onCerrar,
  onCorregida,
}: {
  prenda: PrendaConsignada;
  ubicacionId: string;
  sede: string;
  listas: ListasPrendaLibre;
  /** De ellas salen los precios ya usados en la categoría. */
  enTienda: readonly PrendaConsignada[];
  onCerrar: () => void;
  /** La prenda corregida, para imprimir su etiqueta nueva. */
  onCorregida: (prenda: PrendaConsignada) => void;
}) {
  const router = useRouter();
  const responsable = useResponsable({ ubicacionId, etiqueta: sede });
  const [forma, setForma] = useState<PrendaEnForma>(() => prendaEnFormaDe(prenda));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const guia = useGuiaCampos(camposGuiaCorregir(forma, responsable));
  const sugeridos = preciosSugeridos(forma.categoriaId, [], enTienda);
  const cambio = hayCambios(prenda, forma);

  async function guardar() {
    const lista = prendaLista(forma);
    if (!lista) return;
    // Sin cambios no hay nada que corregir (ni etiqueta que reimprimir): se cierra como si nada.
    if (!cambio) {
      onCerrar();
      return;
    }
    setGuardando(true);
    setError(null);
    const { prenda: corregida, error: fallo } = await corregirPrendaConsignada({ prendaId: prenda.id, forma: lista }, responsable.firma());
    setGuardando(false);
    responsable.despues(fallo);
    if (fallo || !corregida) {
      setError(fraseDelErrorAlCambiar(fallo, "corregir"));
      return;
    }
    avisar.exito(`${corregida.codigo} quedó corregida.`);
    onCorregida(corregida);
    router.refresh();
    onCerrar();
  }

  return (
    // `focoEnLaHoja`: el primer campo es un combo, que abre su lista al recibir el foco; lo que se corrige casi siempre es el precio (ADR-0263).
    <Modal titulo={`Corregir ${prenda.codigo}`} subtitulo="Su etiqueta sale de nuevo con lo corregido." tamano="mediana" onClose={onCerrar} bloqueado={guardando} focoEnLaHoja>
      <form
        className="space-y-4"
        onKeyDown={enterNoGuarda}
        onSubmit={(e) => {
          e.preventDefault();
          void guardar();
        }}
      >
        <CamposPrenda prenda={forma} onCambio={setForma} guia={guia} listas={listas} sugeridos={sugeridos} />
        <CampoGuiado id="responsable" guia={guia}>
          <ComboResponsable control={responsable} deshabilitado={guardando} />
        </CampoGuiado>
        {error && (
          <Aviso tono="error" titulo="No se corrigió">
            {error}
          </Aviso>
        )}
        <div className="pie-hoja-fijo flex flex-wrap items-center gap-x-3 gap-y-2 pt-2">
          <PieGuia guia={guia} listo={cambio ? "Todo listo para corregir." : "Todavía no cambiaste nada."} />
          <div className="ml-auto pie-acciones">
            <Boton type="button" onClick={onCerrar}>
              Cancelar
            </Boton>
            <Boton type="submit" peso="primario" cargando={guardando} confirma={guia} className={guia.claseConfirmar}>
              Guardar y reimprimir
            </Boton>
          </div>
        </div>
      </form>
    </Modal>
  );
}
