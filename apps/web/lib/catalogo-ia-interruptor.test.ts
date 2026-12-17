import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// «Catálogo con IA» se enciende DONDE se elige la foto. Nació de Editar producto: la foto se subía desde el panel grande de la
// derecha y el interruptor vivía solo en la sección «Fotos», que entra plegada; quien entraba desde Productos no lo veía y su foto
// se subía sin IA (Felipe 2026-12-16).
//
// Contrato (3 líneas). PROMETE: que todo archivo que abre la hoja de ángulos al elegir una foto (`catalogo.abrir(`) también
// dibuja el interruptor, con la pieza única `InterruptorCatalogoIA`. ASUME: la hoja se abre con ese nombre, en un `.tsx` bajo
// `components/` o `app/`. NO PROMETE: que el interruptor quede a la vista (una sección plegada lo esconde): eso se mira en el navegador.

const RAICES = ["components", "app"];

const CON_FOTO_IA = RAICES.flatMap((raiz) => {
  const dir = new URL(`../${raiz}/`, import.meta.url);
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => ({ ruta: `${raiz}/${f}`, fuente: readFileSync(new URL(f, dir), "utf8") }));
}).filter(({ fuente }) => fuente.includes("catalogo.abrir("));

describe("«Catálogo con IA» está donde se elige la foto", () => {
  it("encuentra los dos lugares de Editar producto (no mira una carpeta vacía)", () => {
    expect(CON_FOTO_IA.map((h) => h.ruta)).toEqual(
      expect.arrayContaining(["components/ficha-producto/FotosPorColor.tsx", "components/ficha-producto/PanelDelTaller.tsx"]),
    );
  });

  it.each(CON_FOTO_IA.map((h) => [h.ruta, h.fuente] as const))("%s ofrece el interruptor", (ruta, fuente) => {
    expect(fuente, `${ruta}: abre la hoja de la IA pero no dibuja <InterruptorCatalogoIA>`).toContain("<InterruptorCatalogoIA");
  });
});
