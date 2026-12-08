#!/usr/bin/env node
/**
 * Prueba de ADR-0739 (actividad 9 de ADR-0733): lo que el Taller les vendió a las tiendas, para su teléfono (`20261208234000_ventas_del_taller.sql`).
 *
 * QUÉ CUBRE
 *   · Por tienda y en el mes: lo entregado, lo devuelto, lo cobrado con su costo, y lo que sigue a prueba (un saldo: cuenta lo de antes del mes).
 *   · Cada línea del Taller va a su tienda: por la línea de la tienda del mismo asiento (la venta interna, la vuelta) o por su movimiento (lo a
 *     prueba que se vendió).
 *   · Lo cobrado de todas las tiendas es la 7019 del Taller en el mes, al céntimo; lo a prueba, su 4697.
 *   · El gasto de un mes en una sola cifra, sin la planilla aparte; sin planilla, sin cifra.
 *   · Solo un Taller, y solo el líder o quien ve Producción parado en él (42501).
 *
 * CÓMO. Cada escena en su transacción con ROLLBACK. El asiento de la venta interna es una función falsa con cifras escritas a mano (`create or
 * replace`, que el ROLLBACK deshace), con un movimiento real en Lima para lo a prueba que se vendió.
 *
 * USO
 *   pnpm pruebas:ventas-del-taller
 */

import { execFileSync } from "node:child_process";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder
const MICAELA = "22222222-2222-4222-8222-000000000003"; // colaboradora — Tienda Trujillo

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
 * La escena (noviembre de 2026). A mano:
 *   Trujillo: en noviembre recibe 150 (120 pedido, 30 a prueba) y devuelve 30 (24 pagado, 6 a prueba). En octubre recibió 5 a prueba.
 *     entregado 150 · devuelto 30 · cobrado 120 − 24 = 96 · costo 40 − 8 = 32 · a prueba 30 − 6 + 5 = 29.
 *   Lima: recibe 50 a prueba y vende 20 de eso. entregado 50 · cobrado 20 · costo 8 · a prueba 50 − 20 = 30.
 *   La 7019 del Taller en noviembre: 120 + 20 − 24 = 116 = lo cobrado de las dos.
 */
const ESCENA = `
begin;
select id as taller from retail.ubicaciones where tipo = 'taller' order by created_at limit 1 \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as lim from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as variante from retail.variantes order by created_at limit 1 \\gset
-- La primera caja del Taller, en octubre: lo a prueba se cuenta desde ahí.
insert into retail.transferencias (ubicacion_origen_id, ubicacion_destino_id, created_at) values (:'taller', :'tru', '2026-10-02 10:00-05');
-- Un movimiento de verdad en Lima: la salida con que se vendió lo a prueba.
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad) values (:'variante', :'lim', 'salida', 1) returning id as salida_lima \\gset
select set_config('t.taller', :'taller', true), set_config('t.tru', :'tru', true), set_config('t.lim', :'lim', true), set_config('t.salida', :'salida_lima', true) \\g /dev/null
create or replace function retail.fn_asientos_venta_interna(p_desde date, p_hasta date, p_todo boolean, p_ubics uuid[])
returns table(f date, ubicacion_id uuid, asiento text, regla text, cuenta text, debe numeric, haber numeric, ot text, oid uuid, glosa text)
language sql stable as $f$
  with ids as (select '00000000-0000-4000-8000-0000000000a1'::uuid as a, '00000000-0000-4000-8000-0000000000b1'::uuid as b,
                      '00000000-0000-4000-8000-0000000000c1'::uuid as c, '00000000-0000-4000-8000-0000000000d1'::uuid as d),
  t as (select current_setting('t.taller')::uuid as taller, current_setting('t.tru')::uuid as tru, current_setting('t.lim')::uuid as lim,
               current_setting('t.salida')::uuid as salida)
  select v.f, v.u, 'falso', v.r, v.c, v.d, v.h, 'movimientos', v.o, 'falso'
    from ids, t, lateral (values
      -- Trujillo, noviembre: la caja (120 pedido + 30 a prueba).
      (date '2026-11-05', t.taller, 'venta_interna',    '7019', 0::numeric, 120::numeric, ids.a),
      (date '2026-11-05', t.taller, 'venta_interna',    '691',  40, 0, ids.a),
      (date '2026-11-05', t.taller, 'venta_interna',    '4697', 0, 30, ids.a),
      (date '2026-11-05', t.taller, 'venta_interna',    '2097', 10, 0, ids.a),
      (date '2026-11-05', t.taller, 'venta_interna',    '1699', 150, 0, ids.a),
      (date '2026-11-05', t.tru,    'venta_interna',    '1699', 0, 150, ids.a),
      (date '2026-11-05', t.tru,    'venta_interna',    '201',  150, 0, ids.a),
      -- Lima, noviembre: la caja, toda a prueba (50).
      (date '2026-11-06', t.taller, 'venta_interna',    '4697', 0, 50, ids.b),
      (date '2026-11-06', t.taller, 'venta_interna',    '2097', 20, 0, ids.b),
      (date '2026-11-06', t.taller, 'venta_interna',    '1699', 50, 0, ids.b),
      (date '2026-11-06', t.lim,    'venta_interna',    '1699', 0, 50, ids.b),
      -- Lima vende 20 de lo a prueba: solo líneas del Taller, en la salida de Lima.
      (date '2026-11-10', t.taller, 'venta_interna',    '4697', 20, 0, t.salida),
      (date '2026-11-10', t.taller, 'venta_interna',    '7019', 0, 20, t.salida),
      (date '2026-11-10', t.taller, 'venta_interna',    '691',  8, 0, t.salida),
      (date '2026-11-10', t.taller, 'venta_interna',    '2097', 0, 8, t.salida),
      -- Trujillo devuelve 30 (24 pagado, 6 a prueba): el asiento va en el movimiento del Taller.
      (date '2026-11-12', t.taller, 'vuelta_al_taller', '7019', 24, 0, ids.c),
      (date '2026-11-12', t.taller, 'vuelta_al_taller', '691',  0, 8, ids.c),
      (date '2026-11-12', t.taller, 'vuelta_al_taller', '4697', 6, 0, ids.c),
      (date '2026-11-12', t.taller, 'vuelta_al_taller', '1699', 0, 30, ids.c),
      (date '2026-11-12', t.tru,    'vuelta_al_taller', '1699', 30, 0, ids.c),
      (date '2026-11-12', t.tru,    'vuelta_al_taller', '201',  0, 30, ids.c),
      -- Trujillo, octubre: 5 a prueba (cuentan en el saldo) y 100 cobrados (no son de noviembre).
      (date '2026-10-20', t.taller, 'venta_interna',    '4697', 0, 5, ids.d),
      (date '2026-10-20', t.taller, 'venta_interna',    '7019', 0, 100, ids.d),
      (date '2026-10-20', t.tru,    'venta_interna',    '1699', 0, 105, ids.d)
    ) v(f, u, r, c, d, h, o)
   where v.f between p_desde and p_hasta
$f$;
${sesion(FELIPE)}
create temp table v on commit drop as select retail.fn_ventas_del_taller(:'taller', '2026-11-15') as j;
`;

const deTienda = (alias, campos) => `select ${campos.map((c) => `(f ->> '${c}')::numeric`).join(" || '|' || ")} from v, jsonb_array_elements(v.j -> 'por_tienda') f where f ->> 'tienda_id' = :'${alias}';`;

// 1. Por tienda.
{
  const r = correr(`${ESCENA}
${deTienda("tru", ["entregado", "devuelto", "cobrado", "costo", "a_prueba"])}
${deTienda("lim", ["entregado", "devuelto", "cobrado", "costo", "a_prueba"])}
select (j ->> 'mes') || '|' || (j ->> 'hasta') from v;`);
  const [tru, lim, mes] = lineas(r);
  esperar("Trujillo: entregó 150, devolvió 30, cobrado 96 (120 − 24), costo 32, a prueba 29 (con los 5 de octubre)", r.ok && tru === "150.00|30.00|96.00|32.00|29.00", r);
  esperar("Lima: entregó 50, cobrado 20 de lo a prueba que vendió (por su movimiento), costo 8, a prueba 30", r.ok && lim === "50.00|0.00|20.00|8.00|30.00", r);
  esperar("el mes es noviembre entero", r.ok && mes === "2026-11-01|2026-11-30", r);
}

// 2. Lo cobrado cuadra con la 7019 del Taller; lo a prueba, con su 4697.
{
  const r = correr(`${ESCENA}
select (select sum((f ->> 'cobrado')::numeric) from v, jsonb_array_elements(v.j -> 'por_tienda') f)
     = (select sum(x.haber - x.debe) from retail.fn_asientos_venta_interna('2026-11-01', '2026-11-30', true, null) x where x.ubicacion_id = :'taller' and x.cuenta = '7019');
select (select sum((f ->> 'a_prueba')::numeric) from v, jsonb_array_elements(v.j -> 'por_tienda') f)
     = (select sum(x.haber - x.debe) from retail.fn_asientos_venta_interna('2026-10-01', '2026-11-30', true, null) x where x.ubicacion_id = :'taller' and x.cuenta = '4697');`);
  const [cobrado, aPrueba] = lineas(r);
  esperar("lo cobrado de todas las tiendas es la 7019 del Taller en el mes (116)", r.ok && cobrado === "t", r);
  esperar("lo a prueba de todas es la 4697 del Taller (59)", r.ok && aPrueba === "t", r);
}

// 3. El gasto de un mes: una sola cifra, sin la planilla aparte.
{
  const r = correr(`${ESCENA}
select coalesce((j -> 'gasto_mes') ? 'planilla', false) from v;
select jsonb_typeof(j -> 'gasto_mes') in ('null', 'object') from v;`);
  const [conPlanilla, forma] = lineas(r);
  esperar("el gasto de un mes no trae la planilla aparte", r.ok && conPlanilla === "f", r);
  esperar("y es una cifra con sus fechas, o nada si no hay planilla", r.ok && forma === "t", r);
}

// 4. Permisos: solo un Taller, y solo quien ve Producción parado en él.
{
  const r = correr(`${ESCENA}
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_hint text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_hint = pg_exception_hint;
  return sqlstate || '|' || coalesce(v_hint, '');
end $f$;
select pg_temp.intento($q$select retail.fn_ventas_del_taller((select id from retail.ubicaciones where nombre = 'Tienda Trujillo'), null)$q$);
${sesion(MICAELA)}
select pg_temp.intento($q$select retail.fn_ventas_del_taller((select id from retail.ubicaciones where tipo = 'taller' order by created_at limit 1), null)$q$);`);
  const [tienda, micaela] = lineas(r);
  esperar("solo un Taller", r.ok && tienda === "P0001|solo_del_taller", r);
  esperar("una colaboradora de una tienda, sin Producción en el Taller, no lo ve (42501)", r.ok && micaela?.startsWith("42501|"), r);
}

console.log(`\n${casos - fallos}/${casos} casos en verde`);
if (fallos > 0) process.exit(1);
