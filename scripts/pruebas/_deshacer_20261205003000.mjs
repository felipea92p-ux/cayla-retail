/**
 * 20261205003000 (ADR-0734, parte 3c: la falla vuelve al Taller) reescribe enteras dos funciones de las capas de abajo: el asiento de la venta
 * interna de la 3b (`fn_asientos_venta_interna`) y el costo al entrar de la 3a y la 3b (`fn_costo_cruza_al_entrar`). Una prueba que vuelve a
 * pegar, dentro de su transacción, la 3a o la 3b las deja con su texto viejo, sin la vuelta.
 *
 * Igual que `_deshacer_20261204224000.mjs` (que ya lo usa: rehacer la venta interna incluye esta capa, que va encima):
 *   · `REHACER_FALLA` vuelve a pegar 20261205003000 entera (se puede pegar dos veces) y encima la capa de lo a prueba (ADR-0738, 7b-1);
 *     `REHACER_FALLA_SOLA`, sin esa capa.
 * En una rama sin 20261205003000 no hace nada.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { REHACER_A_PRUEBA } from "./_deshacer_20261208184000.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRACION = join(AQUI, "..", "..", "supabase", "migrations", "20261205003000_falla_vuelve_al_taller.sql");

let texto = "";
try {
  texto = readFileSync(MIGRACION, "utf8");
} catch {
  // Una rama sin 20261205003000: no hay nada que rehacer.
}

/** Solo la 3c, sin la capa de lo a prueba: para quien rehace también la actividad 4 después (rehacer la venta interna), que la vuelve a pegar. */
export const REHACER_FALLA_SOLA = texto ? `reset role;\n${texto}\nreset lock_timeout;\n` : "";
// La 3c reescribe entero el asiento de la venta interna: la capa de lo a prueba (ADR-0738, 7b-1), que lo parcha encima, se vuelve a pegar después.
// Esa capa parcha también la línea del margen del Balance que escribe la actividad 4: sin ella, no se puede rehacer (usa `REHACER_FALLA_SOLA`).
export const REHACER_FALLA = texto ? `${REHACER_FALLA_SOLA}${REHACER_A_PRUEBA}` : "";
