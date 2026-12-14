-- ============================================================================
-- 20261205151000_lineas_del_balance.sql — CAYLA V2 (ADR-0734, antes de la actividad 4 de ADR-0733)
--
-- EL PROBLEMA PRIMERO.
--   La actividad 4 quita del consolidado el margen del Taller que sigue en las tiendas: necesita saber, a una fecha, cuántas prendas de cada
--   talla y color tenía CAYLA en las tiendas y viajando. Esa cuenta ya existe, una sola vez, dentro del Balance (`fn_bal_stock`: el stock de
--   hoy menos lo que se movió después, sin lo que en una sede es de CLAURE, con lo vendido por la web), pero sale sumada por sede y en soles.
--   Copiarla para la 4 dejaría dos cuentas de lo mismo, y el próximo cambio (otra empresa en una sede, otra regla de la web) arreglaría una sola.
--
-- QUÉ HACE (no cambia ninguna cifra).
--   1. `fn_bal_stock_lineas(fecha, prendas)`: la mercadería de CAYLA al corte, por prenda y sede. Es el cuerpo de `fn_bal_stock` tal cual, sin
--      la última consulta, que valorizaba. Con una lista de prendas (opcional) devuelve solo las suyas, y pregunta el dueño de cada movimiento
--      solo para ellas: es lo caro de la cuenta.
--   2. `fn_bal_transito_lineas(fecha)`: lo que viaja al corte, por prenda y sede de donde salió. Es el cuerpo de `fn_bal_transito` tal cual,
--      sin la valorización.
--   3. `fn_bal_stock` y `fn_bal_transito` leen esas líneas y las valorizan igual que antes: cada sede a su costo (ADR-0734).
--
-- CONTRATO (Liskov)
--   PROMETE: `fn_bal_stock` y `fn_bal_transito` devuelven lo mismo que antes, para cualquier fecha; las líneas sumadas por sede son las
--            unidades de `fn_bal_stock`, y las de lo que viaja son las prendas que `fn_bal_transito` valoriza.
--   ASUME:   las dos funciones son las que dejó la 3a (20261204202000): se reemplaza su cuerpo entero, y si alguien lo cambió en vivo, la
--            migración aborta en vez de pisarlo.
--   NO HACE: no valoriza las líneas (eso sigue en el Balance) ni abre nada: las dos funciones nuevas son de uso interno, como las del Balance.
--
-- DECIDÍ separar la cuenta de las prendas de la de los soles y dejar la de las prendas en una sola función, que leen el Balance y la 4.
-- DESCARTÉ copiar esa cuenta en la función de la 4: el día que cambie una regla del stock al corte (como cuando entró CLAURE, ADR-0558), una de
-- las dos copias quedaría vieja y el consolidado restaría el margen de prendas que el Balance ya no cuenta. SE ROMPE SI alguien vuelve a pegar
-- una migración vieja que parcha `fn_bal_stock` o `fn_bal_transito` por ancla (20261015115000, 20261028212000, la 3a): no encuentra su texto y
-- aborta entera, que es lo que se quiere. Para volver a pegarla, primero se deshace esta y después se vuelve a pegar
-- (`scripts/pruebas/_deshacer_20261205151000.mjs` lo hace dentro de las pruebas).
--
-- DECIDÍ que la cuenta de prendas acepte una lista de prendas. DESCARTÉ que la 4 pida la cuenta entera: el 2026-12-05, contar a una fecha de
-- octubre tomaba 8.7 s en producción, casi todo en `fn_dueno_del_movimiento` (16,855 llamadas, una por movimiento desde el corte, para saber
-- si la prenda es de CLAURE), y el estado de resultados la pediría dos veces; la 4 solo necesita las prendas que llevan margen del Taller.
-- SE ROMPE SI alguien agrega a la cuenta otra parte cara por fila que no mire la lista: la 4 volvería a pagar la cuenta entera.
--
-- PEGADO: una sola parte, después de la 3c (20261205003000) y antes de la 4 (20261205152000), en la misma ventana. Se puede pegar dos veces.
-- ============================================================================

set lock_timeout = '3s';

-- 1. La mercadería de CAYLA al corte, por prenda y sede: el cuerpo de `fn_bal_stock`, sin valorizar.
create or replace function retail.fn_bal_stock_lineas(p_corte date, p_variantes uuid[] default null)
returns table(variante_id uuid, ubicacion_id uuid, cantidad bigint)
language sql
stable
set search_path = retail, public, extensions
as $f$
  with
  fin as (select ((p_corte + 1)::timestamp at time zone 'America/Lima') as t, p_corte >= retail.fn_hoy_lima() as es_hoy),
  actual as (select s.variante_id, s.ubicacion_id, sum(s.cantidad)::bigint as q from retail.stock s group by 1, 2),
  -- ADR-0558: lo que en una sede con dos empresas NO es de la casa (hoy, lo de CLAURE) está en el estante pero no es mercadería de CAYLA:
  -- es del otro dueño y se le debe al venderlo. Es lo que guarda `stock_dueno` hoy, menos lo que se movió después del corte con un dueño
  -- ajeno (el mismo cálculo de `despues`). El diario, por su lado, nunca lo sumó a la 201 (`fn_asientos_claure` reclasifica su salida).
  de_otros as (
    select z.variante_id, z.ubicacion_id, -sum(z.q)::bigint as q
      from (
        select d.variante_id, d.ubicacion_id, d.cantidad::bigint as q
          from retail.stock_dueno d
        union all
        select m.variante_id, m.ubicacion_id, -(case m.tipo when 'salida' then -m.cantidad else m.cantidad end)::bigint
          from retail.movimientos m cross join fin
         where m.created_at >= fin.t and m.tipo in ('entrada', 'salida', 'ajuste')
           -- ADR-0734 (antes de la 4): con una lista de prendas, el dueño se pregunta solo para ellas (es lo caro de esta cuenta).
           and (p_variantes is null or m.variante_id = any (p_variantes))
           and m.ubicacion_id in (select u.id from retail.ubicaciones u where retail.fn_sede_con_dos_empresas(u.id))
           and retail.fn_dueno_del_movimiento(m.empresa_id, m.ubicacion_id, m.variante_id) <> retail.fn_empresa_casa_id()
        union all
        -- Lo vendido por la web de otro dueño que todavía no se entregó: `vendido_web` ya lo resta de la tienda y arriba ya salió como
        -- ajeno; aquí se devuelve una vez para que no se reste dos veces (lo vendido y no anulado, con las condiciones de `vendido_web`).
        select vi.variante_id, v.ubicacion_id, -sum(vi.cantidad)::bigint
          from retail.pedido_web_lineas l
          join retail.venta_items vi on vi.id = l.venta_item_id
          join retail.ventas v on v.id = vi.venta_id
          cross join fin
         where v.created_at < fin.t and not coalesce(v.es_prueba, false)
           and not exists (select 1 from retail.movimientos m where m.venta_item_id = vi.id and m.tipo = 'salida' and m.created_at < fin.t)
           and not (v.estado = 'anulada' and v.anulado_en < fin.t)
           and coalesce(retail.fn_dueno_de_la_linea(vi.id), retail.fn_empresa_casa_id()) <> retail.fn_empresa_casa_id()
         group by 1, 2
      ) z
     group by 1, 2
  ),
  despues as (
    select m.variante_id, m.ubicacion_id,
           -sum(case m.tipo when 'entrada' then m.cantidad when 'salida' then -m.cantidad when 'ajuste' then m.cantidad
                            when 'traslado' then -m.cantidad else 0 end)::bigint as q
      from retail.movimientos m cross join fin
     where m.created_at >= fin.t and m.tipo in ('entrada', 'salida', 'ajuste', 'traslado')
     group by 1, 2
    union all
    select m.variante_id, m.ubicacion_destino_id, -sum(m.cantidad)::bigint
      from retail.movimientos m cross join fin
     where m.created_at >= fin.t and m.tipo = 'traslado'
     group by 1, 2
    -- ADR-0558: lo de otro dueño se resta de la mercadería de CAYLA (negativo, como lo que se devuelve del stock).
    union all select * from de_otros
  ),
  -- ADR-0408 (anular un pedido pagado): de eso, lo de una venta que se anuló antes del corte vuelve a ser de CAYLA (el diario la
  -- revierte ese día y devuelve la prenda a la mercadería). Es exactamente lo que `vendido_web` resta de más: se suma en la consulta final.
  anulado_web as (
    select vi.variante_id, v.ubicacion_id, sum(vi.cantidad)::bigint as q
      from retail.pedido_web_lineas l
      join retail.venta_items vi on vi.id = l.venta_item_id
      join retail.ventas v on v.id = vi.venta_id
      cross join fin
     where v.created_at < fin.t and not coalesce(v.es_prueba, false)
       and not exists (select 1 from retail.movimientos m where m.venta_item_id = vi.id and m.tipo = 'salida' and m.created_at < fin.t)
       and v.estado = 'anulada' and v.anulado_en < fin.t
       and vi.variante_id <> '22222222-2222-4222-8222-222222222222'
     group by 1, 2
  ),
  -- ADR-0408 act. 10: lo vendido por la web que al cierre de ese día todavía no se entregaba ya es del cliente (su venta lo sacó de
  -- la mercadería en el diario): se descuenta de su tienda, aunque la prenda espere ahí o todavía falte conseguirla.
  vendido_web as (
    select vi.variante_id, v.ubicacion_id, -sum(vi.cantidad)::bigint as q
      from retail.pedido_web_lineas l
      join retail.venta_items vi on vi.id = l.venta_item_id
      join retail.ventas v on v.id = vi.venta_id
      cross join fin
     where v.created_at < fin.t and not coalesce(v.es_prueba, false)
       and not exists (select 1 from retail.movimientos m where m.venta_item_id = vi.id and m.tipo = 'salida' and m.created_at < fin.t)
     group by 1, 2
  ),
  al_corte as (
    select x.variante_id, x.ubicacion_id, sum(x.q) as q
      from (select * from actual union all select * from despues union all select * from vendido_web) x
     where x.variante_id <> '22222222-2222-4222-8222-222222222222'
     group by 1, 2
    having sum(x.q) <> 0
  )
  -- Una línea por prenda y sede: lo vendido por la web y anulado antes del corte se suma a la suya. Sin `having`: una línea que se
  -- compensa a cero sigue diciendo que esa sede tenía mercadería que contar, como cuando se valorizaba aquí mismo.
  -- Con una lista de prendas, solo las suyas (arriba ya se filtró lo caro; el resto de la cuenta no cambia).
  select a.variante_id, a.ubicacion_id, sum(a.q)::bigint
    from (select * from al_corte union all select * from anulado_web) a
   where p_variantes is null or a.variante_id = any (p_variantes)
   group by a.variante_id, a.ubicacion_id;
$f$;

revoke all on function retail.fn_bal_stock_lineas(date, uuid[]) from public, anon, authenticated;

comment on function retail.fn_bal_stock_lineas(date, uuid[]) is
  'ADR-0734: la mercadería de CAYLA al corte, por prenda y sede (sin lo de otra empresa, con lo vendido por la web); con una lista de prendas, solo las suyas. La valorizan fn_bal_stock y el margen del Taller sin vender.';

-- 2. Lo que viaja al corte, por prenda y sede de donde salió: el cuerpo de `fn_bal_transito`, sin valorizar.
create or replace function retail.fn_bal_transito_lineas(p_corte date)
returns table(variante_id uuid, ubicacion_origen_id uuid, cantidad bigint)
language sql
stable
set search_path = retail, public, extensions
as $f$
  with
  fin as (select ((p_corte + 1)::timestamp at time zone 'America/Lima') as t, p_corte >= retail.fn_hoy_lima() as es_hoy),
  env as (
    select ti.transferencia_id as tid, m.variante_id, sum(m.cantidad) as q
      from retail.movimientos m join retail.transferencia_items ti on ti.id = m.transferencia_item_id cross join fin
     where m.tipo = 'salida' and m.created_at < fin.t
     group by 1, 2
  ),
  rec as (
    select tr.transferencia_id as tid, m.variante_id, sum(m.cantidad) as q
      from retail.movimientos m join retail.transferencia_recepciones tr on tr.id = m.transferencia_recepcion_id cross join fin
     where m.tipo = 'entrada' and m.created_at < fin.t
     group by 1, 2
  )
  select e.variante_id, t.ubicacion_origen_id, sum(e.q - coalesce(r.q, 0))::bigint
    from env e
    left join rec r on r.tid = e.tid and r.variante_id = e.variante_id
    join retail.transferencias t on t.id = e.tid
    cross join fin
   where e.q > coalesce(r.q, 0) and not (t.cerrado_en is not null and t.cerrado_en < fin.t)
     and not (t.anulado_en is not null and t.anulado_en < fin.t)
   group by e.variante_id, t.ubicacion_origen_id;
$f$;

revoke all on function retail.fn_bal_transito_lineas(date) from public, anon, authenticated;

comment on function retail.fn_bal_transito_lineas(date) is
  'ADR-0734: lo que viaja al corte, por prenda y sede de donde salió. Lo valorizan fn_bal_transito y el margen del Taller sin vender.';

-- 3. El Balance lee esas líneas y las valoriza como antes. Se reemplaza el cuerpo ENTERO que dejó la 3a: si alguien lo cambió en vivo, no se
--    pisa. Si el cuerpo nuevo ya está, no hace nada.
create or replace function pg_temp.reemplazar_lineas(p_firma text, p_viejo text, p_nuevo text)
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
    raise exception '% cambió desde que se escribió esta migración: su cuerpo aparece % veces (se esperaba 1). Regenera el reemplazo desde su definición real.',
      p_firma, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

select pg_temp.reemplazar_lineas(
  'retail.fn_bal_stock(date)',
  $v$
  with
  fin as (select ((p_corte + 1)::timestamp at time zone 'America/Lima') as t, p_corte >= retail.fn_hoy_lima() as es_hoy),
  actual as (select s.variante_id, s.ubicacion_id, sum(s.cantidad)::bigint as q from retail.stock s group by 1, 2),
  -- ADR-0558: lo que en una sede con dos empresas NO es de la casa (hoy, lo de CLAURE) está en el estante pero no es mercadería de CAYLA:
  -- es del otro dueño y se le debe al venderlo. Es lo que guarda `stock_dueno` hoy, menos lo que se movió después del corte con un dueño
  -- ajeno (el mismo cálculo de `despues`). El diario, por su lado, nunca lo sumó a la 201 (`fn_asientos_claure` reclasifica su salida).
  de_otros as (
    select z.variante_id, z.ubicacion_id, -sum(z.q)::bigint as q
      from (
        select d.variante_id, d.ubicacion_id, d.cantidad::bigint as q
          from retail.stock_dueno d
        union all
        select m.variante_id, m.ubicacion_id, -(case m.tipo when 'salida' then -m.cantidad else m.cantidad end)::bigint
          from retail.movimientos m cross join fin
         where m.created_at >= fin.t and m.tipo in ('entrada', 'salida', 'ajuste')
           and m.ubicacion_id in (select u.id from retail.ubicaciones u where retail.fn_sede_con_dos_empresas(u.id))
           and retail.fn_dueno_del_movimiento(m.empresa_id, m.ubicacion_id, m.variante_id) <> retail.fn_empresa_casa_id()
        union all
        -- Lo vendido por la web de otro dueño que todavía no se entregó: `vendido_web` ya lo resta de la tienda y arriba ya salió como
        -- ajeno; aquí se devuelve una vez para que no se reste dos veces (lo vendido y no anulado, con las condiciones de `vendido_web`).
        select vi.variante_id, v.ubicacion_id, -sum(vi.cantidad)::bigint
          from retail.pedido_web_lineas l
          join retail.venta_items vi on vi.id = l.venta_item_id
          join retail.ventas v on v.id = vi.venta_id
          cross join fin
         where v.created_at < fin.t and not coalesce(v.es_prueba, false)
           and not exists (select 1 from retail.movimientos m where m.venta_item_id = vi.id and m.tipo = 'salida' and m.created_at < fin.t)
           and not (v.estado = 'anulada' and v.anulado_en < fin.t)
           and coalesce(retail.fn_dueno_de_la_linea(vi.id), retail.fn_empresa_casa_id()) <> retail.fn_empresa_casa_id()
         group by 1, 2
      ) z
     group by 1, 2
  ),
  despues as (
    select m.variante_id, m.ubicacion_id,
           -sum(case m.tipo when 'entrada' then m.cantidad when 'salida' then -m.cantidad when 'ajuste' then m.cantidad
                            when 'traslado' then -m.cantidad else 0 end)::bigint as q
      from retail.movimientos m cross join fin
     where m.created_at >= fin.t and m.tipo in ('entrada', 'salida', 'ajuste', 'traslado')
     group by 1, 2
    union all
    select m.variante_id, m.ubicacion_destino_id, -sum(m.cantidad)::bigint
      from retail.movimientos m cross join fin
     where m.created_at >= fin.t and m.tipo = 'traslado'
     group by 1, 2
    -- ADR-0558: lo de otro dueño se resta de la mercadería de CAYLA (negativo, como lo que se devuelve del stock).
    union all select * from de_otros
  ),
  -- ADR-0408 (anular un pedido pagado): de eso, lo de una venta que se anuló antes del corte vuelve a ser de CAYLA (el diario la
  -- revierte ese día y devuelve la prenda a la mercadería). Es exactamente lo que `vendido_web` resta de más: se suma en la consulta final.
  anulado_web as (
    select vi.variante_id, v.ubicacion_id, sum(vi.cantidad)::bigint as q
      from retail.pedido_web_lineas l
      join retail.venta_items vi on vi.id = l.venta_item_id
      join retail.ventas v on v.id = vi.venta_id
      cross join fin
     where v.created_at < fin.t and not coalesce(v.es_prueba, false)
       and not exists (select 1 from retail.movimientos m where m.venta_item_id = vi.id and m.tipo = 'salida' and m.created_at < fin.t)
       and v.estado = 'anulada' and v.anulado_en < fin.t
       and vi.variante_id <> '22222222-2222-4222-8222-222222222222'
     group by 1, 2
  ),
  -- ADR-0408 act. 10: lo vendido por la web que al cierre de ese día todavía no se entregaba ya es del cliente (su venta lo sacó de
  -- la mercadería en el diario): se descuenta de su tienda, aunque la prenda espere ahí o todavía falte conseguirla.
  vendido_web as (
    select vi.variante_id, v.ubicacion_id, -sum(vi.cantidad)::bigint as q
      from retail.pedido_web_lineas l
      join retail.venta_items vi on vi.id = l.venta_item_id
      join retail.ventas v on v.id = vi.venta_id
      cross join fin
     where v.created_at < fin.t and not coalesce(v.es_prueba, false)
       and not exists (select 1 from retail.movimientos m where m.venta_item_id = vi.id and m.tipo = 'salida' and m.created_at < fin.t)
     group by 1, 2
  ),
  al_corte as (
    select x.variante_id, x.ubicacion_id, sum(x.q) as q
      from (select * from actual union all select * from despues union all select * from vendido_web) x
     where x.variante_id <> '22222222-2222-4222-8222-222222222222'
     group by 1, 2
    having sum(x.q) <> 0
  )
  select a.ubicacion_id, sum(a.q)::bigint,
         round(sum(a.q * case when fin.es_hoy then coalesce(ct.costo, v.costo)
                              else retail.fn_costo_en_al(a.variante_id, a.ubicacion_id, fin.t) end), 2)
    from (select * from al_corte union all select * from anulado_web) a join retail.variantes v on v.id = a.variante_id cross join fin
    -- ADR-0734: cada sede a su costo; hoy, la vista del Taller (las tiendas no aparecen en ella); a una fecha, fn_costo_en_al.
    left join retail.costo_taller_hoy ct on ct.variante_id = a.variante_id and ct.ubicacion_id = a.ubicacion_id
   group by a.ubicacion_id;
$v$,
  $v$
  -- ADR-0734 (antes de la actividad 4): la mercadería al corte sale de `fn_bal_stock_lineas`, una sola vez; aquí se valoriza.
  with fin as (select ((p_corte + 1)::timestamp at time zone 'America/Lima') as t, p_corte >= retail.fn_hoy_lima() as es_hoy)
  select a.ubicacion_id, sum(a.cantidad)::bigint,
         round(sum(a.cantidad * case when fin.es_hoy then coalesce(ct.costo, v.costo)
                                     else retail.fn_costo_en_al(a.variante_id, a.ubicacion_id, fin.t) end), 2)
    from retail.fn_bal_stock_lineas(p_corte) a join retail.variantes v on v.id = a.variante_id cross join fin
    -- ADR-0734: cada sede a su costo; hoy, la vista del Taller (las tiendas no aparecen en ella); a una fecha, fn_costo_en_al.
    left join retail.costo_taller_hoy ct on ct.variante_id = a.variante_id and ct.ubicacion_id = a.ubicacion_id
   group by a.ubicacion_id;
$v$
);

select pg_temp.reemplazar_lineas(
  'retail.fn_bal_transito(date)',
  $v$
  with
  fin as (select ((p_corte + 1)::timestamp at time zone 'America/Lima') as t, p_corte >= retail.fn_hoy_lima() as es_hoy),
  env as (
    select ti.transferencia_id as tid, m.variante_id, sum(m.cantidad) as q
      from retail.movimientos m join retail.transferencia_items ti on ti.id = m.transferencia_item_id cross join fin
     where m.tipo = 'salida' and m.created_at < fin.t
     group by 1, 2
  ),
  rec as (
    select tr.transferencia_id as tid, m.variante_id, sum(m.cantidad) as q
      from retail.movimientos m join retail.transferencia_recepciones tr on tr.id = m.transferencia_recepcion_id cross join fin
     where m.tipo = 'entrada' and m.created_at < fin.t
     group by 1, 2
  )
  select coalesce(round(sum((e.q - coalesce(r.q, 0))
           * case when fin.es_hoy then coalesce(ct.costo, v.costo)
                  else retail.fn_costo_en_al(e.variante_id, t.ubicacion_origen_id, fin.t) end), 2), 0)
    from env e
    left join rec r on r.tid = e.tid and r.variante_id = e.variante_id
    join retail.transferencias t on t.id = e.tid
    join retail.variantes v on v.id = e.variante_id
    -- ADR-0734: lo que viaja vale al costo de la sede de donde salió (la pérdida en el camino también es suya).
    left join retail.costo_taller_hoy ct on ct.variante_id = e.variante_id and ct.ubicacion_id = t.ubicacion_origen_id
    cross join fin
   where e.q > coalesce(r.q, 0) and not (t.cerrado_en is not null and t.cerrado_en < fin.t)
     and not (t.anulado_en is not null and t.anulado_en < fin.t);
$v$,
  $v$
  -- ADR-0734 (antes de la actividad 4): lo que viaja al corte sale de `fn_bal_transito_lineas`, una sola vez; aquí se valoriza.
  with fin as (select ((p_corte + 1)::timestamp at time zone 'America/Lima') as t, p_corte >= retail.fn_hoy_lima() as es_hoy)
  select coalesce(round(sum(l.cantidad
           * case when fin.es_hoy then coalesce(ct.costo, v.costo)
                  else retail.fn_costo_en_al(l.variante_id, l.ubicacion_origen_id, fin.t) end), 2), 0)
    from retail.fn_bal_transito_lineas(p_corte) l
    join retail.variantes v on v.id = l.variante_id
    -- ADR-0734: lo que viaja vale al costo de la sede de donde salió (la pérdida en el camino también es suya).
    left join retail.costo_taller_hoy ct on ct.variante_id = l.variante_id and ct.ubicacion_id = l.ubicacion_origen_id
    cross join fin;
$v$
);

-- 4. Comprobación: el Balance lee sus líneas y nadie más que el dueño las ejecuta.
do $$
begin
  if position('retail.fn_bal_stock_lineas(p_corte)' in pg_get_functiondef('retail.fn_bal_stock(date)'::regprocedure)) = 0
     or position('retail.fn_bal_transito_lineas(p_corte)' in pg_get_functiondef('retail.fn_bal_transito(date)'::regprocedure)) = 0 then
    raise exception 'El Balance no quedó leyendo sus líneas';
  end if;
  if has_function_privilege('authenticated', 'retail.fn_bal_stock_lineas(date, uuid[])', 'execute')
     or has_function_privilege('authenticated', 'retail.fn_bal_transito_lineas(date)', 'execute')
     or has_function_privilege('anon', 'retail.fn_bal_stock_lineas(date, uuid[])', 'execute')
     or has_function_privilege('anon', 'retail.fn_bal_transito_lineas(date)', 'execute') then
    raise exception 'Las líneas del Balance quedaron abiertas a las cuentas';
  end if;
end;
$$;

reset lock_timeout;
