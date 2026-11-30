-- ============================================================================
-- 20261130142000_pedidos_web_mas_tiempo_y_reabrir.sql — CAYLA V2 · Pedidos web (ADR-0724)
-- «Dar más tiempo» a un pedido que todavía corre, y «Volver a abrir» uno que venció solo.
--
-- EL PROBLEMA PRIMERO. Cada pedido web corre contra un reloj fijo que nadie podía mover:
--   · por confirmar: a las N horas de separarlo (de fábrica 24) se cierra solo y queda «vencido»;
--   · confirmado sin pagar nada: a las N horas de confirmarlo (de fábrica 48) se anula solo y sus prendas vuelven a venderse;
--   · pagado y listo: a los N días (de fábrica 7) avisa «sin recoger».
-- Si el cliente pedía un día más («cobro el viernes», «paso el lunes»), la tienda no tenía cómo dárselo: el reloj seguía y el
-- pedido se perdía. Y un pedido que venció porque nadie de la tienda lo confirmó a tiempo no se podía recuperar: el cliente
-- tenía que separar todo de nuevo (Felipe, 2026-11-30: «solo para pedidos vencidos de manera automática y una opción adicional
-- para poder aplazar más el tiempo de espera cuando aún está vigente… no solamente a los que están por confirmar, sino a los
-- que les falta pago o a los que les falta recoger»).
--
-- QUÉ CAMBIA.
--   a) `pedidos_web.prorroga` + `prorroga_estado`: el tiempo extra que se le dio al reloj de UNA etapa. Solo cuenta mientras el
--      pedido sigue en esa etapa (al confirmarse, el extra de «por confirmar» deja de contar y el de pagar empieza en cero).
--      Todo reloj del pedido es «lo de Configuración + el extra de su etapa» (`fn_pedido_web_extra`), en la base y en las dos
--      apps, porque la base devuelve cada plazo ya calculado (`vence_en`, `pagar_hasta` —nuevo— y `recoger_hasta`).
--   b) `pedido_web_prorrogas`: cada vez que se da más tiempo o se reabre, una fila que no se cambia ni se borra: qué etapa, cuánto,
--      hasta cuándo vencía y hasta cuándo vence ahora, quién (el Responsable) y cuándo. El extra de la fila del pedido es su resumen.
--   c) `aplazar_pedido_web(pedido, horas)`: 1 a 168 horas más (lo mismo que Configuración deja para un plazo), contadas desde el
--      vencimiento, o desde ahora si el aviso ya pasó. Por confirmar (todavía vigente), confirmado (con plazo para pagar) o pagado
--      (listo para recoger). Quien ve «Pedidos web» y atiende esa tienda.
--   d) `reabrir_pedido_web(pedido)`: un pedido VENCIDO (se cerró solo, porque nadie lo confirmó) vuelve a «por confirmar» con el
--      plazo entero desde ahora, sus mismas prendas y sus mismos precios. Su cierre queda anotado en la fila de (b) antes de
--      borrarse de la del pedido. No se reabre: un pedido anulado (lo cerró una persona, o se anuló solo por no pagar: sus prendas
--      ya volvieron a venderse); uno cuyo cupón del club volvió al cliente al vencer (se cobraría dos veces el descuento); y uno que
--      venció hace más de 7 días (los precios de entonces ya no son los de hoy: que separe de nuevo).
--   e) El candado del pedido (`fn_pedido_web_reglas`) acepta «vencido → por confirmar» y borrar su cierre SOLO si en la misma
--      transacción se anotó la reapertura; y un candado nuevo exige la fila de (b) para cada cambio del extra, que nunca baja.
--
-- QUÉ NO CAMBIA. Un pedido anulado sigue sin reabrirse; nadie más que esta función toca el extra; los plazos de Configuración son
-- los mismos para todos; el cliente no ve otra cosa que su plazo nuevo (la tienda lee `vence_en` y `recoger_hasta` de la base).
-- Reabrir no le manda un aviso al celular del cliente: la tienda le escribe por WhatsApp desde el pedido.
--
-- CÓMO. Los parches son reemplazos anclados sobre la definición VIVA (`pg_get_functiondef`): si un ancla no aparece exactamente
-- una vez, la migración se detiene sin tocar nada. Dos lecturas cambian lo que devuelven (`fn_pedidos_web_estado_hoy` y
-- `fn_pedidos_web_sede` suman `pagar_hasta`): se sueltan y se vuelven a crear con el mismo texto vivo parchado, sus mismos
-- permisos y su mismo comentario.
--
-- PRODUCCIÓN. Una sola parte, idempotente (se puede volver a pegar). Toca `pedidos_web` con un `alter` corto (dos columnas con
-- valor de fábrica y un candado) y funciones; NO toca políticas. Se pega ANTES de publicar el ERP de este PR: el ERP nuevo lee
-- `pagar_hasta`; el de antes ignora lo nuevo. Prueba: `pnpm pruebas:pedidos-web-mas-tiempo`.
-- ============================================================================

set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- ----------------------------------------------------------------------------
-- 0. El ayudante: reemplazos anclados sobre la definición viva. Con `p_cambia_lo_que_devuelve`, suelta la función y la vuelve a
--    crear (Postgres no deja cambiar las columnas de salida con `create or replace`), con sus permisos y su comentario de antes.
-- ----------------------------------------------------------------------------
create or replace function pg_temp.reescribir_con_anclas(p_firma text, p_viejos text[], p_nuevos text[],
                                                          p_cambia_lo_que_devuelve boolean default false)
returns void
language plpgsql
as $f$
declare
  v_def text;
  v_n integer;
  v_cambio boolean := false;
  v_acl aclitem[];
  v_comentario text;
  r record;
begin
  v_def := pg_get_functiondef(p_firma::regprocedure);
  for i in 1 .. cardinality(p_viejos) loop
    -- Ya aplicado: el texto nuevo está (una vez aplicado, el ancla vieja puede no aparecer y el conteo abortaría).
    continue when position(p_nuevos[i] in v_def) > 0;
    v_n := (length(v_def) - length(replace(v_def, p_viejos[i], ''))) / length(p_viejos[i]);
    if v_n <> 1 then
      raise exception '% cambió desde que se escribió esta migración: el ancla % aparece % veces (se esperaba 1). Regenera el reemplazo desde su definición real.',
        p_firma, i, v_n;
    end if;
    v_def := replace(v_def, p_viejos[i], p_nuevos[i]);
    v_cambio := true;
  end loop;
  if not v_cambio then
    return;
  end if;
  if not p_cambia_lo_que_devuelve then
    execute v_def;
    return;
  end if;
  v_acl := (select p.proacl from pg_proc p where p.oid = p_firma::regprocedure);
  v_comentario := obj_description(p_firma::regprocedure, 'pg_proc');
  execute format('drop function %s', p_firma::regprocedure);
  execute v_def;
  if v_acl is not null then
    -- Los mismos permisos de antes, ni uno más: el `create` le da EXECUTE a PUBLIC (y Supabase, a anon y authenticated).
    execute format('revoke all on function %s from public', p_firma::regprocedure);
    for r in select ro.rolname from pg_roles ro where ro.rolname in ('anon', 'authenticated', 'service_role', 'tienda_web') loop
      execute format('revoke all on function %s from %I', p_firma::regprocedure, r.rolname);
    end loop;
    for r in select a.grantee from aclexplode(v_acl) a where a.privilege_type = 'EXECUTE' loop
      if r.grantee = 0 then
        execute format('grant execute on function %s to public', p_firma::regprocedure);
      else
        execute format('grant execute on function %s to %I', p_firma::regprocedure, (select ro.rolname from pg_roles ro where ro.oid = r.grantee));
      end if;
    end loop;
  end if;
  if v_comentario is not null then
    execute format('comment on function %s is %L', p_firma::regprocedure, v_comentario);
  end if;
end;
$f$;

-- ----------------------------------------------------------------------------
-- 1. El extra del pedido y su constancia
-- ----------------------------------------------------------------------------
alter table retail.pedidos_web add column if not exists prorroga interval not null default interval '0';
alter table retail.pedidos_web add column if not exists prorroga_estado text;

comment on column retail.pedidos_web.prorroga is
  'ADR-0724: tiempo extra que la tienda le dio al reloj de la etapa `prorroga_estado` («Dar más tiempo» o «Volver a abrir»). Solo cuenta mientras el pedido sigue en esa etapa (fn_pedido_web_extra). Su historia está en pedido_web_prorrogas.';
comment on column retail.pedidos_web.prorroga_estado is
  'ADR-0724: la etapa a la que se le dio el extra (por_confirmar, confirmado o pagado); null si nunca se le dio.';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pedidos_web_prorroga_coherente' and conrelid = 'retail.pedidos_web'::regclass) then
    alter table retail.pedidos_web add constraint pedidos_web_prorroga_coherente check (
      prorroga >= interval '0'
      and (prorroga = interval '0') = (prorroga_estado is null)
      and (prorroga_estado is null or prorroga_estado in ('por_confirmar', 'confirmado', 'pagado')));
  end if;
end $$;

create table if not exists retail.pedido_web_prorrogas (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references retail.pedidos_web (id),
  -- aplazar: «Dar más tiempo» a un reloj que corre · reabrir: un pedido vencido vuelve a «por confirmar».
  que text not null,
  etapa text not null,
  horas integer,
  vencia_en timestamptz,
  vence_en timestamptz not null,
  -- Reabrir borra el cierre de la fila del pedido: aquí queda cuándo se había cerrado (null si se leía vencido sin haberse cerrado).
  cerrado_en_antes timestamptz,
  persona_id uuid not null,
  creado_en timestamptz not null default now(),
  constraint pedido_web_prorrogas_que check (que in ('aplazar', 'reabrir')),
  constraint pedido_web_prorrogas_etapa check (etapa in ('por_confirmar', 'confirmado', 'pagado')),
  constraint pedido_web_prorrogas_coherente check (
    (que = 'aplazar' and horas between 1 and 168 and vencia_en is not null and cerrado_en_antes is null and vence_en > vencia_en)
    or (que = 'reabrir' and etapa = 'por_confirmar' and horas is null))
);

create index if not exists pedido_web_prorrogas_pedido on retail.pedido_web_prorrogas (pedido_id, creado_en);

comment on table retail.pedido_web_prorrogas is
  'ADR-0724: cada «Dar más tiempo» y cada «Volver a abrir» de un pedido web: qué etapa, cuánto, hasta cuándo vencía y hasta cuándo vence, quién y cuándo. No se cambia ni se borra; pedidos_web.prorroga es su resumen.';

alter table retail.pedido_web_prorrogas enable row level security;
revoke all on table retail.pedido_web_prorrogas from public;
do $$
declare
  r record;
begin
  for r in select ro.rolname from pg_roles ro where ro.rolname in ('anon', 'authenticated', 'tienda_web') loop
    execute format('revoke all on table retail.pedido_web_prorrogas from %I', r.rolname);
  end loop;
end $$;

create or replace function retail.fn_pedido_web_prorrogas_solo_agregar()
returns trigger
language plpgsql
set search_path = retail, public, extensions
as $$
begin
  raise exception 'Lo que se le dio de tiempo a un pedido web queda anotado: no se cambia ni se borra.'
    using errcode = '23514', hint = 'pedido_web_no_se_borra';
end;
$$;

create or replace trigger pedido_web_prorrogas_sin_cambiar
  before update or delete on retail.pedido_web_prorrogas
  for each row execute function retail.fn_pedido_web_prorrogas_solo_agregar();
create or replace trigger pedido_web_prorrogas_sin_vaciar
  before truncate on retail.pedido_web_prorrogas
  for each statement execute function retail.fn_pedido_web_prorrogas_solo_agregar();

-- ----------------------------------------------------------------------------
-- 2. Las piezas chicas
-- ----------------------------------------------------------------------------

-- El extra que cuenta para el reloj de `p_etapa`: el del pedido si se dio en esa etapa; si no, nada. Sin tabla ni permisos: se
-- funde en cada consulta.
create or replace function retail.fn_pedido_web_extra(p_etapa text, p_prorroga interval, p_prorroga_estado text)
returns interval
language sql
immutable
parallel safe
set search_path = retail, public, extensions
as $$
  select case when p_prorroga_estado = p_etapa then p_prorroga else interval '0' end;
$$;

-- ¿Se está reabriendo este pedido en esta transacción? (la fila de la constancia nace con el `now()` de la transacción).
create or replace function retail.fn_pedido_web_reabriendo(p_pedido_id uuid)
returns boolean
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select exists (select 1 from retail.pedido_web_prorrogas x
                  where x.pedido_id = p_pedido_id and x.que = 'reabrir' and x.creado_en = now());
$$;

-- Por qué NO se puede reabrir un pedido (null: sí se puede). `p_estado_hoy` es el estado que lee el ERP (un «por confirmar»
-- pasado su plazo ya se lee vencido aunque el cierre programado no haya pasado todavía).
create or replace function retail.fn_pedido_web_por_que_no_reabrir(p retail.pedidos_web, p_estado_hoy text)
returns text
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select case
           when p_estado_hoy is distinct from 'vencido' then 'no_vencido'
           -- Al vencer, su cupón del club volvió al cliente: con el descuento puesto, se cobraría dos veces.
           when p.cupon_id is not null and p.cupon_liberado_motivo = 'pedido_vencido' then 'cupon'
           when p.cerrado_en is not null and p.cerrado_en < now() - interval '7 days' then 'viejo'
         end;
$$;

-- La historia de su tiempo extra, para la hoja del pedido.
create or replace function retail.fn_pedido_web_prorrogas_de(p_pedido_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'que', x.que, 'etapa', x.etapa, 'horas', x.horas, 'vencia_en', x.vencia_en, 'vence_en', x.vence_en,
           'cerrado_en_antes', x.cerrado_en_antes, 'persona', pe.nombres, 'creado_en', x.creado_en)
         order by x.creado_en), '[]'::jsonb)
    from retail.pedido_web_prorrogas x
    left join public.personas pe on pe.id = x.persona_id
   where x.pedido_id = p_pedido_id;
$$;

do $$
declare
  r record;
  f text;
begin
  -- Todas son piezas internas: solo las usan funciones `security definer` (que corren como su dueño). Nadie de afuera las ejecuta.
  foreach f in array array[
    'retail.fn_pedido_web_extra(text, interval, text)',
    'retail.fn_pedido_web_reabriendo(uuid)',
    'retail.fn_pedido_web_por_que_no_reabrir(retail.pedidos_web, text)',
    'retail.fn_pedido_web_prorrogas_de(uuid)',
    'retail.fn_pedido_web_prorrogas_solo_agregar()'] loop
    execute format('revoke all on function %s from public', f);
    for r in select ro.rolname from pg_roles ro where ro.rolname in ('anon', 'authenticated', 'tienda_web') loop
      execute format('revoke all on function %s from %I', f, r.rolname);
    end loop;
  end loop;
end $$;

-- El candado del extra: solo cambia con su fila en la constancia, en la misma transacción y de la misma etapa, y dentro de una
-- etapa nunca baja (dar más tiempo no se deshace quitándolo).
create or replace function retail.fn_pedido_web_prorroga_reglas()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
begin
  if (new.prorroga, new.prorroga_estado) is not distinct from (old.prorroga, old.prorroga_estado) then
    return new;
  end if;
  if new.prorroga_estado is null
     or not exists (select 1 from retail.pedido_web_prorrogas x
                     where x.pedido_id = new.id and x.etapa = new.prorroga_estado and x.creado_en = now()) then
    raise exception 'El tiempo extra de un pedido web se da con «Dar más tiempo» o «Volver a abrir», y queda anotado.'
      using errcode = '23514', hint = 'pedido_web_inmutable';
  end if;
  if new.prorroga_estado = old.prorroga_estado and new.prorroga < old.prorroga then
    raise exception 'El tiempo extra de un pedido web no se acorta.' using errcode = '23514', hint = 'pedido_web_inmutable';
  end if;
  return new;
end;
$$;

create or replace trigger pedidos_web_prorroga
  before update of prorroga, prorroga_estado on retail.pedidos_web
  for each row execute function retail.fn_pedido_web_prorroga_reglas();

do $$
declare
  r record;
begin
  revoke all on function retail.fn_pedido_web_prorroga_reglas() from public;
  for r in select ro.rolname from pg_roles ro where ro.rolname in ('anon', 'authenticated', 'tienda_web') loop
    execute format('revoke all on function retail.fn_pedido_web_prorroga_reglas() from %I', r.rolname);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 3. El candado del pedido: «vencido → por confirmar» solo al reabrirlo
-- ----------------------------------------------------------------------------
select pg_temp.reescribir_con_anclas(
  'retail.fn_pedido_web_reglas()',
  array[
    $v$or (old.estado = 'pagado' and new.estado in ('entregado', 'anulado'))) then$v$,
    $v$and (new.cerrado_en, new.cerrado_por, new.cierre_motivo) is distinct from (old.cerrado_en, old.cerrado_por, old.cierre_motivo)) then$v$
  ],
  array[
    $n$or (old.estado = 'pagado' and new.estado in ('entregado', 'anulado'))
    -- ADR-0724: un pedido que venció solo vuelve a «por confirmar» únicamente con su reapertura anotada (reabrir_pedido_web).
    or (old.estado = 'vencido' and new.estado = 'por_confirmar' and retail.fn_pedido_web_reabriendo(new.id))) then$n$,
    $n$and (new.cerrado_en, new.cerrado_por, new.cierre_motivo) is distinct from (old.cerrado_en, old.cerrado_por, old.cierre_motivo)
         -- ADR-0724: al reabrirlo, su cierre se borra de aquí (queda en pedido_web_prorrogas.cerrado_en_antes).
         and not (old.estado = 'vencido' and new.estado = 'por_confirmar'
                  and new.cerrado_en is null and new.cerrado_por is null and new.cierre_motivo is null
                  and retail.fn_pedido_web_reabriendo(new.id))) then$n$
  ]);

-- ----------------------------------------------------------------------------
-- 4. Todo reloj del pedido suma el extra de su etapa
-- ----------------------------------------------------------------------------

-- La lectura de cada pedido hoy: los tres relojes con su extra, y `pagar_hasta` (nuevo): hasta cuándo puede pagar sin que avise
-- (y, sin ningún pago, sin que se anule solo). La misma cuenta que `sin_pagar`, para que la pantalla no la repita.
select pg_temp.reescribir_con_anclas(
  'retail.fn_pedidos_web_estado_hoy(integer, integer, integer, uuid, uuid, uuid)',
  array[
    $v$recoger_hasta timestamp with time zone, sin_recoger boolean)$v$,
    $v$case when w.estado = 'por_confirmar' and now() >= w.creado_en + make_interval(hours => p_horas_para_confirmar)$v$,
    $v$case when w.estado = 'por_confirmar' then w.creado_en + make_interval(hours => p_horas_para_confirmar) end,$v$,
    $v$else w.confirmado_en end + make_interval(hours => p_horas_aviso_sin_pagar),$v$,
    $v$then greatest(w.pagado_en, x.ultima_reserva) + make_interval(days => p_dias_aviso_sin_recoger) end,$v$,
    $v$and now() > greatest(w.pagado_en, x.ultima_reserva) + make_interval(days => p_dias_aviso_sin_recoger)$v$,
    $v$    from retail.pedidos_web w
    cross join lateral ($v$
  ],
  array[
    $n$recoger_hasta timestamp with time zone, sin_recoger boolean, pagar_hasta timestamp with time zone)$n$,
    $n$case when w.estado = 'por_confirmar' and now() >= w.creado_en + make_interval(hours => p_horas_para_confirmar) + retail.fn_pedido_web_extra('por_confirmar', w.prorroga, w.prorroga_estado)$n$,
    $n$case when w.estado = 'por_confirmar' then w.creado_en + make_interval(hours => p_horas_para_confirmar) + retail.fn_pedido_web_extra('por_confirmar', w.prorroga, w.prorroga_estado) end,$n$,
    $n$else w.confirmado_en end + make_interval(hours => p_horas_aviso_sin_pagar) + retail.fn_pedido_web_extra('confirmado', w.prorroga, w.prorroga_estado),$n$,
    $n$then greatest(w.pagado_en, x.ultima_reserva) + make_interval(days => p_dias_aviso_sin_recoger) + retail.fn_pedido_web_extra('pagado', w.prorroga, w.prorroga_estado) end,$n$,
    $n$and now() > greatest(w.pagado_en, x.ultima_reserva) + make_interval(days => p_dias_aviso_sin_recoger) + retail.fn_pedido_web_extra('pagado', w.prorroga, w.prorroga_estado)$n$,
    $n$         -- ADR-0724: hasta cuándo puede pagar (la misma cuenta que `sin_pagar`); null si espera una prenda con su adelanto pagado.
         , case when w.estado = 'confirmado' and not (x.espera > 0 and w.pagado > 0)
                then case when w.pagado > 0 then greatest(w.confirmado_en, coalesce(x.llego_lo_esperado, w.confirmado_en))
                          else w.confirmado_en end + make_interval(hours => p_horas_aviso_sin_pagar)
                     + retail.fn_pedido_web_extra('confirmado', w.prorroga, w.prorroga_estado) end
    from retail.pedidos_web w
    cross join lateral ($n$
  ],
  true);

select pg_temp.reescribir_con_anclas(
  'retail.fn_pedidos_web_sede(uuid, integer, integer, integer, integer)',
  array[
    $v$recoger_hasta timestamp with time zone, sin_recoger boolean)$v$,
    $v$h.sin_pagar, h.listo_para_recoger, h.recoger_hasta, h.sin_recoger$v$
  ],
  array[
    $n$recoger_hasta timestamp with time zone, sin_recoger boolean, pagar_hasta timestamp with time zone)$n$,
    $n$h.sin_pagar, h.listo_para_recoger, h.recoger_hasta, h.sin_recoger, h.pagar_hasta$n$
  ],
  true);

-- El cierre programado: lo no confirmado se cierra pasado su plazo CON su extra.
select pg_temp.reescribir_con_anclas(
  'retail.fn_cerrar_pedidos_web_vencidos(integer)',
  array[$v$w.creado_en + make_interval(hours => p_horas_para_confirmar) <= now()$v$],
  array[$n$w.creado_en + make_interval(hours => p_horas_para_confirmar) + retail.fn_pedido_web_extra('por_confirmar', w.prorroga, w.prorroga_estado) <= now()$n$]);

-- La anulación de lo que nadie pagó: pasado su plazo CON su extra.
select pg_temp.reescribir_con_anclas(
  'retail.fn_anular_pedidos_web_sin_pagar(integer)',
  array[$v$w.confirmado_en + make_interval(hours => p_horas_sin_pagar) <= now()$v$],
  array[$n$w.confirmado_en + make_interval(hours => p_horas_sin_pagar) + retail.fn_pedido_web_extra('confirmado', w.prorroga, w.prorroga_estado) <= now()$n$]);

-- Confirmar y no confirmar: rechazan lo vencido con la misma cuenta.
select pg_temp.reescribir_con_anclas(
  'retail.confirmar_pedido_web(uuid, jsonb, integer)',
  array[$v$now() >= p.creado_en + make_interval(hours => p_horas_para_confirmar)$v$],
  array[$n$now() >= p.creado_en + make_interval(hours => p_horas_para_confirmar) + retail.fn_pedido_web_extra('por_confirmar', p.prorroga, p.prorroga_estado)$n$]);

select pg_temp.reescribir_con_anclas(
  'retail.no_confirmar_pedido_web(uuid, text, integer)',
  array[$v$now() >= p.creado_en + make_interval(hours => p_horas_para_confirmar)$v$],
  array[$n$now() >= p.creado_en + make_interval(hours => p_horas_para_confirmar) + retail.fn_pedido_web_extra('por_confirmar', p.prorroga, p.prorroga_estado)$n$]);

-- El detalle del pedido: quién separó antes la misma prenda (con su extra), `pagar_hasta`, la historia del extra y si se reabre.
select pg_temp.reescribir_con_anclas(
  'retail.fn_pedido_web(uuid, integer, integer, integer)',
  array[
    $v$now() < w2.creado_en + make_interval(hours => p_horas_para_confirmar)$v$,
    $v$'sin_recoger', h.sin_recoger,$v$
  ],
  array[
    $n$now() < w2.creado_en + make_interval(hours => p_horas_para_confirmar) + retail.fn_pedido_web_extra('por_confirmar', w2.prorroga, w2.prorroga_estado)$n$,
    $n$'sin_recoger', h.sin_recoger,
    -- ADR-0724: hasta cuándo paga, lo que se le dio de tiempo y por qué no se reabre (null: se puede).
    'pagar_hasta', h.pagar_hasta, 'prorrogas', retail.fn_pedido_web_prorrogas_de(p.id),
    'no_se_reabre', retail.fn_pedido_web_por_que_no_reabrir(p, h.estado),$n$
  ]);

-- Lo que la tienda cuenta como «por confirmar» todavía vigente.
select pg_temp.reescribir_con_anclas(
  'retail.fn_pedidos_web_por_confirmar(uuid)',
  array[$v$w.creado_en + make_interval(hours => (select x.horas_para_confirmar from retail.fn_pedido_web_plazos() x))$v$],
  array[$n$w.creado_en + make_interval(hours => (select x.horas_para_confirmar from retail.fn_pedido_web_plazos() x)) + retail.fn_pedido_web_extra('por_confirmar', w.prorroga, w.prorroga_estado)$n$]);

select pg_temp.reescribir_con_anclas(
  'retail.tienda_separadas_por_otros(uuid, uuid, uuid)',
  array[$v$now() < w.creado_en + make_interval(hours => v_horas)$v$],
  array[$n$now() < w.creado_en + make_interval(hours => v_horas) + retail.fn_pedido_web_extra('por_confirmar', w.prorroga, w.prorroga_estado)$n$]);

select pg_temp.reescribir_con_anclas(
  'retail.fn_clienta_tienda_online(uuid)',
  array[$v$w.creado_en + make_interval(hours => (select z.horas_para_confirmar from retail.fn_pedido_web_plazos() z))$v$],
  array[$n$w.creado_en + make_interval(hours => (select z.horas_para_confirmar from retail.fn_pedido_web_plazos() z)) + retail.fn_pedido_web_extra('por_confirmar', w.prorroga, w.prorroga_estado)$n$]);

select pg_temp.reescribir_con_anclas(
  'retail.fn_cuenta_web_lo_que_frena(uuid)',
  array[$v$w.creado_en + make_interval(hours => (select z.horas_para_confirmar from retail.fn_pedido_web_plazos() z))$v$],
  array[$n$w.creado_en + make_interval(hours => (select z.horas_para_confirmar from retail.fn_pedido_web_plazos() z)) + retail.fn_pedido_web_extra('por_confirmar', w.prorroga, w.prorroga_estado)$n$]);

-- ----------------------------------------------------------------------------
-- 5. «Dar más tiempo»
-- ----------------------------------------------------------------------------
create or replace function retail.aplazar_pedido_web(p_pedido_id uuid, p_horas integer)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  p retail.pedidos_web%rowtype;
  h record;
  z record;
  v_persona uuid;
  v_etapa text;
  v_vencia timestamptz;
  v_vence timestamptz;
begin
  select * into p from retail.pedidos_web w where w.id = p_pedido_id for update;
  if not found then
    raise exception 'Ese pedido web no existe.' using errcode = '22023', hint = 'pedido_web_no_existe';
  end if;
  perform retail.fn_pedido_web_exigir(p.ubicacion_id);
  if p_horas is null or p_horas not between 1 and 168 then
    raise exception 'El tiempo extra va de 1 hora a 7 días.' using errcode = '22023', hint = 'pedido_web_horas';
  end if;
  for z in select * from retail.fn_pedido_web_plazos() loop
    exit;
  end loop;
  for h in select * from retail.fn_pedidos_web_estado_hoy(z.horas_para_confirmar, z.horas_aviso_sin_pagar, z.dias_aviso_sin_recoger,
                                                          p.id, null, null) loop
    exit;
  end loop;

  if p.estado = 'por_confirmar' then
    if h.estado = 'vencido' then
      raise exception 'El pedido web % ya pasó su plazo: vuelve a abrirlo.', p.codigo using errcode = 'P0001', hint = 'pedido_web_ya_vencio';
    end if;
    v_etapa := 'por_confirmar';
    v_vencia := h.vence_en;
  elsif p.estado = 'confirmado' then
    if h.pagar_hasta is null then
      raise exception 'El pedido web % espera una prenda y ya dejó su adelanto: no tiene plazo para pagar.', p.codigo
        using errcode = 'P0001', hint = 'pedido_web_sin_plazo';
    end if;
    v_etapa := 'confirmado';
    v_vencia := h.pagar_hasta;
  elsif p.estado = 'pagado' then
    if h.recoger_hasta is null then
      raise exception 'El pedido web % todavía no está listo para recoger: su plazo empieza cuando llegue todo.', p.codigo
        using errcode = 'P0001', hint = 'pedido_web_sin_plazo';
    end if;
    v_etapa := 'pagado';
    v_vencia := h.recoger_hasta;
  else
    raise exception '%', retail.fn_pedido_web_no_admite(p, 'darle más tiempo') using errcode = 'P0001', hint = 'pedido_web_estado';
  end if;

  v_persona := retail.fn_pedido_web_actor();
  -- Desde que vence; si el aviso ya pasó (sin pagar desde ayer), desde ahora: «un día más» es un día que el cliente sí tiene.
  v_vence := greatest(v_vencia, now()) + make_interval(hours => p_horas);
  insert into retail.pedido_web_prorrogas (pedido_id, que, etapa, horas, vencia_en, vence_en, persona_id)
  values (p.id, 'aplazar', v_etapa, p_horas, v_vencia, v_vence, v_persona);
  update retail.pedidos_web w
     set prorroga = retail.fn_pedido_web_extra(v_etapa, p.prorroga, p.prorroga_estado) + (v_vence - v_vencia),
         prorroga_estado = v_etapa
   where w.id = p.id;
  return retail.fn_pedido_web_resumen(p.id) || jsonb_build_object('etapa', v_etapa, 'vencia_en', v_vencia, 'vence_en', v_vence);
end;
$$;

comment on function retail.aplazar_pedido_web(uuid, integer) is
  'ADR-0724: «Dar más tiempo»: 1 a 168 horas más al reloj que corre (por confirmar vigente, confirmado con plazo para pagar, pagado listo para recoger), desde que vence o desde ahora si ya pasó. Queda en pedido_web_prorrogas, firmado por el Responsable.';

-- ----------------------------------------------------------------------------
-- 6. «Volver a abrir» un pedido que venció solo
-- ----------------------------------------------------------------------------
create or replace function retail.reabrir_pedido_web(p_pedido_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  p retail.pedidos_web%rowtype;
  h record;
  z record;
  v_persona uuid;
  v_no text;
  v_vencia timestamptz;
  v_vence timestamptz;
begin
  select * into p from retail.pedidos_web w where w.id = p_pedido_id for update;
  if not found then
    raise exception 'Ese pedido web no existe.' using errcode = '22023', hint = 'pedido_web_no_existe';
  end if;
  perform retail.fn_pedido_web_exigir(p.ubicacion_id);
  for z in select * from retail.fn_pedido_web_plazos() loop
    exit;
  end loop;
  for h in select * from retail.fn_pedidos_web_estado_hoy(z.horas_para_confirmar, z.horas_aviso_sin_pagar, z.dias_aviso_sin_recoger,
                                                          p.id, null, null) loop
    exit;
  end loop;

  v_no := retail.fn_pedido_web_por_que_no_reabrir(p, h.estado);
  if v_no = 'no_vencido' then
    raise exception 'El pedido web % no venció solo: solo se vuelve a abrir un pedido que nadie confirmó a tiempo.', p.codigo
      using errcode = 'P0001', hint = 'pedido_web_estado';
  elsif v_no = 'cupon' then
    raise exception 'El pedido web % usaba un cupón del club que volvió al cliente al vencer: que separe de nuevo.', p.codigo
      using errcode = 'P0001', hint = 'pedido_web_reabrir_cupon';
  elsif v_no = 'viejo' then
    raise exception 'El pedido web % venció hace más de 7 días: sus precios pueden no ser los de hoy. Que separe de nuevo.', p.codigo
      using errcode = 'P0001', hint = 'pedido_web_reabrir_viejo';
  elsif v_no is not null then
    raise exception 'El pedido web % no se puede volver a abrir.', p.codigo using errcode = 'P0001', hint = 'pedido_web_estado';
  end if;

  v_persona := retail.fn_pedido_web_actor();
  -- El plazo entero desde ahora: el extra es lo que hace falta sumarle al reloj de siempre (creado + horas) para llegar a él.
  v_vencia := p.creado_en + make_interval(hours => z.horas_para_confirmar)
              + retail.fn_pedido_web_extra('por_confirmar', p.prorroga, p.prorroga_estado);
  v_vence := now() + make_interval(hours => z.horas_para_confirmar);
  insert into retail.pedido_web_prorrogas (pedido_id, que, etapa, vencia_en, vence_en, cerrado_en_antes, persona_id)
  values (p.id, 'reabrir', 'por_confirmar', v_vencia, v_vence, p.cerrado_en, v_persona);
  update retail.pedidos_web w
     set estado = 'por_confirmar', cerrado_en = null, cerrado_por = null, cierre_motivo = null,
         prorroga = v_vence - (p.creado_en + make_interval(hours => z.horas_para_confirmar)),
         prorroga_estado = 'por_confirmar'
   where w.id = p.id;
  return retail.fn_pedido_web_resumen(p.id) || jsonb_build_object('etapa', 'por_confirmar', 'vencia_en', v_vencia, 'vence_en', v_vence);
end;
$$;

comment on function retail.reabrir_pedido_web(uuid) is
  'ADR-0724: «Volver a abrir»: un pedido que venció solo (nadie lo confirmó a tiempo) vuelve a «por confirmar» con el plazo entero desde ahora, sus mismas prendas y precios. No: anulados, con su cupón ya devuelto, o vencidos hace más de 7 días. Queda en pedido_web_prorrogas.';

do $$
declare
  r record;
  f text;
begin
  foreach f in array array['retail.aplazar_pedido_web(uuid, integer)', 'retail.reabrir_pedido_web(uuid)'] loop
    execute format('revoke all on function %s from public', f);
    for r in select ro.rolname from pg_roles ro where ro.rolname in ('anon', 'tienda_web') loop
      execute format('revoke all on function %s from %I', f, r.rolname);
    end loop;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then
      execute format('grant execute on function %s to authenticated', f);
    end if;
  end loop;
end $$;
