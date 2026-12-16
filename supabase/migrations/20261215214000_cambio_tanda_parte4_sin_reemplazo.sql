-- ============================================================================================================
-- 20261215214000 — Cambiar varias prendas en una tanda · PARTE 4: una prenda puede volver SIN reemplazo propio (ADR-0747)
--
-- EL PROBLEMA PRIMERO (Felipe, 2026-12-15, con la tanda ya armada): «la clienta quiere cambiar dos prendas y solo llevarse una que es más
--   cara». Una tanda exigía que cada prenda que trae se llevara otra, y la base lo imponía: `cambios.variante_nueva_id` era obligatorio y
--   `registrar_cambio_varias` rechazaba un cambio sin prendas. Con dos prendas que vuelven y una sola que sale no había forma de contar toda
--   la plata de las dos contra la una en UNA cuenta: la que sobraba tenía que ir aparte, por Devoluciones, con su aprobación y su reembolso.
--
-- LO QUE HACE. Cuatro cosas, y ninguna toca el dinero ni el stock por su cuenta:
--   1. `cambios.variante_nueva_id` deja de ser obligatoria. Nula significa «esta prenda volvió sin llevarse otra por ella: su valor se resta de
--      la cuenta de la tanda». La fila es un cambio de los de siempre: su entrada (al piso o a cuarentena), su diferencia (lo que se lleva por
--      ella, que es nada, menos lo que pagó), sus candados y disparadores.
--   2. Un disparador diferido (`cambios_sin_prenda_en_tanda`) hace imposible el nulo fuera de lo previsto: un cambio sin prenda nueva solo existe
--      dentro de una tanda cuyo primer cambio sí se lleva algo. Si no, la transacción entera se deshace. Es el candado de la base, no una
--      validación de la pantalla (principio 2).
--   3. `registrar_cambio_varias` acepta cero prendas SOLO con la marca de la tanda (`retail.en_tanda` y `retail.tanda_fila_sin_prenda` =
--      esa línea, que pone `registrar_cambio_tanda` justo antes de esa fila). Fuera de una tanda sigue pidiendo «Indica qué prendas se lleva».
--   4. Los cinco lectores que se tropezarían con el nulo, parchados con reemplazos anclados (ver cada uno).
--
-- DECIDÍ: nulo, no «la misma prenda que otra fila». Apuntar `variante_nueva_id` a la prenda de otra fila habría hecho que todo lector que lee
--   `coalesce(cambio_salidas.variante_id, cambios.variante_nueva_id)` (Análisis, Demanda, el plan del piso) contara DOS veces lo que sale. Con
--   nulo, el lector que no se parchó falla hacia lo seguro: una unión interna lo deja fuera, un filtro lo ignora.
-- DECIDÍ: Claure, Caja y las metas NO se tocan. Cada fila cuenta como si fuera un cambio suelto: la que se lleva algo cuenta lo que se lleva
--   menos lo que pagó por lo suyo, y la que vuelve sin reemplazo cuenta como una devolución abonada a la cuenta (su `delta` en Claure es lo
--   que pagó por esa prenda si era de Claure, y nada si no). Sumadas, dan la cuenta real del conjunto: por ejemplo, 179.90 de la casaca
--   contra 69.90 + 74.90 de las dos que vuelven es +110.00 y −74.90, que suman los 35.10 que paga el cliente.
-- DESCARTÉ: una tabla `cambio_devueltas` con varias líneas devueltas en un solo cambio (cada lector de `cambios.venta_item_id` tendría que
--   aprender que un cambio devuelve varias líneas: el riesgo de contar una prenda dos veces, ADR-0122), y mandar la que sobra por
--   Devoluciones (otra aprobación, otro reembolso y dos cuentas donde Felipe pidió una).
--
-- LO QUE NO CAMBIA PARA LO DE ANTES: ninguna fila existente tiene `variante_nueva_id` nulo; los lectores parchados solo se comportan distinto
--   con una fila que lo tenga. Un cambio de una prenda sigue saliendo por `registrar_cambio` (que no se toca).
--
-- SE ROMPE SI: alguien agrega un lector nuevo de `cambios.variante_nueva_id` o de `coalesce(cambio_salidas.variante_id, variante_nueva_id)` sin
--   pensar en el nulo: una unión interna lo deja fuera (bien) y un `left join` lo contaría como una venta de «nada» (mal, como los tres de
--   Análisis, Demanda y el plan del piso que se parchan aquí). INV-31 (el vigía) vigila las filas sin prenda nueva: su diferencia, su
--   entrada y que sigan dentro de una tanda con prenda nueva.
--
-- PRODUCCIÓN. Dos partes, en orden, cada una con `set lock_timeout = '3s'` y sin políticas:
--   PARTE 1: un `alter table` de `cambios` (solo quita un `not null`) y el disparador diferido. Es la única que toma la tabla.
--   PARTE 2: funciones (`create or replace` y reemplazos anclados idempotentes: si el texto nuevo ya está, no hacen nada). Sin
--            `select … into` dentro de un texto entre comillas (el SQL Editor lo confundiría con una tabla).
-- Requiere las partes 1 a 3 anteriores de ADR-0747 (211000, 212000 y 213000).
-- ============================================================================================================

-- ===== PARTE 1 · la columna y su candado =====
set lock_timeout = '3s';
set search_path = retail, public, extensions;

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'retail' and table_name = 'cambios' and column_name = 'tanda_id') then
    raise exception 'Falta retail.cambios.tanda_id: pega antes 20261215211000_cambio_tanda_parte1_columna.sql.';
  end if;
end $$;

alter table retail.cambios alter column variante_nueva_id drop not null;

comment on column retail.cambios.variante_nueva_id is
  'La prenda que se lleva el cliente (la primera, si son varias: ver cambio_salidas). NULA (ADR-0747) = esta prenda volvió SIN llevarse otra por ella dentro de una tanda: su valor se resta de la cuenta del conjunto. Solo existe dentro de una tanda cuyo primer cambio sí se lleva algo (cambios_sin_prenda_en_tanda).';

-- El candado: un cambio sin prenda nueva solo vive dentro de una tanda cuyo primer cambio sí se lleva algo. Diferido: `registrar_cambio_tanda`
-- inserta la fila y recién después le pone su `tanda_id`.
create or replace function retail.fn_cambio_sin_prenda_en_tanda()
returns trigger
language plpgsql
security definer
set search_path to 'retail', 'public', 'extensions'
as $f$
begin
  -- Se vuelve a leer la fila: dentro de la transacción pudo cambiar después de este aviso.
  if exists (select 1 from retail.cambios c
              where c.id = new.id
                and c.variante_nueva_id is null
                and (c.tanda_id is null
                     or not exists (select 1 from retail.cambios l where l.id = c.tanda_id and l.variante_nueva_id is not null))) then
    raise exception 'Un cambio sin prenda nueva solo existe dentro de una tanda donde otra prenda sí se lleva algo: si el cliente no se lleva nada, es una devolución.'
      using errcode = '23514', hint = 'cambio_sin_prenda_fuera_de_tanda';
  end if;
  return null;
end;
$f$;

comment on function retail.fn_cambio_sin_prenda_en_tanda() is
  'ADR-0747: el candado de un cambio sin prenda nueva (variante_nueva_id nula): solo dentro de una tanda cuyo primer cambio sí se lleva algo. Diferido al final de la transacción.';

revoke all on function retail.fn_cambio_sin_prenda_en_tanda() from public, anon, authenticated, service_role;

-- Un disparador de restricción no admite `create or replace` ni conviene un `drop trigger` (toma las tablas de auth y storage): se crea solo si falta.
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'cambios_sin_prenda_en_tanda' and tgrelid = 'retail.cambios'::regclass) then
    create constraint trigger cambios_sin_prenda_en_tanda
      after insert or update of variante_nueva_id, tanda_id on retail.cambios
      deferrable initially deferred
      for each row
      when (new.variante_nueva_id is null)
      execute function retail.fn_cambio_sin_prenda_en_tanda();
  end if;
end $$;

-- ===== PARTE 2 · las funciones =====
set lock_timeout = '3s';
set search_path = retail, public, extensions;

do $$
begin
  if to_regprocedure('retail.registrar_cambio_tanda(uuid, jsonb, text, uuid, text, jsonb)') is null then
    raise exception 'Falta retail.registrar_cambio_tanda: pega antes 20261215212000_cambio_tanda_parte2_funciones.sql.';
  end if;
end $$;

-- El mismo ayudante de la parte 2 de ADR-0747 (mismo nombre, mismos parámetros): reemplaza un texto de una función viva, solo si aparece las
-- veces esperadas, y no hace nada si el texto nuevo ya está.
create or replace function pg_temp.reemplazar(p_firma text, p_viejo text, p_nuevo text, p_veces integer)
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
    raise exception '% cambió desde que se escribió esta migración: se esperaban % apariciones de «%» y hay %. Regenera el reemplazo desde su definición real.',
      p_firma, p_veces, p_viejo, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- ------------------------------------------------------------------------------------------------------------
-- 1 · `registrar_cambio_varias` acepta cero prendas SOLO con la marca de la tanda.
-- ------------------------------------------------------------------------------------------------------------
select pg_temp.reemplazar('retail.registrar_cambio_varias(uuid,uuid,jsonb,integer,text,uuid,text,text,jsonb)',
$v$  if p_salidas is null or jsonb_typeof(p_salidas) <> 'array' or jsonb_array_length(p_salidas) = 0 then
    raise exception 'Indica qué prendas se lleva la clienta';
  end if;$v$,
$n$  -- ADR-0747: una prenda de una TANDA puede volver sin reemplazo propio (cero prendas) si otra fila de la tanda se lleva algo; solo con la marca que
  -- pone `registrar_cambio_tanda` para ESA línea. Fuera de una tanda, un cambio sin prenda nueva es una devolución y se rechaza como siempre.
  if p_salidas is null or jsonb_typeof(p_salidas) <> 'array'
     or (jsonb_array_length(p_salidas) = 0
         and not (coalesce(current_setting('retail.en_tanda', true), '') = 'si'
                  and coalesce(current_setting('retail.tanda_fila_sin_prenda', true), '') = p_venta_item_id::text)) then
    raise exception 'Indica qué prendas se lleva la clienta';
  end if;$n$,
1);

-- ------------------------------------------------------------------------------------------------------------
-- 2 · Lo que se dice de una prenda que vuelve sin reemplazo (la actividad).
-- ------------------------------------------------------------------------------------------------------------
select pg_temp.reemplazar('retail.fn_actividad_cambio(uuid,text)',
$v$|| coalesce('«' || v_antes || '»', 'una prenda') || ' por ' || coalesce('«' || v_despues || '»', 'otra')$v$,
$n$|| coalesce('«' || v_antes || '»', 'una prenda')
      || case when k.variante_nueva_id is null then ', sin llevarse otra por ella: su valor suma a la cuenta del cambio'
              else ' por ' || coalesce('«' || v_despues || '»', 'otra') end$n$,
1);
select pg_temp.reemplazar('retail.fn_actividad_cambio(uuid,text)',
$v$              when k.diferencia < 0 then ' · se le devolvió ' || retail.fn_actividad_soles(-k.diferencia)$v$,
$n$              when k.variante_nueva_id is null then ''
              when k.diferencia < 0 then ' · se le devolvió ' || retail.fn_actividad_soles(-k.diferencia)$n$,
1);

-- ------------------------------------------------------------------------------------------------------------
-- 3 · Los asientos: el costo de una prenda que vuelve sin reemplazo es lo que vuelve al inventario.
-- ------------------------------------------------------------------------------------------------------------
-- La fila que se lleva algo ya cuenta «lo que se lleva menos lo que devolvió» de SU prenda; la que vuelve sin reemplazo cuenta solo lo suyo: su
-- costo regresa al inventario (201) y se revierte del costo de lo vendido (691). Sumadas: costo de lo que sale menos el de todo lo que vuelve.
select pg_temp.reemplazar('retail.fn_asientos(date,date,uuid)',
$v$when vi.costo_unitario > 0 and retail.fn_costo_variante_al(c.variante_nueva_id, c.created_at) > 0$v$,
$n$when c.variante_nueva_id is null
                then case when vi.costo_unitario > 0 then - vi.costo_unitario * c.cantidad else 0 end
                when vi.costo_unitario > 0 and retail.fn_costo_variante_al(c.variante_nueva_id, c.created_at) > 0$n$,
1);

-- ------------------------------------------------------------------------------------------------------------
-- 4 · Lo que se vendió de verdad: una prenda que vuelve sin reemplazo no vende nada nuevo.
-- ------------------------------------------------------------------------------------------------------------
-- Los tres leen cada cambio como `coalesce(cambio_salidas.variante_id, cambios.variante_nueva_id)`: sin la salida y sin variante nueva sería una
-- venta de «nada» (una prenda nula con la cantidad devuelta). Se deja fuera con el mismo cambio en los tres.
select pg_temp.reemplazar('retail.fn_analisis_sede(uuid)',
$v$join retail.cambios c on c.venta_item_id = l.venta_item_id$v$,
$n$join retail.cambios c on c.venta_item_id = l.venta_item_id and c.variante_nueva_id is not null$n$,
1);
select pg_temp.reemplazar('retail.fn_demanda_sede(uuid,integer)',
$v$join retail.cambios c on c.venta_item_id = l.venta_item_id$v$,
$n$join retail.cambios c on c.venta_item_id = l.venta_item_id and c.variante_nueva_id is not null$n$,
1);
select pg_temp.reemplazar('retail.fn_piso_plan_lectura(uuid)',
$v$join retail.cambios c on c.venta_item_id = l.venta_item_id$v$,
$n$join retail.cambios c on c.venta_item_id = l.venta_item_id and c.variante_nueva_id is not null$n$,
1);

select '20261215214000 · ' || case
         when (select is_nullable from information_schema.columns where table_schema = 'retail' and table_name = 'cambios' and column_name = 'variante_nueva_id') = 'YES'
          and exists (select 1 from pg_trigger where tgname = 'cambios_sin_prenda_en_tanda' and tgrelid = 'retail.cambios'::regclass)
          and pg_get_functiondef('retail.registrar_cambio_varias(uuid,uuid,jsonb,integer,text,uuid,text,text,jsonb)'::regprocedure) like '%retail.tanda_fila_sin_prenda%'
          and pg_get_functiondef('retail.fn_actividad_cambio(uuid,text)'::regprocedure) like '%sin llevarse otra por ella%'
          and pg_get_functiondef('retail.fn_asientos(date,date,uuid)'::regprocedure) like '%c.variante_nueva_id is null%'
          and pg_get_functiondef('retail.fn_analisis_sede(uuid)'::regprocedure) like '%c.variante_nueva_id is not null%'
          and pg_get_functiondef('retail.fn_demanda_sede(uuid,integer)'::regprocedure) like '%c.variante_nueva_id is not null%'
          and pg_get_functiondef('retail.fn_piso_plan_lectura(uuid)'::regprocedure) like '%c.variante_nueva_id is not null%'
         then 'QUEDÓ BIEN: una prenda puede volver sin reemplazo dentro de una tanda (ADR-0747, parte 4)' else 'REVISAR' end as resultado;
