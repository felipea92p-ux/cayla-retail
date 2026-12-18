"use client";

import { useEffect, useRef } from "react";
import { Boton } from "@/components/ui/campos";
import { PieAcciones } from "@/components/ui/PieAcciones";
import { Aviso } from "@/components/ui/Aviso";
import { Chip } from "@/components/ui/Chip";
import { BotonDescargar } from "@/components/ui/BotonDescargar";
import { BotonImprimir } from "@/components/ui/BotonImprimir";
import { rutaParaImprimirGuia } from "@/lib/traslados-guia-reglas";

/** Lo que contestó SUNAT a la guía recién emitida (o que todavía no contesta). */
export type ResultadoDeEmitir = {
  guiaId: string;
  numero: string;
  estado: string;
  pdfUrl: string | null;
  entorno: string | null;
  motivoRechazo: string | null;
};

/**
 * Lo que la hoja de emitir muestra cuando SUNAT ya contestó (Felipe 2026-12-17: «que aparezca el éxito y el botón para descargar el PDF»):
 * aceptada, con su PDF a un toque; rechazada, con el motivo; o todavía en trámite si el tope de espera llegó antes que la respuesta. La hoja
 * no se cierra sola: la cierra «Listo», y recién ahí la pantalla de atrás se vuelve a leer.
 */
export function ResultadoDeGuia({ resultado, cerrar }: { resultado: ResultadoDeEmitir; cerrar: () => void }) {
  const aceptada = resultado.estado === "aceptado";
  const rechazada = resultado.estado === "rechazado";
  const dePrueba = resultado.entorno === "sandbox";
  // Un solo botón negro en el pie: el PDF si Lucode lo dejó; si no, imprimir (solo una guía con valor legal, como en la pantalla de la guía);
  // y en una de prueba sin PDF, «Listo».
  const imprimirManda = !resultado.pdfUrl && resultado.entorno === "produccion";
  const listoManda = !resultado.pdfUrl && !imprimirManda;
  // Al salir el resultado, el foco va al botón que manda: con teclado, Enter basta (auditoría al milímetro del 2026-12-17).
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controles = caja.current?.querySelectorAll<HTMLElement>("a[href], button");
    if (!controles?.length) return;
    const principal = aceptada && listoManda ? controles[0] : controles[controles.length - 1];
    // Mientras el loader está a la vista, lo de atrás es `inert` y no recibe el foco: se le da cuando el loader lo suelta.
    const tapado = principal.closest("[inert]");
    if (!tapado) return principal.focus({ preventScroll: true });
    const alSoltar = new MutationObserver(() => {
      if (tapado.hasAttribute("inert")) return;
      alSoltar.disconnect();
      principal.focus({ preventScroll: true });
    });
    alSoltar.observe(tapado, { attributes: true, attributeFilter: ["inert"] });
    return () => alSoltar.disconnect();
  }, [aceptada, listoManda]);
  return (
    <div ref={caja} className="space-y-6">
      {aceptada ? (
        <Aviso tono="exito" titulo="SUNAT aceptó la guía">
          {dePrueba ? <Chip tono="ambar">De prueba (sin valor legal)</Chip> : null}
        </Aviso>
      ) : rechazada ? (
        <Aviso tono="error" titulo="SUNAT rechazó la guía">
          {resultado.motivoRechazo ? `${resultado.motivoRechazo} ` : ""}
          Corrígela: sale con el número siguiente.
        </Aviso>
      ) : (
        <Aviso tono="info" titulo="SUNAT todavía no contesta">
          El sistema le sigue preguntando solo.
        </Aviso>
      )}

      <PieAcciones className="pie-hoja-fijo pt-2">
        {aceptada ? (
          <>
            <Boton type="button" peso={listoManda ? "primario" : "fantasma"} onClick={cerrar}>
              Listo
            </Boton>
            <BotonImprimir href={rutaParaImprimirGuia(resultado.guiaId)} peso={imprimirManda ? "primario" : "fantasma"} title="Con el papel de CAYLA">
              Imprimir la guía
            </BotonImprimir>
            {resultado.pdfUrl && (
              <BotonDescargar href={`/api/lucode/guia/pdf?id=${resultado.guiaId}`} peso="primario">
                Descargar PDF
              </BotonDescargar>
            )}
          </>
        ) : (
          <Boton type="button" peso="primario" onClick={cerrar}>
            Entendido
          </Boton>
        )}
      </PieAcciones>
    </div>
  );
}
