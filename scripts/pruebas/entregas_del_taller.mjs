#!/usr/bin/env node
/**
 * Prueba de ADR-0739 (actividad 8c de ADR-0733): lo que el Taller le entrega a cada tienda (`20261208232000_entregas_del_taller_por_tienda.sql`).
 *
 * QUÉ CUBRE
 *   · Por tienda, lo entregado a su precio menos lo devuelto: la 1699 del lado de la tienda, de la venta interna y de la vuelta al Taller.
 *   · No cuenta el lado del Taller, otra regla, otra cuenta ni una línea sin sede.
 *   · Con el diario real de la base: lo que suman las tiendas es, al céntimo, lo que el Taller tiene en la 1699 por esas mismas reglas.
 *   · Sin el módulo de los números financieros, el permiso de siempre (42501).
 *
 * CÓMO. Cada escena en su transacción con ROLLBACK. En la primera, el diario es una función falsa con cifras escritas a mano (`create or
 * replace`, que el ROLLBACK deshace).
 *
 * USO
 *   pnpm pruebas:entregas-del-taller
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

const ESCENA = `
begin;
select id as taller from retail.ubicaciones where tipo = 'taller' order by created_at limit 1 \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as lim from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
`;

// 1. Con un diario escrito a mano: Trujillo recibe 300 y devuelve 50; Lima recibe 100. Lo demás no cuenta.
{
  const r = correr(`${ESCENA}
select set_config('t.taller', :'taller', true), set_config('t.tru', :'tru', true), set_config('t.lim', :'lim', true) \\g /dev/null
create or replace function retail.fn_diario(p_desde date, p_hasta date, p_ubicacion_id uuid default null)
returns table(fecha date, ubicacion_id uuid, asiento text, regla text, cuenta text, debe numeric, haber numeric, origen_tabla text, origen_id uuid, glosa text, congelado boolean)
language sql stable as $f$
  select v.f, v.u, 'falso', v.r, v.c, v.d, v.h, 'movimientos', gen_random_uuid(), 'falso', false
    from (values
      (date '2026-11-03', current_setting('t.tru')::uuid,    'venta_interna',    '1699', 0::numeric, 300::numeric),
      (date '2026-11-04', current_setting('t.tru')::uuid,    'vuelta_al_taller', '1699', 50, 0),
      (date '2026-11-05', current_setting('t.lim')::uuid,    'venta_interna',    '1699', 0, 100),
      (date '2026-11-03', current_setting('t.taller')::uuid, 'venta_interna',    '1699', 400, 0),
      (date '2026-11-06', current_setting('t.lim')::uuid,    'otra',             '1699', 0, 999),
      (date '2026-11-06', current_setting('t.lim')::uuid,    'venta_interna',    '201',  999, 0),
      (date '2026-11-06', null::uuid,                        'venta_interna',    '1699', 0, 999)
    ) v(f, u, r, c, d, h)
   where v.f between p_desde and p_hasta
$f$;
${sesion(FELIPE)}
select coalesce((select entregado from retail.fn_entregas_del_taller('2026-11-01', '2026-11-30') where tienda_id = :'tru'), -1);
select coalesce((select entregado from retail.fn_entregas_del_taller('2026-11-01', '2026-11-30') where tienda_id = :'lim'), -1);
select count(*) from retail.fn_entregas_del_taller('2026-11-01', '2026-11-30');
select count(*) from retail.fn_entregas_del_taller('2026-11-05', '2026-11-30') where tienda_id = :'tru';`);
  const [tru, lim, filas, fueraDeFecha] = lineas(r);
  esperar("Trujillo: lo entregado (300) menos lo devuelto (50) = 250", r.ok && Number(tru) === 250, r);
  esperar("Lima: 100; su línea de otra regla, de otra cuenta o sin sede no cuenta", r.ok && Number(lim) === 100, r);
  esperar("una fila por tienda, ninguna del Taller", r.ok && filas === "2", r);
  esperar("solo lo de las fechas pedidas", r.ok && fueraDeFecha === "0", r);
}

// 2. Con el diario real: las tiendas suman lo que el Taller tiene en la 1699 por esas reglas (los dos lados del mismo asiento).
{
  const r = correr(`${ESCENA}
${sesion(FELIPE)}
select coalesce((select sum(entregado) from retail.fn_entregas_del_taller('2026-01-01', '2030-12-31')), 0)
     = coalesce((select sum(d.debe - d.haber) from retail.fn_diario('2026-01-01', '2030-12-31', null) d
                  join retail.ubicaciones u on u.id = d.ubicacion_id and u.tipo = 'taller'
                 where d.cuenta = '1699' and d.regla in ('venta_interna', 'vuelta_al_taller')), 0);`);
  const [cuadra] = lineas(r);
  esperar("lo que suman las tiendas es lo que el Taller tiene en la 1699 (los dos lados del asiento)", r.ok && cuadra === "t", r);
}

// 3. Permisos: sin el módulo de los números financieros, el error de siempre.
{
  const r = correr(`${ESCENA}
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  return sqlstate;
end $f$;
delete from retail.rol_modulos where modulo = 'reportes_financieros' and rol_id = (select c.rol_id from retail.colaboradores c join public.personas p on p.id = c.persona_id where p.auth_user_id = '${MICAELA}');
${sesion(MICAELA)}
select pg_temp.intento($q$select * from retail.fn_entregas_del_taller('2026-11-01', '2026-11-30')$q$);`);
  const [estado] = lineas(r);
  esperar("sin «Reportes financieros» no se lee (42501)", r.ok && estado === "42501", r);
}

console.log(`\n${casos - fallos}/${casos} casos en verde`);
if (fallos > 0) process.exit(1);
