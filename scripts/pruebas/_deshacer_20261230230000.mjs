/**
 * 20261230230000 (ADR-0786, «las lecturas pesadas hacen fila») le agrega, con un reemplazo anclado, la llamada al cupo a cinco funciones:
 * `fn_asientos`, `fn_dinero_libro_armar`, `fn_resumen_finanzas_partes`, `fn_costo_estimado_resumen` y `fn_finanzas_confianza`. Las pruebas que
 * vuelven a pegar migraciones viejas comprueban el md5 de varias de ellas contra el candado de SU migración (20261224171000 y las de antes): con
 * la línea nueva no calza y abortan. Y la que vuelve a pegar 20261223214000 deja `fn_dinero_libro_armar` sin la llamada sin decirlo.
 *
 * Igual que `_deshacer_20261224194000.mjs`, dentro de la transacción de la prueba (que se deshace):
 *   · `DESHACER_CUPO` les quita la llamada a las cinco y comprueba que cada una volvió, byte por byte, a su texto de antes (el md5 del candado de
 *     la migración). La que no trae la llamada (una base sin la migración, o un texto más viejo) se queda como está;
 *   · `REHACER_CUPO` se la vuelve a poner a la que esté como en `main` de antes, y comprueba que quedó la que se probó. La que esté en un texto más
 *     viejo (otra capa todavía sin rehacer, o una migración vieja a propósito) se queda como está: responde lo mismo, porque el cupo no cambia
 *     ninguna cifra (lo vigila `cupo_de_lecturas_pesadas.mjs`, byte por byte);
 *   · `PEGAR_DE_NUEVO_SIN_CUPO(sql)` envuelve un pegado viejo con las dos.
 * Los textos se LEEN de la migración: así no se desfasan. La tabla `cupo_de_lecturas` y `fn_cupo_de_lectura_pesada` se quedan: apagadas no cambian
 * ninguna respuesta. En una rama sin la migración las dos piezas van vacías. Son SQL a secas (sin `\gset` ni `\if`): también se pueden pegar.
 *
 * Quién las usa: `_deshacer_20261224171000.mjs` (la capa de abajo en `fn_asientos`, el Resumen y `fn_costo_estimado_resumen`) empieza por `DESHACER_CUPO` y termina con
 * `REHACER_CUPO`; por ella pasan las demás capas del diario y la del libro del dinero (`_deshacer_20261223214000.mjs`). Y
 * `cupo_de_lecturas_pesadas.mjs` arma con ellas su control.
 *
 * Es también la vuelta atrás de producción: `node scripts/pruebas/_deshacer_20261230230000.mjs --imprimir` escribe el SQL para pegar.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const leer = (archivo) => {
  try {
    return readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "supabase", "migrations", archivo), "utf8");
  } catch {
    // relleno-a-proposito: en una rama sin la migración no hay nada que deshacer ni rehacer, y las dos piezas van vacías.
    return "";
  }
};
const MIGRACION = leer("20261230230000_las_lecturas_pesadas_hacen_fila.sql");

const falta = (que) => {
  throw new Error(`_deshacer_20261230230000: ${que}; actualiza este archivo.`);
};

/** Los cambios de la migración, en su orden: `{ firma, cambios: [[viejo, nuevo], …] }`. */
export function cambiosDelCupo() {
  const llamadas = MIGRACION.match(/^select pg_temp\.cupo_cambiar\(/gm) ?? [];
  const lista = [...MIGRACION.matchAll(/^select pg_temp\.cupo_cambiar\('([^']+)',\s*array\[([\s\S]*?)\n {2}\]\);/gm)].map(([, firma, textos]) => {
    const t = [...textos.matchAll(/\$([vn])\$([\s\S]*?)\$\1\$/g)].map((m) => m[2]);
    if (t.length === 0 || t.length % 2) falta(`no entiendo los cambios de ${firma}`);
    const cambios = [];
    for (let i = 0; i < t.length; i += 2) cambios.push([t[i], t[i + 1]]);
    return { firma, cambios };
  });
  if (lista.length !== llamadas.length) falta(`la migración hace ${llamadas.length} cambios y leí ${lista.length}`);
  return lista;
}

/** El candado de la migración: `{ firma: { antes, nueva } }`, el md5 de cada función en `main` de antes y con la llamada al cupo. */
export function md5DelCupo() {
  const candado = /do \$candado\$([\s\S]*?)\$candado\$;/.exec(MIGRACION)?.[1] ?? "";
  return Object.fromEntries([...candado.matchAll(/\('(retail\.[^']+\))', '([0-9a-f]{32})', '([0-9a-f]{32})'\)/g)].map((m) => [m[1], { antes: m[2], nueva: m[3] }]));
}

/** Los cambios con su md5 de partida y de llegada; lanza si la migración cambió de forma. */
function piezas() {
  const lista = cambiosDelCupo();
  const md5 = md5DelCupo();
  if (lista.length !== 5 || Object.keys(md5).length !== 5) falta(`esperaba 5 cambios y 5 md5, y leí ${lista.length} y ${Object.keys(md5).length}`);
  return lista.map(({ firma, cambios }) => ({ firma, cambios, ...(md5[firma] ?? falta(`el candado no nombra ${firma}`)) }));
}

/** Pasa una función de `de` a `a` (md5), solo si está en `de`; `reemplazos` son las líneas `v_cuerpo := replace(…)`. */
const pasar = ({ firma, de, a, reemplazos, queNoCalza }) => `  v_viejo := (select p.prosrc from pg_proc p where p.oid = to_regprocedure('${firma}'));
  if md5(v_viejo) = '${de}' then
    v_cuerpo := v_viejo;
${reemplazos}
    if md5(v_cuerpo) <> '${a}' then
      raise exception '_deshacer_20261230230000: ${firma} ${queNoCalza}';
    end if;
    execute replace(pg_get_functiondef('${firma}'::regprocedure), v_viejo, v_cuerpo);
  end if;`;

function deshacer() {
  if (!MIGRACION) return "";
  const pasos = piezas().map(({ firma, cambios, antes, nueva }) =>
    pasar({
      firma,
      de: nueva,
      a: antes,
      reemplazos: [...cambios].reverse().map(([viejo, nuevo]) => `    v_cuerpo := replace(v_cuerpo, $n$${nuevo}$n$, $v$${viejo}$v$);`).join("\n"),
      queNoCalza: "no volvió a su texto de antes. Si una migración posterior la cambió, deshaz primero la suya.",
    }),
  );
  return `reset role;
do $deshacer_cupo$
declare
  v_cuerpo text;
  v_viejo text;
begin
${pasos.join("\n")}
end
$deshacer_cupo$;
`;
}

function rehacer() {
  if (!MIGRACION) return "";
  const pasos = piezas().map(({ firma, cambios, antes, nueva }) =>
    pasar({
      firma,
      de: antes,
      a: nueva,
      reemplazos: cambios.map(([viejo, nuevo]) => `    v_cuerpo := replace(v_cuerpo, $v$${viejo}$v$, $n$${nuevo}$n$);`).join("\n"),
      queNoCalza: "no quedó como la que se probó.",
    }),
  );
  return `reset role;
do $rehacer_cupo$
declare
  v_cuerpo text;
  v_viejo text;
begin
  -- Una base donde la migración no está pegada: la función del cupo no existe y no hay nada que volver a llamar.
  if to_regprocedure('retail.fn_cupo_de_lectura_pesada()') is null then
    return;
  end if;
${pasos.join("\n")}
end
$rehacer_cupo$;
`;
}

export const DESHACER_CUPO = deshacer();
export const REHACER_CUPO = rehacer();
export const PEGAR_DE_NUEVO_SIN_CUPO = (sql) => `${DESHACER_CUPO}${sql}\n${REHACER_CUPO}`;

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes("--imprimir")) {
  console.log(
    `set search_path = retail, public, extensions;\nset lock_timeout = '3s';\n${DESHACER_CUPO.replace(/^reset role;\n/, "")}reset lock_timeout;\nselect '20261230230000 · DESHECHA: las cinco funciones que pedían turno volvieron a su texto de antes (la fila y la función del cupo se quedan, sin uso)' as resultado;`,
  );
}
