import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { esVisual, revisar } from "./casilla.mjs";

test("cuenta como visual lo que se ve en el ERP y nada más", () => {
  assert.equal(esVisual("apps/web/components/ui/Boton.tsx"), true);
  assert.equal(esVisual("apps/web/app/(app)/compras/page.tsx"), true);
  assert.equal(esVisual("apps/web/app/estilos/vidrio/recetas.css"), true);
  assert.equal(esVisual("apps/web/app/globals.css"), true);
  assert.equal(esVisual("apps/web/components/ui/Boton.test.tsx"), false);
  assert.equal(esVisual("apps/web/lib/compras-reglas.ts"), false);
  assert.equal(esVisual("apps/web/app/api/salud/route.ts"), false);
  assert.equal(esVisual("apps/tienda/components/Vitrina.tsx"), false);
  assert.equal(esVisual("docs/milimetro/propuestas.md"), false);
});

test("un PR sin nada visual pasa sin casilla", () => {
  const r = revisar([[{ filename: "apps/web/lib/x.ts", status: "modified" }]], "");
  assert.deepEqual(r.motivos, []);
  assert.equal(r.visuales.length, 0);
});

test("un PR visual sin casilla sale en rojo y nombra los archivos", () => {
  const r = revisar([{ filename: "apps/web/components/Tabla.tsx", status: "modified" }], "- [ ] pasó por `/milimetro`");
  assert.equal(r.motivos.length, 1);
  assert.match(r.motivos[0], /apps\/web\/components\/Tabla\.tsx/);
});

test("la casilla marcada lo deja pasar", () => {
  const archivos = [{ filename: "apps/web/app/(app)/vender/page.tsx", status: "added" }];
  assert.equal(revisar(archivos, "- [x] Si cambia la cara del ERP: **pasó por `/milimetro`**").casilla, "paso");
  assert.equal(revisar(archivos, "* [X] **Al milímetro no aplica:** solo renombra una prop").casilla, "no-aplica");
  assert.equal(revisar(archivos, "- [x] **Al milimetro no aplica:** sin tilde").casilla, "no-aplica");
  assert.deepEqual(revisar(archivos, "- [x] pasó por /milimetro").motivos, []);
});

// En #2144 el check salió verde sin auditoría: la casilla de los 375 px enlazaba una captura guardada en `docs/milimetro/`.
test("otra casilla marcada que enlaza un archivo de docs/milimetro no cuenta", () => {
  const cuerpo = [
    "- [x] Si toca Vender, Cambios o Devoluciones: **probado a 375 px de ancho, con captura**: [captura](https://github.com/o/r/blob/rama/docs/milimetro/auditorias/capturas/x.png)",
    "- [ ] Si cambia la cara del ERP: **pasó por `/milimetro`**",
    "- [ ] **Al milímetro no aplica:** toca esos archivos pero no cambia nada que se vea",
  ].join("\n");
  const r = revisar([{ filename: "apps/web/components/Tabla.tsx", status: "modified" }], cuerpo);
  assert.equal(r.casilla, null);
  assert.equal(r.motivos.length, 1);
});

test("la casilla sigue contando con la negrita, las comillas y las mayúsculas que se usan", () => {
  for (const linea of [
    "- [x] **Pasó por `/milimetro`:** `auditar /inventario`",
    "- [x] Pasó por `/milimetro auditar /vender`: 0 graves",
    "  - [x] Si cambia la cara del ERP: **pasó por `/milimetro auditar /inventario/movimientos`**",
  ]) {
    assert.equal(revisar([], `Antes\r\n${linea}\r\nDespués`).casilla, "paso", linea);
  }
});

// El check pide las palabras del formulario: si alguien las cambia allá y no aquí, todos los PR visuales saldrían en rojo.
test("de las casillas del formulario, solo cuentan las dos de «Al milímetro»", () => {
  const formulario = readFileSync(new URL("../../.github/pull_request_template.md", import.meta.url), "utf8");
  const cuentan = formulario
    .split("\n")
    .filter((linea) => linea.startsWith("- [ ]"))
    .map((linea) => revisar([], linea.replace("[ ]", "[x]")).casilla)
    .filter((casilla) => casilla !== null);
  assert.deepEqual(cuentan, ["paso", "no-aplica"]);
});

test("lo que solo se borra no pide casilla", () => {
  const r = revisar([{ filename: "apps/web/components/Viejo.tsx", status: "removed" }], "");
  assert.deepEqual(r.motivos, []);
});
