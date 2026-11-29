// Las pruebas de punta a punta de los caminos del dinero (ADR-0723): vender y cobrar, devolver con nota de crédito, trasladar y
// cerrar la caja, en un navegador de verdad contra una base desechable con el seed. Cómo correrlas: e2e/README.md.
//
// Las pruebas comparten una base y la escriben, así que van de a una (`workers: 1`) y cada una prepara su punto de partida y mide
// lo que cambió (antes y después), nunca un número fijo: así se pueden repetir sobre la misma base.

import { defineConfig, devices } from "@playwright/test";
import { BASE_URL, CANAL, LUCODE_FALSO } from "./entorno";

const enCi = process.env.CI === "true";

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.e2e.ts",
  outputDir: ".resultados",
  globalSetup: "./arranque.ts",
  // El Lucode FALSO del ADR-0378 (`scripts/pruebas/lucode_falso.mjs`): acepta cada boleta y nota de crédito desde esta máquina y
  // anota cada envío. El ERP lo usa solo con `next dev` y hacia localhost (`lib/lucode.ts`), así que nada llega a SUNAT.
  webServer: {
    command: `node ../../../scripts/pruebas/lucode_falso.mjs --puerto ${new URL(LUCODE_FALSO).port}`,
    url: `${LUCODE_FALSO}/__registro`,
    reuseExistingServer: !enCi,
    stdout: "ignore",
  },
  fullyParallel: false,
  workers: 1,
  // Un reintento en el CI: una prueba que pasa a la segunda sale como «flaky» en el informe y el job queda verde, así que los rojos
  // que se cuentan para decidir si el check pasa a obligatorio (ADR-0723) son los que fallaron dos veces seguidas.
  retries: enCi ? 1 : 0,
  // Más holgura en el CI: con `next dev`, la primera vez que se abre cada pantalla (o se llama cada ruta de la API) se compila.
  timeout: enCi ? 180_000 : 90_000,
  expect: { timeout: enCi ? 30_000 : 15_000 },
  forbidOnly: enCi,
  // En el CI, además, el informe en JSON del que sale el resumen de la corrida (cuántas pasaron, fallaron o pasaron al reintento).
  reporter: enCi
    ? [["github"], ["list"], ["html", { open: "never", outputFolder: ".informe/html" }], ["json", { outputFile: ".informe/resultado.json" }]]
    : [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: BASE_URL,
    channel: CANAL,
    viewport: { width: 1440, height: 900 },
    locale: "es-PE",
    timezoneId: "America/Lima",
    // Capturas y traza SOLO si una prueba falla. La base es la del seed (datos inventados): nunca hay un dato real en ellas.
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "off",
    actionTimeout: enCi ? 30_000 : 15_000,
    navigationTimeout: enCi ? 120_000 : 60_000,
  },
});
