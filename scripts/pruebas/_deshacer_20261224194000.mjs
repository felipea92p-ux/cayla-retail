/**
 * 20261224194000 (ADR-0777, «la comprobación del Balance a tiempo») cambia con reemplazos anclados el texto de `fn_bal_stock_lineas`,
 * `fn_bal_por_recibir`, `fn_bal_causas_mercaderia` y `fn_conciliacion_contable`, y muda los cuerpos de `fn_bal_dinero`, `fn_bal_causas_dinero` y
 * `fn_bal_otro_camino` a versiones internas que reciben el libro del dinero ya armado. Las pruebas que vuelven a pegar migraciones viejas buscan en esas
 * funciones un texto que ya no está ahí: abortan o, con un `replace` a secas, no cambian nada y siguen midiendo otra cosa sin decirlo.
 *
 * Igual que `_deshacer_20261224171000.mjs`, dentro de la transacción de la prueba (que se deshace):
 *   · `DESHACER_COMPROBACION` devuelve las siete funciones a su texto de `main` de antes y quita las tres internas. Se arma LEYENDO la migración (cada
 *     reemplazo al revés), así no se desfasa, y comprueba el md5 de cada una contra el candado de la propia migración;
 *   · `REHACER_COMPROBACION` vuelve a pegarla, si las siete están como en `main` y el libro armado una vez (20261223214000) sigue puesto. Si la prueba
 *     dejó alguna en un texto más viejo (otra capa todavía sin rehacer, o una migración vieja a propósito), no hace nada y la prueba sigue con las de
 *     antes, que responden lo mismo: eso lo vigila `comprobacion_de_balance_a_tiempo.mjs`, cifra por cifra;
 *   · `PEGAR_DE_NUEVO_SIN_COMPROBACION(sql)` envuelve un pegado viejo con las dos.
 * En una rama sin la migración, o en una base donde todavía no está pegada, deshacer no hace nada. Se ejecuta por `psql` (usa `\gset` y `\if`).
 *
 * Es también la vuelta atrás de producción: `node scripts/pruebas/_deshacer_20261224194000.mjs --imprimir` escribe el SQL para pegar.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const leer = (archivo) => {
  try {
    return readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "supabase", "migrations", archivo), "utf8");
  } catch {
    return ""; // Una rama sin la migración: no hay nada que deshacer ni rehacer.
  }
};
const MIGRACION = leer("20261224194000_la_comprobacion_del_balance_a_tiempo.sql");
const LIBRO = "retail.dinero_libro_armado";

const falta = (que) => {
  throw new Error(`_deshacer_20261224194000: ${que}; actualiza este archivo.`);
};

/** Los cambios de la migración, en su orden: `{ firma, cabecera (null si cambia en su sitio), cambios: [[viejo, nuevo], …] }`. */
export function cambiosDeLaComprobacion() {
  const llamadas = MIGRACION.match(/^select pg_temp\.comprobacion_cambiar\(/gm) ?? [];
  const lista = [
    ...MIGRACION.matchAll(/^select pg_temp\.comprobacion_cambiar\('([^']+)',\s*(null|\$cabecera\$[\s\S]*?\$cabecera\$),\s*array\[([\s\S]*?)\n {2}\]\);/gm),
  ].map(([, firma, cabecera, textos]) => {
    const t = [...textos.matchAll(/\$([vn])\$([\s\S]*?)\$\1\$/g)].map((m) => m[2]);
    if (t.length === 0 || t.length % 2) falta(`no entiendo los cambios de ${firma}`);
    const cambios = [];
    for (let i = 0; i < t.length; i += 2) cambios.push([t[i], t[i + 1]]);
    return { firma, cabecera: cabecera === "null" ? null : cabecera.replaceAll("$cabecera$", ""), cambios };
  });
  if (lista.length !== llamadas.length) falta(`la migración hace ${llamadas.length} cambios y leí ${lista.length}`);
  return lista;
}

/** El candado de la migración: el md5 que tenía en `main` cada función que ella cambia. */
export function md5DeAntes() {
  const candado = /do \$candado\$([\s\S]*?)\$candado\$;/.exec(MIGRACION)?.[1] ?? "";
  return Object.fromEntries([...candado.matchAll(/\('(retail\.[^']+\))', '([0-9a-f]{32})', '[0-9a-f]{32}'\)/g)].map((m) => [m[1], m[2]]));
}

const comoLista = (md5) =>
  Object.entries(md5)
    .map(([firma, m]) => `    ('${firma}', '${m}')`)
    .join(",\n");

/** `retail.fn_x(date)` → `retail.fn_x_de(date,retail.dinero_libro_armado)`: la interna adonde se mudó su cuerpo. */
const internaDe = (firma) => firma.replace(/\((.*)\)$/, `_de($1,${LIBRO})`);

function deshacer() {
  if (!MIGRACION) return "";
  const lista = cambiosDeLaComprobacion();
  const antes = md5DeAntes();
  if (lista.length !== 7 || Object.keys(antes).length !== 7) falta(`esperaba 7 cambios y 7 md5, y leí ${lista.length} y ${Object.keys(antes).length}`);
  const cuerpoDe = (firma, cambios) =>
    `  v_cuerpo := (select p.prosrc from pg_proc p where p.oid = '${firma}'::regprocedure);\n${[...cambios]
      .reverse()
      .map(([viejo, nuevo]) => `  v_cuerpo := replace(v_cuerpo, $n$${nuevo}$n$, $v$${viejo}$v$);`)
      .join("\n")}`;
  const pasos = lista.map(({ firma, cabecera, cambios }) => {
    if (!cabecera) {
      return `${cuerpoDe(firma, cambios)}
  v_viejo := (select p.prosrc from pg_proc p where p.oid = '${firma}'::regprocedure);
  execute replace(pg_get_functiondef('${firma}'::regprocedure), v_viejo, v_cuerpo);`;
    }
    // La cabecera de antes: la de la interna, con su nombre de siempre y sin el libro.
    const cabeceraDeAntes = cabecera.replace(/(create or replace function retail\.\w+)_de\(/, "$1(").replace(`, p_libro ${LIBRO})`, ")");
    if (cabeceraDeAntes === cabecera || cabeceraDeAntes.includes("p_libro")) falta(`no entiendo la cabecera de ${firma}`);
    return `${cuerpoDe(internaDe(firma), cambios)}
  execute $c$${cabeceraDeAntes}$c$ || ' as ' || quote_literal(v_cuerpo);`;
  });
  const internas = lista.filter((c) => c.cabecera).map((c) => internaDe(c.firma));
  return `reset role;
do $deshacer_comprobacion$
declare
  v_cuerpo text;
  v_viejo text;
  v record;
begin
  -- Una base donde la migración no está pegada: no hay nada que deshacer.
  if to_regprocedure('${internas[0]}') is null then
    return;
  end if;
${pasos.join("\n")}
${internas.map((firma) => `  drop function ${firma};`).join("\n")}
  for v in select * from (values
${comoLista(antes)}
  ) as t(firma, de_antes) loop
    if (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(v.firma)) is distinct from v.de_antes then
      raise exception '_deshacer_20261224194000: % no volvió a su texto de antes. Si una migración posterior la cambió, deshaz primero la suya.', v.firma;
    end if;
  end loop;
end
$deshacer_comprobacion$;
`;
}

function rehacer() {
  if (!MIGRACION) return "";
  // Callada: las pruebas leen sus salidas por posición y los `select` de la migración sumarían filas.
  const sql = MIGRACION.replace(/^select pg_temp\.comprobacion_cambiar\(([\s\S]*?\n {2}\])\);/gm, "do $cambiar$ begin perform pg_temp.comprobacion_cambiar($1); end $cambiar$;").replace(
    /^select '20261224194000 · QUEDÓ BIEN[^\n]*\n/m,
    "",
  );
  // Y devuelve el `search_path` que encontró: las huellas de otras pruebas (`pg_get_functiondef`) escriben los tipos según el que esté puesto.
  return `reset role;
select current_setting('search_path') as _sp_de_la_comprobacion \\gset
select not exists (select 1 from (values
${comoLista(md5DeAntes())}
  ) as t(firma, de_antes) where (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(t.firma)) is distinct from t.de_antes)
  and to_regprocedure('retail.fn_dinero_libro_al(date,${LIBRO})') is not null as _comprobacion_como_en_main \\gset
\\if :_comprobacion_como_en_main
${sql}
\\endif
reset lock_timeout;
select set_config('search_path', :'_sp_de_la_comprobacion', false) \\g /dev/null
`;
}

export const DESHACER_COMPROBACION = deshacer();
export const REHACER_COMPROBACION = rehacer();
export const PEGAR_DE_NUEVO_SIN_COMPROBACION = (sql) => `${DESHACER_COMPROBACION}${sql}\n${REHACER_COMPROBACION}`;

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes("--imprimir")) {
  console.log(
    `set search_path = retail, public, extensions;\nset lock_timeout = '3s';\n${DESHACER_COMPROBACION.replace(/^reset role;\n/, "")}reset lock_timeout;\nselect '20261224194000 · DESHECHA: las siete funciones volvieron a su texto de antes' as resultado;`,
  );
}
