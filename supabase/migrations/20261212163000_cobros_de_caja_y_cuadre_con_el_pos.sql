-- ============================================================================
-- 20261212163000_cobros_de_caja_y_cuadre_con_el_pos.sql — CAYLA V2 · ADR-0740
-- Caja: cada cobro del turno por medio de pago, y el total del POS anotado al cerrar. ESPERA EL OK DE FELIPE antes de producción.
--
-- EL PROBLEMA PRIMERO. Al cerrar, la pantalla solo dice cuánto efectivo debería haber. Lo cobrado por QR (Izipay) y con tarjeta (Vendemás)
-- se compara con el papel que imprime la máquina, y el ERP no tenía esa lista: un cobro anotado con el medio equivocado no se encontraba.
--
-- QUÉ HACE
--   · `fn_cobros_de_caja(caja)`: los cobros de UNA caja, del primero al último, con su medio, su máquina, sus prendas y su documento. Salen de
--     las mismas tres fuentes que `fn_pos_pagos_por_depositar`: ventas, adelantos de apartados y diferencias de cambios que pagó el cliente.
--     Trae también las ventas anuladas, marcadas: una anulada en el ERP y no en el POS es justo un descuadre.
--   · `caja_cuadres_pos` + `anotar_cuadre_pos(...)`: lo que dio la máquina, junto a lo que sumaba el ERP en ese momento. Solo agrega filas;
--     la vigente de cada máquina y medio es la última. Es opcional y NO toca `cerrar_caja`: el efectivo se cierra igual que siempre.
--
-- LO QUE NO ENTRA: `anticipo` (se cobró el día que se separó) y `redondeo` (no es plata cobrada).
-- Se usa la misma puerta que `fn_resumen_caja` para leer y la de `cerrar_caja` para anotar.
--
-- CÓMO SE PEGA EN PRODUCCIÓN (con el OK de Felipe). UNA parte, idempotente: una tabla nueva, sin políticas (se lee solo por la función) ni
-- `alter` de tablas en uso. Después: `pnpm datos:generar:produccion` y `pnpm datos:comparar`.
-- ============================================================================

set lock_timeout = '3s';
set search_path = retail, public, extensions;

create table if not exists retail.caja_cuadres_pos (
  id uuid primary key default gen_random_uuid(),
  caja_id uuid not null references retail.cajas (id),
  maquina_id uuid not null references retail.pos_maquinas (id),
  metodo text not null check (metodo in ('tarjeta', 'qr')),
  monto_pos numeric(12,2) not null,
  monto_sistema numeric(12,2) not null,
  registrado_por uuid references public.personas (id),
  creado_en timestamptz not null default clock_timestamp(),
  constraint caja_cuadres_pos_montos check (monto_pos >= 0 and monto_pos < 'Infinity'::numeric and abs(monto_sistema) < 'Infinity'::numeric)
);

comment on table retail.caja_cuadres_pos is
  'ADR-0740: el total que dio el POS (Izipay, Vendemás) para una caja y lo que sumaba el ERP en ese momento. Solo agrega filas; vale la última de cada máquina y medio.';

create index if not exists caja_cuadres_pos_caja_idx on retail.caja_cuadres_pos (caja_id, maquina_id, metodo, creado_en desc);

alter table retail.caja_cuadres_pos enable row level security;
revoke all on table retail.caja_cuadres_pos from public, anon, authenticated;

-- Los cobros de una caja, sin candado: la usan las dos funciones de abajo, que sí lo ponen.
create or replace function retail.fn_cobros_de_caja_base(p_caja_id uuid)
returns table (
  origen text,
  origen_id uuid,
  pago_id uuid,
  hora timestamptz,
  metodo text,
  monto numeric,
  maquina_id uuid,
  maquina text,
  prendas integer,
  documento text,
  anulada boolean
)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  with caja as (
    select c.id, c.ubicacion_id, c.abierta_en, c.cerrada_en from retail.cajas c where c.id = p_caja_id
  ),
  base as (
    select 'venta'::text as origen, v.id as origen_id, vp.id as pago_id, v.created_at as hora, vp.metodo, vp.monto::numeric as monto, vp.cuenta_dinero_id,
           (select coalesce(sum(vi.cantidad), 0)::integer from retail.venta_items vi where vi.venta_id = v.id) as prendas,
           coalesce(cmp.texto, v.boleta_alegra_numero) as documento,
           v.estado = 'anulada' as anulada
      from caja k
      join retail.ventas v on v.caja_id = k.id
      join retail.venta_pagos vp on vp.venta_id = v.id and vp.metodo not in ('anticipo', 'redondeo')
      left join lateral (
        -- El comprobante de la venta: el vigente y, entre iguales, el más nuevo (la regla de `fn_ventas_del_dia`).
        select c.serie || '-' || lpad(c.numero::text, 6, '0') as texto
          from retail.comprobantes c
         where c.venta_id = v.id
         order by (c.estado in ('anulado', 'no_emitido')), c.created_at desc, c.id
         limit 1
      ) cmp on true
    union all
    -- El adelanto de un apartado: en efectivo dice su caja (el movimiento del cajón); con otro medio, la de su tienda a esa hora.
    select 'apartado', s.id, sp.id, sp.created_at, sp.metodo, sp.monto::numeric, sp.cuenta_dinero_id,
           (select coalesce(sum(si.cantidad), 0)::integer from retail.separacion_items si where si.separacion_id = s.id),
           s.codigo, false
      from caja k
      join retail.separaciones s on s.ubicacion_id = k.ubicacion_id
      join retail.separacion_pagos sp on sp.separacion_id = s.id
      left join retail.caja_movimientos cm on cm.id = sp.caja_movimiento_id
     where case when cm.id is not null then cm.caja_id = k.id
                else sp.created_at >= k.abierta_en and sp.created_at < coalesce(k.cerrada_en, 'infinity'::timestamptz) end
    union all
    -- La diferencia de un cambio, solo cuando la paga el cliente. Sin caja anotada (no fue en efectivo), la de su tienda a esa hora.
    select 'cambio', cb.id, cb.id, cb.created_at, cb.metodo_pago_diferencia, cb.diferencia::numeric, cb.cuenta_dinero_id,
           cb.cantidad, null, false
      from caja k
      join retail.cambios cb on cb.ubicacion_id = k.ubicacion_id and cb.diferencia > 0
     where case when cb.caja_id is not null then cb.caja_id = k.id
                else cb.created_at >= k.abierta_en and cb.created_at < coalesce(k.cerrada_en, 'infinity'::timestamptz) end
  )
  select b.origen, b.origen_id, b.pago_id, b.hora, b.metodo, b.monto, m.id, m.nombre, b.prendas, b.documento, b.anulada
    from base b
    cross join caja k
    left join retail.pos_maquinas m
      on b.metodo in ('tarjeta', 'qr')
     and m.cuenta_id = coalesce(b.cuenta_dinero_id, retail.fn_cuenta_de_cobro(k.ubicacion_id, b.metodo, (b.hora at time zone 'America/Lima')::date))
   order by b.hora, b.pago_id;
$$;

comment on function retail.fn_cobros_de_caja_base(uuid) is
  'ADR-0740: cada cobro de una caja (ventas, adelantos de apartados y diferencias de cambios), sin candado. Uso interno de fn_cobros_de_caja y anotar_cuadre_pos.';
revoke all on function retail.fn_cobros_de_caja_base(uuid) from public, anon, authenticated;

create or replace function retail.fn_cobros_de_caja(p_caja_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_caja retail.cajas;
  v_sede text;
begin
  select c.* into v_caja from retail.cajas c where c.id = p_caja_id;
  -- La regla de `cajas_select` y de `fn_resumen_caja`: el líder todas, cada quien la de su sede.
  if not found or not coalesce(retail.fn_es_lider() or v_caja.ubicacion_id = retail.fn_ubicacion_actual_persona(), false) then
    raise exception 'No tienes permiso sobre esa caja' using errcode = '42501';
  end if;
  select u.nombre into v_sede from retail.ubicaciones u where u.id = v_caja.ubicacion_id;

  return jsonb_build_object(
    'sede', v_sede,
    'abierta_en', v_caja.abierta_en,
    'cerrada_en', v_caja.cerrada_en,
    'cobros', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'origen', x.origen, 'origen_id', x.origen_id, 'pago_id', x.pago_id, 'hora', x.hora, 'metodo', x.metodo, 'monto', x.monto,
               'maquina_id', x.maquina_id, 'maquina', x.maquina, 'prendas', x.prendas, 'documento', x.documento, 'anulada', x.anulada
             ) order by x.hora, x.pago_id), '[]'::jsonb)
        from retail.fn_cobros_de_caja_base(p_caja_id) x
    ),
    -- Las máquinas que esta tienda usa para cada medio, aunque no tengan ni un cobro: si el POS cobró y aquí no hay nada, ahí está el descuadre.
    'maquinas', (
      select coalesce(jsonb_agg(jsonb_build_object('maquina_id', m.id, 'maquina', m.nombre, 'metodo', ms.medio) order by ms.medio, m.orden, m.nombre), '[]'::jsonb)
        from retail.pos_maquinas m
        join retail.pos_maquinas_sedes ms on ms.maquina_id = m.id
       where m.archivada_en is null and ms.ubicacion_id = v_caja.ubicacion_id
         and m.cuenta_id = retail.fn_cuenta_de_cobro(v_caja.ubicacion_id, ms.medio, (v_caja.abierta_en at time zone 'America/Lima')::date)
    ),
    'cuadres', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'maquina_id', q.maquina_id, 'maquina', q.nombre, 'metodo', q.metodo, 'monto_pos', q.monto_pos, 'monto_sistema', q.monto_sistema, 'creado_en', q.creado_en
             ) order by q.nombre, q.metodo), '[]'::jsonb)
        from (
          select distinct on (p.maquina_id, p.metodo) p.maquina_id, m.nombre, p.metodo, p.monto_pos, p.monto_sistema, p.creado_en
            from retail.caja_cuadres_pos p join retail.pos_maquinas m on m.id = p.maquina_id
           where p.caja_id = p_caja_id
           order by p.maquina_id, p.metodo, p.creado_en desc, p.id
        ) q
    )
  );
end;
$$;

comment on function retail.fn_cobros_de_caja(uuid) is
  'ADR-0740: los cobros de una caja por medio de pago y máquina, para comparar con el papel del POS, y el último total del POS anotado.';
revoke all on function retail.fn_cobros_de_caja(uuid) from public, anon;
grant execute on function retail.fn_cobros_de_caja(uuid) to authenticated, service_role;

create or replace function retail.anotar_cuadre_pos(p_caja_id uuid, p_cuadres jsonb)
returns integer
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_caja retail.cajas;
  v_persona uuid;
  v_fila jsonb;
  v_maquina uuid;
  v_metodo text;
  v_monto numeric;
  v_sistema numeric;
  v_antes numeric;
  v_antes_sistema numeric;
  v_anotados integer := 0;
begin
  if not retail.fn_puede_gestionar_caja() then
    raise exception 'Solo quien puede cerrar la caja anota el total del POS' using errcode = '42501';
  end if;
  if p_cuadres is null or jsonb_typeof(p_cuadres) <> 'array' or jsonb_array_length(p_cuadres) not between 1 and 10 then
    raise exception 'Falta el total del POS' using errcode = 'P0001', hint = 'cuadre_pos_vacio';
  end if;
  -- Un doble toque espera al primero y después no encuentra nada nuevo que anotar. `no key`: no frena las ventas, que solo miran la llave de la caja.
  select c.* into v_caja from retail.cajas c where c.id = p_caja_id for no key update;
  if not found then
    raise exception 'La caja % no existe', p_caja_id;
  end if;
  if not retail.fn_puede_operar_ubicacion(v_caja.ubicacion_id) then
    raise exception 'No tienes permiso sobre esa caja' using errcode = '42501';
  end if;
  v_persona := retail.fn_actor_persona_id(true);

  for v_fila in select x from jsonb_array_elements(p_cuadres) x loop
    v_maquina := (v_fila ->> 'maquina_id')::uuid;
    v_metodo := v_fila ->> 'metodo';
    v_monto := (v_fila ->> 'monto')::numeric;
    if not retail.fn_monto_valido(v_monto) or v_monto < 0 then
      raise exception 'Escribe el total que dio el POS.' using errcode = 'P0001', hint = 'monto_invalido';
    end if;
    if not exists (select 1 from retail.pos_maquinas_sedes ms where ms.maquina_id = v_maquina and ms.ubicacion_id = v_caja.ubicacion_id and ms.medio = v_metodo) then
      raise exception 'Esa máquina no cobra con ese medio en esta tienda' using errcode = 'P0001', hint = 'cuadre_pos_maquina';
    end if;
    v_sistema := (select coalesce(sum(b.monto), 0) from retail.fn_cobros_de_caja_base(p_caja_id) b
                   where not b.anulada and b.maquina_id = v_maquina and b.metodo = v_metodo);
    v_antes := null;
    v_antes_sistema := null;
    select p.monto_pos, p.monto_sistema into v_antes, v_antes_sistema from retail.caja_cuadres_pos p
     where p.caja_id = p_caja_id and p.maquina_id = v_maquina and p.metodo = v_metodo
     order by p.creado_en desc, p.id limit 1;
    if v_antes is not distinct from round(v_monto, 2) and v_antes_sistema is not distinct from v_sistema then
      continue;
    end if;
    insert into retail.caja_cuadres_pos (caja_id, maquina_id, metodo, monto_pos, monto_sistema, registrado_por)
    values (p_caja_id, v_maquina, v_metodo, round(v_monto, 2), v_sistema, v_persona);
    v_anotados := v_anotados + 1;
  end loop;
  return v_anotados;
end;
$$;

comment on function retail.anotar_cuadre_pos(uuid, jsonb) is
  'ADR-0740: anota el total que dio el POS para una caja: [{maquina_id, metodo, monto}]. Opcional, no cambia el cierre del efectivo; repetir lo mismo no agrega nada.';
revoke all on function retail.anotar_cuadre_pos(uuid, jsonb) from public, anon;
grant execute on function retail.anotar_cuadre_pos(uuid, jsonb) to authenticated, service_role;
