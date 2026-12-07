-- ============================================================================
-- 20261205152000_margen_del_taller_sin_vender.sql — CAYLA V2 (ADR-0734, actividad 4 de ADR-0733)
--
-- EL PROBLEMA PRIMERO.
--   Desde la 3b la tienda recibe la prenda del Taller a su precio, y el Taller registra esa venta. La columna «Venta interna» del estado de
--   resultados quitaba de CAYLA esa venta y el MISMO monto del costo, y eso solo es cierto para lo que la tienda ya vendió. Lo que sigue en el
--   estante vale, en los libros de la tienda, al precio del Taller: lleva adentro una ganancia del Taller que CAYLA todavía no ganó, porque nadie
--   de afuera pagó por esa prenda. El estado de resultados de CAYLA la contaba como ganancia y el Balance la contaba como mercadería.
--   Ejemplo: el Taller cose 20 a S/ 18 y le manda 10 a Lima a S/ 30. Antes de que Lima venda nada, CAYLA mostraba un costo de −120 (una
--   ganancia de 120 sin haber vendido una prenda). Cuando Lima vende 4, su costo real es 4 × 18 = 72, y CAYLA mostraba 0.
--
-- QUÉ HACE.
--   1. Anota, junto a cada fila del historial de costo de tienda, qué parte de ese costo es margen del Taller: el «margen adentro» de una
--      prenda (`margen_en_costo_tienda`, una fila solo cuando cambia, escrita por un disparador al nacer la fila de costo). Se promedia
--      igual que el costo: una caja del Taller con precio suma su cantidad por (precio − lo que le costó al Taller), una compra suma cero.
--   2. `fn_margen_sin_vender_al(fecha)`: lo que vale ese margen al cierre de un día, en lo que las tiendas tienen y en lo que viaja desde una
--      tienda (con las mismas cantidades del Balance: `fn_bal_stock_lineas` y `fn_bal_transito_lineas`). Lo que está en el Taller o viaja desde
--      él no tiene margen: vale a su costo.
--   3. El estado de resultados: la columna «Venta interna» quita del costo la venta interna MENOS lo que creció ese margen en el rango. Así el
--      costo de CAYLA es el costo real de lo que se vendió afuera, y CAYLA sigue siendo la suma de sus columnas.
--   4. El Balance: una línea «Margen del Taller en prendas sin vender» (negativa, debajo de la Mercadería) y lo mismo menos en los
--      resultados: lo de meses anteriores en las utilidades acumuladas y lo del mes en el resultado del mes. Sigue cuadrando.
--   5. Los cambios en el patrimonio: lo tuyo y la ganancia del mes, igual que el Balance y el estado de resultados.
--
-- CONTRATO (Liskov)
--   PROMETE: para quien ve todo, Taller + tiendas + «Venta interna» = ventas a clientes − costo real de lo vendido − gastos; el Balance cuadra
--            y su patrimonio y el de «Cambios en el patrimonio» bajan en lo mismo que la mercadería: el margen sin vender al corte.
--   ASUME:   el costo de tienda solo cambia por una fila de `costo_historial` (`fn_recalcular_costo_variante` y la reversión de un cierre), con
--            la prenda bloqueada; el precio y el costo de una línea que salió del Taller no cambian después (ADR-0733); el historial de costo
--            no se edita ni se borra.
--   NO HACE: no cambia los libros de ninguna sede (la tienda sí pagó ese precio: su 201 y su costo de ventas siguen igual), ni el diario, ni
--            las columnas del Taller y de las tiendas. No toca nada de lo que ya pasó: lo anota (el relleno del final), no lo corrige.
--
-- ESTADOS IMPOSIBLES QUE CIERRA
--   · CAYLA con ganancia por mandarse prendas a sí misma: el margen de lo que no se vendió afuera sale de su costo y de su patrimonio.
--   · Un Balance que no cuadra por la consolidación: la mercadería y el patrimonio bajan en el mismo número (una sola cuenta, `mg`).
--   · El margen de una fila de costo cambiado o borrado después: `margen_inmutable`. Dos márgenes para una fila: su llave es la fila de costo.
--   · Un margen que apunta a una fila de costo que no existe: llave foránea.
--   · Una fila de costo nueva sin su margen: lo anota el disparador en la misma transacción, con la prenda bloqueada.
--
-- DECIDÍ anotar el margen al escribir (tabla + disparador), una fila cada vez que cambia. DESCARTÉ calcularlo al leer, recorriendo el historial de
-- costo desde el principio: cada estado de resultados y cada Balance lo recorrería entero, y el patrimonio de 24 meses lo haría 25 veces; el
-- historial crece unas 1.3 mil filas al mes. SE ROMPE SI algo cambia el costo de tienda sin dejar una fila en `costo_historial` (un `update
-- variantes set costo` suelto): el margen no se entera. Hoy solo `fusionar_productos` lo hace (límites, abajo).
-- DECIDÍ un solo margen por prenda, promediado como su costo de tienda (que es uno para todas las tiendas, ADR-0734 3a). DESCARTÉ un margen por
-- sede o por caja (capas): no cuadraría con el costo promediado que usan los libros, y el Balance restaría algo que la 201 no tiene. SE ROMPE SI
-- las tiendas pasan a tener costos distintos de la misma prenda.
-- DECIDÍ quitarlo en la columna «Venta interna» y en una línea del Balance, sin asiento. DESCARTÉ un asiento de consolidación en el diario: el
-- diario es la suma de los libros de las sedes, y ese asiento no es de ninguna (ensuciaría la 201 de alguna). SE ROMPE SI alguien arma CAYLA
-- sumando solo las sedes, sin la columna «Venta interna» (el presupuesto ya la suma, desde la 3b).
--
-- LÍMITES (aceptados, con su porqué)
--   · Merma: una prenda del Taller que se pierde en una tienda sale de la 201 a su costo de tienda y cuenta toda como merma; el consolidado
--     resta su margen del costo, no de la merma. El resultado es exacto; el reparto entre costo y mermas se corre en ese margen.
--   · Una caja de una tienda al Taller SIN precio (lo que no se vende, actividad 7) entra al Taller a su costo de tienda: su margen pasa al
--     costo del Taller y deja de restarse. La actividad 7 la devolverá a su precio, como la falla (3c).
--   · `fusionar_productos` fija el costo de la prenda que queda sin fila de costo: el margen de la que se fusiona se pierde.
--   · El costo de tienda promedia también lo de CLAURE de una sede con dos empresas; si una talla tuviera las dos cosas, el margen se diluye igual.
--   · Lo que viaja de tienda a tienda no entra al promedio al llegar (3a). Si mientras viaja llega una caja del Taller a tiendas vacías, el costo
--     se reinicia y el margen con él: esas prendas quedan con el margen nuevo, igual que con el costo nuevo.
--   · Una reversión de una entrada a tienda (la de `corregir_salida`, en main) devuelve el margen al de antes de esa entrada, como el costo.
--   · Una falla que vuelve al Taller (3c) sale de la tienda con el margen promedio de la prenda, y el Taller la recibe a lo que le costó SU caja
--     (congelado). Si las cajas costaron distinto, la diferencia entre el costo real promedio de la tienda y ese costo mueve el resultado de
--     CAYLA ese día (en la prueba, 1.40 por dos prendas de cajas a 18 y a 20.31) y vuelve al revés cuando la tienda vende las que le quedan.
--     Es el mismo promedio que la tienda ya ve en su propio costo al devolver la falla (3c); quitarlo pediría costear por caja (capas).
--   · Una prenda que un cliente devuelve vuelve al estante con el margen de hoy, como vuelve al costo de hoy.
--   · Redondeo: el costo de tienda se guarda con 2 decimales y el margen con 6; el consolidado se puede correr un céntimo por promedio.
--
-- CONCURRENCIA. El disparador corre dentro de la transacción que escribe la fila de costo, con la prenda bloqueada (`for no key update` en
-- `fn_recalcular_costo_variante` y en la reversión del cierre): dos entradas de la misma prenda se turnan y la segunda lee el margen que dejó la
-- primera. Al pegar, crear el disparador y la llave toma un candado sobre `costo_historial`: una recepción espera ese momento.
--
-- CUÁNTO CUESTA (producción, 2026-12-07: 17.8 mil movimientos, 8.4 mil al mes; 1.5 mil filas de costo, 8.2 mil de stock). Sin prendas con margen,
-- la cuenta termina en la primera consulta. Con margen, lee el stock y lo que viaja SOLO de esas prendas, a la fecha pedida.
--
-- CÓMO VERIFICAR. pnpm pruebas:margen-sin-vender (y pnpm pruebas:venta-interna-taller y pnpm pruebas:falla-vuelve-al-taller, que ahora esperan
-- el costo real de CAYLA).
-- CÓMO SE PEGA. Después de 20261205151000 (las líneas del Balance, que lee) y de la 3b (reemplaza su bloque del estado de resultados). Una sola
-- parte: una tabla nueva (RLS encendido, sin políticas: solo la leen funciones security definer), funciones nuevas, un disparador (`create or
-- replace trigger`), el relleno de lo que ya pasó y reemplazos anclados (sus textos no llevan ninguna lectura con asignación a una variable); sin
-- `alter` de tablas en uso, sin políticas y sin `drop trigger`. Candado corto con `lock_timeout`: si dice «lock timeout», se repite. Se puede pegar
-- dos veces. Volver a pegar la 3b después de esta aborta entera sin cambiar nada (su ancla del estado de resultados ya no está): no hace falta.
-- Felipe 2026-12-04: las migraciones de las actividades se pegan al final, en orden.
-- ============================================================================
-- Todo va con `retail.` adelante (como la 3a y la 3b): la migración no cambia la ruta de búsqueda de quien la pega.
set lock_timeout = '3s';

-- ---------- 1. El margen adentro del costo de tienda ----------
create table if not exists retail.margen_en_costo_tienda (
  costo_historial_id uuid primary key references retail.costo_historial (id),
  margen numeric(14, 6) not null,
  constraint margen_en_costo_tienda_finito check (abs(margen) < 'Infinity'::numeric)
);
alter table retail.margen_en_costo_tienda enable row level security;
revoke all on table retail.margen_en_costo_tienda from public, anon, authenticated;
comment on table retail.margen_en_costo_tienda is
  'ADR-0734 (actividad 4): de cada costo de tienda (una fila de costo_historial), la parte por prenda que es margen del Taller que CAYLA todavía no ganó. Una fila solo cuando cambia; la última hasta un instante es la que vale. La escribe el disparador anota_margen; no se edita ni se borra.';

create or replace function retail.fn_margen_en_costo_tienda_inmutable()
returns trigger
language plpgsql
set search_path = retail, public, extensions
as $f$
begin
  raise exception 'El margen anotado en el costo de una prenda no se cambia ni se borra: es historia, como el costo.'
    using hint = 'margen_inmutable';
end;
$f$;
create or replace trigger margen_inmutable before update or delete on retail.margen_en_costo_tienda
  for each row execute function retail.fn_margen_en_costo_tienda_inmutable();

-- ---------- 2. Anotar el margen de una fila de costo ----------
-- Tres reglas, en este orden:
--   a. Una reversión de una entrada a tienda deja el margen que había antes de esa entrada (como el costo vuelve al de antes).
--   b. Una entrada a tienda (compra, cierre o caja que cruza, fuera de los talleres) lo promedia como el costo, con lo que había fuera de los
--      talleres (`stock_previo`): margen nuevo = (lo que había × su margen + Σ cantidad × (precio − costo del Taller)) / (lo que había + lo que
--      entra). La venta interna de la entrada sale de `fn_venta_interna_de`: sin precio del Taller, suma cero.
--   c. Cualquier otra (una entrada al Taller, una reversión de un cierre del Taller): si el costo de tienda no cambia, el margen tampoco; si
--      cambia, es porque fuera de los talleres no quedaba nada y siguió al del Taller, que no tiene margen: cero.
create or replace function retail.fn_margen_anotar(p_costo_historial_id uuid)
returns void
language plpgsql
security definer
set search_path = retail, public, extensions
as $f$
declare
  v_h      retail.costo_historial%rowtype;
  v_r      retail.costo_historial%rowtype;
  v_previo numeric;
  v_nuevo  numeric;
  v_mu     numeric;
begin
  if exists (select 1 from retail.margen_en_costo_tienda g where g.costo_historial_id = p_costo_historial_id) then
    return;
  end if;
  v_h := (select h from retail.costo_historial h where h.id = p_costo_historial_id);
  if v_h.id is null then
    return;
  end if;
  -- El margen de antes: el de la última fila anotada de la prenda antes de esta (sin ninguna, cero).
  v_previo := coalesce((select g.margen
                          from retail.margen_en_costo_tienda g join retail.costo_historial h on h.id = g.costo_historial_id
                         where h.variante_id = v_h.variante_id and h.orden < v_h.orden
                         order by h.orden desc limit 1), 0);

  -- a. La reversión de una entrada a tienda.
  if v_h.revierte_movimiento_id is not null then
    v_r := (select h from retail.costo_historial h where h.movimiento_id = v_h.revierte_movimiento_id);
    if v_r.id is not null and v_r.origen in ('compra', 'produccion', 'traslado')
       and retail.fn_taller_de_la_sede((select m.ubicacion_id from retail.movimientos m where m.id = v_r.movimiento_id)) is null then
      v_nuevo := coalesce((select g.margen
                             from retail.margen_en_costo_tienda g join retail.costo_historial h on h.id = g.costo_historial_id
                            where h.variante_id = v_h.variante_id and h.orden < v_r.orden
                            order by h.orden desc limit 1), 0);
    end if;
  end if;

  if v_nuevo is null then
    if v_h.revierte_movimiento_id is null and v_h.origen in ('compra', 'produccion', 'traslado')
       and retail.fn_taller_de_la_sede((select m.ubicacion_id from retail.movimientos m where m.id = v_h.movimiento_id)) is null then
      -- b. Una entrada a tienda: el mismo promedio que `fn_recalcular_costo_variante` (sin nada fuera de los talleres, solo lo que entra).
      v_mu := coalesce((select sum(x.cantidad * (x.precio - x.costo)) from retail.fn_venta_interna_de(v_h.movimiento_id) x), 0);
      v_nuevo := case when v_h.stock_previo = 0 then round(v_mu / v_h.cantidad_nueva, 6)
                      else round((v_h.stock_previo * v_previo + v_mu) / (v_h.stock_previo + v_h.cantidad_nueva), 6) end;
    else
      -- c. Lo demás.
      v_nuevo := case when v_h.costo_resultante is not distinct from v_h.costo_anterior then v_previo else 0 end;
    end if;
  end if;

  if v_nuevo is distinct from v_previo then
    insert into retail.margen_en_costo_tienda (costo_historial_id, margen) values (v_h.id, v_nuevo);
  end if;
end;
$f$;
comment on function retail.fn_margen_anotar(uuid) is
  'ADR-0734 (actividad 4): anota en margen_en_costo_tienda el margen del Taller que queda adentro del costo de tienda después de esa fila de costo_historial (si cambió). Se puede llamar dos veces: la segunda no hace nada.';

create or replace function retail.fn_costo_historial_anota_margen()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $f$
begin
  perform retail.fn_margen_anotar(new.id);
  return null;
end;
$f$;
create or replace trigger anota_margen after insert on retail.costo_historial
  for each row execute function retail.fn_costo_historial_anota_margen();

-- El relleno: lo que ya pasó, en el orden en que pasó. Solo las prendas que alguna vez entraron a una tienda como venta interna (las demás
-- tienen margen cero). Pegar dos veces no anota nada de nuevo.
do $relleno$
declare
  v_id uuid;
begin
  for v_id in
    select h.id
      from retail.costo_historial h
     where h.variante_id in (select x.variante_id from retail.costo_historial x
                              where x.origen = 'traslado' and exists (select 1 from retail.fn_venta_interna_de(x.movimiento_id)))
     order by h.orden
  loop
    perform retail.fn_margen_anotar(v_id);
  end loop;
end
$relleno$;

-- ---------- 3. Cuánto vale ese margen al cierre de un día ----------
-- Lo que las tiendas tienen y lo que viaja desde una tienda, con las cantidades del Balance, por el margen de cada prenda en ese instante (la
-- última fila anotada hasta el cierre del día, en el orden del historial, como `fn_costo_variante_al`). Sin prendas con margen, cero.
create or replace function retail.fn_margen_sin_vender_al(p_corte date)
returns numeric
language plpgsql
stable
set search_path = retail, public, extensions
as $f$
declare
  v_t     timestamptz := ((p_corte + 1)::timestamp at time zone 'America/Lima');
  v_lista uuid[];
begin
  v_lista := (select array_agg(u.variante_id)
                from (select distinct on (h.variante_id) h.variante_id, g.margen
                        from retail.margen_en_costo_tienda g join retail.costo_historial h on h.id = g.costo_historial_id
                       where h.created_at <= v_t
                       order by h.variante_id, h.orden desc) u
               where u.margen <> 0);
  if v_lista is null then
    return 0;
  end if;
  return (
    with
    mg as (
      select distinct on (h.variante_id) h.variante_id, g.margen
        from retail.margen_en_costo_tienda g join retail.costo_historial h on h.id = g.costo_historial_id
       where h.created_at <= v_t and h.variante_id = any (v_lista)
       order by h.variante_id, h.orden desc
    ),
    q as (
      select l.variante_id, l.cantidad
        from retail.fn_bal_stock_lineas(p_corte, v_lista) l
       where retail.fn_taller_de_la_sede(l.ubicacion_id) is null
      union all
      select t.variante_id, t.cantidad
        from retail.fn_bal_transito_lineas(p_corte) t
       where t.variante_id = any (v_lista) and retail.fn_taller_de_la_sede(t.ubicacion_origen_id) is null
    )
    select coalesce(round(sum(q.cantidad * mg.margen), 2), 0) from q join mg on mg.variante_id = q.variante_id
  );
end;
$f$;
comment on function retail.fn_margen_sin_vender_al(date) is
  'ADR-0734 (actividad 4): el margen del Taller que sigue adentro de lo que las tiendas no vendieron al cierre de ese día (en su stock y en lo que viaja desde una tienda), en soles. El estado de resultados, el Balance y el patrimonio de CAYLA lo restan.';

-- ---------- 4. Los reemplazos anclados ----------
-- Reemplaza `p_viejo` por `p_nuevo` en la función viva; `p_viejo` tiene que aparecer exactamente `p_veces` veces. Si `p_nuevo` ya está, no hace nada.
create or replace function pg_temp.reemplazar_margen(p_firma text, p_viejo text, p_nuevo text, p_veces integer default 1)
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
  if v_n <> p_veces then
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaban %). Regenera el reemplazo desde su definición real.',
      p_firma, v_n, p_veces;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- 4a. El estado de resultados: la columna «Venta interna» deja en el costo de CAYLA el margen que creció sin venderse.
select pg_temp.reemplazar_margen(
  'retail.fn_estado_resultados(date,date,uuid)',
  $v$    -- ADR-0734 (3b): «Venta interna». Lo que el Taller le vende a una tienda es venta del Taller (7019) y, cuando la tienda la vende, costo de la
    -- tienda; pero CAYLA no se vende a sí misma. Esta columna quita esa venta y el mismo monto del costo (paso 1 de la consolidación; el margen
    -- de lo que sigue sin venderse es la actividad 4), y CAYLA sigue siendo la suma de las columnas. Solo para quien ve todo, y solo si la hubo.
    union all
    select null::uuid, 'venta_interna'::text, 'Venta interna'::text, 3,
           -x.monto, -x.monto, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric,
           '[]'::jsonb, '[]'::jsonb, 0::bigint, 0::bigint, 0::bigint, null::text
      from (select coalesce(sum(ri.monto), 0) as monto from r ri where ri.cta = '7019') x
     where v_todo and x.monto <> 0$v$,
  $v$    -- ADR-0734 (3b y actividad 4): «Venta interna». Lo que el Taller le vende a una tienda es venta del Taller (7019) y, cuando la tienda la
    -- vende, costo de la tienda; pero CAYLA no se vende a sí misma. Esta columna quita esa venta y, del costo, el mismo monto MENOS lo que creció
    -- en el rango el margen del Taller adentro de lo que las tiendas no vendieron (`fn_margen_sin_vender_al`: al cierre del rango menos al
    -- cierre del día anterior): esa ganancia todavía no es de CAYLA. CAYLA sigue siendo la suma de las columnas. Solo para quien ve todo, y
    -- solo si hubo venta interna o se movió ese margen.
    union all
    select null::uuid, 'venta_interna'::text, 'Venta interna'::text, 3,
           -x.monto, -x.monto + mg.delta, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric,
           '[]'::jsonb, '[]'::jsonb, 0::bigint, 0::bigint, 0::bigint, null::text
      from (select coalesce(sum(ri.monto), 0) as monto from r ri where ri.cta = '7019') x
      cross join (select retail.fn_margen_sin_vender_al(p_hasta) - retail.fn_margen_sin_vender_al(p_desde - 1) as delta where v_todo) mg
     where v_todo and (x.monto <> 0 or mg.delta <> 0)$v$
);

-- 4b. El Balance: el margen sin vender sale de la mercadería (línea propia) y de los resultados (lo de antes del mes y lo del mes).
select pg_temp.reemplazar_margen(
  'retail.fn_balance_general(date,uuid)',
  $v$  -- Lo de resultados (ingresos − gastos), antes del mes del corte y en el mes del corte.
  res as (
    select coalesce(sum(a.haber - a.debe) filter (where a.fecha < v_mes), 0) as antes,
           coalesce(sum(a.haber - a.debe) filter (where a.fecha >= v_mes), 0) as mes
      from a join retail.cuentas k on k.codigo = a.cuenta where k.tipo in ('ingreso', 'gasto')
  ),$v$,
  $v$  -- ADR-0734 (actividad 4): el margen del Taller adentro de lo que las tiendas no vendieron, al cierre del mes anterior y al corte. En los
  -- libros de la tienda esa prenda vale al precio del Taller; para CAYLA es una ganancia que todavía no se gana: sale de los resultados y de la
  -- mercadería (línea «Margen del Taller en prendas sin vender»), y el Balance sigue cuadrando.
  mg as materialized (
    select retail.fn_margen_sin_vender_al(v_mes - 1) as antes, retail.fn_margen_sin_vender_al(v_corte) as corte
  ),
  -- Lo de resultados (ingresos − gastos), antes del mes del corte y en el mes del corte.
  res as (
    select coalesce(sum(a.haber - a.debe) filter (where a.fecha < v_mes), 0) - (select g.antes from mg g) as antes,
           coalesce(sum(a.haber - a.debe) filter (where a.fecha >= v_mes), 0) - (select g.corte - g.antes from mg g) as mes
      from a join retail.cuentas k on k.codigo = a.cuenta where k.tipo in ('ingreso', 'gasto')
  ),$v$
);
select pg_temp.reemplazar_margen(
  'retail.fn_balance_general(date,uuid)',
  $v$    select 'patrimonio', 'resultado_mes', 'Resultado del mes', (select r.mes from res r), 999$v$,
  $v$    select 'patrimonio', 'resultado_mes', 'Resultado del mes', (select r.mes from res r), 999
    union all
    -- ADR-0734 (actividad 4): resta de la mercadería, justo debajo de ella (el orden de la 201), solo si hay.
    select 'activo', 'margen_taller', 'Margen del Taller en prendas sin vender', -g.corte,
           (select k.orden from retail.cuentas k where k.codigo = '201')
      from mg g where g.corte <> 0$v$
);

-- 4c. Los cambios en el patrimonio: lo tuyo a cada fecha y la ganancia del rango, como el Balance y el estado de resultados.
select pg_temp.reemplazar_margen(
  'retail.fn_patrimonio_cambios(date,integer)',
  $v$           coalesce(sum(-x.d) filter (where (x.tipo = 'patrimonio' and x.cuenta not like '50%' and x.cuenta not like '52%')
                                         or x.tipo in ('ingreso', 'gasto')), 0) as utilidades$v$,
  $v$           coalesce(sum(-x.d) filter (where (x.tipo = 'patrimonio' and x.cuenta not like '50%' and x.cuenta not like '52%')
                                         or x.tipo in ('ingreso', 'gasto')), 0)
             -- ADR-0734 (actividad 4): menos el margen del Taller adentro de lo que las tiendas no vendieron, como en el Balance.
             - retail.fn_margen_sin_vender_al(k.corte) as utilidades$v$
);
select pg_temp.reemplazar_margen(
  'retail.fn_patrimonio_cambios(date,integer)',
  $v$    select coalesce(sum(-a.d) filter (where c.tipo in ('ingreso', 'gasto')), 0) as ganancia,$v$,
  $v$    -- ADR-0734 (actividad 4): la ganancia del mes es la del estado de resultados de CAYLA: sin lo que creció el margen del Taller adentro de
    -- lo que las tiendas no vendieron.
    select coalesce(sum(-a.d) filter (where c.tipo in ('ingreso', 'gasto')), 0)
             - (retail.fn_margen_sin_vender_al(v_corte) - retail.fn_margen_sin_vender_al(v_mes - 1)) as ganancia,$v$
);
select pg_temp.reemplazar_margen(
  'retail.fn_patrimonio_en_fechas(date,date)',
  $v$           coalesce(sum(-x.d) filter (where (x.tipo = 'patrimonio' and x.cuenta not like '50%' and x.cuenta not like '52%')
                                         or x.tipo in ('ingreso', 'gasto')), 0) as utilidades$v$,
  $v$           coalesce(sum(-x.d) filter (where (x.tipo = 'patrimonio' and x.cuenta not like '50%' and x.cuenta not like '52%')
                                         or x.tipo in ('ingreso', 'gasto')), 0)
             -- ADR-0734 (actividad 4): menos el margen del Taller adentro de lo que las tiendas no vendieron, como en el Balance.
             - retail.fn_margen_sin_vender_al(k.corte) as utilidades$v$
);
select pg_temp.reemplazar_margen(
  'retail.fn_patrimonio_en_fechas(date,date)',
  $v$    select coalesce(sum(-a.d) filter (where c.tipo in ('ingreso', 'gasto')), 0) as ganancia,$v$,
  $v$    -- ADR-0734 (actividad 4): la ganancia de esas fechas es la del estado de resultados de CAYLA: sin lo que creció el margen del Taller
    -- adentro de lo que las tiendas no vendieron.
    select coalesce(sum(-a.d) filter (where c.tipo in ('ingreso', 'gasto')), 0)
             - (retail.fn_margen_sin_vender_al(v_corte) - retail.fn_margen_sin_vender_al(p_desde - 1)) as ganancia,$v$
);

-- ---------- 5. Los permisos ----------
-- Solo las usan funciones security definer (el estado de resultados, el Balance, el patrimonio y el disparador).
revoke all on function retail.fn_margen_en_costo_tienda_inmutable() from public, anon, authenticated;
revoke all on function retail.fn_margen_anotar(uuid) from public, anon, authenticated;
revoke all on function retail.fn_costo_historial_anota_margen() from public, anon, authenticated;
revoke all on function retail.fn_margen_sin_vender_al(date) from public, anon, authenticated;

reset lock_timeout;
