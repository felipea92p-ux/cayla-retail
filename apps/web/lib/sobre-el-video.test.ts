import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Sobre el video de una cámara el fondo es negro en los dos temas (Felipe 2026-12-23: «el texto está en negro y el fondo está en
// negro»). Un botón o un segmento del sistema son translúcidos: ahí su letra de tinta no se lee. Dentro de la zona `papel-fijo` de un
// visor van con los colores fijos (`boton-sobre-video`, `segmento-sobre-video`, en `app/estilos/vidrio/pantalla.css`).
const WEB = join(__dirname, "..");
const VISORES = readdirSync(join(WEB, "components")).filter((f) => /^Escaner\w+\.tsx$/.test(f) && readFileSync(join(WEB, "components", f), "utf8").includes('variante="camara"'));

/** Lo que va sobre el video: de la barra de arriba a la bandeja (que ya tiene su fondo). */
function sobreElVideo(fuente: string): string {
  const desde = fuente.indexOf("papel-fijo relative");
  const bandeja = fuente.indexOf("rounded-t-cajon");
  return fuente.slice(desde, bandeja === -1 ? undefined : bandeja);
}

describe("lo que se toca sobre el video de una cámara se lee", () => {
  it("encuentra los tres visores", () => {
    expect(VISORES.sort()).toEqual(["EscanerBusqueda.tsx", "EscanerCamara.tsx", "EscanerConteo.tsx"]);
  });

  it.each(VISORES)("%s: botones y segmentos con los colores fijos", (archivo) => {
    const zona = sobreElVideo(readFileSync(join(WEB, "components", archivo), "utf8"));
    const botones = zona.match(/className="btn-cayla[^"]*"/g) ?? [];
    expect(botones.filter((c) => !c.includes("boton-sobre-video"))).toEqual([]);
    const segmentos = zona.match(/<Segmento\w+[\s\S]*?\/>/g) ?? [];
    expect(segmentos.filter((s) => !s.includes("segmento-sobre-video"))).toEqual([]);
  });

  it("sus reglas usan solo colores que no cambian con el tema", () => {
    const css = readFileSync(join(WEB, "app/estilos/vidrio/pantalla.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const reglas = css.match(/[^{}]*-sobre-video[^{}]*\{[^}]*\}/g) ?? [];
    expect(reglas.length).toBeGreaterThanOrEqual(5);
    for (const token of reglas.join("").match(/--color-[\w-]+/g) ?? []) expect(["--color-crema-fija", "--color-tinta-fija"]).toContain(token);
  });
});
