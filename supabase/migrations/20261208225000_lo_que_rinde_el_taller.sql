-- ============================================================================
-- 20261208225000_lo_que_rinde_el_taller.sql — CAYLA V2 (ADR-0739, actividad 8a de ADR-0733)
--
-- EL PROBLEMA PRIMERO.
--   El Balance de cada sede dice cuánto rinde cada sol metido en una tienda: la utilidad del mes ÷ lo invertido (su caja, su mercadería y sus
--   muebles, menos sus facturas). En el Taller decía «sin medir»: hasta la 3b no vendía, así que no había utilidad que dividir. Ahora vende a
--   las tiendas (ADR-0734), y Felipe decidió que decide también sus máquinas y su local (2026-12-04): es un centro de inversión. Para medirlo
--   así hacía falta contar todo lo que tiene metido, y la mitad no estaba en la cuenta: la tela y los avíos del estante, lo gastado en las
--   órdenes a medio hacer y lo que le costó lo que sigue a prueba en las tiendas (ADR-0738, 7b). Solo contaba sus máquinas y sus prendas.
--
-- QUÉ HACE (Felipe 2026-12-08: «todo lo suyo»).
--   1. `fn_balance_por_tienda_de` (y `fn_balance_por_tienda`) suma tres columnas, solo con cifra en un Taller: `telas` (cuenta 241, la tela y
--      los avíos del estante), `en_proceso` (231, las órdenes a medio hacer) y `a_prueba` (2097, lo que le costó lo que está a prueba en las
--      tiendas), cada una a su saldo en el diario al corte (saldo de arranque más lo asentado hasta ese día). Entran a lo invertido.
--   2. El Taller tiene su «rinde», con la misma cuenta que una tienda: la utilidad del mes ÷ lo invertido, a 4 decimales, si lo invertido es más
--      que cero.
--   3. El Balance de una sede (`fn_balance_general` con su sede) lista esas tres líneas cuando tienen cifra.
--
-- CONTRATO (Liskov)
--   PROMETE: lo invertido en una sede es su caja + su mercadería + sus muebles (menos lo depreciado) + su tela, sus órdenes a medio hacer y lo
--            que tiene a prueba − sus facturas; en una tienda las tres últimas son cero, así que nada cambia para ellas. Lo que los talleres
--            suman en esas tres columnas es el saldo de la 241, la 231 y la 2097 de CAYLA entera.
--   ASUME:   la 241, la 231 y la 2097 son solo del Taller (la tela, la ropa a medio hacer y lo que él mandó a prueba); el diario (`fn_bal_diario`)
--            y los saldos de arranque (`fn_saldos_iniciales_vigentes`) son la única fuente de esas tres cuentas.
--   NO HACE: no cambia el Balance de CAYLA ni la utilidad de nadie; no mide al Taller con otra regla (residual, contra una tasa): usa la misma
--            que las tiendas; no reparte el banco ni el capital.
--
-- DECIDÍ leer esas tres cuentas del diario. DESCARTÉ armarlas de nuevo con los lotes de tela y las órdenes, como la mercadería sale del stock:
-- la 241 y la 231 no tienen otro registro que el diario (el Balance general tampoco), y una segunda cuenta de lo mismo se separaría de la
-- primera sin que nadie lo viera. Cuesta leer el diario una vez más, solo si en la lista hay un Taller: los meses cerrados salen de su foto
-- (`diario_cerrado`) y solo el mes abierto se rearma. SE ROMPE SI el Resumen de CAYLA pasa de un segundo: el mes abierto se rearma dos veces
-- (el estado de resultados y esto); se guardaría el saldo de esas tres cuentas al cerrar el día.
-- DECIDÍ que una línea de esas cuentas que no es de un Taller (un gasto de tela anotado en una tienda o en la empresa, o un saldo de arranque)
-- vaya al primer Taller, el mismo que usan los pagos del Taller (20261107021000). DESCARTÉ dejarla donde se anotó: la tienda tendría tela que no
-- tiene y el Taller una tela negativa. SE ROMPE SI CAYLA abre un segundo Taller y le anota tela a una tienda: se la lleva el más antiguo.
-- DECIDÍ cambiar la firma (tres columnas al final). DESCARTÉ meterlas dentro de `mercaderia`: lo que lee la pantalla ya no podría separar las
-- prendas de la tela. SE ROMPE SI alguien vuelve a pegar 20261114005000: su `create or replace` de la firma vieja falla («cannot change return
-- type»); se vuelve a pegar esta después.
--
-- CÓMO VERIFICAR. pnpm pruebas:lo-que-rinde-el-taller (y pruebas:balance, pruebas:resumen-finanzas-por-partes, pruebas:finanzas-alcance-coherente).
-- CÓMO SE PEGA. Después de la 7c (20261208205000), en cualquier ventana: no lo lee nada de lo anterior. Una sola parte: borra y crea dos funciones
-- de lectura y reemplaza por ancla dos líneas de `fn_balance_general`. Sin políticas, sin `alter` de tablas, sin `drop trigger` y sin
-- `select … into` dentro de un texto entre comillas. Se puede pegar dos veces.
-- ============================================================================

-- Sin `set search_path` de sesión (decisión 19 de ADR-0734): todo lleva `retail.`.
set lock_timeout = '3s';

-- ---------- 1. El balance de cada sede, con lo que el Taller tiene metido fuera de sus prendas ----------
-- La firma cambia (tres columnas al final): `create or replace` no puede, así que se borran y se crean las dos. Nadie las referencia por
-- dependencia (las llaman funciones plpgsql y la web), así que el `drop` no arrastra nada.
drop function if exists retail.fn_balance_por_tienda(date);
drop function if exists retail.fn_balance_por_tienda_de(date, retail.fila_estado_resultados[], date, date, uuid);

create function retail.fn_balance_por_tienda_de(p_corte date, p_er retail.fila_estado_resultados[], p_er_desde date, p_er_hasta date, p_er_ubicacion uuid)
returns table(ubicacion_id uuid, nombre text, tipo text, caja numeric, caja_visible boolean, mercaderia numeric, activos_fijos numeric, activos_costo numeric, activos_depreciacion numeric, facturas_por_pagar numeric, invertido numeric, ventas_mes numeric, utilidad_mes numeric, rinde numeric, desde date, hasta date, planilla_visible boolean, telas numeric, en_proceso numeric, a_prueba numeric)
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
#variable_conflict use_column
declare
  v_corte date := coalesce(p_corte, retail.fn_hoy_lima());
  v_desde date := date_trunc('month', coalesce(p_corte, retail.fn_hoy_lima()))::date;
  v_lider boolean := retail.fn_ve_diario_de_todo();
  v_ubics uuid[] := retail.fn_diario_ubicaciones();
  v_ve_caja boolean := retail.fn_puede_gestionar_caja();
  -- 20261114005000: ¿quien llama ya armó este mismo estado de resultados (mismas fechas, misma sede)? Entonces se usa ese.
  v_usa_er boolean := p_er is not null and p_er_desde = v_desde and p_er_hasta = v_corte
                      and p_er_ubicacion is not distinct from (case when v_lider then null else v_ubics[1] end);
  -- 20261208225000: desde cuándo hay diario (el Balance general arranca ahí), y el Taller que se lleva lo que no se anotó en un Taller.
  v_arr date := retail.fn_fecha_de_arranque();
  v_primer_taller uuid := (select u.id from retail.ubicaciones u where u.tipo = 'taller' order by u.created_at limit 1);
begin
  if not v_lider and coalesce(cardinality(v_ubics), 0) = 0 then
    raise exception 'Ver lo que es de tu tienda necesita el módulo «Reportes financieros» en tu rol.' using errcode = '42501';
  end if;
  return query
  with
  un as materialized (
    select u.id, u.nombre, u.tipo from retail.ubicaciones u
     where u.tipo in ('tienda', 'taller') and u.id = any (v_ubics) and (u.activo or not v_lider)
  ),
  din as (select d.ubicacion_id, sum(d.saldo) as saldo, bool_or(d.tipo = 'cajon' and d.caja_abierta) as abierta
            from retail.fn_bal_dinero(v_corte) d where d.tipo in ('cajon', 'caja_fuerte') group by d.ubicacion_id),
  sto as (select s.ubicacion_id, s.valor from retail.fn_bal_stock(v_corte) s),
  act as (select a.ubicacion_id, sum(a.costo) as costo, sum(a.depreciacion) as dep from retail.fn_bal_activos(v_corte) a group by a.ubicacion_id),
  fac as (select f.ubicacion_id, f.saldo from retail.fn_bal_facturas_de_tienda(v_corte) f),
  er as (select e.ubicacion_id, e.ventas_netas, e.resultado, e.planilla_visible
           from unnest(p_er) e
          where v_usa_er and e.ubicacion_id is not null
         union all
         select e.ubicacion_id, e.ventas_netas, e.resultado, e.planilla_visible
           from retail.fn_estado_resultados(v_desde, v_corte, case when v_lider then null else v_ubics[1] end) e
          where not v_usa_er and e.ubicacion_id is not null),
  -- 20261208225000 (ADR-0739): la tela (241), las órdenes a medio hacer (231) y lo que está a prueba a su costo (2097), al corte, como las suma el
  -- Balance general: el saldo de arranque más el diario desde el arranque. Solo se lee si en la lista hay un Taller (si no, el filtro corta antes
  -- de llamar al diario). Una línea anotada fuera de un Taller (o sin sede) va al primero.
  tal as materialized (
    select coalesce(ut.id, v_primer_taller) as taller_id, z.cuenta, z.d
      from (
        select x.ubicacion_id, x.cuenta, x.debe - x.haber as d
          from retail.fn_bal_diario(coalesce(v_arr, v_corte), greatest(v_corte, coalesce(v_arr, v_corte))) x
         where v_arr is not null and v_corte >= v_arr - 1 and exists (select 1 from un where un.tipo = 'taller')
           and x.fecha <= v_corte and x.cuenta in ('241', '231', '2097')
        union all
        select null::uuid, v.cuenta, v.debe - v.haber
          from retail.fn_saldos_iniciales_vigentes() v
         where v_arr is not null and v_corte >= v_arr - 1 and exists (select 1 from un where un.tipo = 'taller')
           and v.cuenta in ('241', '231', '2097')
      ) z
      left join retail.ubicaciones ut on ut.id = z.ubicacion_id and ut.tipo = 'taller'
  ),
  tc as (
    select t.taller_id,
           coalesce(sum(t.d) filter (where t.cuenta = '241'), 0) as telas,
           coalesce(sum(t.d) filter (where t.cuenta = '231'), 0) as proceso,
           coalesce(sum(t.d) filter (where t.cuenta = '2097'), 0) as a_prueba
      from tal t
     group by t.taller_id
  ),
  base as (
    select un.id, un.nombre, un.tipo,
           -- El esperado de una caja abierta lo ve solo quien puede cerrarla (ADR-0186, como en Cuentas y dinero).
           case when coalesce(din.abierta, false) and v_corte >= retail.fn_hoy_lima() and not v_ve_caja then null
                else coalesce(din.saldo, 0) end as caja,
           coalesce(sto.valor, 0) as merc,
           coalesce(act.costo, 0) as costo, coalesce(act.dep, 0) as dep,
           coalesce(fac.saldo, 0) as fac,
           coalesce(tc.telas, 0) as telas, coalesce(tc.proceso, 0) as proceso, coalesce(tc.a_prueba, 0) as a_prueba,
           er.ventas_netas, er.resultado, coalesce(er.planilla_visible, false) as pv
      from un
      left join din on din.ubicacion_id = un.id
      left join sto on sto.ubicacion_id = un.id
      left join act on act.ubicacion_id = un.id
      left join fac on fac.ubicacion_id = un.id
      left join tc on tc.taller_id = un.id and un.tipo = 'taller'
      left join er on er.ubicacion_id = un.id
  ),
  inv as (
    select b.*, coalesce(b.caja, 0) + b.merc + b.costo - b.dep + b.telas + b.proceso + b.a_prueba - b.fac as invertido from base b
  )
  select b.id, b.nombre, b.tipo, b.caja, b.caja is not null, b.merc, b.costo - b.dep, b.costo, b.dep, b.fac,
         b.invertido,
         coalesce(b.ventas_netas, 0), coalesce(b.resultado, 0),
         -- La misma cuenta en una tienda y en el Taller (20261208225000: antes, solo en una tienda).
         case when b.invertido > 0 then round(coalesce(b.resultado, 0) / b.invertido, 4) end,
         v_desde, v_corte, b.pv,
         b.telas, b.proceso, b.a_prueba
    from inv b
   order by case b.tipo when 'tienda' then 1 else 2 end, b.nombre;
end $$;
comment on function retail.fn_balance_por_tienda_de(date, retail.fila_estado_resultados[], date, date, uuid) is
  'Lo que es de cada sede al corte: caja, mercadería, muebles, facturas, lo invertido y cuánto rinde (utilidad del mes ÷ lo invertido). En un Taller suma además su tela (241), sus órdenes a medio hacer (231) y lo que tiene a prueba en las tiendas (2097), leídos del diario (20261208225000, ADR-0739).';
revoke all on function retail.fn_balance_por_tienda_de(date, retail.fila_estado_resultados[], date, date, uuid) from public, anon, authenticated;

create function retail.fn_balance_por_tienda(p_corte date default null)
returns table(ubicacion_id uuid, nombre text, tipo text, caja numeric, caja_visible boolean, mercaderia numeric, activos_fijos numeric, activos_costo numeric, activos_depreciacion numeric, facturas_por_pagar numeric, invertido numeric, ventas_mes numeric, utilidad_mes numeric, rinde numeric, desde date, hasta date, planilla_visible boolean, telas numeric, en_proceso numeric, a_prueba numeric)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select * from retail.fn_balance_por_tienda_de(p_corte, null, null, null, null)
$$;
revoke all on function retail.fn_balance_por_tienda(date) from public, anon;
grant execute on function retail.fn_balance_por_tienda(date) to authenticated;

-- ---------- 2. El Balance de una sede lista lo que el Taller tiene fuera de sus prendas ----------
create or replace function pg_temp.reemplazar_20261208225000(p_firma text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $f$
declare
  v_def text;
  v_n integer;
begin
  v_def := pg_get_functiondef(p_firma::regprocedure);
  if position(p_nuevo in v_def) > 0 then
    return;
  end if;
  v_n := (length(v_def) - length(replace(v_def, p_viejo, ''))) / length(p_viejo);
  if v_n <> 1 then
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaba 1). Regenera el reemplazo desde su definición real.',
      p_firma, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

select pg_temp.reemplazar_20261208225000(
  'retail.fn_balance_general(date,uuid)',
  $v$        ('pasivo', '421', 'Su parte de las facturas por pagar', t.facturas_por_pagar, 4, '{}'::jsonb)$v$,
  $v$        -- 20261208225000 (ADR-0739): lo que el Taller tiene fuera de sus prendas, solo si tiene.
        ('activo', '241', 'Tela y avíos en el estante', t.telas, 3, '{}'::jsonb),
        ('activo', '231', 'Órdenes a medio hacer', t.en_proceso, 3, '{}'::jsonb),
        ('activo', '2097', 'Lo que le costó lo que está a prueba en las tiendas', t.a_prueba, 3, '{}'::jsonb),
        ('pasivo', '421', 'Su parte de las facturas por pagar', t.facturas_por_pagar, 4, '{}'::jsonb)$v$
);
select pg_temp.reemplazar_20261208225000(
  'retail.fn_balance_general(date,uuid)',
  $v$     where t.ubicacion_id = p_ubicacion_id;$v$,
  $v$     where t.ubicacion_id = p_ubicacion_id
       and (x.cuenta not in ('241', '231', '2097') or x.monto <> 0);$v$
);

reset lock_timeout;
