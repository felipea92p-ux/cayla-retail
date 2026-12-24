-- Verificación de 20261224194000_la_comprobacion_del_balance_a_tiempo.sql (ADR-0777) en producción. Solo lee: se pega en el SQL Editor DESPUÉS de
-- pegar la migración. Cada fila dice una comprobación y «ok» o «FALTA»; tienen que salir las 6 en «ok». Si la migración no está pegada, no se cae:
-- dice «FALTA» donde corresponde. No arma la comprobación: se puede correr con las tiendas vendiendo.
-- Que las cifras son las mismas lo dice la otra consulta: verificar-20261224194000-cifras.sql.
with funciones(firma, huella, interna) as (values
  ('retail.fn_bal_stock_lineas(date,uuid[])', '20cce33be330fd6e11d7b5153afd38ef', true),
  ('retail.fn_bal_por_recibir(date)', '753ef1ce813cce74d01b53c3f1ad9a82', true),
  ('retail.fn_bal_causas_mercaderia(date,date)', 'fe581838316a539288c73cae4350793d', true),
  ('retail.fn_bal_dinero(date)', 'ce180405959783375d2bca4b3a3b8a27', true),
  ('retail.fn_bal_dinero_de(date,retail.dinero_libro_armado)', '93407e8f59e034bff715f1544ae91916', true),
  ('retail.fn_bal_causas_dinero(date,date)', 'd3930f04d0ade56d3ea77d4adcfd46fa', true),
  ('retail.fn_bal_causas_dinero_de(date,date,retail.dinero_libro_armado)', 'a706cd67750df2597434e352ba207647', true),
  ('retail.fn_bal_otro_camino(date)', 'dc36e661e91a5f55ecf9ff36859e41db', true),
  ('retail.fn_bal_otro_camino_de(date,retail.dinero_libro_armado)', '99675e2172e86fc5c1056a56f05826fc', true),
  ('retail.fn_conciliacion_contable(date)', '66279ce01f2bb4589dcbcc48f80892b4', false)
), vivas as (
  select f.firma, f.huella, f.interna, p.oid, p.proname, p.prosrc, p.prosecdef, p.proconfig, p.provolatile
    from funciones f left join pg_proc p on p.oid = to_regprocedure(f.firma)
), comprobaciones(n, que, bien) as (
  select 1, 'Las 10 funciones, con su huella', (select count(*) = 10 from vivas v where md5(v.prosrc) = v.huella)
  union all
  select 2, 'Las 9 internas no las puede pedir nadie desde la web', coalesce((
    select count(*) = 9 and not bool_or(has_function_privilege('anon', v.oid, 'execute') or has_function_privilege('authenticated', v.oid, 'execute')
                                        or has_function_privilege('service_role', v.oid, 'execute'))
      from vivas v where v.interna and v.oid is not null), false)
  union all
  select 3, 'La comprobación la pide quien entró con su cuenta, y nadie sin sesión', coalesce((
    select has_function_privilege('authenticated', v.oid, 'execute') and not has_function_privilege('anon', v.oid, 'execute')
      from vivas v where not v.interna), false)
  union all
  select 4, 'Las 10 siguen siendo de solo lectura y con sus esquemas fijos; solo la comprobación corre como su dueño', coalesce((
    select count(*) = 10 and bool_and(v.provolatile = 's' and v.prosecdef = not v.interna and v.proconfig @> array['search_path=retail, public, extensions'])
      from vivas v where v.oid is not null), false)
  union all
  select 5, 'Una sola firma de cada función', not exists (
    select 1 from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname in (select v.proname from vivas v)
     group by p.proname having count(*) > 1)
  union all
  select 6, 'La comprobación pregunta primero si la cuenta ve las cifras de CAYLA entera', coalesce((
    select position('perform retail.fn_exigir_estados_financieros_de_todo()' in v.prosrc) between 1 and position('fn_dinero_libro_armar' in v.prosrc)
      from vivas v where not v.interna), false)
)
select n, que, case when bien then 'ok' else 'FALTA' end as resultado from comprobaciones order by n;
