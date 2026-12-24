#!/usr/bin/env node
/**
 * El pulso de la pestaña (`20261223014000_pulso.sql`, ADR-0758) contra el Postgres local.
 *
 * QUÉ PRUEBA. `retail.fn_pulso(tienda, señales, caja)` responde en una petición lo que el navegador preguntaba en siete: la versión
 * del catálogo, la llave de campañas, los tickets del piso, si hay una boleta o una tanda de etiquetas que tomar, una huella de quién
 * está de turno y el sello de la caja. Si una señal dijera «nada cambió» cuando sí cambió, una caja dejaría de imprimir una boleta, o
 * el combo «Responsable» seguiría mostrando en pausa a quien ya volvió. Y si diera algo a quien no puede verlo, sería una puerta de
 * más. Por eso:
 *   1. FORMA: una sola versión, estable, con su `search_path`; la llama `authenticated` y nadie más; devuelve solo las señales pedidas
 *      e ignora la que no conoce.
 *   2. SOLO LEE: corre con la transacción en solo lectura, con sus siete señales, y no toma ningún bloqueo que no sea de lectura. Y no se
 *      cuelga: con una tabla tomada por otra sesión, esa señal calla en medio segundo y las demás responden.
 *   3. CADA SEÑAL SE PROTEGE COMO LA FUNCIÓN QUE REEMPLAZA: para cada cuenta (el líder, una integrante en su tienda, la misma sin el
 *      módulo Vender, una terminal de ventas, una cuenta con sesión que no es del equipo) y cada sede (su tienda, otra tienda, el
 *      taller), la señal viene en `null` si y solo si la función de siempre rechaza; y cuando no rechaza, dice lo mismo.
 *   4. LAS COLAS: en cada escenario (pendiente, tomada hace un minuto, tomada hace tres, cinco intentos, fuera de la ventana, venta
 *      anulada, otra sede, impresa, varias a la vez), «hay» es exactamente «`tomar_impresion` / `tomar_etiquetas` tomaría una ahora», y
 *      «pendientes» la cuenta que ellas devuelven.
 *   5. EL TURNO (propiedad): en cada escenario (una marca, una marca anulada, una jornada, un nombre, una baja, un cambio de sede, un
 *      acceso nuevo, la primera marca de quien todavía no tiene acceso, hecha en otra tienda, una cuenta de servicio que pasa a ser una
 *      persona), si la lista de `fn_asesoras_de_turno` cambia, la señal cambia. Y sin cambios, o con una marca en otra tienda, de ayer o
 *      de alguien a quien Dynamic no va a traer, no cambia. Mientras haya alguien por traer la señal calla (`null`), también si el alta
 *      falla: la pantalla le pregunta a la función en cada vuelta, como siempre. Si a la huella le falta una tabla o una columna de las
 *      que lee, calla igual y las demás señales siguen.
 *   6. LAS FUNCIONES QUE EL PULSO COPIA NO CAMBIARON: el pulso repite la condición de `tomar_impresion`, `tomar_etiquetas`,
 *      `fn_exigir_tickets_de_sede` y `fn_tickets_compartidos`, y lee lo mismo que `fn_asesoras_de_turno` y
 *      `fn_sincronizar_personas_de_dynamic`. Su huella (md5) está anotada aquí Y dentro de la base (`fn_pulso_funciones_cambiadas`): si
 *      una migración las cambia, la señal que la copia CALLA (viene en `null` y la pantalla le pregunta a la función), y esto sale en
 *      rojo hasta que alguien compare de nuevo y vuelva a crear `fn_pulso` con la huella nueva.
 *   7. La migración se puede pegar dos veces, y sin la llave de campañas (20261223013000) aborta diciéndolo. EL CANDADO DE COBERTURA: si
 *      en esa base a una tabla de las que alimentan los dos contadores le falta su disparador, está apagado o solo mira las altas, o si
 *      un contador perdió su fila, aborta nombrándola y no aplica nada. Y pega igual con doce tablas que suben la versión del catálogo
 *      (producción hoy) que con diecinueve (después de los vocabularios, 20261223035000), en cualquiera de los dos órdenes.
 *   8. CONTROLES (mutantes): un pulso que no pregunta por el módulo, que no pregunta por la sede, que olvida los dos minutos, la venta
 *      anulada o la ventana de 24 horas; una huella de turno sin las marcas, sin las jornadas, sin las personas, sin los accesos, que no
 *      calla con alguien por traer o que olvida la cuenta de servicio; y una migración sin el candado de cobertura. Cada uno tiene que
 *      salir en rojo en su caso.
 *
 * CÓMO. Todo en transacciones que terminan en ROLLBACK, sobre un mundo propio que se arma adentro (una sede de Dynamic y una tienda de
 * prueba, cuatro personas, una caja, una terminal): no depende de qué ventas ni qué marcas traiga la base. Las funciones de siempre
 * que escriben (`tomar_impresion`, `tomar_etiquetas`, `fn_asesoras_de_turno`) se llaman dentro de un bloque que deshace lo que
 * escribieron (`pg_temp.sin_rastro`). Las fechas son relativas a hoy.
 *
 * `public.personas`, `marcajes` y `jornadas` son de Dynamic. En el Postgres local son un remedo (ADR-0033) que no trae las dos últimas
 * ni la columna `cuenta_de_servicio`, que `fn_sincronizar_personas_de_dynamic` lee: la prueba las crea dentro de su transacción, para
 * que traer a una persona nueva funcione aquí como en producción.
 *
 * DA POR SENTADO: `Tienda Trujillo`, `Tienda Lima` y un taller; Felipe (líder) y Micaela (integrante) del seed; los roles
 * `integrante` y `terminal_ventas`.
 *
 * USO
 *   node scripts/pruebas/pulso.mjs                    → contra la base `postgres` del stack local
 *   node scripts/pruebas/pulso.mjs --base cayla_x     → contra otra base del mismo contenedor
 *   … --contenedor supabase_db_<mi-pila>
 *   … --medir   → no prueba: mide el pulso y lo que reemplaza (ms de 200 repeticiones y bloques), como una integrante de Trujillo
 */

import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";

const arg = (nombre) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : null;
};
const CONTENEDOR = arg("--contenedor") ?? "supabase_db_cayla-retail";
const BASE = arg("--base") ?? "postgres";
const MEDIR = process.argv.includes("--medir");
const MIGRACION = "supabase/migrations/20261223014000_pulso.sql";
const MIGRACION_LLAVE = "supabase/migrations/20261223013000_campanas_firma_barata.sql";
const MIGRACION_VOCABULARIOS = "supabase/migrations/20261223035000_vocabularios_suben_la_version_del_catalogo.sql";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder del seed
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante de Tienda Trujillo (seed)
const TERMINAL = "99999999-9999-4999-8999-000000000001"; // la cuenta de una terminal de ventas, creada aquí
const NADIE = "99999999-9999-4999-8999-0000000000ff"; // una cuenta con sesión que no es del equipo
const TODAS = ["catalogo", "campanas", "tickets", "impresiones", "etiquetas", "turno", "caja"];
const SENALES = `array[${TODAS.map((s) => `'${s}'`).join(", ")}]`;

// Las funciones cuya condición el pulso repite o cuyas lecturas resume. Si una cambia, hay que mirar el pulso: comparar de nuevo (los
// casos de abajo), anotar aquí su huella nueva y volver a crear `fn_pulso` con ella (mientras tanto, esa señal calla).
const HUELLAS = {
  "tomar_impresion(uuid,text)": "89959c62ae3b139c0d434fe886fbfebe",
  "tomar_etiquetas(uuid,text)": "7ab8f18f25c23cd796842a4802cfc478",
  "fn_exigir_tickets_de_sede(uuid)": "ecc6f9f000d640a3d1e82a95e4fcd4b5",
  "fn_tickets_compartidos(uuid)": "34a37aa9302f2d4bd3c4d21370f7d45d",
  "fn_asesoras_de_turno(uuid)": "6f7a0e98c050a17a24b3ae95b286f9a2",
  "fn_sincronizar_personas_de_dynamic()": "73de582f31fff34ea39d102afdeb8c65",
};

// Ninguna sentencia de la prueba pasa de 2 minutos: una consulta que se cuelga no deja tomada la base que comparten las demás pruebas.
const TOPE = "set statement_timeout = '120s';\n";

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: TOPE + sql, encoding: "utf8", maxBuffer: 128 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
}
// No lanza: un caso que DEBE fallar no es un error del script, es lo que se está probando.
function correr(sql) {
  try {
    return { ok: true, salida: psql(sql).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}
/** Las líneas que la prueba marcó con «@@»: `{ marca: resto }`. */
function marcas(r) {
  const m = new Map();
  if (!r.ok) return m;
  for (const l of r.salida.split("\n")) {
    if (!l.startsWith("@@")) continue;
    const i = l.indexOf("|");
    m.set(l.slice(2, i), l.slice(i + 1));
  }
  return m;
}

let total = 0;
let fallos = 0;
function esperar(nombre, ok, detalle) {
  total++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (detalle) console.log(`    ${String(detalle).trim().split("\n").slice(0, 12).join("\n    ")}`);
  }
}

if (!correr("select 1;").ok) {
  console.error(`No hay Postgres local en el contenedor ${CONTENEDOR} (base ${BASE}). Levántalo con: npx supabase start`);
  process.exit(2);
}

const TEXTO = readFileSync(MIGRACION, "utf8");
const TEXTO_LLAVE = readFileSync(MIGRACION_LLAVE, "utf8");
const TEXTO_VOCABULARIOS = readFileSync(MIGRACION_VOCABULARIOS, "utf8");
const estado = correr("select (to_regprocedure('retail.fn_campanas_llave()') is not null)::text || '|' || (to_regprocedure('retail.fn_pulso(uuid,text[],uuid)') is not null)::text;");
const [HAY_LLAVE, HAY_PULSO] = estado.ok ? estado.salida.split("|").map((x) => x === "true") : [false, false];
// En una base que todavía no tiene las migraciones, cada transacción las trae consigo (y se van con su ROLLBACK).
const MIGRAR = `${HAY_LLAVE ? "" : TEXTO_LLAVE}\n${HAY_PULSO ? "" : TEXTO}`;

/** La migración con un cambio a propósito: `de` tiene que estar exactamente `veces` en su texto (si no, el control ya no dice nada). */
function mutante(de, a, veces = 1) {
  const cuantas = TEXTO.split(de).length - 1;
  if (cuantas !== veces) throw new Error(`El mutante ya no calza con la migración: «${de.slice(0, 70)}…» aparece ${cuantas} veces, se esperaban ${veces}.`);
  return TEXTO.split(de).join(a);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// El mundo de la prueba. Todo dentro de la transacción.
const PRELUDIO = `
begin;
${MIGRAR}
set local search_path = retail, public, extensions;
set local lock_timeout = '10s';
-- Las tablas de asistencia de Dynamic, que el Postgres local no trae (el mismo remedo de las demás pruebas). Solo si faltan: en una
-- copia de la base que ya las tiene, esta cuenta puede no tener permiso de crear en \`public\`, y no hace falta.
do $f$
begin
  if to_regclass('public.marcajes') is null then
    create table public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz, fecha_jornada date, anulada_at timestamptz);
  end if;
  if to_regclass('public.jornadas') is null then
    create table public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
  end if;
end
$f$;
-- La columna de Dynamic que leen \`fn_sincronizar_personas_de_dynamic\` y la huella de turno, y que el remedo local no trae.
alter table public.personas add column if not exists cuenta_de_servicio boolean not null default false;
-- Corre una consulta que devuelve un jsonb y DESHACE lo que haya escrito: así se le puede preguntar a una función que toma un trabajo
-- (o que trae personas de Dynamic) sin que la pregunta cambie nada. Dice si rechazó, y con qué.
create function pg_temp.sin_rastro(p_sql text) returns jsonb language plpgsql as $f$
declare v jsonb; v_estado text; v_msg text; v_hint text;
begin
  begin
    execute p_sql into v;
    raise exception using errcode = 'ZZ001', message = coalesce(v::text, 'null');
  exception
    when sqlstate 'ZZ001' then
      get stacked diagnostics v_msg = message_text;
      return jsonb_build_object('ok', true, 'res', v_msg::jsonb);
    when others then
      get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
      return jsonb_build_object('ok', false, 'estado', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
  end;
end;
$f$;
-- Lo que dice el pulso y lo que dicen las funciones de siempre, para la cuenta que pregunta. Una sola fila, para comparar en la prueba.
create function pg_temp.comparar(p_sede uuid, p_caja uuid) returns jsonb language plpgsql as $f$
declare
  v_pulso jsonb := retail.fn_pulso(p_sede, ${SENALES}, p_caja);
begin
  return jsonb_build_object(
    'pulso', v_pulso,
    'version', pg_temp.sin_rastro('select to_jsonb(retail.fn_catalogo_version())'),
    'firma', pg_temp.sin_rastro(format('select to_jsonb(retail.campanas_firma(%L))', p_sede)),
    'tickets', pg_temp.sin_rastro(format('select retail.fn_tickets_compartidos(%L)', p_sede)),
    'impresiones', pg_temp.sin_rastro(format('select to_jsonb(t) from retail.tomar_impresion(%L, %L) t', p_sede, 'la prueba del pulso')),
    'etiquetas', pg_temp.sin_rastro(format('select jsonb_build_object(''impresion_id'', t.impresion_id, ''pendientes'', t.pendientes) from retail.tomar_etiquetas(%L, %L) t', p_sede, 'la prueba del pulso')),
    'turno', pg_temp.sin_rastro(format('select coalesce(jsonb_agg(to_jsonb(t) order by t.persona_id), ''[]''::jsonb) from retail.fn_asesoras_de_turno(%L) t', p_sede)),
    'caja', pg_temp.sin_rastro(format('select to_jsonb(retail.fn_sello_caja(%L))', p_caja)));
end;
$f$;
select set_config('request.jwt.claim.sub', '${FELIPE}', true) as _s \\gset
select set_config('request.jwt.claims', '{"sub":"${FELIPE}","role":"authenticated"}', true) as _c \\gset
select id as tru, sede_dynamic_id as sede_tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as taller from retail.ubicaciones where tipo = 'taller' order by nombre limit 1 \\gset
select id as felipe_p from public.personas where auth_user_id = '${FELIPE}' \\gset
select id as micaela_p from public.personas where auth_user_id = '${MICAELA}' \\gset
select (now() at time zone 'America/Lima')::date as hoy \\gset
-- Una sede de Dynamic y su tienda, solo de la prueba; y una tienda sin sede de Dynamic.
insert into public.sedes (codigo, nombre) values ('ZZP', 'ZZ Sede del pulso') returning id as sede_zz \\gset
insert into retail.ubicaciones (nombre, tipo, sede_dynamic_id) values ('ZZ Tienda del pulso', 'tienda', :'sede_zz') returning id as zz \\gset
insert into retail.ubicaciones (nombre, tipo) values ('ZZ Tienda sin sede', 'tienda') returning id as zz_sin \\gset
insert into retail.cajas (ubicacion_id, monto_apertura, abierta_por, es_prueba) values (:'zz', 0, :'felipe_p', true) returning id as caja \\gset
insert into auth.users (id, aud, role, email) values ('${TERMINAL}', 'authenticated', 'authenticated', 'terminal-del-pulso@prueba.local');
insert into retail.terminales (ubicacion_id, nombre, rol_id, auth_user_id)
  values (:'zz', 'ZZ Terminal del pulso', retail.fn_rol_por_clave('terminal_ventas'), '${TERMINAL}');
`;

/** Pasa a preguntar como esa cuenta, por la puerta de la API (rol `authenticated`). */
const como = (auth) => `reset role;
select set_config('request.jwt.claim.sub', '${auth}', true) as _s \\gset
select set_config('request.jwt.claims', '{"sub":"${auth}","role":"authenticated"}', true) as _c \\gset
select set_config('request.headers', '{}', true) as _h \\gset
set local role authenticated;
`;
const COMO_POSTGRES = "reset role;\n";
/** Deja el rol `integrante` con esos módulos y nada más (se va con el ROLLBACK). */
const soloModulos = (modulos) =>
  `${COMO_POSTGRES}delete from retail.rol_modulos where rol_id = retail.fn_rol_por_clave('integrante');\n` +
  (modulos.length ? `insert into retail.rol_modulos (rol_id, modulo) select retail.fn_rol_por_clave('integrante'), unnest(array[${modulos.map((m) => `'${m}'`).join(", ")}]);\n` : "");
const MICAELA_EN_ZZ = `${COMO_POSTGRES}update retail.colaboradores set ubicacion_asignada_id = :'zz' where persona_id = :'micaela_p';\n`;
const foto = (marca, sede = ":'zz'", caja = ":'caja'") => `select '@@${marca}|' || pg_temp.comparar(${sede}, ${caja})::text;\n`;

// ---------------------------------------------------------------------------------------------------------------------------------
// --medir: el pulso y lo que reemplaza, uno por uno, como una integrante de Tienda Trujillo con el módulo Vender.
if (MEDIR) {
  const pulso = (senales, conCaja = false) =>
    `format('select retail.fn_pulso(%L, array[${senales.map((s) => `''${s}''`).join(",")}]${conCaja ? ", %L" : ""})', :'tru'${conCaja ? ", :'caja_tru'" : ""})`;
  const REPETICIONES = 200;
  const CASOS = [
    ["el pulso del marco (catálogo y campañas, cada 10 s)", pulso(["catalogo", "campanas"])],
    ["el pulso de Vender, latido de 5 s (tickets)", pulso(["tickets"])],
    ["el pulso de Vender, latido de 10 s (tickets, catálogo, campañas)", pulso(["tickets", "catalogo", "campanas"])],
    ["el pulso de Vender, latido de 20 s (lo anterior y el turno)", pulso(["tickets", "catalogo", "campanas", "turno"])],
    ["el pulso de la estación de la caja (impresiones)", pulso(["impresiones"])],
    ["el pulso de la estación del almacén (etiquetas)", pulso(["etiquetas"])],
    ["el pulso de Caja (el sello)", pulso(["caja"], true)],
    ["el pulso con las siete señales", pulso(TODAS, true)],
    ["HOY fn_catalogo_version", "'select retail.fn_catalogo_version()'"],
    ["HOY campanas_firma", "format('select retail.campanas_firma(%L)', :'tru')"],
    ["HOY fn_tickets_compartidos", "format('select retail.fn_tickets_compartidos(%L)', :'tru')"],
    ["HOY fn_asesoras_de_turno", "format('select count(*) from retail.fn_asesoras_de_turno(%L)', :'tru')"],
    ["HOY tomar_impresion", "format('select count(*) from retail.tomar_impresion(%L, %L)', :'tru', 'medida')"],
    ["HOY tomar_etiquetas", "format('select count(*) from retail.tomar_etiquetas(%L, %L)', :'tru', 'medida')"],
    ["HOY fn_sello_caja", "format('select retail.fn_sello_caja(%L)', :'caja_tru')"],
    // La pregunta de identidad que paga toda señal de la sede (una vez por latido; antes, una vez por sondeo).
    ["HOY la identidad: fn_puede_operar_ubicacion", "format('select retail.fn_puede_operar_ubicacion(%L)', :'tru')"],
    ["HOY la identidad: fn_ve_modulo, para Vender", "'select retail.fn_ve_modulo(''vender'')'"],
    // Las tres listas que Vender bajaba en cada vuelta de 10 s y que, con la llave del pulso, baja solo cuando algo cambió.
    ["HOY fn_precios_en_sede (la lista entera)", "format('select count(*) from retail.fn_precios_en_sede(%L)', :'tru')"],
    ["HOY ofertas_de_grupo_vigentes (la lista entera)", "format('select count(*) from retail.ofertas_de_grupo_vigentes(%L)', :'tru')"],
    ["HOY ofertas_de_monto_vigentes (la lista entera)", "format('select count(*) from retail.ofertas_de_monto_vigentes(%L)', :'tru')"],
  ];
  const r = correr(`
begin;
${MIGRAR}
set local search_path = retail, public, extensions;
alter table public.personas add column if not exists cuenta_de_servicio boolean not null default false;
create function pg_temp.medir(p_sql text, p_n integer default ${REPETICIONES}) returns text language plpgsql as $f$
declare t0 timestamptz; v double precision[] := '{}';
begin
  for i in 1..p_n loop
    t0 := clock_timestamp();
    execute p_sql;
    v := v || (extract(epoch from clock_timestamp() - t0) * 1000)::double precision;
  end loop;
  return (select round(min(x)::numeric, 3) || '|' || round((percentile_cont(0.5) within group (order by x))::numeric, 3) || '|' ||
                 round((percentile_cont(0.9) within group (order by x))::numeric, 3) from unnest(v) x);
end $f$;
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as caja_tru from retail.cajas where ubicacion_id = :'tru' order by abierta_en desc limit 1 \\gset
\\if :{?caja_tru}
\\else
insert into retail.cajas (ubicacion_id, monto_apertura, es_prueba) values (:'tru', 0, true) returning id as caja_tru \\gset
\\endif
insert into retail.rol_modulos (rol_id, modulo)
  select retail.fn_rol_por_clave('integrante'), 'vender'
   where not exists (select 1 from retail.rol_modulos where rol_id = retail.fn_rol_por_clave('integrante') and modulo = 'vender');
select '@@mundo|' || (select count(*) from retail.ventas where ubicacion_id = :'tru') || ' ventas, ' ||
       (select count(*) from retail.impresiones where ubicacion_id = :'tru') || ' impresiones y ' ||
       (select count(*) from public.marcajes m join retail.ubicaciones u on u.sede_dynamic_id = m.sede_id where u.id = :'tru') || ' marcas en Trujillo';
${como(MICAELA)}
${CASOS.map(([nombre, sql]) => `select '@@${nombre}|' || pg_temp.medir(${sql});\nselect ${sql} as consulta \\gset\nexplain (analyze, buffers, costs off, timing off) :consulta;`).join("\n")}
rollback;`);
  if (!r.ok) {
    console.error(r.mensaje);
    process.exit(1);
  }
  // Cada caso deja su línea «@@nombre|mín|mediana|p90» y, después, el plan con sus bloques.
  const lineas = r.salida.split("\n");
  console.log(`--medir (base ${BASE}; ${marcas(r).get("mundo")}; ${REPETICIONES} repeticiones por caso, como una integrante con el módulo Vender)`);
  console.log(`  ${"".padEnd(66)} ${"mín".padStart(8)} ${"mediana".padStart(9)} ${"p90".padStart(8)} ${"bloques".padStart(8)}`);
  for (let i = 0; i < lineas.length; i++) {
    if (!lineas[i].startsWith("@@") || lineas[i].startsWith("@@mundo")) continue;
    const [nombre, min, mediana, p90] = lineas[i].slice(2).split("|");
    let bloques = 0;
    for (let j = i + 1; j < lineas.length && !lineas[j].startsWith("@@"); j++) {
      const m = lineas[j].match(/^\s*Buffers: shared(?: hit=(\d+))?(?: read=(\d+))?/);
      if (m) {
        bloques = Number(m[1] ?? 0) + Number(m[2] ?? 0);
        break;
      }
    }
    console.log(`  ${nombre.padEnd(66)} ${`${min} ms`.padStart(8)} ${`${mediana} ms`.padStart(9)} ${`${p90} ms`.padStart(8)} ${String(bloques).padStart(8)}`);
  }
  process.exit(0);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 1. Forma y permisos de la función.
{
  const r = correr(`${PRELUDIO}
select '@@forma|' || concat_ws('|',
  (select count(*) from pg_proc where pronamespace = 'retail'::regnamespace and proname = 'fn_pulso'),
  p.prosecdef, p.provolatile, coalesce(array_to_string(p.proconfig, ','), ''),
  has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute'),
  exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE'),
  pg_get_function_result(p.oid))
  from pg_proc p where p.oid = 'retail.fn_pulso(uuid,text[],uuid)'::regprocedure;
${como(FELIPE)}
select '@@vacio|' || retail.fn_pulso(:'zz', null)::text || '|' || retail.fn_pulso(:'zz', '{}')::text;
select '@@pedidas|' || (select string_agg(k, ',' order by k) from jsonb_object_keys(retail.fn_pulso(:'zz', array['catalogo', 'tickets', 'algo_que_no_existe'])) k);
select '@@todas|' || (select string_agg(k, ',' order by k) from jsonb_object_keys(retail.fn_pulso(:'zz', ${SENALES}, :'caja')) k);
select '@@sin_caja|' || coalesce(retail.fn_pulso(:'zz', array['caja']) ->> 'caja', 'NULL') || '|' || coalesce(retail.fn_pulso(:'zz', array['caja'], gen_random_uuid()) ->> 'caja', 'NULL');
select '@@sin_sede|' || retail.fn_pulso(null, ${SENALES}, :'caja')::text;
rollback;`);
  const m = marcas(r);
  esperar(
    "fn_pulso tiene una sola versión, es estable y security definer con su search_path, no espera un candado más de medio segundo, y devuelve jsonb",
    m.get("forma")?.startsWith("1|t|s|search_path=retail, public, extensions,lock_timeout=500ms|") && m.get("forma")?.endsWith("|jsonb"),
    r.ok ? m.get("forma") : r.mensaje,
  );
  esperar("la llama una cuenta con sesión (authenticated), y ni anon ni cualquiera (public)", m.get("forma")?.split("|").slice(4, 7).join("|") === "f|t|f", m.get("forma"));
  esperar("sin señales pedidas (lista vacía o nula) devuelve un objeto vacío", m.get("vacio") === "{}|{}", m.get("vacio"));
  esperar("devuelve solo las señales pedidas, y la que no conoce no viene (una web más nueva sigue funcionando)", m.get("pedidas") === "catalogo,tickets", m.get("pedidas"));
  esperar("con las siete señales pedidas, vienen las siete", m.get("todas") === [...TODAS].sort().join(","), m.get("todas"));
  esperar("el sello sin caja, o de una caja que no existe, viene en null", m.get("sin_caja") === "NULL|NULL", m.get("sin_caja"));
  {
    let v = null;
    try {
      v = JSON.parse(m.get("sin_sede") ?? "null");
    } catch {
      v = null;
    }
    esperar(
      "sin tienda, lo de la sede viene en null (tickets, impresiones, etiquetas, turno) y lo de toda la base sigue viniendo",
      v !== null && v.tickets === null && v.impresiones === null && v.etiquetas === null && v.turno === null && typeof v.catalogo === "number" && typeof v.campanas === "string",
      m.get("sin_sede") ?? r.mensaje,
    );
  }

  const anon = correr(`${PRELUDIO}set local role anon;\nselect retail.fn_pulso(:'zz', array['catalogo']);\nrollback;`);
  esperar("sin sesión (anon) no se puede pedir el pulso", !anon.ok && /permission denied/i.test(anon.mensaje), anon.ok ? anon.salida : anon.mensaje);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 2. Solo lee: con la transacción en solo lectura responde sus siete señales, y no suma ningún bloqueo que no sea de lectura.
{
  const BLOQUEOS = "(select count(*) from pg_locks where pid = pg_backend_pid() and locktype = 'relation' and mode <> 'AccessShareLock')";
  const r = correr(`${PRELUDIO}
insert into retail.ventas (ubicacion_id, es_prueba) values (:'zz', true) returning id as v1 \\gset
insert into retail.impresiones (venta_id, ubicacion_id) values (:'v1', :'zz');
insert into retail.impresiones_etiquetas (ubicacion_id, token_cliente, total) values (:'zz', gen_random_uuid(), 3);
set local transaction_read_only = on;
select ${BLOQUEOS} as antes \\gset
${como(FELIPE)}
select retail.fn_pulso(:'zz', ${SENALES}, :'caja')::text as p \\gset
${COMO_POSTGRES}
select '@@lectura|' || :'p';
select '@@bloqueos|' || :'antes' || '|' || ${BLOQUEOS};
rollback;`);
  const m = marcas(r);
  let p = null;
  try {
    p = JSON.parse(m.get("lectura") ?? "null");
  } catch {
    p = null;
  }
  esperar(
    "en una transacción de solo lectura responde las siete señales, ninguna en null (no escribe: ni toma la boleta que hay)",
    p !== null && TODAS.every((s) => p[s] !== null && p[s] !== undefined) && p.impresiones.hay === true && p.etiquetas.hay === true,
    r.ok ? m.get("lectura") : r.mensaje,
  );
  const [antes, despues] = (m.get("bloqueos") ?? "?|??").split("|");
  esperar("no toma ningún bloqueo que no sea de lectura (ni «for update» ni escritura): no puede trabar una venta", antes === despues, m.get("bloqueos") ?? r.mensaje);
}

// Una señal trabada no atrasa a las demás. Otra sesión (de verdad: otra conexión) toma la cola de etiquetas por tres segundos, como lo haría
// una migración a medio pegar; se elige esa tabla porque ninguna venta la toca. Termina en ROLLBACK, como todo.
/** El pulso de la tienda de prueba mientras otra sesión tiene tomada la cola de etiquetas: qué respondió y cuánto tardó (ms, en la base). */
async function conLaColaTomada(previo = "") {
  const otra = spawn("docker", ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-f", "-"], { stdio: ["pipe", "pipe", "ignore"] });
  const termino = new Promise((listo) => otra.on("close", listo));
  const tomada = new Promise((listo) => {
    otra.stdout.on("data", (d) => String(d).includes("tomada") && listo(true));
    otra.on("close", () => listo(false));
  });
  otra.stdin.end(`${TOPE}begin;\nset local lock_timeout = '10s';\nlock table retail.impresiones_etiquetas in access exclusive mode;\nselect 'tomada';\nselect pg_sleep(3);\nrollback;\n`);
  if (!(await tomada)) return { r: { ok: false, mensaje: "no se pudo tomar la tabla para la prueba" }, p: null, ms: null };
  const r = correr(`${PRELUDIO}${previo}${como(FELIPE)}
select clock_timestamp() as t0 \\gset
select retail.fn_pulso(:'zz', ${SENALES}, :'caja')::text as p \\gset
select '@@ms|' || round(extract(epoch from clock_timestamp() - :'t0'::timestamptz) * 1000);
select '@@pulso|' || :'p';
rollback;`);
  await termino;
  const m = marcas(r);
  let p = null;
  try {
    p = JSON.parse(m.get("pulso") ?? "null");
  } catch {
    p = null;
  }
  return { r, p, ms: m.has("ms") ? Number(m.get("ms")) : null };
}
{
  const { r, p, ms } = await conLaColaTomada();
  esperar(
    "con la cola de etiquetas tomada por otra sesión, esa señal calla en medio segundo y las otras seis responden",
    p !== null && p.etiquetas === null && TODAS.filter((s) => s !== "etiquetas").every((s) => p[s] !== null && p[s] !== undefined) && ms >= 400 && ms < 1500,
    r.ok ? `${ms} ms: ${JSON.stringify(p)}` : r.mensaje,
  );
  const mudo = await conLaColaTomada(mutante("set lock_timeout = '500ms'  -- una tabla tomada por otra sesión calla su señal, no cuelga el pulso de toda la pestaña\n", ""));
  esperar("CONTROL (un pulso sin su tope de espera): con la misma tabla tomada se queda esperando más de segundo y medio, y el caso lo ve", mudo.r.ok && mudo.ms >= 1500, mudo.r.ok ? `${mudo.ms} ms` : mudo.r.mensaje);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 3. Cada señal se protege como la función que reemplaza: cuenta por cuenta, sede por sede.
const SENAL_Y_FUNCION = [
  ["tickets", "fn_tickets_compartidos"],
  ["impresiones", "tomar_impresion"],
  ["etiquetas", "tomar_etiquetas"],
  ["turno", "fn_asesoras_de_turno"],
  ["caja", "fn_sello_caja"],
];
/** Compara una foto (`pg_temp.comparar`): qué señales del pulso no coinciden con su función de siempre. */
function diferencias(f) {
  const d = [];
  const p = f.pulso;
  if (!f.version.ok || p.catalogo !== f.version.res) d.push(`catalogo: el pulso dice ${p.catalogo} y fn_catalogo_version ${JSON.stringify(f.version)}`);
  if (!f.firma.ok || p.campanas !== f.firma.res) d.push(`campanas: el pulso dice ${p.campanas} y campanas_firma ${JSON.stringify(f.firma)}`);
  for (const [senal, funcion] of SENAL_Y_FUNCION) {
    const deja = f[senal].ok;
    if ((p[senal] !== null) !== deja) {
      d.push(`${senal}: el pulso ${p[senal] === null ? "calla" : "responde"} y ${funcion} ${deja ? "responde" : `rechaza (${f[senal].estado})`}`);
      continue;
    }
    if (!deja) continue;
    const res = f[senal].res;
    if (senal === "tickets" && JSON.stringify(p.tickets) !== JSON.stringify(res)) d.push(`tickets: listas distintas: ${JSON.stringify(p.tickets)} y ${JSON.stringify(res)}`);
    if (senal === "caja" && p.caja !== res) d.push(`caja: el pulso dice ${p.caja} y fn_sello_caja ${res}`);
    if (senal === "impresiones" || senal === "etiquetas") {
      const tomo = res.impresion_id !== null;
      // Lo que la función devuelve ya no cuenta la que acaba de tomar; el pulso, que no toma nada, sí.
      if (p[senal].hay !== tomo || p[senal].pendientes !== res.pendientes + (tomo ? 1 : 0)) {
        d.push(`${senal}: el pulso dice ${JSON.stringify(p[senal])} y ${funcion} ${tomo ? "tomó una" : "no tomó nada"} y dejó ${res.pendientes} pendientes`);
      }
    }
  }
  return d;
}
/** Qué señales de la sede responde el pulso en una foto (las demás vienen en null). */
const responde = (f) => SENAL_Y_FUNCION.map(([s]) => s).filter((s) => f.pulso[s] !== null).join(",");

// Un ticket, una boleta y una tanda esperando en la tienda de prueba; y una marca de hoy, para que cada señal tenga algo que decir.
const CON_ALGO = `
insert into retail.tickets_compartidos (id, ubicacion_id, nombre, contenido, prendas, total, enviado_por)
  values (gen_random_uuid(), :'zz', 'Cliente 1', jsonb_build_object('carrito', jsonb_build_array()), 2, 159.80, :'felipe_p');
insert into retail.ventas (ubicacion_id, es_prueba, caja_id) values (:'zz', true, :'caja') returning id as v1 \\gset
insert into retail.impresiones (venta_id, ubicacion_id) values (:'v1', :'zz');
insert into retail.impresiones_etiquetas (ubicacion_id, token_cliente, total) values (:'zz', gen_random_uuid(), 3);
insert into public.marcajes (persona_id, sede_id, tipo, timestamp_marca, fecha_jornada) values (:'micaela_p', :'sede_zz', 'entrada', now(), :'hoy');
`;
const CUENTAS = [
  // [nombre, cómo se arma, a quién se le pregunta, qué señales de la sede tiene que responder en la tienda de prueba, en Trujillo y en el taller]
  ["el líder", "", FELIPE, { zz: "tickets,impresiones,etiquetas,turno,caja", tru: "tickets,impresiones,etiquetas,turno,caja", taller: "impresiones,etiquetas,turno,caja" }],
  // El sello es de la caja, no de la tienda por la que se pregunta: quien puede ver esa caja lo recibe en las tres preguntas.
  ["una integrante con Vender, en su tienda", soloModulos(["vender"]) + MICAELA_EN_ZZ, MICAELA, { zz: "tickets,impresiones,etiquetas,turno,caja", tru: "caja", taller: "caja" }],
  ["una integrante sin el módulo Vender", soloModulos(["existencias"]) + MICAELA_EN_ZZ, MICAELA, { zz: "etiquetas,turno,caja", tru: "caja", taller: "caja" }],
  ["una integrante de otra tienda", soloModulos(["vender"]), MICAELA, { zz: "", tru: "tickets,impresiones,etiquetas,turno", taller: "" }],
  ["una terminal de ventas de la tienda", "", TERMINAL, null],
  ["una cuenta con sesión que no es del equipo", "", NADIE, { zz: "", tru: "", taller: "" }],
];
/** Arma el caso de permisos con el pulso que se le pase (el de la migración, o un mutante). */
const permisos = (previo = "") =>
  CUENTAS.map(([nombre, armar, auth, espera], i) => {
    const r = correr(`${PRELUDIO}${previo}${CON_ALGO}${armar}${como(auth)}${foto(`c${i}zz`)}${foto(`c${i}tru`, ":'tru'")}${foto(`c${i}taller`, ":'taller'")}rollback;`);
    const m = marcas(r);
    const fotos = {};
    for (const sede of ["zz", "tru", "taller"]) {
      try {
        fotos[sede] = JSON.parse(m.get(`c${i}${sede}`) ?? "null");
      } catch {
        fotos[sede] = null;
      }
    }
    return { nombre, espera, r, fotos };
  });
{
  for (const { nombre, espera, r, fotos } of permisos()) {
    if (!r.ok || !fotos.zz || !fotos.tru || !fotos.taller) {
      esperar(`${nombre}: el pulso y las funciones de siempre se pudieron comparar`, false, r.ok ? r.salida : r.mensaje);
      continue;
    }
    const d = ["zz", "tru", "taller"].flatMap((sede) => diferencias(fotos[sede]).map((x) => `${sede}: ${x}`));
    esperar(`${nombre}: cada señal viene en null si y solo si su función de siempre rechaza, y si no, dice lo mismo (su tienda, otra tienda y el taller)`, d.length === 0, d.join("\n"));
    if (espera) {
      const vio = { zz: responde(fotos.zz), tru: responde(fotos.tru), taller: responde(fotos.taller) };
      esperar(`${nombre}: responde lo que le toca (${espera.zz || "nada"} en la tienda de prueba; ${espera.tru || "nada"} en Trujillo; ${espera.taller || "nada"} en el taller)`, JSON.stringify(vio) === JSON.stringify(espera), JSON.stringify(vio));
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 4. Las colas: «hay» es «tomar_* tomaría una ahora», y «pendientes» lo que ellas cuentan. Cada escenario parte de la cola vacía.
const VENTAS = `
insert into retail.ventas (ubicacion_id, es_prueba) values (:'zz', true) returning id as v1 \\gset
insert into retail.ventas (ubicacion_id, es_prueba) values (:'zz', true) returning id as v2 \\gset
insert into retail.ventas (ubicacion_id, es_prueba) values (:'zz', true) returning id as v3 \\gset
insert into retail.ventas (ubicacion_id, es_prueba, estado, anulado_en, motivo_anulacion) values (:'zz', true, 'anulada', now(), 'la prueba del pulso') returning id as v_anulada \\gset
insert into retail.ventas (ubicacion_id, es_prueba) values (:'tru', true) returning id as v_tru \\gset
`;
const boleta = (venta, extra = {}) => {
  const c = { venta_id: `:'${venta}'`, ubicacion_id: ":'zz'", ...extra };
  return `insert into retail.impresiones (${Object.keys(c).join(", ")}) values (${Object.values(c).join(", ")});\n`;
};
const tanda = (extra = {}) => {
  const c = { ubicacion_id: ":'zz'", token_cliente: "gen_random_uuid()", total: "3", ...extra };
  return `insert into retail.impresiones_etiquetas (${Object.keys(c).join(", ")}) values (${Object.values(c).join(", ")});\n`;
};
const TOMADA = (hace) => ({ estado: "'tomada'", tomada_en: `now() - interval '${hace}'`, tomada_por_equipo: "'otra caja'", intentos: "1" });
// [nombre, sql, {impresiones, etiquetas} que se espera del pulso]
const COLAS = [
  ["la cola vacía", "", { impresiones: [false, 0], etiquetas: [false, 0] }],
  ["una pendiente", boleta("v1") + tanda(), { impresiones: [true, 1], etiquetas: [true, 1] }],
  ["una tomada hace un minuto (otra caja la está imprimiendo)", boleta("v1", TOMADA("1 minute")) + tanda(TOMADA("1 minute")), { impresiones: [false, 1], etiquetas: [false, 1] }],
  ["una tomada hace tres minutos (la caja que la tomó no la marcó: vuelve a la cola)", boleta("v1", TOMADA("3 minutes")) + tanda(TOMADA("3 minutes")), { impresiones: [true, 1], etiquetas: [true, 1] }],
  ["una con cinco intentos (se deja)", boleta("v1", { intentos: "5" }) + tanda({ intentos: "5" }), { impresiones: [false, 0], etiquetas: [false, 0] }],
  ["una con cuatro intentos (todavía se intenta)", boleta("v1", { intentos: "4" }) + tanda({ intentos: "4" }), { impresiones: [true, 1], etiquetas: [true, 1] }],
  ["una boleta pedida hace 13 horas y una tanda de hace 25 (fuera de su ventana)", boleta("v1", { pedida_en: "now() - interval '13 hours'" }) + tanda({ pedida_en: "now() - interval '25 hours'" }), { impresiones: [false, 0], etiquetas: [false, 0] }],
  ["una boleta de hace 11 horas y una tanda de hace 13 (dentro de su ventana: la de etiquetas es de 24)", boleta("v1", { pedida_en: "now() - interval '11 hours'" }) + tanda({ pedida_en: "now() - interval '13 hours'" }), { impresiones: [true, 1], etiquetas: [true, 1] }],
  ["la boleta de una venta anulada", boleta("v_anulada"), { impresiones: [false, 0], etiquetas: [false, 0] }],
  ["una pendiente en otra tienda", boleta("v_tru", { ubicacion_id: ":'tru'" }) + tanda({ ubicacion_id: ":'tru'" }), { impresiones: [false, 0], etiquetas: [false, 0] }],
  ["una ya impresa", boleta("v1", { estado: "'impresa'", tomada_en: "now()", impresa_en: "now()", intentos: "1" }) + tanda({ estado: "'impresa'", tomada_en: "now()", impresa_en: "now()", intentos: "1" }), { impresiones: [false, 0], etiquetas: [false, 0] }],
  [
    "varias a la vez (una pendiente, una que otra caja imprime, una impresa y una anulada)",
    boleta("v1") + boleta("v2", TOMADA("1 minute")) + boleta("v3", { estado: "'impresa'", tomada_en: "now()", impresa_en: "now()", intentos: "1" }) + boleta("v_anulada") + tanda() + tanda() + tanda(TOMADA("30 seconds")),
    { impresiones: [true, 2], etiquetas: [true, 3] },
  ],
];
/** Corre los escenarios de las colas, como el líder, con el pulso que se le pase. */
function colas(previo = "") {
  const r = correr(`${PRELUDIO}${previo}${VENTAS}${como(FELIPE)}
${COLAS.map(([, sql], i) => `savepoint e;\n${COMO_POSTGRES}${sql}set local role authenticated;\n${foto(`q${i}`)}rollback to savepoint e;`).join("\n")}
rollback;`);
  const m = marcas(r);
  return COLAS.map(([nombre, , espera], i) => {
    let f = null;
    try {
      f = JSON.parse(m.get(`q${i}`) ?? "null");
    } catch {
      f = null;
    }
    if (!f) return { nombre, ok: false, detalle: r.ok ? "no salió la foto del escenario" : r.mensaje };
    const d = diferencias(f).filter((x) => x.startsWith("impresiones") || x.startsWith("etiquetas"));
    const vio = { impresiones: [f.pulso.impresiones?.hay, f.pulso.impresiones?.pendientes], etiquetas: [f.pulso.etiquetas?.hay, f.pulso.etiquetas?.pendientes] };
    if (JSON.stringify(vio) !== JSON.stringify(espera)) d.push(`se esperaba ${JSON.stringify(espera)} y el pulso dijo ${JSON.stringify(vio)}`);
    return { nombre, ok: d.length === 0, detalle: d.join("\n") };
  });
}
for (const { nombre, ok, detalle } of colas()) esperar(`colas: ${nombre}: el pulso dice lo mismo que tomar_impresion y tomar_etiquetas`, ok, detalle);

// ---------------------------------------------------------------------------------------------------------------------------------
// 5. El turno: si la lista de fn_asesoras_de_turno cambia, la huella cambia. El mundo: Ana y Bea son de la tienda de prueba, Ceci es de
//    Trujillo, y Dora es de la tienda de prueba pero todavía no tiene acceso a retail. Ana ya marcó su entrada hace dos horas. Y hay
//    cuatro a quienes Dynamic NO va a traer aunque ya marcaron: «Caja» (una cuenta de servicio), Fina (un líder la quitó), Gala (está
//    suspendida) y Hebe (su sede no tiene tienda en retail). Si la huella las contara como «por traer», callaría siempre.
const marca = (persona, sede, tipo, cuando = "now()", jornada = ":'hoy'") =>
  `insert into public.marcajes (persona_id, sede_id, tipo, timestamp_marca, fecha_jornada) values (:'${persona}', :'${sede}', '${tipo}', ${cuando}, ${jornada});\n`;
const SUSPENDER = (persona) =>
  `insert into retail.colaboradores_suspendidos (persona_id, rol, rol_id, ubicacion_asignada_id, agregado_en, suspendido_por) values (:'${persona}', 'integrante', retail.fn_rol_por_clave('integrante'), :'zz', now(), :'felipe_p');\n`;
const MUNDO_DEL_TURNO = `
insert into public.personas (nombres, apellidos, estado, sede_base_id) values ('Ana', 'Del Pulso', 'activo', :'sede_zz') returning id as ana \\gset
insert into public.personas (nombres, apellidos, estado, sede_base_id) values ('Bea', 'Del Pulso', 'activo', :'sede_zz') returning id as bea \\gset
insert into public.personas (nombres, apellidos, estado, sede_base_id) values ('Ceci', 'Del Pulso', 'activo', :'sede_tru') returning id as ceci \\gset
insert into public.personas (nombres, apellidos, estado, sede_base_id) values ('Dora', 'Del Pulso', 'activo', :'sede_zz') returning id as dora \\gset
insert into retail.colaboradores (persona_id, rol, ubicacion_asignada_id) values (:'ana', 'colaborador', :'zz'), (:'bea', 'colaborador', :'zz'), (:'ceci', 'colaborador', :'tru');
insert into public.sedes (codigo, nombre) values ('ZZH', 'ZZ Sede sin tienda') returning id as sede_sola \\gset
insert into public.personas (nombres, apellidos, estado, sede_base_id, cuenta_de_servicio) values ('Caja', 'Del Pulso', 'activo', :'sede_zz', true) returning id as servicio \\gset
insert into public.personas (nombres, apellidos, estado, sede_base_id) values ('Fina', 'Del Pulso', 'activo', :'sede_zz') returning id as fina \\gset
insert into public.personas (nombres, apellidos, estado, sede_base_id) values ('Gala', 'Del Pulso', 'activo', :'sede_zz') returning id as gala \\gset
insert into public.personas (nombres, apellidos, estado, sede_base_id) values ('Hebe', 'Del Pulso', 'activo', :'sede_sola') returning id as hebe \\gset
insert into retail.colaboradores_historial (persona_id, accion, por, rol, motivo) values (:'fina', 'baja', :'felipe_p', 'integrante', 'la prueba del pulso');
${SUSPENDER("gala")}${["servicio", "fina", "gala", "hebe"].map((p) => marca(p, "sede_tru", "entrada", "now() - interval '3 hours'")).join("")}${marca("ana", "sede_zz", "entrada", "now() - interval '2 hours'")}`;
// [nombre, sql, ¿cambia la lista?, la huella: "cambia" | "igual" | null (puede cambiar de más: no se exige)]
const TURNOS = [
  ["Ana sale a almorzar", marca("ana", "sede_zz", "salida_almuerzo", "now() - interval '1 hour'"), true, "cambia"],
  ["se anula la entrada de Ana", "update public.marcajes set anulada_at = now() where persona_id = :'ana';\n", true, "cambia"],
  ["Bea marca su entrada", marca("bea", "sede_zz", "entrada"), true, "cambia"],
  ["Ceci, que es de otra tienda, marca aquí", marca("ceci", "sede_zz", "entrada"), true, "cambia"],
  ["Ceci marca en su tienda (aquí no cambia nada)", marca("ceci", "sede_tru", "entrada"), false, "igual"],
  ["la jornada de Bea se abre sin marca", "insert into public.jornadas (persona_id, sede_id, fecha, estado) values (:'bea', :'sede_zz', :'hoy', 'abierta');\n", true, "cambia"],
  ["la jornada de Bea queda en pausa", "insert into public.jornadas (persona_id, sede_id, fecha, estado) values (:'bea', :'sede_zz', :'hoy', 'en_pausa');\n", true, "cambia"],
  ["Ana cambia de nombre", "update public.personas set nombres = 'Anabel' where id = :'ana';\n", true, "cambia"],
  ["Ana queda inactiva", "update public.personas set estado = 'inactivo' where id = :'ana';\n", true, "cambia"],
  ["Bea pasa a ser de otra sede", "update public.personas set sede_base_id = :'sede_tru' where id = :'bea';\n", true, "cambia"],
  ["Dora recibe acceso a retail", "insert into retail.colaboradores (persona_id, rol, ubicacion_asignada_id) values (:'dora', 'colaborador', :'zz');\n", true, "cambia"],
  ["Dora, sin acceso todavía, marca por primera vez, y en otra tienda (la lista de su tienda la gana al traerla de Dynamic)", marca("dora", "sede_tru", "entrada"), true, "cambia"],
  ["una cuenta de servicio que ya marcó pasa a ser una persona (la lista la gana al traerla)", "update public.personas set cuenta_de_servicio = false where id = :'servicio';\n", true, "cambia"],
  ["la sede de Hebe, que ya marcó, pasa a tener tienda en retail (Dynamic la trae, pero no es de esta tienda)", "insert into retail.ubicaciones (nombre, tipo, sede_dynamic_id) values ('ZZ Tienda de Hebe', 'tienda', :'sede_sola');\n", false, "cambia"],
  ["Fina, a quien un líder quitó, vuelve a marcar en otra tienda (no se la trae)", marca("fina", "sede_tru", "salida_final"), false, "igual"],
  ["una marca de la jornada de ayer no cuenta", marca("bea", "sede_zz", "entrada", "now() - interval '1 day'", ":'hoy'::date - 1"), false, "igual"],
  ["una marca de la jornada de hoy hecha anoche sí cuenta", marca("bea", "sede_zz", "entrada", "(:'hoy'::date::timestamp at time zone 'America/Lima') - interval '10 minutes'"), true, "cambia"],
  ["nace una persona en la sede, todavía sin acceso ni marcas", "insert into public.personas (nombres, apellidos, estado, sede_base_id) values ('Eva', 'Del Pulso', 'activo', :'sede_zz');\n", false, null],
];
const LISTA = `md5(pg_temp.sin_rastro(format('select coalesce(jsonb_agg(to_jsonb(t) order by t.persona_id), ''[]''::jsonb) from retail.fn_asesoras_de_turno(%L) t', :'zz'))::text)`;
const HUELLA = `coalesce(retail.fn_pulso(:'zz', array['turno']) ->> 'turno', 'NULL')`;
const fotoDeTurno = (marcaDeFoto) => `select '@@${marcaDeFoto}|' || ${LISTA} || '|' || ${HUELLA};\n`;
/** Corre los escenarios del turno, como el líder, con el pulso que se le pase. Devuelve, por escenario, si cambió la lista y la huella. */
function turnos(previo = "", cuales = TURNOS) {
  const r = correr(`${PRELUDIO}${previo}${MUNDO_DEL_TURNO}
${fotoDeTurno("base")}${fotoDeTurno("otra_vez")}select '@@sin_sede|' || coalesce(retail.fn_pulso(:'zz_sin', array['turno']) ->> 'turno', 'NULL') || '|' ||
  (select count(*) from retail.fn_asesoras_de_turno(:'zz_sin'));
select '@@quienes|' || (pg_temp.sin_rastro(format('select coalesce(jsonb_agg(t.nombre_corto || '' '' || t.estado_ahora order by t.nombre_corto), ''[]''::jsonb) from retail.fn_asesoras_de_turno(%L) t', :'zz')) -> 'res')::text;
${cuales.map(([, sql], i) => `savepoint e;\n${sql}${fotoDeTurno(`t${i}`)}rollback to savepoint e;`).join("\n")}
rollback;`);
  const m = marcas(r);
  const [listaBase, huellaBase] = (m.get("base") ?? "?|?").split("|");
  return {
    r,
    m,
    huellaBase,
    casos: cuales.map(([nombre, , cambiaLista, huella], i) => {
      const [lista, h] = (m.get(`t${i}`) ?? "??|??").split("|");
      return { nombre, esperaLista: cambiaLista, esperaHuella: huella, cambioLista: lista !== listaBase, cambioHuella: h !== huellaBase, salio: m.has(`t${i}`) };
    }),
  };
}
{
  const t = turnos();
  const m = t.m;
  esperar("turno: el mundo de la prueba está como se armó (Ana presente y Bea programada; Ceci y Dora no están)", m.get("quienes") === '["Ana D. presente", "Bea D. programada"]', t.r.ok ? m.get("quienes") : t.r.mensaje);
  esperar("turno: la huella es un texto corto, y sin cambios dice lo mismo dos veces", /^[0-9a-f]{32}$/.test(t.huellaBase) && m.get("base") === m.get("otra_vez"), `${m.get("base")} / ${m.get("otra_vez")}`);
  esperar("turno: una tienda sin sede de Dynamic no tiene turno que leer: la huella es fija y la lista sale vacía", m.get("sin_sede") === "sin-sede|0", m.get("sin_sede"));
  for (const c of t.casos) {
    const d = [];
    if (!c.salio) d.push("no salió la foto del escenario");
    if (c.cambioLista !== c.esperaLista) d.push(`se esperaba que la lista ${c.esperaLista ? "cambiara" : "no cambiara"} y ${c.cambioLista ? "cambió" : "no cambió"} (el escenario ya no prueba lo que dice)`);
    if (c.cambioLista && !c.cambioHuella) d.push("la lista cambió y la huella NO: el combo se quedaría con la lista vieja");
    if (c.esperaHuella === "igual" && c.cambioHuella) d.push("la huella cambió y no tenía por qué");
    esperar(`turno: ${c.nombre}: ${c.cambioLista ? "la lista cambió, la huella cambió" : `la lista no cambió${c.esperaHuella === "igual" ? ", la huella tampoco" : ""}`}`, d.length === 0, d.join("\n"));
  }
}

// Alguien por traer, y el alta falla. `fn_sincronizar_personas_de_dynamic` lo intenta cada vez que alguien pide la lista (avisa en el
// registro y sigue). Antes del pulso eso era cada 20 s; con la señal callada sigue siendo cada 20 s. Si la huella la contara como una
// persona más, quedaría quieta tras el primer intento y el siguiente llegaría con la mirada de cada minuto.
const LLAMAR_LA_LISTA = "select string_agg(t.nombre_corto || ' ' || t.estado_ahora, ', ' order by t.nombre_corto) from retail.fn_asesoras_de_turno(:'zz') t";
{
  const r = correr(`${PRELUDIO}${MUNDO_DEL_TURNO}
create function pg_temp.no_entra() returns trigger language plpgsql as $f$ begin raise exception 'la prueba del pulso: el alta falla'; end $f$;
create trigger zz_no_entra before insert on retail.colaboradores for each row execute function pg_temp.no_entra();
${marca("dora", "sede_zz", "entrada")}
select '@@antes|' || ${HUELLA};
select '@@lista_que_falla|' || (${LLAMAR_LA_LISTA});
select '@@sigue|' || ${HUELLA};
alter table retail.colaboradores disable trigger zz_no_entra;
select '@@lista|' || (${LLAMAR_LA_LISTA});
select '@@llego|' || ${HUELLA};
rollback;`);
  const m = marcas(r);
  esperar(
    "turno: con alguien por traer la señal calla, y sigue callada si el alta falla (la pantalla lo reintenta en cada vuelta, como antes)",
    m.get("antes") === "NULL" && m.get("sigue") === "NULL" && m.get("lista_que_falla") === "Ana D. presente, Bea D. programada",
    r.ok ? [...m].map((x) => x.join(": ")).join("\n") : r.mensaje,
  );
  esperar(
    "turno: cuando esa persona llega a la lista, la señal vuelve a hablar",
    m.get("lista") === "Ana D. presente, Bea D. programada, Dora D. presente" && /^[0-9a-f]{32}$/.test(m.get("llego") ?? ""),
    r.ok ? [...m].map((x) => x.join(": ")).join("\n") : r.mensaje,
  );
}

// Si a la huella le falta algo de lo que lee (Dynamic cambió de forma, o esta base no tiene una tabla), la señal viene en null y las
// demás siguen: el combo pregunta entonces la lista como siempre. Aquí se le esconde una tabla, o una columna, dentro de la transacción.
for (const [que, sql] of [
  ["una tabla", "alter table retail.colaboradores_suspendidos rename to colaboradores_suspendidos_escondida;"],
  ["una columna de Dynamic", "alter table public.personas rename column cuenta_de_servicio to cuenta_de_servicio_escondida;"],
]) {
  const r = correr(`${PRELUDIO}
${sql}
${como(FELIPE)}
select '@@sin_algo|' || retail.fn_pulso(:'zz', array['turno', 'tickets', 'catalogo'])::text;
rollback;`);
  let v = null;
  try {
    v = JSON.parse(marcas(r).get("sin_algo") ?? "null");
  } catch {
    v = null;
  }
  esperar(
    `turno: si a la huella le falta ${que} de las que lee, viene en null y las demás señales siguen respondiendo`,
    v !== null && v.turno === null && Array.isArray(v.tickets) && typeof v.catalogo === "number",
    r.ok ? r.salida : r.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 6. Las funciones que el pulso copia o resume no cambiaron desde que se escribió; y si una cambia, su señal calla.
{
  const r = correr(`select p.oid::regprocedure::text || '=' || md5(p.prosrc) from pg_proc p where p.pronamespace = 'retail'::regnamespace
  and p.proname in (${Object.keys(HUELLAS).map((f) => `'${f.split("(")[0]}'`).join(", ")}) order by 1;`);
  const hoy = new Map((r.ok ? r.salida.split("\n") : []).map((l) => l.replace(/^retail\./, "").split("=")));
  const distintas = Object.entries(HUELLAS).filter(([f, h]) => hoy.get(f) !== h);
  esperar(
    "las funciones cuya condición repite el pulso son las de cuando se compararon con él (si una cambió: compara de nuevo, anota aquí su huella nueva y vuelve a crear fn_pulso con ella)",
    r.ok && distintas.length === 0,
    r.ok ? distintas.map(([f, h]) => `${f}: anotada ${h}, hoy ${hoy.get(f) ?? "no existe"}`).join("\n") : r.mensaje,
  );
  // Las mismas huellas están dentro de la base: es lo que hace callar a una señal en producción si allá la función no es la del repo.
  const enLaMigracion = Object.entries(HUELLAS).filter(([f, h]) => !new RegExp(`'retail\\.${f.replace(/[()]/g, "\\$&")}',\\s+'${h}'`).test(TEXTO));
  esperar("la migración lleva anotadas esas mismas seis huellas", enLaMigracion.length === 0, enLaMigracion.map(([f]) => f).join(", "));

  /** Otra migración reemplaza tomar_impresion (aquí, la misma con un comentario más: para el pulso ya es otra función). */
  const conLaFuncionCambiada = (previo = "") => {
    const r2 = correr(`${PRELUDIO}${previo}${VENTAS}${boleta("v1")}
select '@@antes|' || (select count(*) from retail.fn_pulso_funciones_cambiadas());
select pg_get_functiondef('retail.tomar_impresion(uuid,text)'::regprocedure) as def \\gset
select replace(:'def', 'declare', '-- una migración que vino después' || chr(10) || 'declare') as nueva \\gset
:nueva;
select '@@despues|' || (select string_agg(senal || ':' || funcion, ',') from retail.fn_pulso_funciones_cambiadas());
${como(FELIPE)}
select '@@pulso|' || retail.fn_pulso(:'zz', ${SENALES}, :'caja')::text;
rollback;`);
    const m2 = marcas(r2);
    let p2 = null;
    try {
      p2 = JSON.parse(m2.get("pulso") ?? "null");
    } catch {
      p2 = null;
    }
    return { r: r2, m: m2, p: p2 };
  };
  const cambiada = conLaFuncionCambiada();
  esperar(
    "si otra migración cambia tomar_impresion, la señal «impresiones» calla (la estación le pregunta a la cola, como antes) y las demás siguen",
    cambiada.m.get("antes") === "0" &&
      cambiada.m.get("despues") === "impresiones:retail.tomar_impresion(uuid,text)" &&
      cambiada.p !== null &&
      cambiada.p.impresiones === null &&
      TODAS.filter((x) => x !== "impresiones").every((x) => cambiada.p[x] !== null),
    cambiada.r.ok ? cambiada.r.salida.split("\n").filter((l) => l.startsWith("@@")).join("\n") : cambiada.r.mensaje,
  );
  const sinMirar = conLaFuncionCambiada(mutante("if v_opera and v_vende and not ('impresiones' = any (v_calla)) then", "if v_opera and v_vende then"));
  esperar(
    "CONTROL (un pulso que no mira la huella de tomar_impresion): con la función cambiada sigue respondiendo «impresiones», y el caso lo ve",
    sinMirar.r.ok && sinMirar.p !== null && sinMirar.p.impresiones !== null,
    sinMirar.r.ok ? "el mutante calló igual: el caso no distingue" : sinMirar.r.mensaje,
  );
  const interna = correr(`${PRELUDIO}${como(FELIPE)}select * from retail.fn_pulso_funciones_cambiadas();\nrollback;`);
  esperar("la lista de funciones cambiadas es una pieza interna: la pantalla no la llama", !interna.ok && /permission denied/i.test(interna.mensaje), interna.ok ? interna.salida : interna.mensaje);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 7. Pegar dos veces; y sin la llave de campañas, aborta diciéndolo.
{
  const dos = correr(`${PRELUDIO}${TEXTO}\n${TEXTO}\n${como(FELIPE)}select '@@dos|' || (retail.fn_pulso(:'zz', array['catalogo', 'campanas']) ->> 'campanas');\nrollback;`);
  esperar("la migración se puede pegar dos veces y el pulso sigue respondiendo", /^v\d+\.c\d+\.d\d{4}-\d{2}-\d{2}\.f\d+-\d+$/.test(marcas(dos).get("dos") ?? ""), dos.ok ? dos.salida : dos.mensaje);
  // El candado de cobertura. `SIN_PULSO`: la base tal como está ANTES de pegar esta migración (con la llave ya puesta).
  const SIN_PULSO = `begin;\n${MIGRAR}\ndrop function if exists retail.fn_pulso(uuid, text[], uuid);\ndrop function if exists retail.fn_pulso_funciones_cambiadas(text[]);\n`;
  const HAY = "select '@@hay|' || (to_regprocedure('retail.fn_pulso(uuid,text[],uuid)') is not null)::text;\n";
  const ROTAS = [
    ["`variantes` con su disparador del catálogo apagado", "alter table retail.variantes disable trigger catalogo_version_cambio;", "variantes (catalogo_version_cambio)"],
    ["`familias` sin su disparador del catálogo", "drop trigger catalogo_version_cambio on retail.familias;", "familias (catalogo_version_cambio)"],
    ["`campana_reglas` sin su disparador de campañas", "drop trigger campanas_version_cambio on retail.campana_reglas;", "campana_reglas (campanas_version_cambio)"],
    [
      "`variante_etiquetas` con un disparador que solo mira las altas",
      "create or replace trigger campanas_version_cambio after insert on retail.variante_etiquetas for each statement execute function retail.fn_campanas_cambio();",
      "variante_etiquetas (campanas_version_cambio)",
    ],
    ["dos tablas sin su disparador", "drop trigger catalogo_version_cambio on retail.precios_sede_prenda;\ndrop trigger campanas_version_cambio on retail.etiquetas;", "precios_sede_prenda (catalogo_version_cambio), etiquetas (campanas_version_cambio)"],
  ];
  for (const [nombre, sql, dice] of ROTAS) {
    const rota = correr(`${SIN_PULSO}${sql}\n${TEXTO}\n${HAY}rollback;`);
    esperar(`el candado de cobertura: ${nombre}: la migración aborta y la nombra`, !rota.ok && rota.mensaje.includes(`no suben su contador: ${dice}.`), rota.ok ? "se pegó con una tabla sin contador" : rota.mensaje);
  }
  const sinFila = correr(`${SIN_PULSO}delete from retail.campanas_version;\n${TEXTO}\n${HAY}rollback;`);
  esperar("el candado de cobertura: si un contador perdió su fila, la migración aborta y lo dice", !sinFila.ok && /la llave de campañas viene vacía/.test(sinFila.mensaje), sinFila.ok ? sinFila.salida : sinFila.mensaje);

  // No cuenta tablas: pega con las doce de producción hoy (más `familias`, que trae la llave) y con las diecinueve de después de los
  // vocabularios, se peguen en el orden que se peguen.
  const LAS_DE_VOCABULARIOS = ["ubicaciones", "familias", "sububicaciones", "proveedores", "tejidos", "patrones", "categoria_tallas"];
  const COMO_PRODUCCION = `${SIN_PULSO}${LAS_DE_VOCABULARIOS.map((t) => `drop trigger if exists catalogo_version_cambio on retail.${t};`).join("\n")}\n`;
  const CUANTAS = (marcaDe) =>
    `select '@@${marcaDe}|' || count(*) from pg_trigger g join pg_class c on c.oid = g.tgrelid where g.tgname = 'catalogo_version_cambio' and c.relnamespace = 'retail'::regnamespace;\n`;
  const ORDENES = [
    ["antes de los vocabularios", `${TEXTO_LLAVE}\n${CUANTAS("al_pegar")}${TEXTO}\n${TEXTO_VOCABULARIOS}\n`, "13"],
    ["después de los vocabularios", `${TEXTO_VOCABULARIOS}\n${TEXTO_LLAVE}\n${CUANTAS("al_pegar")}${TEXTO}\n`, "19"],
  ];
  for (const [nombre, pegados, alPegar] of ORDENES) {
    const r = correr(`${COMO_PRODUCCION}${CUANTAS("hoy")}${pegados}${CUANTAS("al_final")}${TEXTO}\n${HAY}rollback;`);
    const m = marcas(r);
    esperar(
      `el orden de pegado: desde las 12 tablas de producción, el pulso pega ${nombre} (con ${alPegar} tablas) y se puede volver a pegar al final (con 19)`,
      r.ok && m.get("hoy") === "12" && m.get("al_pegar") === alPegar && m.get("al_final") === "19" && m.get("hay") === "true",
      r.ok ? [...m].map((x) => x.join(": ")).join("\n") : r.mensaje,
    );
  }
  const sinCandado = correr(`${SIN_PULSO}${ROTAS[0][1]}\n${mutante("  if v_faltan is not null then\n", "  if false then\n")}\n${HAY}rollback;`);
  esperar(
    "CONTROL (una migración sin el candado de cobertura): con el disparador apagado en `variantes` se pega igual, y el caso lo ve",
    sinCandado.ok && marcas(sinCandado).get("hay") === "true",
    sinCandado.ok ? sinCandado.salida : sinCandado.mensaje,
  );

  const sinLlave = correr(`begin;\n${MIGRAR}\ndrop function retail.campanas_firma(uuid);\ndrop function if exists retail.fn_pulso(uuid, text[], uuid);\ndrop function retail.fn_campanas_llave();\n${TEXTO}\nrollback;`);
  esperar("sin la llave de campañas (20261223013000) la migración aborta y lo dice", !sinLlave.ok && /Falta la llave de campañas/.test(sinLlave.mensaje), sinLlave.ok ? sinLlave.salida : sinLlave.mensaje);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 8. CONTROLES. Cada mutante tiene que salir en rojo en su caso: una prueba que no mata a ningún mutante no está probando nada.
{
  const controlDePermisos = (nombre, texto, cuenta) => {
    const caso = permisos(texto).find((c) => c.nombre === cuenta);
    const d = caso && caso.fotos.zz && caso.fotos.tru && caso.fotos.taller ? ["zz", "tru", "taller"].flatMap((s) => diferencias(caso.fotos[s])) : null;
    esperar(`CONTROL (${nombre}): «${cuenta}» sale en rojo`, d !== null && d.length > 0, d === null ? (caso?.r.mensaje ?? "no corrió") : "el mutante pasó: el caso no lo ve");
  };
  controlDePermisos(
    "un pulso que da los tickets sin preguntar por el módulo Vender",
    mutante("if v_opera and v_vende and not ('tickets' = any (v_calla)) and exists (select 1 from retail.ubicaciones u where u.id = p_ubicacion_id and u.tipo = 'tienda') then", "if v_opera and not ('tickets' = any (v_calla)) and exists (select 1 from retail.ubicaciones u where u.id = p_ubicacion_id and u.tipo = 'tienda') then"),
    "una integrante sin el módulo Vender",
  );
  controlDePermisos(
    "un pulso que no pregunta si la cuenta opera la sede",
    mutante("v_opera := coalesce(retail.fn_puede_operar_ubicacion(p_ubicacion_id), false);", "v_opera := true;"),
    "una integrante de otra tienda",
  );
  controlDePermisos(
    "un pulso que da los tickets del taller (no mira que sea una tienda)",
    mutante("if v_opera and v_vende and not ('tickets' = any (v_calla)) and exists (select 1 from retail.ubicaciones u where u.id = p_ubicacion_id and u.tipo = 'tienda') then", "if v_opera and v_vende and not ('tickets' = any (v_calla)) then"),
    "el líder",
  );

  const controlDeColas = (nombre, texto, escenario) => {
    const caso = colas(texto).find((c) => c.nombre === escenario);
    esperar(`CONTROL (${nombre}): «${escenario}» sale en rojo`, caso !== undefined && !caso.ok && !/no salió la foto|ERROR/.test(caso.detalle), caso?.detalle || "el mutante pasó: el escenario no lo ve");
  };
  controlDeColas(
    "un pulso que olvida los dos minutos de una boleta tomada",
    mutante("and ve.estado <> 'anulada'\n               and (i.estado = 'pendiente' or (i.estado = 'tomada' and i.tomada_en < now() - interval '2 minutes'))),", "and ve.estado <> 'anulada'),"),
    "una tomada hace un minuto (otra caja la está imprimiendo)",
  );
  controlDeColas(
    "un pulso que cuenta la boleta de una venta anulada",
    mutante("\n               and ve.estado <> 'anulada'", "", 2),
    "la boleta de una venta anulada",
  );
  controlDeColas("un pulso con la ventana de las etiquetas en 12 horas", mutante("interval '24 hours'", "interval '12 hours'", 2), "una boleta de hace 11 horas y una tanda de hace 13 (dentro de su ventana: la de etiquetas es de 24)");
  controlDeColas("un pulso que no mira los intentos", mutante("\n               and i.intentos < 5", "", 4), "una con cinco intentos (se deja)");

  const controlDeTurno = (nombre, texto, escenario) => {
    const t = turnos(texto, TURNOS.filter(([n]) => n === escenario));
    const c = t.casos[0];
    esperar(`CONTROL (${nombre}): «${escenario}» sale en rojo`, t.r.ok && c?.salio && c.cambioLista && !c.cambioHuella, t.r.ok ? "el mutante pasó: el escenario no lo ve" : t.r.mensaje);
  };
  controlDeTurno("una huella sin las marcas", mutante("from public.marcajes m\n                  where m.sede_id = $2\n", "from public.marcajes m\n                  where false and m.sede_id = $2\n"), "Ana sale a almorzar");
  controlDeTurno("una huella que no ve las marcas anuladas ni su anulación", mutante("|| ':' || coalesce(extract(epoch from m.anulada_at)::text, ''), ','", ", ','"), "se anula la entrada de Ana");
  controlDeTurno("una huella sin las jornadas", mutante("from public.jornadas j\n                  where j.sede_id = $2", "from public.jornadas j\n                  where false and j.sede_id = $2"), "la jornada de Bea se abre sin marca");
  controlDeTurno("una huella sin las personas", mutante("                   from public.personas p),", "                   from public.personas p where false),"), "Ana cambia de nombre");
  controlDeTurno("una huella sin los accesos a retail", mutante("from retail.colaboradores c)))", "from retail.colaboradores c where false)))"), "Dora recibe acceso a retail");
  controlDeTurno(
    "una huella que no calla con alguien por traer de Dynamic",
    mutante("                 where p.estado = 'activo'\n", "                 where false and p.estado = 'activo'\n"),
    "Dora, sin acceso todavía, marca por primera vez, y en otra tienda (la lista de su tienda la gana al traerla de Dynamic)",
  );
  controlDeTurno(
    "una huella que olvida la cuenta de servicio: la cree por traer, y calla siempre",
    mutante("                   and not p.cuenta_de_servicio\n", ""),
    "una cuenta de servicio que ya marcó pasa a ser una persona (la lista la gana al traerla)",
  );
  controlDeTurno(
    "una huella que solo mira las marcas con hora de hoy",
    mutante("and m.timestamp_marca >= (($1 - 1)::timestamp at time zone 'America/Lima')", "and m.timestamp_marca >= ($1::timestamp at time zone 'America/Lima')"),
    "una marca de la jornada de hoy hecha anoche sí cuenta",
  );
}

console.log(`\n${total - fallos}/${total} pasaron${HAY_PULSO ? "" : " (con la migración metida en cada transacción: la base no la tiene)"} (base: ${BASE}).`);
process.exit(fallos === 0 ? 0 : 1);
