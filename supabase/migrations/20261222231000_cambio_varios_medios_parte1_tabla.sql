-- ============================================================================================================
-- 20261222231000 — La diferencia de un cambio se paga con varios medios · PARTE 1 de 3: la tabla, sus candados y la vista (ADR-0753)
--
-- EL PROBLEMA PRIMERO. Un cliente cambia una falda por un vestido y debe S/ 75.00: da S/ 40.00 en efectivo y S/ 35.00 por Yape. Vender lo
--   permite desde siempre (`venta_pagos`); un cambio guarda UN medio (`cambios.metodo_pago_diferencia`) y UNA cuenta. Quien atiende tenía que
--   anotar todo como un solo medio, y el cajón o el Yape quedaban descuadrados por la otra mitad.
--
-- LO QUE HACE ESTA PARTE (solo esquema; las funciones van en la parte 2 y el vigía en la 3):
--   1. `cambios.metodo_pago_diferencia` acepta 'mixto': «la diferencia se partió; sus medios están en `cambio_pagos`».
--   2. `cambio_pagos`: una fila por medio, con el signo de la diferencia (+ lo paga el cliente, − se le devuelve) y su cuenta sellada.
--   3. Candados de la base (principio 2), diferidos al final de la transacción: un cambio 'mixto' suma EXACTO su diferencia y todos sus pagos
--      van en el mismo sentido; un cambio de un solo medio no tiene filas aquí; el efectivo exige caja y no la deja en negativo. Y lo escrito no
--      se edita ni se borra.
--   4. `cambios_por_medio`: la vista que leen Caja, Finanzas, los depósitos del POS y las cuentas con las aliadas. Una fila por medio, con las
--      MISMAS columnas que `cambios`: un cambio de un solo medio (todos los de hasta hoy) sale idéntico, en una fila.
--
-- ANALOGÍA CAYLA. Es el ticket de Vender con «S/ 40 en efectivo y S/ 35 en Yape» al pie: la venta es una sola, los pagos son dos, y el cajón solo
--   cuenta los suyos.
--
-- DECIDÍ: filas en `cambio_pagos` SOLO cuando la diferencia se parte, como `cambio_salidas` (ADR-0470) solo guarda las prendas de un cambio por
--   varias. Así no se toca ni una fila de lo ya registrado, y un cambio de un medio sigue saliendo por las funciones de siempre.
-- DECIDÍ: 'mixto' y no el primer medio. Un lector que no se parchó y filtra por 'efectivo' o 'yape' deja fuera un cambio mixto (se nota); con el
--   primer medio le cargaría la diferencia ENTERA a ese medio (no se nota).
-- DESCARTÉ: dos columnas más en `cambios` (segundo medio y su monto): tope de dos medios escrito en el esquema y cada lector sumando dos veces.
-- DESCARTÉ: mover todos los cambios a `cambio_pagos` y vaciar las columnas de `cambios`: reescribe historia sellada sin ganar nada.
--
-- SE ROMPE SI: alguien escribe un lector nuevo que filtre `cambios.metodo_pago_diferencia` en vez de `cambios_por_medio`: no verá los mixtos.
--   Lo vigila `pnpm pruebas:cambio-varios-medios`, que falla si una función de la base que no está en su lista lee esa columna.
--
-- PRODUCCIÓN. Dos partes, cada una pegada por separado y en orden, ANTES de la migración 20261222232000. Idempotentes.
--   PARTE 1: el candado de `cambios`, la tabla, sus disparadores y la vista. Toma `cambios` en exclusiva unos milisegundos (son pocas filas).
--   PARTE 2: la política de lectura, sola (regla «Políticas y deadlocks», ADR-0195).
-- ============================================================================================================

-- ===== PARTE 1 · la tabla, sus candados y la vista =====
set lock_timeout = '3s';
set search_path = retail, public, extensions;

alter table retail.cambios drop constraint if exists cambios_metodo_pago_diferencia_check;
alter table retail.cambios
  add constraint cambios_metodo_pago_diferencia_check
  check (metodo_pago_diferencia in ('efectivo', 'tarjeta', 'yape', 'plin', 'transferencia', 'qr', 'mixto'));

comment on column retail.cambios.metodo_pago_diferencia is
  'Con qué se cobró o se devolvió la diferencia. ''mixto'' (ADR-0753): se partió entre varios medios y cada uno está en cambio_pagos. Para sumar plata por medio se lee retail.cambios_por_medio, nunca esta columna.';

create table if not exists retail.cambio_pagos (
  id               uuid primary key default gen_random_uuid(),
  cambio_id        uuid not null references retail.cambios (id),
  metodo           text not null constraint cambio_pagos_metodo_check check (metodo in ('efectivo', 'tarjeta', 'yape', 'plin', 'transferencia', 'qr')),
  monto            numeric(12, 2) not null constraint cambio_pagos_monto_check check (monto <> 0 and abs(monto) < 'Infinity'::numeric),
  cuenta_dinero_id uuid references retail.cuentas_dinero (id),
  created_at       timestamptz not null default now(),
  constraint cambio_pagos_un_medio_por_cambio unique (cambio_id, metodo)
);

comment on table retail.cambio_pagos is
  'ADR-0753: con qué medios se pagó o se devolvió la diferencia de un cambio, SOLO si se partió entre varios (cambios.metodo_pago_diferencia = ''mixto''). Suman exacto la diferencia. Un cambio de un solo medio no tiene filas aquí.';
comment on column retail.cambio_pagos.monto is
  'Con el signo de la diferencia: positivo lo pagó el cliente, negativo se le devolvió.';
comment on column retail.cambio_pagos.cuenta_dinero_id is
  'A qué cuenta entró o de cuál salió, sellada al registrar con la misma regla que cambios.cuenta_dinero_id (fn_cuenta_sellada). No cambia.';

alter table retail.cambio_pagos enable row level security;
revoke all on retail.cambio_pagos from public, anon, authenticated;
grant select on retail.cambio_pagos to authenticated;
grant all on retail.cambio_pagos to service_role;

-- La cuenta de cada pago, con la regla de `fn_cambios_sellar`: si no se puede resolver queda sin cuenta, nunca frena el cambio.
create or replace function retail.fn_cambio_pagos_sellar()
returns trigger
language plpgsql
security definer
set search_path to 'retail', 'public', 'extensions'
as $f$
begin
  if tg_op <> 'INSERT' then
    raise exception 'Con qué se pagó un cambio se sella al registrarlo: no se edita ni se borra.' using errcode = 'P0001', hint = 'cambio_pago_sellado';
  end if;
  begin
    new.cuenta_dinero_id := retail.fn_cuenta_sellada('cobro', new.metodo,
      (select c.ubicacion_id from retail.cambios c where c.id = new.cambio_id), retail.fn_hoy_lima(), new.cuenta_dinero_id);
  exception when others then
    new.cuenta_dinero_id := null;
  end;
  return new;
end;
$f$;
comment on function retail.fn_cambio_pagos_sellar() is
  'ADR-0753: sella la cuenta de cada pago de un cambio partido (la regla de fn_cambios_sellar) y rechaza editarlo o borrarlo.';

create or replace trigger cambio_pagos_sellar
  before insert or update or delete on retail.cambio_pagos
  for each row execute function retail.fn_cambio_pagos_sellar();

-- El candado: 'mixto' ⇔ sus pagos suman la diferencia, en su mismo sentido. Diferido: el cambio nace antes que sus pagos.
create or replace function retail.fn_cambio_pagos_cuadran()
returns trigger
language plpgsql
security definer
set search_path to 'retail', 'public', 'extensions'
as $f$
declare
  v_id uuid := case when tg_table_name = 'cambios' then new.id else (to_jsonb(new) ->> 'cambio_id')::uuid end;
  v_problema text;
begin
  -- Se vuelve a leer: dentro de la transacción pudo cambiar después de este aviso.
  v_problema := (
    select case
             when c.metodo_pago_diferencia is distinct from 'mixto' and p.n > 0 then 'tiene pagos partidos y dice un solo medio'
             when c.metodo_pago_diferencia = 'mixto' and p.suma <> c.diferencia then 'sus pagos suman S/ ' || p.suma || ' y la diferencia es S/ ' || c.diferencia
             when c.metodo_pago_diferencia = 'mixto' and p.al_reves then 'mezcla lo que paga el cliente con lo que se le devuelve'
             when p.efectivo and c.caja_id is null then 'mueve efectivo sin una caja'
           end
      from retail.cambios c
      cross join lateral (
        select count(*) as n, coalesce(sum(x.monto), 0) as suma,
               coalesce(bool_or(sign(x.monto) <> sign(c.diferencia)), false) as al_reves,
               coalesce(bool_or(x.metodo = 'efectivo'), false) as efectivo
          from retail.cambio_pagos x where x.cambio_id = c.id
      ) p
     where c.id = v_id);
  if v_problema is not null then
    raise exception 'El cambio no cuadra con lo que se pagó: %.', v_problema using errcode = '23514', hint = 'cambio_pagos_no_cuadran';
  end if;
  return null;
end;
$f$;
comment on function retail.fn_cambio_pagos_cuadran() is
  'ADR-0753: el candado de un cambio partido. Al final de la transacción, sus pagos suman exacto la diferencia y van en su mismo sentido; un cambio de un solo medio no tiene pagos partidos; el efectivo exige caja.';

revoke all on function retail.fn_cambio_pagos_sellar() from public, anon, authenticated, service_role;
revoke all on function retail.fn_cambio_pagos_cuadran() from public, anon, authenticated, service_role;

-- Un disparador de restricción no admite `create or replace` ni conviene un `drop trigger` (toma las tablas de auth y storage): se crea si falta.
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'cambio_pagos_cuadran' and tgrelid = 'retail.cambio_pagos'::regclass) then
    create constraint trigger cambio_pagos_cuadran after insert on retail.cambio_pagos
      deferrable initially deferred for each row execute function retail.fn_cambio_pagos_cuadran();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'cambios_mixto_cuadra' and tgrelid = 'retail.cambios'::regclass) then
    create constraint trigger cambios_mixto_cuadra after insert or update of diferencia, metodo_pago_diferencia on retail.cambios
      deferrable initially deferred for each row when (new.metodo_pago_diferencia = 'mixto') execute function retail.fn_cambio_pagos_cuadran();
  end if;
  -- El cajón nunca queda en negativo, como con un cambio devuelto todo en efectivo (`cambios_efectivo_no_negativo`).
  if not exists (select 1 from pg_trigger where tgname = 'cambio_pagos_efectivo_no_negativo' and tgrelid = 'retail.cambio_pagos'::regclass) then
    create constraint trigger cambio_pagos_efectivo_no_negativo after insert on retail.cambio_pagos
      deferrable initially deferred for each row when (new.metodo = 'efectivo' and new.monto < 0) execute function retail.trg_efectivo_de_caja();
  end if;
end $$;

-- El Diario guardado de un mes pasado se vence si entra un pago con esa fecha, como con cualquier fila de plata.
create or replace trigger diario_vence
  after insert on retail.cambio_pagos
  for each row execute function retail.fn_diario_vence('madre:cambios:cambio_id');

-- La puerta única para sumar la diferencia de los cambios POR MEDIO. Con los permisos de quien pregunta: respeta la política de `cambios`.
create or replace view retail.cambios_por_medio with (security_invoker = true) as
select c.id,
       coalesce(p.id, c.id) as pago_id,
       c.venta_item_id, c.ubicacion_id, c.variante_nueva_id, c.cantidad,
       case when p.id is null then c.diferencia else p.monto end as diferencia,
       case when p.id is null then c.metodo_pago_diferencia else p.metodo end as metodo_pago_diferencia,
       case when p.id is null then c.cuenta_dinero_id else p.cuenta_dinero_id end as cuenta_dinero_id,
       c.caja_id, c.usuario_id, c.created_at, c.tanda_id
  from retail.cambios c
  left join retail.cambio_pagos p on p.cambio_id = c.id;

comment on view retail.cambios_por_medio is
  'ADR-0753: la diferencia de cada cambio, una fila por medio, con las columnas de `cambios`. Un cambio de un solo medio sale en una fila, igual que en `cambios`; uno partido, en una por pago. `pago_id` identifica la fila (el id del cambio si no se partió). Todo lo que sume plata por medio lee de aquí.';
revoke all on retail.cambios_por_medio from public, anon, authenticated;
grant select on retail.cambios_por_medio to authenticated, service_role;

select '20261222231000 · parte 1 · ' || case
         when to_regclass('retail.cambio_pagos') is not null and to_regclass('retail.cambios_por_medio') is not null
          and (select count(*) from pg_trigger where tgrelid = 'retail.cambio_pagos'::regclass and not tgisinternal) = 4
          and exists (select 1 from pg_trigger where tgname = 'cambios_mixto_cuadra' and tgrelid = 'retail.cambios'::regclass)
          and (select count(*) from retail.cambios_por_medio) = (select count(*) from retail.cambios) + (select count(*) from retail.cambio_pagos)
                - (select count(distinct cambio_id) from retail.cambio_pagos)
         then 'QUEDÓ BIEN: un cambio puede guardar varios medios (ADR-0753)' else 'REVISAR' end as resultado;

-- ===== PARTE 2 · la política de lectura, sola =====
set lock_timeout = '3s';
set search_path = retail, public, extensions;

-- Quien ve el cambio ve con qué se pagó (la misma regla que `cambio_salidas_select`). Nadie escribe por aquí: solo `registrar_cambio_con_pagos`.
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'retail' and tablename = 'cambio_pagos' and policyname = 'cambio_pagos_select') then
    create policy cambio_pagos_select on retail.cambio_pagos for select to authenticated
      using (exists (select 1 from retail.cambios c where c.id = cambio_pagos.cambio_id));
  end if;
end $$;

select '20261222231000 · parte 2 · ' || case
         when exists (select 1 from pg_policies where schemaname = 'retail' and tablename = 'cambio_pagos' and policyname = 'cambio_pagos_select')
         then 'QUEDÓ BIEN: quien ve el cambio ve sus pagos' else 'REVISAR' end as resultado;
