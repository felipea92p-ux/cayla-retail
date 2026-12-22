-- ============================================================================================================
-- 20261222232000 — La diferencia de un cambio se paga con varios medios · PARTE 2 de 3: las funciones (ADR-0753)
--
-- LO QUE HACE:
--   1. `registrar_cambio_con_pagos`: registra un cambio (una prenda o una tanda) cuya diferencia se partió entre dos o más medios. NO copia
--      ninguna regla: llama a `registrar_cambio_varias` o a `registrar_cambio_tanda` con el medio 'mixto' y, en la misma transacción, anota
--      los pagos. Con un solo medio, la pantalla sigue llamando a las funciones de siempre.
--   2. Quienes suman plata por medio leen `cambios_por_medio` en vez de `cambios`: el cuadre del cajón, los cobros de la caja, el libro de las
--      cuentas, el flujo, los asientos, lo que cada máquina no depositó, lo que cayó en cuentas de una aliada y la deuda con ella.
--   3. `fn_cambio_acepta_varios_medios`: la pregunta de la web antes de ofrecerlo (como `fn_acepta_qr_en_cambios`).
--
-- LA CUENTA DE UNA TANDA. Los pagos son de TODA la cuenta y cada prenda es su propio cambio, así que hay que repartirlos entre las filas. Si el
--   cliente paga S/ 35.10 (S/ 20 en efectivo y S/ 15.10 por Yape) por una casaca de +110.00 y una falda que vuelve de −74.90: lo que va en
--   contra (−74.90) se anota entero en el efectivo, y lo que va a favor se llena en orden con lo que falta de cada medio (efectivo 94.90 y
--   Yape 15.10). Cada fila cuadra sola y cada medio suma exactamente lo que se movió: efectivo +20.00, Yape +15.10.
--   Lo que va en contra nunca se anota en tarjeta ni en QR si hay otro medio: la máquina esperaría un depósito que no es el que cobró.
--
-- DECIDÍ: la base compara lo anotado con SU diferencia y, si no es exacta, rechaza todo (`pagos_no_cuadran`). Con un solo medio la base pone la
--   cifra; con varios la pone la persona, y un precio que cambió mientras armaba el cambio dejaría la plata descuadrada sin que nadie lo vea.
-- DESCARTÉ: un parámetro `p_pagos` en las tres funciones de siempre: cambiar su firma obliga a borrarlas y crearlas (la web publicada las llama
--   en ese momento) y repite la misma validación tres veces.
--
-- LO QUE NO CAMBIA PARA LO DE ANTES: sin filas en `cambio_pagos`, la vista devuelve lo mismo que `cambios`, y cada función parchada da la misma
--   respuesta (lo mide `pnpm pruebas:cambio-varios-medios`, función por función).
--
-- PRODUCCIÓN. Una parte, sin tocar tablas ni políticas; reemplazos anclados idempotentes. Requiere la 20261222231000. Se pega ANTES o DESPUÉS de
--   publicar la web: la pantalla pregunta con `fn_cambio_acepta_varios_medios` y, sin ella, ofrece un solo medio.
-- ============================================================================================================

set lock_timeout = '3s';
set search_path = retail, public, extensions;

do $$
begin
  if to_regclass('retail.cambios_por_medio') is null then
    raise exception 'Falta retail.cambios_por_medio: pega antes 20261222231000_cambio_varios_medios_parte1_tabla.sql.';
  end if;
end $$;

-- El ayudante de siempre (ADR-0747): reemplaza un texto de una función viva solo si aparece las veces esperadas; si el nuevo ya está, no hace nada.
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
-- 1 · Los dos disparadores que tienen que saber que existe un cambio partido.
-- ------------------------------------------------------------------------------------------------------------
-- La cuenta de un cambio 'mixto' no existe: cada pago tiene la suya.
select pg_temp.reemplazar('retail.fn_cambios_sellar()',
$v$new.metodo_pago_diferencia is null then$v$,
$n$new.metodo_pago_diferencia is null or new.metodo_pago_diferencia = 'mixto' then$n$, 1);
-- El efectivo que se devuelve en un pago partido sale de la caja de su cambio.
select pg_temp.reemplazar('retail.trg_efectivo_de_caja()',
$v$  elsif tg_op = 'DELETE' then$v$,
$n$  elsif tg_table_name = 'cambio_pagos' then
    v_caja := (select c.caja_id from retail.cambios c where c.id = new.cambio_id);
  elsif tg_op = 'DELETE' then$n$, 1);

-- ------------------------------------------------------------------------------------------------------------
-- 2 · Registrar un cambio con la diferencia partida.
-- ------------------------------------------------------------------------------------------------------------
create or replace function retail.registrar_cambio_con_pagos(
  p_ubicacion_id uuid,
  p_cambios jsonb,
  p_pagos jsonb,
  p_token uuid default null,
  p_motivo text default null,
  p_cliente jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path to 'retail', 'public', 'extensions'
as $f$
declare
  v_e jsonb;
  v_medios text[] := '{}'; v_montos numeric[] := '{}'; v_suma numeric := 0;
  v_existente retail.cambios%rowtype;
  v_id uuid; v_neto numeric; v_caja uuid; v_absorbe text;
begin
  if not fn_puede_operar_ubicacion(p_ubicacion_id) then
    raise exception 'No tienes permiso para hacer cambios en esa ubicación';
  end if;

  -- Los pagos: dos o más medios distintos, cada uno con lo que se movió, en positivo (el sentido lo dice la diferencia).
  if p_pagos is null or jsonb_typeof(p_pagos) <> 'array' then
    raise exception 'Indica con qué se paga la diferencia' using hint = 'pagos_mal_armados';
  end if;
  for v_e in select e from jsonb_array_elements(p_pagos) e loop
    if jsonb_typeof(v_e) <> 'object'
       or coalesce(v_e ->> 'metodo', '') not in ('efectivo', 'tarjeta', 'yape', 'plin', 'transferencia', 'qr')
       or coalesce(v_e ->> 'monto', '') !~ '^[0-9]{1,8}(\.[0-9]{1,2})?$'
       or (v_e ->> 'monto')::numeric <= 0 then
      raise exception 'Cada pago de la diferencia lleva su medio y un monto mayor que cero' using hint = 'pagos_mal_armados';
    end if;
    if (v_e ->> 'metodo') = any (v_medios) then
      raise exception 'Un medio no puede estar dos veces en la misma diferencia' using hint = 'pagos_mal_armados';
    end if;
    v_medios := v_medios || (v_e ->> 'metodo');
    v_montos := v_montos || (v_e ->> 'monto')::numeric;
    v_suma := v_suma + (v_e ->> 'monto')::numeric;
  end loop;
  if cardinality(v_medios) < 2 then
    raise exception 'Partir la diferencia es pagarla con dos medios o más: con uno solo es un cambio de siempre.' using hint = 'pagos_mal_armados';
  end if;

  -- Las prendas llegan armadas como las de una tanda. Lo que lleva cada una lo revisa la función de siempre; aquí, solo lo que hace falta leer.
  if p_cambios is null or jsonb_typeof(p_cambios) <> 'array' or jsonb_array_length(p_cambios) = 0 then
    raise exception 'Indica qué prendas trae el cliente' using hint = 'tanda_mal_armada';
  end if;
  v_e := p_cambios -> 0;
  if jsonb_array_length(p_cambios) = 1
     and (jsonb_typeof(v_e) <> 'object'
          or coalesce(v_e ->> 'venta_item_id', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
          or coalesce(v_e ->> 'cantidad', '1') !~ '^[0-9]{1,4}$'
          or jsonb_typeof(v_e -> 'salidas') is distinct from 'array') then
    raise exception 'La prenda que trae viene mal armada: lleva su línea de venta, su cantidad, su estado y lo que se lleva por ella' using hint = 'tanda_mal_armada';
  end if;

  -- El token sigue al contenido, pagos incluidos: el mismo token con otro reparto se rechaza (token_reusado). Un doble clic espera aquí al primero.
  perform retail.fn_intento_con_huella('registrar_cambio_con_pagos', p_token, md5(jsonb_build_array(
    p_ubicacion_id, p_cambios, p_motivo,
    (select jsonb_agg(jsonb_build_array(u.medio, round(u.monto, 2)) order by u.medio) from unnest(v_medios, v_montos) as u(medio, monto)))::text
    || coalesce(p_cliente::text, '')));
  if p_token is not null then
    select * into v_existente from retail.cambios where token_cliente = p_token;
    if found then
      if v_existente.metodo_pago_diferencia is distinct from 'mixto' then
        raise exception 'Lo que mandas ahora no es lo que se mandó la primera vez. Revisa si el envío anterior se guardó antes de volver a intentar.'
          using errcode = 'P0001', hint = 'token_reusado';
      end if;
      return v_existente.id;
    end if;
  end if;

  -- El cambio de siempre, con sus candados, su stock y sus comprobantes. La actividad se anota al insertarlo: la variable le dice los medios.
  perform set_config('retail.cambio_medios', array_to_string(v_medios, ' + '), true);
  if jsonb_array_length(p_cambios) = 1 then
    v_id := retail.registrar_cambio_varias(
      p_venta_item_id => (v_e ->> 'venta_item_id')::uuid,
      p_ubicacion_id => p_ubicacion_id,
      p_salidas => v_e -> 'salidas',
      p_cantidad => coalesce((v_e ->> 'cantidad')::integer, 1),
      p_metodo_pago_diferencia => 'mixto',
      p_token => p_token,
      p_motivo => coalesce(nullif(v_e ->> 'motivo', ''), p_motivo),
      p_condicion => coalesce(v_e ->> 'condicion', 'vendible'),
      p_cliente => p_cliente);
  else
    v_id := retail.registrar_cambio_tanda(
      p_ubicacion_id => p_ubicacion_id,
      p_cambios => p_cambios,
      p_metodo_pago_diferencia => 'mixto',
      p_token => p_token,
      p_motivo => p_motivo,
      p_cliente => p_cliente);
  end if;
  perform set_config('retail.cambio_medios', '', true);

  -- La diferencia de la cuenta entera, la que calculó la base. Si lo anotado no es eso, no queda nada.
  v_neto := (select sum(c.diferencia) from retail.cambios c where c.id = v_id or c.tanda_id = v_id);
  v_caja := (select c.caja_id from retail.cambios c where c.id = v_id);
  if v_neto = 0 then
    raise exception 'Este cambio no tiene diferencia que pagar: regístralo sin medios de pago.' using hint = 'pagos_no_cuadran';
  end if;
  if v_suma <> abs(v_neto) then
    raise exception 'La diferencia es S/ % y lo anotado suma S/ %. Revisa cuánto va con cada medio.',
      to_char(abs(v_neto), 'FM999999990.00'), to_char(v_suma, 'FM999999990.00') using hint = 'pagos_no_cuadran';
  end if;
  if 'efectivo' = any (v_medios) and v_caja is null then
    raise exception 'No hay una caja abierta en esta ubicación — ábrela antes de cobrar o devolver una diferencia en efectivo';
  end if;

  -- El reparto entre las prendas de la tanda (con una sola, sus pagos tal cual). Ver «La cuenta de una tanda», arriba.
  v_absorbe := coalesce(
    (select u.medio from unnest(v_medios) with ordinality as u(medio, orden)
      where u.medio not in ('tarjeta', 'qr') order by (u.medio = 'efectivo') desc, u.orden limit 1),
    v_medios[1]);
  insert into retail.cambio_pagos (cambio_id, metodo, monto)
  with filas as (
    select c.id, c.diferencia, abs(c.diferencia) as d, sign(c.diferencia) = sign(v_neto) as a_favor
      from retail.cambios c where (c.id = v_id or c.tanda_id = v_id) and c.diferencia <> 0
  ),
  medios as (
    select u.medio, u.orden,
           u.monto + case when u.medio = v_absorbe then coalesce((select sum(f.d) from filas f where not f.a_favor), 0) else 0 end as monto
      from unnest(v_medios, v_montos) with ordinality as u(medio, monto, orden)
  ),
  tramos_fila as (
    select f.id, sum(f.d) over w - f.d as desde, sum(f.d) over w as hasta
      from filas f where f.a_favor window w as (order by f.d desc, f.id rows unbounded preceding)
  ),
  tramos_medio as (
    select m.medio, sum(m.monto) over w - m.monto as desde, sum(m.monto) over w as hasta
      from medios m window w as (order by m.orden rows unbounded preceding)
  )
  select f.id, m.medio, (least(f.hasta, m.hasta) - greatest(f.desde, m.desde)) * sign(v_neto)
    from tramos_fila f join tramos_medio m on m.desde < f.hasta and f.desde < m.hasta
  union all
  select f.id, v_absorbe, f.diferencia from filas f where not f.a_favor;

  return v_id;
end;
$f$;

comment on function retail.registrar_cambio_con_pagos(uuid, jsonb, jsonb, uuid, text, jsonb) is
  'ADR-0753: registra un cambio (una prenda o una tanda, `p_cambios` como en registrar_cambio_tanda) cuya diferencia se pagó o se devolvió con dos o más medios (`p_pagos`: [{metodo, monto}], en positivo). Compone las funciones de siempre y anota cada medio en cambio_pagos; si lo anotado no suma exacto la diferencia, no queda nada. Con un solo medio se usan registrar_cambio, registrar_cambio_varias o registrar_cambio_tanda.';

create or replace function retail.fn_cambio_acepta_varios_medios()
returns boolean
language sql
stable
set search_path to 'retail', 'public', 'extensions'
as $f$
  select true;
$f$;
comment on function retail.fn_cambio_acepta_varios_medios() is
  'ADR-0753: la web pregunta esto antes de dejar partir la diferencia de un cambio. Si no existe, ofrece un solo medio.';

revoke all on function retail.registrar_cambio_con_pagos(uuid, jsonb, jsonb, uuid, text, jsonb) from public, anon;
grant execute on function retail.registrar_cambio_con_pagos(uuid, jsonb, jsonb, uuid, text, jsonb) to authenticated, service_role;
revoke all on function retail.fn_cambio_acepta_varios_medios() from public, anon;
grant execute on function retail.fn_cambio_acepta_varios_medios() to authenticated;

-- «Revisar si se guardó»: el token es el del primer cambio, que la última rama ya sabe encontrar.
select pg_temp.reemplazar('retail.fn_resolver_intento(text, uuid)',
$v$'separar_pedido_para_apartar', 'registrar_pago_pedido_web', 'entregar_pedido_web', 'anular_pedido_web_pagado', 'registrar_cambio_tanda',$v$,
$n$'separar_pedido_para_apartar', 'registrar_pago_pedido_web', 'entregar_pedido_web', 'anular_pedido_web_pagado', 'registrar_cambio_tanda', 'registrar_cambio_con_pagos',$n$, 1);

-- La actividad dice con qué medios se pagó («efectivo + yape»), no «mixto».
select pg_temp.reemplazar('retail.fn_actividad_cambio(uuid,text)',
$v$'medio', k.metodo_pago_diferencia, 'motivo'$v$,
$n$'medio', case when k.metodo_pago_diferencia = 'mixto'
                                      then coalesce((select string_agg(p.metodo, ' + ' order by abs(p.monto) desc, p.metodo) from retail.cambio_pagos p where p.cambio_id = k.id),
                                                    nullif(current_setting('retail.cambio_medios', true), ''), 'mixto')
                                      else k.metodo_pago_diferencia end, 'motivo'$n$, 1);

-- ------------------------------------------------------------------------------------------------------------
-- 3 · Quienes suman plata por medio leen la vista. Mismas columnas: solo cambia de dónde leen. (Primero la tabla y después `pago_id`: una función
--     en SQL se valida al guardarla y `cambios` no tiene esa columna.)
-- ------------------------------------------------------------------------------------------------------------
-- El cuadre del cajón (y con él, el candado de que no quede en negativo).
select pg_temp.reemplazar('retail.fn_calcular_esperado_caja(uuid)',
$v$from cambios cb$v$, $n$from cambios_por_medio cb$n$, 1);
-- Los cobros de la caja, al lado del papel del POS: una fila por pago, como una venta con dos medios.
select pg_temp.reemplazar('retail.fn_cobros_de_caja_base(uuid)',
$v$join retail.cambios cb on$v$, $n$join retail.cambios_por_medio cb on$n$, 1);
select pg_temp.reemplazar('retail.fn_cobros_de_caja_base(uuid)',
$v$select 'cambio', cb.id, cb.id, cb.created_at,$v$, $n$select 'cambio', cb.id, cb.pago_id, cb.created_at,$n$, 1);
-- El libro de las cuentas y el flujo de caja.
select pg_temp.reemplazar('retail.fn_dinero_libro(date)',
$v$from retail.cambios cb$v$, $n$from retail.cambios_por_medio cb$n$, 1);
select pg_temp.reemplazar('retail.fn_flujo_lineas(date,date)',
$v$join retail.cambios cb on cb.caja_id = k.id$v$, $n$join retail.cambios_por_medio cb on cb.caja_id = k.id$n$, 1);
-- Lo que cada máquina no depositó: cada pago se empareja solo (`pago_id`; el id del cambio si no se partió, el mismo que ya guardan los depósitos).
select pg_temp.reemplazar('retail.fn_pos_pagos_por_depositar(uuid,date,date)',
$v$from retail.cambios cb$v$, $n$from retail.cambios_por_medio cb$n$, 1);
select pg_temp.reemplazar('retail.fn_pos_pagos_por_depositar(uuid,date,date)',
$v$select 'cambio', cb.id, cb.ubicacion_id,$v$, $n$select 'cambio', cb.pago_id, cb.ubicacion_id,$n$, 1);
select pg_temp.reemplazar('retail.fn_resellar_cobros_a_maquinas(date,text)',
$v$from retail.cambios cb$v$, $n$from retail.cambios_por_medio cb$n$, 1);
-- Los asientos: la plata entra o sale por cada medio; el ingreso, el IGV y el costo siguen siendo uno por cambio.
select pg_temp.reemplazar('retail.fn_asientos(date,date,uuid)',
$v$           retail.fn_asiento_cuenta_de_medio(cb.metodo, 'entra') as cuenta, cb.diferencia as debe, 0::numeric as haber,
           'cambios'::text as ot, cb.id as oid, 'La clienta pagó la diferencia' as glosa
      from cb where cb.diferencia > 0$v$,
$n$           retail.fn_asiento_cuenta_de_medio(pm.metodo_pago_diferencia, 'entra') as cuenta, pm.diferencia as debe, 0::numeric as haber,
           'cambios'::text as ot, cb.id as oid, 'La clienta pagó la diferencia' as glosa
      from cb join retail.cambios_por_medio pm on pm.id = cb.id where cb.diferencia > 0$n$, 1);
select pg_temp.reemplazar('retail.fn_asientos(date,date,uuid)',
$v$retail.fn_asiento_cuenta_de_medio(cb.metodo, 'entra'), 0, -cb.diferencia,
           'cambios', cb.id, 'Se le devolvió la diferencia'
      from cb where cb.diferencia < 0$v$,
$n$retail.fn_asiento_cuenta_de_medio(pm.metodo_pago_diferencia, 'entra'), 0, -pm.diferencia,
           'cambios', cb.id, 'Se le devolvió la diferencia'
      from cb join retail.cambios_por_medio pm on pm.id = cb.id where cb.diferencia < 0$n$, 1);
-- Lo que cayó en una cuenta de otra empresa: cada pago con su clave propia.
select pg_temp.reemplazar('retail.fn_claure_fuera(date,date,boolean,uuid[])',
$v$from retail.cambios c, r$v$, $n$from retail.cambios_por_medio c, r$n$, 1);
select pg_temp.reemplazar('retail.fn_claure_fuera(date,date,boolean,uuid[])',
$v$'cambio:' || c.id,$v$, $n$'cambio:' || c.pago_id,$n$, 1);
-- La deuda con una aliada: de la diferencia cuenta solo la parte que entró a (o salió de) una cuenta de CAYLA.
select pg_temp.reemplazar('retail.fn_aliada_cambios(uuid,date,date,uuid[])',
$v$           case when b.medio in ('yape', 'plin', 'tarjeta', 'transferencia', 'qr')
                     and (b.cuenta_id is null or exists (select 1 from retail.cuentas_dinero cd where cd.id = b.cuenta_id and cd.empresa_id = v_casa))
                then b.d else 0 end as d_cuentas$v$,
$n$           -- ADR-0753: medio por medio, si se partió.
           coalesce((select sum(pm.diferencia) from retail.cambios_por_medio pm
                      where pm.id = b.cambio_id and pm.metodo_pago_diferencia in ('yape', 'plin', 'tarjeta', 'transferencia', 'qr')
                        and (pm.cuenta_dinero_id is null
                             or exists (select 1 from retail.cuentas_dinero cd where cd.id = pm.cuenta_dinero_id and cd.empresa_id = v_casa))), 0) as d_cuentas$n$, 1);

select '20261222232000 · ' || case
         when to_regprocedure('retail.registrar_cambio_con_pagos(uuid, jsonb, jsonb, uuid, text, jsonb)') is not null
          and to_regprocedure('retail.fn_cambio_acepta_varios_medios()') is not null
          and pg_get_functiondef('retail.fn_cambios_sellar()'::regprocedure) like '%''mixto''%'
          and pg_get_functiondef('retail.trg_efectivo_de_caja()'::regprocedure) like '%cambio_pagos%'
          and pg_get_functiondef('retail.fn_resolver_intento(text, uuid)'::regprocedure) like '%''registrar_cambio_con_pagos''%'
          and pg_get_functiondef('retail.fn_actividad_cambio(uuid,text)'::regprocedure) like '%cambio_pagos%'
          and (select bool_and(pg_get_functiondef(f::regprocedure) like '%cambios_por_medio%') from unnest(array[
                 'retail.fn_calcular_esperado_caja(uuid)', 'retail.fn_cobros_de_caja_base(uuid)', 'retail.fn_dinero_libro(date)', 'retail.fn_flujo_lineas(date,date)',
                 'retail.fn_pos_pagos_por_depositar(uuid,date,date)', 'retail.fn_resellar_cobros_a_maquinas(date,text)', 'retail.fn_asientos(date,date,uuid)',
                 'retail.fn_claure_fuera(date,date,boolean,uuid[])', 'retail.fn_aliada_cambios(uuid,date,date,uuid[])']) as f)
         then 'QUEDÓ BIEN: la diferencia de un cambio se puede partir entre medios (ADR-0753, parte 2)' else 'REVISAR' end as resultado;
