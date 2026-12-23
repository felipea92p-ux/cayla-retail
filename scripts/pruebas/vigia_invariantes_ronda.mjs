#!/usr/bin/env node
/**
 * El vigía de invariantes termina siempre, y avisa si no (ADR-0757; migración 20261223010000).
 *
 * EL PROBLEMA. `fn_correr_invariantes()` miraba todas las invariantes en una sola sentencia, y PostgREST la cortaba a los 8 s: en 40 días
 * de producción unas 9 madrugadas no quedó mirada ninguna, y nadie se enteró. Desde 20261223010000 el trabajo programado abre una ronda,
 * mira UNA invariante por llamada y cierra; lo que no se pudo mirar queda escrito como `error`, y la base dice cuándo fue la última
 * ronda que miró todo.
 *
 * QUÉ PRUEBA
 *   A. Por pasos da LO MISMO que de una sola llamada, invariante por invariante (estado, total, nuevas y huellas), con violaciones
 *      sembradas después de la línea base (INV-02, INV-23 e INV-29). INV-29 se mira por partes, un mes por llamada: la suma de sus
 *      partes es su respuesta entera, y `fn_foto_del_diario_distinta(mes)` da las mismas filas que `fn_fotos_del_diario_distintas()`.
 *   B. Una invariante LENTA a propósito no impide que las demás corran, y queda marcada: `error` con su motivo, en `sin_mirar` de la
 *      ronda, y la ronda no cuenta como completa. CONTROL: la misma comprobación contra la ronda de una sola llamada sale roja (la lenta
 *      se lleva todo).
 *   C. Una ronda vieja hace saltar el aviso: con la última ronda completa de hace 27 h y una ronda de hoy que dejó algo sin mirar,
 *      `ultima_completa_en` sigue siendo la vieja (más de 26 h: lo que avisa la web). CONTROL: mirando solo la última corrida, no saltaría.
 *      Y cuando una ronda vuelve a mirar todo, el aviso calla.
 *   D. Las partes, con una invariante de mentira: la suma de las partes es lo mismo que entera; una parte que falla deja la invariante
 *      en `error`; una parte que se corta por tiempo queda dicha con cuántas partes se miraron.
 *   T. EL TOPE: hasta 1.000 huellas distintas la invariante se sigue una por una, como siempre; con 1.001 sale `error` diciendo cuántas
 *      son, sin guardar ni una huella ni una conocida (una invariante con cientos de miles de filas no llena la base cada madrugada).
 *   E. El protocolo: dos rondas a la vez no; una ronda abandonada deja de estorbar a los 10 minutos; un paso repetido no se mira dos
 *      veces; lo que nadie miró al cerrar queda `error`, nunca `limpia`; cerrar dos veces es inofensivo; el tope de tiempo con que corrió
 *      un paso queda anotado.
 *   F. Quién puede: solo la llave de servicio (o postgres sin sesión) abre, mira y cierra; ni una colaboradora ni el Admin; las piezas
 *      internas no las ejecuta nadie de afuera; las rondas no se leen como tabla.
 *   G. INV-23 reescrita en una pasada da LAS MISMAS filas que la de antes (el cuerpo de main, guardado aquí con otro nombre), con cada
 *      tipo de descuadre sembrado. CONTROL: una versión que olvida lo apartado da otra respuesta.
 *   H. Como la llama el cron: por PostgREST, cuyas sesiones cargan `safeupdate` (rechaza un UPDATE o DELETE sin WHERE; así falló el
 *      vigía de rendimiento el 2026-11-13). Una ronda de una sola llamada y dos por pasos, con algo que se rompe y se arregla.
 *
 * CÓMO. Cada escenario en UNA transacción con ROLLBACK. La ruta se imita con psql: cada paso es su propia sentencia (`\gexec`), con su
 * propio `statement_timeout`, y un paso cortado se deshace solo (como la transacción de su llamada). Sin fechas fijas: todo es relativo
 * a `now()`. Dos listas de huellas se comparan por su md5 ordenado, nunca con `<@` entre arreglos.
 *
 * USO
 *   node scripts/pruebas/vigia_invariantes_ronda.mjs                 → contra la base `postgres` del stack local
 *   node scripts/pruebas/vigia_invariantes_ronda.mjs --base cayla_x  → contra otra base del mismo contenedor
 */

import { execFileSync } from "node:child_process";

const CONTENEDOR_LOCAL = process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const i = process.argv.indexOf("--base");
const BASE = i > 0 ? process.argv[i + 1] : "postgres";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder y Admin (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // colaboradora — Tienda Trujillo (seed)
/** Horas sin una ronda completa a partir de las cuales la pantalla avisa (`HORAS_SIN_CORRER` de `lib/vigia-invariantes-reglas.ts`). */
const HORAS_SIN_CORRER = 26;

// Cada sesión de la prueba lleva su tope: una consulta que se queda no sigue viva cuando el comando se corta. 120 s sobran en una base
// de prueba; en una copia con un año de datos (la ronda de una sola llamada tarda más) se sube con PRUEBA_TOPE=900s.
const TOPE_DE_LA_SESION = process.env.PRUEBA_TOPE ?? "120s";

function psql(sql, usuario = "postgres") {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", usuario, "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
}

// Lo que cada escenario necesita para imitar a la ruta.
//   pg_temp.intento(sql)        → «ok» o el mensaje del error, sin abortar la transacción.
//   pg_temp.intento_cortable    → lo mismo, y «cortada» si el tope de tiempo cortó la sentencia (`others` no atrapa una cancelación).
//   pg_temp.paso(ronda, id, p)  → un paso como lo hace la ruta: «PASO|id|parte|ok», «…|cortada» si el tope de tiempo lo cortó (el paso se
//                                 deshace solo), o «…|error: …».
//   pg_temp.ronda_entera()      → una ronda por pasos sin tope: abre, mira todo, cierra. Devuelve su id.
const PRELUDIO = `
set local search_path = retail, public, extensions;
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
create function pg_temp.intento_cortable(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'ok';
exception
  when query_canceled then return 'cortada';
  when others then return sqlerrm;
end $f$;
create function pg_temp.paso(p_ronda uuid, p_id text, p_parte text) returns text language plpgsql as $f$
begin
  perform retail.fn_correr_invariante(p_ronda, p_id, p_parte);
  return 'PASO|' || p_id || '|' || coalesce(p_parte, '') || '|ok';
exception
  when query_canceled then return 'PASO|' || p_id || '|' || coalesce(p_parte, '') || '|cortada';
  when others then return 'PASO|' || p_id || '|' || coalesce(p_parte, '') || '|error: ' || sqlerrm;
end $f$;
create function pg_temp.ronda_entera() returns uuid language plpgsql as $f$
declare v_ab jsonb; v_p jsonb;
begin
  v_ab := retail.fn_invariantes_abrir_ronda();
  if not (v_ab ->> 'ok')::boolean then
    raise exception 'no se pudo abrir la ronda: %', v_ab;
  end if;
  for v_p in select e from jsonb_array_elements(v_ab -> 'pasos') e loop
    perform retail.fn_correr_invariante((v_ab ->> 'ronda')::uuid, v_p ->> 'id', v_p ->> 'parte');
  end loop;
  perform retail.fn_invariantes_cerrar_ronda((v_ab ->> 'ronda')::uuid);
  return (v_ab ->> 'ronda')::uuid;
end $f$;
`;

/** Corre `sql` en una transacción que siempre se deshace. Devuelve las líneas «etiqueta|valor» como un mapa, y las de los pasos aparte. */
function correr(sql, usuario = "postgres") {
  let salida;
  try {
    salida = psql(`set statement_timeout = '${TOPE_DE_LA_SESION}';\nbegin;\n${PRELUDIO}\n${sql}\nrollback;\n`, usuario);
  } catch (e) {
    const error = `${e.stderr ?? ""}`.split("\n").find((l) => l.includes("ERROR")) ?? e.message;
    return { ok: false, error, lineas: {}, pasos: [] };
  }
  const lineas = {};
  const pasos = [];
  for (const l of salida.split("\n")) {
    if (l.startsWith("PASO|")) pasos.push(l.slice(5));
    else if (/^[a-z][a-z0-9_]*\|/.test(l)) lineas[l.slice(0, l.indexOf("|"))] = l.slice(l.indexOf("|") + 1);
  }
  return { ok: true, lineas, pasos };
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
const comoServicio = "set local role service_role;\nset local request.jwt.claim.role = 'service_role';\n";
const comoNadie = "reset role;\nreset request.jwt.claim.sub;\nreset request.jwt.claim.role;\n";

// La ronda de una sola llamada, sin imprimir nada.
const DE_UNA = "do $c$ begin perform retail.fn_correr_invariantes(); end $c$;\n";
// Una ronda por pasos completa, sin imprimir nada.
const POR_PASOS = "do $c$ begin perform pg_temp.ronda_entera(); end $c$;\n";
// La última ronda (por cuándo empezó) y la anterior.
const RONDA = (n) => `(select x.id from retail.invariantes_rondas x order by x.empezo_en desc, x.id desc offset ${n} limit 1)`;
// El md5 de lo que encontró una ronda, invariante por invariante (las huellas ordenadas: su orden no importa).
const HUELLA_DE_RONDA = (ronda) => `(select md5(coalesce(string_agg(c.invariante_id || ':' || c.estado || ':' || c.total || ':' || c.nuevas || ':' ||
    coalesce(c.mensaje, '-') || ':' || (select coalesce(string_agg(h, ',' order by h), '') from unnest(c.huellas) h), ';' order by c.invariante_id), ''))
  from retail.invariantes_corridas c where c.corrida_id = ${ronda})`;
// Las huellas de una invariante en una ronda, ordenadas y en un md5: dos listas se comparan por su resumen, nunca con `<@` o `@>`
// entre arreglos (es cuadrático y no atiende cancelaciones: con 406 mil huellas dejó colgado el Postgres local, 2026-12-22).
const HUELLAS_DE = (inv, ronda) => `(select md5(array_to_string(array(select unnest(c.huellas) order by 1), ',')) || ':' || cardinality(c.huellas)
    from retail.invariantes_corridas c where c.corrida_id = ${ronda} and c.invariante_id = '${inv}')`;
// Mirar pocas (baratas en cualquier base): el resto sale «omitida». Para los escenarios que prueban el mecanismo, no las consultas.
const POCAS = "update retail.invariantes set activa = (id in ('INV-02', 'INV-05', 'INV-21', 'INV-23'));\n";
// Abre una ronda y la deja en la tabla temporal `r` (su respuesta en `j`).
const ABRIR = (tabla = "r") => `create temp table ${tabla} on commit drop as select retail.fn_invariantes_abrir_ronda() as j;\n`;
// Recorre los pasos de la ronda de `tabla` como la ruta: cada paso es una sentencia con su tope. `lenta` (id, o id@parte) corre con
// 300 ms de tope; las demás, sin tope.
const RECORRER = (tabla = "r", lenta = null) => `
select format('set local statement_timeout = %L', case when ${lenta ? `e ->> 'id' || coalesce('@' || (e ->> 'parte'), '') = '${lenta}'` : "false"} then '300ms' else '${TOPE_DE_LA_SESION}' end),
       format('select pg_temp.paso(%L::uuid, %L, %L)', ${tabla}.j ->> 'ronda', e ->> 'id', e ->> 'parte')
  from ${tabla}, jsonb_array_elements(${tabla}.j -> 'pasos') with ordinality as t(e, n)
 order by t.n
\\gexec
set local statement_timeout = '${TOPE_DE_LA_SESION}';
`;
const CERRAR = (tabla = "r", sinMirar = "[]") =>
  `do $c$ begin perform retail.fn_invariantes_cerrar_ronda((select (j ->> 'ronda')::uuid from ${tabla}), '${sinMirar}'::jsonb); end $c$;\n`;

// ───────────────────────────────── A. Por pasos = de una sola llamada ─────────────────────────────────
{
  const r = correr(`
-- Dos fotos del diario vigentes (los dos últimos meses que terminaron), para que INV-29 tenga partes que mirar.
do $c$ begin
  perform set_config('request.jwt.claim.role', 'service_role', true);
  perform retail.tomar_foto_diario((date_trunc('month', retail.fn_hoy_lima()) - interval '1 month')::date);
  perform retail.tomar_foto_diario((date_trunc('month', retail.fn_hoy_lima()) - interval '2 months')::date);
  perform set_config('request.jwt.claim.role', '', true);
end $c$;
delete from retail.diario_vencido_marcas;
-- La línea base, de una sola llamada.
${DE_UNA}
-- Se rompen cosas DESPUÉS de la línea base: una venta que no cuadra con sus pagos (INV-02), un reparto por dueño que pasa del stock
-- (INV-23) y una línea de más en la foto del mes pasado (INV-29).
update retail.venta_items set precio_unitario = precio_unitario + 5
 where id = (select vi.id from retail.venta_items vi join retail.ventas v on v.id = vi.venta_id where v.estado = 'completada' order by vi.id limit 1);
insert into retail.stock_dueno (variante_id, ubicacion_id, sububicacion_id, empresa_id, cantidad)
select s.variante_id, s.ubicacion_id, s.sububicacion_id, (select id from retail.empresas where clave = 'claure'), s.cantidad + 5
  from retail.stock s where s.cantidad > 0 order by s.variante_id, s.ubicacion_id limit 1;
insert into retail.diario_foto_lineas (mes, fecha, asiento, regla, cuenta, debe, haber, glosa)
select f.mes, f.mes, 'zz-prueba', 'prueba', '1011', 1, 0, 'línea que el diario no tiene'
  from retail.diario_fotos f order by f.mes desc limit 1;
delete from retail.diario_vencido_marcas;
-- INV-29, entera y por partes, a nivel de función: las mismas filas.
select 'a_fotos|' || (select md5(coalesce(string_agg(t::text, ';' order by t::text), '')) || ':' || count(*) from retail.fn_fotos_del_diario_distintas() t)
       || '|' || (select md5(coalesce(string_agg(t::text, ';' order by t::text), '')) || ':' || count(*)
                    from retail.diario_fotos f cross join lateral retail.fn_foto_del_diario_distinta(f.mes) t);
-- La misma base rota, mirada de una sola llamada y después por pasos.
${DE_UNA}
${POR_PASOS}
select 'a_modos|' || (select modo from retail.invariantes_rondas where id = ${RONDA(1)}) || '|' || (select modo from retail.invariantes_rondas where id = ${RONDA(0)});
select 'a_iguales|' || ${HUELLA_DE_RONDA(RONDA(1))} || '|' || ${HUELLA_DE_RONDA(RONDA(0))};
select 'a_filas|' || (select count(*) from retail.invariantes_corridas where corrida_id = ${RONDA(0)}) || '|' || (select count(*) from retail.invariantes);
select 'a_rotas|' || coalesce(string_agg(c.invariante_id || ':' || c.estado || ':' || c.nuevas, ',' order by c.invariante_id), '')
  from retail.invariantes_corridas c where c.corrida_id = ${RONDA(0)} and c.invariante_id in ('INV-02', 'INV-23', 'INV-29');
select 'a_ronda|' || (x.termino_en is not null) || '|' || cardinality(x.sin_mirar) || '|' ||
       coalesce((select jsonb_array_length(e -> 'partes') from jsonb_array_elements(x.plan) e where e ->> 'id' = 'INV-29'), -1) || '|' ||
       (select count(*) from retail.invariantes_corridas c where c.corrida_id = x.id and c.ms is null)
  from retail.invariantes_rondas x where x.id = ${RONDA(0)};
select 'a_estado|' || ((e ->> 'ultima_completa_en')::timestamptz = (select empezo_en from retail.invariantes_rondas where id = ${RONDA(0)})) || '|' ||
       (e ->> 'sin_mirar') || '|' || (e -> 'ronda' ->> 'modo') || '|' || ((e ->> 'ultima_corrida_en') = (e ->> 'ultima_completa_en'))
  from (select retail.fn_invariantes_estado() e) x;
`);
  const L = r.lineas;
  const [entera, porPartes] = (L.a_fotos ?? "|").split("|");
  esperar("A · INV-29: `fn_foto_del_diario_distinta(mes)`, mes por mes, da las mismas filas que la función entera (y encuentra la foto tocada)",
    r.ok && entera === porPartes && entera.endsWith(":1"), r.ok ? L.a_fotos : r.error);
  const [huellaDeUna, huellaPorPasos] = (L.a_iguales ?? "a|b").split("|");
  esperar("A · por pasos encuentra LO MISMO que de una sola llamada, invariante por invariante (estado, total, nuevas, huellas)",
    L.a_modos === "de_una|por_pasos" && huellaDeUna === huellaPorPasos && huellaDeUna.length === 32, L);
  const [filas, total] = (L.a_filas ?? "0|1").split("|");
  esperar("A · …miró todas, y las tres roturas sembradas después de la línea base salen como nuevas",
    filas === total && L.a_rotas === "INV-02:viola:1,INV-23:viola:1,INV-29:viola:1", L);
  const [cerrada, sinMirar, partes, sinMs] = (L.a_ronda ?? "").split("|");
  esperar("A · la ronda queda anotada: cerrada, sin nada sin mirar, INV-29 por partes y cuánto tardó cada invariante",
    cerrada === "true" && sinMirar === "0" && Number(partes) >= 2 && sinMs === "0", L.a_ronda);
  esperar("A · el resumen dice que la última ronda completa es esta", L.a_estado === "true|0|por_pasos|true", L.a_estado);
}

// ───────────────────────────────── B y C. Una lenta no tumba a las demás; una ronda vieja avisa ─────────────────────────────────
{
  const LENTA = "update retail.invariantes set sql = 'select 1 as caja_id from pg_sleep(4)' where id = 'INV-05';\n";
  const r = correr(`
${POCAS}
-- Una ronda completa, que después se vuelve «la de hace 27 horas».
${POR_PASOS}
create temp table vieja on commit drop as select ${RONDA(0)} as id;
update retail.invariantes_rondas set empezo_en = empezo_en - interval '27 hours', termino_en = termino_en - interval '27 hours'
 where id = (select id from vieja);
-- INV-05 se vuelve lenta a propósito (4 s) y a su paso se le da 300 ms: es lo que le pasa a una invariante que no entra en su tope.
${LENTA}
${ABRIR()}
${RECORRER("r", "INV-05")}
${CERRAR("r", '[{"id": "INV-05", "motivo": "se cortó por tiempo (57014)", "ms": 300}]')}
select 'b_lenta|' || c.estado || '|' || c.total || '|' || c.mensaje || '|' || c.ms
  from retail.invariantes_corridas c where c.corrida_id = (select (j ->> 'ronda')::uuid from r) and c.invariante_id = 'INV-05';
select 'b_demas|' || count(*) filter (where c.estado in ('limpia', 'viola')) || '|' || count(*) filter (where c.estado = 'omitida') || '|' ||
       count(*) filter (where c.estado = 'error') || '|' || (select count(*) from retail.invariantes)
  from retail.invariantes_corridas c where c.corrida_id = (select (j ->> 'ronda')::uuid from r);
select 'b_ronda|' || (x.termino_en is not null) || '|' || array_to_string(x.sin_mirar, ',')
  from retail.invariantes_rondas x where x.id = (select (j ->> 'ronda')::uuid from r);
select 'b_estado|' || (e ->> 'errores') || '|' || (e ->> 'sin_mirar') || '|' ||
       ((e ->> 'ultima_corrida_en')::timestamptz = (select empezo_en from retail.invariantes_rondas where id = (select (j ->> 'ronda')::uuid from r))) || '|' ||
       ((e ->> 'ultima_completa_en')::timestamptz = (select empezo_en from retail.invariantes_rondas where id = (select id from vieja)))
  from (select retail.fn_invariantes_estado() e) x;
-- C. El aviso: horas desde la última ronda COMPLETA (lo que mira la web) y, como control, horas desde la última corrida.
select 'c_aviso|' || (extract(epoch from clock_timestamp() - (e ->> 'ultima_completa_en')::timestamptz) / 3600 > ${HORAS_SIN_CORRER}) || '|' ||
       (extract(epoch from clock_timestamp() - (e ->> 'ultima_corrida_en')::timestamptz) / 3600 > ${HORAS_SIN_CORRER})
  from (select retail.fn_invariantes_estado() e) x;
-- CONTROL de B: la misma base, con la ronda de una sola llamada y el mismo tope: la lenta se lleva todo, no queda ni una fila.
set local statement_timeout = '300ms';
select 'b_control|' || pg_temp.intento_cortable('select retail.fn_correr_invariantes()') || '|' ||
       (select count(*) from retail.invariantes_rondas x where x.modo = 'de_una' and x.empezo_en > now() - interval '1 hour');
set local statement_timeout = '${TOPE_DE_LA_SESION}';
-- La invariante vuelve a ser rápida y una ronda mira todo: el aviso calla.
update retail.invariantes set sql = 'select id as caja_id from retail.cajas where false' where id = 'INV-05';
${POR_PASOS}
select 'c_calla|' || (extract(epoch from clock_timestamp() - (e ->> 'ultima_completa_en')::timestamptz) / 3600 > ${HORAS_SIN_CORRER}) || '|' || (e ->> 'sin_mirar')
  from (select retail.fn_invariantes_estado() e) x;
`);
  const L = r.lineas;
  const cortadas = r.pasos.filter((p) => p.endsWith("|cortada"));
  const bien = r.pasos.filter((p) => p.endsWith("|ok"));
  esperar("B · a la invariante lenta la corta su tope de tiempo, y solo a ella: los demás pasos responden",
    r.ok && cortadas.length === 1 && cortadas[0].startsWith("INV-05|") && bien.length === r.pasos.length - 1 && r.pasos.length > 5, r.ok ? r.pasos : r.error);
  const [estado, total, mensaje, ms] = (L.b_lenta ?? "").split("|");
  esperar("B · …queda marcada: `error` con su motivo y lo que tardó, nunca `limpia`",
    estado === "error" && total === "0" && mensaje === "No terminó: se cortó por tiempo (57014)." && ms === "300", L.b_lenta);
  const [miradas, omitidas, errores, todas] = (L.b_demas ?? "").split("|").map(Number);
  // La misma comprobación se usa en el control: «las demás tienen su fila».
  const lasDemasCorrieron = (m, o, e, t) => m === 3 && e === 1 && m + o + e === t;
  esperar("B · …y NO impide que las demás corran: las otras tres que se miran tienen su resultado, y cada invariante su fila",
    lasDemasCorrieron(miradas, omitidas, errores, todas), L.b_demas);
  esperar("B · la ronda se cierra diciendo cuál no llegó a mirar", L.b_ronda === "true|INV-05", L.b_ronda);
  esperar("B · el resumen la cuenta entre los errores y sin mirar, y la última ronda COMPLETA sigue siendo la anterior",
    L.b_estado === "1|1|true|true", L.b_estado);
  const [controlMensaje, rondasDeUna] = (L.b_control ?? "|").split("|");
  esperar("B · CONTROL: de una sola llamada, la misma invariante lenta se lleva la ronda entera (la comprobación de arriba sale roja: 0 filas)",
    controlMensaje === "cortada" && rondasDeUna === "0" && !lasDemasCorrieron(0, 0, 0, todas), L.b_control);
  const [avisaPorCompleta, avisaPorCorrida] = (L.c_aviso ?? "|").split("|");
  esperar(`C · una ronda vieja hace saltar el aviso: la última ronda completa tiene más de ${HORAS_SIN_CORRER} h aunque anoche corrió una (incompleta)`,
    avisaPorCompleta === "true", L.c_aviso);
  esperar("C · CONTROL: mirando solo la última corrida (lo que había antes), el aviso NO saltaría", avisaPorCorrida === "false", L.c_aviso);
  esperar("C · cuando una ronda vuelve a mirar todo, el aviso calla", L.c_calla === "false|0", L.c_calla);
}

// ───────────────────────────────── D. Las partes ─────────────────────────────────
{
  // INV-21 se vuelve una invariante de mentira que se mira por tres partes: «a» encuentra una fila, «b» otra y «c» ninguna.
  const A = "00000000-0000-4000-8000-00000000000a";
  const B = "00000000-0000-4000-8000-00000000000b";
  const POR_PARTES = (parteSql) => `update retail.invariantes
   set sql = 'select x::uuid as caja_id from (values (''${A}''), (''${B}'')) t(x)',
       partes_sql = 'select p from (values (''a''), (''b''), (''c'')) t(p)',
       parte_sql = '${parteSql.replaceAll("'", "''")}',
       linea_base_en = null
 where id = 'INV-21';\n`;
  const SANA = `select x::uuid as caja_id from (values ('a', '${A}'), ('b', '${B}')) t(p, x) where t.p = $2`;
  // La división se hace en la lista de un subselect, después de filtrar por la parte: solo la parte «b» llega a dividir entre cero.
  const UNA_FALLA = `select x::uuid as caja_id from (values ('a', '${A}'), ('b', '${B}')) t(p, x)
    where t.p = $2 and (select 1 / z.n from (values ('a', 1), ('b', 0), ('c', 1)) z(p, n) where z.p = $2) = 1`;
  const UNA_LENTA = `select x::uuid as caja_id from (values ('a', '${A}'), ('b', '${B}')) t(p, x), pg_sleep(case when $2 = 'b' then 4 else 0 end) where t.p = $2`;
  const FILA = (ronda) => `(select c.estado || '|' || c.total || '|' || cardinality(c.huellas) || '|' || coalesce(c.mensaje, '-')
    from retail.invariantes_corridas c where c.corrida_id = ${ronda} and c.invariante_id = 'INV-21')`;
  const r = correr(`
${POCAS}
${POR_PARTES(SANA)}
${DE_UNA}
update retail.invariantes set linea_base_en = null where id = 'INV-21';
${ABRIR("r1")}
select 'd_plan|' || (select e -> 'partes' from jsonb_array_elements(x.plan) e where e ->> 'id' = 'INV-21')::text || '|' ||
       (select count(*) from jsonb_array_elements(r1.j -> 'pasos') e where e ->> 'id' = 'INV-21')
  from retail.invariantes_rondas x, r1 where x.id = (r1.j ->> 'ronda')::uuid;
${RECORRER("r1")}
${CERRAR("r1")}
select 'd_suma|' || ${FILA(RONDA(1))} || '#' || ${FILA(RONDA(0))};
select 'd_huellas|' || (${HUELLAS_DE("INV-21", RONDA(1))} = ${HUELLAS_DE("INV-21", RONDA(0))});
-- Una parte que falla: la invariante entera queda en error, diciendo cuál.
${POR_PARTES(UNA_FALLA)}
${ABRIR("r2")}
${RECORRER("r2")}
${CERRAR("r2")}
select 'd_falla|' || ${FILA(RONDA(0))} || '|' || (select cardinality(sin_mirar) from retail.invariantes_rondas where id = ${RONDA(0)});
-- Una parte que se corta por tiempo: quien llama deja de mirar las otras partes de esa invariante y lo dice al cerrar.
${POR_PARTES(UNA_LENTA)}
${ABRIR("r3")}
${RECORRER("r3", "INV-21@b")}
${CERRAR("r3", '[{"id": "INV-21", "motivo": "se cortó por tiempo (57014) en la parte b", "ms": 300}]')}
select 'd_lenta|' || ${FILA(RONDA(0))} || '|' || (select array_to_string(sin_mirar, ',') from retail.invariantes_rondas where id = ${RONDA(0)});
`);
  const L = r.lineas;
  esperar("D · una invariante por partes da un paso por parte", r.ok && L.d_plan === '["a", "b", "c"]|3', r.ok ? L.d_plan : r.error);
  const [deUna, porPartes] = (L.d_suma ?? "#").split("#");
  esperar("D · la suma de sus partes es su respuesta entera (las filas que violan y sus huellas)",
    deUna === "viola|2|2|-" && porPartes === deUna && L.d_huellas === "true", L);
  esperar("D · una parte que falla deja la invariante en `error`, diciendo cuál (no es «sin mirar»: se miró y falló)",
    L.d_falla === "error|0|0|Parte b: division by zero|0", L.d_falla);
  const cortada = r.pasos.filter((p) => p.startsWith("INV-21|b|"));
  esperar("D · una parte que se corta por tiempo queda dicha, con cuántas partes se llegaron a mirar",
    cortada[cortada.length - 1] === "INV-21|b|cortada" &&
      L.d_lenta === "error|0|0|No terminó: se cortó por tiempo (57014) en la parte b (se miraron 2 de 3 partes).|INV-21", { pasos: cortada, fila: L.d_lenta });
}

// ───────────────────────────────── T. El tope de huellas ─────────────────────────────────
{
  const CON = (n) => `update retail.invariantes set sql = 'select g as caja_id from generate_series(1, ${n}) g', linea_base_en = null where id = 'INV-21';\n`;
  const FILA = (ronda) => `(select c.estado || '|' || c.total || '|' || cardinality(c.huellas) || '|' || c.nuevas || '|' || coalesce(c.mensaje, '-')
    from retail.invariantes_corridas c where c.corrida_id = ${ronda} and c.invariante_id = 'INV-21')`;
  const CONOCIDAS = `(select count(*) from retail.invariantes_conocidas where invariante_id = 'INV-21' and resuelta_en is null)`;
  const r = correr(`
${POCAS}
delete from retail.invariantes_conocidas where invariante_id = 'INV-21';
${CON(1000)}
${POR_PASOS}
select 't_justo|' || ${FILA(RONDA(0))} || '|' || ${CONOCIDAS};
${CON(1001)}
${POR_PASOS}
select 't_pasado|' || ${FILA(RONDA(0))} || '|' || ${CONOCIDAS};
${DE_UNA}
select 't_de_una|' || ${FILA(RONDA(0))} || '|' || (retail.fn_invariantes_estado() ->> 'errores');
-- Por partes, el tope vale para la invariante entera: dos partes de 600 pasan cada una, juntas no.
update retail.invariantes
   set sql = 'select g as caja_id from generate_series(1, 1200) g',
       partes_sql = 'select p from (values (''0''), (''600'')) t(p)',
       parte_sql = 'select g as caja_id from generate_series($2::integer + 1, $2::integer + 600) g',
       linea_base_en = null
 where id = 'INV-21';
${POR_PASOS}
select 't_partes|' || ${FILA(RONDA(0))} || '|' || ${CONOCIDAS};
-- De vuelta bajo el tope, se vuelve a seguir una por una.
update retail.invariantes set sql = 'select g as caja_id from generate_series(1, 3) g', partes_sql = null, parte_sql = null where id = 'INV-21';
${POR_PASOS}
select 't_vuelve|' || ${FILA(RONDA(0))};
`);
  const L = r.lineas;
  esperar("T · con 1.000 huellas distintas la invariante se sigue una por una (1.000 huellas guardadas, 1.000 conocidas de línea base)",
    r.ok && L.t_justo === "viola|1000|1000|0|-|1000", r.ok ? L.t_justo : r.error);
  const MENSAJE = "Viola 1001 filas, con más de 1000 huellas distintas: el vigía no las sigue una por una. Corrige la regla o los datos, o apágala (retail.invariantes.activa).";
  esperar("T · con 1.001 sale `error` diciendo cuántas son, sin guardar ni una huella; lo conocido de antes no se toca",
    L.t_pasado === `error|0|0|0|${MENSAJE}|1000`, L.t_pasado);
  esperar("T · …también en la ronda de una sola llamada, y cuenta entre los errores (avisa)", L.t_de_una === `error|0|0|0|${MENSAJE}|1`, L.t_de_una);
  esperar("T · por partes el tope vale para la invariante entera (dos partes de 600 pasan cada una; juntas, 1.200, no)",
    (L.t_partes ?? "").startsWith("error|0|0|0|Viola 1200 filas, con más de 1000 huellas distintas"), L.t_partes);
  esperar("T · de vuelta bajo el tope, se vuelve a seguir una por una", L.t_vuelve === "viola|3|3|0|-", L.t_vuelve);
}

// ───────────────────────────────── E. El protocolo ─────────────────────────────────
{
  const r = correr(`
${POCAS}
create temp table antes on commit drop as select retail.fn_invariantes_estado() ->> 'ultima_completa_en' as completa;
${ABRIR("r1")}
select 'e_abierta|' || (r1.j ->> 'ok') || '|' || jsonb_array_length(r1.j -> 'pasos') || '|' || (select count(*) from retail.invariantes) from r1;
-- Otra ronda mientras esta sigue abierta: ni por pasos ni de una sola llamada.
select 'e_dos|' || (retail.fn_invariantes_abrir_ronda() ->> 'motivo') || '|' || (retail.fn_correr_invariantes() ->> 'motivo');
-- Un paso, y el mismo paso otra vez (un reintento de quien llama): no se mira dos veces.
set local statement_timeout = '45s';
select 'e_paso|' || (p ->> 'ok') || '|' || ((p ->> 'estado') in ('limpia', 'viola')) || '|' || ((p ->> 'ms')::integer >= 0)
  from (select retail.fn_correr_invariante((select (j ->> 'ronda')::uuid from r1), 'INV-21') p) x;
set local statement_timeout = '${TOPE_DE_LA_SESION}';
select 'e_repetido|' || (retail.fn_correr_invariante((select (j ->> 'ronda')::uuid from r1), 'INV-21') ->> 'ya_estaba') || '|' ||
       (select count(*) from retail.invariantes_corridas c where c.corrida_id = (select (j ->> 'ronda')::uuid from r1) and c.invariante_id = 'INV-21');
-- El tope con que corrió el paso (lo lee quien llama, antes de entrar a la función) queda anotado en la ronda.
select 'e_tope|' || tope from retail.invariantes_rondas where id = (select (j ->> 'ronda')::uuid from r1);
-- Lo que no es de la ronda, o va con una parte que no le toca, se rechaza.
select 'e_ajena|' || pg_temp.intento($q$select retail.fn_correr_invariante((select (j ->> 'ronda')::uuid from r1), 'INV-99')$q$) || '|' ||
       pg_temp.intento($q$select retail.fn_correr_invariante((select (j ->> 'ronda')::uuid from r1), 'INV-02', '2026')$q$) || '|' ||
       pg_temp.intento($q$select retail.fn_correr_invariante(gen_random_uuid(), 'INV-02')$q$);
-- Se cierra con casi todo sin mirar: nada de eso queda «limpia».
select 'e_cierre|' || (e ->> 'errores') || '|' || (e ->> 'sin_mirar') || '|' || ((e ->> 'limpias')::integer + (e ->> 'violadas')::integer) || '|' ||
       (e ->> 'invariantes') || '|' || ((e ->> 'ultima_completa_en') is not distinct from (select completa from antes)) || '|' || (e ->> 'omitidas')
  from (select retail.fn_invariantes_cerrar_ronda((select (j ->> 'ronda')::uuid from r1)) e) x;
select 'e_mensaje|' || string_agg(distinct c.mensaje, '#')
  from retail.invariantes_corridas c where c.corrida_id = (select (j ->> 'ronda')::uuid from r1) and c.estado = 'error';
-- Cerrar otra vez no cambia nada; un paso sobre una ronda cerrada se rechaza.
select 'e_otra_vez|' || ((retail.fn_invariantes_cerrar_ronda((select (j ->> 'ronda')::uuid from r1)) ->> 'errores')) || '|' ||
       (select count(*) from retail.invariantes_corridas c where c.corrida_id = (select (j ->> 'ronda')::uuid from r1)) || '|' ||
       pg_temp.intento($q$select retail.fn_correr_invariante((select (j ->> 'ronda')::uuid from r1), 'INV-02')$q$);
-- Una ronda abandonada (la ruta se cayó a la mitad): estorba 10 minutos, no más, y queda sin cerrar como evidencia.
${ABRIR("r2")}
select 'e_estorba|' || (retail.fn_invariantes_abrir_ronda() ->> 'motivo');
update retail.invariantes_rondas set empezo_en = empezo_en - interval '11 minutes' where id = (select (j ->> 'ronda')::uuid from r2);
select 'e_vencida|' || pg_temp.intento($q$select retail.fn_correr_invariante((select (j ->> 'ronda')::uuid from r2), 'INV-02')$q$);
${ABRIR("r3")}
select 'e_sigue|' || (r3.j ->> 'ok') || '|' || (select termino_en is null from retail.invariantes_rondas where id = (select (j ->> 'ronda')::uuid from r2)) from r3;
-- Las rondas de antes de esta migración (filas sin ronda) no existen: cada fila tiene la suya, y la base no deja guardar una suelta.
select 'e_sueltas|' || (select count(*) from retail.invariantes_corridas c where not exists (select 1 from retail.invariantes_rondas x where x.id = c.corrida_id)) || '|' ||
       pg_temp.intento($q$insert into retail.invariantes_corridas (corrida_id, corrida_en, invariante_id, estado) values (gen_random_uuid(), now(), 'INV-02', 'limpia')$q$);
`);
  const L = r.lineas;
  const [ok, pasos, todas] = (L.e_abierta ?? "").split("|");
  esperar("E · abrir devuelve un paso por invariante", r.ok && ok === "true" && pasos === todas, r.ok ? L.e_abierta : r.error);
  esperar("E · con una ronda abierta, otra no arranca: ni por pasos ni de una sola llamada", L.e_dos === "ya_corriendo|ya_corriendo", L.e_dos);
  esperar("E · un paso mira su invariante y dice cuánto tardó", L.e_paso === "true|true|true", L.e_paso);
  esperar("E · el mismo paso otra vez no se mira dos veces", L.e_repetido === "true|1", L.e_repetido);
  esperar("E · el tope de tiempo con que corrió el paso queda anotado en la ronda (así se comprueba el de producción)", L.e_tope === "45s", L.e_tope);
  const [inexistente, parteDeMas, rondaAjena] = (L.e_ajena ?? "||").split("|");
  esperar("E · una invariante que no es de la ronda, una parte que no le toca o una ronda que no existe se rechazan",
    inexistente.includes("no es de esta ronda") && parteDeMas.includes("se mira entera") && rondaAjena.includes("no existe"), L.e_ajena);
  const [errores, sinMirar, miradas, invariantes, mismaCompleta, omitidas] = (L.e_cierre ?? "").split("|");
  esperar("E · lo que nadie miró al cerrar queda `error` y sin mirar, nunca `limpia`; las apagadas salen `omitida`; y la ronda no cuenta como completa",
    Number(errores) === 3 && sinMirar === "3" && miradas === "1" && invariantes === todas && mismaCompleta === "true" &&
      Number(omitidas) === Number(todas) - 4 && L.e_mensaje === "No corrió: la ronda se cerró antes de mirarla.", L);
  const [erroresOtraVez, filasOtraVez, pasoTardio] = (L.e_otra_vez ?? "||").split("|");
  esperar("E · cerrar dos veces es inofensivo, y un paso sobre una ronda cerrada se rechaza",
    erroresOtraVez === errores && filasOtraVez === todas && pasoTardio.includes("ya se cerró o venció"), L.e_otra_vez);
  esperar("E · una ronda abandonada estorba 10 minutos y no más: después se abre otra, sus pasos se rechazan y queda sin cerrar como evidencia",
    L.e_estorba === "ya_corriendo" && (L.e_vencida ?? "").includes("ya se cerró o venció") && L.e_sigue === "true|true", L);
  const [sueltas, insertarSuelta] = (L.e_sueltas ?? "|").split("|");
  esperar("E · ninguna fila del vigía queda sin su ronda (ni las de antes, ni una nueva: la base no la deja guardar)",
    sueltas === "0" && insertarSuelta.includes("invariantes_corridas_ronda_fkey"), L.e_sueltas);
}

// ───────────────────────────────── F. Quién puede ─────────────────────────────────
{
  const PUERTAS = `pg_temp.intento('select retail.fn_invariantes_abrir_ronda()') || '#' ||
       pg_temp.intento($q$select retail.fn_correr_invariante(gen_random_uuid(), 'INV-02')$q$) || '#' ||
       pg_temp.intento($q$select retail.fn_invariantes_cerrar_ronda(gen_random_uuid())$q$) || '#' ||
       pg_temp.intento($q$select * from retail.fn_foto_del_diario_distinta(current_date)$q$) || '#' ||
       pg_temp.intento('select count(*) from retail.invariantes_rondas')`;
  const r = correr(`
${POCAS}
${comoCuenta(MICAELA)}
select 'f_colaboradora|' || ${PUERTAS};
${comoNadie}
${comoCuenta(FELIPE)}
select 'f_admin|' || ${PUERTAS} || '#' || pg_temp.intento('select retail.fn_invariantes_estado()');
${comoNadie}
set local role anon;
select 'f_anon|' || ${PUERTAS};
${comoNadie}
${comoServicio}
select 'f_servicio|' || pg_temp.intento('select retail.fn_invariantes_abrir_ronda()') || '#' ||
       pg_temp.intento($q$select retail.fn_invariante_mirar('select 1 as x', array['x'])$q$) || '#' ||
       pg_temp.intento($q$select retail.fn_invariante_anotar(gen_random_uuid(), now(), 'INV-02', 'limpia', 0, '{}', null, 0)$q$);
${comoNadie}
select 'f_definicion|' || string_agg(p.proname || ':' || p.prosecdef || ':' || coalesce(array_to_string(p.proconfig, ','), ''), ';' order by p.proname)
  from pg_proc p where p.pronamespace = 'retail'::regnamespace
   and p.proname in ('fn_correr_invariantes', 'fn_correr_invariante', 'fn_invariantes_abrir_ronda', 'fn_invariantes_cerrar_ronda');
`);
  const L = r.lineas;
  const negadas = (linea) => (linea ?? "").split("#").slice(0, 5).every((m) => m.includes("permission denied"));
  esperar("F · una colaboradora no abre, no mira ni cierra una ronda, y no lee sus tablas", r.ok && negadas(L.f_colaboradora), r.ok ? L.f_colaboradora : r.error);
  esperar("F · el Admin tampoco (no es suyo: es del trabajo programado), pero sí ve el resumen",
    negadas(L.f_admin) && (L.f_admin ?? "").split("#")[5] === "ok", L.f_admin);
  esperar("F · sin sesión (anon) no se puede llamar nada", negadas(L.f_anon), L.f_anon);
  const [abrir, mirar, anotar] = (L.f_servicio ?? "##").split("#");
  esperar("F · la llave de servicio abre la ronda, pero no ejecuta las piezas internas (mirar y anotar sueltas)",
    abrir === "ok" && mirar.includes("permission denied") && anotar.includes("permission denied"), L.f_servicio);
  esperar("F · las puertas son `security definer` con su `search_path`, y las dos que miran llevan su tope de 60 s",
    L.f_definicion ===
      "fn_correr_invariante:true:search_path=retail, public, extensions,statement_timeout=60s;" +
      "fn_correr_invariantes:true:search_path=retail, public, extensions,statement_timeout=60s;" +
      "fn_invariantes_abrir_ronda:true:search_path=retail, public, extensions;" +
      "fn_invariantes_cerrar_ronda:true:search_path=retail, public, extensions", L.f_definicion);
}

// ───────────────────────────────── G. INV-23 en una pasada = la de antes ─────────────────────────────────
{
  // El cuerpo de `fn_stock_dueno_descuadres()` en main antes de 20261223010000 (20261027222000), con otro nombre: el oráculo.
  const ANTES = `
create function pg_temp.descuadres_antes()
returns table (variante_id uuid, ubicacion_id uuid, sububicacion_id uuid, motivo text)
language sql stable security definer set search_path = retail, public, extensions
as $f$
  with claves as (
    select s.variante_id, s.ubicacion_id, s.sububicacion_id from retail.stock s
    union
    select d.variante_id, d.ubicacion_id, d.sububicacion_id from retail.stock_dueno d)
  select k.variante_id, k.ubicacion_id, k.sububicacion_id,
         case when exists (select 1 from retail.fn_reparto_de_la_fila(k.variante_id, k.ubicacion_id, k.sububicacion_id) r
                            where r.cantidad < 0 or r.cantidad_apartada < 0 or r.cantidad_apartada > r.cantidad)
              then 'lo de los dueños pasa del stock de la fila'
              else 'hay reparto por dueño en una sede donde no operan dos empresas' end
    from claves k
   where exists (select 1 from retail.fn_reparto_de_la_fila(k.variante_id, k.ubicacion_id, k.sububicacion_id) r
                  where r.cantidad < 0 or r.cantidad_apartada < 0 or r.cantidad_apartada > r.cantidad)
      or (not retail.fn_sede_con_dos_empresas(k.ubicacion_id)
          and exists (select 1 from retail.stock_dueno d where d.variante_id = k.variante_id and d.ubicacion_id = k.ubicacion_id
                       and d.sububicacion_id is not distinct from k.sububicacion_id and (d.cantidad <> 0 or d.cantidad_apartada <> 0)))
$f$;`;
  const COMPARAR = (etiqueta) => `
select '${etiqueta}|' || (select md5(coalesce(string_agg(t::text, ';' order by t::text), '')) || ':' || count(*) from retail.fn_stock_dueno_descuadres() t)
       || '|' || (select md5(coalesce(string_agg(t::text, ';' order by t::text), '')) || ':' || count(*) from pg_temp.descuadres_antes() t);`;
  const r = correr(`
${ANTES}
${COMPARAR("g_sin_sembrar")}
-- Se siembra cada tipo de descuadre (y los repartos que SÍ cuadran), saltando los disparadores y los candados que hoy los impiden:
-- la función existe para lo que se cuele por un camino que los salte.
set local session_replication_role = replica;
alter table retail.stock_dueno drop constraint stock_dueno_apartada_valida, drop constraint stock_dueno_cantidad_no_negativa;
-- Qué empresas operan en cada tienda también lo arma la escena: el seed del CI no lo trae, y una base local puede traer cualquier reparto.
create temp table sedes on commit drop as
  select (select u.id from retail.ubicaciones u where u.tipo = 'tienda' and u.activo order by u.id limit 1) as dos,
         (select u.id from retail.ubicaciones u where u.tipo = 'tienda' and u.activo order by u.id offset 1 limit 1) as una,
         (select id from retail.empresas where clave = 'claure') as claure;
insert into retail.empresa_sedes (empresa_id, ubicacion_id)
select retail.fn_empresa_casa_id(), dos from sedes union all select retail.fn_empresa_casa_id(), una from sedes union all select claure, dos from sedes
on conflict do nothing;
delete from retail.empresa_sedes es using sedes s where es.ubicacion_id = s.una and es.empresa_id = s.claure;
-- Diez prendas por sede con una fila de stock propia de la prueba (10 unidades, 2 apartadas), con y sin sububicación.
create temp table f on commit drop as
  select v.id as variante_id, s.sede, s.nombre, (v.n % 2 = 0) as sin_sub, v.n
    from (select id, row_number() over (order by id) as n from retail.variantes order by id limit 10) v
   cross join (select dos as sede, 'dos' as nombre from sedes union all select una, 'una' from sedes) s;
delete from retail.stock s using f where s.variante_id = f.variante_id and s.ubicacion_id = f.sede;
delete from retail.stock_dueno d using f where d.variante_id = f.variante_id and d.ubicacion_id = f.sede;
insert into retail.stock (variante_id, ubicacion_id, sububicacion_id, cantidad, cantidad_apartada)
select f.variante_id, f.sede,
       case when f.sin_sub then null else (select sb.id from retail.sububicaciones sb where sb.ubicacion_id = f.sede order by sb.id limit 1) end, 10, 2
  from f where f.n <= 8;
insert into retail.stock_dueno (variante_id, ubicacion_id, sububicacion_id, empresa_id, cantidad, cantidad_apartada)
select f.variante_id, f.sede,
       case when f.sin_sub or f.n > 8 then null else (select sb.id from retail.sububicaciones sb where sb.ubicacion_id = f.sede order by sb.id limit 1) end,
       (select claure from sedes),
       case f.n when 1 then 10      -- todo de CLAURE, con lo apartado: cuadra (la casa queda en 0)
                when 2 then 4       -- parte de CLAURE, sin sububicación: cuadra
                when 3 then 15      -- CLAURE pasa del stock: la casa queda negativa
                when 4 then 15      -- lo mismo, sin sububicación
                when 5 then 3       -- CLAURE aparta más de lo apartado en la fila: el apartado de la casa queda negativo
                when 6 then -2      -- CLAURE en negativo
                when 7 then 1       -- CLAURE con más apartado que cantidad
                when 8 then 0       -- reparto en cero: cuadra en cualquier sede
                when 9 then 2       -- reparto SIN fila de stock: la casa queda negativa
                when 10 then 0      -- reparto en cero sin fila de stock: cuadra
       end,
       case f.n when 1 then 2 when 5 then 3 when 7 then 2 else 0 end
  from f;
select 'g_sedes|' || retail.fn_sede_con_dos_empresas(dos) || '|' || (not retail.fn_sede_con_dos_empresas(una)) || '|' ||
       (select count(*) from retail.stock_dueno d join f on f.variante_id = d.variante_id and f.sede = d.ubicacion_id) from sedes;
${COMPARAR("g_sembrado")}
select 'g_motivos|' || coalesce(string_agg(x.sede || ':' || x.motivo || ':' || x.n, ';' order by x.sede, x.motivo), '')
  from (select f.nombre as sede, case when t.motivo like 'lo de los%' then 'pasa' else 'sin_dos' end as motivo, count(*) as n
          from retail.fn_stock_dueno_descuadres() t join f on f.variante_id = t.variante_id and f.sede = t.ubicacion_id
         group by 1, 2) x;
-- CONTROL: una versión que olvida lo apartado (la tercera y la cuarta condición) tiene que dar OTRA respuesta que la de antes.
create or replace function retail.fn_stock_dueno_descuadres()
returns table (variante_id uuid, ubicacion_id uuid, sububicacion_id uuid, motivo text)
language sql stable security definer set search_path = retail, public, extensions
as $f$
  select k.variante_id, k.ubicacion_id, k.sububicacion_id, 'lo de los dueños pasa del stock de la fila'
    from (select s.variante_id, s.ubicacion_id, s.sububicacion_id, s.cantidad from retail.stock s) k
   where k.cantidad < coalesce((select sum(d.cantidad) from retail.stock_dueno d where d.variante_id = k.variante_id and d.ubicacion_id = k.ubicacion_id
                                   and d.sububicacion_id is not distinct from k.sububicacion_id), 0)
$f$;
${COMPARAR("g_control")}
`);
  const L = r.lineas;
  const iguales = (linea) => {
    const [nueva, antes] = (linea ?? "a|b").split("|");
    return nueva === antes && nueva.length > 32;
  };
  esperar("G · INV-23 en una pasada da las mismas filas que la de antes, con la base como está", r.ok && iguales(L.g_sin_sembrar), r.ok ? L.g_sin_sembrar : r.error);
  esperar("G · la escena tiene una tienda con dos empresas y otra con una, y los 20 repartos se sembraron", L.g_sedes === "true|true|20", L.g_sedes);
  esperar("G · …y las mismas filas con cada tipo de descuadre sembrado (con y sin sububicación, con y sin fila de stock)", iguales(L.g_sembrado), L.g_sembrado);
  // Con dos empresas: 3, 4, 5, 6, 7 y 9 pasan del stock. Con una: esas mismas pasan, y 1 y 2 (repartos que cuadran) no deberían existir ahí.
  esperar("G · …que son los que tienen que ser: 6 que pasan del stock en cada sede, y 2 repartos de más donde opera una sola empresa",
    L.g_motivos === "dos:pasa:6;una:pasa:6;una:sin_dos:2", L.g_motivos);
  esperar("G · CONTROL: una versión que olvida lo apartado da otra respuesta que la de antes (la comparación muerde)",
    L.g_control !== undefined && !iguales(L.g_control), L.g_control);
}

// ───────────────────────────────── H. Como la llama el cron (con safeupdate) ─────────────────────────────────
{
  // Solo `supabase_admin` puede cargar la librería. La llave de servicio corre la ronda; lo que se rompe y se arregla hace pasar por
  // cada escritura del vigía: la línea base, lo nuevo, y retirar lo conocido cuando deja de aparecer.
  const LINEA = `(select vi.id from retail.venta_items vi join retail.ventas v on v.id = vi.venta_id where v.estado = 'completada' order by vi.id limit 1)`;
  const INV02 = `(select c.estado || ':' || c.nuevas from retail.invariantes_corridas c where c.invariante_id = 'INV-02' order by c.corrida_en desc, c.id desc limit 1)`;
  const r = correr(`${POCAS}
load 'safeupdate';
update retail.venta_items set precio_unitario = precio_unitario + 5 where id = ${LINEA};
${comoServicio}
do $c$ begin perform retail.fn_correr_invariantes(); end $c$;
select 'h_base|' || ${INV02};
${comoNadie}
update retail.venta_items set precio_unitario = precio_unitario - 5 where id = ${LINEA};
${comoServicio}
do $c$ begin perform pg_temp.ronda_entera(); end $c$;
select 'h_arreglada|' || ${INV02} || '|' || (select count(*) from retail.invariantes_conocidas where invariante_id = 'INV-02' and resuelta_en is null);
${comoNadie}
update retail.venta_items set precio_unitario = precio_unitario + 5 where id = ${LINEA};
${comoServicio}
do $c$ begin perform pg_temp.ronda_entera(); end $c$;
select 'h_otra_vez|' || ${INV02} || '|' || (retail.fn_invariantes_estado() ->> 'sin_mirar');
select 'h_control|' || pg_temp.intento('update retail.invariantes_rondas set tope = tope');
`, "supabase_admin");
  const L = r.lineas;
  esperar("H · con `safeupdate` cargado (como el cron por PostgREST), la ronda de una sola llamada y las dos por pasos corren enteras",
    r.ok && L.h_base === "viola:0" && L.h_arreglada === "limpia:0|0" && L.h_otra_vez === "viola:1|0", r.ok ? L : r.error);
  esperar("H · CONTROL: en esa misma sesión, un UPDATE sin WHERE sí se rechaza (la librería está cargada de verdad)",
    /UPDATE requires a WHERE clause/.test(L.h_control ?? ""), L.h_control);
}

console.log(fallos ? `\n${fallos} de ${casos} caso(s) fallaron` : `\nTodo en verde (${casos} casos)`);
process.exit(fallos ? 1 : 0);
