/**
 * 20261223024000 (ADR-0761, «Finanzas bajo el tope») cambia tres funciones con reemplazos de texto: cinco `with` de
 * `fn_estado_resultados` ganan `materialized`, la CTE `metas` de `fn_presupuesto_vs_real_de` se reescribe y `fn_bal_stock` cambia ENTERA
 * (el costo a una fecha pasada, en una pasada por la historia de costos). La respuesta de las tres es la misma de antes.
 *
 * Este ayudante lee esos reemplazos de la PROPIA migración (no los copia: no se pueden desfasar) y arma, para la transacción de una prueba:
 *   · `DESHACER_BAJO_EL_TOPE`: las tres funciones como estaban en `main` antes de la migración (cada reemplazo al revés, en orden contrario).
 *     Lo usa `finanzas_bajo_el_tope.mjs` para comparar la versión de antes con la nueva, cifra por cifra.
 *   · `REHACER_BAJO_EL_TOPE`: los mismos reemplazos, hacia adelante.
 *   · `DESHACER_VALOR_DEL_STOCK` / `REHACER_VALOR_DEL_STOCK`: solo el de `fn_bal_stock`. 20261205151000 (las líneas del Balance) reemplaza el
 *     cuerpo ENTERO de esa función buscándolo tal cual, y su ayudante (`_deshacer_20261205151000.mjs`) hace lo mismo al revés: con el cuerpo
 *     nuevo no lo encontrarían. Por eso ese ayudante devuelve antes `fn_bal_stock` al cuerpo de `main` y, al terminar, vuelve a dejar el nuevo.
 *
 * Los reemplazos son `replace` de texto: si la función no tiene el texto que se busca (porque otra capa ya la cambió, o porque la base no
 * tiene esta migración), no cambian nada. Desde 20261224171000 (ADR-0774) el cuerpo de `fn_estado_resultados` vive en `fn_estado_resultados_de`:
 * deshacer el tope deshace antes esa migración, y rehacerlo la vuelve a poner al final (la de `fn_bal_stock` no lo necesita: no la toca). Se ejecutan como dueño (`reset role`). En una rama sin 20261223024000 todo queda vacío.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DESHACER_DIARIO_UNA_VEZ, REHACER_DIARIO_UNA_VEZ } from "./_deshacer_20261224171000.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRACION = join(AQUI, "..", "..", "supabase", "migrations", "20261223024000_finanzas_bajo_el_tope.sql");
const FIRMA_VALOR_DEL_STOCK = "retail.fn_bal_stock(date)";

let texto = "";
try {
  texto = readFileSync(MIGRACION, "utf8");
} catch {
  // Una rama sin 20261223024000: no hay nada que deshacer ni rehacer.
}

/** Los reemplazos de la migración, en el orden en que los aplica: `[{ firma, viejo, nuevo }]`. */
export function reemplazosBajoElTope() {
  return [...texto.matchAll(/select pg_temp\.bajo_el_tope_reemplazar\(\s*'([^']+)',\s*\$v\$([\s\S]*?)\$v\$,\s*\$n\$([\s\S]*?)\$n\$,\s*\d+\);/g)].map((m) => ({
    firma: m[1],
    viejo: m[2],
    nuevo: m[3],
  }));
}

const lista = reemplazosBajoElTope();
const llamadas = (texto.match(/^select pg_temp\.bajo_el_tope_reemplazar\(/gm) ?? []).length;
if (lista.length !== llamadas) {
  throw new Error(`20261223024000 hace ${llamadas} reemplazos y este ayudante leyó ${lista.length}: no puede deshacerlos todos.`);
}
if (lista.some((r) => r.viejo.includes("$q$") || r.nuevo.includes("$q$"))) {
  throw new Error("Un reemplazo de 20261223024000 lleva «$q$»: cambia el delimitador de este ayudante.");
}

const bloque = (etiqueta, pares) =>
  pares.length
    ? `reset role;\ndo $${etiqueta}$\nbegin\n${pares
        .map(([firma, de, a]) => `  execute replace(pg_get_functiondef('${firma}'::regprocedure), $q$${de}$q$, $q$${a}$q$);`)
        .join("\n")}\nend $${etiqueta}$;\n`
    : "";
const alReves = (rs) => [...rs].reverse().map((r) => [r.firma, r.nuevo, r.viejo]);
const haciaAdelante = (rs) => rs.map((r) => [r.firma, r.viejo, r.nuevo]);
const delStock = lista.filter((r) => r.firma === FIRMA_VALOR_DEL_STOCK);

export const DESHACER_BAJO_EL_TOPE = lista.length ? `${DESHACER_DIARIO_UNA_VEZ}${bloque("deshacer_bajo_el_tope", alReves(lista))}` : "";
export const REHACER_BAJO_EL_TOPE = lista.length ? `${bloque("rehacer_bajo_el_tope", haciaAdelante(lista))}${REHACER_DIARIO_UNA_VEZ}` : "";
export const DESHACER_VALOR_DEL_STOCK = bloque("deshacer_valor_del_stock", alReves(delStock));
export const REHACER_VALOR_DEL_STOCK = bloque("rehacer_valor_del_stock", haciaAdelante(delStock));
