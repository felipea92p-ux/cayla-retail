"use client";

import { repreguntarAlAyudante } from "@/lib/ayudante-de-boletas";
import { documentoParaAyudante, resultadoDeImpresion, URL_AYUDANTE } from "@/lib/mac-etiquetas";

/** El atributo del body con que `globals.css` deja salir solo la hoja de la estación (la de la pantalla, si hay una, se esconde). */
const IMPRIME_LA_ESTACION = "data-imprime-la-estacion";
/** Lo más que se espera a que el navegador diga que terminó de imprimir. Con `--kiosk-printing` es un instante; sin respuesta, se da por no salida. */
const ESPERA_IMPRESION_MS = 30_000;

/**
 * Imprime la hoja de etiquetas de la estación del almacén SIN cuadro, sin loader y sin avisos: la estación trabaja sola, con la pantalla del
 * almacén ocupada en otra cosa (2026-12-21). Responde si salió; si no, la estación devuelve la tanda a la cola.
 *
 * - En la computadora cuyo ayudante ve la Brother —la Mac (ADR-0304) o, desde ADR-0750 (2026-12-21), Windows—: la hoja se clona y se
 *   le manda por HTTP local, como «Imprimir» en Etiquetas. Sale aunque la pestaña no se vea.
 * - Sin ayudante, en la ventana de etiquetas de Windows (`--kiosk-printing`, ADR-0670): `window.print()` sale directo a la Brother, la
 *   última impresora que usó ese perfil, con su papel. La estación solo trabaja ahí (`estacionDeEtiquetasActiva`): en una ventana sin
 *   esa opción, el cuadro se abriría solo.
 */
export async function imprimirEtiquetasSinCuadro({ hoja, porAyudante }: { hoja: HTMLElement; porAyudante: boolean }): Promise<boolean> {
  if (porAyudante) {
    const copia = hoja.cloneNode(true) as HTMLElement;
    // Por el ayudante (Mac o Windows) la página SÍ mide 62 × 40,1 y nadie la vuelve a girar: va con la forma A, como en Etiquetas de precio.
    copia.setAttribute("data-modo", "girada");
    // Sin la marca de la estación: en el documento del ayudante es la única hoja, y `globals.css` esconde una hoja de estación
    // cuando el `<body>` no lleva `data-imprime-la-estacion` (que no viaja). Con la marca, Chrome sacaba una página carta en blanco
    // (Tienda TRU, 2026-12-21).
    copia.removeAttribute("data-estacion");
    const estilos = Array.from(document.head.querySelectorAll('link[rel="stylesheet"], style, link[rel="preload"][as="font"]'), (n) => n.outerHTML);
    const documento = documentoParaAyudante({
      estilos,
      base: `${location.origin}/`,
      clases: `${document.documentElement.className} ${document.body.className}`.trim(),
      hoja: copia.outerHTML,
    });
    try {
      const r = await fetch(`${URL_AYUDANTE}/imprimir`, { method: "POST", headers: { "Content-Type": "text/html" }, body: documento });
      const cuerpo: unknown = await r.json().catch(() => null); // relleno-a-proposito: sin cuerpo legible, `resultadoDeImpresion` lo da por no salida
      const ok = resultadoDeImpresion(r.status, cuerpo, 1).ok;
      if (!ok) repreguntarAlAyudante();
      return ok;
    } catch {
      // relleno-a-proposito: el ayudante no respondió (se detuvo, la computadora cambió): la tanda vuelve a la cola y la computadora vuelve a preguntar si sigue siendo la estación.
      repreguntarAlAyudante();
      return false;
    }
  }

  document.body.setAttribute(IMPRIME_LA_ESTACION, "");
  try {
    return await new Promise<boolean>((listo) => {
      const reloj = window.setTimeout(() => listo(false), ESPERA_IMPRESION_MS);
      window.addEventListener(
        "afterprint",
        () => {
          window.clearTimeout(reloj);
          listo(true);
        },
        { once: true },
      );
      window.print();
    });
  } finally {
    document.body.removeAttribute(IMPRIME_LA_ESTACION);
  }
}
