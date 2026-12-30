/**
 * 20261205151000 (ADR-0734, antes de la actividad 4: las líneas del Balance) reemplaza ENTEROS los cuerpos de `fn_bal_stock` y
 * `fn_bal_transito`: ahora leen `fn_bal_stock_lineas` y `fn_bal_transito_lineas` y solo valorizan. Las migraciones viejas que parchan esas dos
 * funciones por ancla ya no encuentran su texto y volver a pegarlas aborta: 20261015115000 (la web anulada) y 20261028212000 (CLAURE) en
 * `fn_bal_stock`, y la 3a (20261204202000) en las dos. Así se quiere: en producción, volver a pegar una de ellas abortaría entera en vez de
 * devolver el Balance a una cuenta vieja.
 *
 * Igual que `_deshacer_20261204202000.mjs`, dentro de la transacción de la prueba:
 *   · `DESHACER_LINEAS` devuelve los dos cuerpos a los que dejó la 3a, leídos de la propia migración (las funciones de líneas se quedan: nadie
 *     más las pisa);
 *   · `REHACER_LINEAS` vuelve a pegar 20261205151000 entera (se puede pegar dos veces).
 * `PEGAR_DE_NUEVO_LINEAS(migracion)` envuelve un pegado viejo con las dos.
 *
 * Va encima de la 3a, la 3b y la 3c: deshacer la venta interna (`_deshacer_20261204224000.mjs`) empieza por deshacer esta, rehacerla
 * termina volviendo a pegarla, y rehacer los dos costos (`_deshacer_20261204202000.mjs`) la deshace antes de volver a pegar la 3a. El margen
 * sin vender (20261205152000, actividad 4) va encima y lee las funciones de líneas, que esta capa no deshace. En una rama sin 20261205151000 no
 * hace nada.
 *
 * Encima de esta va 20261223024000 (ADR-0761): cambia el cuerpo de `fn_bal_stock` (el costo a una fecha pasada, en una pasada), con la misma
 * respuesta. Con ese cuerpo, ni el reemplazo de aquí ni el de la migración encuentran el suyo. Por eso las dos capas empiezan devolviendo
 * `fn_bal_stock` al cuerpo de `main` (`DESHACER_VALOR_DEL_STOCK`) y `REHACER_LINEAS` termina dejando otra vez el nuevo
 * (`REHACER_VALOR_DEL_STOCK`). Las dos son `replace` de texto: si no encuentran lo suyo, no cambian nada.
 *
 * Y encima de todas, 20261224194000 (ADR-0777, la comprobación del Balance a tiempo): cambia `fn_bal_stock_lineas`, que esta migración crea entera, y
 * `fn_bal_causas_mercaderia`, que parchan la de CLAURE y la 3a. Por eso las dos capas empiezan deshaciéndola, y `REHACER_LINEAS` termina volviendo a
 * pegarla (`_deshacer_20261224194000.mjs`).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DESHACER_VALOR_DEL_STOCK, REHACER_VALOR_DEL_STOCK } from "./_deshacer_20261223024000.mjs";
import { DESHACER_COMPROBACION, REHACER_COMPROBACION } from "./_deshacer_20261224194000.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRACION = join(AQUI, "..", "..", "supabase", "migrations", "20261205151000_lineas_del_balance.sql");

let texto = "";
try {
  texto = readFileSync(MIGRACION, "utf8");
} catch {
  // Una rama sin 20261205151000: no hay nada que deshacer ni rehacer.
}

/** Los reemplazos de cuerpo entero de la migración, en el orden en que los aplica: `[{ firma, viejo, nuevo }]`. */
export function reemplazosLineas() {
  return [...texto.matchAll(/pg_temp\.reemplazar_lineas\(\s*'([^']+)',\s*\$v\$([\s\S]*?)\$v\$,\s*\$v\$([\s\S]*?)\$v\$\s*\);/g)].map((m) => ({
    firma: m[1],
    viejo: m[2],
    nuevo: m[3],
  }));
}

const lista = reemplazosLineas();
const llamadas = (texto.match(/select pg_temp\.reemplazar_lineas\(/g) ?? []).length;
if (lista.length !== llamadas) {
  throw new Error(`20261205151000 hace ${llamadas} reemplazos y este ayudante leyó ${lista.length}: no puede deshacerlos todos.`);
}
if (lista.some((r) => r.viejo.includes("$q$") || r.nuevo.includes("$q$"))) {
  throw new Error("Un reemplazo de 20261205151000 lleva «$q$»: cambia el delimitador de este ayudante.");
}

export const DESHACER_LINEAS = texto
  ? `${DESHACER_COMPROBACION}${DESHACER_VALOR_DEL_STOCK}reset role;\ndo $deshacer_lineas$\nbegin\n${[...lista]
      .reverse()
      .map(({ firma, viejo, nuevo }) => `  execute replace(pg_get_functiondef('${firma}'::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`)
      .join("\n")}\nend $deshacer_lineas$;\n`
  : "";
export const REHACER_LINEAS = texto
  ? `${DESHACER_COMPROBACION}${DESHACER_VALOR_DEL_STOCK}reset role;\n${texto}\nreset lock_timeout;\n${REHACER_VALOR_DEL_STOCK}${REHACER_COMPROBACION}`
  : "";
export const PEGAR_DE_NUEVO_LINEAS = (migracion) => `${DESHACER_LINEAS}${migracion}\n${REHACER_LINEAS}`;
