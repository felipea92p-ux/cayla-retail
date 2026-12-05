/**
 * 20261205003000 (ADR-0734, parte 3c: la falla vuelve al Taller) reescribe entero el asiento de la venta interna de la 3b
 * (`fn_asientos_venta_interna`). Una prueba que vuelve a pegar, dentro de su transacción, la 3a o la 3b lo deja con su texto viejo.
 *
 * Igual que `_deshacer_20261204224000.mjs` (que ya lo usa: rehacer la venta interna incluye esta capa, que va encima):
 *   · `REHACER_FALLA` vuelve a pegar 20261205003000 entera (se puede pegar dos veces).
 * En una rama sin 20261205003000 no hace nada.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRACION = join(AQUI, "..", "..", "supabase", "migrations", "20261205003000_falla_vuelve_al_taller.sql");

let texto = "";
try {
  texto = readFileSync(MIGRACION, "utf8");
} catch {
  // Una rama sin 20261205003000: no hay nada que rehacer.
}

export const REHACER_FALLA = texto ? `reset role;\n${texto}\nreset lock_timeout;\n` : "";
