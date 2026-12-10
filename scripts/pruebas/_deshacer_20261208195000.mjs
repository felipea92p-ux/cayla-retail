/**
 * 20261208195000 (ADR-0738, corte 7b-2: lo a prueba se cobra al venderse) parcha por ancla dos funciones de la capa de abajo: el margen a prueba
 * (`fn_margen_a_prueba_al`, que la 7b-1 crea entera) y el asiento de la venta interna (`fn_asientos_venta_interna`, que la 3c reescribe entera
 * y la 7b-1 parcha). Volver a pegar la 7b-1 o la 3c, dentro de la transacción de una prueba, las deja sin lo cobrado.
 *
 * Es la capa de arriba de la 7b-1 (`_deshacer_20261208184000.mjs`, que la usa):
 *   · `DESHACER_COBRADO` devuelve cada reemplazo anclado a su texto de antes, leídos de la propia migración y en orden contrario (la función
 *     nueva se queda: con las dos de antes nadie la lee);
 *   · `REHACER_COBRADO` vuelve a pegar 20261208195000 entera (se puede pegar dos veces).
 * Deshacer la 7b-1 empieza por deshacer esta, y rehacerla termina rehaciéndola. En una rama sin 20261208195000 no hace nada. La 7c
 * (20261208205000) va encima: deshacer esta empieza por deshacerla y rehacer esta termina volviendo a pegarla (`_deshacer_20261208205000.mjs`).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DESHACER_DEVOLUCION, REHACER_DEVOLUCION } from "./_deshacer_20261208205000.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRACION = join(AQUI, "..", "..", "supabase", "migrations", "20261208195000_lo_a_prueba_se_cobra_al_venderse.sql");

let texto = "";
try {
  texto = readFileSync(MIGRACION, "utf8");
} catch {
  // Una rama sin 20261208195000: no hay nada que deshacer ni rehacer.
}

/** Los reemplazos anclados de la migración, en el orden en que los aplica: `[{ firma, viejo, nuevo }]`. */
export function reemplazosCobrado() {
  return [...texto.matchAll(/pg_temp\.reemplazar_20261208195000\(\s*'([^']+)',\s*\$v\$([\s\S]*?)\$v\$,\s*\$v\$([\s\S]*?)\$v\$\s*\);/g)].map((m) => ({
    firma: m[1],
    viejo: m[2],
    nuevo: m[3],
  }));
}

const lista = reemplazosCobrado();
const llamadas = (texto.match(/select pg_temp\.reemplazar_20261208195000\(/g) ?? []).length;
if (lista.length !== llamadas) {
  throw new Error(`20261208195000 hace ${llamadas} reemplazos anclados y este ayudante leyó ${lista.length}: no puede deshacerlos todos.`);
}
if (lista.some((r) => r.viejo.includes("$q$") || r.nuevo.includes("$q$"))) {
  throw new Error("Un reemplazo de 20261208195000 lleva «$q$»: cambia el delimitador de este ayudante.");
}

export const DESHACER_COBRADO = texto
  ? `${DESHACER_DEVOLUCION}reset role;\ndo $deshacer_cobrado$\nbegin\n${[...lista]
      .reverse()
      .map(({ firma, viejo, nuevo }) => `  execute replace(pg_get_functiondef('${firma}'::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`)
      .join("\n")}\nend $deshacer_cobrado$;\n`
  : "";
export const REHACER_COBRADO = texto ? `reset role;\n${texto}\nreset lock_timeout;\n${REHACER_DEVOLUCION}` : "";
