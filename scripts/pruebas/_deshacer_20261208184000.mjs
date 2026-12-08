/**
 * 20261208184000 (ADR-0738, corte 7b-1: el Taller cobra lo pedido y lo de más queda a prueba) parcha por ancla tres funciones de las capas de
 * abajo: el asiento de la venta interna (`fn_asientos_venta_interna`, que la 3c reescribe entera), el margen sin vender (`fn_margen_sin_vender_al`,
 * que la actividad 4 crea entera) y el Balance general (la línea del margen que escribe la actividad 4, por ancla). Una prueba que vuelve a pegar,
 * dentro de su transacción, la 3c o la actividad 4 (o una capa que las rehace) las deja sin lo a prueba; deshacer la actividad 4 empieza por
 * deshacer esta. Encima va la 7b-2 (`_deshacer_20261208195000.mjs`): deshacer esta empieza por deshacer aquella, y rehacerla termina
 * rehaciéndola.
 *
 * Es la capa de arriba de todas las de ADR-0734 y ADR-0738:
 *   · `DESHACER_A_PRUEBA` devuelve cada reemplazo anclado a su texto de antes, leídos de la propia migración y en orden contrario (las cuentas y
 *     las funciones nuevas se quedan: con las dos funciones de antes nadie las lee);
 *   · `REHACER_A_PRUEBA` vuelve a pegar 20261208184000 entera (se puede pegar dos veces). Rehacer la 3c (`_deshacer_20261205003000.mjs`) y la
 *     actividad 4 (`_deshacer_20261205152000.mjs`) termina con esto.
 * En una rama sin 20261208184000 no hace nada.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DESHACER_COBRADO, REHACER_COBRADO } from "./_deshacer_20261208195000.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRACION = join(AQUI, "..", "..", "supabase", "migrations", "20261208184000_venta_del_taller_contra_el_pedido.sql");

let texto = "";
try {
  texto = readFileSync(MIGRACION, "utf8");
} catch {
  // Una rama sin 20261208184000: no hay nada que deshacer ni rehacer.
}

/** Los reemplazos anclados de la migración, en el orden en que los aplica: `[{ firma, viejo, nuevo }]`. */
export function reemplazosAPrueba() {
  return [...texto.matchAll(/pg_temp\.reemplazar_20261208184000\(\s*'([^']+)',\s*\$v\$([\s\S]*?)\$v\$,\s*\$v\$([\s\S]*?)\$v\$\s*\);/g)].map((m) => ({
    firma: m[1],
    viejo: m[2],
    nuevo: m[3],
  }));
}

const lista = reemplazosAPrueba();
const llamadas = (texto.match(/select pg_temp\.reemplazar_20261208184000\(/g) ?? []).length;
if (lista.length !== llamadas) {
  throw new Error(`20261208184000 hace ${llamadas} reemplazos anclados y este ayudante leyó ${lista.length}: no puede deshacerlos todos.`);
}
if (lista.some((r) => r.viejo.includes("$q$") || r.nuevo.includes("$q$"))) {
  throw new Error("Un reemplazo de 20261208184000 lleva «$q$»: cambia el delimitador de este ayudante.");
}

// La 7b-2 (`_deshacer_20261208195000.mjs`) parcha encima el margen a prueba y el asiento: se deshace primero y se rehace al final.
export const DESHACER_A_PRUEBA = texto
  ? `${DESHACER_COBRADO}reset role;\ndo $deshacer_a_prueba$\nbegin\n${[...lista]
      .reverse()
      .map(({ firma, viejo, nuevo }) => `  execute replace(pg_get_functiondef('${firma}'::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`)
      .join("\n")}\nend $deshacer_a_prueba$;\n`
  : "";
export const REHACER_A_PRUEBA = texto ? `reset role;\n${texto}\nreset lock_timeout;\n${REHACER_COBRADO}` : "";
