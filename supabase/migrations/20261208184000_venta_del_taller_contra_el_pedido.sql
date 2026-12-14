-- ============================================================================
-- 20261208184000 — El Taller cobra lo que la tienda pidió; lo de más queda a prueba (ADR-0738, corte 7b-1)
--
-- EL PROBLEMA PRIMERO. Desde la 3b (ADR-0734, decisión 14) el Taller cobra TODO lo que una tienda recibe de él, el día que lo recibe. Con el
-- reparto en manos del Taller (ADR-0738), eso le deja fabricarse ingreso mandando prendas que nadie pidió. Felipe (2026-12-08): se cobra lo menor
-- entre lo pedido y lo recibido conforme; lo de más entra a la tienda «a prueba» y se cobra cuando se vende, con lo pagado primero; y mientras
-- espera, «Entra igual, el cobro espera»: en la tienda es una prenda del Taller como cualquier otra (mismo stock, mismo costo de tienda) y solo
-- el ingreso del Taller espera, como la NIIF 15 trata una venta con derecho a devolución (B20–B27).
--
-- CONTRATO (Liskov)
--   PROMETE: por cada prenda que una tienda recibe de una caja del Taller, lo que esa tienda pidió en esa caja (el pedido de siempre,
--            `separacion_pedidos.transferencia_id`, contando primero lo que ya entró antes de la misma caja) es venta ese día, como en la 3b; lo de
--            más (`fn_a_prueba_de`) no: su precio va a la 4697 en vez de la 7019 y su costo a la 2097 en vez de la 691. La tienda no cambia. El
--            margen que el estado de resultados de CAYLA quita (actividad 4) deja fuera el de lo que sigue a prueba (`fn_margen_a_prueba_al`), y
--            puede quedar bajo cero cuando la tienda ya vendió parte de él. En el Balance de CAYLA la 4697 y la 2097 no se ven: lo que una
--            tiene de más que la otra sale de la mercadería con el resto del margen del Taller.
--   ASUME:   el pedido sale en un traslado con `enviar_pedido_a_otra_sede`, que anota la caja en cada fila del pedido; anular la caja suelta esa
--            anotación (ADR-0239). Una caja del Taller sin pedido es toda a prueba.
--   NO HACE: no cobra lo a prueba al venderse (corte 7b-2): hasta entonces sigue en la 4697 y la 2097 y su margen, fuera del consolidado. No
--            devuelve (7c). No cambia el stock, el costo de tienda ni el diario de la tienda.
--
-- DECIDÍ calcular lo a prueba al leer, desde el pedido y las entradas de la caja, sin tabla nueva: el diario ya se arma al leerlo (ADR-0633), y
-- una columna escrita al recibir tendría que acordarse de cada puerta que recibe una caja. DESCARTÉ escribir «a prueba» en la entrada: la 3b ya
-- tiene cuatro caminos que reciben (recibir, la prenda de más, la falla que vuelve, la cuarentena) y cada uno tendría que escribirla.
-- SE ROMPE SI el pedido de una caja se cambia después de recibirla (hoy no se puede: una fila recibida no vuelve a «pedido»), o si se arma una
-- caja del Taller hacia una tienda fuera de `enviar_pedido_a_otra_sede` para algo que la tienda sí pidió: queda toda a prueba. Es la regla (sin
-- pedido no se cobra), pero un Taller que no usa el pedido no cobrará hasta que se venda.
--
-- CÓMO SE PEGA: una sola parte. Dos cuentas nuevas, dos funciones nuevas, reemplazos anclados en tres funciones (`fn_asientos_venta_interna`,
-- `fn_margen_sin_vender_al`, `fn_balance_general`) y el disparador de la foto del diario en `separacion_pedidos` (`create or replace trigger`).
-- Sin `alter` de tablas en uso, sin políticas, sin `drop trigger`. Va después de la 3b, la 3c y la actividad 4 (reemplaza texto que ellas
-- escribieron) y de la 7a, y en el mismo pegado que la 7b-2: sin ella, lo a prueba que una tienda vende no pasa nunca a venta del Taller. Se
-- puede pegar dos veces.
-- VERIFICACIÓN (después de pegar; t | t | t | t):
--   select exists (select 1 from retail.cuentas where codigo in ('4697', '2097') having count(*) = 2),
--          position('fn_a_prueba_de' in pg_get_functiondef('retail.fn_asientos_venta_interna(date,date,boolean,uuid[])'::regprocedure)) > 0,
--          position('fn_margen_a_prueba_al' in pg_get_functiondef('retail.fn_margen_sin_vender_al(date)'::regprocedure)) > 0,
--          position('''2097'', ''4697''' in pg_get_functiondef('retail.fn_balance_general(date,uuid)'::regprocedure)) > 0;
-- ============================================================================

set lock_timeout = '3s';

-- ---------- 1. Las dos cuentas de gestión ----------
-- Son del Taller con sus tiendas, como la 1699: el Balance de CAYLA no las muestra (3e) y su diferencia, el margen de lo a prueba, sale de la
-- mercadería. En CAYLA la prenda queda en lo que costó.
insert into retail.cuentas (codigo, nombre, tipo, orden) values
  ('4697', 'Lo que el Taller mandó a prueba: se cobra al venderse (gestión)', 'pasivo', 46),
  ('2097', 'Lo que le costó al Taller lo que está a prueba en las tiendas (gestión)', 'activo', 21)
on conflict (codigo) do nothing;

-- ---------- 2. Cuánto de una entrada llegó de más que lo pedido ----------
-- Para una entrada de una caja del Taller a una tienda: lo que pasa de lo que esa tienda pidió en esa caja, de esa talla y color, contando primero
-- lo que ya entró antes de la misma caja (una caja puede recibirse en partes). La prenda de más (ADR-0404, su fila en `traslado_sobrantes`) se
-- cuenta siempre al final, aunque entre en la misma transacción que la caja: lo que llegó de más es ella, con su costo de ese día. Sin pedido, todo.
create or replace function retail.fn_a_prueba_de(p_movimiento_id uuid)
returns integer
language sql
stable
set search_path = retail, public, extensions
as $$
  select greatest(m.cantidad - greatest(coalesce(p.pedida, 0) - coalesce(a.antes, 0), 0), 0)::integer
    from retail.movimientos m
    join retail.transferencia_recepciones tr on tr.id = m.transferencia_recepcion_id
    cross join lateral (select sum(sp.cantidad) as pedida
                          from retail.separacion_pedidos sp
                         where sp.transferencia_id = tr.transferencia_id and sp.variante_id = m.variante_id and sp.ubicacion_id = m.ubicacion_id) p
    cross join lateral (select exists (select 1 from retail.traslado_sobrantes ts where ts.movimiento_entrada_id = m.id) as de_mas) sm
    cross join lateral (select sum(m2.cantidad) as antes
                          from retail.movimientos m2
                          join retail.transferencia_recepciones tr2 on tr2.id = m2.transferencia_recepcion_id
                          cross join lateral (select exists (select 1 from retail.traslado_sobrantes ts2 where ts2.movimiento_entrada_id = m2.id) as de_mas) sm2
                         where tr2.transferencia_id = tr.transferencia_id and m2.variante_id = m.variante_id and m2.ubicacion_id = m.ubicacion_id
                           and m2.tipo = 'entrada' and m2.motivo = 'traslado_entrada'
                           and (sm2.de_mas, m2.created_at, m2.id) < (sm.de_mas, m.created_at, m.id)) a
   where m.id = p_movimiento_id and m.tipo = 'entrada' and m.motivo = 'traslado_entrada';
$$;
comment on function retail.fn_a_prueba_de(uuid) is
  'ADR-0738 (7b-1): de una entrada de una caja del Taller a una tienda, cuántas prendas llegaron de más que lo que esa tienda pidió en esa caja.';
revoke all on function retail.fn_a_prueba_de(uuid) from public, anon, authenticated;

-- El margen del Taller en lo que sigue a prueba al cierre de un día: el Taller todavía no lo ganó, así que el consolidado no lo quita. Solo de las
-- cajas que salieron de un Taller (pocas: se miran esas primero). Cada entrada se redondea igual que su asiento: así es, al céntimo, lo que la
-- 4697 tiene de más que la 2097.
create or replace function retail.fn_margen_a_prueba_al(p_corte date)
returns numeric
language sql
stable
set search_path = retail, public, extensions
as $$
  select coalesce(sum(round(ap.n * v.precio, 2) - round(ap.n * v.costo, 2)), 0)
    from retail.transferencias t
    join retail.transferencia_recepciones tr on tr.transferencia_id = t.id
    join retail.movimientos m on m.transferencia_recepcion_id = tr.id
    cross join lateral retail.fn_venta_interna_de(m.id) v
    cross join lateral (select retail.fn_a_prueba_de(m.id) as n) ap
   where t.ubicacion_origen_id in (select u.id from retail.ubicaciones u where u.tipo = 'taller')
     and m.tipo = 'entrada' and m.motivo = 'traslado_entrada'
     and m.created_at < ((p_corte + 1)::timestamp at time zone 'America/Lima')
     and ap.n > 0;
$$;
comment on function retail.fn_margen_a_prueba_al(date) is
  'ADR-0738 (7b-1): el margen del Taller en lo que sigue a prueba en las tiendas al cierre de un día (lo resta fn_margen_sin_vender_al).';
revoke all on function retail.fn_margen_a_prueba_al(date) from public, anon, authenticated;

-- ---------- 3. Los reemplazos anclados ----------
create or replace function pg_temp.reemplazar_20261208184000(p_firma text, p_viejo text, p_nuevo text)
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

-- 3a. Cada entrada sabe cuánto llegó de más.
select pg_temp.reemplazar_20261208184000(
  'retail.fn_asientos_venta_interna(date,date,boolean,uuid[])',
  $v$           round(v.cantidad * v.precio, 2) as precio, round(v.cantidad * v.costo, 2) as costo$v$,
  $v$           round(v.cantidad * v.precio, 2) as precio, round(v.cantidad * v.costo, 2) as costo,
           -- 20261208184000 (ADR-0738, 7b-1): lo que llegó de más que lo pedido queda a prueba; `q`, `pu` y `cu` para partir el asiento.
           retail.fn_a_prueba_de(m.id) as ap, v.cantidad as q, v.precio as pu, v.costo as cu$v$
);

-- 3b. La venta del Taller: lo pedido a la 7019; lo de más, a la 4697.
select pg_temp.reemplazar_20261208184000(
  'retail.fn_asientos_venta_interna(date,date,boolean,uuid[])',
  $v$  select e.f, e.taller, 'venta_interna:' || e.id, 'venta_interna', '7019', 0, e.precio, 'movimientos', e.id, 'El Taller la entrega a su precio'
    from e where p_todo or e.taller = any (p_ubics)$v$,
  $v$  select e.f, e.taller, 'venta_interna:' || e.id, 'venta_interna', '7019', 0, e.precio - round(e.ap * e.pu, 2), 'movimientos', e.id, 'El Taller la entrega a su precio'
    from e where (p_todo or e.taller = any (p_ubics)) and e.ap < e.q
  union all
  -- 20261208184000 (ADR-0738, 7b-1): lo que la tienda no pidió espera a venderse para ser venta del Taller.
  select e.f, e.taller, 'venta_interna:' || e.id, 'venta_interna', '4697', 0, round(e.ap * e.pu, 2), 'movimientos', e.id, 'Llegó de más: se cobra al venderse'
    from e where (p_todo or e.taller = any (p_ubics)) and e.ap > 0$v$
);

-- 3c. El costo del Taller: el de lo pedido a la 691; el de lo de más, a la 2097.
select pg_temp.reemplazar_20261208184000(
  'retail.fn_asientos_venta_interna(date,date,boolean,uuid[])',
  $v$  select e.f, e.taller, 'venta_interna:' || e.id, 'venta_interna', '691', e.costo, 0, 'movimientos', e.id, 'Lo que le costó al Taller'
    from e where p_todo or e.taller = any (p_ubics)$v$,
  $v$  select e.f, e.taller, 'venta_interna:' || e.id, 'venta_interna', '691', e.costo - round(e.ap * e.cu, 2), 0, 'movimientos', e.id, 'Lo que le costó al Taller'
    from e where (p_todo or e.taller = any (p_ubics)) and e.ap < e.q
  union all
  -- 20261208184000 (ADR-0738, 7b-1): el costo de lo que está a prueba espera con su venta.
  select e.f, e.taller, 'venta_interna:' || e.id, 'venta_interna', '2097', round(e.ap * e.cu, 2), 0, 'movimientos', e.id, 'Lo que costó lo que está a prueba'
    from e where (p_todo or e.taller = any (p_ubics)) and e.ap > 0$v$
);

-- 3d. El margen que el consolidado quita deja fuera el de lo que sigue a prueba (el Taller todavía no lo ganó).
select pg_temp.reemplazar_20261208184000(
  'retail.fn_margen_sin_vender_al(date)',
  $v$    select coalesce(round(sum(q.cantidad * mg.margen), 2), 0) from q join mg on mg.variante_id = q.variante_id$v$,
  $v$    -- 20261208184000 (ADR-0738, 7b-1): sin el margen de lo que sigue a prueba, que el Taller todavía no ganó. Puede quedar bajo cero, y está
    -- bien: la tienda ya vendió a su costo (el precio del Taller, promediado) parte de un margen que el Taller todavía no cobra, y CAYLA se lo
    -- devuelve a su costo de ventas.
    select coalesce(round(sum(q.cantidad * mg.margen), 2), 0) - retail.fn_margen_a_prueba_al(p_corte)
      from q join mg on mg.variante_id = q.variante_id$v$
);

-- 3e. El Balance de CAYLA: lo a prueba es un asunto del Taller con sus tiendas, como la 1699. En CAYLA la 4697 y la 2097 no se muestran (no le
-- debe nada a nadie ni tiene dos veces la prenda) y lo que la 4697 tiene de más que la 2097, el margen de lo a prueba, sale de la mercadería con
-- el resto del margen del Taller. El activo y el pasivo no se inflan; el patrimonio no cambia.
select pg_temp.reemplazar_20261208184000(
  'retail.fn_balance_general(date,uuid)',
  $v$     where k.tipo in ('activo', 'pasivo', 'patrimonio')
       and (s.d <> 0 or k.codigo in ('101', '104', '201', '421', '50'))$v$,
  $v$     where k.tipo in ('activo', 'pasivo', 'patrimonio')
       and (s.d <> 0 or k.codigo in ('101', '104', '201', '421', '50'))
       -- 20261208184000 (ADR-0738, 7b-1): lo a prueba es del Taller con sus tiendas; en CAYLA va dentro del margen (abajo).
       and k.codigo not in ('2097', '4697')$v$
);
select pg_temp.reemplazar_20261208184000(
  'retail.fn_balance_general(date,uuid)',
  $v$    select 'activo', 'margen_taller', 'Margen del Taller en prendas sin vender', -g.corte,
           (select k.orden from retail.cuentas k where k.codigo = '201')
      from mg g where g.corte <> 0$v$,
  $v$    -- 20261208184000 (ADR-0738, 7b-1): más el de lo que sigue a prueba, que en los libros del Taller es lo que la 4697 tiene de más que la 2097
    -- (`ap.d`, debe menos haber: negativo).
    select 'activo', 'margen_taller', 'Margen del Taller en prendas sin vender', -g.corte + ap.d,
           (select k.orden from retail.cuentas k where k.codigo = '201')
      from mg g cross join (select coalesce(sum(s.d), 0) as d from sal s where s.cuenta in ('2097', '4697')) ap
     where -g.corte + ap.d <> 0$v$
);

-- ---------- 4. La foto del diario se entera del pedido ----------
-- Desde aquí el diario lee `separacion_pedidos` (cuánto pidió la tienda en cada caja): un cambio ahí vence la foto, como en las demás tablas
-- que lee (ADR-0633; lo exige `pnpm pruebas:foto-diario`).
create or replace trigger diario_vence after insert or delete or update on retail.separacion_pedidos
  for each row execute function retail.fn_diario_vence();

reset lock_timeout;
