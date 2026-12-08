-- ============================================================================
-- 20261208195000 — Lo que el Taller mandó a prueba se cobra cuando la tienda lo vende (ADR-0738, corte 7b-2)
--
-- EL PROBLEMA PRIMERO. Desde la 7b-1, lo que llega a una tienda de más que lo pedido queda a prueba: su precio espera en la 4697 y su costo en
-- la 2097 del Taller. Falta que se cobre: si la tienda lo vende, el Taller lo vendió. Felipe (2026-12-08): «lo pagado primero»: la tienda
-- vende primero lo que pagó, y lo a prueba es lo último que sale.
--
-- CONTRATO (Liskov)
--   PROMETE: lo a prueba de una talla y color en una tienda pasa a venta del Taller el día en que el stock de esa talla y color en esa tienda
--            queda por debajo de lo que sigue a prueba, por una venta o por cualquier salida. Lo cobrado hasta un momento es el mayor faltante
--            de stock contra lo recibido a prueba hasta ese momento (nunca baja) y se reparte entre las cajas en el orden en que llegaron, cada
--            una con su precio y su costo. Ese día, en el Taller: 4697 contra 7019 por el precio y 691 contra 2097 por el costo. El margen a
--            prueba (actividad 4 y 7b-1) deja de contar lo cobrado.
--   ASUME:   el stock de una tienda es la suma de sus movimientos (entrada, salida, ajuste y traslado), como lo deja `fn_aplicar_movimiento`.
--   NO HACE: no devuelve (7c): una salida de vuelta al Taller también cobra, y la vuelta de una falla lo resta (3c), como hoy con lo pagado. No
--            toca la tienda, el stock ni el costo de tienda.
--
-- DECIDÍ calcularlo al leer, desde los movimientos, sin tabla nueva: como lo a prueba (7b-1) y el diario (ADR-0633). La cuenta se hace solo para
-- las tallas y colores que alguna vez llegaron a prueba a esa tienda (pocas). DESCARTÉ anotar la conversión en cada venta: hay muchas puertas
-- que sacan stock (vender, cambiar, ajustar, trasladar, la merma, la falla) y cada una tendría que acordarse.
-- SE ROMPE SI el stock de una tienda deja de ser la suma de sus movimientos (una escritura directa en `stock`): lo cobrado saldría de un stock
-- que no es el real.
--
-- CÓMO SE PEGA: una sola parte. Una función nueva y reemplazos anclados en `fn_margen_a_prueba_al` y `fn_asientos_venta_interna` (las dos de la
-- 7b-1 y la 3c). Sin `alter` de tablas en uso, sin políticas, sin `drop trigger`. Va después de la 7b-1 (`20261208184000`), en el mismo pegado.
-- Se puede pegar dos veces.
-- VERIFICACIÓN (después de pegar; t | t):
--   select position('fn_a_prueba_cobrado' in pg_get_functiondef('retail.fn_margen_a_prueba_al(date)'::regprocedure)) > 0,
--          position('venta_a_prueba' in pg_get_functiondef('retail.fn_asientos_venta_interna(date,date,boolean,uuid[])'::regprocedure)) > 0;
-- ============================================================================

set lock_timeout = '3s';

-- ---------- 1. Lo cobrado de lo a prueba, salida por salida ----------
-- Una fila por salida que hizo cobrar y por caja de la que salió lo cobrado: cuántas prendas, su precio y su costo. Cada caja se redondea por
-- tramos (lo cobrado hasta aquí menos lo cobrado hasta antes): al terminar de cobrarse, suma lo mismo que su asiento de la 7b-1.
create or replace function retail.fn_a_prueba_cobrado(p_hasta timestamptz)
returns table (salida_id uuid, f date, tienda uuid, taller uuid, entrada_id uuid, cantidad integer, precio numeric, costo numeric)
language sql
stable
set search_path = retail, public, extensions
as $$
  with
  -- Lo que llegó a prueba: cada entrada de una caja del Taller con algo de más, con su precio y su costo. (No se llama «lotes»: la foto del
  -- diario lee los nombres de las tablas en el texto, y `lotes` es la de las compras.)
  llegadas as materialized (
    select m.id as entrada_id, m.ubicacion_id as tienda, v.taller, m.variante_id, m.created_at, ap.n, v.precio as pu, v.costo as cu
      from retail.transferencias t
      join retail.transferencia_recepciones tr on tr.transferencia_id = t.id
      join retail.movimientos m on m.transferencia_recepcion_id = tr.id
      cross join lateral retail.fn_venta_interna_de(m.id) v
      cross join lateral (select retail.fn_a_prueba_de(m.id) as n) ap
     where t.ubicacion_origen_id in (select u.id from retail.ubicaciones u where u.tipo = 'taller')
       and m.tipo = 'entrada' and m.motivo = 'traslado_entrada' and m.created_at < p_hasta
       and ap.n > 0
  ),
  -- Cada caja ocupa su tramo en la fila de lo a prueba de esa tienda, talla y color, en el orden en que llegó: [desde, desde + n).
  tramos as (
    select l.*, sum(l.n) over (partition by l.tienda, l.variante_id order by l.created_at, l.entrada_id) - l.n as desde
      from llegadas l
  ),
  -- Todo lo que movió el stock de esas tallas y colores en esas tiendas. En el mismo instante, lo que entra va antes que lo que sale.
  mov as (
    select m.id, m.created_at, p.tienda, p.variante_id, d.delta, case when d.delta > 0 then 0 else 1 end as orden,
           coalesce((select l.n from llegadas l where l.entrada_id = m.id), 0) as a_prueba
      from (select distinct l.tienda, l.variante_id from llegadas l) p
      join retail.movimientos m on m.variante_id = p.variante_id and (m.ubicacion_id = p.tienda or m.ubicacion_destino_id = p.tienda)
      cross join lateral (select case
               when m.tipo in ('entrada', 'ajuste') and m.ubicacion_id = p.tienda then m.cantidad
               when m.tipo = 'salida' and m.ubicacion_id = p.tienda then -m.cantidad
               when m.tipo = 'traslado' and m.ubicacion_id = p.tienda and m.ubicacion_destino_id <> p.tienda then -m.cantidad
               when m.tipo = 'traslado' and m.ubicacion_destino_id = p.tienda and m.ubicacion_id <> p.tienda then m.cantidad
               else 0 end as delta) d
     where m.created_at < p_hasta and d.delta <> 0
  ),
  -- Con lo pagado primero, lo cobrado hasta cada movimiento es el mayor faltante de stock contra lo recibido a prueba hasta ahí: nunca baja.
  corrido as (
    select x.id, x.created_at, x.tienda, x.variante_id, x.orden,
           greatest(max(x.a - x.s) over (partition by x.tienda, x.variante_id order by x.created_at, x.orden, x.id), 0) as cobrado
      from (select mv.*,
                   sum(mv.delta) over (partition by mv.tienda, mv.variante_id order by mv.created_at, mv.orden, mv.id) as s,
                   sum(mv.a_prueba) over (partition by mv.tienda, mv.variante_id order by mv.created_at, mv.orden, mv.id) as a
              from mov mv) x
  ),
  pasos as (
    select c.*, coalesce(lag(c.cobrado) over (partition by c.tienda, c.variante_id order by c.created_at, c.orden, c.id), 0) as antes
      from corrido c
  )
  select p.id, (p.created_at at time zone 'America/Lima')::date, p.tienda, t.taller, t.entrada_id,
         (least(t.desde + t.n, p.cobrado) - greatest(t.desde, p.antes))::integer,
         round(least(p.cobrado - t.desde, t.n) * t.pu, 2) - round(greatest(p.antes - t.desde, 0) * t.pu, 2),
         round(least(p.cobrado - t.desde, t.n) * t.cu, 2) - round(greatest(p.antes - t.desde, 0) * t.cu, 2)
    from pasos p
    join tramos t on t.tienda = p.tienda and t.variante_id = p.variante_id
   where p.cobrado > p.antes and t.desde < p.cobrado and t.desde + t.n > p.antes;
$$;
comment on function retail.fn_a_prueba_cobrado(timestamptz) is
  'ADR-0738 (7b-2): lo a prueba que una tienda ya vendió (con lo pagado primero), por salida y por caja, con su precio y su costo.';
revoke all on function retail.fn_a_prueba_cobrado(timestamptz) from public, anon, authenticated;

-- ---------- 2. Los reemplazos anclados ----------
create or replace function pg_temp.reemplazar_20261208195000(p_firma text, p_viejo text, p_nuevo text)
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

-- 2a. El margen a prueba deja de contar lo que ya se cobró (mismos tramos y mismos redondeos que su asiento).
select pg_temp.reemplazar_20261208195000(
  'retail.fn_margen_a_prueba_al(date)',
  $v$  select coalesce(sum(round(ap.n * v.precio, 2) - round(ap.n * v.costo, 2)), 0)$v$,
  $v$  select coalesce(sum(round(ap.n * v.precio, 2) - round(ap.n * v.costo, 2)), 0)
         -- 20261208195000 (ADR-0738, 7b-2): menos lo que la tienda ya vendió, que el Taller cobró.
         - coalesce((select sum(c.precio - c.costo) from retail.fn_a_prueba_cobrado(((p_corte + 1)::timestamp at time zone 'America/Lima')) c), 0)$v$
);

-- 2b. El asiento: lo cobrado de lo a prueba, el día de la salida que lo hizo cobrar.
select pg_temp.reemplazar_20261208195000(
  'retail.fn_asientos_venta_interna(date,date,boolean,uuid[])',
  $v$     group by m.id, t.ubicacion_destino_id, t.ubicacion_origen_id, m.created_at, h.costo_unitario_nuevo
  )$v$,
  $v$     group by m.id, t.ubicacion_destino_id, t.ubicacion_origen_id, m.created_at, h.costo_unitario_nuevo
  ),
  -- 20261208195000 (ADR-0738, 7b-2): lo a prueba que la tienda vendió (o sacó por otra puerta), por salida, en el Taller del que llegó.
  cob as materialized (
    select x.salida_id, x.f, x.taller, sum(x.precio) as precio, sum(x.costo) as costo
      from retail.fn_a_prueba_cobrado((select lim.fin from lim)) x
     where x.f >= p_desde and x.f <= p_hasta and (p_todo or x.taller = any (p_ubics))
     group by x.salida_id, x.f, x.taller
  )$v$
);
select pg_temp.reemplazar_20261208195000(
  'retail.fn_asientos_venta_interna(date,date,boolean,uuid[])',
  $v$    from d where (p_todo or d.tienda = any (p_ubics)) and d.en_tienda <> d.precio$v$,
  $v$    from d where (p_todo or d.tienda = any (p_ubics)) and d.en_tienda <> d.precio
  -- 20261208195000 (ADR-0738, 7b-2): lo que estaba a prueba se vendió: el Taller lo cobra (4697 contra 7019) y su costo pasa a costo de ventas
  -- (691 contra 2097). La tienda no cambia: ya lo tenía al precio del Taller.
  union all
  select cob.f, cob.taller, 'venta_a_prueba:' || cob.salida_id, 'venta_interna', '4697', cob.precio, 0, 'movimientos', cob.salida_id,
         'Se vendió lo que estaba a prueba'
    from cob
  union all
  select cob.f, cob.taller, 'venta_a_prueba:' || cob.salida_id, 'venta_interna', '7019', 0, cob.precio, 'movimientos', cob.salida_id,
         'El Taller cobra lo que estaba a prueba'
    from cob
  union all
  select cob.f, cob.taller, 'venta_a_prueba:' || cob.salida_id, 'venta_interna', '691', cob.costo, 0, 'movimientos', cob.salida_id,
         'Lo que le costó al Taller'
    from cob
  union all
  select cob.f, cob.taller, 'venta_a_prueba:' || cob.salida_id, 'venta_interna', '2097', 0, cob.costo, 'movimientos', cob.salida_id,
         'Sale de lo que estaba a prueba'
    from cob$v$
);

reset lock_timeout;
