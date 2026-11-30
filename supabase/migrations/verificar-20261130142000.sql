-- Verificación de 20261130142000_pedidos_web_mas_tiempo_y_reabrir.sql (ADR-0724) en producción. Solo lee: se pega en el SQL Editor
-- DESPUÉS de pegar la migración. Cada fila dice una comprobación y «ok» o «FALTA»; tienen que salir las 11 en «ok».
-- Si la migración no está pegada, no se cae: dice «FALTA» donde corresponde.
with nuevas(nombre, huella) as (values
  ('aplazar_pedido_web', 'ccb0070c49049242666878c367d53df3'),
  ('reabrir_pedido_web', '9ddb52b342714c70cff132bb0cd26131'),
  ('fn_pedido_web_extra', '991ab59f43cbef2473fcfc5abb07d19d'),
  ('fn_pedido_web_reabriendo', 'f9e9efc094ba319631f5733aa7a57659'),
  ('fn_pedido_web_por_que_no_reabrir', '49d98147ad56144ae41ca5e94407763d'),
  ('fn_pedido_web_prorrogas_de', '999ce70a3f3e375c529369da804755cd'),
  ('fn_pedido_web_prorroga_reglas', 'ad73091cac800f3bcc0b9cb14aef8e22')
), parchadas(nombre) as (values
  ('fn_pedidos_web_estado_hoy'), ('fn_cerrar_pedidos_web_vencidos'), ('fn_anular_pedidos_web_sin_pagar'),
  ('confirmar_pedido_web'), ('no_confirmar_pedido_web'), ('fn_pedido_web'), ('fn_pedidos_web_por_confirmar'),
  ('tienda_separadas_por_otros'), ('fn_clienta_tienda_online'), ('fn_cuenta_web_lo_que_frena')
), comprobaciones(n, que, bien) as (
  select 1, 'Las 7 funciones nuevas, con su huella', (
    select count(*) = 7 from nuevas x join pg_proc p on p.proname = x.nombre and p.pronamespace = 'retail'::regnamespace and md5(p.prosrc) = x.huella)
  union all
  select 2, 'Los 10 relojes suman el tiempo extra (la lista lo lee de estado_hoy: fila 4)', (
    select count(*) = 10 from parchadas x join pg_proc p on p.proname = x.nombre and p.pronamespace = 'retail'::regnamespace
     where position('fn_pedido_web_extra' in p.prosrc) > 0)
  union all
  select 3, 'El candado del pedido acepta reabrir solo con su constancia',
    coalesce(position('fn_pedido_web_reabriendo' in (select prosrc from pg_proc where oid = to_regprocedure('retail.fn_pedido_web_reglas()'))) > 0, false)
  union all
  select 4, 'La lectura de cada pedido y la lista devuelven pagar_hasta', (
    select count(*) = 2 from pg_proc p where p.pronamespace = 'retail'::regnamespace
       and p.proname in ('fn_pedidos_web_estado_hoy', 'fn_pedidos_web_sede') and pg_get_function_result(p.oid) like '%pagar_hasta%')
  union all
  select 5, 'Una sola firma de cada función tocada', not exists (
    select 1 from pg_proc p where p.pronamespace = 'retail'::regnamespace
       and p.proname in (select nombre from nuevas union all select nombre from parchadas union all values ('fn_pedido_web_reglas'), ('fn_pedidos_web_sede'))
     group by p.proname having count(*) > 1)
  union all
  select 6, 'Las columnas prorroga y prorroga_estado en pedidos_web', (
    select count(*) = 2 from information_schema.columns
     where table_schema = 'retail' and table_name = 'pedidos_web' and column_name in ('prorroga', 'prorroga_estado'))
  union all
  select 7, 'La constancia pedido_web_prorrogas, con RLS y sin políticas', coalesce((
    select c.relrowsecurity and not exists (select 1 from pg_policies where schemaname = 'retail' and tablename = 'pedido_web_prorrogas')
      from pg_class c where c.oid = to_regclass('retail.pedido_web_prorrogas')), false)
  union all
  select 8, 'Los disparadores del tiempo extra y de la constancia', (
    select count(*) = 3 from pg_trigger
     where not tgisinternal and tgname in ('pedidos_web_prorroga', 'pedido_web_prorrogas_sin_cambiar', 'pedido_web_prorrogas_sin_vaciar'))
  union all
  select 9, 'El ERP puede dar más tiempo y reabrir (authenticated)',
    coalesce(has_function_privilege('authenticated', to_regprocedure('retail.aplazar_pedido_web(uuid, integer)'), 'EXECUTE')
    and has_function_privilege('authenticated', to_regprocedure('retail.reabrir_pedido_web(uuid)'), 'EXECUTE'), false)
  union all
  select 10, 'Nadie de afuera ejecuta las nuevas (anon) ni las internas (authenticated)', not exists (
    select 1 from nuevas x join pg_proc p on p.proname = x.nombre and p.pronamespace = 'retail'::regnamespace
     where has_function_privilege('anon', p.oid, 'EXECUTE')
        or (x.nombre not in ('aplazar_pedido_web', 'reabrir_pedido_web') and has_function_privilege('authenticated', p.oid, 'EXECUTE')))
  union all
  select 11, 'Nadie todavía con tiempo extra (recién pegada)', coalesce((
    select (xpath('/row/n/text()', query_to_xml('select count(*) as n from retail.pedido_web_prorrogas', false, true, '')))[1]::text = '0'
     where to_regclass('retail.pedido_web_prorrogas') is not null), false)
)
select n, que, case when bien then 'ok' else 'FALTA' end as resultado from comprobaciones order by n;
