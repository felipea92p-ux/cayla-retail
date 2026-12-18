"use client";

import { useState } from "react";
import { ExternalLink, PackageX, Signpost } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Boton } from "@/components/ui/campos";
import { Casilla } from "@/components/ui/Casilla";
import { PieAcciones } from "@/components/ui/PieAcciones";
import { Aviso, AvisoNoSeDeshace } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { TarjetasOpcion } from "@/components/guia-remision/TarjetasOpcion";
import { useResponsable } from "@/lib/useResponsable";
import { sePuedeConfirmar, type CampoDeGuia } from "@/lib/guia-campos";
import { MOTIVOS_DE_BAJA, URL_SUNAT_OPERACIONES_EN_LINEA, type MotivoDeBaja } from "@/lib/guias-remision-reglas";

// «Dar de baja» una guía aceptada (20261217224000). La baja de una guía de remisión electrónica se hace SOLO en SUNAT Operaciones en Línea, con
// la clave SOL (RS 255-2015, art. 8): ni Lucode ni ningún servicio la mandan. Esta hoja ANOTA en el ERP que ya se hizo allá, para que la guía
// deje de valer aquí y el traslado pueda sacar otra (sale con el número siguiente). Pide los dos casos que SUNAT acepta, que la persona diga
// que ya la dio de baja allá y quién lo anota.

const ICONO: Record<MotivoDeBaja, React.ReactNode> = {
  no_se_inicio: <PackageX aria-hidden className="h-5 w-5" />,
  cambio_destinatario: <Signpost aria-hidden className="h-5 w-5" />,
};

export function HojaBajaGuia({
  guiaId,
  numero,
  alCambiar,
  onClose,
}: {
  guiaId: string;
  /** «T003-2». */
  numero: string;
  /** La guía cambió: la pantalla se vuelve a leer y sale el aviso (la hoja ya estará cerrada). */
  alCambiar: (aviso: () => void) => void;
  onClose: () => void;
}) {
  const responsable = useResponsable();
  const [motivo, setMotivo] = useState<MotivoDeBaja | "">("");
  const [hechaEnSunat, setHechaEnSunat] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorHoja, setErrorHoja] = useState<string | null>(null);

  const campos: CampoDeGuia[] = [
    { id: "motivo", nombre: "Por qué", requerido: true, hecho: motivo !== "", pendiente: "Elige por qué se dio de baja." },
    { id: "sunat", nombre: "Hecha en SUNAT", requerido: true, hecho: hechaEnSunat, pendiente: "Primero dala de baja en SUNAT y márcalo aquí." },
    { id: "responsable", nombre: "Quién la anota", requerido: true, hecho: responsable.listo, pendiente: responsable.motivo ?? "Elige quién hace esta operación." },
  ];
  const guia = useGuiaCampos(campos);

  async function anotar(e: React.FormEvent, cerrar: () => void) {
    e.preventDefault();
    setErrorHoja(null);
    if (!guia.revisar() || !sePuedeConfirmar(guia.campos) || enviando) return;
    setEnviando(true);
    let r: Response;
    try {
      r = await fetch("/api/lucode/guia/baja", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...responsable.encabezados() },
        body: JSON.stringify({ guia_id: guiaId, motivo }),
      });
    } catch {
      setEnviando(false);
      setErrorHoja("No hay conexión. La baja no se anotó: intenta de nuevo cuando vuelva.");
      return;
    }
    const cuerpo = (await r.json().catch(() => ({}))) as { error?: string; pista?: string | null };
    setEnviando(false);
    responsable.despues(r.status === 403 ? { message: cuerpo.error ?? null, hint: cuerpo.pista ?? null } : null);
    if (!r.ok) {
      setErrorHoja(cuerpo.error ?? "No se pudo anotar la baja.");
      return;
    }
    alCambiar(() => avisar.exito(`Guía ${numero} dada de baja`, { detalle: "Ya puedes emitir otra: sale con el número siguiente." }));
    cerrar();
  }

  return (
    <Modal titulo={`Dar de baja la guía ${numero}`} subtitulo="Se hace en SUNAT; aquí la anotas." onClose={onClose} tamano="mediana" bloqueado={enviando}>
      {(cerrar) => (
        <form onSubmit={(e) => void anotar(e, cerrar)} onKeyDown={enterNoGuarda} className="space-y-5">
          <p className="text-sm text-secundario">
            SUNAT solo deja darla de baja en{" "}
            <a href={URL_SUNAT_OPERACIONES_EN_LINEA} target="_blank" rel="noreferrer" className="btn-enlace inline-flex items-center gap-1">
              SUNAT Operaciones en Línea
              <ExternalLink aria-hidden className="h-3.5 w-3.5" />
            </a>
            , con la clave SOL.
          </p>

          <CampoGuiado id="motivo" guia={guia} titulo="Por qué">
            <div>
              <TarjetasOpcion
                etiqueta="Por qué se dio de baja"
                ancho="ancho"
                valor={motivo}
                onValor={(v) => setMotivo(v === "no_se_inicio" || v === "cambio_destinatario" ? v : "")}
                opciones={MOTIVOS_DE_BAJA.map((m) => ({ valor: m.clave, titulo: m.texto, linea: m.linea, icono: ICONO[m.clave] }))}
                deshabilitado={enviando}
              />
            </div>
          </CampoGuiado>

          <CampoGuiado id="sunat" guia={guia}>
            <label className="flex cursor-pointer items-center gap-3 text-sm text-tinta">
              <Casilla marcada={hechaEnSunat} onCambio={() => setHechaEnSunat((v) => !v)} etiqueta="Ya la di de baja en SUNAT" disabled={enviando} />
              Ya la di de baja en SUNAT
            </label>
          </CampoGuiado>

          <CampoGuiado id="responsable" guia={guia}>
            <ComboResponsable control={responsable} deshabilitado={enviando} />
          </CampoGuiado>

          {errorHoja && (
            <Aviso tono="error" enfocable>
              {errorHoja}
            </Aviso>
          )}
          <AvisoNoSeDeshace />
          <div className="pie-hoja-fijo flex flex-wrap items-center gap-x-4 gap-y-2 pt-3">
            <div className="min-w-0 flex-1 max-sm:basis-full">
              <PieGuia guia={guia} listo="Listo para anotar la baja." />
            </div>
            <PieAcciones>
              <Boton type="button" onClick={cerrar} disabled={enviando}>
                Cancelar
              </Boton>
              <Boton type="submit" peso="primario" cargando={enviando} textoCargando="Anotando…" confirma={guia} title={guia.frase ?? undefined} className={guia.claseConfirmar}>
                Anotar la baja
              </Boton>
            </PieAcciones>
          </div>
        </form>
      )}
    </Modal>
  );
}
