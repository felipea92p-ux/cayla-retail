-- ============================================================================
-- 20261208205000_devolucion_al_taller.sql — CAYLA V2 (ADR-0738, corte 7c; actividad 7 de ADR-0733)
--
-- EL PROBLEMA PRIMERO.
--   Desde la 7b el Taller cobra lo que una tienda le pidió al recibirlo, y lo que mandó de más lo cobra cuando se vende. Pero una tienda no tenía
--   cómo devolverle lo que no vende: la única vuelta era la de una falla (3c), desde Dañadas. Y quedaba abierta otra puerta, la caja común de una
--   tienda al Taller, por la que la prenda entraba al Taller a su costo de tienda, con el margen adentro y sin deshacer nada (ADR-0734, 3a). Si el
--   Taller decide el reparto (ADR-0738), el tercer candado es que la tienda le pueda devolver lo que no se vende.
--
-- QUÉ HACE (Felipe 2026-12-08: hasta 90 días desde que llegó; después, no se devuelve; una sola puerta; lo a prueba vuelve primero).
--   1. «Devolver al Taller» desde Traslados (`devolver_al_taller`): la tienda elige prendas de su almacén que le llegaron del Taller con precio en
--      los últimos 90 días y las manda en una caja («Devolución: …») que el Taller recibe como cualquier otra. Cada línea dice qué entradas deshace
--      (`vueltas_al_taller`, la tabla de la 3c, ahora con su motivo: falla o devolución).
--   2. Lo a prueba vuelve primero, también en una falla. Una vuelta toma primero lo que llegó a prueba y sigue sin cobrar (de la caja más nueva a
--      la más vieja), y recién después lo pagado (igual que la 3c). Cada fila guarda cuánto de lo suyo era a prueba (`a_prueba`, lo pone la red,
--      como lo que valía en la tienda). Al recibir, el diario parte la vuelta: lo a prueba solo se libera (4697 y 2097, al revés que al llegar) y
--      lo pagado deshace la venta (7019 y 691, como la 3c). La tienda, igual que en la 3c.
--   3. Lo cobrado (7b-2) entiende la vuelta: lo a prueba que sale en una caja de vuelta no se cobra (se libera), y lo que no llega de una caja de
--      vuelta que se cierra con diferencia se cobra ese día, como toda merma de la tienda (`fn_a_prueba_cobrado`; por prenda, `fn_a_prueba_cobrado_de`).
--   4. Una sola puerta: una línea de una caja de una tienda a un Taller tiene que deshacer exactamente lo que lleva (`caja_al_taller_con_su_vuelta`,
--      revisada al terminar la operación). La caja común ya no puede, y la web no ofrece el Taller como destino de una tienda.
--   5. Lo que la tienda puede devolver hoy (`fn_por_devolver_al_taller`): por prenda, cuánto hay en el almacén, cuánto se puede devolver, cuánto
--      de eso está a prueba y cuándo vencen las primeras.
--
-- CONTRATO (Liskov)
--   PROMETE: toda prenda que vuelve de una tienda al Taller deshace exactamente lo que el Taller le cobró o le dejó a prueba, a los precios con que
--            llegó, una sola vez, y nunca de una entrada de hace más de 90 días si es una devolución. Lo a prueba que sigue sin cobrar vuelve antes
--            que lo pagado. La 4697 menos la 2097 sigue siendo, al céntimo, el margen de lo que está a prueba.
--   ASUME:   las piezas de la 3c (la vuelta, su reparto, lo que recibe el Taller) y de la 7b (lo a prueba, lo cobrado); una caja no se edita, solo se
--            recibe, se cierra o se anula; la recepción anota su entrada (D-129).
--   NO HACE: no devuelve después de 90 días (Felipe); no devuelve lo que no llegó del Taller con precio (eso va a otra tienda); no cambia la falla
--            de Dañadas salvo que ahora también toma primero lo a prueba.
--
-- ESTADOS IMPOSIBLES QUE CIERRA
--   · Una caja de una tienda al Taller que no deshace nada (la puerta de la 3a): `caja_al_taller_con_su_vuelta`, diferida al final de la operación.
--   · Devolver una entrada de hace más de 90 días, o mezclar en una línea falla y devolución: `vuelta_al_taller_valida`.
--   · Deshacer como pagado algo que estaba a prueba mientras quede algo a prueba que vuelva: la red pone `a_prueba` y rechaza lo pagado si todavía
--     queda a prueba de ese Taller en el plazo (`vuelta_a_prueba_primero`).
--   · Liberar más a prueba de una caja del que le queda sin cobrar: `a_prueba` lo pone la red, con el candado de la variante.
--
-- DECIDÍ guardar en cada fila cuánto era a prueba (`a_prueba`), al crear la vuelta, bajo el candado de la variante. DESCARTÉ decidirlo al recibir:
-- mientras la caja viaja la tienda sigue vendiendo, y lo cobrado (7b-2) cobraría lo a prueba que va en la caja. El dato se toma cuando ocurre el
-- hecho, como `costo_tienda`. SE ROMPE SI una caja de vuelta llega con menos: lo a prueba que no llegó se cobra el día del cierre como merma de la
-- tienda, a los precios de la cola de lo a prueba (las cajas más viejas primero), que pueden no ser los de la caja que se perdió; la 4697 queda en
-- cero igual, pero el precio de esas prendas puede salir de otra caja del mismo modelo.
-- DECIDÍ que la red ponga `a_prueba` (lo que le queda a prueba a esa entrada, hasta lo que lleva la fila) y no quien escribe la fila. DESCARTÉ
-- confiar en el reparto: la falla de la 3c escribe sus filas sin esa columna, y una escritura directa podría deshacer como pagado lo que estaba a
-- prueba. SE ROMPE SI alguien adelanta las restricciones diferidas entre la salida de una vuelta y sus filas: hoy nadie lo hace.
-- DECIDÍ cerrar la caja común de una tienda al Taller con una regla diferida en la línea, y no solo quitando el Taller del destino en la web.
-- DESCARTÉ solo la web: `iniciar_traslado` se puede llamar directo y la puerta seguiría abierta. SE ROMPE SI una función nueva arma una caja de
-- una tienda al Taller sin sus filas de vuelta: se frena entera al terminar, con la frase de la regla.
--
-- CÓMO VERIFICAR. pnpm pruebas:devolucion-al-taller (y pruebas:falla-vuelve-al-taller, pruebas:lo-a-prueba-se-cobra, pruebas:venta-contra-el-pedido).
-- CÓMO SE PEGA. Después de la 7b-2 (20261208195000), en el mismo pegado. Una sola parte: dos columnas nuevas en `vueltas_al_taller` (tabla de la 3c,
-- vacía en producción al pegar: va en la misma ventana), funciones, un disparador de restricción diferido en `transferencia_items` (candado corto)
-- y reemplazos anclados en `fn_asientos_venta_interna` y `fn_margen_a_prueba_al`. Sin políticas y sin `drop trigger`. Se puede pegar dos veces. Si
-- después se vuelve a pegar la 3c o la 7b-2, se vuelve a pegar esta: las dos reescriben funciones que esta cambia.
-- ============================================================================

-- Sin `set search_path` de sesión (decisión 19 de ADR-0734): todo lleva `retail.`.
set lock_timeout = '3s';

-- ---------- 1. Cada fila de una vuelta dice por qué vuelve y cuánto era a prueba ----------
alter table retail.vueltas_al_taller add column if not exists motivo text not null default 'falla';
alter table retail.vueltas_al_taller add column if not exists a_prueba integer not null default 0;
alter table retail.vueltas_al_taller drop constraint if exists vueltas_al_taller_motivo_check;
alter table retail.vueltas_al_taller add constraint vueltas_al_taller_motivo_check check (motivo in ('falla', 'devolucion'));
alter table retail.vueltas_al_taller drop constraint if exists vueltas_al_taller_a_prueba_check;
alter table retail.vueltas_al_taller add constraint vueltas_al_taller_a_prueba_check check (a_prueba >= 0 and a_prueba <= cantidad);
comment on column retail.vueltas_al_taller.motivo is
  'ADR-0738 (7c): por qué vuelve la línea: «falla» (desde Dañadas, 3c, sin plazo) o «devolucion» (lo que no se vende, hasta 90 días desde que llegó). Todas las filas de una línea dicen lo mismo.';
comment on column retail.vueltas_al_taller.a_prueba is
  'ADR-0738 (7c): de las prendas de la fila, cuántas estaban a prueba sin cobrar al crear la vuelta (se liberan; no deshacen una venta). Lo pone el disparador vuelta_al_taller_valida, nunca quien escribe la fila.';

-- ---------- 2. Desde cuándo se puede devolver ----------
-- 90 días desde el día en que la tienda recibió la caja, contados en Lima: lo que llegó el 1 de marzo se puede devolver hasta el 30 de mayo.
create or replace function retail.fn_devolucion_al_taller_desde()
returns timestamptz
language sql
stable
set search_path = retail, public, extensions
as $$
  select ((retail.fn_hoy_lima() - 90)::timestamp at time zone 'America/Lima')
$$;
comment on function retail.fn_devolucion_al_taller_desde() is
  'ADR-0738 (7c): desde qué instante una entrada del Taller todavía se puede devolver: el inicio del día de hace 90 días, en Lima (Felipe 2026-12-08: la misma vara de 90 días con que Frescura mide una prenda).';

-- ---------- 3. Cada fila de vuelta, con lo que pasó con ella ----------
-- La salida de su línea en la tienda, la entrada que la recibió en el Taller (D-129), cuánto de lo a prueba se liberó (lo recibido cubre las filas
-- en su orden y, en cada fila, primero lo a prueba) y, si la caja se cerró con menos, cuánto de lo a prueba no llegó. Sin las cajas anuladas.
create or replace function retail.fn_vueltas_partes(p_hasta timestamptz)
returns table(transferencia_item_id uuid, orden smallint, entrada_id uuid, tienda uuid, taller uuid, variante_id uuid, linea_cantidad integer,
              cantidad integer, a_prueba integer, salida_mov uuid, salida_en timestamptz, recibido_mov uuid, recibido_en timestamptz,
              liberada integer, perdida_a_prueba integer, cerrada_en timestamptz)
language sql
stable
set search_path = retail, public, extensions
as $$
  with
  v as (
    select a.transferencia_item_id, a.orden, a.entrada_id, t.ubicacion_origen_id as tienda, t.ubicacion_destino_id as taller, ti.variante_id,
           ti.cantidad as linea_cantidad, a.cantidad, a.a_prueba, ti.movimiento_id as salida_mov, t.id as transferencia_id,
           case when t.estado = 'cerrada' and t.cerrado_en < p_hasta then t.cerrado_en end as cerrada_en,
           sum(a.cantidad) over (partition by a.transferencia_item_id order by a.orden) - a.cantidad as desde
      from retail.vueltas_al_taller a
      join retail.transferencia_items ti on ti.id = a.transferencia_item_id
      join retail.transferencias t on t.id = ti.transferencia_id
     where t.estado <> 'anulada'
  ),
  r as (
    select distinct on (l.transferencia_item_id) l.transferencia_item_id, m.id, m.cantidad, m.created_at
      from (select distinct v.transferencia_item_id, v.transferencia_id, v.variante_id, v.taller from v) l
      join retail.transferencia_recepciones tr on tr.transferencia_id = l.transferencia_id
      join retail.movimientos m on m.transferencia_recepcion_id = tr.id
     where m.variante_id = l.variante_id and m.ubicacion_id = l.taller and m.tipo = 'entrada' and m.motivo = 'traslado_entrada'
       and (tr.movimiento_id is null or tr.movimiento_id = m.id) and m.created_at < p_hasta
     order by l.transferencia_item_id, m.created_at, m.id
  )
  select v.transferencia_item_id, v.orden, v.entrada_id, v.tienda, v.taller, v.variante_id, v.linea_cantidad, v.cantidad, v.a_prueba,
         v.salida_mov, s.created_at, r.id, r.created_at,
         least(greatest(coalesce(r.cantidad, 0) - v.desde, 0), v.cantidad, v.a_prueba)::integer,
         (case when v.cerrada_en is not null
               then v.a_prueba - least(greatest(coalesce(r.cantidad, 0) - v.desde, 0), v.cantidad, v.a_prueba) else 0 end)::integer,
         v.cerrada_en
    from v
    join retail.movimientos s on s.id = v.salida_mov
    left join r on r.transferencia_item_id = v.transferencia_item_id
   where s.created_at < p_hasta
$$;
comment on function retail.fn_vueltas_partes(timestamptz) is
  'ADR-0738 (7c): cada fila de vuelta al Taller de una caja no anulada que salió antes de ese instante: su salida, la entrada del Taller que la recibió, cuánto de lo a prueba se liberó al recibir y cuánto de lo a prueba no llegó si la caja se cerró con menos.';

-- ---------- 4. Lo cobrado de lo a prueba entiende la vuelta ----------
-- La 7b-2, por prenda y tienda si se pide, y sin una línea si se pide (la red la usa mientras escribe las filas de esa línea). Lo nuevo: los
-- movimientos en la tienda de una línea de una caja al Taller no cuentan sueltos; cuenta su salida entera, que libera lo a prueba que lleva, y, si
-- la caja se cierra con menos, lo a prueba que no llegó vuelve a la fila ese día (y se cobra, como toda merma de la tienda). Una caja anulada no
-- cuenta: salió y volvió. Lo liberado sale de la fila de su caja.
create or replace function retail.fn_a_prueba_cobrado_de(p_hasta timestamptz, p_tienda uuid, p_variante uuid, p_sin_item uuid)
returns table(salida_id uuid, f date, tienda uuid, taller uuid, entrada_id uuid, cantidad integer, precio numeric, costo numeric)
language sql
stable
set search_path = retail, public, extensions
as $$
  with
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
       and (p_tienda is null or m.ubicacion_id = p_tienda) and (p_variante is null or m.variante_id = p_variante)
  ),
  pares as (select distinct l.tienda, l.variante_id from llegadas l),
  -- Las filas de vuelta de esas prendas en esas tiendas (sin la línea que se está escribiendo).
  vu as materialized (
    select p.* from retail.fn_vueltas_partes(p_hasta) p
     where (p.tienda, p.variante_id) in (select pa.tienda, pa.variante_id from pares pa)
       and p.transferencia_item_id is distinct from p_sin_item
  ),
  -- Las líneas de cajas de una tienda a un Taller de esas prendas: sus movimientos en la tienda no cuentan sueltos.
  lineas_vuelta as (
    select ti.id
      from retail.transferencia_items ti
      join retail.transferencias t on t.id = ti.transferencia_id
     where t.ubicacion_destino_id in (select u.id from retail.ubicaciones u where u.tipo = 'taller')
       and t.ubicacion_origen_id not in (select u.id from retail.ubicaciones u where u.tipo = 'taller')
       and (t.ubicacion_origen_id, ti.variante_id) in (select pa.tienda, pa.variante_id from pares pa)
  ),
  liberado as (select vu.entrada_id, sum(vu.a_prueba - vu.perdida_a_prueba) as n from vu group by vu.entrada_id),
  -- Cada caja ocupa su tramo en la fila de lo a prueba de esa tienda, talla y color, en el orden en que llegó, sin lo que se liberó.
  tramos as (
    select l.entrada_id, l.tienda, l.taller, l.variante_id, l.created_at, l.pu, l.cu, l.n - coalesce(li.n, 0) as n,
           sum(l.n - coalesce(li.n, 0)) over (partition by l.tienda, l.variante_id order by l.created_at, l.entrada_id) - (l.n - coalesce(li.n, 0)) as desde
      from llegadas l left join liberado li on li.entrada_id = l.entrada_id
  ),
  -- Todo lo que movió el stock de esas tallas y colores en esas tiendas. En el mismo instante, lo que entra va antes que lo que sale.
  mov as (
    select m.id, m.created_at, p.tienda, p.variante_id, d.delta, case when d.delta > 0 then 0 else 1 end as orden,
           coalesce((select l.n from llegadas l where l.entrada_id = m.id), 0)::bigint as a_prueba
      from pares p
      join retail.movimientos m on m.variante_id = p.variante_id and (m.ubicacion_id = p.tienda or m.ubicacion_destino_id = p.tienda)
      cross join lateral (select case
               when m.tipo in ('entrada', 'ajuste') and m.ubicacion_id = p.tienda then m.cantidad
               when m.tipo = 'salida' and m.ubicacion_id = p.tienda then -m.cantidad
               when m.tipo = 'traslado' and m.ubicacion_id = p.tienda and m.ubicacion_destino_id <> p.tienda then -m.cantidad
               when m.tipo = 'traslado' and m.ubicacion_destino_id = p.tienda and m.ubicacion_id <> p.tienda then m.cantidad
               else 0 end as delta) d
     where m.created_at < p_hasta and d.delta <> 0
       and (m.transferencia_item_id is null or m.transferencia_item_id not in (select lv.id from lineas_vuelta lv))
    union all
    -- La salida de una línea de vuelta: sale todo lo que lleva, y lo a prueba que lleva se libera (no se cobra).
    select x.salida_mov, x.salida_en, x.tienda, x.variante_id, -x.n, 1, -x.r
      from (select vu.salida_mov, vu.salida_en, vu.tienda, vu.variante_id, max(vu.linea_cantidad)::bigint as n, sum(vu.a_prueba)::bigint as r
              from vu group by vu.salida_mov, vu.salida_en, vu.tienda, vu.variante_id) x
    union all
    -- Si la caja se cerró con menos, lo a prueba que no llegó vuelve a la fila ese día: la tienda lo perdió y el Taller lo cobra.
    select coalesce(x.recibido_mov, x.salida_mov), x.cerrada_en, x.tienda, x.variante_id, 0, 1, x.perdida
      from (select vu.salida_mov, max(vu.recibido_mov::text)::uuid as recibido_mov, vu.cerrada_en, vu.tienda, vu.variante_id,
                   sum(vu.perdida_a_prueba)::bigint as perdida
              from vu where vu.cerrada_en is not null group by vu.salida_mov, vu.cerrada_en, vu.tienda, vu.variante_id) x
     where x.perdida > 0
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
   where p.cobrado > p.antes and t.n > 0 and t.desde < p.cobrado and t.desde + t.n > p.antes;
$$;
comment on function retail.fn_a_prueba_cobrado_de(timestamptz, uuid, uuid, uuid) is
  'ADR-0738 (7b-2 y 7c): lo a prueba que cada salida de una tienda convirtió en venta del Taller (con lo pagado primero), repartido entre las cajas en el orden en que llegaron. Una caja de vuelta al Taller libera lo a prueba que lleva y, si se cierra con menos, lo a prueba que no llegó se cobra ese día. Por prenda y tienda si se piden; sin la línea p_sin_item.';

-- La de la 7b-2, con su firma de siempre: toda la cuenta. (Un nombre por firma: `pruebas:una-sola-firma`.)
create or replace function retail.fn_a_prueba_cobrado(p_hasta timestamptz)
returns table(salida_id uuid, f date, tienda uuid, taller uuid, entrada_id uuid, cantidad integer, precio numeric, costo numeric)
language sql
stable
set search_path = retail, public, extensions
as $$
  select * from retail.fn_a_prueba_cobrado_de(p_hasta, null::uuid, null::uuid, null::uuid)
$$;

-- ---------- 5. Qué le queda por volver a cada entrada: a prueba y pagado ----------
-- `a_prueba`: lo que llegó a prueba y sigue sin cobrar ni volver (ni viajando de vuelta). `pagada`: el resto de lo que le queda por volver (3c).
create or replace function retail.fn_vuelta_disponible(p_tienda uuid, p_variante uuid, p_sin_item uuid)
returns table(entrada_id uuid, taller uuid, instante timestamptz, a_prueba integer, pagada integer)
language sql
stable
set search_path = retail, public, extensions
as $$
  with
  x as (select * from retail.fn_ventas_internas_por_devolver(p_tienda, p_variante)),
  c as (select c.entrada_id, sum(c.cantidad) as n
          from retail.fn_a_prueba_cobrado_de(clock_timestamp(), p_tienda, p_variante, p_sin_item) c group by c.entrada_id),
  r as (select p.entrada_id, sum(p.a_prueba - p.perdida_a_prueba) as n
          from retail.fn_vueltas_partes(clock_timestamp()) p
         where p.tienda = p_tienda and p.variante_id = p_variante and p.transferencia_item_id is distinct from p_sin_item
         group by p.entrada_id),
  y as (select x.entrada_id, x.taller, x.instante, x.queda,
               greatest(least(retail.fn_a_prueba_de(x.entrada_id) - coalesce(c.n, 0) - coalesce(r.n, 0), x.queda), 0) as ap
          from x left join c on c.entrada_id = x.entrada_id left join r on r.entrada_id = x.entrada_id
         where x.queda > 0)
  select y.entrada_id, y.taller, y.instante, y.ap::integer, (y.queda - y.ap)::integer from y
$$;
comment on function retail.fn_vuelta_disponible(uuid, uuid, uuid) is
  'ADR-0738 (7c): por cada venta interna de esa prenda a esa tienda que todavía puede volver, cuánto es a prueba sin cobrar y cuánto pagado. Sin la línea p_sin_item (la que se está escribiendo).';

-- ---------- 6. El reparto: lo a prueba primero ----------
-- Qué entradas deshace una vuelta de N prendas, desde un instante (la devolución: 90 días) o sin plazo (la falla): las del Taller de la venta más
-- nueva; primero lo a prueba, de la caja más nueva a la más vieja, y después lo pagado, igual. Una fila por entrada. Sin filas si no alcanza.
create or replace function retail.fn_vuelta_reparto_desde(p_tienda uuid, p_variante uuid, p_cantidad integer, p_desde timestamptz)
returns table(orden integer, entrada_id uuid, taller uuid, cantidad integer, a_prueba integer)
language sql
stable
set search_path = retail, public, extensions
as $$
  with
  d as (select x.*, (select h.orden from retail.costo_historial h where h.movimiento_id = x.entrada_id) as libro
          from retail.fn_vuelta_disponible(p_tienda, p_variante, null) x
         where p_desde is null or x.instante >= p_desde),
  t as (select d.taller from d order by d.instante desc, d.libro desc nulls last, d.entrada_id desc limit 1),
  u as (
    select d.entrada_id, d.taller, 1 as paso, d.a_prueba as n, d.instante, d.libro from d join t on t.taller = d.taller where d.a_prueba > 0
    union all
    select d.entrada_id, d.taller, 2, d.pagada, d.instante, d.libro from d join t on t.taller = d.taller where d.pagada > 0
  ),
  o as (
    select u.*, coalesce(sum(u.n) over (w rows between unbounded preceding and 1 preceding), 0) as antes
      from u window w as (order by u.paso, u.instante desc, u.libro desc nulls last, u.entrada_id desc)
  ),
  k as (select o.entrada_id, o.taller, o.paso, least(o.n, p_cantidad - o.antes) as n, o.antes from o where o.antes < p_cantidad)
  select (row_number() over (order by min(k.antes)))::integer, k.entrada_id, k.taller, sum(k.n)::integer,
         coalesce(sum(k.n) filter (where k.paso = 1), 0)::integer
    from k
   where p_cantidad > 0 and (select coalesce(sum(u2.n), 0) from u u2) >= p_cantidad
   group by k.entrada_id, k.taller
   order by min(k.antes)
$$;
comment on function retail.fn_vuelta_reparto_desde(uuid, uuid, integer, timestamptz) is
  'ADR-0738 (7c): qué ventas internas deshace la vuelta al Taller de N prendas de esa prenda en esa tienda, desde ese instante (o sin plazo): las del Taller de la venta más nueva, primero lo a prueba sin cobrar y después lo pagado, cada uno de la caja más nueva a la más vieja. Una fila por entrada; sin filas si no alcanza.';

-- La de la 3c (la falla, sin plazo), con su firma de siempre: ahora también lo a prueba primero. (Un nombre por firma: `pruebas:una-sola-firma`.)
create or replace function retail.fn_vuelta_reparto(p_tienda uuid, p_variante uuid, p_cantidad integer)
returns table(orden integer, entrada_id uuid, taller uuid, cantidad integer)
language sql
stable
set search_path = retail, public, extensions
as $$
  select r.orden, r.entrada_id, r.taller, r.cantidad from retail.fn_vuelta_reparto_desde(p_tienda, p_variante, p_cantidad, null::timestamptz) r
$$;

-- ---------- 7. La última red ----------
-- La de la 3c (lo que se guarda calza con su caja y no pasa de lo que trajo la venta) y, desde la 7c: un solo motivo por línea, la devolución
-- dentro de los 90 días, `a_prueba` lo pone la red, y lo pagado no vuelve mientras quede a prueba de ese Taller que pueda volver.
create or replace function retail.fn_vuelta_al_taller_valida()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_linea record;
  v_queda integer;
  v_instante timestamptz;
  v_costo numeric;
  v_pend integer;
  v_otro integer;
  v_desde timestamptz;
begin
  select ti.variante_id, ti.cantidad, t.ubicacion_origen_id as tienda, t.ubicacion_destino_id as taller, t.estado
    into v_linea
    from retail.transferencia_items ti join retail.transferencias t on t.id = ti.transferencia_id
   where ti.id = new.transferencia_item_id;
  if not found or v_linea.estado = 'anulada' then
    raise exception 'Esa línea no es de una caja que siga en pie.' using hint = 'vuelta_sin_caja';
  end if;
  -- El candado de la variante (el de fn_recalcular_costo_variante) y, bajo él, el costo de tienda de este momento: lo que valía al salir.
  select v.costo into v_costo from retail.variantes v where v.id = v_linea.variante_id for no key update;
  select x.queda, x.instante into v_queda, v_instante
    from retail.fn_ventas_internas_por_devolver(v_linea.tienda, v_linea.variante_id) x
   where x.entrada_id = new.entrada_id and x.taller = v_linea.taller;
  if v_queda is null then
    raise exception 'La caja no le devuelve esa venta al Taller: es otra prenda, otra tienda u otro Taller, o esa entrada no fue una venta del Taller.'
      using hint = 'vuelta_no_corresponde';
  end if;
  if new.cantidad > v_queda then
    raise exception 'De esa caja del Taller quedan % por devolver: no pueden volver %.', v_queda, new.cantidad using hint = 'vuelta_de_mas';
  end if;
  if (select coalesce(sum(a.cantidad), 0) from retail.vueltas_al_taller a where a.transferencia_item_id = new.transferencia_item_id)
     + new.cantidad > v_linea.cantidad then
    raise exception 'Esa línea de la caja lleva % en total: no deshace más.', v_linea.cantidad using hint = 'vuelta_mas_que_la_linea';
  end if;
  -- 7c: una línea vuelve por un solo motivo, y una devolución solo deshace lo que llegó en los últimos 90 días.
  if exists (select 1 from retail.vueltas_al_taller a where a.transferencia_item_id = new.transferencia_item_id and a.motivo <> new.motivo) then
    raise exception 'Una línea vuelve al Taller por falla o por devolución, no por las dos.' using hint = 'vuelta_motivo_mezclado';
  end if;
  v_desde := case when new.motivo = 'devolucion' then retail.fn_devolucion_al_taller_desde() end;
  if v_desde is not null and v_instante < v_desde then
    raise exception 'Esa caja llegó del Taller hace más de 90 días: ya no se devuelve.' using hint = 'devolucion_fuera_de_plazo';
  end if;
  -- 7c: lo a prueba de esa entrada que sigue sin cobrar ni volver lo pone la red, hasta lo que lleva la fila.
  select d.a_prueba into v_pend
    from retail.fn_vuelta_disponible(v_linea.tienda, v_linea.variante_id, new.transferencia_item_id) d where d.entrada_id = new.entrada_id;
  new.a_prueba := least(new.cantidad, coalesce(v_pend, 0));
  -- Lo pagado no vuelve mientras quede a prueba de ese Taller que pueda volver (y que esta línea no esté llevando ya).
  if new.cantidad > new.a_prueba then
    v_otro := (select coalesce(sum(d.a_prueba), 0)
                 from retail.fn_vuelta_disponible(v_linea.tienda, v_linea.variante_id, new.transferencia_item_id) d
                where d.taller = v_linea.taller and d.entrada_id <> new.entrada_id and (v_desde is null or d.instante >= v_desde))
              - (select coalesce(sum(a.a_prueba), 0) from retail.vueltas_al_taller a where a.transferencia_item_id = new.transferencia_item_id);
    if v_otro > 0 then
      raise exception 'Todavía hay % a prueba de esa prenda que vuelve primero: lo pagado vuelve después.', v_otro using hint = 'vuelta_a_prueba_primero';
    end if;
  end if;
  new.costo_tienda := v_costo;
  return new;
end
$$;

-- ---------- 8. Una sola puerta de vuelta al Taller ----------
-- Al terminar la operación, cada línea de una caja de una tienda a un Taller deshace exactamente lo que lleva. La caja común no puede.
create or replace function retail.fn_caja_al_taller_con_su_vuelta()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_origen uuid;
  v_destino uuid;
  v_estado text;
begin
  select t.ubicacion_origen_id, t.ubicacion_destino_id, t.estado into v_origen, v_destino, v_estado
    from retail.transferencias t where t.id = new.transferencia_id;
  if v_estado = 'anulada' or retail.fn_taller_de_la_sede(v_destino) is null or retail.fn_taller_de_la_sede(v_origen) is not null then
    return null;
  end if;
  if coalesce((select sum(a.cantidad) from retail.vueltas_al_taller a where a.transferencia_item_id = new.id), 0) <> new.cantidad then
    raise exception 'Una tienda le manda prendas al Taller solo con «Devolver al Taller» (hasta 90 días desde que llegaron) o, si tienen falla, desde Dañadas. Lo que no hizo el Taller va a otra tienda.'
      using errcode = 'P0001', hint = 'taller_una_sola_puerta';
  end if;
  return null;
end
$$;
-- Un disparador de restricción no admite `or replace` (Postgres): se crea solo si falta, como el de la 3d. Nunca `drop trigger` (ADR-0195).
do $do$
begin
  if not exists (select 1 from pg_trigger where tgname = 'caja_al_taller_con_su_vuelta' and tgrelid = 'retail.transferencia_items'::regclass) then
    create constraint trigger caja_al_taller_con_su_vuelta
      after insert on retail.transferencia_items
      deferrable initially deferred
      for each row execute function retail.fn_caja_al_taller_con_su_vuelta();
  end if;
end
$do$;

-- ---------- 9. Lo que la tienda puede devolver hoy ----------
-- Por prenda, de lo que llegó del Taller con precio en los últimos 90 días: cuánto hay en el almacén de la tienda (de ahí sale toda caja), cuánto se
-- puede devolver (lo menor), cuánto de eso está a prueba, y cuándo vencen las primeras (las de la caja más vieja que todavía cuenta) y cuántas son;
-- con su modelo, su talla y su color, como los ve la tienda.
create or replace function retail.fn_por_devolver_al_taller(p_tienda uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_desde timestamptz := retail.fn_devolucion_al_taller_desde();
begin
  if retail.fn_ve_modulo('traslados') is not true then
    raise exception 'Ver qué se le puede devolver al Taller necesita el módulo Traslados en tu rol' using errcode = '42501', hint = 'devolucion_sin_modulo';
  end if;
  if not retail.fn_puede_operar_ubicacion(p_tienda) then
    raise exception 'No puedes devolver al Taller desde esa tienda: no es tu sede.' using errcode = '42501', hint = 'devolucion_sin_tienda';
  end if;
  return coalesce((
    with
    pr as (
      select distinct m.variante_id
        from retail.movimientos m
       where m.ubicacion_id = p_tienda and m.tipo = 'entrada' and m.motivo = 'traslado_entrada' and m.transferencia_recepcion_id is not null
         and m.created_at >= v_desde
    ),
    d as (
      select pr.variante_id, x.* from pr cross join lateral retail.fn_vuelta_disponible(p_tienda, pr.variante_id, null) x
       where x.instante >= v_desde
    ),
    -- Un solo Taller por caja: el de la venta más nueva de cada prenda (como el reparto).
    t as (select distinct on (d.variante_id) d.variante_id, d.taller from d order by d.variante_id, d.instante desc, d.entrada_id desc),
    s as (select st.variante_id, coalesce(sum(st.cantidad - coalesce(st.cantidad_apartada, 0)), 0) as almacen
            from retail.stock st
           where st.ubicacion_id = p_tienda and st.sububicacion_id = retail.fn_sububicacion_por_defecto(p_tienda, 'traslado_salida')
           group by st.variante_id),
    dt as (select d.*, (d.instante at time zone 'America/Lima')::date as dia,
                  (min(d.instante) over (partition by d.variante_id) at time zone 'America/Lima')::date as primer_dia
             from d join t on t.variante_id = d.variante_id and t.taller = d.taller),
    g as (
      select dt.variante_id, dt.taller, sum(dt.a_prueba + dt.pagada) as total, sum(dt.a_prueba) as a_prueba,
             min(dt.primer_dia) + 90 as vence,
             sum(dt.a_prueba + dt.pagada) filter (where dt.dia = dt.primer_dia) as primeras
        from dt
       group by dt.variante_id, dt.taller
    )
    select jsonb_agg(jsonb_build_object(
             'variante_id', g.variante_id, 'taller_id', g.taller, 'taller', u.nombre,
             'producto_id', p.id, 'referencia', p.referencia, 'codigo', coalesce(v.codigo, v.sku),
             'talla', ta.valor, 'color', co.nombre, 'color_hex', co.hex,
             'almacen', coalesce(s.almacen, 0), 'puede', least(coalesce(s.almacen, 0), g.total),
             'a_prueba', least(coalesce(s.almacen, 0), g.total, g.a_prueba),
             'vence', g.vence, 'vencen', least(coalesce(s.almacen, 0), g.primeras))
           order by g.vence, p.referencia, ta.valor, co.nombre, v.id)
      from g
      join retail.variantes v on v.id = g.variante_id
      join retail.productos p on p.id = v.producto_id
      join retail.ubicaciones u on u.id = g.taller
      left join retail.tallas ta on ta.id = v.talla_id
      left join retail.colores co on co.codigo = v.color_codigo
      left join s on s.variante_id = g.variante_id
     where g.total > 0
  ), '[]'::jsonb);
end
$$;
comment on function retail.fn_por_devolver_al_taller(uuid) is
  'ADR-0738 (7c): lo que esa tienda le puede devolver hoy al Taller, por prenda: lo que hay en su almacén, cuánto se puede devolver (lo menor entre eso y lo que llegó del Taller con precio en los últimos 90 días y sigue por volver), cuánto de eso está a prueba, y la fecha y la cantidad de las primeras que vencen. Necesita Traslados y operar esa tienda.';

-- ---------- 10. «Devolver al Taller» ----------
create or replace function retail.devolver_al_taller(p_tienda uuid, p_items jsonb, p_fecha_estimada_llegada timestamptz, p_nota text, p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
  v_actor uuid;
  v_desde timestamptz := retail.fn_devolucion_al_taller_desde();
  v_variantes uuid[];
  v_item jsonb;
  v_var uuid;
  v_cant integer;
  v_taller uuid;
  v_t uuid;
  v_hay integer;
  v_alm integer;
  v_ref text;
  v_traslado uuid;
begin
  if p_token is null then
    raise exception 'Falta la marca de este intento. Cierra la ventana y vuelve a abrirla.' using hint = 'devolucion_sin_token';
  end if;
  if retail.fn_ve_modulo('traslados') is not true then
    raise exception 'Devolver al Taller necesita el módulo Traslados en tu rol' using errcode = '42501', hint = 'devolucion_sin_modulo';
  end if;
  if char_length(v_nota) > 180 then
    raise exception 'La nota va hasta 180 letras' using hint = 'devolucion_nota_larga';
  end if;
  -- El mismo pedido repetido (se perdió la respuesta) devuelve la misma caja; el mismo token con otro contenido se rechaza.
  perform retail.fn_intento_con_huella('devolver_al_taller', p_token,
                                       md5(jsonb_build_array(p_tienda, p_items, p_fecha_estimada_llegada, v_nota)::text));
  v_traslado := (select t.id from retail.transferencias t where t.token_cliente = p_token);
  if v_traslado is not null then
    return (select jsonb_build_object('ya_registrada', true, 'traslado_id', t.id, 'numero', t.numero, 'taller', u.nombre,
                                      'unidades', (select coalesce(sum(ti.cantidad), 0) from retail.transferencia_items ti where ti.transferencia_id = t.id))
              from retail.transferencias t join retail.ubicaciones u on u.id = t.ubicacion_destino_id where t.id = v_traslado);
  end if;
  if retail.fn_taller_de_la_sede(p_tienda) is not null then
    raise exception 'El Taller no se devuelve a sí mismo: esto es para una tienda.' using hint = 'devolucion_desde_el_taller';
  end if;
  if not retail.fn_puede_operar_ubicacion(p_tienda) then
    raise exception 'No puedes devolver al Taller desde esa tienda: no es tu sede.' using errcode = '42501', hint = 'devolucion_sin_tienda';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Elige quién hace esta operación' using errcode = '42501', hint = 'responsable_requerido';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Elige al menos una prenda para devolver.' using hint = 'devolucion_sin_prendas';
  end if;
  v_variantes := array(select (e ->> 'variante_id')::uuid from jsonb_array_elements(p_items) e);
  if cardinality(v_variantes) <> (select count(distinct x) from unnest(v_variantes) x) then
    raise exception 'Una prenda va una sola vez en la caja.' using hint = 'devolucion_prenda_repetida';
  end if;

  -- Candados en orden (ADR-0190): las variantes (el de `fn_recalcular_costo_variante`) y su stock en la tienda. Después se mira qué alcanza.
  perform retail.fn_bloquear_en_orden(p_tienda, v_variantes, true);
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_var := (v_item ->> 'variante_id')::uuid;
    v_cant := (v_item ->> 'cantidad')::integer;
    v_ref := coalesce((select p.referencia from retail.variantes v join retail.productos p on p.id = v.producto_id where v.id = v_var), 'esa prenda');
    if v_cant is null or v_cant <= 0 then
      raise exception 'Di cuántas de % devuelves.', v_ref using hint = 'devolucion_cantidad';
    end if;
    v_t := (select r.taller from retail.fn_vuelta_reparto_desde(p_tienda, v_var, v_cant, v_desde) r limit 1);
    if v_t is null then
      v_hay := (select coalesce(sum(d.a_prueba + d.pagada), 0) from retail.fn_vuelta_disponible(p_tienda, v_var, null) d where d.instante >= v_desde);
      if v_hay = 0 then
        raise exception 'De % no le llegó nada del Taller con precio en los últimos 90 días, o ya volvió todo: no se devuelve.', v_ref
          using hint = 'devolucion_sin_venta';
      end if;
      raise exception 'De % se pueden devolver %, no %.', v_ref, v_hay, v_cant using hint = 'devolucion_no_alcanza';
    end if;
    if v_taller is null then
      v_taller := v_t;
    elsif v_taller <> v_t then
      raise exception 'Estas prendas vienen de dos talleres: devuélvelas en dos cajas.' using hint = 'devolucion_dos_talleres';
    end if;
    v_alm := (select coalesce(sum(st.cantidad - coalesce(st.cantidad_apartada, 0)), 0) from retail.stock st
               where st.ubicacion_id = p_tienda and st.variante_id = v_var
                 and st.sububicacion_id = retail.fn_sububicacion_por_defecto(p_tienda, 'traslado_salida'));
    if v_alm < v_cant then
      raise exception 'En el almacén hay % de %: baja del piso las que faltan antes de devolverlas.', v_alm, v_ref using hint = 'devolucion_sin_stock';
    end if;
  end loop;

  -- La caja: la de siempre (sale del almacén de la tienda), con la nota que lo dice para quien la recibe.
  v_traslado := retail.iniciar_traslado(p_tienda, v_taller, p_items, p_fecha_estimada_llegada,
                                        left('Devolución: ' || coalesce(v_nota, 'lo que no se vendió'), 200), p_token);
  -- Qué entradas deshace cada línea: la misma regla que decidió qué se podía.
  insert into retail.vueltas_al_taller (transferencia_item_id, orden, entrada_id, cantidad, motivo)
  select ti.id, r.orden, r.entrada_id, r.cantidad, 'devolucion'
    from retail.transferencia_items ti
    cross join lateral retail.fn_vuelta_reparto_desde(p_tienda, ti.variante_id, ti.cantidad, v_desde) r
   where ti.transferencia_id = v_traslado
   order by ti.variante_id, r.orden;

  return (select jsonb_build_object('ya_registrada', false, 'traslado_id', t.id, 'numero', t.numero, 'taller', u.nombre,
                                    'unidades', (select coalesce(sum(ti.cantidad), 0) from retail.transferencia_items ti where ti.transferencia_id = t.id))
            from retail.transferencias t join retail.ubicaciones u on u.id = t.ubicacion_destino_id where t.id = v_traslado);
end
$$;
comment on function retail.devolver_al_taller(uuid, jsonb, timestamptz, text, uuid) is
  'ADR-0738 (7c), «Devolver al Taller»: manda al Taller, en una caja («Devolución: …») que sale del almacén de la tienda, prendas que le llegaron con precio en los últimos 90 días. Cada línea deshace primero lo a prueba y después lo pagado (vueltas_al_taller); la venta se deshace cuando el Taller la recibe. Necesita Traslados, operar la tienda y quién lo hace.';

-- ---------- 11. Los reemplazos anclados ----------
-- Reemplaza `p_viejo` por `p_nuevo` en la función viva; `p_viejo` tiene que aparecer exactamente una vez. Si `p_nuevo` ya está, no hace nada.
create or replace function pg_temp.reemplazar_20261208205000(p_firma text, p_viejo text, p_nuevo text)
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

-- 11a. El diario parte la vuelta: lo a prueba solo se libera (4697 y 2097); lo pagado deshace la venta (7019 y 691).
-- Primero la fila de lo liberado (la columna nueva la lee).
select pg_temp.reemplazar_20261208205000(
  'retail.fn_asientos_venta_interna(date,date,boolean,uuid[])',
  $v$      cross join lateral retail.fn_vuelta_recibida(m.id) r
     where m.created_at >= lim.ini and m.created_at < lim.fin$v$,
  $v$      cross join lateral retail.fn_vuelta_recibida(m.id) r
      -- 20261208205000 (ADR-0738, 7c): cuánto de lo recibido de esa entrada era a prueba.
      left join lateral (select sum(p.liberada) as n from retail.fn_vueltas_partes(lim.fin) p
                          where p.recibido_mov = m.id and p.entrada_id = r.entrada_id) lb on true
     where m.created_at >= lim.ini and m.created_at < lim.fin$v$
);
select pg_temp.reemplazar_20261208205000(
  'retail.fn_asientos_venta_interna(date,date,boolean,uuid[])',
  $v$           round(sum(r.cantidad * r.precio), 2) as precio,
           sum(r.cantidad) * h.costo_unitario_nuevo as costo,$v$,
  $v$           round(sum(r.cantidad * r.precio), 2) as precio,
           sum(r.cantidad) * h.costo_unitario_nuevo as costo,
           -- 20261208205000 (ADR-0738, 7c): de lo recibido, lo que era a prueba se libera a su precio y su costo (lo recibido cubre primero eso).
           round(sum(coalesce(lb.n, 0) * r.precio), 2) as precio_lib,
           round(sum(coalesce(lb.n, 0) * r.costo), 2) as costo_lib,$v$
);
select pg_temp.reemplazar_20261208205000(
  'retail.fn_asientos_venta_interna(date,date,boolean,uuid[])',
  $v$  select d.f, d.taller, 'vuelta_al_taller:' || d.id, 'vuelta_al_taller', '7019', d.precio, 0, 'movimientos', d.id, 'La falla vuelve: se resta lo que cobró'
    from d where p_todo or d.taller = any (p_ubics)$v$,
  $v$  select d.f, d.taller, 'vuelta_al_taller:' || d.id, 'vuelta_al_taller', '7019', d.precio - d.precio_lib, 0, 'movimientos', d.id,
         'Vuelve al Taller: se resta lo que cobró'
    from d where (p_todo or d.taller = any (p_ubics)) and d.precio <> d.precio_lib
  union all
  -- 20261208205000 (ADR-0738, 7c): lo que volvió estando a prueba no se había cobrado: solo se libera.
  select d.f, d.taller, 'vuelta_al_taller:' || d.id, 'vuelta_al_taller', '4697', d.precio_lib, 0, 'movimientos', d.id,
         'Vuelve sin venderse: se libera lo que estaba a prueba'
    from d where (p_todo or d.taller = any (p_ubics)) and d.precio_lib <> 0$v$
);
select pg_temp.reemplazar_20261208205000(
  'retail.fn_asientos_venta_interna(date,date,boolean,uuid[])',
  $v$  select d.f, d.taller, 'vuelta_al_taller:' || d.id, 'vuelta_al_taller', '691', 0, d.costo, 'movimientos', d.id, 'Se le quita lo que le costó'
    from d where p_todo or d.taller = any (p_ubics)$v$,
  $v$  select d.f, d.taller, 'vuelta_al_taller:' || d.id, 'vuelta_al_taller', '691', 0, d.costo - d.costo_lib, 'movimientos', d.id, 'Se le quita lo que le costó'
    from d where (p_todo or d.taller = any (p_ubics)) and d.costo <> d.costo_lib
  union all
  -- 20261208205000 (ADR-0738, 7c): el costo de lo que estaba a prueba sale de donde esperaba.
  select d.f, d.taller, 'vuelta_al_taller:' || d.id, 'vuelta_al_taller', '2097', 0, d.costo_lib, 'movimientos', d.id, 'Sale de lo que estaba a prueba'
    from d where (p_todo or d.taller = any (p_ubics)) and d.costo_lib <> 0$v$
);

-- 11b. El margen a prueba deja de contar lo que volvió estando a prueba (el día en que el Taller lo recibe, como su asiento).
select pg_temp.reemplazar_20261208205000(
  'retail.fn_margen_a_prueba_al(date)',
  $v$         - coalesce((select sum(c.precio - c.costo) from retail.fn_a_prueba_cobrado(((p_corte + 1)::timestamp at time zone 'America/Lima')) c), 0)$v$,
  $v$         - coalesce((select sum(c.precio - c.costo) from retail.fn_a_prueba_cobrado(((p_corte + 1)::timestamp at time zone 'America/Lima')) c), 0)
         -- 20261208205000 (ADR-0738, 7c): menos lo que volvió al Taller estando a prueba, redondeado por recepción como su asiento.
         - coalesce((select sum(round(x.p, 2) - round(x.c, 2))
                       from (select pt.recibido_mov, sum(pt.liberada * vi.precio) as p, sum(pt.liberada * vi.costo) as c
                               from retail.fn_vueltas_partes(((p_corte + 1)::timestamp at time zone 'America/Lima')) pt
                               cross join lateral retail.fn_venta_interna_de(pt.entrada_id) vi
                              where pt.liberada > 0 and pt.recibido_en < ((p_corte + 1)::timestamp at time zone 'America/Lima')
                              group by pt.recibido_mov) x), 0)$v$
);

-- ---------- 12. Los permisos ----------
revoke all on function retail.fn_devolucion_al_taller_desde() from public, anon, authenticated;
revoke all on function retail.fn_vueltas_partes(timestamptz) from public, anon, authenticated;
revoke all on function retail.fn_a_prueba_cobrado_de(timestamptz, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function retail.fn_a_prueba_cobrado(timestamptz) from public, anon, authenticated;
revoke all on function retail.fn_vuelta_disponible(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function retail.fn_vuelta_reparto_desde(uuid, uuid, integer, timestamptz) from public, anon, authenticated;
revoke all on function retail.fn_vuelta_reparto(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function retail.fn_vuelta_al_taller_valida() from public, anon, authenticated;
revoke all on function retail.fn_caja_al_taller_con_su_vuelta() from public, anon, authenticated;
-- Las dos de la pantalla: con sesión.
revoke all on function retail.fn_por_devolver_al_taller(uuid) from public, anon;
grant execute on function retail.fn_por_devolver_al_taller(uuid) to authenticated;
revoke all on function retail.devolver_al_taller(uuid, jsonb, timestamptz, text, uuid) from public, anon;
grant execute on function retail.devolver_al_taller(uuid, jsonb, timestamptz, text, uuid) to authenticated;

reset lock_timeout;
