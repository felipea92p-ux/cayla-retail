-- La fecha del papel al anotar una compra en «Mis compras» (cuadre del dinero, dic 2026).
--
-- EL PROBLEMA. `registrar_compra_rapida` y `apuntar_bolsas` guardaban el papel con la fecha de HOY y después nada la cambia
-- (`fn_compra_papeles_inmutable`). `completar_papel_compra` usa esa fecha para `compras.fecha_emision`, la tasa de IGV y la fecha del pago:
-- una compra de noviembre anotada en diciembre quedaba en diciembre para siempre.
--
-- QUÉ HACE. Las dos funciones reciben `p_fecha` (opcional; sin ella, hoy, como siempre). La fecha:
--   · no puede ser futura ni de hace más de un año;
--   · no puede caer en un mes cerrado (empresa ni tienda de destino): su pago llevaría esa fecha y quedaría por completar para siempre;
--   · no puede ser anterior al saldo inicial de su plata si la compra sale de ella: ese saldo ya la tiene descontada.
-- La ronda no cambia (va a la abierta). Las órdenes que nacen del papel llevan su fecha. Un reintento con otra fecha dice «ya se guardó».
--
-- Los cuerpos actuales se parchan sobre su definición viva (reemplazo anclado): no se pierde ningún parche.
-- Sin políticas ni `alter` de tablas en uso. Se puede pegar dos veces.

set lock_timeout = '3s';
set search_path = retail, public, extensions;

-- ===== 1 · La regla de la fecha, en un solo lugar =====

create or replace function retail.fn_exigir_fecha_del_papel(p_fecha date, p_destinos uuid[], p_sale_plata boolean)
returns void language plpgsql security definer set search_path = retail, public, extensions as $f$
declare
  v_hoy date := retail.fn_hoy_lima();
  v_persona uuid;
  v_desde date;
  v_destino uuid;
begin
  if p_fecha is null or p_fecha = v_hoy then
    return;
  end if;
  if p_fecha > v_hoy then
    raise exception 'La fecha del papel no puede ser futura: hoy es %.', to_char(v_hoy, 'DD/MM/YYYY') using errcode = 'P0001', hint = 'papel_fecha_futura';
  end if;
  if p_fecha < (v_hoy - interval '1 year')::date then
    raise exception 'Esa fecha es de hace más de un año: revisa el año.' using errcode = 'P0001', hint = 'papel_fecha_vieja';
  end if;
  -- Con «para qué»: sin él, el aviso sugiere registrar con la fecha de este mes, que aquí sería falsear el día de la compra.
  perform retail.fn_exigir_mes_abierto(null, p_fecha, p_para => 'anotar esta compra');
  for v_destino in select distinct d from unnest(coalesce(p_destinos, '{}'::uuid[])) d where d is not null order by 1 loop
    perform retail.fn_exigir_mes_abierto(v_destino, p_fecha, p_para => 'anotar esta compra');
  end loop;
  if p_sale_plata then
    v_persona := retail.fn_actor_persona_id(true);
    v_desde := (select c.saldo_desde from retail.cuentas_dinero c where c.tipo = 'fondo' and c.persona_id = v_persona and c.archivada_en is null);
    if v_desde is not null and p_fecha < v_desde then
      raise exception 'Tu plata se cuenta desde el %: una compra de antes ya está descontada de ese saldo.', to_char(v_desde, 'DD/MM/YYYY')
        using errcode = 'P0001', hint = 'papel_antes_del_saldo';
    end if;
  end if;
end $f$;
revoke all on function retail.fn_exigir_fecha_del_papel(date, uuid[], boolean) from public, anon, authenticated;

-- Al terminar de anotar: apaga la fecha que viajaba al disparador y, si el papel ya existía (reintento), exige que sea esa misma.
create or replace function retail.fn_cerrar_fecha_del_papel(p_papel_id uuid, p_fecha date)
returns void language plpgsql security definer set search_path = retail, public, extensions as $f$
begin
  perform set_config('retail.compra_fecha', '', true);
  if p_fecha is not null and exists (select 1 from retail.compra_papeles c where c.id = p_papel_id and c.fecha <> p_fecha) then
    raise exception 'Esa compra ya se guardó con otros datos: recarga la pantalla' using errcode = 'P0001', hint = 'compra_rapida_otros_datos';
  end if;
end $f$;
revoke all on function retail.fn_cerrar_fecha_del_papel(uuid, date) from public, anon, authenticated;

-- ===== 2 · El papel toma la fecha elegida (llega como el pago y la serie) =====

create or replace function retail.fn_compra_papel_fecha_elegida()
returns trigger language plpgsql set search_path = retail, public, extensions as $f$
declare
  v_fecha date := nullif(current_setting('retail.compra_fecha', true), '')::date;
begin
  if v_fecha is not null then
    new.fecha := v_fecha;
  end if;
  return new;
end $f$;
revoke all on function retail.fn_compra_papel_fecha_elegida() from public, anon, authenticated;

create or replace trigger compra_papeles_fecha_elegida
  before insert on retail.compra_papeles
  for each row execute function retail.fn_compra_papel_fecha_elegida();

-- Las órdenes que salen de un papel (al anotar o al corregirlo) son de la fecha de la compra, no del día en que se tecleó.
create or replace function retail.fn_orden_fecha_del_papel()
returns trigger language plpgsql set search_path = retail, public, extensions as $f$
begin
  new.fecha_emision := coalesce((select c.fecha from retail.compra_papeles c where c.id = new.papel_id), new.fecha_emision);
  return new;
end $f$;
revoke all on function retail.fn_orden_fecha_del_papel() from public, anon, authenticated;

create or replace trigger ordenes_compra_fecha_del_papel
  before insert on retail.ordenes_compra
  for each row when (new.papel_id is not null) execute function retail.fn_orden_fecha_del_papel();

-- ===== 3 · Las dos puertas reciben p_fecha =====

create or replace function pg_temp.anclar_fecha_del_papel(p_def text, p_viejo text, p_nuevo text, p_veces integer)
returns text language plpgsql as $f$
declare
  v_n integer := (length(p_def) - length(replace(p_def, p_viejo, ''))) / length(p_viejo);
begin
  if v_n <> p_veces then
    raise exception 'La función cambió desde que se escribió esta migración: el ancla «%» aparece % veces (se esperaban %). Regenera el reemplazo desde su definición real.',
      left(p_viejo, 60), v_n, p_veces;
  end if;
  return replace(p_def, p_viejo, p_nuevo);
end $f$;

do $mig$
declare
  v_def text;
begin
  -- «Compré ropa», línea por línea.
  if to_regprocedure('retail.registrar_compra_rapida(uuid,uuid,text,numeric,text,jsonb,numeric,text,text,text,date)') is null then
    v_def := pg_get_functiondef('retail.registrar_compra_rapida(uuid,uuid,text,numeric,text,jsonb,numeric,text,text,text)'::regprocedure);
    v_def := pg_temp.anclar_fecha_del_papel(v_def,
      'p_numero text DEFAULT NULL::text)',
      'p_numero text DEFAULT NULL::text, p_fecha date DEFAULT NULL::date)', 1);
    v_def := pg_temp.anclar_fecha_del_papel(v_def,
      '  -- La serie y el número del papel:',
      $v$  -- La fecha del papel, el día en que compró (20261215000000): sin ella, hoy. Se revisa antes de escribir; el reintento de algo ya
  -- guardado no se revisa otra vez (el mes pudo cerrarse entretanto), solo se compara al final.
  if p_fecha is not null and not exists (select 1 from retail.compra_papeles c where c.id = p_id) then
    perform retail.fn_exigir_fecha_del_papel(p_fecha,
      array(select (d.v ->> 'destino_id')::uuid
              from jsonb_array_elements(case when jsonb_typeof(p_lineas) = 'array' then p_lineas else '[]'::jsonb end) d(v)
             where d.v ->> 'destino_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
      coalesce(v_pagado > 0, true));
  end if;
  perform set_config('retail.compra_fecha', coalesce(p_fecha::text, ''), true);

  -- La serie y el número del papel:$v$, 1);
    v_def := pg_temp.anclar_fecha_del_papel(v_def,
      'v_r := retail.fn_registrar_compra_rapida_base(p_id, p_proveedor_id, p_tipo, p_monto, p_foto_ruta, p_lineas);',
      $v$v_r := retail.fn_registrar_compra_rapida_base(p_id, p_proveedor_id, p_tipo, p_monto, p_foto_ruta, p_lineas);
    perform retail.fn_cerrar_fecha_del_papel(p_id, p_fecha);$v$, 2);
    drop function retail.registrar_compra_rapida(uuid, uuid, text, numeric, text, jsonb, numeric, text, text, text);
    execute v_def;
  end if;

  -- «Anotar una compra», por bolsas.
  if to_regprocedure('retail.apuntar_bolsas(uuid,uuid,uuid,text,numeric,text,numeric,text,jsonb,date)') is null then
    v_def := pg_get_functiondef('retail.apuntar_bolsas(uuid,uuid,uuid,text,numeric,text,numeric,text,jsonb)'::regprocedure);
    v_def := pg_temp.anclar_fecha_del_papel(v_def, 'p_bolsas jsonb)', 'p_bolsas jsonb, p_fecha date DEFAULT NULL::date)', 1);
    -- Lo ya guardado (doble toque o reintento, por las dos puertas) también compara la fecha.
    v_def := pg_temp.anclar_fecha_del_papel(v_def,
      'c.id, c.huella, c.persona_id from retail.compra_papeles c',
      'c.id, c.huella, c.persona_id, c.fecha from retail.compra_papeles c', 2);
    v_def := pg_temp.anclar_fecha_del_papel(v_def,
      'v_existente.persona_id <> v_actor',
      'v_existente.persona_id <> v_actor or (p_fecha is not null and v_existente.fecha <> p_fecha)', 2);
    v_def := pg_temp.anclar_fecha_del_papel(v_def,
      '  -- El papel de siempre (la ronda la pone su disparador',
      $v$  -- La fecha del papel, el día en que compró (20261215000000): sin ella, hoy.
  perform retail.fn_exigir_fecha_del_papel(p_fecha, v_destinos, v_pagado > 0);

  -- El papel de siempre (la ronda la pone su disparador$v$, 1);
    v_def := pg_temp.anclar_fecha_del_papel(v_def,
      'retail.fn_hoy_lima(), v_huella',
      'coalesce(p_fecha, retail.fn_hoy_lima()), v_huella', 1);
    drop function retail.apuntar_bolsas(uuid, uuid, uuid, text, numeric, text, numeric, text, jsonb);
    execute v_def;
  end if;
end $mig$;

revoke all on function retail.registrar_compra_rapida(uuid, uuid, text, numeric, text, jsonb, numeric, text, text, text, date) from public, anon;
grant execute on function retail.registrar_compra_rapida(uuid, uuid, text, numeric, text, jsonb, numeric, text, text, text, date) to authenticated;
revoke all on function retail.apuntar_bolsas(uuid, uuid, uuid, text, numeric, text, numeric, text, jsonb, date) from public, anon;
grant execute on function retail.apuntar_bolsas(uuid, uuid, uuid, text, numeric, text, numeric, text, jsonb, date) to authenticated;

comment on function retail.registrar_compra_rapida(uuid, uuid, text, numeric, text, jsonb, numeric, text, text, text, date) is
  'ADR-0480/0574: anota la compra con cuánto se pagó ahora, cómo, la serie y el número del papel y su fecha (sin ella, hoy); sin serie ni número, Compras los copia después.';
comment on function retail.apuntar_bolsas(uuid, uuid, uuid, text, numeric, text, numeric, text, jsonb, date) is
  'ADR-0721: apunta una compra por bolsas (una por tienda, con su sticker): el papel con lo pagado, cómo y su fecha (sin ella, hoy), y sus bolsas. Mismo id, mismos datos: devuelve lo que ya quedó.';

notify pgrst, 'reload schema';
