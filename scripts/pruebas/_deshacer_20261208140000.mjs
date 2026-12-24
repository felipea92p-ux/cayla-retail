/**
 * 20261208140000 (ADR-0734, 5a-2: completar el costo de una orden estimada) agrega por ancla al diario (`fn_asientos`) su línea, justo debajo de
 * la de la venta interna que escribe la 3b. Deshacer la 3b (`_deshacer_20261204224000.mjs`) devuelve esa línea a su texto de antes, pero no
 * sabe de la que va debajo: la deja colgando, y una migración vieja que se vuelve a pegar (la del conteo, `conteo_explicado.mjs`) ya no encuentra
 * su ancla.
 *
 * Es la capa de arriba de la 3b en el diario:
 *   · `DESHACER_COSTO_ESTIMADO` saca esa línea del diario (el resto de la migración se queda: nadie más lo pisa);
 *   · `REHACER_COSTO_ESTIMADO` la vuelve a poner si falta (se puede correr dos veces).
 * Deshacer la venta interna empieza por deshacer esta, y rehacerla termina rehaciéndola. En una rama sin 20261208140000 no hace nada.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DESHACER_DIARIO_UNA_VEZ, REHACER_DIARIO_UNA_VEZ } from "./_deshacer_20261224171000.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRACION = join(AQUI, "..", "..", "supabase", "migrations", "20261208140000_completar_el_costo_de_una_orden.sql");

let texto = "";
try {
  texto = readFileSync(MIGRACION, "utf8");
} catch {
  // Una rama sin 20261208140000: no hay nada que deshacer ni rehacer.
}

const FIRMA = "retail.fn_asientos(date,date,uuid)";
const reemplazo = [
  ...texto.matchAll(/pg_temp\.reemplazar_20261208140000\(\s*'([^']+)',\s*\$v\$([\s\S]*?)\$v\$,\s*\$v\$([\s\S]*?)\$v\$\s*\);/g),
]
  .map((m) => ({ firma: m[1], viejo: m[2], nuevo: m[3] }))
  .find((r) => r.firma === FIRMA);
if (texto && !reemplazo) {
  throw new Error("20261208140000 ya no parcha el diario por ancla como este ayudante espera: revísalo.");
}
if (reemplazo && (reemplazo.viejo.includes("$q$") || reemplazo.nuevo.includes("$q$"))) {
  throw new Error("El reemplazo del diario de 20261208140000 lleva «$q$»: cambia el delimitador de este ayudante.");
}

// 20261224171000 (ADR-0774) cambió después esta misma función: se deshace antes y se vuelve a pegar al final (solo si las demás capas ya están puestas).
export const DESHACER_COSTO_ESTIMADO = reemplazo
  ? `${DESHACER_DIARIO_UNA_VEZ}reset role;\ndo $deshacer_costo_estimado$\nbegin\n  execute replace(pg_get_functiondef('${FIRMA}'::regprocedure), $q$${reemplazo.nuevo}$q$, $q$${reemplazo.viejo}$q$);\nend $deshacer_costo_estimado$;\n`
  : "";
export const REHACER_COSTO_ESTIMADO = reemplazo
  ? `${DESHACER_DIARIO_UNA_VEZ}reset role;\ndo $rehacer_costo_estimado$\ndeclare v_def text := pg_get_functiondef('${FIRMA}'::regprocedure);\nbegin\n  if position($q$${reemplazo.nuevo}$q$ in v_def) = 0 then\n    execute replace(v_def, $q$${reemplazo.viejo}$q$, $q$${reemplazo.nuevo}$q$);\n  end if;\nend $rehacer_costo_estimado$;\n${REHACER_DIARIO_UNA_VEZ}`
  : "";
