-- ============================================================================
-- 20261208234000_ventas_del_taller.sql — CAYLA V2 (ADR-0739, actividad 9 de ADR-0733)
--
-- EL PROBLEMA PRIMERO.
--   Desde la 3b el Taller les vende a las tiendas, y desde la 7b cobra lo pedido al recibirse y lo de más cuando se vende. Pero la gente del Taller
--   no tenía dónde verlo: lo que vendió vive en Finanzas, que pide «Reportes financieros», y en su teléfono solo tienen Producción. Felipe decidió
--   (2026-12-08) que vean ventas y cobros: cuánto le entregaron a cada tienda, cuánto ya cobraron, cuánto sigue a prueba, lo devuelto y si les
--   alcanza para su mes, sin sus gastos uno por uno.
--
-- QUÉ HACE.
--   `fn_ventas_del_taller(taller, mes)`: con el permiso de Producción (el líder, o quien ve Producción parado en ese Taller), por tienda y en el mes:
--     · entregado: lo que el Taller le entregó a su precio (la 1699 del lado de la tienda, de la venta interna);
--     · devuelto: lo que la tienda le devolvió (la 1699 del lado de la tienda, de la vuelta);
--     · cobrado y su costo: la venta del Taller (la 7019) y lo que le costó (la 691), de lo pedido, de lo a prueba que se vendió y menos lo devuelto;
--     · a prueba: lo que sigue a prueba hoy en esa tienda, a su precio (la 4697, desde la primera caja).
--   Y el gasto de un mes del Taller en una sola cifra (la planilla del último período cerrado más sus gastos de esas fechas, la regla del precio
--   sugerido), sin la planilla aparte: con eso la pantalla dice si lo cobrado alcanza.
--   Todo sale del mismo asiento de la venta interna (`fn_asientos_venta_interna`): son las mismas cifras que el estado de resultados del Taller.
--
-- CONTRATO (Liskov)
--   PROMETE: lo cobrado de todas las tiendas es la venta del Taller en el mes (su 7019), al céntimo; lo a prueba es su 4697. Solo lectura.
--   ASUME:   el asiento de la venta interna de la 3b, la 3c, la 7b y la 7c; una línea del lado del Taller dice de qué tienda es por su movimiento o por
--            la línea de la tienda del mismo asiento.
--   NO HACE: no da los gastos uno por uno ni la planilla (Felipe, 2026-12-08); no da el resultado del Taller (eso es Finanzas).
--
-- DECIDÍ una lectura propia con el permiso de Producción. DESCARTÉ darle «Reportes financieros» a la gente del Taller: vería el estado de resultados
-- de todas las sedes y la planilla. SE ROMPE SI el asiento de la venta interna cambia de forma (otra regla que no deja su línea de la tienda ni un
-- movimiento de la tienda): esa línea quedaría sin tienda y no se contaría; la prueba compara lo cobrado con la 7019 para verlo.
-- DECIDÍ el gasto como el del precio sugerido (el último período con planilla), no el del mes en curso. DESCARTÉ el del mes en curso: a mitad de mes
-- la planilla no está y el gasto saldría bajísimo, y «ya te alcanza» sería falso. SE ROMPE SI la planilla deja de llegar: no hay cifra, y la
-- pantalla dice que no puede decir si alcanza.
--
-- CÓMO VERIFICAR. pnpm pruebas:ventas-del-taller.
-- CÓMO SE PEGA. Después de la 7c (20261208205000), en cualquier ventana. Una sola parte: crea una función de lectura. Sin políticas, sin `alter`,
-- sin `drop trigger` y sin `select … into` dentro de un texto entre comillas. Se puede pegar dos veces.
-- ============================================================================

-- Sin `set search_path` de sesión (decisión 19 de ADR-0734): todo lleva `retail.`.
set lock_timeout = '3s';

create or replace function retail.fn_ventas_del_taller(p_taller uuid, p_mes date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_hoy    date := retail.fn_hoy_lima();
  v_desde  date := date_trunc('month', coalesce(p_mes, retail.fn_hoy_lima()))::date;
  v_hasta  date;
  v_inicio date;
  v_filas  jsonb;
  v_p_ini  date;
  v_p_fin  date;
  v_p_costo numeric;
  v_gasto  jsonb;
begin
  if not exists (select 1 from retail.ubicaciones u where u.id = p_taller and u.tipo = 'taller') then
    raise exception 'Eso no es un Taller.' using errcode = 'P0001', hint = 'solo_del_taller';
  end if;
  if not (coalesce(retail.fn_es_lider(), false) or (retail.fn_ve_modulo('produccion') and retail.fn_puede_operar_ubicacion(p_taller))) then
    raise exception 'Las ventas del Taller las ve quien usa Producción en el Taller.' using errcode = '42501';
  end if;
  v_hasta := least((v_desde + interval '1 month - 1 day')::date, v_hoy);
  -- Lo a prueba se cuenta desde la primera caja del Taller: es un saldo, no lo de un mes.
  v_inicio := least(v_desde, coalesce((select min((t.created_at at time zone 'America/Lima')::date)
                                          from retail.transferencias t where t.ubicacion_origen_id = p_taller), v_desde));

  if v_hasta >= v_desde then
    v_filas := (
      with
      lin as materialized (select * from retail.fn_asientos_venta_interna(v_inicio, v_hasta, true, null)),
      -- La tienda de cada asiento: la de su línea del lado de la tienda; si no tiene (lo a prueba que se vendió), la de su movimiento.
      de_tienda as (
        select distinct on (l.oid) l.oid, l.ubicacion_id as tienda
          from lin l join retail.ubicaciones u on u.id = l.ubicacion_id and u.tipo = 'tienda'
         order by l.oid
      ),
      taller as (
        select coalesce(dt.tienda, mt.id) as tienda, l.f, l.cuenta, l.debe, l.haber
          from lin l
          left join de_tienda dt on dt.oid = l.oid
          left join retail.movimientos mv on mv.id = l.oid
          left join retail.ubicaciones mt on mt.id = mv.ubicacion_id and mt.tipo = 'tienda'
         where l.ubicacion_id = p_taller
      ),
      tienda as (
        select l.ubicacion_id as tienda, l.f, l.regla, l.debe, l.haber
          from lin l
          join retail.ubicaciones u on u.id = l.ubicacion_id and u.tipo = 'tienda'
          -- Solo lo que viene de este Taller: su asiento tiene una línea del lado del Taller.
         where l.cuenta = '1699' and exists (select 1 from lin x where x.oid = l.oid and x.ubicacion_id = p_taller)
      ),
      por as (
        select tienda,
               sum(entregado) as entregado, sum(devuelto) as devuelto, sum(cobrado) as cobrado, sum(costo) as costo, sum(a_prueba) as a_prueba
          from (
            select t.tienda, 0::numeric as entregado, 0::numeric as devuelto,
                   case when t.cuenta = '7019' and t.f >= v_desde then t.haber - t.debe else 0 end as cobrado,
                   case when t.cuenta = '691' and t.f >= v_desde then t.debe - t.haber else 0 end as costo,
                   case when t.cuenta = '4697' then t.haber - t.debe else 0 end as a_prueba
              from taller t where t.tienda is not null
            union all
            select s.tienda,
                   case when s.regla = 'venta_interna' and s.f >= v_desde then s.haber - s.debe else 0 end,
                   case when s.regla = 'vuelta_al_taller' and s.f >= v_desde then s.debe - s.haber else 0 end,
                   0, 0, 0
              from tienda s
          ) z
         group by tienda
      )
      select coalesce(jsonb_agg(jsonb_build_object(
               'tienda_id', p.tienda, 'nombre', u.nombre,
               'entregado', round(p.entregado, 2), 'devuelto', round(p.devuelto, 2),
               'cobrado', round(p.cobrado, 2), 'costo', round(p.costo, 2), 'a_prueba', round(p.a_prueba, 2))
             order by u.nombre), '[]'::jsonb)
        from por p join retail.ubicaciones u on u.id = p.tienda
       where p.entregado <> 0 or p.devuelto <> 0 or p.cobrado <> 0 or p.costo <> 0 or p.a_prueba <> 0
    );
  else
    v_filas := '[]'::jsonb;
  end if;

  -- El gasto de un mes del Taller, como el del precio sugerido: la planilla del último período cerrado más sus gastos de esas fechas, en una cifra.
  -- relleno-a-proposito: si la vista puente de la planilla no responde, no hay cifra y la pantalla dice que no puede decir si alcanza.
  begin
    for v_p_ini, v_p_fin, v_p_costo in
      select ps.fecha_ini, ps.fecha_fin, ps.costo_total from retail.planilla_por_sede ps
       where ps.sede_tipo = 'taller' and ps.fecha_fin <= v_hoy
       order by ps.fecha_fin desc limit 1
    loop
      exit;
    end loop;
  exception when others then
    v_p_fin := null;
  end;
  if v_p_fin is not null then
    v_gasto := jsonb_build_object(
      'monto', round(coalesce(v_p_costo, 0) + coalesce((select sum(g.monto_total) from retail.gastos g
                                                           where g.ubicacion_id = p_taller and g.estado = 'vigente' and g.fecha between v_p_ini and v_p_fin), 0), 2),
      'desde', v_p_ini, 'hasta', v_p_fin);
  end if;

  return jsonb_build_object('mes', v_desde, 'hasta', v_hasta, 'por_tienda', v_filas, 'gasto_mes', v_gasto);
end
$$;
comment on function retail.fn_ventas_del_taller(uuid, date) is
  'ADR-0739 (9): lo que el Taller les vendió a las tiendas en un mes (entregado, devuelto, cobrado y su costo, lo que sigue a prueba) y su gasto de un mes en una cifra. Con el permiso de Producción, sin la planilla ni los gastos uno por uno.';
revoke all on function retail.fn_ventas_del_taller(uuid, date) from public, anon;
grant execute on function retail.fn_ventas_del_taller(uuid, date) to authenticated;

reset lock_timeout;
