#!/usr/bin/env node
/**
 * Los cobros de una caja por medio de pago y el total del POS (ADR-0740) — `fn_cobros_de_caja` y `anotar_cuadre_pos`.
 *
 * Verifica: cada cobro sale una vez, del primero al último, con su medio, su máquina, sus prendas y su boleta; una venta de dos medios deja
 * dos cobros; el efectivo de la lista es el de `fn_calcular_esperado_caja`; lo de tarjeta y QR es lo de `fn_resumen_caja`; una anulada sale
 * marcada y no suma; un cambio sale solo si paga el cliente; lo de otra caja no entra; el total del POS se guarda con lo que sumaba CAYLA,
 * la última anotación manda, repetirla no agrega nada y funciona con la caja ya cerrada; los montos y máquinas imposibles se rechazan; otra
 * tienda no lee ni anota; `anon` y la tabla directa, cerrados. Todo en una transacción con ROLLBACK.
 *
 * USO: pnpm pruebas:caja-cobros-y-cuadre-pos → necesita el stack local levantado.
 * Otra base: `PRUEBAS_BASE=mi_copia`. Otro contenedor: `PRUEBAS_CONTENEDOR=supabase_db_mi-proyecto`.
 */

import { execFileSync } from "node:child_process";

const CONTENEDOR = process.env.PRUEBAS_CONTENEDOR ?? "supabase_db_cayla-retail";
const BASE = process.env.PRUEBAS_BASE ?? "postgres";
const FELIPE = "22222222-2222-4222-8222-000000000001";
const MICAELA = "22222222-2222-4222-8222-000000000003";

const SQL = `
begin;
create temp table r (n serial, nombre text, ok boolean, detalle text) on commit drop;
grant all on r to authenticated; grant all on sequence r_n_seq to authenticated;
create function pg_temp.falla(p_sql text) returns text language plpgsql as $f$
begin execute p_sql; return 'no falló'; exception when others then return sqlerrm; end $f$;

select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as pf from public.personas where auth_user_id = '${FELIPE}' \\gset
-- La caja abierta de Trujillo se deja a un lado: la prueba arma la suya.
update retail.cajas set estado = 'cerrada', cerrada_en = clock_timestamp(), monto_cierre_real = monto_apertura, monto_cierre_sistema = monto_apertura,
       diferencia = 0, monto_fondo = monto_apertura where ubicacion_id = :'tru' and estado = 'abierta';
insert into retail.cajas (ubicacion_id, monto_apertura, abierta_por, abierta_en) values (:'tru', 100, :'pf', now() - interval '3 hours') returning id as caja \\gset
insert into retail.cajas (ubicacion_id, monto_apertura, abierta_por, abierta_en, estado, cerrada_en, monto_cierre_real, monto_cierre_sistema, diferencia, monto_fondo)
  values (:'tru', 100, :'pf', now() - interval '9 hours', 'cerrada', now() - interval '4 hours', 100, 100, 0, 100) returning id as caja_vieja \\gset

-- Máquinas propias de la prueba: la semilla del CI puede no traerlas en esta tienda.
select m.id as izi, m.cuenta_id as cta_izi from retail.pos_maquinas m where m.nombre = 'Izipay' \\gset
select m.id as ven, m.cuenta_id as cta_ven from retail.pos_maquinas m where m.nombre ilike 'Vendem%' \\gset
select id as v1 from retail.variantes order by id limit 1 \\gset

create temp table s (k text, id uuid default gen_random_uuid(), min int, caja uuid) on commit drop;
insert into s (k, min, caja) values ('qr1', 120, :'caja'), ('mixta', 90, :'caja'), ('tarjeta', 60, :'caja'), ('anulada', 30, :'caja'), ('vieja', 400, :'caja_vieja');
insert into retail.ventas (id, ubicacion_id, usuario_id, created_at, caja_id) select id, :'tru', :'pf', now() - make_interval(mins => min), caja from s;
insert into retail.venta_items (venta_id, variante_id, cantidad, precio_unitario, descuento_unitario, costo_unitario)
  select id, :'v1', case k when 'qr1' then 2 else 1 end, case k when 'qr1' then 40 when 'mixta' then 80 else 50 end, 0, 10 from s;
insert into retail.venta_pagos (venta_id, metodo, monto, cuenta_dinero_id)
  select id, x.m, x.v, x.c from s join (values ('qr1','qr',80.00,:'cta_izi'::uuid), ('mixta','efectivo',50.00,null), ('mixta','qr',30.00,:'cta_izi'::uuid),
    ('tarjeta','tarjeta',50.00,:'cta_ven'::uuid), ('anulada','qr',50.00,:'cta_izi'::uuid), ('vieja','qr',50.00,:'cta_izi'::uuid)) x(kk, m, v, c) on x.kk = s.k;
insert into retail.comprobantes (venta_id, ubicacion_id, tipo, serie, numero, total, estado) select id, :'tru', 'boleta', 'BP99', 900123, 80, 'pendiente' from s where k = 'qr1';
update retail.ventas set estado = 'anulada', anulado_en = now(), motivo_anulacion = 'prueba' where id = (select id from s where k = 'anulada');
select i.id as item from retail.venta_items i join s on s.id = i.venta_id where s.k = 'vieja' \\gset
insert into retail.cambios (venta_item_id, ubicacion_id, variante_nueva_id, cantidad, diferencia, metodo_pago_diferencia, usuario_id, created_at)
  values (:'item', :'tru', :'v1', 1, 15, 'qr', :'pf', now() - interval '10 minutes'), (:'item', :'tru', :'v1', 1, -5, 'qr', :'pf', now() - interval '9 minutes');

-- Un adelanto con tarjeta durante el turno y otro de ayer, que no es de esta caja.
insert into retail.separaciones (codigo, ubicacion_id, caja_id, clienta_nombres, clienta_apellidos, comprobante_tipo, creado_por, total, adelanto, vence_el, devolucion_medio, devolucion_numero)
  values ('AP-PRUEBA', :'tru', :'caja', 'Prueba', 'Prueba', 'boleta', :'pf', 100, 20, retail.fn_hoy_lima() + 7, 'yape', '999999999') returning id as sep \\gset
insert into retail.separacion_pagos (separacion_id, metodo, monto, created_at, cuenta_dinero_id) values (:'sep', 'tarjeta', 20, now() - interval '5 minutes', :'cta_ven'), (:'sep', 'tarjeta', 7, now() - interval '30 hours', :'cta_ven');

select set_config('request.jwt.claim.sub', '${FELIPE}', true), set_config('request.jwt.claims', '{"sub":"${FELIPE}","role":"authenticated"}', true) \\gset x_
set local role authenticated;
create temp table c on commit drop as select retail.fn_cobros_de_caja(:'caja') as j;
create temp table f on commit drop as
  select ord, e->>'origen' as origen, e->>'metodo' as metodo, (e->>'monto')::numeric as monto, e->>'maquina' as maquina, (e->>'prendas')::int as prendas, e->>'documento' as documento, (e->>'anulada')::boolean as anulada
    from c, jsonb_array_elements(c.j->'cobros') with ordinality x(e, ord);
insert into r (nombre, ok, detalle) select 'cada cobro sale una vez, del primero al último, y lo de otra caja no entra',
  string_agg(origen||':'||metodo||':'||monto, ',' order by ord) in ('venta:qr:80.00,venta:efectivo:50.00,venta:qr:30.00,venta:tarjeta:50.00,venta:qr:50.00,cambio:qr:15.00,apartado:tarjeta:20.00', 'venta:qr:80.00,venta:qr:30.00,venta:efectivo:50.00,venta:tarjeta:50.00,venta:qr:50.00,cambio:qr:15.00,apartado:tarjeta:20.00'),
  string_agg(origen||':'||metodo||':'||monto, ',' order by ord) from f;
insert into r (nombre, ok, detalle) select 'el primero dice sus prendas, su boleta y su máquina', prendas = 2 and documento = 'BP99-900123' and maquina = 'Izipay', f::text from f where ord = 1;
insert into r (nombre, ok, detalle) select 'la tarjeta dice su máquina', maquina ilike 'Vendem%', f::text from f where metodo = 'tarjeta' and origen = 'venta';
insert into r (nombre, ok, detalle) select 'el adelanto de un apartado sale con su código, y el de antes de abrir no', count(*) over () = 1 and documento = 'AP-PRUEBA' and maquina ilike 'Vendem%', f::text from f where origen = 'apartado';
insert into r (nombre, ok, detalle) select 'la anulada sale marcada, y solo ella', count(*) filter (where anulada) = 1 and bool_or(anulada and monto = 50 and metodo = 'qr'), string_agg(f::text, ' ') from f;
insert into r (nombre, ok, detalle) select 'tarjeta y QR de ventas suman lo mismo que el tablero de Caja',
  (select sum(monto) from f where origen='venta' and not anulada and metodo = 'qr') = (x->'por_metodo'->>'qr')::numeric and (select sum(monto) from f where origen='venta' and not anulada and metodo = 'tarjeta') = (x->'por_metodo'->>'tarjeta')::numeric, x::text
  from (select retail.fn_resumen_caja(:'caja') x) y;
insert into r (nombre, ok, detalle) select 'el efectivo es el que espera el cierre', (select sum(monto) from f where metodo='efectivo' and not anulada) = e.ventas_efectivo + e.cambios_efectivo, e::text from retail.fn_esperado_caja(:'caja') e;

insert into r (nombre, ok, detalle) select 'el total del POS se guarda junto a lo que sumaba CAYLA', retail.anotar_cuadre_pos(:'caja', jsonb_build_array(jsonb_build_object('maquina_id', :'izi', 'metodo', 'qr', 'monto', 120))) = 1, null;
insert into r (nombre, ok, detalle) select 'lo guardado se lee con la caja', q->>'monto_pos' = '120.00' and q->>'monto_sistema' = '125.00' and jsonb_array_length(retail.fn_cobros_de_caja(:'caja')->'cuadres') = 1, q::text from (select retail.fn_cobros_de_caja(:'caja')->'cuadres'->0 q) y;
insert into r (nombre, ok, detalle) select 'repetir lo mismo no agrega nada', retail.anotar_cuadre_pos(:'caja', jsonb_build_array(jsonb_build_object('maquina_id', :'izi', 'metodo', 'qr', 'monto', 120))) = 0, null;
reset role;
update retail.cajas set estado = 'cerrada', cerrada_en = clock_timestamp(), monto_cierre_real = 150, monto_cierre_sistema = 150, diferencia = 0, monto_fondo = 150 where id = :'caja';
set local role authenticated;
insert into r (nombre, ok, detalle) select 'con la caja cerrada se corrige, y manda la última', retail.anotar_cuadre_pos(:'caja', jsonb_build_array(jsonb_build_object('maquina_id', :'izi', 'metodo', 'qr', 'monto', 125))) = 1, null;
insert into r (nombre, ok, detalle) select 'la última anotación es la que se lee', retail.fn_cobros_de_caja(:'caja')->'cuadres'->0->>'monto_pos' = '125.00', null;
insert into r (nombre, ok, detalle) select 'rechaza '||n, m like '%'||e||'%', m from (values
  ('un monto negativo', '-1', 'qr', 'Escribe el total'), ('un monto que no es número', '"NaN"', 'qr', 'Escribe el total'), ('un medio que la máquina no cobra', '10', 'yape', 'no cobra con ese medio')) v(n, monto, metodo, e),
  lateral pg_temp.falla(format('select retail.anotar_cuadre_pos(%L, %L)', :'caja', format('[{"maquina_id":"%s","metodo":"%s","monto":%s}]', :'izi', metodo, monto))) m;
insert into r (nombre, ok, detalle) select 'rechaza una lista vacía', m like '%Falta el total%', m from pg_temp.falla(format('select retail.anotar_cuadre_pos(%L, ''[]'')', :'caja')) m;
insert into r (nombre, ok, detalle) select 'la tabla no se toca directo', m like '%permission denied%', m from pg_temp.falla('select * from retail.caja_cuadres_pos') m;
insert into r (nombre, ok, detalle) select 'la lectura sin candado no se llama desde afuera', m like '%permission denied%', m from pg_temp.falla(format('select * from retail.fn_cobros_de_caja_base(%L)', :'caja')) m;

-- Otra tienda: Micaela es de Trujillo, la caja es de Lima.
reset role;
select coalesce((select id from retail.cajas where ubicacion_id = :'lima' limit 1), gen_random_uuid()) as caja_lima \\gset
insert into retail.cajas (id, ubicacion_id, monto_apertura, abierta_por) select :'caja_lima', :'lima', 100, :'pf' where not exists (select 1 from retail.cajas where id = :'caja_lima');
select set_config('request.jwt.claim.sub', '${MICAELA}', true), set_config('request.jwt.claims', '{"sub":"${MICAELA}","role":"authenticated"}', true) \\gset x_
set local role authenticated;
insert into r (nombre, ok, detalle) select 'otra tienda no lee los cobros', m like '%No tienes permiso%', m from pg_temp.falla(format('select retail.fn_cobros_de_caja(%L)', :'caja_lima')) m;
insert into r (nombre, ok, detalle) select 'otra tienda no anota el POS', m ~ 'No tienes permiso|Solo quien puede', m from pg_temp.falla(format('select retail.anotar_cuadre_pos(%L, %L)', :'caja_lima', format('[{"maquina_id":"%s","metodo":"qr","monto":1}]', :'izi'))) m;
reset role;
set local role anon;
select pg_temp.falla(format('select retail.fn_cobros_de_caja(%L)', :'caja')) as anon_msg \\gset
reset role;
insert into r (nombre, ok, detalle) values ('anon no llama', :'anon_msg' like '%permission denied%', :'anon_msg');
select case when ok then '✓ ' else '✗ ' end || nombre || case when ok then '' else E'\\n    ' || coalesce(detalle, '(null)') end from r order by n;
rollback;
`;

const salida = execFileSync("docker", ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-f", "-"], {
  input: SQL,
  encoding: "utf8",
  maxBuffer: 16 * 1024 * 1024,
});
console.log(salida.trim());
const bien = (salida.match(/^✓/gm) ?? []).length;
const ESPERADAS = 21;
if (salida.includes("✗") || bien !== ESPERADAS) {
  console.error(`\n${bien} de ${ESPERADAS} comprobaciones pasaron.`);
  process.exit(1);
}
console.log(`\n${bien} comprobaciones, todas bien.`);
