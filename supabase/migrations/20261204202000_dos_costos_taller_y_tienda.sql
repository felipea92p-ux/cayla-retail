-- ============================================================================
-- 20261204202000_dos_costos_taller_y_tienda.sql — CAYLA V2 (ADR-0734; Felipe 2026-12-04: «Dos costos»; actividad 3a de ADR-0733)
--
-- EL PROBLEMA PRIMERO.
--   Hasta hoy una prenda tiene UN solo costo en todo el ERP (`variantes.costo`, promedio ponderado de ADR-0067): cada compra o cierre de orden lo
--   recalcula mezclando todas las prendas iguales de todas las sedes. Con el Taller como unidad de negocio eso ya no sirve. Ejemplo: la Tienda Lima
--   tiene 60 casacas compradas a S/ 64 y el Taller cierra una orden de 20 iguales que le costaron S/ 18. Con un solo costo, la casaca pasa a costar
--   (60 × 64 + 20 × 18) ÷ 80 = S/ 52.50 en todas partes: la tienda «abarata» lo que compró y el Taller «encarece» lo que cosió. Y en la actividad 3b,
--   cuando la tienda reciba al precio del Taller, ese precio se mezclaría con el costo de las órdenes de lo que sigue en el Taller.
--   Felipe eligió dos costos: lo que está en el Taller vale lo que le costaron sus órdenes; lo que está en una tienda, su costo de tienda.
--
-- QUÉ HACE (esta 3a solo separa los dos costos: una caja pasa entre ellos A SU COSTO, sin precio; el precio y el ingreso del Taller son la 3b).
--   1. `costo_taller_historial` (tabla nueva, solo agrega filas): el costo de cada prenda en cada Taller, con la misma forma que `costo_historial`.
--      El costo de HOY es su última fila: no hay una segunda copia que mantener. Sin filas, es el de tienda (`variantes.costo`), y antes de su primera
--      fila era el único de entonces (`fn_costo_variante_al`): así el balance y el diario de los meses pasados no cambian.
--   2. `fn_recalcular_costo_variante` (reescrita) mira DÓNDE entra la prenda (la sede del movimiento):
--        · si entra a una tienda, promedia con lo que hay fuera de los talleres (antes promediaba con todo, también lo del Taller);
--        · si entra a un Taller (el cierre de una orden), promedia con lo que ese Taller ya tenía, a su propio costo, y anota la fila del Taller.
--          `costo_historial` guarda la entrada como siempre (la usan el diario de Producción, la reversión del cierre, la historia de costos de la
--          prenda y el precio del Taller), pero el costo de tienda NO cambia por ella. Una excepción: si fuera de los talleres no hay ninguna
--          prenda, el costo de tienda no vale nada y SIGUE al del Taller, para que la ficha, el catálogo y los precios muestren lo que de verdad
--          cuesta. Hoy las 32 tallas y colores cosidos están solo en el Taller: para ellas nada cambia.
--   3. Una caja que pasa de un costo al otro (Taller ↔ tienda): al entrar, el disparador `trg_costo_cruza_al_entrar` la promedia en el costo de su
--      destino con lo que costaba en su origen al salir (si salió del Taller, el costo real que la caja congeló al enviarse, ADR-0733). Así el valor
--      total no cambia: lo que sale de un costo entra igual al otro. Entre dos tiendas no hace nada (es el mismo costo, como siempre), ni con una
--      prenda sin libro: su costo declarado vale igual en los dos lados, y recalcularlo lo volvería oficial sin que nadie comprara nada.
--   4. `fn_revertir_costo_del_cierre` (reescrita): revertir un cierre devuelve el costo del Taller; el de tienda sigue la misma regla de la entrada.
--      Un cierre de antes de esta migración se revierte como siempre y el Taller vuelve con él.
--   5. `fn_costo_real_taller` (ADR-0733) toma el costo del Taller, no el de tienda.
--   6. Los que valorizan lo que hay en una sede usan el costo de ESA sede: Existencias, el balance (stock, en tránsito y sus causas), el conteo,
--      las pérdidas, las mermas y sobrantes del diario y el estado de resultados. Reemplazos anclados. Lo de HOY se lee de a muchas prendas con la
--      vista `costo_taller_hoy` (el costo de hoy de cada prenda en cada Taller con libro propio; la que no aparece vale `variantes.costo`); lo de
--      UNA FECHA, fila por fila con `fn_costo_en_al`, como antes `fn_costo_variante_al`; una sola prenda, `fn_costo_en`.
--   7. El costo del Taller se separa solo cuando hace falta. Una prenda sin filas en un Taller vale ahí su costo de tienda: mientras el costo es uno
--      solo no hay nada que copiar. Justo antes de que el costo de tienda cambie por algo del libro (`costo_historial`: una compra, una caja que
--      cruza, un cierre que sigue al Taller, una reversión), el disparador `trg_costo_taller_se_separa` (sobre `variantes`) le abre a cada Taller
--      donde la prenda tiene stock y todavía no tiene filas su costo del Taller, con el costo de antes. Sin eso, una compra en Lima cambiaría lo que
--      vale algo que está en el Taller sin que nada entre al Taller, y el balance no lo podría explicar. Una prenda sin libro (su costo es el
--      declarado en la ficha, o el que eligió una fusión: `fn_costo_hasta_la_primera_compra`) no se separa: su costo declarado vale igual en el
--      Taller y en la tienda, y corregirlo en la ficha corrige los dos.
--
-- LOS CANDADOS.
--   El recálculo toma el candado de la variante (`variantes … for no key update`, ADR-0188). El orden del ERP es: líneas de compra → variantes → stock
--   (`fn_bloquear_en_orden`). Recibir un traslado bloqueaba solo el stock; ahora, si la caja cambia de costo, bloquea primero la variante
--   (confirmar, cerrar con diferencia y la prenda de más que «salió del origen»). Sin eso, una compra y un traslado de la misma prenda al mismo
--   tiempo se esperarían en círculo.
--
-- RENDIMIENTO (medido el 2026-12-04 con el volumen de producción: 8 045 filas de stock, 32 en el Taller; ~8 000 movimientos al mes).
--   Preguntar `fn_costo_en` fila por fila llevaba Existencias de 12 a 180 ms y el stock del balance de 9 a 97 ms: es una función SQL que Postgres no
--   puede meter en la consulta, llamada 8 000 veces para que 32 filas cambien. Con la vista, una sola junta: 13 ms. A una fecha (el diario, las
--   causas del balance), una función SQL que llama a otra fila por fila hacía que Postgres preparara de nuevo la de adentro en cada fila: 735 a
--   1 021 ms por 8 000 filas contra 57 ms antes. `fn_costo_en_al` es PL/pgSQL, que guarda
--   lo preparado entre llamadas: 79 ms, con los mismos números en las 24 000 combinaciones probadas.
--
-- LO QUE NO HACE.
--   No pone precio ni ingreso del Taller (3b), no cambia el costo con que se vende (las ventas son en tienda: Producción no vende, 0 ventas en el
--   Taller medidas el 2026-12-04) y no cambia lo que ya pasó: los meses cerrados quedan iguales.
--
-- PRODUCCIÓN. Sin pegar. Va DESPUÉS de 20261204175000 (traslado con precio del Taller). Cinco PARTES que se pegan por separado, en orden, cada una
-- re-ejecutable y con `lock_timeout = 3s`. Sin políticas y sin `drop trigger`. La PARTE 2 lleva juntas las funciones y el disparador que separa el
-- costo del Taller (sobre `variantes`): en una sola transacción no hay un momento en que el costo nuevo corra sin él. La PARTE 3 son reemplazos
-- ANCLADOS: sus textos no llevan ninguna lectura con asignación a una variable. Si alguna vez se vuelve a pegar una migración anterior que toca
-- estas funciones (las crea enteras o las parcha por ancla), después se vuelve a pegar ESTA entera: un pegado viejo que no encuentra su ancla
-- aborta entero (bien), y uno que recrea entera una función la deja con un solo costo.
-- ============================================================================

-- ===== PARTE 1 · el historial del costo del Taller y el origen 'traslado' =====
set lock_timeout = '3s';

create table if not exists retail.costo_taller_historial (
  id                     uuid primary key default gen_random_uuid(),
  orden                  bigint generated always as identity,
  variante_id            uuid not null references retail.variantes (id),
  -- El Taller: el disparador `costo_taller_historial_solo_del_taller` rechaza cualquier otra sede.
  ubicacion_id           uuid not null references retail.ubicaciones (id),
  stock_previo           integer not null check (stock_previo >= 0),
  costo_anterior         numeric(12,2) not null check (costo_anterior >= 0),
  cantidad_nueva         integer not null check (cantidad_nueva >= 0),
  costo_unitario_nuevo   numeric(12,2) not null check (costo_unitario_nuevo >= 0),
  costo_resultante       numeric(12,2) not null check (costo_resultante >= 0),
  origen                 text not null check (origen in ('apertura', 'compra', 'produccion', 'traslado', 'reversion')),
  movimiento_id          uuid unique references retail.movimientos (id),
  revierte_movimiento_id uuid references retail.movimientos (id),
  usuario_id             uuid references public.personas (id),
  created_at             timestamptz not null default now(),
  constraint costo_taller_historial_montos_finitos
    check (abs(costo_anterior) < 'Infinity' and abs(costo_unitario_nuevo) < 'Infinity' and abs(costo_resultante) < 'Infinity'),
  -- La apertura no viene de un movimiento: copia el costo que la prenda ya tenía y no entra nada. Todo lo demás viene de un movimiento y trae algo.
  constraint costo_taller_historial_apertura_sin_movimiento check ((origen = 'apertura') = (movimiento_id is null)),
  constraint costo_taller_historial_apertura_quieta
    check (origen <> 'apertura' or (cantidad_nueva = 0 and costo_unitario_nuevo = costo_anterior and costo_resultante = costo_anterior)),
  constraint costo_taller_historial_entra_algo check (origen = 'apertura' or cantidad_nueva > 0),
  constraint costo_taller_historial_reversion_coherente check ((origen = 'reversion') = (revierte_movimiento_id is not null))
);
-- La última fila de cada prenda en cada Taller, por orden de llegada: la de hoy (la vista) y la de una fecha (`fn_costo_en_al`) la buscan igual.
create index if not exists costo_taller_historial_prenda_idx
  on retail.costo_taller_historial (variante_id, ubicacion_id, orden desc);
create index if not exists costo_taller_historial_revierte_idx
  on retail.costo_taller_historial (revierte_movimiento_id) where revierte_movimiento_id is not null;
comment on table retail.costo_taller_historial is
  'ADR-0734: el costo de cada prenda en cada Taller (lo que le costaron sus órdenes, en promedio ponderado). El de hoy es la última fila; antes de la primera, el costo era uno solo (costo_historial). Solo agrega filas.';

create or replace function retail.fn_costo_taller_historial_inmutable()
returns trigger
language plpgsql
set search_path = retail, public, extensions
as $$
begin
  raise exception 'El historial del costo del Taller no se cambia ni se borra.' using errcode = 'P0001', hint = 'costo_taller_inmutable';
end
$$;
create or replace trigger costo_taller_historial_sin_update before update or delete on retail.costo_taller_historial
  for each row execute function retail.fn_costo_taller_historial_inmutable();
create or replace trigger costo_taller_historial_solo_del_taller before insert on retail.costo_taller_historial
  for each row execute function retail.fn_exigir_ubicacion_taller();
-- El diario lee estos costos (mermas y sobrantes del Taller): una fila en un mes cerrado lo marca vencido, como costo_historial.
create or replace trigger diario_vence after insert or delete or update on retail.costo_taller_historial
  for each row execute function retail.fn_diario_vence();

-- Solo la tocan funciones security definer: RLS encendido y sin políticas (los permisos se quitan en la PARTE 5).
alter table retail.costo_taller_historial enable row level security;

-- Una caja que pasa del Taller a una tienda deja su fila en el costo de tienda con origen 'traslado'.
alter table retail.costo_historial drop constraint if exists costo_historial_origen_check;
alter table retail.costo_historial add constraint costo_historial_origen_check
  check (origen = any (array['compra', 'produccion', 'reversion', 'traslado'])) not valid;
alter table retail.costo_historial validate constraint costo_historial_origen_check;

reset lock_timeout;

-- ===== PARTE 2 · el costo según dónde está la prenda, y cuándo se separa el del Taller =====
set lock_timeout = '3s';

-- ---------- 1. Qué costo usa una sede ----------
-- El Taller que da el costo de esa sede: la sede misma si es un Taller; nulo si es una tienda (el costo de tienda, `variantes.costo`). Una caja
-- cambia de costo cuando el de su origen «is distinct from» el de su destino: Taller ↔ tienda, o entre dos talleres distintos.
create or replace function retail.fn_taller_de_la_sede(p_ubicacion_id uuid)
returns uuid
language sql
stable
set search_path = retail, public, extensions
as $$
  select u.id from retail.ubicaciones u where u.id = p_ubicacion_id and u.tipo = 'taller'
$$;
comment on function retail.fn_taller_de_la_sede(uuid) is
  'ADR-0734: la sede si es un Taller (su costo es el de sus órdenes); nulo si es una tienda (su costo es variantes.costo).';

-- El costo de HOY de cada prenda en cada Taller con libro propio: su última fila (por orden de llegada). Una prenda que no aparece vale en esa sede
-- `variantes.costo` (una tienda nunca aparece: el historial solo acepta talleres). Es la única definición del costo de hoy del Taller: quien
-- valoriza muchas prendas la junta una vez y lee `coalesce(ct.costo, v.costo)`; quien pregunta por una, `fn_costo_en`. Corre con los permisos de
-- quien la lee (`security_invoker`): su tabla no tiene políticas, así que solo las funciones security definer ven filas.
create or replace view retail.costo_taller_hoy with (security_invoker = true) as
  select distinct on (h.variante_id, h.ubicacion_id) h.variante_id, h.ubicacion_id, h.costo_resultante as costo
    from retail.costo_taller_historial h
   order by h.variante_id, h.ubicacion_id, h.orden desc;
comment on view retail.costo_taller_hoy is
  'ADR-0734: el costo de hoy de cada prenda en cada Taller con libro propio (la última fila de costo_taller_historial). La que no aparece vale variantes.costo en esa sede.';

-- El costo de una prenda en un Taller hoy: el de la vista; sin libro propio, el costo único de la prenda.
create or replace function retail.fn_costo_taller(p_variante_id uuid, p_taller_id uuid)
returns numeric
language sql
stable
set search_path = retail, public, extensions
as $$
  select coalesce(
    (select c.costo from retail.costo_taller_hoy c where c.variante_id = p_variante_id and c.ubicacion_id = p_taller_id),
    (select v.costo from retail.variantes v where v.id = p_variante_id),
    0)
$$;
comment on function retail.fn_costo_taller(uuid, uuid) is
  'ADR-0734: el costo de hoy de una prenda en un Taller (costo_taller_hoy); sin libro propio, variantes.costo.';

-- Lo que vale HOY una prenda en esa sede, de a una (de a muchas, la vista).
create or replace function retail.fn_costo_en(p_variante_id uuid, p_ubicacion_id uuid)
returns numeric
language sql
stable
set search_path = retail, public, extensions
as $$
  select case when retail.fn_taller_de_la_sede(p_ubicacion_id) is not null
              then retail.fn_costo_taller(p_variante_id, p_ubicacion_id)
              else (select v.costo from retail.variantes v where v.id = p_variante_id) end
$$;
comment on function retail.fn_costo_en(uuid, uuid) is
  'ADR-0734: lo que vale hoy una prenda en esa sede: en un Taller, su costo del Taller; en una tienda, variantes.costo. De a muchas: costo_taller_hoy.';

-- Lo que valía una prenda en esa sede en un instante: en un Taller, la última fila que llegó hasta ese instante; antes de su primera fila, y en una
-- tienda, el costo único de entonces (`fn_costo_variante_al`, ADR-0067). «La última» es por orden de llegada, como en la vista, y no por la hora:
-- `created_at` es la hora en que EMPEZÓ la transacción, y dos que se cruzan escriben en un orden y con horas al revés (la que empezó antes espera
-- el candado y escribe después, sobre lo que dejó la otra). Así, a la hora de ahora las dos dicen lo mismo.
-- En PL/pgSQL a propósito: se llama fila por fila (el diario, las causas del balance) y PL/pgSQL guarda preparadas sus consultas entre una llamada y
-- otra; una función SQL que llama a otra la vuelve a preparar en cada fila (ver RENDIMIENTO).
create or replace function retail.fn_costo_en_al(p_variante_id uuid, p_ubicacion_id uuid, p_instante timestamptz)
returns numeric
language plpgsql
stable
set search_path = retail, public, extensions
as $$
declare
  v_costo numeric;
begin
  if retail.fn_taller_de_la_sede(p_ubicacion_id) is not null then
    v_costo := (select h.costo_resultante from retail.costo_taller_historial h
                 where h.variante_id = p_variante_id and h.ubicacion_id = p_ubicacion_id and h.created_at <= p_instante
                 order by h.orden desc limit 1);
    if v_costo is not null then
      return v_costo;
    end if;
  end if;
  return retail.fn_costo_variante_al(p_variante_id, p_instante);
end
$$;
comment on function retail.fn_costo_en_al(uuid, uuid, timestamptz) is
  'ADR-0734: lo que valía una prenda en esa sede en ese instante: en un Taller, la última fila (por orden de llegada) hasta entonces; si no la hay, y en una tienda, fn_costo_variante_al.';

-- ---------- 2. El recálculo mira dónde entra la prenda ----------
create or replace function retail.fn_recalcular_costo_variante(
  p_variante_id uuid, p_cantidad_nueva integer, p_costo_unitario_nuevo numeric, p_origen text, p_movimiento_id uuid)
returns numeric
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_costo_tienda  numeric;
  v_ubicacion     uuid;
  v_taller        uuid;
  v_stock_fuera   integer;
  v_stock_taller  integer;
  v_costo_taller  numeric;
  v_resultante    numeric;
  v_tienda_queda  numeric;
  v_persona       uuid;
begin
  if p_origen not in ('compra', 'produccion', 'traslado') then
    raise exception 'Origen de costo desconocido: %', p_origen;
  end if;
  if p_cantidad_nueva <= 0 then
    raise exception 'La cantidad que genera el nuevo costo debe ser mayor a cero';
  end if;
  if p_costo_unitario_nuevo < 0 then
    raise exception 'El costo unitario no puede ser negativo';
  end if;

  -- Bloquea la variante: dos recepciones/cierres concurrentes de la misma variante se serializan acá. variantes.id es el mutex natural
  -- (ADR-0188): protege el costo de tienda Y el de cada Taller de la prenda.
  select costo into v_costo_tienda from variantes where id = p_variante_id for no key update;
  if not found then
    raise exception 'La variante % no existe', p_variante_id;
  end if;

  -- ADR-0734: la prenda entra al costo de la sede donde entra.
  select m.ubicacion_id into v_ubicacion from movimientos m where m.id = p_movimiento_id;
  if not found then
    raise exception 'El movimiento % no existe', p_movimiento_id;
  end if;
  v_taller := retail.fn_taller_de_la_sede(v_ubicacion);
  v_persona := retail.fn_actor_persona_id(true);

  -- Lo que hay fuera de los talleres: las prendas que valen al costo de tienda. Se lee DESPUÉS del candado y ANTES de que el llamador aplique
  -- el movimiento que está por sumar p_cantidad_nueva (esta función se llama antes de fn_aplicar_movimiento, nunca después).
  select coalesce(sum(s.cantidad), 0)::integer into v_stock_fuera
    from stock s
   where s.variante_id = p_variante_id and retail.fn_taller_de_la_sede(s.ubicacion_id) is null;

  if v_taller is null then
    -- Entra a una tienda: se promedia con lo que hay fuera de los talleres.
    v_resultante := case
      when v_stock_fuera = 0 then p_costo_unitario_nuevo
      else round(((v_stock_fuera * v_costo_tienda) + (p_cantidad_nueva * p_costo_unitario_nuevo)) / (v_stock_fuera + p_cantidad_nueva), 2)
    end;
    insert into costo_historial (
      variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, usuario_id
    ) values (
      p_variante_id, v_stock_fuera, v_costo_tienda, p_cantidad_nueva, p_costo_unitario_nuevo, v_resultante, p_origen, p_movimiento_id, v_persona
    );
    update variantes set costo = v_resultante where id = p_variante_id;
    return v_resultante;
  end if;

  -- Entra a un Taller: se promedia con lo que ESE Taller ya tenía, a su propio costo.
  select coalesce(sum(s.cantidad), 0)::integer into v_stock_taller
    from stock s
   where s.variante_id = p_variante_id and s.ubicacion_id = v_taller;
  v_costo_taller := retail.fn_costo_taller(p_variante_id, v_taller);
  v_resultante := case
    when v_stock_taller = 0 then p_costo_unitario_nuevo
    else round(((v_stock_taller * v_costo_taller) + (p_cantidad_nueva * p_costo_unitario_nuevo)) / (v_stock_taller + p_cantidad_nueva), 2)
  end;
  insert into costo_taller_historial (
    variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, usuario_id
  ) values (
    p_variante_id, v_taller, v_stock_taller, v_costo_taller, p_cantidad_nueva, p_costo_unitario_nuevo, v_resultante, p_origen, p_movimiento_id, v_persona
  );

  -- El costo de tienda no recibe estas prendas. Si fuera de los talleres no queda ninguna, no vale ninguna prenda y sigue al del Taller. La fila de
  -- costo_historial guarda la entrada como siempre: lo que llegó y a cuánto (diario de Producción, reversión del cierre, historia de la prenda).
  v_tienda_queda := case when v_stock_fuera = 0 then v_resultante else v_costo_tienda end;
  insert into costo_historial (
    variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, usuario_id
  ) values (
    p_variante_id, v_stock_taller, v_costo_tienda, p_cantidad_nueva, p_costo_unitario_nuevo, v_tienda_queda, p_origen, p_movimiento_id, v_persona
  );
  update variantes set costo = v_tienda_queda where id = p_variante_id and costo is distinct from v_tienda_queda;
  return v_resultante;
end;
$$;
comment on function retail.fn_recalcular_costo_variante(uuid, integer, numeric, text, uuid) is
  'ADR-0067 + ADR-0734: promedio ponderado al costo de la sede donde entra la prenda. En una tienda, con lo que hay fuera de los talleres (variantes.costo). En un Taller, con lo que ese Taller tenía (costo_taller_historial); el costo de tienda solo lo sigue si fuera de los talleres no hay ninguna. Se llama ANTES de fn_aplicar_movimiento.';

-- ---------- 3. Revertir un cierre devuelve el costo del Taller ----------
create or replace function retail.fn_revertir_costo_del_cierre(p_variante_id uuid, p_cantidad integer, p_produccion_id uuid, p_movimiento_id uuid)
returns void
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_cierre       retail.costo_historial%rowtype;
  v_fila_taller  retail.costo_taller_historial%rowtype;
  v_tiene_fila   boolean;
  v_costo        numeric;
  v_codigo       text;
  v_stock        integer;
  v_costo_taller numeric;
  v_stock_fuera  integer;
  v_tienda_queda numeric;
  v_persona      uuid;
begin
  -- El mismo candado de `fn_recalcular_costo_variante`: una compra o un cierre de esta prenda se turna con esta reversión.
  select v.costo, coalesce(v.codigo, v.sku, 'esta prenda') into v_costo, v_codigo
    from retail.variantes v where v.id = p_variante_id for no key update;

  select ch.* into v_cierre
    from retail.costo_historial ch
    join retail.movimientos m on m.id = ch.movimiento_id
   where ch.variante_id = p_variante_id
     and ch.origen = 'produccion'
     and m.produccion_id = p_produccion_id
     and not exists (select 1 from retail.costo_historial r where r.revierte_movimiento_id = ch.movimiento_id)
   order by ch.orden desc
   limit 1;
  if not found then
    return; -- Ese cierre no movió el costo: no hay nada que devolver.
  end if;

  -- Quién revierte: una sola vez por operación (las dos filas que se escriben firman igual).
  v_persona := retail.fn_actor_persona_id(true);
  select h.* into v_fila_taller from retail.costo_taller_historial h where h.movimiento_id = v_cierre.movimiento_id;
  v_tiene_fila := found;

  if not v_tiene_fila then
    -- Un cierre de antes de los dos costos (ADR-0734): se revierte como siempre, con el costo único de entonces...
    if exists (
      select 1 from retail.costo_historial d
       where d.variante_id = p_variante_id
         and d.orden > v_cierre.orden
         and d.origen <> 'reversion'
         and not exists (select 1 from retail.costo_historial r where r.revierte_movimiento_id = d.movimiento_id)
    ) then
      raise exception 'Después de este cierre entró otra compra, otro cierre o un traslado de %, y su costo ya está mezclado. Si fue otra orden, revierte esa primero.', v_codigo
        using hint = 'revertir_costo_mezclado';
    end if;
    if v_costo is distinct from v_cierre.costo_resultante then
      raise exception 'El costo de % no es el que dejó este cierre: no se revierte para no pisarlo. Avisa al líder.', v_codigo
        using hint = 'revertir_costo_desalineado';
    end if;
    v_stock := (select coalesce(sum(s.cantidad), 0)::integer from retail.stock s where s.variante_id = p_variante_id);
    insert into retail.costo_historial (
      variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, usuario_id, revierte_movimiento_id
    ) values (
      p_variante_id, v_stock, v_costo, p_cantidad, v_cierre.costo_unitario_nuevo, v_cierre.costo_anterior, 'reversion', p_movimiento_id,
      v_persona, v_cierre.movimiento_id
    );
    -- ...y el costo del Taller vuelve con él: entonces era uno solo. La fila de arriba ya hizo la cuenta con TODO el stock, así que en cada Taller
    -- donde la prenda tiene stock (o ya tiene su costo del Taller) el costo se abre de nuevo en el de antes del cierre, con una apertura, que no suma
    -- ni resta nada al balance (una «reversión» aquí lo contaría dos veces). Va ANTES de devolver el costo de tienda: si no, `trg_costo_taller_se_separa`
    -- congelaría en el Taller el costo del cierre que se deshace.
    insert into retail.costo_taller_historial (
      variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen
    )
    select p_variante_id, u.id,
           (select coalesce(sum(s.cantidad), 0)::integer from retail.stock s where s.variante_id = p_variante_id and s.ubicacion_id = u.id),
           v_cierre.costo_anterior, 0, v_cierre.costo_anterior, v_cierre.costo_anterior, 'apertura'
      from retail.ubicaciones u
     where u.tipo = 'taller'
       and (exists (select 1 from retail.stock s where s.variante_id = p_variante_id and s.ubicacion_id = u.id and s.cantidad > 0)
            or exists (select 1 from retail.costo_taller_historial h where h.variante_id = p_variante_id and h.ubicacion_id = u.id));
    update retail.variantes set costo = v_cierre.costo_anterior where id = p_variante_id;
    return;
  end if;

  -- Un cierre con su fila del Taller: se devuelve el costo del Taller a lo que era antes de ese cierre.
  if exists (
    select 1 from retail.costo_taller_historial d
     where d.variante_id = p_variante_id
       and d.ubicacion_id = v_fila_taller.ubicacion_id
       and d.orden > v_fila_taller.orden
       and d.origen not in ('reversion', 'apertura')
       and not exists (select 1 from retail.costo_taller_historial r where r.revierte_movimiento_id = d.movimiento_id)
  ) then
    raise exception 'Después de este cierre entró al Taller otra orden, una compra o un traslado de %, y su costo ya está mezclado. Si fue otra orden, revierte esa primero.', v_codigo
      using hint = 'revertir_costo_mezclado';
  end if;
  v_costo_taller := retail.fn_costo_taller(p_variante_id, v_fila_taller.ubicacion_id);
  if v_costo_taller is distinct from v_fila_taller.costo_resultante then
    raise exception 'El costo de % en el Taller no es el que dejó este cierre: no se revierte para no pisarlo. Avisa al líder.', v_codigo
      using hint = 'revertir_costo_desalineado';
  end if;
  v_stock := (select coalesce(sum(s.cantidad), 0)::integer from retail.stock s
               where s.variante_id = p_variante_id and s.ubicacion_id = v_fila_taller.ubicacion_id);
  insert into retail.costo_taller_historial (
    variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id,
    usuario_id, revierte_movimiento_id
  ) values (
    p_variante_id, v_fila_taller.ubicacion_id, v_stock, v_costo_taller, p_cantidad, v_fila_taller.costo_unitario_nuevo,
    v_fila_taller.costo_anterior, 'reversion', p_movimiento_id, v_persona, v_cierre.movimiento_id
  );

  -- El costo de tienda sigue la misma regla de la entrada: si fuera de los talleres no hay ninguna, sigue al del Taller; si no, se queda.
  -- La fila de costo_historial marca el cierre como revertido (la leen el precio del Taller y la historia de la prenda).
  v_stock_fuera := (select coalesce(sum(s.cantidad), 0)::integer from retail.stock s
                     where s.variante_id = p_variante_id and retail.fn_taller_de_la_sede(s.ubicacion_id) is null);
  v_tienda_queda := case when v_stock_fuera = 0 then v_fila_taller.costo_anterior else v_costo end;
  insert into retail.costo_historial (
    variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, usuario_id, revierte_movimiento_id
  ) values (
    p_variante_id, v_stock, v_costo, p_cantidad, v_cierre.costo_unitario_nuevo, v_tienda_queda, 'reversion', p_movimiento_id,
    v_persona, v_cierre.movimiento_id
  );
  update retail.variantes set costo = v_tienda_queda where id = p_variante_id and costo is distinct from v_tienda_queda;
end;
$$;
comment on function retail.fn_revertir_costo_del_cierre(uuid, integer, uuid, uuid) is
  'ADR-0734: revertir un cierre devuelve el costo del Taller a lo que era antes de él (si nada más entró después); el de tienda sigue la regla de la entrada. Un cierre de antes de los dos costos se revierte como siempre.';

-- ---------- 4. El costo real de lo que sale del Taller es el del Taller ----------
create or replace function retail.fn_costo_real_taller(p_variante_id uuid, p_ubicacion_id uuid)
returns numeric
language sql
stable
set search_path = retail, public, extensions
as $$
  select retail.fn_costo_taller(p_variante_id, p_ubicacion_id)
   where exists (
     select 1
       from retail.costo_historial ch
       join retail.movimientos m on m.id = ch.movimiento_id
      where ch.variante_id = p_variante_id
        and ch.origen = 'produccion'
        and m.ubicacion_id = p_ubicacion_id
        and not exists (select 1 from retail.costo_historial r where r.revierte_movimiento_id = ch.movimiento_id))
$$;
comment on function retail.fn_costo_real_taller(uuid, uuid) is
  'ADR-0733 + ADR-0734: costo real por prenda que sale del Taller: su costo del Taller (lo que le costaron sus órdenes) si esa talla y color se cosió en ese Taller. Nulo si no.';

-- ---------- 5. Una caja que cambia de costo al entrar ----------
-- Se dispara después de insertar la entrada y antes de que el llamador aplique el stock (ningún disparador de movimientos aplica stock). Entre dos
-- tiendas no hace nada. Si la caja pasa entre el Taller y una tienda, la promedia en el costo de su destino con lo que costaba en su origen al salir.
create or replace function retail.fn_costo_cruza_al_entrar()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_traslado uuid;
  v_origen   uuid;
  v_salio_en timestamptz;
  v_costo    numeric;
begin
  v_traslado := (select tr.transferencia_id from retail.transferencia_recepciones tr where tr.id = new.transferencia_recepcion_id);
  v_origen := (select t.ubicacion_origen_id from retail.transferencias t where t.id = v_traslado);
  if v_origen is null
     or retail.fn_taller_de_la_sede(v_origen) is not distinct from retail.fn_taller_de_la_sede(new.ubicacion_id) then
    return null;
  end if;
  -- Sin libro, la prenda tiene UN costo, el declarado (la ficha, una fusión: ADR-0668), y vale lo mismo en el Taller y en la tienda: la caja no
  -- cambia nada. Recalcular dejaría una fila 'traslado' en el libro, y con ella el costo declarado se volvería oficial sin que nadie comprara
  -- nada: la ficha ya no dejaría corregirlo (`variantes_costo_hasta_la_primera_compra`).
  if not exists (select 1 from retail.costo_historial h where h.variante_id = new.variante_id) then
    return null;
  end if;
  -- Cuándo salió del origen: su salida más reciente en este traslado (también la de una prenda de más que «salió del origen», ADR-0404).
  v_salio_en := coalesce(
    (select max(m.created_at)
       from retail.movimientos m
       left join retail.transferencia_items ti on ti.id = m.transferencia_item_id
       left join retail.transferencia_recepciones trs on trs.id = m.transferencia_recepcion_id
      where coalesce(ti.transferencia_id, trs.transferencia_id) = v_traslado
        and m.variante_id = new.variante_id and m.tipo = 'salida'),
    (select t.created_at from retail.transferencias t where t.id = v_traslado));
  -- Lo que costaba al salir: si salió del Taller con su costo congelado (ADR-0733), ese; si no, el de su sede en ese instante.
  v_costo := coalesce(
    (select tit.costo_real
       from retail.transferencia_items ti
       join retail.transferencia_items_taller tit on tit.transferencia_item_id = ti.id
      where ti.transferencia_id = v_traslado and ti.variante_id = new.variante_id),
    retail.fn_costo_en_al(new.variante_id, v_origen, v_salio_en));
  perform retail.fn_recalcular_costo_variante(new.variante_id, new.cantidad, v_costo, 'traslado', new.id);
  return null;
end
$$;
comment on function retail.fn_costo_cruza_al_entrar() is
  'ADR-0734: cuando una caja de traslado entra a una sede de otro costo (Taller ↔ tienda), la promedia en el costo de su destino con lo que costaba en su origen al salir. Entre dos tiendas no hace nada, ni con una prenda sin libro (su costo declarado vale igual en las dos).';

-- ---------- 6. El costo del Taller se separa justo antes de que el de tienda cambie ----------
-- Una prenda sin filas en un Taller vale ahí su costo de tienda (`fn_costo_taller`): mientras el costo es uno solo no hay nada que copiar. Cuando el
-- costo de tienda cambia y la prenda ya tiene libro (`costo_historial`: una compra, una caja que cruza, un cierre que sigue al Taller, una reversión),
-- cada Taller donde la prenda tiene stock y todavía no tiene filas guarda primero el costo de ANTES, con una apertura: así una compra en Lima no
-- cambia lo que vale algo que está en el Taller. Quien cambia el costo ya escribió su fila del libro antes del `update` (el recálculo, la reversión),
-- por eso la primera compra de una prenda también separa. Sin libro, el costo es el declarado (la ficha, una fusión: `fn_costo_hasta_la_primera_compra`)
-- y no se separa nada: corregirlo en la ficha corrige el del Taller también. Corre con el candado de la fila de la variante que tomó el `update`:
-- dos cambios del costo de la misma prenda se turnan y el segundo ya encuentra las filas.
create or replace function retail.fn_costo_taller_se_separa()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
begin
  if not exists (select 1 from retail.costo_historial h where h.variante_id = new.id) then
    return null;
  end if;
  insert into retail.costo_taller_historial (
    variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen
  )
  select new.id, s.ubicacion_id, sum(s.cantidad)::integer, old.costo, 0, old.costo, old.costo, 'apertura'
    from retail.stock s
    join retail.ubicaciones u on u.id = s.ubicacion_id and u.tipo = 'taller'
   where s.variante_id = new.id
     and not exists (select 1 from retail.costo_taller_historial h where h.variante_id = new.id and h.ubicacion_id = s.ubicacion_id)
   group by s.ubicacion_id
  having sum(s.cantidad) > 0;
  return null;
end
$$;
comment on function retail.fn_costo_taller_se_separa() is
  'ADR-0734: justo antes de que el costo de tienda de una prenda con libro cambie, abre su costo del Taller (con el de antes) en cada Taller donde tiene stock y todavía no tiene filas. Sin libro (costo declarado), no separa nada.';
-- Con las funciones, en la misma parte: no hay un momento en que el recálculo nuevo corra sin él. Toma un candado corto sobre `variantes`.
create or replace trigger trg_costo_taller_se_separa after update of costo on retail.variantes
  for each row when (old.costo is distinct from new.costo) execute function retail.fn_costo_taller_se_separa();

reset lock_timeout;

-- ===== PARTE 3 · los candados de los traslados y los que valorizan por sede (reemplazos anclados) =====
set lock_timeout = '3s';

-- Reemplaza `p_viejo` por `p_nuevo` en la función viva; `p_viejo` tiene que aparecer exactamente `p_veces` veces. Si `p_nuevo` ya está, no hace nada.
create or replace function pg_temp.reemplazar_dos_costos(p_firma text, p_viejo text, p_nuevo text, p_veces integer default 1)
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

-- 3a. Recibir: si la caja cambia de costo, el candado de la variante va antes que el del stock.
select pg_temp.reemplazar_dos_costos(
  'retail.confirmar_traslado(uuid,text)',
  $v$  perform fn_bloquear_en_orden(t.ubicacion_destino_id,
    array(select variante_id from transferencia_recepciones where transferencia_id = p_transferencia_id
          union select variante_id from transferencia_items where transferencia_id = p_transferencia_id));$v$,
  $v$  -- ADR-0734: si la caja pasa entre el costo del Taller y el de tienda, al entrar se recalcula el costo de la prenda (`trg_costo_cruza_al_entrar`),
  -- que toma el candado de la variante: aquí va primero, antes que el del stock (el orden de fn_bloquear_en_orden).
  perform fn_bloquear_en_orden(t.ubicacion_destino_id,
    array(select variante_id from transferencia_recepciones where transferencia_id = p_transferencia_id
          union select variante_id from transferencia_items where transferencia_id = p_transferencia_id),
    retail.fn_taller_de_la_sede(t.ubicacion_origen_id) is distinct from retail.fn_taller_de_la_sede(t.ubicacion_destino_id));$v$
);

-- 3b. Cerrar con diferencia: lo mismo.
select pg_temp.reemplazar_dos_costos(
  'retail.cerrar_traslado_con_diferencia(uuid,text)',
  $v$  perform fn_bloquear_en_orden(t.ubicacion_destino_id,
    array(select variante_id from transferencia_recepciones where transferencia_id = p_transferencia_id and movimiento_id is null));$v$,
  $v$  -- ADR-0734: si la caja cambia de costo al entrar, el candado de la variante va antes que el del stock.
  perform fn_bloquear_en_orden(t.ubicacion_destino_id,
    array(select variante_id from transferencia_recepciones where transferencia_id = p_transferencia_id and movimiento_id is null),
    retail.fn_taller_de_la_sede(t.ubicacion_origen_id) is distinct from retail.fn_taller_de_la_sede(t.ubicacion_destino_id));$v$
);

-- 3c. La prenda de más que «salió del origen»: la variante antes que el stock de las dos sedes.
select pg_temp.reemplazar_dos_costos(
  'retail.resolver_sobrante_traslado(uuid,text,text)',
  $v$  -- ADR-0190: stock primero (las dos sedes, en orden de id: una sola prenda), la fila del sobrante después.
  if s.ubicacion_origen_id < s.ubicacion_id then$v$,
  $v$  -- ADR-0734: si la prenda de más pasa entre el costo del Taller y el de tienda, al entrar se recalcula su costo, que toma el candado de la
  -- variante: va antes que el stock de las dos sedes.
  perform fn_bloquear_en_orden(null, array[s.variante_id],
    retail.fn_taller_de_la_sede(s.ubicacion_origen_id) is distinct from retail.fn_taller_de_la_sede(s.ubicacion_id));
  -- ADR-0190: stock primero (las dos sedes, en orden de id: una sola prenda), la fila del sobrante después.
  if s.ubicacion_origen_id < s.ubicacion_id then$v$
);

-- 3d. Existencias: lo del Taller vale a su costo del Taller.
select pg_temp.reemplazar_dos_costos(
  'retail.fn_valor_inventario_existencias()',
  $v$    select s.ubicacion_id, s.variante_id, v.costo,
           coalesce(sb.tipo, '') = 'cuarentena' as danada,
           s.cantidad
      from retail.stock s
      join retail.variantes v on v.id = s.variante_id and v.activo$v$,
  $v$    -- ADR-0734: cada prenda vale al costo de su sede: en un Taller con libro propio, el de sus órdenes (costo_taller_hoy); si no, el de la prenda.
    select s.ubicacion_id, s.variante_id, coalesce(ct.costo, v.costo) as costo,
           coalesce(sb.tipo, '') = 'cuarentena' as danada,
           s.cantidad
      from retail.stock s
      join retail.variantes v on v.id = s.variante_id and v.activo
      left join retail.costo_taller_hoy ct on ct.variante_id = s.variante_id and ct.ubicacion_id = s.ubicacion_id$v$
);

-- 3e. Balance: el stock de cada sede, a su costo.
select pg_temp.reemplazar_dos_costos(
  'retail.fn_bal_stock(date)',
  $v$         round(sum(a.q * case when fin.es_hoy then v.costo else retail.fn_costo_variante_al(a.variante_id, fin.t) end), 2)
    from (select * from al_corte union all select * from anulado_web) a join retail.variantes v on v.id = a.variante_id cross join fin$v$,
  $v$         round(sum(a.q * case when fin.es_hoy then coalesce(ct.costo, v.costo)
                              else retail.fn_costo_en_al(a.variante_id, a.ubicacion_id, fin.t) end), 2)
    from (select * from al_corte union all select * from anulado_web) a join retail.variantes v on v.id = a.variante_id cross join fin
    -- ADR-0734: cada sede a su costo; hoy, la vista del Taller (las tiendas no aparecen en ella); a una fecha, fn_costo_en_al.
    left join retail.costo_taller_hoy ct on ct.variante_id = a.variante_id and ct.ubicacion_id = a.ubicacion_id$v$
);

-- 3f. Balance: lo que viaja vale al costo de la sede de donde salió (la pérdida en el camino también es suya).
select pg_temp.reemplazar_dos_costos(
  'retail.fn_bal_transito(date)',
  $v$           * case when fin.es_hoy then v.costo else retail.fn_costo_variante_al(e.variante_id, fin.t) end), 2), 0)
    from env e
    left join rec r on r.tid = e.tid and r.variante_id = e.variante_id
    join retail.transferencias t on t.id = e.tid
    join retail.variantes v on v.id = e.variante_id$v$,
  $v$           * case when fin.es_hoy then coalesce(ct.costo, v.costo)
                  else retail.fn_costo_en_al(e.variante_id, t.ubicacion_origen_id, fin.t) end), 2), 0)
    from env e
    left join rec r on r.tid = e.tid and r.variante_id = e.variante_id
    join retail.transferencias t on t.id = e.tid
    join retail.variantes v on v.id = e.variante_id
    -- ADR-0734: lo que viaja vale al costo de la sede de donde salió (la pérdida en el camino también es suya).
    left join retail.costo_taller_hoy ct on ct.variante_id = e.variante_id and ct.ubicacion_id = t.ubicacion_origen_id$v$
);

-- 3g. Causas del balance: cada movimiento a su costo de sede, y el redondeo de cada entrada en el costo al que entró.
select pg_temp.reemplazar_dos_costos(
  'retail.fn_bal_causas_mercaderia(date,date)',
  $v$                    retail.fn_costo_variante_al(m.variante_id, m.created_at)) as c_mov,$v$,
  $v$                    retail.fn_costo_en_al(m.variante_id, m.ubicacion_id, m.created_at)) as c_mov,$v$
);
select pg_temp.reemplazar_dos_costos(
  'retail.fn_bal_causas_mercaderia(date,date)',
  $v$      from retail.costo_historial h cross join lim$v$,
  $v$      -- ADR-0734: cada entrada se revalúa en el costo al que entró: la de un Taller en su historial, la de una tienda en costo_historial.
      from (select h.origen, h.stock_previo, h.cantidad_nueva, h.costo_anterior, h.costo_unitario_nuevo, h.costo_resultante, h.created_at
              from retail.costo_historial h
             where not exists (select 1 from retail.costo_taller_historial t where t.movimiento_id = h.movimiento_id)
            union all
            select t.origen, t.stock_previo, t.cantidad_nueva, t.costo_anterior, t.costo_unitario_nuevo, t.costo_resultante, t.created_at
              from retail.costo_taller_historial t) h cross join lim$v$
);

-- 3h. Conteo: cada diferencia a su costo de sede.
select pg_temp.reemplazar_dos_costos(
  'retail.fn_conteo_explicado()',
  $v$           retail.fn_costo_variante_al(m.variante_id, m.created_at) as costo, g.n$v$,
  $v$           retail.fn_costo_en_al(m.variante_id, m.ubicacion_id, m.created_at) as costo, g.n$v$
);

-- 3i. Pérdidas: lo que se perdió o apareció en una sede, a su costo.
select pg_temp.reemplazar_dos_costos(
  'retail.fn_perdidas_hechos(uuid,timestamptz,timestamptz)',
  $v$         abs(m.cantidad), retail.fn_costo_variante_al(m.variante_id, m.created_at),$v$,
  $v$         abs(m.cantidad), retail.fn_costo_en_al(m.variante_id, m.ubicacion_id, m.created_at),$v$
);

-- 3j. Pérdidas en el camino: al costo de la sede que la pierde (el origen) o donde aparece (el destino).
select pg_temp.reemplazar_dos_costos(
  'retail.fn_perdidas_de_traslados(uuid,timestamptz,timestamptz)',
  $v$         retail.fn_costo_variante_al(l.variante_id, l.cerrado_en),$v$,
  $v$         retail.fn_costo_en_al(l.variante_id, case when l.enviado > l.recibido then l.ubicacion_origen_id else l.ubicacion_destino_id end,
                               l.cerrado_en),$v$
);

-- 3k. Diario: mermas y sobrantes de inventario, a su costo de sede (dos lugares).
select pg_temp.reemplazar_dos_costos(
  'retail.fn_asientos(date,date,uuid)',
  $v$* retail.fn_costo_variante_al(m.variante_id, m.created_at) as valor$v$,
  $v$* retail.fn_costo_en_al(m.variante_id, m.ubicacion_id, m.created_at) as valor$v$,
  2
);

-- 3l. Estado de resultados: la merma sin costo se mide en el costo de su sede.
select pg_temp.reemplazar_dos_costos(
  'retail.fn_estado_resultados(date,date,uuid)',
  $v$       and retail.fn_costo_variante_al(m.variante_id, m.created_at) = 0$v$,
  $v$       and retail.fn_costo_en_al(m.variante_id, m.ubicacion_id, m.created_at) = 0$v$
);

-- 3m. Diario: la carga inicial y lo que entra o sale de Producción sin fila de costo, al costo de su sede.
select pg_temp.reemplazar_dos_costos(
  'retail.fn_asientos_carga_inicial(date,date,boolean,uuid[])',
  $v$retail.fn_costo_variante_al(m.variante_id, m.created_at)), 2) as valor$v$,
  $v$retail.fn_costo_en_al(m.variante_id, m.ubicacion_id, m.created_at)), 2) as valor$v$
);
select pg_temp.reemplazar_dos_costos(
  'retail.fn_asientos_produccion(date,date,boolean,uuid[])',
  $v$retail.fn_costo_variante_al(m.variante_id, m.created_at)), 2) as valor$v$,
  $v$retail.fn_costo_en_al(m.variante_id, m.ubicacion_id, m.created_at)), 2) as valor$v$
);

-- 3n. «Corregir la última compra» (ADR-0515) rehace el costo de tienda desde la fila de la compra en `costo_historial`. Una compra que entró a un
-- Taller vive en el costo del Taller: corregirla aquí calcularía un costo de tienda sin sentido. Se niega como el cierre de una orden (y como
-- una caja que cruzó, cuya fila es 'traslado'), la vista previa no da números y el aviso dice las tres cosas. Hoy no hay ninguna compra
-- recibida en el Taller (medido el 2026-12-04).
select pg_temp.reemplazar_dos_costos(
  'retail.fn_costo_compra_corregible(uuid,timestamp with time zone)',
  $v$where e.created_at = v_ultima and e.origen <> 'compra')$v$,
  $v$where e.created_at = v_ultima
              and (e.origen <> 'compra' or exists (select 1 from retail.costo_taller_historial t where t.movimiento_id = e.movimiento_id)))$v$
);
select pg_temp.reemplazar_dos_costos(
  'retail.previsualizar_correccion_de_costo(uuid,timestamp with time zone,numeric)',
  $v$where e.created_at = p_compra_en and e.origen <> 'compra')$v$,
  $v$where e.created_at = p_compra_en
                    and (e.origen <> 'compra' or exists (select 1 from retail.costo_taller_historial t where t.movimiento_id = e.movimiento_id)))$v$
);
select pg_temp.reemplazar_dos_costos(
  'retail.corregir_costo_de_compra(uuid,timestamp with time zone,numeric,text,boolean)',
  $v$when 'costo_del_taller' then 'El costo de un cierre del Taller sale de su orden: se corrige allá'$v$,
  $v$when 'costo_del_taller' then 'Este costo lo movió el Taller (el cierre de una orden, una compra que entró al Taller o una caja que llegó de allá): no se corrige desde aquí'$v$
);

-- 3o. Cerrar una orden pregunta por el costo atípico para cuidar el promedio al que entra la orden (ADR-0298). Ese promedio ahora es el del
-- Taller de la orden: se compara contra él (`fn_costo_en`), no contra el de tienda, que con el precio del Taller lleva su margen y haría ver
-- «bajó mucho» a toda orden normal. Mientras el Taller no tiene filas propias son el mismo número.
select pg_temp.reemplazar_dos_costos(
  'retail.cerrar_produccion(uuid,jsonb,numeric,numeric,numeric,boolean)',
  $v$select vr.sku, vr.costo, vr.precio, retail.fn_costo_fuera_de_banda(v_costo, vr.costo, vr.precio)$v$,
  $v$select vr.sku, retail.fn_costo_en(vr.id, v_orden.ubicacion_id), vr.precio,
         retail.fn_costo_fuera_de_banda(v_costo, retail.fn_costo_en(vr.id, v_orden.ubicacion_id), vr.precio)$v$
);
select pg_temp.reemplazar_dos_costos(
  'retail.cerrar_produccion(uuid,jsonb,numeric,numeric,numeric,boolean)',
  $v$     and retail.fn_costo_fuera_de_banda(v_costo, vr.costo, vr.precio) is not null and v_orden.ingreso_al_stock = 'movimiento'$v$,
  $v$     and retail.fn_costo_fuera_de_banda(v_costo, retail.fn_costo_en(vr.id, v_orden.ubicacion_id), vr.precio) is not null
     and v_orden.ingreso_al_stock = 'movimiento'$v$
);

reset lock_timeout;

-- ===== PARTE 4 · el disparador de movimientos (solo: toma un candado corto sobre la tabla de cada venta) =====
set lock_timeout = '3s';

-- Solo las entradas de traslado: una venta o un ajuste no pasan por él.
create or replace trigger trg_costo_cruza_al_entrar after insert on retail.movimientos
  for each row when (new.motivo = 'traslado_entrada') execute function retail.fn_costo_cruza_al_entrar();

reset lock_timeout;

-- ===== PARTE 5 · los permisos =====
set lock_timeout = '3s';

-- La tabla y su vista: solo por funciones security definer (la vista corre con los permisos de quien la lee, así que tampoco mostraría filas).
revoke all on table retail.costo_taller_historial from public, anon, authenticated;
revoke all on table retail.costo_taller_hoy from public, anon, authenticated;

-- Las funciones nuevas: solo las usan funciones security definer (el costo del Taller lo ve quien ve costos, por esas funciones).
revoke all on function retail.fn_taller_de_la_sede(uuid) from public, anon, authenticated;
revoke all on function retail.fn_costo_taller(uuid, uuid) from public, anon, authenticated;
revoke all on function retail.fn_costo_en(uuid, uuid) from public, anon, authenticated;
revoke all on function retail.fn_costo_en_al(uuid, uuid, timestamptz) from public, anon, authenticated;
revoke all on function retail.fn_costo_cruza_al_entrar() from public, anon, authenticated;
revoke all on function retail.fn_costo_taller_se_separa() from public, anon, authenticated;
revoke all on function retail.fn_costo_taller_historial_inmutable() from public, anon, authenticated;

reset lock_timeout;
