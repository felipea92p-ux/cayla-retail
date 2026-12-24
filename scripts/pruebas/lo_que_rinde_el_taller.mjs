#!/usr/bin/env node
/**
 * Prueba de ADR-0739 (actividad 8a de ADR-0733): cuánto rinde el Taller en el Balance (`20261208225000_lo_que_rinde_el_taller.sql`).
 *
 * QUÉ CUBRE
 *   · El Taller suma a lo invertido su tela (241), sus órdenes a medio hacer (231) y lo que tiene a prueba en las tiendas (2097), al corte:
 *     saldo de arranque + diario desde el arranque, sin lo de después del corte ni de otras cuentas.
 *   · Una línea de esas cuentas anotada fuera de un Taller (en una tienda o sin sede) y el saldo de arranque van al primer Taller; la de un
 *     segundo Taller, a ese. Lo que los talleres suman es el saldo de las tres cuentas de CAYLA entera.
 *   · El Taller tiene su «rinde» con la misma cuenta que una tienda; en una tienda nada cambia.
 *   · El diario del mes se lee UNA vez, para la utilidad y para lo del Taller (ADR-0774). Lo de antes del mes, solo si en la lista hay un Taller y
 *     hay arranque.
 *   · El Balance de una sede lista esas tres líneas cuando tienen cifra; el Resumen las trae en su parte `balance`.
 *   · CONTROL: con la regla vieja («cada línea donde se anotó») la prueba ve la diferencia.
 *
 * CÓMO. Cada escena en su transacción con ROLLBACK. Dentro, el diario, el arranque y sus saldos son funciones falsas con cifras escritas a
 * mano (`create or replace`, que el ROLLBACK deshace): así cada número esperado se calcula a mano y la prueba no depende de lo que haya en la
 * base. El diario falso (`fn_diario`, de donde salen el mes armado y lo de antes) anota en `t.diario` las fechas de cada lectura.
 *
 * USO
 *   pnpm pruebas:lo-que-rinde-el-taller
 */

import { execFileSync } from "node:child_process";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }
  );
}
function correr(sql) {
  try {
    return { ok: true, salida: psql(`${sql}\nrollback;\n`).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}
const sesion = (id) => `set local request.jwt.claim.sub = '${id}';
set local request.jwt.claims = '{"sub":"${id}","role":"authenticated"}';
`;

let fallos = 0;
let casos = 0;
function esperar(nombre, ok, resultado) {
  casos++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (resultado) console.log(`    ${JSON.stringify(resultado).slice(0, 1500)}`);
  }
}
const lineas = (r) => (r.ok ? r.salida.split("\n").filter((l) => l.length > 0) : []);

/**
 * La escena: un segundo Taller, más nuevo que el del seed; el arranque el 1 de noviembre de 2026 con saldo en la 241 (10) y la 231 (5); y un
 * diario falso. Corte: 15 de noviembre. A mano, en el Taller del seed (el primero):
 *   tela = 10 (arranque) + 100 (anotada en él) + 50 (sin sede) − 30 (anotada en Trujillo) = 130; lo del 20 de noviembre queda fuera.
 *   órdenes a medio hacer = 5 (arranque) + 80 = 85.   a prueba = 40.   La 201 no cuenta.
 * En el segundo Taller: órdenes a medio hacer = 25. Las tres cuentas de CAYLA suman 130 + 85 + 40 + 25 = 280.
 */
const ESCENA = `
begin;
select id as taller from retail.ubicaciones where tipo = 'taller' order by created_at limit 1 \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
insert into retail.ubicaciones (nombre, tipo) values ('Zz Taller Dos', 'taller') returning id as taller2 \\gset
select set_config('t.taller', :'taller', true), set_config('t.taller2', :'taller2', true), set_config('t.tru', :'tru', true) \\g /dev/null
create or replace function retail.fn_fecha_de_arranque() returns date language sql stable as $f$
  select nullif(current_setting('t.arranque', true), '')::date
$f$;
select set_config('t.arranque', '2026-11-01', true) \\g /dev/null
create or replace function retail.fn_saldos_iniciales_vigentes()
returns table (id uuid, fecha date, cuenta text, debe numeric, haber numeric, origen text, nota text)
language sql stable as $f$
  select gen_random_uuid(), date '2026-11-01', c, d, h, 'manual', null::text
    from (values ('241', 10::numeric, 0::numeric), ('231', 5, 0), ('101', 1000, 0)) v(c, d, h)
$f$;
create or replace function retail.fn_diario(p_desde date, p_hasta date, p_ubicacion_id uuid default null)
returns table (fecha date, ubicacion_id uuid, asiento text, regla text, cuenta text, debe numeric, haber numeric, origen_tabla text, origen_id uuid, glosa text, congelado boolean)
language plpgsql stable as $f$
begin
  perform set_config('t.diario', coalesce(current_setting('t.diario', true), '') || to_char(p_desde, 'MMDD') || '-' || to_char(p_hasta, 'MMDD') || ' ', true);
  return query
  select v.f, v.u, 'falso:' || v.n, 'falso', v.c, v.d, v.h, 'falso', null::uuid, 'falso', false
    from (values
      (1, date '2026-11-05', current_setting('t.taller')::uuid,  '241',  100::numeric, 0::numeric),
      (2, date '2026-11-06', null::uuid,                         '241',  50, 0),
      (3, date '2026-11-07', current_setting('t.tru')::uuid,     '241',  0, 30),
      (4, date '2026-11-08', current_setting('t.taller')::uuid,  '231',  80, 0),
      (5, date '2026-11-09', current_setting('t.taller')::uuid,  '2097', 40, 0),
      (6, date '2026-11-10', current_setting('t.taller')::uuid,  '201',  999, 0),
      (7, date '2026-11-11', current_setting('t.taller2')::uuid, '231',  25, 0),
      (8, date '2026-11-20', current_setting('t.taller')::uuid,  '241',  7, 0)
    ) v(n, f, u, c, d, h)
   where v.f between p_desde and p_hasta;
end $f$;
${sesion(FELIPE)}
`;

// 1. Lo que tiene metido cada Taller, al corte.
{
  const r = correr(`${ESCENA}
create temp table b on commit drop as select * from retail.fn_balance_por_tienda('2026-11-15');
select telas || '|' || en_proceso || '|' || a_prueba from b where ubicacion_id = :'taller';
select telas || '|' || en_proceso || '|' || a_prueba from b where ubicacion_id = :'taller2';
select count(*) from b where tipo = 'tienda' and (telas <> 0 or en_proceso <> 0 or a_prueba <> 0);
select sum(telas + en_proceso + a_prueba) from b where tipo = 'taller';
select current_setting('t.diario', true);`);
  const [primero, segundo, tiendasConAlgo, total, leido] = lineas(r);
  esperar("el primer Taller: tela 130 (arranque, lo suyo, lo sin sede y lo de Trujillo), órdenes 85, a prueba 40; lo de después del corte y la 201 no cuentan", r.ok && primero === "130|85|40", r);
  esperar("el segundo Taller: solo lo anotado en él (25 en órdenes a medio hacer)", r.ok && segundo === "0|25|0", r);
  esperar("ninguna tienda tiene tela, órdenes ni nada a prueba", r.ok && tiendasConAlgo === "0", r);
  esperar("lo que suman los talleres es el saldo de las tres cuentas de CAYLA (280)", r.ok && Number(total) === 280, r);
  esperar("el diario se lee una sola vez: el mes, para la utilidad y para lo del Taller", r.ok && leido === "1101-1115", r);
}

// 2. Lo invertido y el rinde: la misma cuenta en una tienda y en el Taller.
{
  const r = correr(`${ESCENA}
create temp table b on commit drop as select * from retail.fn_balance_por_tienda('2026-11-15');
select invertido - (coalesce(caja, 0) + mercaderia + activos_fijos - facturas_por_pagar) from b where ubicacion_id = :'taller';
select bool_and(invertido = coalesce(caja, 0) + mercaderia + activos_fijos - facturas_por_pagar) from b where tipo = 'tienda';
select bool_and(rinde is not distinct from case when invertido > 0 then round(utilidad_mes / invertido, 4) end) from b;
select rinde is not null from b where ubicacion_id = :'taller';`);
  const [extra, tiendasIgual, rindeRegla, tallerRinde] = lineas(r);
  esperar("lo invertido del Taller suma su tela, sus órdenes y lo que tiene a prueba (130 + 85 + 40 = 255)", r.ok && Number(extra) === 255, r);
  esperar("en una tienda lo invertido es lo de siempre: caja + mercadería + muebles − facturas", r.ok && tiendasIgual === "t", r);
  esperar("el rinde es la utilidad del mes ÷ lo invertido, en una tienda y en el Taller", r.ok && rindeRegla === "t", r);
  esperar("el Taller tiene su rinde (ya no «sin medir»)", r.ok && tallerRinde === "t", r);
}

// 3. Sin un Taller en la lista, o sin arranque, del diario solo se lee el mes (la utilidad): lo de antes, no. (Con «Reportes financieros» una colaboradora ve todas las sedes, como
//    el líder: la lista queda sin Taller cuando no hay uno activo.)
{
  const r = correr(`${ESCENA}
-- El arranque, doce días antes del mes: con un Taller en la lista hay que leer también esos días.
select set_config('t.arranque', '2026-10-20', true) \\g /dev/null
select count(*) from retail.fn_balance_por_tienda('2026-11-15');
select '[' || coalesce(current_setting('t.diario', true), '') || ']';
select set_config('t.diario', '', true) \\g /dev/null
update retail.ubicaciones set activo = false where tipo = 'taller';
select count(*) || '|' || bool_and(tipo = 'tienda') from retail.fn_balance_por_tienda('2026-11-15');
select '[' || coalesce(current_setting('t.diario', true), '') || ']';
update retail.ubicaciones set activo = true where id = :'taller';
select set_config('t.diario', '', true) \\g /dev/null
select set_config('t.arranque', '', true) \\g /dev/null
select telas || '|' || en_proceso || '|' || a_prueba from retail.fn_balance_por_tienda('2026-11-15') where ubicacion_id = :'taller';
select '[' || coalesce(current_setting('t.diario', true), '') || ']';`);
  const [, leidoConTaller, soloTiendas, leidoSinTaller, sinArranque, leidoSinArranque] = lineas(r);
  esperar("con un Taller y el arranque antes del mes: el mes una vez, y aparte solo los días de antes", r.ok && leidoConTaller === "[1101-1115 1020-1031 ]", r);
  esperar("sin un Taller activo, la lista es solo de tiendas", r.ok && /^\d+\|(t|true)$/.test(soloTiendas ?? ""), r);
  esperar("y lo de antes del mes no se lee", r.ok && leidoSinTaller === "[1101-1115 ]", r);
  esperar("sin arranque, el Taller no suma nada fuera de sus prendas", r.ok && sinArranque === "0|0|0", r);
  esperar("y lo de antes del mes tampoco se lee", r.ok && leidoSinArranque === "[1101-1115 ]", r);
}

// 4. El Balance de una sede y el Resumen.
{
  const r = correr(`${ESCENA}
select string_agg(cuenta || '=' || monto, ',' order by cuenta) from retail.fn_balance_general('2026-11-15', :'taller') where cuenta in ('241', '231', '2097');
select count(*) from retail.fn_balance_general('2026-11-15', :'tru') where cuenta in ('241', '231', '2097');
select string_agg(cuenta, ',' order by orden, cuenta) from retail.fn_balance_general('2026-11-15', :'taller');
select (f ->> 'telas')::numeric || '|' || (f ->> 'en_proceso')::numeric || '|' || (f ->> 'a_prueba')::numeric
  from jsonb_array_elements(retail.fn_resumen_finanzas_partes(null, false, array['balance']) -> 'balance' -> 'filas') f
 where f ->> 'ubicacion_id' = :'taller';`);
  const [delTaller, deTienda, orden, resumen] = lineas(r);
  esperar("el Balance del Taller lista su tela, sus órdenes y lo que tiene a prueba", r.ok && delTaller === "2097=40,231=85,241=130", r);
  esperar("el de una tienda no las lista (no tiene)", r.ok && deTienda === "0", r);
  esperar("van después de la mercadería y antes de las facturas", r.ok && /^101,201,(2097|231|241),(2097|231|241),(2097|231|241),33,421$/.test(orden), r);
  // Hoy (después del 20 de noviembre) entra también la tela del 20: 137.
  esperar("el Resumen trae las tres cifras del Taller a hoy en su parte «balance»", r.ok && resumen === "137|85|40", r);
}

// 5. CONTROL: con la regla vieja (cada línea donde se anotó, sin arranque) la prueba ve la diferencia.
{
  const r = correr(`${ESCENA}
reset role;
do $c$
declare v text := pg_get_functiondef('retail.fn_balance_por_tienda_de(date,retail.fila_estado_resultados[],date,date,uuid,retail.diario_armado)'::regprocedure);
begin
  if position('coalesce(ut.id, v_primer_taller)' in v) = 0 then raise exception 'el control no encontró la regla'; end if;
  execute replace(v, 'coalesce(ut.id, v_primer_taller)', 'ut.id');
end $c$;
${sesion(FELIPE)}
select telas || '|' || en_proceso || '|' || a_prueba from retail.fn_balance_por_tienda('2026-11-15') where ubicacion_id = :'taller';`);
  const [mutado] = lineas(r);
  esperar("CONTROL: sin mandar al primer Taller lo anotado fuera de uno, su tela ya no es 130 (la prueba ve la regresión)", r.ok && mutado !== undefined && mutado !== "130|85|40", r);
}

console.log(`\n${casos - fallos}/${casos} casos en verde`);
if (fallos > 0) process.exit(1);
