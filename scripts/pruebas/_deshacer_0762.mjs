/**
 * ADR-0762 (rendimiento, 20261223031000) parchó con reemplazos ANCLADOS cinco lecturas que migraciones anteriores también parchan:
 * `fn_rendimiento_serie`, `fn_rendimiento_persona_dias`, `fn_analisis_sede`, `fn_plan_compra` y `fn_demanda_sede`. Cambió justo los
 * textos que esas migraciones buscan (la línea de CLAURE, la pregunta por la familia apagada), así que una prueba que vuelve a pegar
 * una de ellas —o que deshace una para medir «desde antes»— ya no encuentra su ancla y aborta («cambió desde que se escribió esta
 * migración»).
 *
 * Igual que `_deshacer_claure.mjs` y `_deshacer_0622.mjs`, dentro de la transacción de la prueba (que se deshace):
 *   · `deshacer0762(firmas)` devuelve esas funciones al cuerpo de main de antes de ADR-0762. Va PRIMERO: el parche más nuevo se
 *     deshace antes que los anteriores. Con `reverso: true`, porque en el plan de campaña un reemplazo usa las variables que declara otro.
 *   · `REHACER_0762` vuelve a pegar la migración (su candado acepta el cuerpo de main), para que la prueba mida la versión de hoy. Solo
 *     sirve si las cinco quedaron en el cuerpo de main o en el nuevo: una prueba que deja otra versión viva no la puede rehacer.
 *   · `rehacer0762(firmas)` rehace SOLO esas (los mismos reemplazos, hacia adelante) y exige que queden con el md5 que nombra la migración:
 *     para una prueba que deja otras de las cinco en una versión más vieja y aun así quiere medir una como está hoy.
 * Que las versiones nuevas responden lo mismo que las de antes lo compara `analisis_bajo_el_tope.mjs`.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { anclados, sqlDeshacer } from "./_deshacer_claure.mjs";

const ARCHIVO = "20261223031000_analisis_bajo_el_tope_rendimiento_analisis_plan_y_demanda.sql";
const RUTA = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "supabase", "migrations", ARCHIVO);

export const SERIE_0762 = "retail.fn_rendimiento_serie(uuid, date, date)";
export const ANALISIS_0762 = "retail.fn_analisis_sede(uuid)";
export const PLAN_0762 = "retail.fn_plan_compra(uuid)";
export const DEMANDA_0762 = "retail.fn_demanda_sede(uuid, integer)";

let migracion = "";
try {
  migracion = readFileSync(RUTA, "utf8");
} catch {
  // Una rama sin ADR-0762: no hay nada que deshacer ni rehacer.
}

/** El SQL que devuelve esas funciones a como estaban antes de ADR-0762 (vacío si la rama no tiene la migración). */
export const deshacer0762 = (firmas) => (migracion ? sqlDeshacer(ARCHIVO, firmas, { reverso: true }) : "");
/** La migración entera, para volver a pegarla (como dueño). */
export const REHACER_0762 = migracion ? `reset role;\n${migracion}\nreset lock_timeout;\n` : "";

/** El md5 que la migración deja en esa función: el segundo de su fila en el candado. */
function md5Nuevo(firma) {
  const fila = migracion.split("\n").find((l) => l.trim().startsWith(`('${firma}', '`)) ?? "";
  const m = fila.match(/', '([0-9a-f]{32})', '([0-9a-f]{32})'/);
  if (!m) throw new Error(`No encontré el candado de ${firma} en ${ARCHIVO}.`);
  return m[2];
}
/** El SQL que rehace SOLO esas funciones desde el cuerpo de main, y aborta si alguna no queda con su md5 de hoy. */
export function rehacer0762(firmas) {
  if (!migracion) return "";
  const pasos = anclados(ARCHIVO, firmas).map(
    ({ firma, viejo, nuevo }) => `  execute replace(pg_get_functiondef('${firma}'::regprocedure), $q$${viejo}$q$, $q$${nuevo}$q$);`,
  );
  const comprobar = firmas.map(
    (f) =>
      `  if (select md5(prosrc) from pg_proc where oid = '${f}'::regprocedure) <> '${md5Nuevo(f)}' then\n    raise exception 'rehacer0762: ${f} no quedó en su versión de hoy.';\n  end if;`,
  );
  return `reset role;\ndo $rehacer_0762$\nbegin\n${[...pasos, ...comprobar].join("\n")}\nend $rehacer_0762$;\n`;
}
