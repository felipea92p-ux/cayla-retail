/**
 * 20261204224000 (ADR-0734, parte 3b: la venta interna del Taller) parcha por ancla cuatro funciones —el diario vivo (`fn_asientos`), el
 * estado de resultados, el cuadre de Ventas y el presupuesto— y reescribe entero el disparador de la 3a (`fn_costo_cruza_al_entrar`). Una
 * prueba que vuelve a pegar, dentro de su transacción, una migración vieja que crea o parcha esas funciones choca con ella: el reemplazo de
 * `fn_asientos` de 20261107001000 termina justo donde la 3b agrega su línea, y volver a pegar la 3a deja el disparador sin precio.
 *
 * Igual que `_deshacer_20261204202000.mjs` (que ya usa estas dos: deshacer y rehacer los dos costos incluye esta capa, que va encima):
 *   · `DESHACER_VENTA_INTERNA` devuelve cada reemplazo anclado a su texto de antes, leídos de la propia migración y en orden contrario;
 *   · `REHACER_VENTA_INTERNA` vuelve a pegar 20261204224000 entera (se puede pegar dos veces): el disparador vuelve a mirar el precio.
 * En una rama sin 20261204224000 no hace nada. La 3c (20261205003000) va ENCIMA y reescribe el asiento y el disparador: rehacer esta capa
 * vuelve a pegar también la 3c (`_deshacer_20261205003000.mjs`). Las líneas del Balance (20261205151000) van encima: deshacer esta capa
 * empieza por deshacerlas y rehacerla termina volviendo a pegarlas (`_deshacer_20261205151000.mjs`). El margen sin vender (20261205152000, la
 * actividad 4) va encima de todas y reescribe el bloque «Venta interna» del estado de resultados: deshacer esta capa empieza por deshacerlo,
 * y rehacerla también (así la 3b encuentra su bloque y no hace nada con él) y termina volviendo a pegarlo (`_deshacer_20261205152000.mjs`).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { REHACER_FALLA_SOLA } from "./_deshacer_20261205003000.mjs";
import { DESHACER_COSTO_ESTIMADO, REHACER_COSTO_ESTIMADO } from "./_deshacer_20261208140000.mjs";
import { DESHACER_LINEAS, REHACER_LINEAS } from "./_deshacer_20261205151000.mjs";
import { DESHACER_MARGEN, REHACER_MARGEN } from "./_deshacer_20261205152000.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRACION = join(AQUI, "..", "..", "supabase", "migrations", "20261204224000_venta_interna_del_taller.sql");

let texto = "";
try {
  texto = readFileSync(MIGRACION, "utf8");
} catch {
  // Una rama sin 20261204224000: no hay nada que deshacer ni rehacer.
}

/** Los reemplazos anclados de la migración, en el orden en que los aplica: `[{ firma, viejo, nuevo }]`. */
export function reemplazosVentaInterna() {
  return [...texto.matchAll(/pg_temp\.reemplazar_venta_interna\(\s*'([^']+)',\s*\$v\$([\s\S]*?)\$v\$,\s*\$v\$([\s\S]*?)\$v\$(?:,\s*\d+)?\s*\);/g)].map(
    (m) => ({ firma: m[1], viejo: m[2], nuevo: m[3] }),
  );
}

const lista = reemplazosVentaInterna();
const llamadas = (texto.match(/select pg_temp\.reemplazar_venta_interna\(/g) ?? []).length;
if (lista.length !== llamadas) {
  throw new Error(`20261204224000 hace ${llamadas} reemplazos anclados y este ayudante leyó ${lista.length}: no puede deshacerlos todos.`);
}
if (lista.some((r) => r.viejo.includes("$q$") || r.nuevo.includes("$q$"))) {
  throw new Error("Un reemplazo de 20261204224000 lleva «$q$»: cambia el delimitador de este ayudante.");
}

export const DESHACER_VENTA_INTERNA = texto
  ? // La línea del costo estimado (5a-2) va debajo de la de la venta interna en el diario: se saca antes, o queda colgando.
    `${DESHACER_COSTO_ESTIMADO}${DESHACER_MARGEN}${DESHACER_LINEAS}reset role;\ndo $deshacer_venta_interna$\nbegin\n${[...lista]
      .reverse()
      .map(({ firma, viejo, nuevo }) => `  execute replace(pg_get_functiondef('${firma}'::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`)
      .join("\n")}\nend $deshacer_venta_interna$;\n`
  : "";
export const REHACER_VENTA_INTERNA = texto
  ? // La 3c va sin la capa de lo a prueba (ADR-0738, 7b-1): esa capa necesita la actividad 4, y la vuelve a pegar REHACER_MARGEN al final.
    // La línea del costo estimado (5a-2), debajo de la de la venta interna, vuelve al final.
    `${DESHACER_MARGEN}reset role;\n${texto}\nreset lock_timeout;\n${REHACER_FALLA_SOLA}${REHACER_LINEAS}${REHACER_MARGEN}${REHACER_COSTO_ESTIMADO}`
  : "";
