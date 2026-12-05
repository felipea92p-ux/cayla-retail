-- ============================================================================
-- 20261205003000_falla_vuelve_al_taller.sql — CAYLA V2 (ADR-0734, parte 3c; actividad 3 de ADR-0733)
--
-- PASO 1 DE LA 3c (refactor, sin cambio de conducta): qué es una venta interna y cuánto vale, en UNA función.
--   La 3b decidía dentro de su asiento si una entrada de traslado era una venta interna y a cuánto. La 3c necesita la misma respuesta para
--   deshacerla, y la actividad 4 la necesitará para el margen de lo que sigue sin venderse. Si cada una la calculara por su lado, una devolución
--   podría restar un precio distinto del que se sumó. `fn_venta_interna_de` responde para UNA entrada, y el asiento de la 3b la usa.
-- ============================================================================

-- Sin `set search_path` de sesión (decisión 19 de ADR-0734): todo lleva `retail.` y la sesión de quien pega queda como estaba.
set lock_timeout = '3s';

-- ---------- 1. La venta interna de una entrada ----------
-- Si ese movimiento es lo que una tienda recibió de una caja del Taller con precio: de qué Taller vino, a qué tienda entró, cuántas prendas, y a
-- cuánto por prenda las vendió el Taller y le costaron. Si no lo es, ninguna fila. Las mismas condiciones y los mismos valores que la 3b.
create or replace function retail.fn_venta_interna_de(p_movimiento_id uuid)
returns table(taller uuid, tienda uuid, transferencia_id uuid, variante_id uuid, cantidad integer, instante timestamptz, precio numeric, costo numeric)
language sql
stable
set search_path = retail, public, extensions
as $$
  select t.ubicacion_origen_id, m.ubicacion_id, t.id, m.variante_id, m.cantidad, m.created_at, p.precio,
         -- Lo que le costó al Taller: lo que la caja congeló al salir. La prenda de más que «salió del origen» (ADR-0404) salió después, cuando un
         -- líder la revisó, y bajó el stock del Taller a lo que costaba ENTONCES: vale eso (si el Taller cosió otra orden de la misma prenda en el
         -- medio, el costo congelado ya no es el que salió).
         coalesce(
           (select retail.fn_costo_en_al(m.variante_id, t.ubicacion_origen_id, ms.created_at)
              from retail.traslado_sobrantes ts
              join retail.movimientos ms on ms.id = ts.movimiento_salida_id
             where ts.transferencia_id = t.id and ts.variante_id = m.variante_id and ts.movimiento_entrada_id = m.id),
           retail.fn_costo_al_salir(t.id, m.variante_id))
    from retail.movimientos m
    join retail.transferencia_recepciones tr on tr.id = m.transferencia_recepcion_id
    join retail.transferencias t on t.id = tr.transferencia_id
    cross join lateral (select retail.fn_precio_del_taller(t.id, m.variante_id) as precio) p
   where m.id = p_movimiento_id
     and m.tipo = 'entrada' and m.motivo = 'traslado_entrada'
     and p.precio is not null
     and retail.fn_taller_de_la_sede(t.ubicacion_origen_id) is distinct from retail.fn_taller_de_la_sede(m.ubicacion_id)
     and m.variante_id <> '22222222-2222-4222-8222-222222222222'
     and not retail.fn_movimiento_es_de_claure(m.empresa_id, m.ubicacion_id, m.created_at)
$$;
comment on function retail.fn_venta_interna_de(uuid) is
  'ADR-0734 (3c): si ese movimiento es la entrada a una tienda de una caja del Taller con precio (una venta interna, 3b): de qué Taller, a qué tienda, cuántas prendas y a cuánto por prenda las vendió el Taller y le costaron. Si no lo es, ninguna fila. Una sola definición para el asiento de la venta (3b) y su devolución (3c).';

-- ---------- 2. El asiento de la 3b, con esa función ----------
-- Mismas líneas, mismos montos y mismas glosas que la 3b: solo cambia de dónde salen el precio y el costo.
create or replace function retail.fn_asientos_venta_interna(p_desde date, p_hasta date, p_todo boolean, p_ubics uuid[])
returns table(f date, ubicacion_id uuid, asiento text, regla text, cuenta text, debe numeric, haber numeric, ot text, oid uuid, glosa text)
language sql
stable
set search_path = retail, public, extensions
as $$
  with
  lim as (select (p_desde::timestamp at time zone 'America/Lima') as ini, ((p_hasta + 1)::timestamp at time zone 'America/Lima') as fin),
  e as materialized (
    select m.id, v.tienda, v.taller, (m.created_at at time zone 'America/Lima')::date as f,
           round(v.cantidad * v.precio, 2) as precio, round(v.cantidad * v.costo, 2) as costo
      from retail.movimientos m
      cross join lim
      cross join lateral retail.fn_venta_interna_de(m.id) v
     where m.created_at >= lim.ini and m.created_at < lim.fin
       and m.tipo = 'entrada' and m.motivo = 'traslado_entrada' and m.transferencia_recepcion_id is not null
       and (p_todo or v.tienda = any (p_ubics) or v.taller = any (p_ubics))
  )
  -- En el Taller: vende a su precio y la prenda sale a su costo.
  select e.f, e.taller, ('venta_interna:' || e.id)::text, 'venta_interna'::text, '1699'::text, e.precio, 0::numeric, 'movimientos'::text, e.id,
         'Lo que la tienda le debe al Taller'::text
    from e where p_todo or e.taller = any (p_ubics)
  union all
  select e.f, e.taller, 'venta_interna:' || e.id, 'venta_interna', '7019', 0, e.precio, 'movimientos', e.id, 'El Taller la entrega a su precio'
    from e where p_todo or e.taller = any (p_ubics)
  union all
  select e.f, e.taller, 'venta_interna:' || e.id, 'venta_interna', '691', e.costo, 0, 'movimientos', e.id, 'Lo que le costó al Taller'
    from e where p_todo or e.taller = any (p_ubics)
  union all
  select e.f, e.taller, 'venta_interna:' || e.id, 'venta_interna', '201', 0, e.costo, 'movimientos', e.id, 'Sale del Taller'
    from e where p_todo or e.taller = any (p_ubics)
  union all
  -- En la tienda: la prenda entra al precio del Taller.
  select e.f, e.tienda, 'venta_interna_tienda:' || e.id, 'venta_interna', '201', e.precio, 0, 'movimientos', e.id, 'Entra a la tienda al precio del Taller'
    from e where p_todo or e.tienda = any (p_ubics)
  union all
  select e.f, e.tienda, 'venta_interna_tienda:' || e.id, 'venta_interna', '1699', 0, e.precio, 'movimientos', e.id, 'Se le debe al Taller'
    from e where p_todo or e.tienda = any (p_ubics);
$$;
comment on function retail.fn_asientos_venta_interna(date, date, boolean, uuid[]) is
  'ADR-0734 (3b): lo que el Taller le entrega a una tienda con precio, el día en que la tienda lo recibe. Taller: 1699/7019 al precio y 691/201 al costo de salida. Tienda: 201/1699 al precio. Por lo recibido; lo que faltó es merma del traslado. Qué es una venta interna y cuánto vale: fn_venta_interna_de.';

revoke all on function retail.fn_venta_interna_de(uuid) from public, anon, authenticated;
revoke all on function retail.fn_asientos_venta_interna(date, date, boolean, uuid[]) from public, anon, authenticated;

reset lock_timeout;
