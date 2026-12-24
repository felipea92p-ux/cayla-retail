/**
 * 20261205152000 (ADR-0734, actividad 4: el margen del Taller sin vender) parcha por ancla cuatro funciones —el estado de resultados (su bloque
 * «Venta interna», que escribió la 3b), el Balance y las dos de cambios en el patrimonio— y crea una tabla, su disparador y funciones nuevas.
 * Una prueba que vuelve a pegar, dentro de su transacción, una migración vieja que parcha esas cuatro funciones choca con ella: la 3b ya no
 * encuentra su bloque del estado de resultados, y una vieja del Balance o del patrimonio puede no encontrar su ancla.
 *
 * Igual que `_deshacer_20261205151000.mjs`, dentro de la transacción de la prueba:
 *   · `DESHACER_MARGEN` devuelve cada reemplazo anclado a su texto de antes, leídos de la propia migración y en orden contrario (la tabla, el
 *     disparador y las funciones nuevas se quedan: nadie más los pisa, y con las cuatro funciones de antes nadie los lee);
 *   · `REHACER_MARGEN` vuelve a pegar 20261205152000 entera (se puede pegar dos veces).
 * `PEGAR_DE_NUEVO_MARGEN(migracion)` envuelve un pegado viejo con las dos.
 *
 * Es la capa de arriba de las de ADR-0734: deshacer la venta interna (`_deshacer_20261204224000.mjs`) empieza por deshacer esta, y rehacerla
 * empieza por deshacerla (la 3b encuentra así su bloque) y termina volviendo a pegarla. En una rama sin 20261205152000 no hace nada.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DESHACER_DIARIO_UNA_VEZ, REHACER_DIARIO_UNA_VEZ } from "./_deshacer_20261224171000.mjs";
import { DESHACER_A_PRUEBA, REHACER_A_PRUEBA } from "./_deshacer_20261208184000.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRACION = join(AQUI, "..", "..", "supabase", "migrations", "20261205152000_margen_del_taller_sin_vender.sql");

let texto = "";
try {
  texto = readFileSync(MIGRACION, "utf8");
} catch {
  // Una rama sin 20261205152000: no hay nada que deshacer ni rehacer.
}

/** Los reemplazos anclados de la migración, en el orden en que los aplica: `[{ firma, viejo, nuevo }]`. */
export function reemplazosMargen() {
  return [...texto.matchAll(/pg_temp\.reemplazar_margen\(\s*'([^']+)',\s*\$v\$([\s\S]*?)\$v\$,\s*\$v\$([\s\S]*?)\$v\$(?:,\s*\d+)?\s*\);/g)].map(
    (m) => ({ firma: m[1], viejo: m[2], nuevo: m[3] }),
  );
}

const lista = reemplazosMargen();
const llamadas = (texto.match(/select pg_temp\.reemplazar_margen\(/g) ?? []).length;
if (lista.length !== llamadas) {
  throw new Error(`20261205152000 hace ${llamadas} reemplazos anclados y este ayudante leyó ${lista.length}: no puede deshacerlos todos.`);
}
if (lista.some((r) => r.viejo.includes("$q$") || r.nuevo.includes("$q$"))) {
  throw new Error("Un reemplazo de 20261205152000 lleva «$q$»: cambia el delimitador de este ayudante.");
}

// La capa de lo a prueba (ADR-0738, 7b-1) parcha encima la línea del margen del Balance que escribe esta: se deshace primero.
// 20261224171000 (ADR-0774) cambió después esta misma función: se deshace antes y se vuelve a pegar al final (solo si las demás capas ya están puestas).
export const DESHACER_MARGEN = texto
  ? `${DESHACER_DIARIO_UNA_VEZ}${DESHACER_A_PRUEBA}reset role;\ndo $deshacer_margen$\nbegin\n${[...lista]
      .reverse()
      .map(({ firma, viejo, nuevo }) => `  execute replace(pg_get_functiondef('${firma}'::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`)
      .join("\n")}\nend $deshacer_margen$;\n`
  : "";
// La actividad 4 crea entero el margen sin vender y su línea del Balance la parcha la capa de lo a prueba (ADR-0738, 7b-1): esa capa se deshace
// antes (si no, volver a pegar la actividad 4 no encuentra su línea y agrega otra) y se vuelve a pegar después.
export const REHACER_MARGEN = texto ? `${DESHACER_DIARIO_UNA_VEZ}${DESHACER_A_PRUEBA}reset role;\n${texto}\nreset lock_timeout;\n${REHACER_A_PRUEBA}${REHACER_DIARIO_UNA_VEZ}` : "";
export const PEGAR_DE_NUEVO_MARGEN = (migracion) => `${DESHACER_MARGEN}${migracion}\n${REHACER_MARGEN}`;
