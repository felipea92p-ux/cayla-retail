import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { queNombra, revisarElErp, selectoresQueRehacen, tramos } from "../fluidez/selectores.mjs";

/**
 * Ningún selector hace rehacer la página (ADR-0778, Felipe 2026-12-26: «se entrecorta todo y se ve horrible»).
 *
 * Al bajar una hoja con el dedo en el celular, y al desplegar un grupo del menú lateral, la pantalla se entrecortaba. Medido en Chromium
 * a 375 px: el navegador rehacía el estilo de 680 de los 692 elementos de la página en CADA cuadro, por dos formas de escribir un
 * selector (las explica `fluidez/selectores.mjs`, que es la definición única). Esta prueba no deja que vuelvan.
 */

describe("el analizador reconoce las dos formas", () => {
  it("parte un selector en sus tramos sin cortar dentro de un paréntesis", () => {
    expect(tramos(".a:has(> .b) > :not(.c)")).toEqual([".a:has(> .b)", ":not(.c)"]);
    expect(tramos("body:has(.mv) .marco [data-x] > span")).toEqual(["body:has(.mv)", ".marco", "[data-x]", "span"]);
  });

  it("dice qué nombra un tramo", () => {
    expect(queNombra(".tarjeta")).toBe("propio");
    expect(queNombra("[data-marco-sede]")).toBe("propio");
    expect(queNombra("h2.font-display")).toBe("propio");
    expect(queNombra("span")).toBe("etiqueta");
    expect(queNombra("li::before")).toBe("etiqueta");
    expect(queNombra("*")).toBe("nada");
    expect(queNombra(":not(.tarjeta)")).toBe("nada");
    expect(queNombra(":nth-child(2)")).toBe("nada");
    // `:is()` vale lo que su opción más floja: el navegador tiene que cubrirlas todas.
    expect(queNombra(":is(.a, .b)")).toBe("propio");
    expect(queNombra(":is(a[href], button, [tabindex]):not(.pie *)")).toBe("etiqueta");
    // <html>, <body> y <main> hay uno solo.
    expect(queNombra("main")).toBe("propio");
    expect(queNombra("main::after")).toBe("propio");
  });

  it("un selector que mira [style] se señala siempre", () => {
    expect(selectoresQueRehacen(".caja:has(> .tabla:not(.a, [style])) { container: x / inline-size; }")).toEqual([
      { linea: 1, selector: ".caja:has(> .tabla:not(.a, [style]))", motivo: "style" },
    ]);
    expect(selectoresQueRehacen('[style*="--k"] ~ div { color: red; }')[0]?.motivo).toBe("style");
  });

  it("un :has() antes del último tramo pide que el último nombre algo propio", () => {
    expect(selectoresQueRehacen(".p:has(> .t) > :not(.t) { pointer-events: none; }")[0]?.motivo).toBe("todo");
    expect(selectoresQueRehacen(".p > div:has(> :nth-child(2)) > * { margin: 0; }")[0]?.motivo).toBe("todo");
    expect(selectoresQueRehacen("body:has(.mv) .cab [data-sede] > span { height: 40px; }")[0]?.motivo).toBe("etiqueta");
    expect(selectoresQueRehacen("body:has(.mv) .cab [data-sede] > [data-rotulo] { height: 40px; }")).toEqual([]);
  });

  it("un :has() en el último tramo no cuesta: solo se rehace ese elemento", () => {
    expect(selectoresQueRehacen(".p > div:has(> :nth-child(2)) { display: grid; }")).toEqual([]);
    expect(selectoresQueRehacen("html:has(.marco-cabecera) { scroll-padding-top: 4rem; }")).toEqual([]);
    expect(selectoresQueRehacen(".hoja:has(.pie)::before { opacity: 0; }")).toEqual([]);
  });

  it("lo que solo vale al imprimir no cuenta, y lo declarado con su motivo tampoco", () => {
    expect(selectoresQueRehacen("@media print { body:has(#papel) > *:not(#papel) { display: none; } }")).toEqual([]);
    expect(selectoresQueRehacen("/* has-ancho: una sola lista corta, medida */\n.l > li:has(> .x) + li::before { opacity: 0; }")).toEqual([]);
    // Un motivo de menos de 10 letras no exime.
    expect(selectoresQueRehacen("/* has-ancho: sí */\n.l > li:has(> .x) + li::before { opacity: 0; }")).toHaveLength(1);
  });
});

/**
 * Lo que quedó de ANTES de la regla con un último tramo que solo nombra una etiqueta: no rehace la página entera, pero alcanza a todos
 * los elementos de esa etiqueta. Es deuda: solo baja. Reescribirlas pide tocar cómo se arma cada pantalla (los tres «a lo que llega el
 * Tab» comparten una cuenta de especificidad que no se puede mover sin medir cada pie pegado).
 */
const ETIQUETA_PENDIENTES = [
  "app/estilos/ajuste-modelo.css · .ajuste-color:has(> [aria-hidden]) b",
  "app/estilos/caja-cierre.css · main:has(.cc-barra-pie) :is(a[href], button, input, select, textarea, summary, [tabindex]):not(.cc-barra-pie *)",
  "app/estilos/inicio-almacen.css · .ia-dock:has(> :nth-child(5)) .ia-principal svg",
  "app/estilos/recepcion-viva.css · .hoja-serena:has(.rc-aviso-recibido) h2",
  'app/estilos/vidrio/colaboradores.css · .colab-filas > li:has(> .colab-fila[aria-current="true"]) + li::before',
  "app/globals.css · :is(.hoja-serena, .hoja-vidrio):has(.pie-hoja-fijo) :is(a[href], button, input, select, textarea, summary, [tabindex]):not(.pie-hoja-fijo *)",
  "app/globals.css · main:has(.pie-hoja-fijo) :is(a[href], button, input, select, textarea, summary, [tabindex]):not(.pie-hoja-fijo *)",
];

describe("las hojas de estilo del ERP", () => {
  const hallados = revisarElErp();
  const decir = (h: { archivo: string; linea: number; selector: string }) => `${h.archivo}:${h.linea}  ${h.selector}`;

  it("ningún selector mira el atributo style", () => {
    expect(
      hallados.filter((h) => h.motivo === "style").map(decir),
      "Un selector que mira [style] hace que CADA estilo escrito desde código rehaga la página entera. Que lo diga una clase.",
    ).toEqual([]);
  });

  it("ningún :has() deja al navegador sin saber a quién rehacer", () => {
    expect(
      hallados.filter((h) => h.motivo === "todo").map(decir),
      "Después de un :has(), el último tramo tiene que nombrar una clase, un id o un atributo (ver fluidez/selectores.mjs).",
    ).toEqual([]);
  });

  it("los que alcanzan a toda una etiqueta son solo los de antes de la regla, y la lista solo baja", () => {
    const hoy = hallados.filter((h) => h.motivo === "etiqueta").map((h) => `${h.archivo} · ${h.selector}`).sort();
    expect(hoy, "Uno nuevo: nómbrale algo propio al último tramo. Uno que ya no está: bórralo de ETIQUETA_PENDIENTES.").toEqual([...ETIQUETA_PENDIENTES].sort());
  });
});

describe("la hoja del celular se mueve sin que el navegador recalcule posiciones", () => {
  const modal = readFileSync(join(__dirname, "..", "components/ui/Modal.tsx"), "utf8");

  // Una hoja con `anchor-name` cuesta un layout y dos pintados por CADA cuadro en que se mueve (medido a 375 px), aunque sus ancladas no
  // se vean. La lente solo vale en escritorio, con la hoja quieta: en el celular no hay ancla ni hermanas.
  it("la lente, sus hermanas y el ancla no existen bajo 640 px", () => {
    expect(modal).toMatch(/const conLente = [^;\n]*!enCelular;/);
    expect(modal).toMatch(/\{conLente && <span aria-hidden className="hoja-afuera"/);
    expect(modal).toMatch(/\{conLente && <span ref=\{lente\} aria-hidden className="hoja-lente"/);
    expect(modal).toMatch(/style=\{conLente \? \(\{ anchorName: ancla \}/);
  });
});
