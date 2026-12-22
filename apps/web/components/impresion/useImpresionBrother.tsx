"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { BotonCopiar } from "@/components/ui/BotonCopiar";
import { avisar } from "@/components/ui/Avisos";
import { useEsperando } from "@/components/ui/Espera";
import { equipoDelNavegador, recordarAyudanteListo } from "@/lib/ayudante-de-boletas";
import {
  avisoDelAyudante,
  COMANDO_INSTALAR,
  documentoParaAyudante,
  estadoDelAyudante,
  resultadoDeImpresion,
  seLePreguntaAlAyudante,
  URL_AYUDANTE,
  type EstadoAyudante,
  type PiezaImpresa,
} from "@/lib/mac-etiquetas";
import { sePuedeImprimirAqui } from "@/components/impresion/imprimirEnEstaVentana";

const sinSuscripcion = () => () => {};

/** Cómo terminó de mandarse la hoja. Por el ayudante (Mac o Windows) se sabe (`impreso` o `fallo`, y el hook ya lo avisó); por el diálogo del navegador
 *  solo se sabe que se cerró (`dialogo`): la persona pudo imprimir o cancelar, y la página no se entera de cuál. */
export type FinDeImpresion = "impreso" | "fallo" | "dialogo";

/** El diálogo del navegador, y cuándo se cerró. `afterprint` y no el retorno de `print()`: en Chrome `print()` espera al diálogo, pero no en todos
 *  los navegadores, y quien quite la hoja apenas vuelve `print()` la sacaría en blanco. */
const imprimirPorDialogo = () =>
  new Promise<FinDeImpresion>((listo) => {
    window.addEventListener("afterprint", () => listo("dialogo"), { once: true });
    window.print();
  });

/**
 * Mandar una hoja a la Brother (ADR-0180, ADR-0304): lo comparten las etiquetas de precio y los rótulos de anaquel (ADR-0366).
 *
 * Sin ayudante (Windows con el cuadro o `--kiosk-printing`, una Mac que no lo instaló) es `window.print()`: `globals.css` oculta todo
 * menos la hoja. Con el ayudante listo, la hoja se clona tal cual se ve y se le manda por HTTP local; el ayudante la pasa a PDF y la
 * imprime con el papel de la etiqueta (62 × 40,1). Los rótulos van en ese mismo papel (ADR-0366, act. 2026-10-09).
 * `prepararCopia` ajusta la copia antes de mandarla (la etiqueta la fija en su forma A).
 *
 * El ayudante empezó en la Mac (ADR-0304: Chrome le entrega la hoja girada a la Brother). Desde ADR-0750 (2026-12-21) también vive en
 * Windows, con el mismo contrato: imprime sin diálogo y sin pedir la ventana marcada `?ventana=etiquetas`. Lo que avisa que falta
 * instalarlo sigue siendo solo de la Mac (`avisoMac`): en Windows, sin ayudante, todo sigue como antes y la invitación la pone la guía.
 * En Windows estas pantallas son las que DESCUBREN al ayudante: al verlo listo marcan el equipo (`recordarAyudanteListo`) y desde ahí
 * el marco del ERP también le pregunta, y la estación de etiquetas aparece sin recargar. Sin la marca, el marco no pregunta.
 */
export function useImpresionBrother({
  idHoja,
  total,
  pieza,
  detalleEspera,
  prepararCopia,
}: {
  idHoja: string;
  total: number;
  pieza: PiezaImpresa;
  detalleEspera: string;
  prepararCopia?: (copia: HTMLElement) => void;
}) {
  // El portal de la hoja necesita `document`: en el servidor (y al hidratar) no hay hoja; en el navegador, sí.
  const montado = useSyncExternalStore(sinSuscripcion, () => true, () => false);
  // Una Mac (ADR-0304) o una computadora con Windows (ADR-0750) le preguntan a su ayudante local desde aquí; un celular o una tablet, no.
  const equipo = montado ? equipoDelNavegador() : null;
  const conAyudante = seLePreguntaAlAyudante(equipo, "pantalla", false);
  const esMac = equipo === "mac";
  const [ayudante, setAyudante] = useState<EstadoAyudante>("comprobando");
  const [enviando, setEnviando] = useState(false);
  useEsperando(enviando, { etiqueta: "Un momento", titulo: "Imprimiendo", detalle: detalleEspera });
  useEffect(() => {
    if (!conAyudante) return;
    let vigente = true;
    fetch(`${URL_AYUDANTE}/estado`, { cache: "no-store", signal: AbortSignal.timeout(2500) })
      .then((r) => r.json())
      .then((j) => {
        const estado = estadoDelAyudante(j);
        // Aunque la pantalla ya se haya ido: el equipo igual quedó visto con el ayudante listo (en Windows, la marca del marco).
        if (estado === "listo") recordarAyudanteListo();
        if (vigente) setAyudante(estado);
      })
      .catch(() => vigente && setAyudante("sin-ayudante"));
    return () => {
      vigente = false;
    };
  }, [conAyudante]);
  const porAyudante = conAyudante && ayudante === "listo";

  const imprimirPorAyudante = async (): Promise<FinDeImpresion> => {
    const nodo = document.getElementById(idHoja);
    if (!nodo) return "fallo";
    const copia = nodo.cloneNode(true) as HTMLElement;
    prepararCopia?.(copia);
    const estilos = Array.from(document.head.querySelectorAll('link[rel="stylesheet"], style, link[rel="preload"][as="font"]'), (n) => n.outerHTML);
    const documento = documentoParaAyudante({
      estilos,
      base: `${location.origin}/`,
      clases: `${document.documentElement.className} ${document.body.className}`.trim(),
      hoja: copia.outerHTML,
    });
    setEnviando(true);
    let status: number | null = null;
    let cuerpo: unknown = null;
    try {
      const r = await fetch(`${URL_AYUDANTE}/imprimir`, { method: "POST", headers: { "Content-Type": "text/html" }, body: documento });
      status = r.status;
      cuerpo = await r.json().catch(() => null);
    } catch {
      status = null;
    } finally {
      setEnviando(false);
    }
    const res = resultadoDeImpresion(status, cuerpo, total, pieza);
    if (res.ok) avisar.exito(res.texto);
    else avisar.error(res.texto, { detalle: res.detalle });
    return res.ok ? "impreso" : "fallo";
  };
  // Por el cuadro, la etiqueta sale en la impresora de ESTA ventana: en «CAYLA Caja» sería la térmica (`lib/ventana-de-impresion.ts`).
  const mandar = (): Promise<FinDeImpresion> =>
    porAyudante ? imprimirPorAyudante() : sePuedeImprimirAqui("etiqueta") ? imprimirPorDialogo() : Promise.resolve("fallo");

  return {
    montado,
    porAyudante,
    enviando,
    /** Lo que muestra la pantalla si esta Mac no puede imprimir por el ayudante (`null` = puede, o no es una Mac). En Windows siempre
     *  `null`: el aviso habla de la Mac y de Terminal, y sin ayudante Windows imprime como siempre (ADR-0750). */
    avisoMac: esMac ? avisoDelAyudante(ayudante) : null,
    /** El aviso trae la línea de Terminal: falta instalarlo o hay que reinstalarlo para tener la versión nueva. */
    instalar: esMac && ayudante === "sin-ayudante",
    /** Ya se sabe por dónde sale la hoja. Con ayudante posible (Mac o Windows) se averigua al montar (¿está el ayudante?): quien imprime
     *  apenas se abre su hoja espera esto, o un toque muy rápido se iría por el diálogo de Chrome (en la Mac saca la etiqueta larga). */
    sabeComoImprimir: montado && (!conAyudante || ayudante !== "comprobando"),
    imprimir: () => void mandar(),
    /** Lo mismo, para quien sigue después de imprimir (la hoja de Recibir que vuelve al conteo): avisa cómo terminó. */
    imprimirYSaber: mandar,
  };
}

/**
 * Una Mac que todavía no imprime por el ayudante (ADR-0304). A la vista, UNA línea que dice que sí se puede imprimir (por el
 * diálogo de Chrome) y qué falta para la medida exacta; el detalle técnico —Terminal y la línea que se pega— vive bajo
 * «Ver cómo» (Formidable de Rótulos, 2026-10-09: el párrafo entero, arriba de todo, dejaba a la colaboradora con la duda de
 * si podía imprimir). Lo comparten Etiquetas de precio y Rótulos.
 */
export function AvisoAyudanteMac({
  resumen,
  titulo,
  detalle,
  instalar,
  mientras,
}: {
  resumen: string;
  titulo: string;
  detalle: string;
  instalar: boolean;
  mientras: string;
}) {
  const [abierto, setAbierto] = useState(false);
  return (
    <div role="status" className="nota-cayla space-y-2">
      <p>
        {resumen}{" "}
        <button type="button" className="btn-cayla btn-enlace" aria-expanded={abierto} onClick={() => setAbierto((a) => !a)}>
          {abierto ? "Ocultar" : "Ver cómo"}
        </button>
      </p>
      {abierto && (
        <>
          <p>
            <b>{titulo}.</b> {detalle}
          </p>
          {instalar && (
            <div className="flex flex-wrap items-center gap-2">
              <code className="select-all break-all rounded-sm bg-papel px-2 py-1 font-mono text-xs text-tinta">{COMANDO_INSTALAR}</code>
              {/* Copiar es la pieza del sistema (ronda 13): junto a la línea, el ícono que la copia. */}
              <BotonCopiar forma="icono" texto={COMANDO_INSTALAR} que="la línea" alCopiar={() => avisar.exito("Línea copiada", { detalle: "Pégala en Terminal y presiona Enter." })} />
            </div>
          )}
          <p className="text-xs">{mientras}</p>
        </>
      )}
    </div>
  );
}
