-- Ingresos por envío (ADR-0752, 2026-12-22): «todas las prendas asociadas por fecha y por el envío en el que se recibieron juntas» (Felipe).
--
-- EL PROBLEMA. La pestaña «Ingresos» de Movimientos suma por modelo entre dos fechas (`fn_ingresos_por_modelo`): no dice en qué envío llegó
-- cada prenda, y para encontrar un fardo hay que adivinar sus fechas.
--
-- QUÉ HACE. `retail.fn_ingresos_por_envio(sede, desde, hasta)` reparte LAS MISMAS entradas (`carga_inicial` y `recepcion`, misma sede, mismo rango)
-- en grupos, y de cada uno dice cuántas prendas de cada color y talla entraron:
--   · `envio`: lo que entró por un envío (`movimientos.lote_id → lotes.despacho_id`), con su número, su estado, sus proveedores y su guía. Un envío que
--     se siguió recibiendo varios días es UN grupo; si parte de él entró fuera del rango, `unidades_del_envio` dice cuántas son en total;
--   · `sin_envio`: lo que se recibió sin envío, junto por día y proveedor (lo de un mismo proveedor en un mismo día llegó junto);
--   · `carga_inicial`: lo que se cargó en Nuevo producto, por día.
-- La suma de los grupos es siempre la de `fn_ingresos_por_modelo` para la misma sede y rango: lo cuida `scripts/pruebas/ingresos_por_envio.mjs`.
--
-- QUÉ NO HACE. No repite el nombre, el precio ni el costo de cada modelo: la pantalla los toma de `fn_ingresos_por_modelo`, que ya decide quién ve el
-- costo (ADR-0183). Así esta lectura no trae dinero y la regla vive en un solo lugar. Tampoco escribe nada.
--
-- PERMISOS: los de `fn_ingresos_por_modelo` (módulo Movimientos y operar la sede). La frontera del día es la medianoche DE LIMA.
--
-- Se puede pegar dos veces: `create or replace`. No toma candados sobre tablas en uso.

set lock_timeout = '3s';
set search_path = retail, public, extensions;

create or replace function retail.fn_ingresos_por_envio(
  p_ubicacion_id uuid,
  p_desde date,
  p_hasta date
)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_ini timestamptz;
  v_fin timestamptz;
begin
  if p_ubicacion_id is null then
    raise exception 'Falta indicar la sede cuyos ingresos quieres ver' using errcode = 'P0001';
  end if;
  if not coalesce(retail.fn_ve_modulo('movimientos'), false) then
    raise exception 'Ver los ingresos necesita el módulo Movimientos en tu rol' using errcode = '42501';
  end if;
  if retail.fn_puede_operar_ubicacion(p_ubicacion_id) is not true then
    raise exception 'No tienes permiso para ver los ingresos de esa sede' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'El rango de fechas no es válido' using errcode = 'P0001';
  end if;
  if p_hasta - p_desde > 400 then
    raise exception 'Elige un período de hasta un año' using errcode = 'P0001';
  end if;
  v_ini := (p_desde::timestamp at time zone 'America/Lima');
  v_fin := ((p_hasta + 1)::timestamp at time zone 'America/Lima');

  return (
    with e as (
      select m.variante_id, va.producto_id, m.motivo, m.cantidad, m.created_at,
             (m.created_at at time zone 'America/Lima')::date as dia,
             l.despacho_id, l.proveedor_id, l.numero_guia
        from retail.movimientos m
        join retail.variantes va on va.id = m.variante_id
        left join retail.lotes l on l.id = m.lote_id
       where m.ubicacion_id = p_ubicacion_id
         and m.tipo = 'entrada'
         and m.motivo in ('carga_inicial', 'recepcion')
         and m.created_at >= v_ini
         and m.created_at < v_fin
    ),
    c as (
      select e.*,
             case when e.despacho_id is not null then 'envio' when e.motivo = 'carga_inicial' then 'carga_inicial' else 'sin_envio' end as tipo,
             case when e.despacho_id is not null then 'envio:' || e.despacho_id::text
                  when e.motivo = 'carga_inicial' then 'carga:' || e.dia::text
                  else 'suelto:' || e.dia::text || ':' || coalesce(e.proveedor_id::text, '') end as clave
        from e
    ),
    g as (
      select c.clave, c.tipo, c.despacho_id, sum(c.cantidad)::integer as unidades, min(c.dia) as primer_dia, max(c.dia) as ultimo_dia, max(c.created_at) as ultimo
        from c
       group by c.clave, c.tipo, c.despacho_id
    ),
    v as (
      select c.clave, c.variante_id, c.producto_id, sum(c.cantidad)::integer as unidades,
             coalesce(sum(c.cantidad) filter (where c.motivo = 'carga_inicial'), 0)::integer as de_stock_inicial,
             min(c.dia) as primer_dia, max(c.dia) as ultimo_dia
        from c
       group by c.clave, c.variante_id, c.producto_id
    ),
    vj as (
      select v.clave, jsonb_agg(jsonb_build_object(
               'variante_id', v.variante_id, 'producto_id', v.producto_id, 'unidades', v.unidades, 'de_stock_inicial', v.de_stock_inicial,
               'primer_dia', v.primer_dia, 'ultimo_dia', v.ultimo_dia) order by v.producto_id, v.variante_id) as variantes
        from v
       group by v.clave
    ),
    -- De quién llegó. El lote «Por confirmar» (ADR-0393) no es un proveedor: se dice aparte.
    pj as (
      select c.clave,
             coalesce(jsonb_agg(distinct p.nombre) filter (where not p.por_confirmar), '[]'::jsonb) as proveedores,
             bool_or(p.por_confirmar) as por_confirmar,
             coalesce(jsonb_agg(distinct btrim(c.numero_guia)) filter (where btrim(c.numero_guia) <> ''), '[]'::jsonb) as guias
        from c
        join retail.proveedores p on p.id = c.proveedor_id
       group by c.clave
    )
    select jsonb_build_object(
             'desde', p_desde,
             'hasta', p_hasta,
             'grupos', coalesce(jsonb_agg(jsonb_build_object(
               'clave', g.clave,
               'tipo', g.tipo,
               'despacho_id', g.despacho_id,
               'numero', retail.fn_envio_numero_texto(d.numero),
               'estado', d.estado,
               'proveedores', coalesce(pj.proveedores, '[]'::jsonb),
               'por_confirmar', coalesce(pj.por_confirmar, false),
               'guias', case when btrim(d.numero_guia) <> '' then jsonb_build_array(btrim(d.numero_guia)) else coalesce(pj.guias, '[]'::jsonb) end,
               'primer_dia', g.primer_dia,
               'ultimo_dia', g.ultimo_dia,
               'unidades', g.unidades,
               -- Lo que entró a esta sede con ese envío, en cualquier fecha: si es más que `unidades`, el rango lo está cortando.
               'unidades_del_envio', case when g.despacho_id is not null then (
                 select sum(m2.cantidad)::integer
                   from retail.lotes l2
                   join retail.movimientos m2 on m2.lote_id = l2.id
                  where l2.despacho_id = g.despacho_id and m2.ubicacion_id = p_ubicacion_id and m2.tipo = 'entrada' and m2.motivo in ('carga_inicial', 'recepcion')) end,
               'variantes', vj.variantes)
               order by g.primer_dia desc, g.ultimo desc, g.clave), '[]'::jsonb))
      from g
      join vj on vj.clave = g.clave
      left join pj on pj.clave = g.clave
      left join retail.despachos d on d.id = g.despacho_id
  );
end;
$$;

comment on function retail.fn_ingresos_por_envio(uuid, date, date) is
  'ADR-0752: lo que entró a una sede entre dos fechas (hora de Lima), repartido por envío; lo recibido sin envío, por día y proveedor; la carga inicial, por día. Mismas entradas que fn_ingresos_por_modelo. Sin dinero. Pestaña «Ingresos» de Movimientos.';

revoke all on function retail.fn_ingresos_por_envio(uuid, date, date) from public, anon;
grant execute on function retail.fn_ingresos_por_envio(uuid, date, date) to authenticated;

reset search_path;
reset lock_timeout;
