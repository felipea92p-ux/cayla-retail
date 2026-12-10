/**
 * 20261208205000 (ADR-0738, corte 7c: la devolución al Taller) parcha por ancla dos funciones de las capas de abajo —el asiento de la venta
 * interna (`fn_asientos_venta_interna`, que la 3c reescribe entera y la 7b-1 y la 7b-2 parchan) y el margen a prueba (`fn_margen_a_prueba_al`, de
 * la 7b-1 y la 7b-2)— y reescribe enteras funciones de la 3c (el reparto y la red de la vuelta) y de la 7b-2 (lo cobrado). Volver a pegar la 3c,
 * la 7b-1 o la 7b-2, dentro de la transacción de una prueba, las deja sin la devolución.
 *
 * Es la capa de arriba de la 7b-2 (`_deshacer_20261208195000.mjs`, que la usa):
 *   · `DESHACER_DEVOLUCION` devuelve cada reemplazo anclado a su texto de antes, leídos de la propia migración y en orden contrario (las
 *     funciones que reescribe enteras se quedan: las de abajo las vuelven a crear al pegarse);
 *   · `REHACER_DEVOLUCION` vuelve a pegar 20261208205000 entera (se puede pegar dos veces).
 * Deshacer la 7b-2 empieza por deshacer esta, y rehacerla termina rehaciéndola. En una rama sin 20261208205000 no hace nada.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRACION = join(AQUI, "..", "..", "supabase", "migrations", "20261208205000_devolucion_al_taller.sql");

let texto = "";
try {
  texto = readFileSync(MIGRACION, "utf8");
} catch {
  // Una rama sin 20261208205000: no hay nada que deshacer ni rehacer.
}

/** Los reemplazos anclados de la migración, en el orden en que los aplica: `[{ firma, viejo, nuevo }]`. */
export function reemplazosDevolucion() {
  return [...texto.matchAll(/pg_temp\.reemplazar_20261208205000\(\s*'([^']+)',\s*\$v\$([\s\S]*?)\$v\$,\s*\$v\$([\s\S]*?)\$v\$\s*\);/g)].map((m) => ({
    firma: m[1],
    viejo: m[2],
    nuevo: m[3],
  }));
}

const lista = reemplazosDevolucion();
const llamadas = (texto.match(/select pg_temp\.reemplazar_20261208205000\(/g) ?? []).length;
if (lista.length !== llamadas) {
  throw new Error(`20261208205000 hace ${llamadas} reemplazos anclados y este ayudante leyó ${lista.length}: no puede deshacerlos todos.`);
}
if (lista.some((r) => r.viejo.includes("$q$") || r.nuevo.includes("$q$"))) {
  throw new Error("Un reemplazo de 20261208205000 lleva «$q$»: cambia el delimitador de este ayudante.");
}

export const DESHACER_DEVOLUCION = texto
  ? `reset role;\ndo $deshacer_devolucion$\nbegin\n${[...lista]
      .reverse()
      .map(({ firma, viejo, nuevo }) => `  execute replace(pg_get_functiondef('${firma}'::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`)
      .join("\n")}\nend $deshacer_devolucion$;\n`
  : "";
export const REHACER_DEVOLUCION = texto ? `reset role;\n${texto}\nreset lock_timeout;\n` : "";
