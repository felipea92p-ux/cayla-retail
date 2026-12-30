import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Comprobantes de proveedor (ADR-0136, act. 2026-12-29): Felipe eligió pieza por pieza en docs/maquetas/movimiento-rebote-2026-12. Seis quedaron
// con los tiempos con nombre y dos con rebote y desenfoque: las cifras de Por pagar y el visto de «Pagada». Este candado cuida las dos cosas:
// que los números sueltos no vuelvan y que el rebote no se riegue a otra pantalla sin que él lo elija.

const APP = join(__dirname, "..");
const lee = (r: string) => readFileSync(join(APP, r), "utf8");
const sinNotas = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const hojas = (dir: string): string[] => readdirSync(join(APP, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? hojas(`${dir}/${e.name}`) : e.name.endsWith(".css") ? [`${dir}/${e.name}`] : []));
const fuentes = (dir: string): string[] => readdirSync(join(APP, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? fuentes(`${dir}/${e.name}`) : e.name.endsWith(".tsx") ? [`${dir}/${e.name}`] : []));

const REDUCIR = "@media (prefers-reduced-motion: reduce)";
/** Las clases (primer selector de cada regla) que animan con un número suelto de 100 ms o más. */
function sueltas(ruta: string): string[] {
  const css = sinNotas(lee(ruta));
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, , cuerpo]) => [...cuerpo.matchAll(/\b(?:transition|animation)\s*:[^;]+/g)].some((d) => /\b\d{3,}ms\b|\b\d+(?:\.\d+)?s\b/.test(d[0])))
    .map(([, selector]) => selector.trim().split("\n").pop()!.trim());
}

describe("Comprobantes de proveedor: los tiempos con nombre", () => {
  it("en el detalle no queda ningún número suelto", () => {
    expect(sueltas("app/estilos/comprobantes-detalle.css")).toEqual([]);
  });

  it("en la lista, solo la tarjeta de cifra (la comparten otras pantallas), el punto de «Vencida» y el esqueleto", () => {
    const quedan = [".alza-cayla.cmp-viva", ".cmp-viva:hover::after", ".cmp-flecha", ".cmp-reparto > i", ".cmp-punto-vivo", ".cmp-sk"];
    expect(sueltas("app/estilos/comprobantes-lista.css").filter((s) => !quedan.includes(s))).toEqual([]);
  });

  it("elegir el medio de pago responde en --t-resp, en la hoja de pago y al registrar un comprobante", () => {
    const pastillas = lee("components/PagoPiezas.tsx").match(/export function PastillasMedio[\s\S]*?\n\}/)?.[0] ?? "";
    expect(pastillas).toMatch(/transition-colors duration-\(--t-resp\) ease-cayla/);
    expect(sinNotas(lee("app/estilos/comprobantes-detalle.css"))).toMatch(/\.cd-ficha \{[^}]*background-color var\(--t-resp\)/);
  });

  it("la línea de pago sale del estado cuando su colapso termina, ni antes ni después", () => {
    const cambio = Number(lee("app/globals.css").match(/--t-cambio: (\d+)ms/)?.[1]);
    expect(Number(lee("components/LineasPago.tsx").match(/MS_COLAPSO = (\d+)/)?.[1])).toBe(cambio);
  });
});

describe("Comprobantes de proveedor: las dos piezas con rebote y desenfoque", () => {
  const css = sinNotas(lee("app/estilos/comprobantes-rebote.css"));
  const [vivo, reducido] = [css.slice(0, css.indexOf(REDUCIR)), css.slice(css.indexOf(REDUCIR))];

  it("una vez, sin bucle y en 1,2 s como tope", () => {
    expect(css).not.toMatch(/infinite|iteration-count/);
    for (const [, ms] of vivo.matchAll(/\b(\d+)ms\b/g)) expect(Number(ms)).toBeLessThanOrEqual(1200);
  });

  it("solo mueve transform, translate, opacity y filter: nada que rehaga la página", () => {
    for (const [, , cuerpo] of vivo.matchAll(/@keyframes\s+([\w-]+)\s*\{([\s\S]*?\})\s*\}/g))
      for (const [, prop] of cuerpo.matchAll(/([a-z-]+)\s*:/g)) expect(["transform", "translate", "opacity", "filter"]).toContain(prop);
    expect(css).not.toMatch(/backdrop-filter/);
  });

  it("se apaga con «reducir movimiento»", () => {
    expect(reducido).toMatch(/\.cifra-salta-nuevo,\s*\.cd-pt\.cd-saldado \{ animation: none !important; \}/);
    expect(reducido).toMatch(/\.cifra-salta-viejo \{ display: none; \}/);
  });

  it("la curva que se pasa vive solo aquí: otra pantalla con rebote la elige Felipe (ADR-0136)", () => {
    const sePasa = (r: string) => [...sinNotas(lee(r)).matchAll(/cubic-bezier\(([^)]*)\)/g)].some(([, v]) => [1, 3].some((i) => Number(v.split(",")[i]) > 1 || Number(v.split(",")[i]) < 0));
    expect(hojas("app").filter(sePasa)).toEqual(["app/estilos/comprobantes-rebote.css"]);
  });

  it("la cifra que salta es solo de Por pagar", () => {
    const usan = [...fuentes("app"), ...fuentes("components")].filter((r) => /<CifraQueSalta\b/.test(lee(r)));
    expect(usan).toEqual(["app/(app)/compras/por-pagar/page.tsx"]);
  });

  it("solo «Pago» celebra, y solo al quedar pagada con el detalle abierto", () => {
    const linea = lee("components/ComprobanteLineaTiempo.tsx");
    expect(linea).toMatch(/const saldado = nodo\.clave === "pago" && nodo\.estado === "hecho"/);
    expect(linea).toMatch(/pon \? \(saldado \? "cd-saldado" : "anim-pop"\) : ""/);
  });

  it("el lector de pantalla lee la cifra entera, no los dígitos sueltos", () => {
    const pieza = lee("components/ui/CifraQueSalta.tsx");
    expect(pieza).toMatch(/aria-hidden className="cifra-salta"/);
    expect(pieza).toMatch(/<span className="sr-only">\{texto\}<\/span>/);
  });
});
