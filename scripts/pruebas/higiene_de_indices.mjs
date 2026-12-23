#!/usr/bin/env node
/**
 * Higiene de índices (ADR-0763; migración 20261223032000) contra el Postgres local — CAYLA V2.
 *
 * QUÉ PRUEBA
 *   A. `retail.trafico_web` (los pasos de la tienda online), con la tabla crecida (cien mil filas en dos años; hoy tiene 12 mil):
 *      1. Quién la lee: las funciones que nombran la tabla son las cuatro conocidas. Si aparece otra, hay que mirar su plan y sumarla.
 *      2. Tienda web ▸ Tráfico, llamada como líder (`resumen_trafico_web`): CADA lectura de la tabla que hacen sus consultas entra por
 *         `trafico_web_por_fecha` (o por la llave, para el último dato), en «Hoy» y en «30 días». Los planes se leen de la función de
 *         verdad con `auto_explain`: no hay copias de sus consultas que se puedan quedar viejas.
 *      3. Cada lectura toca bloques según las filas de su ventana, no según el tamaño de la tabla.
 *      4. Los contadores de Postgres, los mismos que delataron el problema en producción: ningún recorrido completo de la tabla.
 *      5. Un día que la base todavía no midió (el corte del 2026-11-18, migración 20261119002000): con el B-tree el planificador lee el
 *         máximo real del índice y ya no calcula «1 fila» para las últimas 24 horas.
 *      6. La pantalla responde LO MISMO con lo de antes y con la migración (la huella md5 de su respuesta, por período y filtro): por
 *         dónde lee Postgres no cambia lo que se ve.
 *   B. `resumen_trafico_web` arma su plan en cada llamada: 7 llamadas seguidas en una misma conexión leen todas lo mismo. Sin ese
 *      ajuste, desde la sexta Postgres pasa al plan genérico (no conoce las fechas y cruza todo con bucles anidados), y con el índice
 *      nuevo ese plan es peor que sin él: el índice no va sin el ajuste.
 *   C. `retail.produccion_fases`: el índice repetido ya no está, el único sigue ahí y sigue rechazando dos fases en el mismo lugar de
 *      la ruta de una orden (y solo dentro de la misma orden); no queda ningún par de índices gemelos en `retail`.
 *   D. La migración: la base, tal como está, tiene lo que ella deja (si una migración posterior reescribe la función sin su ajuste o
 *      devuelve un índice, sale en rojo); deja lo esperado partiendo del estado de antes, pegarla dos veces no cambia nada, no toca el
 *      cuerpo ni los permisos de la función, y aborta sin tocar nada si el índice único no es el gemelo exacto o si ya existe un
 *      `trafico_web_por_fecha` que es otra cosa.
 *   CONTROLES (rompen algo a propósito y exigen que la comprobación salga en rojo): sin el índice nuevo y con el BRIN de antes; sin
 *      ningún índice por fecha (así se portaba producción: el BRIN no se usaba); la función sin su ajuste; con el gemelo de vuelta; sin
 *      el candado único.
 *
 * CÓMO. La parte A corre en UNA transacción con ROLLBACK: vuelve al estado de antes, pega la migración dos veces, hace crecer la tabla
 * con pasos sintéticos y llama a la pantalla. La sesión se simula con `set local request.jwt.claims` y `set local role authenticated`
 * (patrón de `mi_sesion.mjs`). El planificador corre con los dos valores de producción que el informe midió (`random_page_cost = 1.1`
 * y JIT apagado). Las fechas son relativas a `now()`: nada caduca. Los pasos sintéticos salen de la cuenta de la visita (sin
 * `random()`): la misma corrida da las mismas filas.
 *
 * DA POR SENTADO. Que la base tiene todas las migraciones (la 20261223032000 incluida): los primeros casos miran la base tal como
 * está. Del seed: Felipe líder con el módulo «trafico», el proceso «bordado» con su lugar «sobre la pieza» y al menos una variante en el
 * catálogo. Y que `auto_explain` está cargado y `postgres` puede encenderlo (así viene el Postgres de Supabase).
 *
 * QUÉ DEJA. Nada guardado. Las filas sintéticas deshechas quedan como filas muertas hasta que pasa la aspiradora automática (un
 * minuto o dos): por eso el tamaño de fábrica es moderado. Mientras corre tiene `trafico_web` y `produccion_fases` tomadas dentro de su
 * transacción (unos segundos). No la corras contra una base donde alguien esté midiendo esa tabla.
 *
 * USO
 *   pnpm pruebas:higiene-de-indices                                   → contra la base `postgres` del stack local; es lo mismo que
 *   node scripts/pruebas/higiene_de_indices.mjs
 *   node scripts/pruebas/higiene_de_indices.mjs --base cayla_x        → contra otra base del mismo contenedor
 *   … --contenedor supabase_db_<mi-pila>                              → otro contenedor
 *   … --filas 500000 --dias 2000                                      → otro tamaño (500 mil filas en 2.000 días son 250 al día, el
 *                                                                       ritmo de hoy; 11774 en 60 días, la tabla de hoy)
 *   … --medir                                                         → no comprueba los planes: imprime, por cada lectura, los bloques
 *                                                                       con cada juego de índices (antes → después) y lo que tarda la
 *                                                                       pantalla. Antes limpia las filas muertas de la tabla (`vacuum`).
 *   … --medir --sin-resumir 0.2                                       → qué parte del final de la tabla tiene el BRIN sin resumir (0.1)
 *   … --medir --brin-con "pages_per_range = 8"                        → el BRIN con otras opciones (lo descartado en el ADR)
 *   … --medir --costo-pagina 4                                        → con el `random_page_cost` de fábrica en vez del de producción
 *   … --medir --work-mem 64MB                                         → con más memoria por consulta. Hace falta para medir 500 mil
 *                                                                       filas en un año: con los 4 MB de fábrica, «quién vuelve» no
 *                                                                       cabe en memoria y la pantalla tarda minutos (ADR-0763).
 *   … --respuestas                                                    → solo compara la respuesta de la pantalla con lo de antes y con
 *                                                                       la migración, en 60 combinaciones de período y filtro
 *   … --seguidas [--llamadas 8]                                       → no comprueba: llama N veces seguidas en una conexión, como hoy
 *                                                                       (sin índice, función sin ajuste), con el índice solo y con la
 *                                                                       migración entera. Con el índice solo puede tardar minutos.
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const arg = (nombre, defecto) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : defecto;
};
const CONTENEDOR = arg("--contenedor", "supabase_db_cayla-retail");
const BASE = arg("--base", "postgres");
const MEDIR = process.argv.includes("--medir");
const SEGUIDAS = process.argv.includes("--seguidas");
const DIAS = Number(arg("--dias", "730"));
const FILAS = Number(arg("--filas", "100000"));
const SIN_RESUMIR = Number(arg("--sin-resumir", "0.1"));
const LLAMADAS = Number(arg("--llamadas", "8"));
const WORK_MEM = arg("--work-mem", "");
// El costo de una página suelta para el planificador: 1.1 en producción (lo leyó el informe), 4 de fábrica en el Postgres local.
const COSTO_PAGINA = Number(arg("--costo-pagina", "1.1")) || 1.1;
// Solo para medir lo descartado: el BRIN con otras opciones (`--brin-con "pages_per_range = 8"`).
const BRIN_CON = /^[a-z_]+ = [a-z0-9]+(, [a-z_]+ = [a-z0-9]+)*$/.test(arg("--brin-con", "")) ? arg("--brin-con", "") : "";
const PAGINAS_POR_RANGO = Number(BRIN_CON.match(/pages_per_range = (\d+)/)?.[1] ?? 128);
// Cada visita deja 1 «entró» y, por el embudo de abajo, 0,165 pasos más.
const visitasDe = (filas) => Math.round(filas / 1.165);
const VISITAS = visitasDe(FILAS);
// Las visitas de las últimas 24 horas llegan DESPUÉS de medir la tabla (el caso del día sin medir).
const CORTE = Math.max(1, VISITAS - Math.round(VISITAS / DIAS));
const MIGRACION = readFileSync(new URL("../../supabase/migrations/20261223032000_higiene_de_indices.sql", import.meta.url), "utf8");
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (y Admin) del seed
const LA_FUNCION = "retail.resumen_trafico_web(date, date, text, text, date, date, timestamptz)";

// Toda sesión empieza con un tope por sentencia: el contenedor lo comparten otras sesiones y una consulta colgada las frena a todas.
const TOPE = "set statement_timeout = '120s';\n";
function psql(sql) {
  const r = spawnSync(
    "docker",
    ["exec", "-i", CONTENEDOR, "psql", "-q", "-X", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-f", "-"],
    { input: TOPE + sql, encoding: "utf8", maxBuffer: 1024 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
  return { ok: r.status === 0, salida: r.stdout ?? "", avisos: r.stderr ?? "", mensaje: `${r.stderr ?? ""}${r.error?.message ?? ""}` };
}

let fallos = 0;
let total = 0;
function esperar(nombre, ok, detalle) {
  total++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (detalle) console.log(`    ${String(detalle).trim().split("\n").slice(0, 8).join("\n    ")}`);
  }
}
const errorDe = (r) => r.mensaje.split("\n").find((l) => l.includes("ERROR")) ?? r.mensaje.slice(0, 400);
const miles = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

// ---------- La escena: pasos sintéticos ----------
// Cada visita: «entró» (paso 0) y, por un embudo fijo, vio una prenda (10 %), eligió talla (4 %), la puso en la bolsa (2,5 %).
// 1 de cada 4 visitas es de alguien que ya había entrado. Todo sale de la cuenta n: multiplicar por una constante impar y quedarse con
// 32 bits reparte parejo. El orden físico es el de LLEGADA: «entró» llega al momento y los demás pasos llegan juntos unos 90 s
// después (la tienda los manda al salir de la página), así que la fecha no queda perfectamente ordenada, como en producción.
// Las prendas salen de dos listas del catálogo leídas una vez (sin cruzar tablas): tarda lo mismo con 50 variantes que con 24 mil, y no
// depende del plan que elija Postgres.
const crecer = (desde, hasta, visitas = VISITAS, dias = DIAS) => `
with catalogo as (
  select array_agg(v.id order by v.id) as variantes, array_agg(v.producto_id order by v.id) as productos, count(*) as cuantas
  from retail.variantes v
),
visitas as (
  select g as n,
         now() - make_interval(secs => (${dias} * 86400.0) * (1 - g::double precision / ${visitas})) as t,
         ((g::bigint * 2654435761) % 4294967296) / 4294967296.0 as u_vuelve,
         ((g::bigint * 2246822519) % 4294967296) as h_quien,
         ((g::bigint * 3266489917) % 4294967296) / 4294967296.0 as u_camino,
         ((g::bigint * 668265263) % 4294967296) / 4294967296.0 as u_region,
         ((g::bigint * 374761393) % 4294967296) / 4294967296.0 as u_embudo,
         ((g::bigint * 2869860233) % 4294967296) as h_prenda
  from generate_series(${desde}, ${hasta}) g
),
w as (
  select n, t, u_embudo,
         (1 + h_prenda % (select cuantas from catalogo))::int as k,
         md5('visitante' || case when u_vuelve < 0.25 and n > 1 then 1 + (h_quien % (n - 1)) else n end)::uuid as visitante,
         case when u_camino < 0.45 then 'instagram' when u_camino < 0.70 then 'directo' when u_camino < 0.80 then 'whatsapp'
              when u_camino < 0.88 then 'tiktok' when u_camino < 0.95 then 'google' when u_camino < 0.98 then 'qr' else 'otros' end as camino,
         case when u_region < 0.40 then 'PE-LAL' when u_region < 0.65 then 'PE-LMA' when u_region < 0.75 then 'PE-ARE'
              when u_region < 0.80 then 'PE-PIU' when u_region < 0.83 then 'PE-CUS' when u_region < 0.85 then 'US' else null end as region
  from visitas
),
pasos as (
  select n, t as llegada, t as ocurrio_en, visitante, 0::smallint as paso, camino, region, null::uuid as producto_id, null::uuid as variante_id from w
  union all
  select n, t + interval '90 seconds', t + interval '25 seconds', visitante, 1::smallint, null, null, (select productos from catalogo)[k], null
    from w where u_embudo < 0.10
  union all
  select n, t + interval '90 seconds', t + interval '50 seconds', visitante, 2::smallint, null, null, (select productos from catalogo)[k], (select variantes from catalogo)[k]
    from w where u_embudo < 0.04
  union all
  select n, t + interval '90 seconds', t + interval '70 seconds', visitante, 3::smallint, null, null, (select productos from catalogo)[k], (select variantes from catalogo)[k]
    from w where u_embudo < 0.025
)
insert into retail.trafico_web (ocurrio_en, visitante, paso, camino, region, producto_id, variante_id)
select ocurrio_en, visitante, paso, camino, region, producto_id, variante_id
from pasos
order by llegada, n, paso;
`;

// ---------- Cómo están los índices de las dos tablas y la función ----------
const INDICES = `select coalesce(json_agg(json_build_object('tabla', tablename, 'indice', indexname, 'definicion', indexdef,
    'comentario', obj_description((quote_ident(schemaname) || '.' || quote_ident(indexname))::regclass, 'pg_class')) order by tablename, indexname), '[]'::json)
  from pg_indexes where schemaname = 'retail' and tablename in ('trafico_web', 'produccion_fases');`;
const FUNCION = `select json_build_object('ajustes', coalesce(array_to_string(p.proconfig, '; '), ''), 'cuerpo', md5(p.prosrc), 'definer', p.prosecdef,
    'la_llama_authenticated', has_function_privilege('authenticated', p.oid, 'execute'), 'la_llama_anon', has_function_privilege('anon', p.oid, 'execute'))
  from pg_proc p where p.oid = '${LA_FUNCION}'::regprocedure;`;
// Lo de antes, con su definición original (20261023230000 y 20261014154000) y la función sin su ajuste.
const ESTADO_DE_ANTES = `
drop index if exists retail.trafico_web_por_fecha;
create index if not exists trafico_web_cuando on retail.trafico_web using brin (ocurrio_en);
create index if not exists produccion_fases_orden_idx on retail.produccion_fases (produccion_id, secuencia);
alter function ${LA_FUNCION} reset plan_cache_mode;`;
const BRIN_DE_ANTES = `
drop index if exists retail.trafico_web_por_fecha;
drop index if exists retail.trafico_web_cuando;
create index trafico_web_cuando on retail.trafico_web using brin (ocurrio_en)${MEDIR && BRIN_CON ? ` with (${BRIN_CON})` : ""};`;
// Pares de índices gemelos: misma tabla, método, columnas, orden, clases, colación, condición y expresiones.
const GEMELOS = `select coalesce(json_agg(a.indexrelid::regclass::text || ' = ' || b.indexrelid::regclass::text order by 1), '[]'::json)
  from pg_index a
  join pg_index b on b.indrelid = a.indrelid and b.indexrelid > a.indexrelid
  join pg_class ia on ia.oid = a.indexrelid
  join pg_class ib on ib.oid = b.indexrelid
  join pg_class t on t.oid = a.indrelid
  where t.relnamespace = 'retail'::regnamespace
    and ia.relam = ib.relam and a.indnatts = b.indnatts and a.indnkeyatts = b.indnkeyatts
    and a.indkey = b.indkey and a.indclass = b.indclass and a.indcollation = b.indcollation and a.indoption = b.indoption
    and coalesce(pg_get_expr(a.indpred, a.indrelid), '') = coalesce(pg_get_expr(b.indpred, b.indrelid), '')
    and coalesce(pg_get_expr(a.indexprs, a.indrelid), '') = coalesce(pg_get_expr(b.indexprs, b.indrelid), '');`;

// ---------- Llamar a la pantalla como líder y leer sus planes ----------
const PLANIFICADOR = `
set local jit = off;
set local random_page_cost = ${COSTO_PAGINA};${WORK_MEM && /^\d+(kB|MB|GB)$/.test(WORK_MEM) ? `\nset local work_mem = '${WORK_MEM}';` : ""}`;
const SESION = `
set local request.jwt.claim.sub = '${FELIPE}';
set local request.jwt.claim.role = 'authenticated';
set local request.jwt.claims = '{"sub":"${FELIPE}","role":"authenticated"}';
select set_config('request.headers', '{}', true) as _h \\gset`;
// Con `set local`, no con `set_config()`: en el Postgres de Supabase es la orden SET la que `postgres` tiene permitida para estos
// ajustes. Si esta base no deja encenderlos, la escena se corta aquí y el caso lo dice (mejor que un verde que no leyó ningún plan).
const AUTO_EXPLAIN = `
set local auto_explain.log_analyze = on;
set local auto_explain.log_buffers = on;
set local auto_explain.log_timing = off;
set local auto_explain.log_nested_statements = on;
set local auto_explain.log_format = json;
set local auto_explain.log_level = notice;
set local auto_explain.log_min_duration = -1;`;
const PERIODOS = { hoy: [":'hoy'::date", ":'hoy'::date"], "30d": [":'hoy'::date - 29", ":'hoy'::date"] };
const CONTAR = (sufijo) => `
select pg_stat_get_xact_numscans('retail.trafico_web'::regclass) as rec${sufijo},
       pg_stat_get_xact_tuples_returned('retail.trafico_web'::regclass) as fil${sufijo},
       coalesce(pg_stat_get_xact_numscans(to_regclass('retail.trafico_web_por_fecha')), 0) as fec${sufijo},
       coalesce((select sum(pg_stat_get_xact_numscans(i.indexrelid)) from pg_index i where i.indrelid = 'retail.trafico_web'::regclass), 0) as ind${sufijo},
       clock_timestamp() as reloj${sufijo} \\gset`;
const CONTADO = `json_build_object('respondio', :'respondio', 'recorridos', :rec1 - :rec0, 'filas_recorridas', :fil1 - :fil0, 'por_fecha', :fec1 - :fec0,
  'por_indice', :ind1 - :ind0, 'ms', round(extract(epoch from :'reloj1'::timestamptz - :'reloj0'::timestamptz) * 1000))`;
// Una llamada, con lo que contó Postgres. Con `planes`, los planes de las consultas de ADENTRO de la función llegan como avisos (nivel
// NOTICE: no van al registro del servidor). Solo se enciende durante la llamada: encendido mientras crece la tabla, anotaría un plan
// por cada revisión de llave foránea.
function llamar(clave, periodo, { planes = true } = {}) {
  const [desde, hasta] = PERIODOS[periodo];
  return `
${planes ? `\\warn @@@ ${clave}` : ""}
${CONTAR("0")}
${planes ? "set local auto_explain.log_min_duration = 0;" : ""}
set local role authenticated;
select (retail.resumen_trafico_web(${desde}, ${hasta}) ->> 'ultimo_dato') is not null as respondio \\gset
reset role;
${planes ? "set local auto_explain.log_min_duration = -1;" : ""}
${CONTAR("1")}
\\echo @@@ contadores ${clave}
select ${CONTADO};`;
}
// La respuesta no puede depender de por dónde lee Postgres: la huella (md5) de lo que devuelve la pantalla, con lo de antes y con la
// migración, sobre las mismas filas y en la misma transacción (`now()` no se mueve). Los argumentos, como los arma la pantalla.
const HOY = ":'hoy'::date";
const COMBINACIONES = [
  ["«Hoy» contra ayer a esta hora", `${HOY}, ${HOY}, null, null, ${HOY} - 1, ${HOY} - 1, now() - interval '1 day'`],
  ["«7 días» por Instagram", `${HOY} - 6, ${HOY}, 'instagram'`],
  ["«30 días» desde Trujillo", `${HOY} - 29, ${HOY}, null, 'trujillo'`],
  ["«Este mes» contra los mismos días del mes anterior", `date_trunc('month', ${HOY})::date, ${HOY}, null, null, (date_trunc('month', ${HOY}) - interval '1 month')::date, (${HOY} - interval '1 month')::date`],
];
// Con --respuestas: 10 períodos por 6 filtros.
const PERIODOS_TODOS = [
  ["hoy", `${HOY}, ${HOY}`, ""],
  ["hoy contra ayer a esta hora", `${HOY}, ${HOY}`, `, ${HOY} - 1, ${HOY} - 1, now() - interval '1 day'`],
  ["ayer contra el mismo día de la semana pasada", `${HOY} - 1, ${HOY} - 1`, `, ${HOY} - 8, ${HOY} - 8`],
  ["7 días", `${HOY} - 6, ${HOY}`, ""],
  ["30 días", `${HOY} - 29, ${HOY}`, ""],
  ["90 días", `${HOY} - 89, ${HOY}`, ""],
  ["este mes contra los mismos días del anterior", `date_trunc('month', ${HOY})::date, ${HOY}`, `, (date_trunc('month', ${HOY}) - interval '1 month')::date, (${HOY} - interval '1 month')::date`],
  ["el mes pasado", `(date_trunc('month', ${HOY}) - interval '1 month')::date, (date_trunc('month', ${HOY}) - interval '1 day')::date`, ""],
  ["un mes de hace medio año", `${HOY} - 210, ${HOY} - 181`, ""],
  ["400 días", `${HOY} - 400, ${HOY}`, ""],
];
const FILTROS_TODOS = [
  ["sin filtro", "null, null"],
  ["por Instagram", "'instagram', null"],
  ["por el QR", "'qr', null"],
  ["desde Trujillo", "null, 'trujillo'"],
  ["sin departamento", "null, 'sin_dato'"],
  ["por WhatsApp desde Lima", "'whatsapp', 'lima'"],
];
const RESPUESTAS = process.argv.includes("--respuestas");
const TODAS = PERIODOS_TODOS.flatMap(([periodo, fechas, contra]) => FILTROS_TODOS.map(([filtro, f]) => [`${periodo}, ${filtro}`, `${fechas}, ${f}${contra}`]));
const huellas = (estado, combinaciones) => `
set local role authenticated;
${combinaciones.map(([, argumentos], k) => `\\echo @@@ huella ${estado}|${k}\nselect md5(retail.resumen_trafico_web(${argumentos})::text);`).join("\n")}
reset role;`;
// Lo de antes para comparar respuestas: el BRIN, sin el índice nuevo y la función sin su ajuste. El plan a la medida se fuerza en la
// sesión solo para que la sexta llamada no pase al genérico (aquí se comparan respuestas, no planes).
const HUELLAS_DE_ANTES = (combinaciones) => `
alter function ${LA_FUNCION} reset plan_cache_mode;
set local plan_cache_mode = force_custom_plan;
${huellas("antes", combinaciones)}
reset plan_cache_mode;`;

// Lo que tarda y lo que lee la pantalla entera (solo con --medir): dos veces, sin auto_explain.
const cronometrar = (estado) =>
  [1, 2]
    .map(
      (vuelta) => `
set local role authenticated;
\\echo @@@ tiempo ${estado}|${vuelta}
explain (analyze, buffers, format json) select retail.resumen_trafico_web(:'hoy'::date, :'hoy'::date);
reset role;`,
    )
    .join("");

// ---------- Leer lo que devolvió psql ----------
function trozos(texto) {
  const fuera = new Map();
  for (const t of texto.split(/^@@@ /m).slice(1)) {
    const fin = t.indexOf("\n");
    fuera.set(t.slice(0, fin).trim(), t.slice(fin + 1));
  }
  return fuera;
}
function planesDe(avisos) {
  const planes = [];
  for (const t of avisos.split(/^psql:<stdin>:\d+: (?:NOTICE|LOG): {2}duration: [\d.]+ ms {2}plan:\n/m).slice(1)) {
    const fin = t.indexOf("\n}\n");
    if (fin < 0) continue;
    try {
      planes.push(JSON.parse(t.slice(0, fin + 2)));
    } catch {
      // relleno-a-proposito: un aviso que no es un plan no se cuenta; los casos exigen un mínimo de lecturas y, sin ellas, salen en rojo.
    }
  }
  return planes;
}
// Cada nodo que lee `trafico_web`: por dónde entra, cuántas filas de su ventana trae y cuántos bloques toca.
function lecturasDe(plan, fuera = []) {
  if (plan["Relation Name"] === "trafico_web") {
    const indices = new Set();
    (function bajar(n) {
      if (n["Index Name"]) indices.add(n["Index Name"]);
      (n.Plans ?? []).forEach(bajar);
    })(plan);
    const vueltas = plan["Actual Loops"] ?? 1;
    const condicion = [plan["Index Cond"], plan["Recheck Cond"], plan["Filter"]].filter(Boolean).join(" ");
    // Las filas de su ventana: las que devuelve más las que descarta por el paso. En un recorrido el filtro mezcla fecha y paso (no se
    // pueden separar: cuentan solo las que devuelve); lo que un BRIN descarta al volver a mirar la fecha es justo lo que leyó de más.
    const porIndice = plan["Node Type"] !== "Seq Scan";
    const filas = ((plan["Actual Rows"] ?? 0) + (porIndice ? (plan["Rows Removed by Filter"] ?? 0) : 0)) * vueltas;
    fuera.push({
      tipo: plan["Node Type"],
      indices: [...indices],
      vueltas,
      filas,
      bloques: (plan["Shared Hit Blocks"] ?? 0) + (plan["Shared Read Blocks"] ?? 0),
      ...etiqueta(condicion, [...indices]),
    });
  } else (plan.Plans ?? []).forEach((h) => lecturasDe(h, fuera));
  return fuera;
}
// Qué lectura es, por lo que filtra: la ventana (del texto de la condición) y el paso. Solo para decirlo con palabras.
function etiqueta(condicion, indices) {
  const paso = /paso = 0\b/.test(condicion)
    ? ["quién vuelve (paso 0)", 4]
    : /paso = ANY/.test(condicion)
      ? ["tallas que piden (pasos 2 y 3)", 3]
      : /paso >= 1/.test(condicion)
        ? ["las prendas (pasos 1 a 4)", 2]
        : ["la gente (todos los pasos)", 1];
  if (!/ocurrio_en/.test(condicion)) return { lectura: indices.includes("trafico_web_pkey") ? "el último dato" : "sin filtro de fecha", ventana: "por la llave", orden: 9e9 };
  if (/now\(\)/.test(condicion)) return { lectura: "ahora", ventana: "5 minutos", orden: 5e9 };
  if (/date_trunc\('month'/.test(condicion)) return { lectura: paso[0], ventana: "el mes", orden: paso[1] * 1e9 + 29.5 };
  const fechas = [...condicion.matchAll(/'(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?[+-]\d\d(?::?\d\d)?)'/g)].map((m) => Date.parse(m[1].replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")));
  if (fechas.length < 2 || fechas.some(Number.isNaN)) return { lectura: paso[0], ventana: "sin leer", orden: paso[1] * 1e9 + 9e8 };
  const dias = Math.round((Math.max(...fechas) - Math.min(...fechas)) / 86400000);
  return { lectura: paso[0], ventana: dias === 1 ? "1 día" : `${dias} días`, orden: paso[1] * 1e9 + dias };
}
const entraBien = (l) =>
  (l.tipo === "Index Scan" || l.tipo === "Index Only Scan" || l.tipo === "Bitmap Heap Scan") &&
  l.indices.length > 0 &&
  l.indices.every((i) => i === "trafico_web_por_fecha" || i === "trafico_web_pkey");
// Un B-tree baja por unas 3 páginas y después lee las filas del rango, que están juntas (~90 por página, ~300 por hoja): 10 + filas/10
// deja un margen de seis veces (aguanta las filas muertas de otras corridas que la aspiradora todavía no limpió). Un recorrido, o un
// rango entero de BRIN para una ventana chica, no pasa.
const tocaPoco = (l) => l.bloques <= 10 * l.vueltas + l.filas / 10;
const porDonde = (l) => (l.tipo === "Seq Scan" ? "recorrido" : l.indices.includes("trafico_web_cuando") ? "BRIN" : l.indices.includes("trafico_web_por_fecha") ? "B-tree" : l.indices.join("+"));
const describir = (ls) => ls.map((l) => `${l.lectura}, ${l.ventana}: ${l.tipo}${l.indices.length ? ` por ${l.indices.join("+")}` : ""}, ${l.bloques} bloques para ${l.filas} filas`).join("\n");

// =====================================================================================================================================
// --seguidas · N llamadas en una misma conexión, en tres configuraciones (solo mide)
// =====================================================================================================================================
if (SEGUIDAS) {
  const limpio = psql("vacuum retail.trafico_web;");
  if (!limpio.ok) console.log(`(no se pudo limpiar la tabla antes de medir: ${errorDe(limpio)})`);
  const CONFIGURACIONES = [
    [
      "como se porta hoy producción: sin índice por fecha que sirva y la función sin ajuste",
      `drop index if exists retail.trafico_web_por_fecha;\ndrop index if exists retail.trafico_web_cuando;\nalter function ${LA_FUNCION} reset plan_cache_mode;`,
    ],
    ["el índice solo (la función sin ajuste)", `alter function ${LA_FUNCION} reset plan_cache_mode;`],
    ["la migración entera (el índice y planes a la medida)", ""],
  ];
  console.log(`\n== ${LLAMADAS} llamadas seguidas a «Hoy» en una misma conexión · ${miles(FILAS)} filas en ${miles(DIAS)} días · base ${BASE} ==`);
  console.log("   Cada conexión arma el plan con las fechas las primeras 5 veces; desde la sexta puede pasar al plan genérico.\n");
  for (const [nombre, ajuste] of CONFIGURACIONES) {
    const r = psql(`
begin;
${PLANIFICADOR}
set local statement_timeout = '120s';
${SESION}
${MIGRACION}
${crecer(1, VISITAS)}
${ajuste}
analyze retail.trafico_web;
select retail.fn_hoy_lima() as hoy \\gset
${Array.from({ length: LLAMADAS }, (_, i) => llamar(`s${i + 1}`, "hoy", { planes: false })).join("\n")}
rollback;`);
    console.log(`   ${nombre}`);
    const salida = trozos(r.salida);
    for (let i = 1; i <= LLAMADAS; i++) {
      const c = salida.has(`contadores s${i}`) ? JSON.parse(salida.get(`contadores s${i}`)) : null;
      console.log(
        c
          ? `     llamada ${i}: ${String(c.recorridos).padStart(4)} recorridos (${miles(c.filas_recorridas).padStart(10)} filas) · ${String(c.por_indice).padStart(5)} búsquedas por índice · ${miles(c.ms).padStart(7)} ms`
          : `     llamada ${i}: no terminó (${errorDe(r)})`,
      );
      if (!c) break;
    }
    console.log("");
  }
  process.exit(0);
}

// =====================================================================================================================================
// --respuestas · la respuesta de la pantalla, con lo de antes y con la migración, en 60 combinaciones (solo compara)
// =====================================================================================================================================
if (RESPUESTAS) {
  const r = psql(`
begin;
${PLANIFICADOR}
set local statement_timeout = '120s';
${SESION}
${ESTADO_DE_ANTES}
${crecer(1, VISITAS)}
analyze retail.trafico_web;
select retail.fn_hoy_lima() as hoy \\gset
${BRIN_DE_ANTES}
${HUELLAS_DE_ANTES(TODAS)}
${MIGRACION}
analyze retail.trafico_web;
${huellas("despues", TODAS)}
rollback;`);
  if (!r.ok) {
    console.log(`✗ no se pudo comparar: ${errorDe(r)}`);
    process.exit(1);
  }
  const salida = trozos(r.salida);
  const lee = (estado, k) => salida.get(`huella ${estado}|${k}`)?.trim() ?? "";
  const distintas = TODAS.filter((_, k) => lee("antes", k) !== lee("despues", k) || !/^[0-9a-f]{32}$/.test(lee("antes", k)));
  const variedad = new Set(TODAS.map((_, k) => lee("despues", k))).size;
  console.log(`\n== La respuesta de resumen_trafico_web, con lo de antes y con la migración · ${miles(FILAS)} filas en ${miles(DIAS)} días · base ${BASE} ==`);
  console.log(`   ${TODAS.length} combinaciones (${PERIODOS_TODOS.length} períodos por ${FILTROS_TODOS.length} filtros): ${TODAS.length - distintas.length} con la misma huella, ${distintas.length} distintas; ${variedad} respuestas diferentes entre sí.`);
  for (const [nombre] of distintas) console.log(`   ✗ cambia: ${nombre}`);
  console.log("");
  process.exit(distintas.length ? 1 : 0);
}

// =====================================================================================================================================
// A y D · La migración y `trafico_web`, en una transacción
// =====================================================================================================================================
const estados = [
  ["N", "sin índice"],
  ["A", "BRIN al día"],
  ["A2", `BRIN, ${Math.round(SIN_RESUMIR * 100)} % sin resumir`],
  ["B", "los dos"],
  ["C", "B-tree"],
];
if (MEDIR) {
  const limpio = psql("vacuum retail.trafico_web;");
  if (!limpio.ok) console.log(`(no se pudo limpiar la tabla antes de medir: ${errorDe(limpio)})`);
}
const SIN_MEDIR = (clave) => `
\\echo @@@ sin_medir ${clave}
explain (format json) select 1 from retail.trafico_web t where t.ocurrio_en >= now() - interval '24 hours';
\\echo @@@ sin_medir_real ${clave}
select count(*) from retail.trafico_web t where t.ocurrio_en >= now() - interval '24 hours';`;
const ESCENA = `
begin;
${PLANIFICADOR}
set local statement_timeout = '120s';
${AUTO_EXPLAIN}
${SESION}
\\echo @@@ indices_hallados
${INDICES}
\\echo @@@ funcion_hallada
${FUNCION}
\\echo @@@ gemelos
${GEMELOS}
${ESTADO_DE_ANTES}
\\echo @@@ indices_antes
${INDICES}
\\echo @@@ funcion_antes
${FUNCION}
${MIGRACION}
\\echo @@@ indices_1
${INDICES}
\\echo @@@ funcion_1
${FUNCION}
${MIGRACION}
\\echo @@@ indices_2
${INDICES}
\\echo @@@ funcion_2
${FUNCION}
\\echo @@@ quien_lee
select coalesce(json_agg(p.proname order by p.proname), '[]'::json) from pg_proc p
 where p.pronamespace = 'retail'::regnamespace and p.prosrc ~ '\\mtrafico_web\\M';
\\echo @@@ vistas
select count(*) from pg_views v where v.schemaname not in ('pg_catalog', 'information_schema') and v.definition ~ '\\mtrafico_web\\M';
-- Crece: todo menos las últimas 24 horas; la tabla se mide; llegan las últimas 24 horas, que quedan sin medir.
${crecer(1, CORTE)}
analyze retail.trafico_web;
${crecer(CORTE + 1, VISITAS)}
select retail.fn_hoy_lima() as hoy \\gset
${SIN_MEDIR("C")}
${BRIN_DE_ANTES}
${SIN_MEDIR("A")}
${MEDIR ? "" : HUELLAS_DE_ANTES(COMBINACIONES)}
${MIGRACION}
analyze retail.trafico_web;
${MEDIR ? "" : huellas("despues", COMBINACIONES)}
\\echo @@@ info
select json_build_object('filas', (select count(*) from retail.trafico_web), 'paginas', pg_relation_size('retail.trafico_web') / 8192,
  'btree_kb', pg_relation_size('retail.trafico_web_por_fecha') / 1024, 'llave_kb', pg_relation_size('retail.trafico_web_pkey') / 1024);
${llamar("C|hoy", "hoy")}
${llamar("C|30d", "30d")}
${MEDIR ? cronometrar("C") : ""}
\\echo @@@ generico
prepare lectura_por_fecha(timestamptz, timestamptz) as
  select t.visitante from retail.trafico_web t where t.ocurrio_en >= $1 and t.ocurrio_en < $2;
set local plan_cache_mode = force_generic_plan;
explain (format json) execute lectura_por_fecha(now() - interval '1 day', now());
reset plan_cache_mode;
deallocate lectura_por_fecha;
-- CONTROL 1 · como antes de la migración: sin el índice nuevo y con el BRIN (recién hecho: todos sus rangos resumidos, su mejor caso).
${BRIN_DE_ANTES}
\\echo @@@ brin_kb
select pg_relation_size('retail.trafico_web_cuando') / 1024;
${llamar("A|hoy", "hoy")}
${MEDIR ? cronometrar("A") : ""}
${
  MEDIR
    ? `
-- El BRIN como queda entre dos pasadas de la aspiradora: los rangos del final de la tabla, sin resumir.
select count(brin_desummarize_range('retail.trafico_web_cuando', b)) as _r
  from generate_series(((pg_relation_size('retail.trafico_web') / 8192 * (1 - ${SIN_RESUMIR}))::bigint / ${PAGINAS_POR_RANGO}) * ${PAGINAS_POR_RANGO}, pg_relation_size('retail.trafico_web') / 8192 - 1, ${PAGINAS_POR_RANGO}) b \\gset
${llamar("A2|hoy", "hoy")}
${cronometrar("A2")}
-- Los dos índices a la vez: ¿cuál elige el planificador?
select brin_summarize_new_values('retail.trafico_web_cuando') as _s \\gset
create index trafico_web_por_fecha on retail.trafico_web (ocurrio_en);
${llamar("B|hoy", "hoy")}
${cronometrar("B")}
drop index retail.trafico_web_por_fecha;`
    : ""
}
-- CONTROL 2 · sin ningún índice por fecha: así se portaba producción (el BRIN no se usaba).
drop index retail.trafico_web_cuando;
${llamar("N|hoy", "hoy")}
${MEDIR ? cronometrar("N") : ""}
rollback;
`;

const corrida = psql(ESCENA);
if (!corrida.ok) {
  const porQue = errorDe(corrida);
  esperar(
    "la escena de trafico_web corre entera (la migración dos veces, la tabla crecida, la pantalla como líder)",
    false,
    /auto_explain/.test(porQue) ? `${porQue}\nLa prueba lee con auto_explain los planes de adentro de resumen_trafico_web: tiene que estar cargado y postgres poder encenderlo.` : porQue,
  );
} else {
  const salida = trozos(corrida.salida);
  const json = (clave) => JSON.parse(salida.get(clave));
  const indice = (lista, nombre) => lista.find((i) => i.indice === nombre);

  // ----- La base, tal como está (con todas las migraciones): lo que una migración posterior podría deshacer sin que nadie lo note -----
  const hallados = json("indices_hallados");
  const fHallada = json("funcion_hallada");
  esperar(
    "la base, tal como está: trafico_web lee por el B-tree trafico_web_por_fecha y ya no tiene el BRIN",
    indice(hallados, "trafico_web_por_fecha")?.definicion === "CREATE INDEX trafico_web_por_fecha ON retail.trafico_web USING btree (ocurrio_en)" && !indice(hallados, "trafico_web_cuando"),
    `índices de trafico_web: ${hallados.filter((i) => i.tabla === "trafico_web").map((i) => i.indice).join(", ")}. ¿Falta aplicar 20261223032000, o una migración posterior lo cambió?`,
  );
  esperar(
    "la base, tal como está: resumen_trafico_web arma su plan en cada llamada (plan_cache_mode = force_custom_plan)",
    /(^|; )plan_cache_mode=force_custom_plan(;|$)/.test(fHallada.ajustes),
    `ajustes de la función: «${fHallada.ajustes}». Si alguien la reescribió con create or replace, tiene que repetir set plan_cache_mode = force_custom_plan (ADR-0763).`,
  );
  esperar(
    "la base, tal como está: produccion_fases no tiene el índice repetido y conserva el único",
    !indice(hallados, "produccion_fases_orden_idx") && !!indice(hallados, "produccion_fases_secuencia_unica"),
    `índices de produccion_fases: ${hallados.filter((i) => i.tabla === "produccion_fases").map((i) => i.indice).join(", ")}`,
  );
  // ----- C · sin gemelos -----
  const gemelos = json("gemelos");
  esperar("la base, tal como está: no hay ningún par de índices gemelos en retail", gemelos.length === 0, gemelos.join("\n"));

  // ----- D · la migración -----
  const antes = json("indices_antes");
  const uno = json("indices_1");
  const dos = json("indices_2");
  const fAntes = json("funcion_antes");
  const fUno = json("funcion_1");
  const fDos = json("funcion_2");
  esperar(
    "el punto de partida es el de antes: el BRIN por fecha, sin B-tree, los dos índices iguales en produccion_fases y la función sin ajuste de plan",
    !!indice(antes, "trafico_web_cuando") && !indice(antes, "trafico_web_por_fecha") && !!indice(antes, "produccion_fases_orden_idx") && !!indice(antes, "produccion_fases_secuencia_unica") && !/plan_cache_mode/.test(fAntes.ajustes),
    `${JSON.stringify(antes.map((i) => i.indice))} · función: ${fAntes.ajustes}`,
  );
  esperar(
    "la migración crea trafico_web_por_fecha, un B-tree en (ocurrio_en), con su comentario",
    indice(uno, "trafico_web_por_fecha")?.definicion === "CREATE INDEX trafico_web_por_fecha ON retail.trafico_web USING btree (ocurrio_en)" &&
      /ADR-0763/.test(indice(uno, "trafico_web_por_fecha")?.comentario ?? ""),
    JSON.stringify(indice(uno, "trafico_web_por_fecha") ?? null),
  );
  esperar("la migración quita el BRIN trafico_web_cuando", !indice(uno, "trafico_web_cuando"), JSON.stringify(uno.map((i) => i.indice)));
  esperar("la migración quita produccion_fases_orden_idx", !indice(uno, "produccion_fases_orden_idx"), JSON.stringify(uno.map((i) => i.indice)));
  esperar(
    "produccion_fases_secuencia_unica sigue ahí: único, en (produccion_id, secuencia)",
    indice(uno, "produccion_fases_secuencia_unica")?.definicion === "CREATE UNIQUE INDEX produccion_fases_secuencia_unica ON retail.produccion_fases USING btree (produccion_id, secuencia)",
    JSON.stringify(indice(uno, "produccion_fases_secuencia_unica") ?? null),
  );
  esperar(
    "no toca ningún otro índice de las dos tablas (la llave, el de un pedido una vez, los demás de produccion_fases)",
    JSON.stringify(antes.filter((i) => !["trafico_web_cuando", "produccion_fases_orden_idx"].includes(i.indice))) === JSON.stringify(uno.filter((i) => i.indice !== "trafico_web_por_fecha")),
    `antes: ${JSON.stringify(antes.map((i) => i.indice))}\ndespués: ${JSON.stringify(uno.map((i) => i.indice))}`,
  );
  esperar(
    "resumen_trafico_web queda con plan_cache_mode = force_custom_plan, y con su search_path de siempre",
    fUno.ajustes.split("; ").sort().join("; ") === "plan_cache_mode=force_custom_plan; search_path=retail, public",
    fUno.ajustes,
  );
  esperar(
    "la migración no toca el cuerpo de la función ni quién la llama (security definer; authenticated sí, anon no)",
    fUno.cuerpo === fAntes.cuerpo && fUno.definer === true && fAntes.definer === true && fUno.la_llama_authenticated === true && fUno.la_llama_anon === false && fAntes.la_llama_authenticated === true && fAntes.la_llama_anon === false,
    `antes: ${JSON.stringify(fAntes)}\ndespués: ${JSON.stringify(fUno)}`,
  );
  esperar(
    "pegar la migración dos veces es inocuo: los índices de las dos tablas y la función quedan idénticos",
    JSON.stringify(uno) === JSON.stringify(dos) && JSON.stringify(fUno) === JSON.stringify(fDos),
    `primera: ${JSON.stringify(uno)} ${JSON.stringify(fUno)}\nsegunda: ${JSON.stringify(dos)} ${JSON.stringify(fDos)}`,
  );

  // ----- A1 · quién lee la tabla -----
  const LECTORES = ["fn_trafico_web_personas", "fn_trafico_web_prendas", "resumen_trafico_web", "tienda_anotar_pasos"];
  const quien = json("quien_lee");
  esperar(
    `las funciones que nombran retail.trafico_web son las cuatro conocidas (${LECTORES.join(", ")}) y ninguna vista`,
    JSON.stringify(quien) === JSON.stringify(LECTORES) && salida.get("vistas").trim() === "0",
    `hoy la nombran: ${quien.join(", ")} y ${salida.get("vistas").trim()} vista(s). Si hay una lectura nueva, mira que filtre por ocurrio_en y súmala aquí.`,
  );

  // ----- Las llamadas a la pantalla -----
  const info = json("info");
  const avisos = trozos(corrida.avisos);
  const llamada = (clave) => {
    const planes = planesDe(avisos.get(clave) ?? "");
    return { contadores: json(`contadores ${clave}`), lecturas: planes.flatMap((p) => lecturasDe(p.Plan)) };
  };

  if (!MEDIR) {
    console.log(`  (tabla crecida: ${miles(info.filas)} filas en ${miles(DIAS)} días, ${miles(info.paginas)} páginas; el índice nuevo pesa ${miles(info.btree_kb)} kB)`);
    for (const [clave, nombre] of [
      ["C|hoy", "«Hoy»"],
      ["C|30d", "«30 días»"],
    ]) {
      const { contadores, lecturas } = llamada(clave);
      esperar(`${nombre}: la pantalla responde como líder`, contadores.respondio === "t", JSON.stringify(contadores));
      const mal = lecturas.filter((l) => !entraBien(l));
      esperar(
        `${nombre}: las ${lecturas.length} lecturas de la tabla entran por trafico_web_por_fecha (o por la llave)`,
        lecturas.length >= 10 && mal.length === 0,
        lecturas.length < 10 ? `solo se leyeron ${lecturas.length} lecturas en los planes: ¿auto_explain está cargado y postgres puede encenderlo?` : describir(mal),
      );
      const gordas = lecturas.filter((l) => !tocaPoco(l));
      esperar(`${nombre}: cada lectura toca bloques según las filas de su ventana (${miles(lecturas.reduce((x, l) => x + l.bloques, 0))} en total), no según la tabla`, lecturas.length >= 10 && gordas.length === 0, describir(gordas));
      esperar(
        `${nombre}: ningún recorrido completo de la tabla y ${contadores.por_fecha} búsquedas por el índice nuevo (contadores de Postgres)`,
        contadores.recorridos === 0 && contadores.por_fecha > 0,
        JSON.stringify(contadores),
      );
    }

    // ----- La respuesta es la misma con lo de antes y con la migración -----
    const distintas = COMBINACIONES.filter((_, k) => salida.get(`huella antes|${k}`)?.trim() !== salida.get(`huella despues|${k}`)?.trim() || !/^[0-9a-f]{32}$/.test(salida.get(`huella antes|${k}`)?.trim() ?? ""));
    esperar(
      `la pantalla responde lo mismo con lo de antes (BRIN, función sin ajuste) y con la migración: ${COMBINACIONES.length} combinaciones de período y filtro, misma huella`,
      distintas.length === 0 && new Set(COMBINACIONES.map((_, k) => salida.get(`huella despues|${k}`)?.trim())).size === COMBINACIONES.length,
      distintas.length ? `cambia la respuesta de: ${distintas.map(([nombre]) => nombre).join("; ")}` : "dos combinaciones distintas dieron la misma huella: ¿la escena tiene datos?",
    );

    // ----- Con parámetros (un plan que no conoce las fechas) también entra por el índice -----
    const generico = JSON.parse(salida.get("generico"))[0].Plan;
    esperar(
      "una lectura por rango de fecha con parámetros (plan genérico) también entra por trafico_web_por_fecha",
      generico["Index Name"] === "trafico_web_por_fecha" || (generico.Plans ?? []).some((h) => h["Index Name"] === "trafico_web_por_fecha"),
      `${generico["Node Type"]} ${generico["Index Name"] ?? ""}`,
    );

    // ----- A5 · el día sin medir -----
    const filasQueCalcula = (clave) => JSON.parse(salida.get(`sin_medir ${clave}`))[0].Plan["Plan Rows"];
    const reales = Number(salida.get("sin_medir_real C").trim());
    const calculaC = filasQueCalcula("C");
    const calculaA = filasQueCalcula("A");
    const acierta = (n) => n >= reales / 2;
    esperar(`un día sin medir: para las últimas 24 horas el planificador calcula ${calculaC} filas (son ${reales}), porque lee el máximo real del índice`, reales >= 20 && acierta(calculaC), `calcula ${calculaC}, son ${reales}`);

    // ----- CONTROLES -----
    const a = llamada("A|hoy");
    esperar(
      `control · sin el índice nuevo y con el BRIN de antes, «todas entran por trafico_web_por_fecha» sale en rojo (${a.lecturas.filter((l) => !entraBien(l)).length} de ${a.lecturas.length} lecturas entran por otro lado)`,
      a.lecturas.length >= 10 && a.lecturas.some((l) => !entraBien(l)),
      describir(a.lecturas),
    );
    esperar(`control · con el BRIN de antes, «búsquedas por el índice nuevo» sale en rojo (${a.contadores.por_fecha})`, a.contadores.por_fecha === 0, JSON.stringify(a.contadores));
    esperar(`control · con el BRIN de antes, el día sin medir vuelve a calcularse en ${calculaA} fila(s) de ${reales}: sale en rojo`, !acierta(calculaA), `calcula ${calculaA}, son ${reales}`);
    const n = llamada("N|hoy");
    esperar(
      `control · sin ningún índice por fecha, «ningún recorrido completo» sale en rojo (${n.contadores.recorridos} recorridos, ${miles(n.contadores.filas_recorridas)} filas leídas en una sola apertura)`,
      n.contadores.recorridos > 0,
      JSON.stringify(n.contadores),
    );
    esperar(`control · sin ningún índice por fecha, las lecturas son recorridos (${n.lecturas.filter((l) => l.tipo === "Seq Scan").length} de ${n.lecturas.length})`, n.lecturas.some((l) => l.tipo === "Seq Scan"), describir(n.lecturas));
    // Con el BRIN este caso depende de dónde cae el último rango de 128 páginas; con recorridos, la tabla entera nunca pasa.
    esperar(
      `control · sin ningún índice por fecha, «toca bloques según su ventana» sale en rojo (${n.lecturas.filter((l) => !tocaPoco(l)).length} lecturas leen la tabla entera para las filas de su ventana)`,
      n.lecturas.filter((l) => !tocaPoco(l)).length >= 10,
      describir(n.lecturas),
    );
  } else {
    // ----- --medir: antes → después -----
    const brinKb = Number(salida.get("brin_kb").trim());
    console.log(`\n== Medición · ${miles(info.filas)} filas en ${miles(DIAS)} días (${miles(info.paginas)} páginas de tabla) · base ${BASE} ==`);
    console.log(`   random_page_cost ${COSTO_PAGINA}${COSTO_PAGINA === 1.1 ? " y JIT apagado (producción)" : " y JIT apagado"}; el B-tree pesa ${miles(info.btree_kb)} kB y el BRIN ${miles(brinKb)} kB${BRIN_CON ? ` (con ${BRIN_CON})` : ""}.`);
    console.log(`   Una apertura de Tráfico ▸ «Hoy», como líder, con el plan a la medida. Bloques que lee cada grupo de lecturas y por dónde entra.\n`);
    const porEstado = new Map(estados.map(([e]) => [e, llamada(`${e}|hoy`)]));
    const grupos = new Map();
    for (const [e, { lecturas }] of porEstado) {
      for (const l of lecturas) {
        const k = `${l.lectura} · ${l.ventana}`;
        if (!grupos.has(k)) grupos.set(k, { orden: l.orden, filas: 0, celdas: new Map() });
        const g = grupos.get(k);
        if (!g.celdas.has(e)) g.celdas.set(e, { veces: 0, bloques: 0, como: new Set() });
        const c = g.celdas.get(e);
        c.veces++;
        c.bloques += l.bloques;
        c.como.add(porDonde(l));
        if (e === "C") g.filas = Math.max(g.filas, l.filas);
      }
    }
    const ancho = 24;
    const celda = (t) => String(t).padEnd(ancho);
    console.log(`${"lectura · ventana".padEnd(44)}${"veces".padEnd(7)}${"filas c/u".padEnd(11)}${estados.map(([, nombre]) => celda(nombre)).join("")}`);
    for (const [k, g] of [...grupos].sort((x, y) => x[1].orden - y[1].orden)) {
      const veces = Math.max(...[...g.celdas.values()].map((c) => c.veces));
      console.log(
        `${k.padEnd(44)}${String(veces).padEnd(7)}${miles(g.filas).padEnd(11)}${estados
          .map(([e]) => {
            const c = g.celdas.get(e);
            return celda(c ? `${miles(c.bloques)} (${[...c.como].join("/")})` : "—");
          })
          .join("")}`,
      );
    }
    const suma = (e) => porEstado.get(e).lecturas.reduce((x, l) => x + l.bloques, 0);
    console.log(`${"TOTAL de la tabla por apertura".padEnd(44)}${String(porEstado.get("C").lecturas.length).padEnd(7)}${"".padEnd(11)}${estados.map(([e]) => celda(miles(suma(e)))).join("")}`);
    const tiempo = (e) => [1, 2].map((v) => JSON.parse(salida.get(`tiempo ${e}|${v}`))[0]);
    console.log(
      `${"la pantalla entera: bloques".padEnd(62)}${estados
        .map(([e]) => {
          const p = tiempo(e)[1].Plan;
          return celda(miles((p["Shared Hit Blocks"] ?? 0) + (p["Shared Read Blocks"] ?? 0)));
        })
        .join("")}`,
    );
    console.log(`${"la pantalla entera: ms (la mejor de 2)".padEnd(62)}${estados.map(([e]) => celda(Math.min(...tiempo(e).map((t) => t["Execution Time"])).toFixed(0))).join("")}`);
    console.log(`${"recorridos completos / filas que recorren".padEnd(62)}${estados.map(([e]) => celda(`${porEstado.get(e).contadores.recorridos} / ${miles(porEstado.get(e).contadores.filas_recorridas)}`)).join("")}`);
    const reales = Number(salida.get("sin_medir_real C").trim());
    console.log(`\n   Un día sin medir (últimas 24 horas, ${reales} filas reales): el planificador calcula ${JSON.parse(salida.get("sin_medir A"))[0].Plan["Plan Rows"]} con el BRIN y ${JSON.parse(salida.get("sin_medir C"))[0].Plan["Plan Rows"]} con el B-tree.`);
    if (porEstado.get("C").lecturas.length === 0) console.log("   ⚠ auto_explain no devolvió planes: la tabla de lecturas sale vacía.");
    console.log("");
  }
}

if (!MEDIR) {
  // ===================================================================================================================================
  // B · Llamadas seguidas en una misma conexión: el plan no cambia a la sexta
  // ===================================================================================================================================
  // Con la función y los índices tal como están en la base (no se vuelve a pegar la migración): si una migración posterior reescribe
  // la función sin su ajuste, esto sale en rojo. Mil filas bastan para verlo y la llamada con el plan genérico todavía cuesta décimas
  // de segundo (crece con el cuadrado de la tabla).
  const CHICA = { filas: 1000, dias: 60 };
  const siete = (prefijo) => Array.from({ length: 7 }, (_, i) => llamar(`${prefijo}${i + 1}`, "hoy", { planes: false })).join("\n");
  const seguidas = psql(`
begin;
${PLANIFICADOR}
set local statement_timeout = '120s';
${SESION}
${crecer(1, visitasDe(CHICA.filas), visitasDe(CHICA.filas), CHICA.dias)}
analyze retail.trafico_web;
select retail.fn_hoy_lima() as hoy \\gset
${siete("m")}
-- CONTROL · la función sin su ajuste, con el índice ya puesto.
alter function ${LA_FUNCION} reset plan_cache_mode;
${siete("c")}
rollback;`);
  if (!seguidas.ok) {
    esperar("7 llamadas seguidas en una misma conexión, con la migración y sin el ajuste de la función", false, errorDe(seguidas));
  } else {
    const salida = trozos(seguidas.salida);
    const lee = (prefijo) => Array.from({ length: 7 }, (_, i) => JSON.parse(salida.get(`contadores ${prefijo}${i + 1}`)));
    const huella = (c) => `${c.recorridos} recorridos y ${c.por_indice} búsquedas por índice`;
    const conMigracion = lee("m");
    const sinAjuste = lee("c");
    esperar(
      `7 llamadas seguidas en una misma conexión leen todas lo mismo (${huella(conMigracion[0])}): el plan se arma cada vez con sus fechas`,
      conMigracion.every((c) => c.respondio === "t" && huella(c) === huella(conMigracion[0])),
      conMigracion.map((c, i) => `llamada ${i + 1}: ${huella(c)}, ${c.ms} ms`).join("\n"),
    );
    esperar(
      `control · sin el ajuste de la función, la sexta llamada cambia de plan (de ${huella(sinAjuste[0])} a ${huella(sinAjuste[5])}): «leen todas lo mismo» sale en rojo`,
      sinAjuste.slice(0, 5).every((c) => huella(c) === huella(sinAjuste[0])) && huella(sinAjuste[5]) !== huella(sinAjuste[0]) && huella(sinAjuste[6]) !== huella(sinAjuste[0]),
      `Si las 7 leen lo mismo, en esta base Postgres no pasó al plan genérico a la sexta: el control no pudo demostrar que el caso de arriba muerde.\n${sinAjuste.map((c, i) => `llamada ${i + 1}: ${huella(c)}, ${c.ms} ms`).join("\n")}`,
    );
  }

  // ===================================================================================================================================
  // C · `produccion_fases`: el candado único sigue rechazando, y los controles
  // ===================================================================================================================================
  // Dos fases en el mismo lugar de la ruta de una orden: «bordado sobre la pieza» y un proceso de prueba que cae en ese mismo número.
  // La escena no arma una orden entera: con `session_replication_role = replica` las llaves foráneas no se revisan (los candados
  // únicos y las reglas `check`, sí), y todo se deshace con el ROLLBACK.
  const ORDEN_A = "0d0d0d0d-0000-4000-8000-00000000000a";
  const ORDEN_B = "0d0d0d0d-0000-4000-8000-00000000000b";
  const FASES = `
begin;
\\set VERBOSITY verbose
set local statement_timeout = '60s';
set local session_replication_role = replica;
insert into retail.procesos_produccion (clave, nombre, secuencia)
  select 'zz_higiene', 'Prueba de higiene de índices', p.secuencia_pieza from retail.procesos_produccion p where p.clave = 'bordado';
insert into retail.produccion_fases (produccion_id, clave, secuencia, posicion, quien)
  values ('${ORDEN_A}', 'bordado', retail.fn_fase_secuencia('bordado', 'pieza'), 'pieza', 'taller');
`;
  const LA_OTRA = (orden) => `insert into retail.produccion_fases (produccion_id, clave, secuencia, posicion, quien)
  values ('${orden}', 'zz_higiene', retail.fn_fase_secuencia('zz_higiene', null), null, 'taller');
select count(*) from retail.produccion_fases f where f.produccion_id in ('${ORDEN_A}', '${ORDEN_B}') and f.secuencia = retail.fn_fase_secuencia('bordado', 'pieza');`;
  const rechaza = (r) => !r.ok && /23505/.test(r.mensaje) && /produccion_fases_secuencia_unica/.test(r.mensaje);

  const duplicada = psql(`${FASES}${LA_OTRA(ORDEN_A)}\nrollback;`);
  esperar("dos fases en el mismo lugar de la ruta de una orden se rechazan (23505, produccion_fases_secuencia_unica)", rechaza(duplicada), duplicada.ok ? "el duplicado entró" : errorDe(duplicada));
  const otraOrden = psql(`${FASES}${LA_OTRA(ORDEN_B)}\nrollback;`);
  esperar("el mismo lugar de la ruta en OTRA orden entra: el candado es por orden", otraOrden.ok && otraOrden.salida.trim() === "2", otraOrden.ok ? `dio «${otraOrden.salida.trim()}», se esperaba «2»` : errorDe(otraOrden));
  const sinCandado = psql(`${FASES}alter table retail.produccion_fases drop constraint produccion_fases_secuencia_unica;\n${LA_OTRA(ORDEN_A)}\nrollback;`);
  esperar("control · sin el candado único el duplicado entra: «se rechazan» sale en rojo", sinCandado.ok && !rechaza(sinCandado) && sinCandado.salida.trim() === "2", sinCandado.ok ? `dio «${sinCandado.salida.trim()}»` : errorDe(sinCandado));
  const conGemelo = psql(`begin;\ncreate index if not exists produccion_fases_orden_idx on retail.produccion_fases (produccion_id, secuencia);\n${GEMELOS}\nrollback;`);
  esperar(
    "control · con el gemelo de vuelta, «ningún par de índices gemelos» sale en rojo y lo nombra",
    conGemelo.ok && /produccion_fases_secuencia_unica = retail\.produccion_fases_orden_idx|produccion_fases_orden_idx = retail\.produccion_fases_secuencia_unica/.test(conGemelo.salida),
    conGemelo.ok ? conGemelo.salida.trim() : errorDe(conGemelo),
  );

  // ----- D · la migración aborta sin tocar nada si lo que encuentra no es lo que espera -----
  const sinUnico = psql(`begin;\n${ESTADO_DE_ANTES}\nalter table retail.produccion_fases drop constraint produccion_fases_secuencia_unica;\n${MIGRACION}\nrollback;`);
  esperar("si el índice único no está, la migración aborta y no quita el otro", !sinUnico.ok && /no es el gemelo único, válido y exacto/.test(sinUnico.mensaje), sinUnico.ok ? "la migración corrió igual" : errorDe(sinUnico));
  const unicoDistinto = psql(`begin;\n${ESTADO_DE_ANTES}
alter table retail.produccion_fases drop constraint produccion_fases_secuencia_unica;
create unique index produccion_fases_secuencia_unica on retail.produccion_fases (produccion_id, secuencia) where posicion is null;
${MIGRACION}\nrollback;`);
  esperar("si el único tiene otra forma (una condición), la migración aborta: no es su gemelo", !unicoDistinto.ok && /no es el gemelo único, válido y exacto/.test(unicoDistinto.mensaje), unicoDistinto.ok ? "la migración corrió igual" : errorDe(unicoDistinto));
  const otroConEseNombre = psql(`begin;\n${ESTADO_DE_ANTES}\ncreate index trafico_web_por_fecha on retail.trafico_web (visitante);\n${MIGRACION}\nrollback;`);
  esperar(
    "si ya hay un trafico_web_por_fecha que es otra cosa, la migración aborta antes de quitar el BRIN",
    !otroConEseNombre.ok && /ya existe retail\.trafico_web_por_fecha y no es el B-tree/.test(otroConEseNombre.mensaje),
    otroConEseNombre.ok ? "la migración corrió igual" : errorDe(otroConEseNombre),
  );

  console.log(`\n${total - fallos}/${total} casos en verde${fallos ? ` — ${fallos} en rojo` : ""} (base: ${BASE})`);
}
process.exit(fallos ? 1 : 0);
