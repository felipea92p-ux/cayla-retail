-- Las cifras de dos meses cerrados, antes y después de pegar 20261224194000 (ADR-0777). Solo lee, y solo devuelve conteos y huellas: ningún monto.
-- Se corre DOS veces, igual, en el SQL Editor: antes de pegar la migración y después. Las dos respuestas tienen que salir idénticas, fila por fila.
-- Con las TIENDAS CERRADAS (la fila 0 lo dice): con las funciones de antes ocupa un núcleo de la base cerca de medio minuto; con las nuevas, segundos.
-- Las lee con la cuenta de un líder, tomada aquí dentro; no se escribe en ningún lado. Lo facturado que no llegó va dentro de la comprobación.
begin transaction read only;
set local statement_timeout = '170s';
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', (
  select p.auth_user_id from public.personas p join retail.colaboradores c on c.persona_id = p.id
   where p.auth_user_id is not null and p.estado = 'activo' and c.estado = 'activo' and c.rol = 'lider' order by p.id limit 1))::text, true);
with cierres(corte) as (values (date '2026-10-31'), (date '2026-11-30')),
lecturas(n, que, corte, fila) as (
  select 1, 'la comprobación del Balance', c.corte, x::text from cierres c cross join lateral retail.fn_conciliacion_contable(c.corte) x
  union all
  select 2, 'el Balance general', c.corte, x::text from cierres c cross join lateral retail.fn_balance_general(c.corte) x
  union all
  select 3, 'el Balance de cada sede', c.corte, x::text from cierres c cross join lateral retail.fn_balance_por_tienda(c.corte) x
  union all
  select 4, 'el dinero de cada cuenta', c.corte, x::text from cierres c cross join lateral retail.fn_bal_dinero(c.corte) x
  union all
  select 5, 'la mercadería, prenda por prenda', c.corte, x::text from cierres c cross join lateral retail.fn_bal_stock_lineas(c.corte, null) x
)
select 0 as n, 'cajas abiertas en las tiendas (tiene que ser 0)' as que, null::date as cierre, count(*) as filas, null::text as huella
  from retail.cajas k join retail.ubicaciones u on u.id = k.ubicacion_id where k.estado = 'abierta' and u.tipo = 'tienda'
union all
select l.n, l.que, l.corte, count(*), md5(string_agg(l.fila, '|' order by l.fila)) from lecturas l group by l.n, l.que, l.corte
order by 1, 3;
rollback;
