#!/usr/bin/env node
/**
 * El vigía de rendimiento deja de reescribirse (ADR-0757; migración 20261223012000).
 *
 * EL PROBLEMA. Cada foto horaria borraba y volvía a insertar su memoria de trabajo entera (`rendimiento_estado`), la historia
 * (`rendimiento_fotos`) crecía sin tope, y lo que cuesta el servicio de tiempo real no salía en ningún lado.
 *
 * QUÉ PRUEBA
 *   A. LA MEMORIA EN EL LUGAR. Después de una foto, la memoria es EXACTAMENTE la que deja el algoritmo de antes (la función de
 *      20261113233000, pegada dentro de la transacción como oráculo); pero una fila que no cambió NO se reescribe (su `ctid` es el
 *      mismo), y la que cambió sí. CONTROL: con la función de antes, la fila que no cambió SÍ se reescribe.
 *   B. LO QUE YA EXISTÍA Y LA MEMORIA NO CONOCÍA no deja fila la primera vez (así entra `realtime.list_changes` el día que se pega,
 *      sin cargarle a una hora lo de 40 días); desde la foto siguiente se resta como cualquiera. CONTROL: con la función de antes,
 *      esa primera foto trae todo lo acumulado.
 *   C. EL TIEMPO REAL: una función del esquema `realtime` llamada de entrada sale como `realtime_<función>`, con el rol que la corre
 *      (uno de Supabase); una de `retail` llamada por ese mismo rol sigue sin contar.
 *   D. LA RETENCIÓN. Con 40 días de fotos por hora: lo de los últimos 30 días no cambia ni una fila; de ahí para atrás queda UNA fila
 *      por día por función y rol, con las mismas sumas (llamadas, ms, filas, bloques), el mismo récord y el mismo tramo; el antes y el
 *      después de un pegado reciente da lo mismo; el de un pegado viejo pierde justo el día del pegado. De a 3 días por llamada, del
 *      más viejo al más nuevo; volver a compactar no hace nada. CONTROL: una compactación que borra sin sumar cambia las sumas.
 *   E. Quién: la retención es del trabajo programado. Y como la llama el cron (con `safeupdate` cargado), la foto que compacta sale bien.
 *
 * CÓMO. Cada caso en su transacción con ROLLBACK. Lo medido son funciones `zz_vigia_*_<sufijo>` que nacen dentro de la transacción
 * (nadie más las llama) y fotos armadas a mano con nombres `zz_ret_*`, con fechas relativas a hoy. pg_stat_statements no es
 * transaccional: lo que cuenta queda contado aunque la transacción se deshaga.
 *
 * USO
 *   node scripts/pruebas/vigia_rendimiento_retencion.mjs                 → contra la base `postgres` del stack local
 *   node scripts/pruebas/vigia_rendimiento_retencion.mjs --base cayla_x  → contra otra base del mismo contenedor
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
// La función de ANTES (20261113233000) y la de hoy: se pegan dentro de la transacción para comparar una con otra.
const DE_ANTES = readFileSync(join(RAIZ, "supabase", "migrations", "20261113233000_vigia_rendimiento_sin_delete_a_secas.sql"), "utf8");
const DE_HOY = readFileSync(join(RAIZ, "supabase", "migrations", "20261223012000_vigia_de_rendimiento_sin_reescribirse.sql"), "utf8");
const CONTENEDOR_LOCAL = process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const i = process.argv.indexOf("--base");
const BASE = i > 0 ? process.argv[i + 1] : "postgres";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder y Admin (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // colaboradora — Tienda Trujillo (seed)

// Cada sesión de la prueba lleva su tope: una consulta que se queda no sigue viva cuando el comando se corta.
const TOPE_DE_LA_SESION = process.env.PRUEBA_TOPE ?? "120s";
const argsPsql = (usuario = "postgres") => ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", usuario, "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];

const PRELUDIO = `
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_msg text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_msg = message_text;
  return v_msg;
end $f$;
grant execute on function pg_temp.intento(text) to authenticated, anon, service_role;
`;

/** Corre `sql` en una transacción que siempre se deshace. Devuelve las líneas «etiqueta|valor» como un mapa. */
function correr(sql, usuario = "postgres") {
  let salida;
  try {
    salida = execFileSync("docker", argsPsql(usuario), {
      input: `set statement_timeout = '${TOPE_DE_LA_SESION}';\nbegin;\n${PRELUDIO}\n${sql}\nrollback;\n`, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"],
    });
  } catch (e) {
    return { ok: false, error: `${e.stderr ?? ""}`.split("\n").find((l) => l.includes("ERROR")) ?? e.message, lineas: {} };
  }
  const lineas = {};
  for (const l of salida.split("\n")) {
    if (/^[a-z][a-z0-9_]*\|/.test(l)) lineas[l.slice(0, l.indexOf("|"))] = l.slice(l.indexOf("|") + 1);
  }
  return { ok: true, lineas };
}

let fallos = 0;
let casos = 0;
function esperar(nombre, ok, detalle) {
  casos++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    console.log(`   ${JSON.stringify(detalle ?? null).slice(0, 1200)}`);
  }
}

const comoCuenta = (id) =>
  `set local role authenticated;\nset local request.jwt.claim.sub = '${id}';\nset local request.jwt.claim.role = 'authenticated';\n`;
const comoServicio = "set local role service_role;\nset local request.jwt.claim.sub = '';\nset local request.jwt.claim.role = 'service_role';\n";
const comoNadie = "reset role;\nreset request.jwt.claim.sub;\nreset request.jwt.claim.role;\n";
const FOTO = `${comoServicio}do $c$ begin perform retail.fn_foto_rendimiento(); end $c$;\n${comoNadie}`;
const PEGAR = (migracion) => `${migracion}\nreset search_path;\nreset lock_timeout;\n`;
const sufijo = () => `_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const PREPARAR = (s) => `
create function retail.zz_vigia_prueba${s}() returns void language sql as $f$ select $f$;
create function retail.zz_vigia_quieta${s}() returns void language sql as $f$ select $f$;
grant execute on function retail.zz_vigia_prueba${s}() to authenticated;
grant execute on function retail.zz_vigia_quieta${s}() to authenticated;
`;
const LLAMAR = (funcion, n) => `${comoCuenta(MICAELA)}${`select retail.${funcion}();\n`.repeat(n)}${comoNadie}`;
// Las filas de la memoria de lo de la prueba, como texto (sin el sufijo), y sus `ctid`.
const MEMORIA = (s) => `(select coalesce(string_agg(replace(e.nombre, '${s}', '') || ':' || e.tipo || ':' || e.rol || ':' || e.llamadas || ':' || e.filas, ',' order by e.nombre), 'nada')
  from retail.rendimiento_estado e where e.nombre like 'zz_vigia%${s}')`;
const CTID = (s, nombre) => `(select e.ctid::text from retail.rendimiento_estado e where e.nombre = '${nombre}${s}')`;
const ULTIMA = (s) => `(select coalesce(string_agg(replace(f.nombre, '${s}', '') || ':' || f.rol || ':' || f.llamadas, ',' order by f.nombre), 'nada')
  from retail.rendimiento_fotos f where f.corrida_id = (select max(id) from retail.rendimiento_corridas) and f.nombre like '%zz_vigia%${s}')`;

// ───────────────────────────────── A. La memoria en el lugar ─────────────────────────────────
{
  const s = sufijo();
  const r = correr(`${PREPARAR(s)}${FOTO}
${LLAMAR(`zz_vigia_prueba${s}`, 2)}${LLAMAR(`zz_vigia_quieta${s}`, 1)}
-- Con la función de ANTES: lo que deja en la memoria es el oráculo. Dos fotos seguidas: la segunda reescribe hasta lo que no cambió.
${PEGAR(DE_ANTES)}${FOTO}
create temp table a1 as select ${MEMORIA(s)} as memoria, ${CTID(s, "zz_vigia_quieta")} as quieta;
${FOTO}
select 'a_control|' || ((select quieta from a1) <> ${CTID(s, "zz_vigia_quieta")});
create temp table a2 as select ${MEMORIA(s)} as memoria, ${CTID(s, "zz_vigia_quieta")} as quieta, ${CTID(s, "zz_vigia_prueba")} as prueba;
-- Con la de HOY, sin llamadas de por medio: la misma memoria, y ninguna de las dos filas se reescribe.
${PEGAR(DE_HOY)}${FOTO}
select 'a_igual|' || ((select memoria from a2) = ${MEMORIA(s)}) || '|' || (select memoria from a2);
select 'a_quietas|' || ((select quieta from a2) = ${CTID(s, "zz_vigia_quieta")}) || '|' || ((select prueba from a2) = ${CTID(s, "zz_vigia_prueba")});
-- Una llamada más a una sola de las dos: esa fila cambia en su lugar (otra versión de la fila), la otra ni se toca.
${LLAMAR(`zz_vigia_prueba${s}`, 1)}
create temp table a3 as select (retail.fn_foto_rendimiento() ->> 'memoria')::integer as escritas;
select 'a_cambia|' || ((select prueba from a2) <> ${CTID(s, "zz_vigia_prueba")}) || '|' || ((select quieta from a2) = ${CTID(s, "zz_vigia_quieta")}) || '|' ||
       ${MEMORIA(s)} || '|' || ((select escritas from a3) >= 1);
select 'a_foto|' || ${ULTIMA(s)};
-- La memoria sigue siendo lo que pg_stat_statements dice de esas consultas (postgres ve su texto).
select 'a_exacta|' || (select bool_and(e.llamadas = p.calls) || ':' || count(*)
  from retail.rendimiento_estado e
  join extensions.pg_stat_statements p on p.userid::text || ':' || p.queryid::text || ':' || p.toplevel::text = e.entrada
 where e.nombre like 'zz_vigia%${s}');
`);
  const L = r.lineas;
  esperar("A · CONTROL: con la función de antes, una fila de la memoria que no cambió se reescribe igual en cada foto", r.ok && L.a_control === "true", r.ok ? L.a_control : r.error);
  esperar("A · con la de hoy la memoria queda EXACTAMENTE como la deja la de antes",
    (L.a_igual ?? "").startsWith("true|") && (L.a_igual ?? "").includes("zz_vigia_prueba:funcion:authenticated:2") && (L.a_igual ?? "").includes("zz_vigia_quieta:funcion:authenticated:1"), L.a_igual);
  esperar("A · …pero lo que no cambió no se reescribe (la misma fila física)", L.a_quietas === "true|true", L.a_quietas);
  const [cambio, quieta, memoria, escritas] = (L.a_cambia ?? "|||").split("|");
  esperar("A · una llamada más cambia SU fila en el lugar y no toca la otra",
    cambio === "true" && quieta === "true" && memoria.includes("zz_vigia_prueba:funcion:authenticated:3") && memoria.includes("zz_vigia_quieta:funcion:authenticated:1") && escritas === "true", L.a_cambia);
  esperar("A · …y la foto de esa hora trae solo esa llamada (la resta sigue siendo exacta)", L.a_foto === "zz_vigia_prueba:authenticated:1", L.a_foto);
  esperar("A · la memoria es lo que pg_stat_statements dice de cada consulta", L.a_exacta === "true:2", L.a_exacta);
}

// ───────────────────────────────── B. Lo que ya existía y la memoria no conocía ─────────────────────────────────
{
  const secuencia = (s) => `${PREPARAR(s)}${FOTO}
${LLAMAR(`zz_vigia_prueba${s}`, 3)}${FOTO}
select 'b_nueva|' || ${ULTIMA(s)};
-- La memoria la olvida (como una consulta que el vigía todavía no medía), y la consulta sigue sumando.
delete from retail.rendimiento_estado where nombre = 'zz_vigia_prueba${s}';
${LLAMAR(`zz_vigia_prueba${s}`, 2)}${FOTO}
select 'b_primera|' || ${ULTIMA(s)} || '|' || ${MEMORIA(s)};
${LLAMAR(`zz_vigia_prueba${s}`, 1)}${FOTO}
select 'b_siguiente|' || ${ULTIMA(s)};`;
  const s = sufijo();
  const r = correr(`${secuencia(s)}`);
  const L = r.lineas;
  esperar("B · una consulta de verdad nueva (empezó a contar después de la foto anterior) se cuenta entera, como siempre", r.ok && L.b_nueva === "zz_vigia_prueba:authenticated:3", r.ok ? L.b_nueva : r.error);
  esperar("B · una que ya existía y la memoria no conocía NO deja fila esa primera vez: solo entra a la memoria, con todo lo que lleva",
    L.b_primera === "nada|zz_vigia_prueba:funcion:authenticated:5:5", L.b_primera);
  esperar("B · …y desde la foto siguiente se resta como cualquiera", L.b_siguiente === "zz_vigia_prueba:authenticated:1", L.b_siguiente);
  const s2 = sufijo();
  const antes = correr(`${PEGAR(DE_ANTES)}${secuencia(s2)}`);
  esperar("B · CONTROL: con la función de antes, esa primera foto le cargaba a una hora todo lo acumulado (5 llamadas, no 2)",
    antes.ok && (antes.lineas.b_primera ?? "").startsWith("zz_vigia_prueba:authenticated:5|"), antes.ok ? antes.lineas.b_primera : antes.error);
}

// ───────────────────────────────── C. El tiempo real ─────────────────────────────────
{
  // Todo como `supabase_admin`: es quien puede crear una función en el esquema `realtime`, y el rol de Supabase que corre el tiempo real.
  const s = sufijo();
  const r = correr(`
create function realtime.zz_vigia_rt${s}() returns void language sql as $f$ select $f$;
create function retail.zz_vigia_prueba${s}() returns void language sql as $f$ select $f$;
do $c$ begin perform retail.fn_foto_rendimiento(); end $c$;
select realtime.zz_vigia_rt${s}();
select realtime.zz_vigia_rt${s}();
select retail.zz_vigia_prueba${s}();
do $c$ begin perform retail.fn_foto_rendimiento(); end $c$;
select 'c_foto|' || ${ULTIMA(s)};
select 'c_tipo|' || coalesce((select string_agg(f.tipo, ',') from retail.rendimiento_fotos f where f.nombre = 'realtime_zz_vigia_rt${s}'), 'nada');
select realtime.zz_vigia_rt${s}();
do $c$ begin perform retail.fn_foto_rendimiento(); end $c$;
select 'c_resta|' || ${ULTIMA(s)};
-- El candado del rol: un rol de Supabase solo entra con un nombre de tiempo real.
with c as (select max(id) as id from retail.rendimiento_corridas)
select 'c_candado|' || pg_temp.intento(format($q$insert into retail.rendimiento_fotos (corrida_id, desde, hasta, nombre, tipo, rol, llamadas, ms_total,
  ms_media, filas, bloques_compartidos, bloques_disco) values (%s, now(), now(), 'fn_x', 'funcion', 'supabase_admin', 1, 1, 1, 0, 0, 0)$q$, c.id)) from c;
`, "supabase_admin");
  const L = r.lineas;
  esperar("C · una función de `realtime` llamada de entrada sale como `realtime_<función>` con el rol que la corre, y una de retail llamada por ese rol no cuenta",
    r.ok && L.c_foto === "realtime_zz_vigia_rt:supabase_admin:2" && L.c_tipo === "funcion", r.ok ? L : r.error);
  esperar("C · …y en la foto siguiente se resta como las demás", L.c_resta === "realtime_zz_vigia_rt:supabase_admin:1", L.c_resta);
  esperar("C · un rol de Supabase solo entra con un nombre de tiempo real: `fn_x` de `supabase_admin` se rechaza", /check/.test(L.c_candado ?? ""), L.c_candado);
}

// ───────────────────────────────── D. La retención ─────────────────────────────────
// 40 días de fotos por hora (más lo de hoy hasta esta hora), armadas a mano: `zz_ret_a` cada hora, `zz_ret_b` en las horas pares y
// `zz_ret_c` (otro rol) una vez al día. La hora es la de Lima: cada foto se toma a los 7 minutos y cubre la hora anterior.
const HISTORIA = `
create temp table hoy on commit drop as select (now() at time zone 'America/Lima')::date as dia;
with horas as (
  select k, h, (((select dia from hoy) - k)::timestamp + make_interval(hours => h, mins => 7)) at time zone 'America/Lima' as hecha_en
    from generate_series(1, 40) k, generate_series(0, 23) h),
c as (
  insert into retail.rendimiento_corridas (hecha_en, desde, arranco_de_cero, consultas)
  select hecha_en, hecha_en - interval '1 hour', false, 3 from horas order by hecha_en
  returning id, hecha_en)
insert into retail.rendimiento_fotos (corrida_id, desde, hasta, nombre, tipo, rol, llamadas, ms_total, ms_media, ms_max, filas, bloques_compartidos, bloques_disco)
select c.id, c.hecha_en - interval '1 hour', c.hecha_en, x.nombre, 'funcion', x.rol, x.llamadas, x.ms, round(x.ms / x.llamadas, 3), x.ms_max, x.llamadas * 2, x.llamadas * 30, x.llamadas
  from c
  join horas t on t.hecha_en = c.hecha_en
 cross join lateral (values
   ('zz_ret_a', 'authenticated', 10 + t.h, round((t.h + 1) * 12.345 + t.k, 3), case when t.h % 5 = 0 then round(t.h * 1.5 + t.k, 3) end),
   ('zz_ret_b', 'authenticated', 3 + t.k, round(t.k * 7.001, 3), round(t.k * 0.5, 3)),
   ('zz_ret_c', 'service_role', 1, 250.5, 250.5)
 ) x(nombre, rol, llamadas, ms, ms_max)
 where x.nombre = 'zz_ret_a' or (x.nombre = 'zz_ret_b' and t.h % 2 = 0) or (x.nombre = 'zz_ret_c' and t.h = 12);
`;
// Lo que la retención promete conservar de cada día viejo, por función y rol: las sumas, el récord y el tramo.
const SUMAS_POR_DIA = (desde) => `(select md5(coalesce(string_agg(t::text, ';' order by t::text), '')) from (
    select (f.hasta at time zone 'America/Lima')::date as dia, f.nombre, f.tipo, f.rol, sum(f.llamadas) as llamadas, sum(f.ms_total) as ms, sum(f.filas) as filas,
           sum(f.bloques_compartidos) as bloques, sum(f.bloques_disco) as disco, max(f.ms_max) as record, min(f.desde) as desde, max(f.hasta) as hasta
      from ${desde} f
     where f.nombre like 'zz\\_ret\\_%' and (f.hasta at time zone 'America/Lima')::date < (select dia from hoy) - 30
     group by 1, 2, 3, 4) t)`;
const RECIENTES = `(select md5(coalesce(string_agg(f::text, ';' order by f::text), '')) || ':' || count(*) from retail.rendimiento_fotos f
    where f.nombre like 'zz\\_ret\\_%' and (f.hasta at time zone 'America/Lima')::date >= (select dia from hoy) - 30)`;
const ANTES_DESPUES = (hace, nombre = "'zz_ret_a'", ventana = "interval '7 days'") => `(select coalesce(string_agg(t::text, ';' order by t::text), 'nada')
    from retail.fn_rendimiento_antes_despues(((select dia from hoy) - ${hace})::timestamp at time zone 'America/Lima' + interval '12 hours 30 minutes', ${nombre}, ${ventana}) t
   where t.nombre like 'zz\\_ret\\_%')`;
const VIEJAS = `(select count(*) || ':' || count(distinct f.corrida_id) || ':' || count(distinct (f.hasta at time zone 'America/Lima')::date)
    from retail.rendimiento_fotos f where f.nombre like 'zz\\_ret\\_%' and (f.hasta at time zone 'America/Lima')::date < (select dia from hoy) - 30)`;
{
  const r = correr(`${HISTORIA}
create temp table original on commit drop as select * from retail.rendimiento_fotos where nombre like 'zz\\_ret\\_%';
create temp table antes on commit drop as select ${SUMAS_POR_DIA("retail.rendimiento_fotos")} as sumas, ${RECIENTES} as recientes, ${VIEJAS} as viejas,
  ${ANTES_DESPUES(10)} as pegado_reciente, ${ANTES_DESPUES(12, "null")} as pegado_reciente_todas, ${ANTES_DESPUES(35)} as pegado_viejo;
select 'd_antes|' || (select viejas from antes);
-- De a 3 días por llamada, del más viejo al más nuevo.
${comoServicio}
create temp table primera on commit drop as select retail.fn_rendimiento_compactar(3) as dias;
${comoNadie}
select 'd_de_a_tres|' || (select dias from primera) || '|' ||
       (select count(distinct (c.hecha_en at time zone 'America/Lima')::date) || ':' || min((select dia from hoy) - (c.hecha_en at time zone 'America/Lima')::date)
          from retail.rendimiento_corridas c where c.compactada_en is not null);
-- El resto, de una vez; y otra vez más, que ya no tiene nada que hacer.
${comoServicio}
create temp table resto on commit drop as select retail.fn_rendimiento_compactar(100) as dias;
create temp table e0 on commit drop as select coalesce(sum(n_tup_ins + n_tup_upd + n_tup_del), 0) as n from pg_stat_xact_user_tables where relname in ('rendimiento_fotos', 'rendimiento_corridas');
create temp table otra on commit drop as select retail.fn_rendimiento_compactar(100) as dias;
${comoNadie}
select 'd_resto|' || (select dias from resto) || '|' || (select dias from otra) || '|' ||
       ((select coalesce(sum(n_tup_ins + n_tup_upd + n_tup_del), 0) from pg_stat_xact_user_tables where relname in ('rendimiento_fotos', 'rendimiento_corridas')) - (select n from e0));
select 'd_viejas|' || ${VIEJAS};
select 'd_sumas|' || ((select sumas from antes) = ${SUMAS_POR_DIA("retail.rendimiento_fotos")}) || '|' || ((select sumas from antes) = ${SUMAS_POR_DIA("original")});
select 'd_recientes|' || ((select recientes from antes) = ${RECIENTES}) || '|' || (select recientes from antes);
select 'd_media|' || bool_and(f.ms_media = round(f.ms_total / f.llamadas, 3)) from retail.rendimiento_fotos f
 where f.nombre like 'zz\\_ret\\_%' and (f.hasta at time zone 'America/Lima')::date < (select dia from hoy) - 30;
select 'd_marcadas|' || (select count(*) from retail.rendimiento_corridas c where c.compactada_en is null and (c.hecha_en at time zone 'America/Lima')::date < (select dia from hoy) - 30) || '|' ||
       (select count(*) from retail.rendimiento_corridas c where c.compactada_en is not null and (c.hecha_en at time zone 'America/Lima')::date >= (select dia from hoy) - 30);
-- El antes y el después de un pegado de hace 10 y 12 días (su ventana de 7 días cae dentro de los 30): idéntico.
select 'd_pegado_reciente|' || ((select pegado_reciente from antes) = ${ANTES_DESPUES(10)}) || '|' || ((select pegado_reciente_todas from antes) = ${ANTES_DESPUES(12, "null")}) || '|' ||
       ((select pegado_reciente from antes) <> 'nada');
-- El de un pegado de hace 35 días: el día del pegado ya es una sola fila que cruza el momento del pegado, y queda fuera de los dos lados.
-- Las cifras son las de los días enteros de cada lado (los de la ventana de 7 días que no son el del pegado), sacadas del detalle original.
select 'd_pegado_viejo|' || ((select pegado_viejo from antes) <> ${ANTES_DESPUES(35)}) || '|' ||
       (select (t.antes_llamadas, t.despues_llamadas)::text from retail.fn_rendimiento_antes_despues(((select dia from hoy) - 35)::timestamp at time zone 'America/Lima' + interval '12 hours 30 minutes', 'zz_ret_a') t) || '|' ||
       (select (sum(o.llamadas) filter (where (o.hasta at time zone 'America/Lima')::date between (select dia from hoy) - 41 and (select dia from hoy) - 36),
                sum(o.llamadas) filter (where (o.hasta at time zone 'America/Lima')::date between (select dia from hoy) - 34 and (select dia from hoy) - 28
                                          and o.hasta <= ((select dia from hoy) - 35)::timestamp at time zone 'America/Lima' + interval '12 hours 30 minutes' + interval '7 days'))::text
          from original o where o.nombre = 'zz_ret_a');
-- La foto de cada hora es quien compacta: con historia vieja sin compactar, lo dice en su respuesta.
update retail.rendimiento_corridas set compactada_en = null where compactada_en is not null and (hecha_en at time zone 'America/Lima')::date < (select dia from hoy) - 36;
${comoServicio}
select 'd_la_foto|' || (retail.fn_foto_rendimiento() ->> 'compactados') || '|' || (retail.fn_foto_rendimiento() ->> 'compactados');
${comoNadie}
`);
  const L = r.lineas;
  // Antes: 10 días viejos × (24 de zz_ret_a + 12 de zz_ret_b + 1 de zz_ret_c) = 370 filas, en 240 corridas.
  esperar("D · la historia de prueba tiene 10 días de más de 30, por hora (370 filas en 240 fotos)", r.ok && L.d_antes === "370:240:10", r.ok ? L.d_antes : r.error);
  esperar("D · compacta de a 3 días por llamada, empezando por los más viejos (los de hace 40, 39 y 38)", L.d_de_a_tres === "3|3:38", L.d_de_a_tres);
  esperar("D · …el resto en otra llamada (7 días), y volver a compactar no hace nada ni escribe nada", L.d_resto === "7|0|0", L.d_resto);
  esperar("D · de los días de más de 30 queda UNA fila por día por función y rol (3 por día: 30 filas, colgadas de una corrida por día)", L.d_viejas === "30:10:10", L.d_viejas);
  esperar("D · …con las mismas sumas (llamadas, ms, filas, bloques), el mismo récord y el mismo tramo que el detalle que había", L.d_sumas === "true|true", L.d_sumas);
  esperar("D · …y la media del día sale de esas sumas", L.d_media === "true", L.d_media);
  esperar("D · lo de los últimos 30 días no cambia ni una fila", (L.d_recientes ?? "").startsWith("true|") && Number((L.d_recientes ?? ":0").split(":")[1]) > 1000, L.d_recientes);
  esperar("D · las corridas de los días compactados quedan marcadas, y ninguna de los últimos 30 días", L.d_marcadas === "0|0", L.d_marcadas);
  esperar("D · el antes y el después de un pegado reciente (su ventana dentro de los 30 días) da exactamente lo mismo, de una función y de todas",
    L.d_pegado_reciente === "true|true|true", L.d_pegado_reciente);
  const [cambia, conCompactado, esperado] = (L.d_pegado_viejo ?? "||").split("|");
  esperar("D · el de un pegado de hace 35 días pierde justo el día del pegado: quedan los días enteros de cada lado, con sus sumas exactas",
    cambia === "true" && conCompactado === esperado && /^\(\d+,\d+\)$/.test(conCompactado), L.d_pegado_viejo);
  esperar("D · la foto de cada hora es quien compacta, de a 3 días: con 4 días pendientes, dos fotos seguidas compactan 3 y 1", L.d_la_foto === "3|1", L.d_la_foto);

  // CONTROL: una compactación que borra el detalle sin sumarlo (se queda con la última foto del día) tiene que cambiar las sumas.
  const control = correr(`${HISTORIA}
create temp table antes on commit drop as select ${SUMAS_POR_DIA("retail.rendimiento_fotos")} as sumas;
create or replace function retail.fn_rendimiento_compactar(p_dias integer default 3) returns integer language plpgsql security definer
set search_path = retail, public, extensions as $f$
begin
  delete from retail.rendimiento_fotos f using retail.rendimiento_corridas c
   where c.id = f.corrida_id and (c.hecha_en at time zone 'America/Lima')::date < (now() at time zone 'America/Lima')::date - 30
     and c.id <> (select max(x.id) from retail.rendimiento_corridas x where (x.hecha_en at time zone 'America/Lima')::date = (c.hecha_en at time zone 'America/Lima')::date);
  return 1;
end $f$;
select count(*) as _c from (select retail.fn_rendimiento_compactar(100)) x \\gset
select 'd_control|' || ((select sumas from antes) = ${SUMAS_POR_DIA("retail.rendimiento_fotos")});
`);
  esperar("D · CONTROL: una compactación que borra el detalle sin sumarlo deja otras sumas: la comparación la marca",
    control.ok && control.lineas.d_control === "false", control.ok ? control.lineas.d_control : control.error);
}

// ───────────────────────────────── E. Quién, y como la llama el cron ─────────────────────────────────
{
  const r = correr(`
${comoCuenta(MICAELA)}
select 'e_colaboradora|' || pg_temp.intento('select retail.fn_rendimiento_compactar(1)');
${comoNadie}${comoCuenta(FELIPE)}
select 'e_admin|' || pg_temp.intento('select retail.fn_rendimiento_compactar(1)');
${comoNadie}set local role anon;
select 'e_anon|' || pg_temp.intento('select retail.fn_rendimiento_compactar(1)');
${comoNadie}${comoServicio}
select 'e_servicio|' || pg_temp.intento('select retail.fn_rendimiento_compactar(1)');
${comoNadie}
select 'e_definicion|' || string_agg(p.proname || ':' || p.prosecdef || ':' || coalesce(array_to_string(p.proconfig, ','), ''), ';' order by p.proname)
  from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname in ('fn_foto_rendimiento', 'fn_rendimiento_compactar');
`);
  const L = r.lineas;
  esperar("E · la retención es del trabajo programado: ni una colaboradora, ni el Admin, ni sin sesión; la llave de servicio sí",
    r.ok && [L.e_colaboradora, L.e_admin, L.e_anon].every((m) => /permission denied/.test(m ?? "")) && L.e_servicio === "ok", r.ok ? L : r.error);
  esperar("E · las dos son `security definer` con su `search_path`, y la foto lleva su memoria de trabajo (32 MB) para no leer a disco",
    L.e_definicion === "fn_foto_rendimiento:true:search_path=retail, public, extensions,work_mem=32MB;fn_rendimiento_compactar:true:search_path=retail, public, extensions", L.e_definicion);

  // Como el cron: por PostgREST, cuyas sesiones cargan `safeupdate` (rechaza un DELETE o UPDATE sin WHERE). Solo `supabase_admin` puede
  // cargar la librería. Con historia vieja: la foto compacta, cambia su memoria y no tropieza con ninguna sentencia sin `where`.
  const s = sufijo();
  const cron = correr(`load 'safeupdate';
${HISTORIA}
${PREPARAR(s)}
${comoServicio}
select 'e_foto1|' || (f ->> 'ok') || '|' || (f ->> 'compactados') from (select retail.fn_foto_rendimiento() f) x;
${comoNadie}${LLAMAR(`zz_vigia_prueba${s}`, 2)}${comoServicio}
select 'e_foto2|' || (f ->> 'ok') || '|' || (f ->> 'compactados') || '|' || ((f ->> 'memoria')::integer >= 1) from (select retail.fn_foto_rendimiento() f) x;
select 'e_control|' || pg_temp.intento('delete from retail.rendimiento_estado');
`, "supabase_admin");
  esperar("E · con `safeupdate` cargado (como el cron por PostgREST), la foto que compacta y cambia su memoria sale bien, dos veces seguidas",
    cron.ok && cron.lineas.e_foto1 === "true|3" && cron.lineas.e_foto2 === "true|3|true", cron.ok ? cron.lineas : cron.error);
  esperar("E · CONTROL: en esa misma sesión, un DELETE sin WHERE sí se rechaza (la librería está cargada de verdad)",
    /DELETE requires a WHERE clause/.test(cron.lineas.e_control ?? ""), cron.lineas.e_control);
}

console.log(fallos ? `\n${fallos} de ${casos} caso(s) fallaron` : `\nTodo en verde (${casos} casos)`);
process.exit(fallos ? 1 : 0);
