/**
 * 20261224171000 (ADR-0774, «el diario del mes se arma una vez») cambia con reemplazos anclados el texto de `fn_aliada_ventas`,
 * `fn_conteo_explicado`, `fn_asientos`, `fn_asientos_dinero_y_caja`, `fn_resumen_finanzas_partes`, `fn_cuadre_ventas_finanzas` y `fn_costo_estimado_resumen`, y muda los cuerpos de `fn_estado_resultados` y del
 * Balance a versiones internas que reciben el diario ya armado. Las pruebas que vuelven a pegar migraciones viejas buscan en esas funciones un texto
 * que ya no está ahí: abortan o, con un `replace` a secas, no cambian nada y siguen midiendo otra cosa sin decirlo.
 *
 * Igual que `_deshacer_20261223214000.mjs`, dentro de la transacción de la prueba (que se deshace):
 *   · `DESHACER_DIARIO_UNA_VEZ` devuelve las diez funciones a su texto de `main` de antes y quita lo nuevo. Se arma LEYENDO la migración (cada
 *     reemplazo al revés), así no se desfasa, y comprueba el md5 de cada una contra el candado de la propia migración. Los dos índices se quedan:
 *     no cambian ninguna respuesta;
 *   · `REHACER_DIARIO_UNA_VEZ` vuelve a pegar la PARTE 1, si las diez están como en `main`. Si la prueba dejó alguna en un texto más viejo (otra capa
 *     todavía sin rehacer, o una migración vieja a propósito), no hace nada y la prueba sigue con las de antes, que responden lo mismo: eso lo
 *     vigila `diario_del_mes_una_vez.mjs`, cifra por cifra;
 *   · `PEGAR_DE_NUEVO_SIN_DIARIO(sql)` envuelve un pegado viejo con las dos.
 * En una rama sin la migración, o en una base donde todavía no está pegada, deshacer no hace nada. Se ejecuta por `psql` (usa `\gset` y `\if`).
 *
 * 20261229224000 (ADR-0780, la venta tardía) cambió DESPUÉS dos líneas de `fn_asientos_dinero_y_caja`. Las dos piezas la llevan consigo: deshacer
 * empieza por esas líneas y rehacer termina con ellas (`SIN_VENTA_TARDIA`, `CON_VENTA_TARDIA`), también leídas de su migración.
 *
 * 20261230230000 (ADR-0786, el cupo de las lecturas pesadas) les agregó DESPUÉS a `fn_asientos`, a `fn_resumen_finanzas_partes` y a
 * `fn_costo_estimado_resumen` la llamada al cupo (y a otras dos que esta capa no toca). Igual: deshacer empieza por quitarlas y rehacer termina
 * por ponerlas (`DESHACER_CUPO`, `REHACER_CUPO`, de `_deshacer_20261230230000.mjs`). Las demás capas del diario y la del libro del dinero pasan
 * por esta, así que no las nombran.
 *
 * Es también la vuelta atrás de producción: `node scripts/pruebas/_deshacer_20261224171000.mjs --imprimir` escribe el SQL para pegar.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DESHACER_CUPO, REHACER_CUPO } from "./_deshacer_20261230230000.mjs";

const MIGRACIONES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "supabase", "migrations");
const leer = (archivo) => {
  try {
    return readFileSync(join(MIGRACIONES, archivo), "utf8");
  } catch {
    return ""; // Una rama sin la migración: no hay nada que deshacer ni rehacer.
  }
};
const MIGRACION = leer("20261224171000_el_diario_del_mes_una_vez.sql");
const PARTE_1 = MIGRACION.split(/^-- ===== PARTE 2 /m)[0];
const VENTA_TARDIA = leer("20261229224000_la_venta_tardia_queda_en_su_turno.sql");
const ER = "retail.fila_estado_resultados[],date,date,uuid";
const ER_DE = "retail.fn_estado_resultados_de(date,date,uuid,retail.diario_armado)";
const BALANCE_DE_5 = `retail.fn_balance_por_tienda_de(date,${ER})`;
const BALANCE_DE_6 = `retail.fn_balance_por_tienda_de(date,${ER},retail.diario_armado)`;

const falta = (que) => {
  throw new Error(`_deshacer_20261224171000: ${que}; actualiza este archivo.`);
};

/** Los cambios de la migración, en su orden: `{ firma, cabecera (null si cambia en su sitio), cambios: [[viejo, nuevo], …] }`. */
export function cambiosDelDiario() {
  const llamadas = PARTE_1.match(/^select pg_temp\.diario_una_vez_cambiar\(/gm) ?? [];
  const lista = [
    ...PARTE_1.matchAll(/^select pg_temp\.diario_una_vez_cambiar\('([^']+)',\s*(null|\$cabecera\$[\s\S]*?\$cabecera\$),\s*array\[([\s\S]*?)\n {2}\]\);/gm),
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
  const candado = /do \$candado\$([\s\S]*?)\$candado\$;/.exec(PARTE_1)?.[1] ?? "";
  const md5 = Object.fromEntries([...candado.matchAll(/\('(retail\.[^']+\))', '([0-9a-f]{32})', '[0-9a-f]{32}'\)/g)].map((m) => [m[1], m[2]]));
  md5[BALANCE_DE_5] = /not in \('([0-9a-f]{32})', '[0-9a-f]{32}'\)/.exec(candado)?.[1] ?? falta("no encuentro el md5 del Balance en el candado");
  return md5;
}

/** Las líneas que 20261229224000 cambió en el diario del dinero y la caja, `[viejo, nuevo]`; `null` en una rama sin esa migración. */
function cambioDeLaVentaTardia() {
  if (!VENTA_TARDIA) return null;
  const m = /'retail\.fn_asientos_dinero_y_caja\([^']*',\s*\$tv\$([\s\S]*?)\$tv\$,\s*\$tn\$([\s\S]*?)\$tn\$/.exec(VENTA_TARDIA);
  return m ? [m[1], m[2]] : falta("no encuentro en 20261229224000 su cambio de fn_asientos_dinero_y_caja");
}
/** Cambia `de` por `a` en esa función, solo si `de` está una vez: en una base sin la migración, o con un texto más viejo, no hace nada. */
function pasarLaVentaTardia(de, a) {
  return `do $venta_tardia$
declare
  v_def text := pg_get_functiondef('retail.fn_asientos_dinero_y_caja(date, date, boolean, uuid[])'::regprocedure);
begin
  if to_regprocedure('retail.fn_efectivo_tardio()') is not null and length(v_def) - length(replace(v_def, $de$${de}$de$, '')) = length($de$${de}$de$) then
    execute replace(v_def, $de$${de}$de$, $a$${a}$a$);
  end if;
end
$venta_tardia$;
`;
}
const TARDIA = cambioDeLaVentaTardia();
const SIN_VENTA_TARDIA = TARDIA ? pasarLaVentaTardia(TARDIA[1], TARDIA[0]) : "";
const CON_VENTA_TARDIA = TARDIA ? pasarLaVentaTardia(TARDIA[0], TARDIA[1]) : "";

const comoLista = (md5) =>
  Object.entries(md5)
    .map(([firma, m]) => `    ('${firma}', '${m}')`)
    .join(",\n");

function deshacer() {
  if (!MIGRACION) return "";
  const lista = cambiosDelDiario();
  const antes = md5DeAntes();
  if (lista.length !== 9 || Object.keys(antes).length !== 10) falta(`esperaba 9 cambios y 10 md5, y leí ${lista.length} y ${Object.keys(antes).length}`);
  const alReves = (cambios) => [...cambios].reverse().map(([viejo, nuevo]) => `  v_cuerpo := replace(v_cuerpo, $n$${nuevo}$n$, $v$${viejo}$v$);`).join("\n");
  const cuerpoDe = (firma, cambios) => `  v_cuerpo := (select p.prosrc from pg_proc p where p.oid = '${firma}'::regprocedure);\n${alReves(cambios)}`;
  const enSuSitio = lista
    .filter((c) => !c.cabecera)
    .map(({ firma, cambios }) => `${cuerpoDe(firma, cambios)}
  v_viejo := (select p.prosrc from pg_proc p where p.oid = '${firma}'::regprocedure);
  execute replace(pg_get_functiondef('${firma}'::regprocedure), v_viejo, v_cuerpo);`)
    .join("\n");
  const mudada = (nombre) => lista.find((c) => c.cabecera && c.firma.startsWith(`retail.${nombre}(`)) ?? falta(`la mudanza de ${nombre}`);
  // Las cabeceras de antes: la del estado de resultados es la de su envoltorio con el cuerpo de siempre; la interna del Balance, la misma sin el diario (y era `security definer`).
  const cabeceraEr = (/create or replace function retail\.fn_estado_resultados\([\s\S]*?(?=\nas \$\$)/.exec(PARTE_1)?.[0] ?? falta("el envoltorio de fn_estado_resultados")).replace("language sql", "language plpgsql");
  const balance = mudada("fn_balance_por_tienda_de");
  const envoltorioBalance = /create or replace function retail\.fn_balance_por_tienda\([\s\S]*?\nas \$\$[\s\S]*?\$\$;/.exec(PARTE_1)?.[0] ?? falta("el envoltorio de fn_balance_por_tienda");
  return `reset role;
${DESHACER_CUPO.replace(/^reset role;\n/, "")}${SIN_VENTA_TARDIA}do $deshacer_diario$
declare
  v_cuerpo text;
  v_viejo text;
  v record;
begin
  -- Una base donde la migración no está pegada: no hay nada que deshacer.
  if to_regprocedure('${ER_DE}') is null then
    return;
  end if;
${enSuSitio}
${cuerpoDe(ER_DE, mudada("fn_estado_resultados").cambios)}
  execute $c$${cabeceraEr}$c$ || ' as ' || quote_literal(v_cuerpo);
${cuerpoDe(BALANCE_DE_6, balance.cambios)}
  execute $c$${balance.cabecera.replace(", p_diario retail.diario_armado", "").replace("stable set", "stable security definer set")}$c$ || ' as ' || quote_literal(v_cuerpo);
  revoke all on function ${BALANCE_DE_5} from public, anon, authenticated;
  execute $e$${envoltorioBalance.replace("null, null, null, null, null)", "null, null, null, null)")}$e$;
  drop function ${BALANCE_DE_6};
  drop function ${ER_DE};
  drop function retail.fn_diario_armar(date, date, retail.diario_armado);
  drop type retail.diario_armado;
  drop type retail.linea_diario;
  for v in select * from (values
${comoLista(antes)}
  ) as t(firma, de_antes) loop
    if (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(v.firma)) is distinct from v.de_antes then
      raise exception '_deshacer_20261224171000: % no volvió a su texto de antes. Si una migración posterior la cambió, deshaz primero la suya.', v.firma;
    end if;
  end loop;
end
$deshacer_diario$;
`;
}

function rehacer() {
  if (!MIGRACION) return "";
  // Callada: las pruebas leen sus salidas por posición y los `select` de la migración sumarían filas.
  const sql = PARTE_1.replace(/^select pg_temp\.diario_una_vez_cambiar\(([\s\S]*?\n {2}\])\);/gm, "do $cambiar$ begin perform pg_temp.diario_una_vez_cambiar($1); end $cambiar$;");
  // Y devuelve el `search_path` que encontró: las huellas de otras pruebas (`pg_get_functiondef`) escriben los tipos según el que esté puesto.
  return `reset role;
select current_setting('search_path') as _sp_del_diario \\gset
select not exists (select 1 from (values
${comoLista(md5DeAntes())}
  ) as t(firma, de_antes) where (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(t.firma)) is distinct from t.de_antes) as _diario_como_en_main \\gset
\\if :_diario_como_en_main
${sql}
\\endif
${CON_VENTA_TARDIA}${REHACER_CUPO.replace(/^reset role;\n/, "")}reset lock_timeout;
select set_config('search_path', :'_sp_del_diario', false) \\g /dev/null
`;
}

export const DESHACER_DIARIO_UNA_VEZ = deshacer();
export const REHACER_DIARIO_UNA_VEZ = rehacer();
export const PEGAR_DE_NUEVO_SIN_DIARIO = (sql) => `${DESHACER_DIARIO_UNA_VEZ}${sql}\n${REHACER_DIARIO_UNA_VEZ}`;

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes("--imprimir")) {
  console.log(
    `set search_path = retail, public, extensions;\nset lock_timeout = '3s';\n${DESHACER_DIARIO_UNA_VEZ.replace(/^reset role;\n/, "")}reset lock_timeout;\nselect '20261224171000 · DESHECHA: las diez funciones volvieron a su texto de antes' as resultado;`,
  );
}
