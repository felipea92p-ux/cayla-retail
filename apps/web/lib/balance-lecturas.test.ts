import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// ADR-0777: abrir el Balance no arma el estado de resultados del mes que se mira: serían dos diarios más, y con ellos la comprobación se acercaba al corte de 8 s. Volver a pedirlo no cambia
// ninguna cifra ni se ve en la pantalla (la página y la cabecera comparten la lectura, así que quitarlo de una sola no ahorra nada): por eso se vigila aquí.
const leer = (ruta: string) => readFileSync(join(process.cwd(), ruta), "utf8");

describe("lo que el Balance le pide a la base", () => {
  it("la página pide un solo estado de resultados: el del último mes completo", () => {
    expect(leer("app/(app)/finanzas/reportes/balance/page.tsx").match(/getEstadoResultados\([^)]*\)/g)).toEqual(["getEstadoResultados(base.desde, base.hasta)"]);
  });
  it("la cabecera, en el Balance, mira lo de cada tienda, que la página ya leyó", () => {
    expect(leer("components/finanzas/estados/CabeceraEstados.tsx").match(/^.*await getEstadoResultados\(.*$/gm)).toEqual([
      "  const lectura = una ? await getBalancePorTienda(rango.hasta) : await getEstadoResultados(rango.desde, rango.hasta);",
    ]);
  });
});
