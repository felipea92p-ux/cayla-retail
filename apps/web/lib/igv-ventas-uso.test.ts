import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// ADR-0624: el IGV de las ventas que lee Ganancias y pérdidas es solo PRESENTACIÓN («Vendiste con IGV» sobre «Lo que vendiste»). La renta, el Balance, Patrimonio, el archivo del contador,
// el cuadro por sede y las cifras del Flujo (lo que entró y salió y la ganancia con que se compara) no lo leen: si uno lo hiciera, podría sumar a una cifra del libro un IGV que es de SUNAT,
// que es justo el doble conteo que esta regla cerró.
const DEL_LIBRO = [
  "lib/renta-anual.ts",
  "lib/renta-anual-reglas.ts",
  "lib/contador.ts",
  "lib/contador-reglas.ts",
  "lib/estados-balance.ts",
  "lib/estados-patrimonio.ts",
  "components/finanzas/EstadoResultadosPanel.tsx",
  "app/(app)/finanzas/reportes/balance/page.tsx",
  "app/(app)/finanzas/reportes/patrimonio/page.tsx",
  "lib/estados-flujo.ts",
  "lib/flujo-caja.ts",
  "lib/plata-reglas.ts",
  "components/finanzas/estados/PlataPanel.tsx",
];
const CAPA = /igv-ventas|igvCobrado|conIgvDeLasVentas|fn_igv_de_las_ventas/;

describe("el IGV de las ventas no entra a lo que es del libro", () => {
  it.each(DEL_LIBRO)("%s no lo lee", (ruta) => {
    expect(readFileSync(join(process.cwd(), ruta), "utf8")).not.toMatch(CAPA);
  });
  // La página del Flujo lo lee en un solo lugar: las filas del último mes completo que van a «¿Qué pasa si…?», para decir «cuánto hay que vender» con IGV, como la
  // tarjeta de su sede (ADR-0624, act. 2026-12-07; Felipe: «Con IGV»). Lo que entró y salió y la ganancia del período (`er`) siguen leyendo el libro, sin la capa.
  it("la página del Flujo lo lee solo para el simulador", () => {
    const usos = readFileSync(join(process.cwd(), "app/(app)/finanzas/reportes/flujo/page.tsx"), "utf8")
      .split("\n")
      .filter((l) => CAPA.test(l))
      .map((l) => l.trim());
    expect(usos).toEqual([
      'import { conIgvDeLasVentasDe } from "@/lib/igv-ventas";',
      "getEstadoResultados(base.desde, base.hasta).then((l) => conIgvDeLasVentasDe(base.desde, base.hasta, l)),",
    ]);
  });
  it("el vigilante reconoce la capa", () => {
    expect(readFileSync(join(process.cwd(), "lib/igv-ventas-reglas.ts"), "utf8")).toMatch(CAPA);
  });
});
