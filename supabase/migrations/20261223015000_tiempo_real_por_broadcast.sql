-- El aviso en tiempo real de `stock` y `ventas` sale por Broadcast (2026-12-22, ADR-0759). Cambia el transporte de ADR-0603, no su alcance.
--
-- EL PROBLEMA (medido en producción, 40 días; docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md, H4).
-- ADR-0603 publicó `retail.stock` y `retail.ventas` en `supabase_realtime` para que Vender, Existencias y Caja se enteren al instante. La
-- idea era correcta («el socket solo avisa»); lo caro es el transporte, «Postgres Changes»: mientras haya UNA pestaña suscrita, el
-- servicio de tiempo real llama a `realtime.list_changes` más de una vez por segundo, y cada llamada decodifica con `wal2json` TODO lo que
-- la base escribió (también lo de Dynamic) y comprueba la regla de lectura por cada suscriptor. 4,08 millones de llamadas, 35.585 s,
-- 8,7 ms y 1.640 bloques por llamada: el 13,3 % del tiempo de toda la base, para unas 7 pestañas.
--
-- QUÉ HACE ESTA MIGRACIÓN. El mismo aviso, por el camino que Supabase recomienda para escalar y que Dynamic ya usa en este mismo
-- proyecto (su migración 0604): un disparador llama a `realtime.send`, que agrega una fila a `realtime.messages`; el servicio la
-- transmite al canal privado de esa sede y el permiso para escuchar se comprueba UNA vez, al unirse al canal.
--   · `retail.fn_tiempo_real_avisar()`: disparador POR SENTENCIA de `stock` y `ventas`. Por cada sede que la sentencia tocó manda un
--     aviso al canal `retail:sede:<ubicacion_id>`, con el nombre de la tabla como evento. Como mucho UN aviso por transacción, tabla y
--     sede: una venta de cinco prendas escribe cinco veces en `stock` y avisa una. La marca es `retail.tiempo_real_avisado`, local a la
--     transacción. Una sentencia que no tocó ninguna fila no avisa. Lo que se deshace no avisa: el aviso es una fila de la misma
--     transacción.
--   · El aviso NO lleva datos: `{"tabla": "stock"}` y nada más (`realtime.send` le agrega un `id`). Ni cantidades, ni montos, ni
--     personas, ni prendas. Dice CUÁNDO leer; QUÉ se lee lo sigue decidiendo la pantalla, por su lectura de siempre y con sus permisos.
--   · `retail.fn_tiempo_real_puede_escuchar(canal)`: la ÚNICA respuesta a «¿esta cuenta puede escuchar este canal?». Solo canales
--     `retail:sede:<uuid>`, solo cuentas con acceso a Retail (`fn_tiene_acceso_retail`) y solo la sede que esa cuenta ya lee en `stock`
--     y `ventas` (`fn_puede_operar_ubicacion`, la regla de `stock_select` y `ventas_select`: el líder todas; cada quien, y cada
--     terminal, la suya). Un canal que no conoce queda cerrado para todos: una cuenta que solo es de Dynamic no escucha Retail, y esta
--     función nunca abre un canal de Dynamic.
--   · La política `retail_tiempo_real_escuchar` de `realtime.messages` solo llama a esa función. No toca la de Dynamic
--     (`tiempo_real_escuchar`): las políticas permisivas se suman con «o». No hay política de INSERT: nadie manda avisos desde el
--     navegador, y `fn_tiempo_real_avisar` no se ejecuta desde la API.
--
-- UNA VENTA JAMÁS FALLA NI SE FRENA POR EL AVISO (principio 9).
--   · Sin el Realtime de Supabase (el local y el CI, donde el esquema `realtime` está vacío) el disparador no hace nada.
--   · `realtime.send` atrapa sus propios errores (los deja como WARNING), y el disparador atrapa cualquier otro. Si falla una vez, no
--     vuelve a intentarlo en esa transacción: una venta con veinte prendas paga un intento, no veinte.
--   · Si `realtime.messages` está tomada en exclusiva (el servicio borrando su partición vieja detrás de una transacción larga), el
--     disparador espera el candado 250 ms como mucho y deja pasar ese aviso.
--   · Medido en una copia local (ADR-0759): 12 bloques más por venta (346 → 358 con una prenda; 1.221 → 1.233 con cinco) y entre 0,35
--     y 0,9 ms dentro del disparador, sobre ventas de 19 a 54 ms. Sin Realtime, 0,05 a 0,17 ms y ningún bloque más.
--   · Si el aviso no sale, las pantallas se enteran por su sondeo de respaldo, como hoy cuando el socket se cae.
--
-- DECIDÍ: un canal por sede y la tabla como evento (una pestaña abre un canal y escucha lo suyo); «ya avisé» es una marca de la
-- transacción y no una tabla; el permiso, una función propia de `retail` que compone las dos reglas que ya existen.
-- DESCARTÉ: `realtime.broadcast_changes` (manda la fila entera: cantidades y montos por un segundo canal); un aviso por fila (una
-- carga de 200 tallas serían 200 avisos); un canal único para todas las sedes (cada caja releería con las ventas de las otras
-- tiendas, y una integrante sabría cuándo vende otra sede); el contador de stock por sede (ya descartado por bloqueos entre traslados
-- cruzados: aquí cada aviso es una fila nueva, no se actualiza ninguna fila compartida).
-- SE ROMPE SI: alguien publica otra vez una tabla en `supabase_realtime` y una pantalla vuelve a «Postgres Changes» (vuelve el sondeo
-- del registro entero); o si `realtime.send` cambia de firma (el disparador deja de avisar, en silencio: lo vería la lista de
-- comprobación del ADR-0759, y las pantallas seguirían por su sondeo).
--
-- PRODUCCIÓN. Tres partes que se pegan POR SEPARADO y en orden (ADR-0195), cada una con `lock_timeout` de 3 s e idempotente. Se pegan
-- ANTES de publicar la web: la web de hoy no se entera (sigue en «Postgres Changes» hasta `20261223020000`).
--   · PARTE 1: las dos funciones y los disparadores de `retail.stock`.
--   · PARTE 2: los disparadores de `retail.ventas`. Va aparte de la 1 para no esperar el candado de una tabla con el de la otra
--     tomado: una venta escribe en las dos, y el ciclo podría tumbarla (Dynamic lo midió en su 0604).
--   · PARTE 3: la política de `realtime.messages`, sola y al final.
-- Para deshacer (las pantallas vuelven solas a su sondeo de respaldo):
--   alter table retail.stock disable trigger tiempo_real_al_insertar; (y `_al_actualizar`, `_al_borrar`; lo mismo en `retail.ventas`)
--   drop policy if exists retail_tiempo_real_escuchar on realtime.messages;   -- sola, en su propia pegada
-- Prueba: `node scripts/pruebas/tiempo_real_broadcast.mjs`.

-- ===== PARTE 1 · Las funciones y los disparadores de retail.stock =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- ---------------------------------------------------------------------------------------------------------------------------
-- El disparador: decide a qué sedes avisar y cuántas veces
-- `security definer` porque quien escribe puede ser `authenticated` y `realtime.send` (que no lo es) inserta en `realtime.messages`
-- con el rol de quien la llama. No mira `current_user` ni la sesión.
-- `lock_timeout` de 250 ms SOLO dentro del disparador: el servicio borra una vez al día la partición vieja de `realtime.messages`, y
-- para eso pide la tabla en exclusiva. Si en ese instante una transacción larga la tiene tomada, los avisos nuevos harían cola
-- detrás. Con el tope, `realtime.send` falla rápido (y lo atrapa): se pierde ese aviso, no se frena la venta.
create or replace function retail.fn_tiempo_real_avisar()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
set lock_timeout = '250ms'
as $$
declare
  v_sedes uuid[];
  v_sede uuid;
  v_avisado text;
  v_clave text;
  v_hubo boolean := false;
begin
  -- Sin el Realtime de Supabase (local, CI) no hay a quién avisar.
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then
    return null;
  end if;

  -- Lo ya avisado en esta transacción: «|stock:<sede>||ventas:<sede>|». Un «*» dice que el aviso falló y no se insiste.
  v_avisado := coalesce(current_setting('retail.tiempo_real_avisado', true), '');
  if v_avisado = '*' then
    return null;
  end if;

  -- Las sedes que tocó ESTA sentencia. Cada rama nombra solo las tablas de transición que su disparador tiene.
  if tg_op = 'INSERT' then
    v_sedes := array(select distinct n.ubicacion_id from nuevas n where n.ubicacion_id is not null);
  elsif tg_op = 'DELETE' then
    v_sedes := array(select distinct v.ubicacion_id from viejas v where v.ubicacion_id is not null);
  else
    v_sedes := array(
      select n.ubicacion_id from nuevas n where n.ubicacion_id is not null
      union
      select v.ubicacion_id from viejas v where v.ubicacion_id is not null);
  end if;

  foreach v_sede in array v_sedes loop
    v_clave := '|' || tg_table_name || ':' || v_sede || '|';
    if position(v_clave in v_avisado) = 0 then
      -- El contenido es SOLO el nombre de la tabla. Nunca la fila: ver el encabezado.
      perform realtime.send(jsonb_build_object('tabla', tg_table_name), tg_table_name::text, 'retail:sede:' || v_sede, true);
      v_avisado := v_avisado || v_clave;
      v_hubo := true;
    end if;
  end loop;

  if v_hubo then
    perform set_config('retail.tiempo_real_avisado', v_avisado, true);
  end if;
  return null;
exception when others then
  -- Nada de esto puede tumbar ni frenar una venta: se anota, y no se vuelve a intentar en esta transacción.
  perform set_config('retail.tiempo_real_avisado', '*', true);
  raise warning 'fn_tiempo_real_avisar(%): no salió el aviso (%)', tg_table_name, sqlerrm;
  return null;
end
$$;

comment on function retail.fn_tiempo_real_avisar() is
  'ADR-0759: disparador por sentencia de stock y ventas. Avisa por Broadcast (realtime.send, canal privado retail:sede:<ubicacion_id>, evento = la tabla) que algo cambió en esa sede: sin datos, una vez por transacción, tabla y sede, y solo si la sentencia tocó filas. Nunca frena un guardado: sin Realtime no hace nada y atrapa sus errores.';
revoke all on function retail.fn_tiempo_real_avisar() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------------------
-- Quién puede escuchar cada canal
-- La regla no se copia: se componen las dos puertas que ya existen. `case` primero: un canal que no es de Retail (los de Dynamic) se
-- contesta sin buscar a la persona, y el texto solo se convierte a uuid cuando ya se sabe que lo es.
create or replace function retail.fn_tiempo_real_puede_escuchar(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select case
    when p_topic ~ '^retail:sede:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      coalesce(retail.fn_tiene_acceso_retail() and retail.fn_puede_operar_ubicacion(substr(p_topic, 13)::uuid), false)
    else false
  end;
$$;

comment on function retail.fn_tiempo_real_puede_escuchar(text) is
  'ADR-0759: si la cuenta de la sesión puede escuchar el canal de tiempo real p_topic. Solo retail:sede:<ubicacion_id>, solo cuentas con acceso a Retail y solo la sede que ya leen en stock y ventas (fn_puede_operar_ubicacion). La usa la política retail_tiempo_real_escuchar de realtime.messages.';
revoke all on function retail.fn_tiempo_real_puede_escuchar(text) from public, anon;
grant execute on function retail.fn_tiempo_real_puede_escuchar(text) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------------------
-- Los disparadores de retail.stock
-- Tres, porque Postgres no deja uno solo de tres eventos con tablas de transición. `create or replace trigger`: nunca `drop trigger`.
create or replace trigger tiempo_real_al_insertar
  after insert on retail.stock
  referencing new table as nuevas
  for each statement execute function retail.fn_tiempo_real_avisar();
create or replace trigger tiempo_real_al_actualizar
  after update on retail.stock
  referencing old table as viejas new table as nuevas
  for each statement execute function retail.fn_tiempo_real_avisar();
create or replace trigger tiempo_real_al_borrar
  after delete on retail.stock
  referencing old table as viejas
  for each statement execute function retail.fn_tiempo_real_avisar();

reset lock_timeout;

select case when (select count(*) from pg_trigger t
                   where t.tgrelid = 'retail.stock'::regclass and t.tgname like 'tiempo\_real\_al\_%' and t.tgenabled = 'O') <> 3
            then '20261223015000 · REVISAR: retail.stock no quedó con sus tres disparadores de tiempo real'
            when to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null
            then '20261223015000 · PARTE 1 instalada, pero esta base no tiene el Realtime de Supabase (falta realtime.send): no saldrá ningún aviso'
            else '20261223015000 · PARTE 1 QUEDÓ BIEN: retail.stock avisa por Broadcast a retail:sede:<ubicacion_id>' end as resultado;

-- ===== PARTE 2 · Los disparadores de retail.ventas =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

create or replace trigger tiempo_real_al_insertar
  after insert on retail.ventas
  referencing new table as nuevas
  for each statement execute function retail.fn_tiempo_real_avisar();
create or replace trigger tiempo_real_al_actualizar
  after update on retail.ventas
  referencing old table as viejas new table as nuevas
  for each statement execute function retail.fn_tiempo_real_avisar();
create or replace trigger tiempo_real_al_borrar
  after delete on retail.ventas
  referencing old table as viejas
  for each statement execute function retail.fn_tiempo_real_avisar();

reset lock_timeout;

select case when (select count(*) from pg_trigger t
                   where t.tgrelid = 'retail.ventas'::regclass and t.tgname like 'tiempo\_real\_al\_%' and t.tgenabled = 'O') <> 3
            then '20261223015000 · REVISAR: retail.ventas no quedó con sus tres disparadores de tiempo real'
            else '20261223015000 · PARTE 2 QUEDÓ BIEN: retail.ventas avisa por Broadcast a retail:sede:<ubicacion_id>' end as resultado;

-- ===== PARTE 3 · La política de realtime.messages (sola y al final) =====
-- El servicio de tiempo real la evalúa una vez, al unirse al canal, con el rol y la sesión de quien se conecta, y la recuerda mientras
-- dure la conexión. Se crea solo si la base tiene el Realtime de Supabase. Sin política de INSERT, a propósito.
set search_path = retail, public, extensions;
set lock_timeout = '3s';

do $$
begin
  if to_regclass('realtime.messages') is null or to_regprocedure('realtime.topic()') is null then
    raise notice 'Esta base no tiene el Realtime de Supabase (realtime.messages, realtime.topic): no se crea la política (ADR-0759).';
    return;
  end if;
  execute 'drop policy if exists retail_tiempo_real_escuchar on realtime.messages';
  execute $p$
    create policy retail_tiempo_real_escuchar on realtime.messages
      for select to authenticated
      using (
        realtime.messages.extension = 'broadcast'
        and (select retail.fn_tiempo_real_puede_escuchar((select realtime.topic())))
      )
  $p$;
end
$$;

reset lock_timeout;

select case when to_regclass('realtime.messages') is null
            then '20261223015000 · PARTE 3: esta base no tiene realtime.messages; no hay política que crear'
            when exists (select 1 from pg_policy where polrelid = to_regclass('realtime.messages') and polname = 'retail_tiempo_real_escuchar')
            then '20261223015000 · PARTE 3 QUEDÓ BIEN: retail_tiempo_real_escuchar decide quién escucha retail:sede:<ubicacion_id>'
            else '20261223015000 · REVISAR: no quedó la política retail_tiempo_real_escuchar' end as resultado;
