-- `retail.stock` y `retail.ventas` salen de la publicación `supabase_realtime` (2026-12-22, ADR-0759). Cierra el paso que abrió ADR-0603.
--
-- CUÁNDO SE PEGA. DESPUÉS de `20261223015000` (los avisos por Broadcast), de publicar la web que los escucha y de comprobar en
-- producción que llegan (la lista está en el ADR-0759). Nunca antes: la web publicada hoy se entera por esta publicación.
--
-- POR QUÉ. Con la web nueva nadie se suscribe a «Postgres Changes», y sin suscriptores el servicio de tiempo real deja solo de llamar a
-- `realtime.list_changes` (unos 10 minutos después del último). Lo que queda es la puerta abierta: mientras las tablas sigan
-- publicadas, una pestaña con la web de antes —o cualquier código que se suscriba— vuelve a encender ese sondeo, y por él viajan las
-- filas enteras (cantidades y montos). Sacarlas de la publicación la cierra: ya no hay cambios de `stock` ni de `ventas` que pedir.
--
-- NO SE PEGA CON PESTAÑAS DE LA WEB DE ANTES ABIERTAS. Esas pestañas siguen escuchando por la publicación hasta recargar. Si se les
-- quita la tabla, su canal queda unido pero mudo: creen que el aviso funciona y espacian su sondeo (Vender relee el stock cada 60 s en
-- vez de al instante; Existencias deja de actualizarse sola hasta recargar). Además su canal vuelve a encender el sondeo del servicio,
-- y con la publicación vacía `realtime.list_changes` decodifica los cambios de TODAS las tablas para descartarlos. Por eso esta
-- migración mira `realtime.subscription` (una fila por cada suscripción viva a los cambios de una tabla) y ABORTA, sin cambiar nada,
-- si queda alguna de `stock` o `ventas`. Se vuelve a pegar cuando esas pestañas se recargaron. Si Felipe decide pegarla igual
-- (aceptando eso para las pestañas que queden), se antepone en la misma pegada:
--   set local retail.tiempo_real_con_pestanas_viejas = 'si';
--
-- QUÉ NO TOCA. La identidad de réplica de `retail.stock` se queda en `full`. Dejarla de fábrica ahorra 72 a 87 bytes de registro por
-- cambio de stock (227 → 140, medido), unos 0,1 MB al día con el movimiento de hoy, y vuelve a armar el incidente del 2026-11-02:
-- `stock` no tiene llave primaria, y con identidad de fábrica rechaza todo UPDATE el día que alguien la publique otra vez (un clic
-- en el panel basta) sin devolverle antes la identidad. No gana lo que arriesga (ADR-0759, «Lo que no se hizo»).
--
-- Una sola parte, sin políticas (ADR-0195). `alter publication … drop table` toma un candado que no frena ventas ni lecturas.
-- Idempotente: pegada dos veces, la segunda no hace nada.
-- Para deshacer (vuelve «Postgres Changes» y su costo; la web nueva no lo usa): pegar otra vez `20261102212000`, que primero asegura
-- la identidad de réplica de `stock` y después publica las dos tablas. A mano es, en este orden:
--   alter table retail.stock replica identity full;
--   alter publication supabase_realtime add table retail.stock, retail.ventas;
-- Prueba: `node scripts/pruebas/tiempo_real_broadcast.mjs`.

set search_path = retail, public, extensions;
set lock_timeout = '3s';

do $$
declare
  v_tabla text;
  v_viejas bigint := 0;
begin
  -- Un Postgres sin Supabase no tiene la publicación: no hay nada que quitar.
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise notice 'supabase_realtime no existe en esta base: se omite (ADR-0759).';
    return;
  end if;
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'retail' and tablename in ('stock', 'ventas')) then
    return;
  end if;

  -- Las pestañas que siguen en la web de antes. La tabla es del servicio de tiempo real: en el local y en el CI no existe.
  if to_regclass('realtime.subscription') is not null then
    begin
      v_viejas := (select count(*) from realtime.subscription s
                    where s.entity in ('retail.stock'::regclass, 'retail.ventas'::regclass));
    exception when insufficient_privilege then
      raise notice 'No se pudo leer realtime.subscription: no se comprobó si quedan pestañas con la web de antes.';
    end;
  end if;
  if v_viejas > 0 and coalesce(current_setting('retail.tiempo_real_con_pestanas_viejas', true), '') <> 'si' then
    raise exception 'Quedan % suscripciones a los cambios de stock o ventas: hay pestañas abiertas con la web de antes. No se cambió nada.', v_viejas
      using hint = 'Recarga esas pestañas (o espera a que se recarguen) y vuelve a pegar. Para pegarla igual: set local retail.tiempo_real_con_pestanas_viejas = ''si''; al inicio de la misma pegada (ADR-0759).';
  end if;

  foreach v_tabla in array array['stock', 'ventas'] loop
    if exists (select 1 from pg_publication_tables
                where pubname = 'supabase_realtime' and schemaname = 'retail' and tablename = v_tabla) then
      execute format('alter publication supabase_realtime drop table retail.%I', v_tabla);
    end if;
  end loop;
end
$$;

reset lock_timeout;

select case when exists (select 1 from pg_publication_tables
                          where pubname = 'supabase_realtime' and schemaname = 'retail' and tablename in ('stock', 'ventas'))
            then '20261223020000 · REVISAR: retail.stock o retail.ventas siguen en supabase_realtime'
            else '20261223020000 · QUEDÓ BIEN: retail.stock y retail.ventas ya no están en supabase_realtime; el aviso va por Broadcast' end as resultado;
