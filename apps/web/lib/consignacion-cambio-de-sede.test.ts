import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Una tanda de Prendas de BHKM es de su sede (/chaos 2026-12-22, NAV-09, semilla 2212). Con una tanda armada en Tienda Lima, cambiar la sede de
// arriba a Tienda Trujillo dejaba la tanda viva y «Guardar e imprimir» la guardaba EN TRUJILLO, sin preguntar: BHKM-0015 quedó «en tienda» en
// una tienda donde no estaba. El selector de sede rehace la pantalla sin navegar (`router.refresh()`), así que el estado del cliente sobrevive.
//
// El arreglo es el de Recibir (ADR-0330 act. 2026-10-11): con algo armado, `useSalidaSinGuardar` pregunta «¿Salir sin guardar?» antes de
// cambiar de sede (lo pide el selector con `antesDeRehacerLaPantalla`), y la pantalla lleva la sede en su `key`: si la persona confirma, nace
// de nuevo en la sede elegida y lo armado en la otra no se puede guardar aquí. Se lee el código porque es lo que se cablea (la regla del
// gancho ya tiene sus pruebas en `salida-sin-guardar.test.ts`); el ataque NAV-09 se repite en el navegador.

const leer = (ruta: string) => readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

describe("Prendas de BHKM: la tanda es de su sede (/chaos NAV-09)", () => {
  it("la pantalla lleva la sede en su key: al cambiar de sede nace de nuevo", () => {
    expect(leer("app/(app)/recibir/consignacion/page.tsx")).toMatch(/<PantallaConsignacion\s+key=\{persona\.ubicacionId\}/);
  });

  it("con una tanda armada, cambiar de sede o salir pregunta antes", () => {
    const etiquetar = leer("components/consignacion/EtiquetarPrendas.tsx");
    expect(etiquetar).toMatch(/useSalidaSinGuardar\(\s*tanda\.length > 0/);
    // La pregunta se dibuja (sin `aviso` en la pantalla, la guardia frena y no dice nada).
    expect(etiquetar).toContain("{salida.aviso}");
  });

  it("al guardar, la guardia se suelta antes de rehacer la pantalla (como Recibir)", () => {
    expect(leer("components/consignacion/EtiquetarPrendas.tsx")).toMatch(/salida\.retirarYa\(\)\.then\(\(\) => router\.refresh\(\)\)/);
  });
});
