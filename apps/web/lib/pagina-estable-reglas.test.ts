import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { esCambioDeVista, esChangeInmediatoAlClic, esContinuacionDeTecleo, flotaSobreOtraSuperficie, puedeSoltar, reservaNecesaria, sinReservaPorZona } from "./pagina-estable-reglas";

// Página de 2000 px, se ven 800: abajo del todo el scroll vale 1200.
const alFondo = { arriba: 1200, alto: 2000, visible: 800 };

describe("reservaNecesaria", () => {
  it("reserva lo que el navegador recortó cuando la página se acorta estando al fondo", () => {
    // Un bloque de 150 px desaparece: el nuevo final obliga a subir 150.
    expect(reservaNecesaria(alFondo, { arriba: 1050, alto: 1850, visible: 800 })).toBe(150);
  });

  it("solo reserva lo recortado, no todo lo que se acortó, si la vista no estaba al fondo", () => {
    // Estaba 100 px por encima del final; se van 150: el navegador solo recorta 50.
    const casiAlFondo = { arriba: 1100, alto: 2000, visible: 800 };
    expect(reservaNecesaria(casiAlFondo, { arriba: 1050, alto: 1850, visible: 800 })).toBe(50);
  });

  it("no hace nada si la página se acortó pero la vista no se movió (había aire abajo)", () => {
    const arriba = { arriba: 300, alto: 2000, visible: 800 };
    expect(reservaNecesaria(arriba, { arriba: 300, alto: 1850, visible: 800 })).toBe(0);
  });

  it("no hace nada si la página creció", () => {
    expect(reservaNecesaria(alFondo, { arriba: 1200, alto: 2100, visible: 800 })).toBe(0);
  });

  it("respeta un scroll pedido por el código (volver arriba, ir a un campo con error)", () => {
    // Subió y además se acortó, pero la vista no quedó pegada al final: no fue un recorte.
    expect(reservaNecesaria(alFondo, { arriba: 0, alto: 1850, visible: 800 })).toBe(0);
    expect(reservaNecesaria(alFondo, { arriba: 600, alto: 1850, visible: 800 })).toBe(0);
  });
});

// La red (ADR-0185, act. 2026-11-05): si volver adonde estaba la vista la dejaría casi sin contenido, lo que se veía ya no existe. Las cifras de
// los dos primeros casos son las medidas en Devoluciones a 375 px, con clic real, cuando el flujo todavía no declaraba su cambio de vista.
describe("esCambioDeVista", () => {
  const celular = 812;

  it("registrar una devolución: lo que queda acaba 393 px por encima de donde estaba la vista", () => {
    expect(esCambioDeVista({ arriba: 1351, alto: 2163, visible: celular }, { arriba: 147, alto: 958, visible: celular })).toBe(true);
  });

  it("entrar a un flujo desde abajo de una lista larga", () => {
    expect(esCambioDeVista({ arriba: 2198, alto: 3975, visible: celular }, { arriba: 221, alto: 1033, visible: celular })).toBe(true);
  });

  it("un bloque que se acorta y deja contenido a la vista sigue siendo un bloque: se reserva como siempre", () => {
    // La casilla de la verificación de ADR-0185: quita 276 px al fondo y quedan 524 px de contenido.
    expect(esCambioDeVista({ arriba: 1200, alto: 2000, visible: 800 }, { arriba: 924, alto: 1724, visible: 800 })).toBe(false);
    // Todos los recortes de las pruebas de `reservaNecesaria`.
    expect(esCambioDeVista(alFondo, { arriba: 1050, alto: 1850, visible: 800 })).toBe(false);
    expect(esCambioDeVista({ arriba: 1100, alto: 2000, visible: 800 }, { arriba: 1050, alto: 1850, visible: 800 })).toBe(false);
  });

  it("no alcanza para todo: con 445 px a la vista no salta, y por eso un flujo sigue declarando su cambio de vista", () => {
    // Entrar a un flujo con dos resultados: el título del paso quedaba fuera aunque hubiera contenido.
    expect(esCambioDeVista({ arriba: 588, alto: 1915, visible: celular }, { arriba: 221, alto: 1033, visible: celular })).toBe(false);
  });

  it("el borde: exactamente un cuarto de lo visible todavía se reserva; menos, ya no", () => {
    const alClic = { arriba: 1200, alto: 2400, visible: 800 };
    expect(esCambioDeVista(alClic, { arriba: 600, alto: 1400, visible: 800 })).toBe(false);
    expect(esCambioDeVista(alClic, { arriba: 599, alto: 1399, visible: 800 })).toBe(true);
  });

  it("el aire ya reservado no cuenta como contenido", () => {
    // De los 1800 px de alto, 600 son aire de un clic anterior: el contenido real acaba justo donde estaba la vista.
    const alClic = { arriba: 1200, alto: 2000, visible: 800 };
    const ahora = { arriba: 1000, alto: 1800, visible: 800 };
    expect(esCambioDeVista(alClic, ahora)).toBe(false);
    expect(esCambioDeVista(alClic, ahora, 600)).toBe(true);
  });

  it("si nada se acortó, no hay nada que decidir", () => {
    expect(esCambioDeVista(alFondo, alFondo)).toBe(false);
    expect(esCambioDeVista({ arriba: 1200, alto: 1300, visible: 800 }, { arriba: 1200, alto: 1300, visible: 800 })).toBe(false);
  });

  it("también vale dentro de una hoja: se mide contra lo que se ve de ella", () => {
    expect(esCambioDeVista({ arriba: 900, alto: 1400, visible: 500 }, { arriba: 200, alto: 700, visible: 500 })).toBe(true);
    expect(esCambioDeVista({ arriba: 900, alto: 1400, visible: 500 }, { arriba: 780, alto: 1280, visible: 500 })).toBe(false);
  });
});

describe("puedeSoltar", () => {
  it("no suelta mientras el aire reservado se ve", () => {
    // Con 150 reservados y la vista al fondo, el aire está en pantalla.
    expect(puedeSoltar({ arriba: 1200, alto: 2000, visible: 800 }, 150)).toBe(false);
  });

  it("suelta cuando la persona subió lo suficiente para que el aire quede fuera de la vista", () => {
    expect(puedeSoltar({ arriba: 1050, alto: 2000, visible: 800 }, 150)).toBe(true);
    expect(puedeSoltar({ arriba: 400, alto: 2000, visible: 800 }, 150)).toBe(true);
  });
});

// 2026-09-25 — cobertura del buscador con filtrado en vivo (evento `input`, antes fuera del radar de
// PaginaEstable) y del microtask que se adelanta al ResizeObserver: ver PaginaEstable.tsx.
describe("esChangeInmediatoAlClic", () => {
  it("ignora un change pegado a un clic muy reciente (<300ms): ese clic ya abrió la vigilancia", () => {
    expect(esChangeInmediatoAlClic("change", 50)).toBe(true);
    expect(esChangeInmediatoAlClic("change", 299)).toBe(true);
  });

  it("un change que llega 300ms o más después del clic sí abre su propia vigilancia (select con teclado)", () => {
    expect(esChangeInmediatoAlClic("change", 300)).toBe(false);
    expect(esChangeInmediatoAlClic("change", 5000)).toBe(false);
  });

  it("nunca ignora un click, sin importar el tiempo", () => {
    expect(esChangeInmediatoAlClic("click", 10)).toBe(false);
  });

  it("sin vigilancia previa (null), no hay clic reciente que lo cubra", () => {
    expect(esChangeInmediatoAlClic("change", null)).toBe(false);
  });
});

describe("esContinuacionDeTecleo", () => {
  it("una tecla mientras ya hay vigilancia abierta sobre el MISMO contenedor continúa esa vigilancia", () => {
    expect(esContinuacionDeTecleo("input", true, true)).toBe(true);
  });

  it("la primera tecla (sin vigilancia previa) abre una vigilancia nueva, no la continúa", () => {
    expect(esContinuacionDeTecleo("input", false, true)).toBe(false);
  });

  it("una tecla sobre OTRO contenedor (cambió de buscador) abre una vigilancia nueva", () => {
    expect(esContinuacionDeTecleo("input", true, false)).toBe(false);
  });

  it("no aplica a click ni a change, aunque haya vigilancia sobre el mismo contenedor", () => {
    expect(esContinuacionDeTecleo("click", true, true)).toBe(false);
    expect(esContinuacionDeTecleo("change", true, true)).toBe(false);
  });
});

// Lo `fixed` no siempre flota (ADR-0185, act. 2026-11-19). La hoja de «Prendas parecidas» es pantalla completa bajo 1280 px con `position: fixed`:
// saltarla como a la lista de un combo dejaba vigilando la página de atrás, y al plegar una tarjeta la vista subía sola (208 px a 1024 × 768).
describe("flotaSobreOtraSuperficie", () => {
  it("la lista de un combo (`fixed`, no hospeda nada) se salta: lo que se acorta es lo de detrás", () => {
    expect(flotaSobreOtraSuperficie(true, false)).toBe(true);
  });

  it("la hoja de un <Modal> llevada a pantalla completa (`fixed`, hospeda la capa de las listas) es la superficie: no se salta", () => {
    expect(flotaSobreOtraSuperficie(true, true)).toBe(false);
  });

  it("lo que no es `fixed` nunca se salta, hospede o no (la hoja de siempre, una caja con scroll de la página)", () => {
    expect(flotaSobreOtraSuperficie(false, true)).toBe(false);
    expect(flotaSobreOtraSuperficie(false, false)).toBe(false);
  });

  // Las dos mitades viven en archivos distintos y se rompen en silencio si una se va: <PaginaEstable> reconoce la hoja por la capa que <Modal>
  // monta, la misma seña con que `useDestinoFlotante` cuelga ahí la lista de todo combo.
  it("<PaginaEstable> pregunta la regla con la capa de las listas, y <Modal> la sigue montando como hija directa de la hoja", () => {
    const leer = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");
    const estable = leer("components/ui/PaginaEstable.tsx");
    expect(estable).toContain('const CAPA_DE_LO_QUE_FLOTA = ":scope > [data-capa-flotante]"');
    expect(estable).toContain("flotaSobreOtraSuperficie(fija, fija && n.querySelector(CAPA_DE_LO_QUE_FLOTA) !== null)");
    expect(estable, "`contenedorDe` volvió a saltar todo lo `fixed` sin preguntar").not.toMatch(/position === "fixed"\) continue/);
    expect(leer("components/ui/useAnclaje.ts")).toContain('":scope > [data-capa-flotante]"');
    expect(leer("components/ui/Modal.tsx")).toMatch(/<div data-capa-flotante data-sin-cascada\s*\/>\s*<\/Dialog\.Content>/);
  });
});

// Recibir en el celular (Felipe 2026-12-21): al quitar un modelo de la lista, la hoja dejaba un hueco al fondo. Con el dedo no hay puntero que
// se quede encima de nada (lo que ADR-0185 cuida), y la hoja pegada abajo se recoge con su contenido.
describe("sinReservaPorZona", () => {
  it("la zona marcada, en el celular, no reserva", () => {
    expect(sinReservaPorZona(true, 375)).toBe(true);
    expect(sinReservaPorZona(true, 639)).toBe(true);
  });

  it("la zona marcada, desde 640 px, reserva como siempre: con mouse la regla sigue", () => {
    expect(sinReservaPorZona(true, 640)).toBe(false);
    expect(sinReservaPorZona(true, 1440)).toBe(false);
  });

  it("fuera de la zona, nunca se apaga, tampoco en el celular", () => {
    expect(sinReservaPorZona(false, 375)).toBe(false);
    expect(sinReservaPorZona(false, 1440)).toBe(false);
  });

  it("<PaginaEstable> pregunta por la marca de la zona, y Recibir la pone en su layout", () => {
    const leer = (f: string) => readFileSync(join(__dirname, "..", f), "utf8");
    expect(leer("components/ui/PaginaEstable.tsx")).toContain("sinReservaPorZona(document.documentElement.hasAttribute(ZONA_SIN_RESERVA_EN_CELULAR), window.innerWidth)");
    expect(leer("app/(app)/recibir/layout.tsx")).toContain("<SinReservaEnCelular />");
  });
});
