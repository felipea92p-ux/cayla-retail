/**
 * Varias pruebas vuelven a pegar, dentro de su transacción (que se deshace), la migración vieja que prueban. 20261204202000 (ADR-0734,
 * el Taller y la tienda con dos costos) cambia funciones que esas migraciones crean enteras o parchan por ancla:
 *   · por ancla (su PARTE 3): los candados de los traslados y lo que valoriza por sede (Existencias, el balance, Pérdidas, el diario).
 *     Tres de sus reemplazos caen DENTRO del texto nuevo de un reemplazo viejo (`fn_asientos` de 20261106002000 y 20261107001000,
 *     `fn_estado_resultados` de 20261029154000), y el candado de md5 de 20261014180000 ya no reconoce `cerrar_traslado_con_diferencia`:
 *     el pegado viejo aborta. Así se quiere: si alguien volviera a pegar en producción una de esas migraciones, abortaría entera en vez
 *     de devolver en silencio una función al costo único.
 *   · enteras (su PARTE 2): `fn_recalcular_costo_variante` y `fn_costo_real_taller`. Un pegado viejo que las crea de nuevo las deja como
 *     antes de los dos costos. Devolver el costo al deshacer un cierre o una tanda ya no vive aquí: vive en la puerta de ADR-0735
 *     (`fn_revertir_costo_de_entrada`), que `20261207234000` reescribe con los dos costos; por eso rehacer los dos costos la vuelve a pegar
 *     también (un pegado viejo de `20261105213000` o de `20261204205000` la dejaría con un solo costo).
 *
 * Igual que `_deshacer_0622.mjs`, dentro de la transacción de la prueba:
 *   · `DESHACER_DOS_COSTOS` devuelve cada reemplazo anclado a su texto de antes, leídos de la propia migración y en orden contrario
 *     (nada se escribe dos veces); ahí el pegado viejo encuentra lo que busca;
 *   · `REHACER_DOS_COSTOS` vuelve a pegar 20261204202000 entera (cada parte se puede pegar dos veces) y la puerta de 20261207234000, así la
 *     prueba mide los dos costos.
 * `PEGAR_DE_NUEVO_DOS_COSTOS(migracion)` envuelve un pegado viejo con las dos. En una rama sin 20261204202000 no hace nada.
 *
 * La 3b (20261204224000, la venta interna del Taller) va ENCIMA: parcha por ancla el diario, el estado de resultados, el cuadre y el
 * presupuesto, y reescribe el disparador que esta migración crea. Por eso deshacer los dos costos empieza por deshacer la 3b (lo último que
 * se pegó sale primero) y rehacerlos termina volviendo a pegarla: sin ella, el disparador volvería a recibir sin precio
 * (`_deshacer_20261204224000.mjs`). Las líneas del Balance (20261205151000) reemplazan enteros dos cuerpos que la 3a parcha: rehacer los dos
 * costos las deshace antes de volver a pegar la 3a (que si no, no encuentra su texto en `fn_bal_stock`) y las vuelve a pegar al final. El
 * margen sin vender (20261205152000, actividad 4) va arriba de todo: lo deshace y lo rehace la capa de la venta interna.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DESHACER_DIARIO_UNA_VEZ } from "./_deshacer_20261224171000.mjs";
import { DESHACER_VENTA_INTERNA, REHACER_VENTA_INTERNA } from "./_deshacer_20261204224000.mjs";
import { DESHACER_LINEAS } from "./_deshacer_20261205151000.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRACION = join(AQUI, "..", "..", "supabase", "migrations", "20261204202000_dos_costos_taller_y_tienda.sql");

// La regla de los dos costos al deshacer una entrada (cierre o tanda), en la puerta de ADR-0735.
const PUERTA = join(AQUI, "..", "..", "supabase", "migrations", "20261207234000_dos_costos_al_deshacer_una_entrada.sql");

let texto = "";
try {
  texto = readFileSync(MIGRACION, "utf8");
} catch {
  // Una rama sin 20261204202000: no hay nada que deshacer ni rehacer.
}
let puerta = "";
try {
  puerta = readFileSync(PUERTA, "utf8");
} catch {
  // Una rama sin 20261207234000: la puerta se queda como la dejó ADR-0735.
}

/** Los reemplazos anclados de la migración, en el orden en que los aplica: `[{ firma, viejo, nuevo }]`. */
export function reemplazosDosCostos() {
  return [...texto.matchAll(/pg_temp\.reemplazar_dos_costos\(\s*'([^']+)',\s*\$v\$([\s\S]*?)\$v\$,\s*\$v\$([\s\S]*?)\$v\$(?:,\s*\d+)?\s*\);/g)].map((m) => ({
    firma: m[1],
    viejo: m[2],
    nuevo: m[3],
  }));
}

const lista = reemplazosDosCostos();
const llamadas = (texto.match(/select pg_temp\.reemplazar_dos_costos\(/g) ?? []).length;
if (lista.length !== llamadas) {
  throw new Error(`20261204202000 hace ${llamadas} reemplazos anclados y este ayudante leyó ${lista.length}: no puede deshacerlos todos.`);
}
if (lista.some((r) => r.viejo.includes("$q$") || r.nuevo.includes("$q$"))) {
  throw new Error("Un reemplazo de 20261204202000 lleva «$q$»: cambia el delimitador de este ayudante.");
}

export const DESHACER_DOS_COSTOS = texto
  ? `${DESHACER_VENTA_INTERNA}reset role;\ndo $deshacer_dos_costos$\nbegin\n${[...lista]
      .reverse()
      .map(({ firma, viejo, nuevo }) => `  execute replace(pg_get_functiondef('${firma}'::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`)
      .join("\n")}\nend $deshacer_dos_costos$;\n`
  : "";
// 20261224171000 (ADR-0774) cambió después `fn_conteo_explicado`: se deshace antes; la vuelve a pegar REHACER_VENTA_INTERNA al final.
export const REHACER_DOS_COSTOS = texto
  ? `${DESHACER_DIARIO_UNA_VEZ}${DESHACER_LINEAS}reset role;\n${texto}\nreset lock_timeout;\n${puerta}\nreset lock_timeout;\n${REHACER_VENTA_INTERNA}`
  : "";
export const PEGAR_DE_NUEVO_DOS_COSTOS = (migracion) => `${DESHACER_DOS_COSTOS}${migracion}\n${REHACER_DOS_COSTOS}`;
