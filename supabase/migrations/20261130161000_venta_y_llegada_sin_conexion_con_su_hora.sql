-- ============================================================================
-- 20261130161000 — Una venta y una llegada hechas sin conexión quedan con la hora en que se hicieron, no con la de subida
--                  (ADR-0725, Felipe 2026-11-30)
--
-- EL PROBLEMA. Sin internet, Vender y Recibir guardan la operación en el navegador y la suben al volver la red (ADR-0063, ADR-0210).
--   La cola ya manda la hora en que se hizo (`x-momento`, ADR-0162): la base la usa para la firma del responsable y para las ofertas
--   que regían (20261114132000), pero `registrar_venta` y `recibir_lote` estampaban `now()` = la hora de SUBIDA en la venta, sus
--   movimientos de stock y la llegada. Una venta de las 11:10 subida a las 13:40 decía «13:40» en Ventas, en el kárdex y en el
--   reporte por hora. `movimientos.created_at` es «cuándo pasó el hecho» y `movimientos` no se edita (20260914165703): se tiene que
--   escribir bien al insertar.
--
-- MEDIDO EN PRODUCCIÓN (2026-11-30, solo lectura; las cifras quedan fuera del repo, ADR-0552). No había ningún dato que dijera «esta
--   venta subió desde la cola»: ninguna venta con `oferta_cambiada` (solo se llena sin conexión) ni ráfagas de ventas seguidas de una
--   sede. No se ve ninguna, pero una sola venta encolada no deja huella. Por eso esta migración suma `subida_en`: desde hoy se puede contar.
--
-- LO QUE DECIDIÓ FELIPE (2026-11-30).
--   VENTA: «Hora real solo el mismo día». La hora declarada vale si es de HOY (día de Lima) y no anterior a la apertura de la caja a la
--     que entra la venta. Si la venta sube otro día, o después de que se abrió otra caja, queda con la hora en que se abrió la caja
--     actual (o el inicio del día) y marcada: `hora_declarada` guarda la que mandó la cola y `subida_en` cuándo llegó. Así la fecha de
--     emisión del comprobante ante SUNAT (Lucode, ADR-0005/0009, `lib/transmitir-comprobante.ts`: el DÍA de `comprobantes.created_at`)
--     no cambia nunca: el comprobante nace al subir, el mismo día que la venta queda fechada. La plata entra en la caja abierta, como
--     siempre, y nunca antes de que esa caja se abriera.
--   LLEGADA: «Hasta 7 días» (la ventana que ya acepta la firma, `fn_actor_persona_id`). Si cae en un mes ya cerrado de Finanzas para
--     esa sede (`fn_mes_cerrado`, ADR-0195 F9: un mes cerrado no cambia), queda con el inicio del mes en curso.
--   DECIDÍ (yo, técnico): la hora viaja en el encabezado que ya existe, no en un `p_ocurrido_en` nuevo: cambiar la firma de
--     `registrar_venta` (18 parámetros, la función más parchada del repo) deja sobrecargas vivas (ADR-0161 §2). La hora declarada
--     solo cuenta si la llamada es a una de las funciones que la web encola sin conexión (`request.path`; si no se conoce, vale, como
--     en `fn_actor_persona_id`). `comprobantes.created_at`, `club_canjes` y el uso del cupón quedan con la hora de subida: son el
--     registro de cuándo se emitió o se canjeó, y el tope de «mismo día» deja el día igual.
--   DESCARTÉ: un disparador que reescriba `created_at` en las tablas (magia escondida que alcanzaría a cualquier función); y rechazar la
--     venta que sube otro día (la plata ya está en el cajón y la prenda se fue: perderla es peor que fecharla a la apertura).
--
-- LO QUE HACE.
--   1. `ventas.hora_declarada` y `ventas.subida_en` (nulas en una venta en línea); `lotes.subida_en` (nula en una llegada en línea).
--   2. `fn_hora_declarada(p_rpcs)`: la hora de `x-momento` si la petición viene de una de esas funciones y es válida (no más de 5 min
--      en el futuro, no más de 7 días atrás); si no, nula. Nunca después de ahora.
--   3. `fn_hora_de_la_venta(declarada, caja)` y `fn_hora_de_la_llegada(declarada, sede)`: aplican los topes de arriba.
--   4. `registrar_venta`: la venta, sus movimientos de stock, la prenda sin registrar (`vendido_en`) y la actividad llevan esa hora.
--   5. `recibir_lote`: el lote (`fecha_recepcion`) y sus movimientos llevan esa hora.
-- QUÉ NO HACE. `recibir_envio` (la llegada contra factura) sigue con la hora de subida: pasa por `recibir_compras`, los cierres de línea y
--   las notas de crédito, y va en su propio paso (docs/backlog/2026-11-30-venta-sin-conexion-hora-real.md).
--
-- SE ROMPE SI alguien cambia esas líneas de `registrar_venta` o `recibir_lote` antes de pegar esto: el ancla no aparece y se detiene sin
--   aplicar nada (contadas en producción el 2026-11-30: cada una aparece las veces exactas). Las suites que deshacen los parches de la
--   venta lo conocen (`DESHACER_HORA_REAL` en `scripts/pruebas/registrar-venta-antes-de-precio-sede.mjs`).
-- CÓMO SE PEGA. Una sola parte, idempotente, `lock_timeout` 3 s: dos `alter table … add column if not exists` sin valor por defecto
--   (instantáneos, no reescriben la tabla) y funciones; ni políticas ni `drop trigger` (ADR-0195). Va antes de publicar la web de esta rama
--   (la web no lee las columnas nuevas todavía: el orden no tumba nada).
-- CAÍDA EXTERNA. Nada llama a la red.
-- PRUEBA. `pnpm pruebas:hora-sin-conexion` (scripts/pruebas/hora_sin_conexion.mjs).
-- ============================================================================

set search_path = retail, public, extensions;
set lock_timeout = '3s';

alter table retail.ventas add column if not exists hora_declarada timestamptz;
alter table retail.ventas add column if not exists subida_en timestamptz;
alter table retail.lotes add column if not exists subida_en timestamptz;

comment on column retail.ventas.hora_declarada is
  'ADR-0725 (Felipe 2026-11-30). Nula en una venta en línea. En una venta subida desde la cola sin conexión, la hora en que la caja dice que se hizo (x-momento). Si es distinta de created_at, la venta subió otro día o después de abrirse otra caja y quedó fechada a la apertura.';
comment on column retail.ventas.subida_en is
  'ADR-0725 (Felipe 2026-11-30). Nula en una venta en línea. En una venta subida desde la cola sin conexión, cuándo llegó a la base. subida_en - created_at = cuánto esperó en la cola.';
comment on column retail.lotes.subida_en is
  'ADR-0725 (Felipe 2026-11-30). Nula en una llegada en línea. En una llegada subida desde la cola sin conexión, cuándo llegó a la base; fecha_recepcion es la hora en que se contó.';

-- 2. La hora declarada, si vale para esta llamada. ---------------------------------------------------------------------------------

create or replace function retail.fn_hora_declarada(p_rpcs text[])
returns timestamptz
language plpgsql
stable
set search_path to 'retail', 'public'
as $function$
declare
  v_headers json;
  v_texto text;
  v_ruta text;
  v_momento timestamptz;
begin
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    return null;
  end;
  v_texto := nullif(trim(v_headers ->> 'x-momento'), '');
  if v_texto is null then
    return null;
  end if;
  -- Solo las funciones que la web encola sin conexión. PostgREST dice cuál se llama en `request.path` ('/rpc/<función>'); se compara
  -- el FINAL, por si un intermediario antepone un prefijo. Sin ruta (una llamada directa, una prueba), vale: como `fn_actor_persona_id`.
  v_ruta := nullif(current_setting('request.path', true), '');
  if v_ruta is not null and not exists (select 1 from unnest(p_rpcs) r where right(v_ruta, length('/rpc/' || r)) = '/rpc/' || r) then
    return null;
  end if;
  begin
    v_momento := v_texto::timestamptz;
  exception when others then
    return null;
  end;
  -- La misma ventana que acepta la firma del responsable: fuera de ella `fn_actor_persona_id` ya rechazó la operación.
  if v_momento > now() + interval '5 minutes' or v_momento < now() - interval '7 days' then
    return null;
  end if;
  return least(v_momento, now());
end;
$function$;

comment on function retail.fn_hora_declarada(text[]) is
  'ADR-0725 (Felipe 2026-11-30). La hora de x-momento (cola sin conexión) si la llamada es a una de esas funciones y está entre 7 días atrás y 5 minutos adelante (nunca después de ahora); si no, nula.';

-- 3. Los topes. --------------------------------------------------------------------------------------------------------------------

create or replace function retail.fn_hora_de_la_venta(p_declarada timestamptz, p_caja_id uuid)
returns timestamptz
language sql
stable
set search_path to 'retail', 'public'
as $function$
  -- Sin hora declarada: ahora (la venta en línea no cambia). Con ella: nunca antes de que se abriera la caja que recibe la plata ni
  -- antes del inicio de hoy en Lima (la fecha del comprobante ante SUNAT es la de hoy). `greatest` ignora una caja nula.
  select case
    when p_declarada is null then now()
    else greatest(
      p_declarada,
      (select c.abierta_en from retail.cajas c where c.id = p_caja_id),
      retail.fn_hoy_lima()::timestamp at time zone 'America/Lima'
    )
  end;
$function$;

comment on function retail.fn_hora_de_la_venta(timestamptz, uuid) is
  'ADR-0725 (Felipe 2026-11-30, «hora real solo el mismo día»). La hora con que queda una venta: ahora, o la declarada sin conexión acotada a la apertura de su caja y al inicio de hoy en Lima.';

create or replace function retail.fn_hora_de_la_llegada(p_declarada timestamptz, p_ubicacion_id uuid)
returns timestamptz
language sql
stable
set search_path to 'retail', 'public'
as $function$
  -- Sin hora declarada: ahora. Con ella (ya dentro de los 7 días de `fn_hora_declarada`): esa, salvo que caiga en un mes que Finanzas ya
  -- cerró para esa sede, que no puede cambiar (ADR-0195 F9): entonces el inicio del mes en curso, que nunca está cerrado.
  select case
    when p_declarada is null then now()
    when retail.fn_mes_cerrado(p_ubicacion_id, (p_declarada at time zone 'America/Lima')::date)
      then greatest(p_declarada, date_trunc('month', retail.fn_hoy_lima())::timestamp at time zone 'America/Lima')
    else p_declarada
  end;
$function$;

comment on function retail.fn_hora_de_la_llegada(timestamptz, uuid) is
  'ADR-0725 (Felipe 2026-11-30, «hasta 7 días»). La hora con que queda una llegada: ahora, o la declarada sin conexión, sin entrar a un mes ya cerrado de esa sede.';

revoke all on function retail.fn_hora_declarada(text[]) from public, anon, authenticated;
revoke all on function retail.fn_hora_de_la_venta(timestamptz, uuid) from public, anon, authenticated;
revoke all on function retail.fn_hora_de_la_llegada(timestamptz, uuid) from public, anon, authenticated;

-- 4 y 5. Los reemplazos anclados. ------------------------------------------------------------------------------------------------
-- Cada ancla se contó en producción el 2026-11-30. Si el texto nuevo ya está, no hace nada (se puede pegar dos veces).

create or replace function pg_temp.reemplazar_hora_real(p_firma text, p_viejo text, p_nuevo text, p_veces integer)
returns void
language plpgsql
as $f$
declare
  v_def text := pg_get_functiondef(p_firma::regprocedure);
  v_n integer;
begin
  if position(p_nuevo in v_def) > 0 then
    return; -- ya aplicado
  end if;
  v_n := (length(v_def) - length(replace(v_def, p_viejo, ''))) / length(p_viejo);
  if v_n <> p_veces then
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaba %). No se aplicó nada.', p_firma, v_n, p_veces;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- registrar_venta: declarar, calcular después de tomar la caja y los candados, y escribirla en cada fila que cuenta el hecho.
select pg_temp.reemplazar_hora_real(
  'retail.registrar_venta(uuid, jsonb, jsonb, uuid, uuid, text, text, text, text, text, text, uuid, text, numeric, uuid, text, boolean, boolean)',
  $hv$  v_caja_id uuid;$hv$,
  $hn$  v_caja_id uuid;
  v_declarada timestamptz;  -- ADR-0725: la hora que mandó la cola sin conexión (x-momento), o nula
  v_ocurrido timestamptz;   -- ADR-0725: la hora con que queda la venta (fn_hora_de_la_venta)$hn$,
1);

select pg_temp.reemplazar_hora_real(
  'retail.registrar_venta(uuid, jsonb, jsonb, uuid, uuid, text, text, text, text, text, text, uuid, text, numeric, uuid, text, boolean, boolean)',
  $hv$perform fn_bloquear_en_orden(p_ubicacion_id, fn_ids_de_items(p_items));$hv$,
  $hn$perform fn_bloquear_en_orden(p_ubicacion_id, fn_ids_de_items(p_items));
  -- ADR-0725: la hora de la venta sin conexión, acotada a hoy y a la apertura de su caja; en línea, ahora.
  v_declarada := retail.fn_hora_declarada(array['registrar_venta']);
  v_ocurrido := retail.fn_hora_de_la_venta(v_declarada, v_caja_id);$hn$,
1);

select pg_temp.reemplazar_hora_real(
  'retail.registrar_venta(uuid, jsonb, jsonb, uuid, uuid, text, text, text, text, text, text, uuid, text, numeric, uuid, text, boolean, boolean)',
  $hv$asesora_id, emisor, descuento_pct, descuento_autorizado_por, descuento_motivo$hv$,
  $hn$asesora_id, emisor, descuento_pct, descuento_autorizado_por, descuento_motivo, created_at, hora_declarada, subida_en$hn$,
1);

select pg_temp.reemplazar_hora_real(
  'retail.registrar_venta(uuid, jsonb, jsonb, uuid, uuid, text, text, text, text, text, text, uuid, text, numeric, uuid, text, boolean, boolean)',
  $hv$nullif(btrim(coalesce(p_motivo_descuento, '')), '')$hv$,
  $hn$nullif(btrim(coalesce(p_motivo_descuento, '')), ''), v_ocurrido, v_declarada, case when v_declarada is not null then now() end$hn$,
1);

select pg_temp.reemplazar_hora_real(
  'retail.registrar_venta(uuid, jsonb, jsonb, uuid, uuid, text, text, text, text, text, text, uuid, text, numeric, uuid, text, boolean, boolean)',
  $hv$'ventas', v_venta_id::text, now(),$hv$,
  $hn$'ventas', v_venta_id::text, v_ocurrido,$hn$,
3);

select pg_temp.reemplazar_hora_real(
  'retail.registrar_venta(uuid, jsonb, jsonb, uuid, uuid, text, text, text, text, text, text, uuid, text, numeric, uuid, text, boolean, boolean)',
  $hv$insert into movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, venta_item_id, usuario_id)$hv$,
  $hn$insert into movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, venta_item_id, usuario_id, created_at)$hn$,
1);

select pg_temp.reemplazar_hora_real(
  'retail.registrar_venta(uuid, jsonb, jsonb, uuid, uuid, text, text, text, text, text, text, uuid, text, numeric, uuid, text, boolean, boolean)',
  $hv$(v_item ->> 'cantidad')::integer, 'venta', v_item_id, v_persona)$hv$,
  $hn$(v_item ->> 'cantidad')::integer, 'venta', v_item_id, v_persona, v_ocurrido)$hn$,
1);

select pg_temp.reemplazar_hora_real(
  'retail.registrar_venta(uuid, jsonb, jsonb, uuid, uuid, text, text, text, text, text, text, uuid, text, numeric, uuid, text, boolean, boolean)',
  $hv$color_codigo, precio_cobrado, vendido_por, motivo, motivo_detalle)$hv$,
  $hn$color_codigo, precio_cobrado, vendido_por, motivo, motivo_detalle, vendido_en)$hn$,
1);

select pg_temp.reemplazar_hora_real(
  'retail.registrar_venta(uuid, jsonb, jsonb, uuid, uuid, text, text, text, text, text, text, uuid, text, numeric, uuid, text, boolean, boolean)',
  $hv$then nullif(left(btrim(coalesce(v_item ->> 'motivo_sin_registrar_detalle', '')), 120), '') end);$hv$,
  $hn$then nullif(left(btrim(coalesce(v_item ->> 'motivo_sin_registrar_detalle', '')), 120), '') end, v_ocurrido);$hn$,
1);

-- recibir_lote: lo encola Recibir («Llegó mercadería») y lo llama el alta con llegada, que también se encola (20261028221000).
select pg_temp.reemplazar_hora_real(
  'retail.recibir_lote(uuid, uuid, jsonb, text, text, uuid)',
  $lv$v_lote_id uuid; v_item jsonb; v_mov_id uuid; v_persona uuid; v_sub uuid;$lv$,
  $ln$v_lote_id uuid; v_item jsonb; v_mov_id uuid; v_persona uuid; v_sub uuid;
  v_declarada timestamptz; v_ocurrido timestamptz;  -- ADR-0725: la hora en que se contó (sin conexión), o ahora$ln$,
1);

select pg_temp.reemplazar_hora_real(
  'retail.recibir_lote(uuid, uuid, jsonb, text, text, uuid)',
  $lv$v_sub := fn_sububicacion_por_defecto(p_ubicacion_id, 'entrada');$lv$,
  $ln$v_sub := fn_sububicacion_por_defecto(p_ubicacion_id, 'entrada');
  v_declarada := retail.fn_hora_declarada(array['recibir_lote', 'crear_producto_con_llegada', 'crear_producto_con_stock_inicial',
                                                'crear_producto_con_empresa', 'crear_producto_con_variantes']);
  v_ocurrido := retail.fn_hora_de_la_llegada(v_declarada, p_ubicacion_id);$ln$,
1);

select pg_temp.reemplazar_hora_real(
  'retail.recibir_lote(uuid, uuid, jsonb, text, text, uuid)',
  $lv$insert into lotes (ubicacion_id, proveedor_id, numero_guia, recibido_por, nota)$lv$,
  $ln$insert into lotes (ubicacion_id, proveedor_id, numero_guia, recibido_por, nota, fecha_recepcion, subida_en)$ln$,
1);

select pg_temp.reemplazar_hora_real(
  'retail.recibir_lote(uuid, uuid, jsonb, text, text, uuid)',
  $lv$values (p_ubicacion_id, p_proveedor_id, p_numero_guia, v_persona, p_nota)$lv$,
  $ln$values (p_ubicacion_id, p_proveedor_id, p_numero_guia, v_persona, p_nota, v_ocurrido, case when v_declarada is not null then now() end)$ln$,
1);

select pg_temp.reemplazar_hora_real(
  'retail.recibir_lote(uuid, uuid, jsonb, text, text, uuid)',
  $lv$insert into movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, lote_id, usuario_id)$lv$,
  $ln$insert into movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, lote_id, usuario_id, created_at)$ln$,
1);

select pg_temp.reemplazar_hora_real(
  'retail.recibir_lote(uuid, uuid, jsonb, text, text, uuid)',
  $lv$(v_item ->> 'cantidad')::integer, 'recepcion', v_lote_id, v_persona)$lv$,
  $ln$(v_item ->> 'cantidad')::integer, 'recepcion', v_lote_id, v_persona, v_ocurrido)$ln$,
1);
