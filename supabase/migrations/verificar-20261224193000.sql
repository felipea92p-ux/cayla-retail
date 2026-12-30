-- Verificación de 20261224193000_lo_que_mueve_el_sistema_queda_escrito.sql (ADR-0776) en producción. Solo lee: se pega en el SQL Editor DESPUÉS de
-- pegar la migración. Cada fila dice una comprobación y «ok» o «FALTA»; tienen que salir las 10 en «ok». Si la migración no está pegada, no se cae:
-- dice «FALTA» donde corresponde. La 7 y la 8 miran lo que solo tiene producción (las líneas base del vigía y los 4 movimientos de la historia): en
-- una base local recién creada dicen «FALTA» aunque todo esté bien.
with funciones(firma, huella) as (values
  ('retail.fn_cerrar_apartado_de_separacion(uuid,text,uuid)', '3102ce24d41785348f6bf187db6b69cb'),
  ('retail.fn_vencer_separaciones_resumen(uuid)', '32785364c0c0d3608928c035cc510cb9'),
  ('retail.fn_vencer_apartados_de_todas()', '248ff237d681bebae54d5fe56cff062f'),
  ('retail.fn_anular_pedidos_web_sin_pagar(integer)', '1b320bc3eb48c3f33b5601b262620437'),
  ('retail.liberar_apartado(uuid,text)', 'b6c6bb316c4be456c4564f01c2671168'),
  ('retail.fn_movimientos(uuid,date,date,text,text,text,uuid,uuid,timestamptz,uuid,integer,uuid,uuid)', '804be00cecec6e792f2746efbd81ff64'),
  ('retail.eliminar_producto_con_historia(uuid)', '3cdf617f53e385ca9df630143cd7af7a')
), tabla(id) as (
  select to_regclass('retail.movimientos_automaticos')
), regla as (
  select sql, activa, linea_base_en, sql like '%movimientos_automaticos%' as nueva from retail.invariantes where id = 'INV-10'
), cuentas as (
  -- `query_to_xml` y no la tabla a secas: así, sin la migración, esta consulta no se cae.
  select (xpath('/row/declarados/text()', x))[1]::text::integer as declarados,
         (xpath('/row/antiguos/text()', x))[1]::text::integer as antiguos,
         (xpath('/row/con_persona/text()', x))[1]::text::integer as con_persona
    from (select query_to_xml('select count(*) as declarados, count(*) filter (where a.created_at <> m.created_at) as antiguos,
                                      count(*) filter (where m.usuario_id is not null) as con_persona
                                 from retail.movimientos_automaticos a join retail.movimientos m on m.id = a.movimiento_id', false, true, '') as x
           where (select id from tabla) is not null) q
), sin_explicar as (
  select (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from (%s) q', r.sql), false, true, '')))[1]::text::integer as n
    from regla r where not r.nueva or (select id from tabla) is not null
), comprobaciones(n, que, bien) as (
  select 1, 'La tabla de lo automático, con RLS y sin políticas', coalesce((
    select c.relrowsecurity and not exists (select 1 from pg_policies where schemaname = 'retail' and tablename = 'movimientos_automaticos')
      from pg_class c where c.oid = (select id from tabla)), false)
  union all
  select 2, 'Nadie de afuera la lee ni la escribe (anon, authenticated, service_role)', coalesce((
    select not bool_or(has_table_privilege(r, t.id, 'select') or has_table_privilege(r, t.id, 'insert') or has_table_privilege(r, t.id, 'update')
                       or has_table_privilege(r, t.id, 'delete'))
      from tabla t cross join unnest(array['anon', 'authenticated', 'service_role']) r where t.id is not null), false)
  union all
  select 3, 'El disparador que solo deja declarar al escribir, encendido', exists (
    select 1 from pg_trigger t where t.tgrelid = (select id from tabla) and t.tgname = 'movimientos_automaticos_solo_al_escribir' and t.tgenabled = 'O')
  union all
  select 4, 'Las 7 funciones, con su huella', (
    select count(*) = 7 from funciones f join pg_proc p on p.oid = to_regprocedure(f.firma) and md5(p.prosrc) = f.huella)
  union all
  select 5, 'Los dos trabajos programados se pueden correr (service_role)', coalesce(
    has_function_privilege('service_role', to_regprocedure('retail.fn_vencer_apartados_de_todas()'), 'execute')
    and has_function_privilege('service_role', to_regprocedure('retail.fn_cerrar_pedidos_web_sin_confirmar()'), 'execute'), false)
  union all
  select 6, 'INV-10 con su regla nueva, encendida y con su línea base fijada', coalesce((
    select nueva and activa and linea_base_en is not null from regla), false)
  union all
  select 7, 'Las otras 31 reglas del vigía siguen ahí, y ninguna otra perdió su línea base (3 no la tenían)', (
    select count(*) >= 32 and count(*) filter (where linea_base_en is null) <= 3 from retail.invariantes)
  union all
  select 8, 'Los 4 que el sistema ya había hecho quedaron reconocidos', coalesce((select antiguos >= 4 from cuentas), false)
  union all
  select 9, 'Ninguno declarado automático lo firmó una persona', coalesce((select con_persona = 0 from cuentas), false)
  union all
  select 10, 'INV-10, corrida ahora: ningún movimiento sin explicar', coalesce((select n = 0 from sin_explicar), false)
)
select n, que, case when bien then 'ok' else 'FALTA' end as resultado from comprobaciones order by n;
