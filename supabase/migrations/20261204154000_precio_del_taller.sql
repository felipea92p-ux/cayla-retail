-- ============================================================================
-- 20261204154000 — El precio del Taller por modelo, con su sugerido (ADR-0733, actividad 1)
--
-- EL PROBLEMA PRIMERO. El Taller fija el precio al que le entrega cada modelo a las tiendas (Felipe, 2026-12-03), pero la base no tiene dónde
-- guardarlo: hoy el precio aparece recién cuando una tienda registra la prenda por Recibir con el proveedor «CAYLA SAC» (299 prendas en noviembre,
-- ninguna ligada a una orden). El Taller lo calcula a mano («lo que costó más un margen ligero») y Felipe pidió que el sistema lo proponga.
--
-- CONTRATO (Liskov)
--   PROMETE: `precios_taller` guarda, por modelo, cada precio que fijó el Taller, con quién, cuándo, de qué orden y con qué sugerido. Solo se
--            agregan filas: el vigente es la última. Un precio distinto del vigente no entra sin su motivo. `fn_precio_taller_contexto` le da
--            a la hoja lo que necesita para sugerir (costo de la orden, gasto del Taller del último período de planilla, un mes normal, margen,
--            lo que el Taller cobró antes en la categoría y lo que cobran los de afuera). `fijar_precio_taller` lo guarda, una sola vez por token.
--   ASUME:   el Taller es la ubicación de tipo `taller`; la orden ya está terminada (su `costo_unitario` usa las buenas); quien fija el precio
--            ve Producción y opera el Taller, o es líder (la misma puerta que ve los costos de la orden, `fn_orden_produccion_pagina`).
--   NO HACE: no cambia `variantes.costo` ni el stock; no le pone precio al traslado (actividad 2) ni registra el ingreso del Taller (actividad 3).
--            La cuenta del sugerido vive en la web (`apps/web/lib/precio-taller-reglas.ts`): aquí se guarda el sugerido que vio quien fijó el
--            precio, como referencia, igual que `orden_compra_items.precio_venta_sugerido`.
--
-- ESTADOS IMPOSIBLES QUE CIERRA
--   · Un precio ≤ 0 o absurdo (≥ S/ 100,000) — check.
--   · Cambiar o borrar un precio ya fijado — disparador: la historia no se reescribe; se fija otro.
--   · Un precio distinto del vigente sin motivo — disparador, con candado por modelo: dos personas que fijan a la vez no se saltan la regla.
--   · Un precio o un parámetro del Taller en algo que no es el Taller — disparador.
--   · Un mes normal ≤ 0 o un margen fuera de 0–99 % — check.
--   · Leer o escribir estas tablas por fuera de las funciones — RLS sin políticas y revoke.
--
-- DECIDÍ una tabla de precios que solo agrega filas, por modelo (`producto_id`), y una de parámetros por Taller (mes normal, margen, el alias
-- con que el Taller entraba por Recibir). DESCARTÉ una columna `precio_taller` en `productos`: pisaría el precio anterior y el «¿por qué
-- cambió?» que Felipe eligió (2026-12-04) quedaría sin historia; y cambiar `productos` (tabla del núcleo, en uso) para algo que puede vivir
-- afuera contradice el núcleo mínimo. DESCARTÉ también guardar el mes normal en `ubicaciones`: misma razón.
-- SE ROMPE SI el Taller fija el precio de un modelo desde una orden de otro Taller: hoy hay uno solo; con dos, el vigente sería el último de
-- cualquiera de los dos. Y si el gasto del Taller deja de vivir en la planilla de Dynamic y en Finanzas ▸ Gastos: es la misma regla de
-- Producción ▸ Eficiencia (`lib/eficiencia-reglas.ts`), que la actividad 8 vuelve una sola cifra («costo del Taller por mes», R8 de ADR-0400).
--
-- CÓMO VERIFICAR. pnpm pruebas:precio-del-taller
-- CÓMO SE PEGA. Una sola parte, en cualquier orden después de main del 2026-12-04. Crea tablas nuevas: no toma tablas en uso más que para
-- sus llaves foráneas (candado corto). Se puede pegar dos veces. La web de este cambio necesita la base; la base sin la web no molesta.
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- ---------- 1. Los parámetros del Taller ----------
create table if not exists retail.taller_parametros (
  ubicacion_id       uuid primary key references retail.ubicaciones (id),
  -- Cuántas prendas cose el Taller en un mes normal: su gasto fijo se reparte entre ellas (NIC 2 párr. 13; Felipe 2026-12-04). Nulo = no se sabe.
  prendas_mes_normal integer check (prendas_mes_normal is null or prendas_mes_normal between 1 and 100000),
  -- El margen con que arranca el sugerido (Felipe 2026-12-04: 10 %).
  margen_pct         numeric(5,2) not null default 10 check (margen_pct >= 0 and margen_pct < 100),
  -- El proveedor con que las prendas del Taller entraban por Recibir («CAYLA SAC»): sus recepciones son los precios que el Taller cobró antes.
  proveedor_alias_id uuid references retail.proveedores (id),
  actualizado_por    uuid references public.personas (id),
  actualizado_en     timestamptz not null default now()
);
comment on table retail.taller_parametros is
  'ADR-0733: por Taller, cuántas prendas cose en un mes normal, el margen con que arranca su precio sugerido y el alias con que sus prendas entraban por Recibir.';

create or replace function retail.fn_exigir_ubicacion_taller()
returns trigger
language plpgsql
set search_path = retail, public, extensions
as $$
begin
  if not exists (select 1 from retail.ubicaciones u where u.id = new.ubicacion_id and u.tipo = 'taller') then
    raise exception 'Esto es solo del Taller.' using errcode = 'P0001', hint = 'solo_del_taller';
  end if;
  return new;
end
$$;

create or replace trigger trg_taller_parametros_solo_taller before insert or update on retail.taller_parametros
  for each row execute function retail.fn_exigir_ubicacion_taller();
-- Una función de disparador la corre su tabla, no una cuenta: Postgres mira el permiso solo al crear el disparador, así que quitárselo a las
-- cuentas no la apaga y nadie (tampoco `anon`) la puede llamar suelta. Igual con las dos de `precios_taller`, más abajo.
revoke all on function retail.fn_exigir_ubicacion_taller() from public, anon, authenticated;

insert into retail.taller_parametros (ubicacion_id, proveedor_alias_id)
select u.id, (select p.id from retail.proveedores p where lower(btrim(p.nombre)) = 'cayla sac' order by p.created_at, p.id limit 1)
  from retail.ubicaciones u
 where u.tipo = 'taller'
on conflict (ubicacion_id) do nothing;

alter table retail.taller_parametros enable row level security;
revoke all on retail.taller_parametros from public, anon, authenticated;

-- ---------- 2. Los precios del Taller: solo se agregan filas ----------
create table if not exists retail.precios_taller (
  id             uuid primary key default gen_random_uuid(),
  producto_id    uuid not null references retail.productos (id),
  ubicacion_id   uuid not null references retail.ubicaciones (id),
  produccion_id  uuid references retail.producciones (id),
  precio         numeric(12,2) not null check (precio > 0 and precio < 100000),
  -- Lo que vio quien fijó el precio (referencia, no regla).
  sugerido       numeric(12,2) check (sugerido is null or sugerido > 0),
  costo_material numeric(12,2) check (costo_material is null or costo_material >= 0),
  gasto_fijo     numeric(12,2) check (gasto_fijo is null or gasto_fijo >= 0),
  margen_pct     numeric(5,2) check (margen_pct is null or (margen_pct >= 0 and margen_pct < 100)),
  motivo         text check (motivo is null or char_length(btrim(motivo)) between 1 and 300),
  fijado_por     uuid not null references public.personas (id),
  token_cliente  uuid unique,
  created_at     timestamptz not null default now()
);
create index if not exists precios_taller_vigente_idx on retail.precios_taller (producto_id, created_at desc, id desc);
comment on table retail.precios_taller is
  'ADR-0733: cada precio al que el Taller entrega un modelo a las tiendas. Solo se agregan filas; el vigente es la última del modelo. Un cambio lleva motivo.';

create or replace function retail.fn_precio_taller_al_insertar()
returns trigger
language plpgsql
set search_path = retail, public, extensions
as $$
declare
  v_antes numeric;
begin
  -- Un modelo a la vez: quien llega segundo espera y ve el precio del primero (así no se salta el motivo).
  perform pg_advisory_xact_lock(hashtextextended('precios_taller:' || new.producto_id::text, 0));
  if not exists (select 1 from retail.ubicaciones u where u.id = new.ubicacion_id and u.tipo = 'taller') then
    raise exception 'El precio del Taller lo fija el Taller.' using errcode = 'P0001', hint = 'solo_del_taller';
  end if;
  -- La hora se toma después del candado: el que entra después queda después, aunque su transacción haya empezado antes.
  new.created_at := clock_timestamp();
  v_antes := (select pt.precio from retail.precios_taller pt where pt.producto_id = new.producto_id order by pt.created_at desc, pt.id desc limit 1);
  if v_antes is not null and v_antes <> new.precio and nullif(btrim(retail.fn_sin_invisibles(coalesce(new.motivo, ''))), '') is null then
    raise exception 'Este modelo ya tiene precio (S/ %): cuenta por qué cambia.', to_char(v_antes, 'FM999G990D00')
      using errcode = 'P0001', hint = 'precio_cambio_sin_motivo';
  end if;
  return new;
end
$$;

create or replace function retail.fn_precio_taller_inmutable()
returns trigger
language plpgsql
set search_path = retail, public, extensions
as $$
begin
  raise exception 'Un precio del Taller ya fijado no se cambia ni se borra: se fija otro, con su motivo.' using errcode = 'P0001', hint = 'precio_taller_inmutable';
end
$$;

create or replace trigger trg_precio_taller_al_insertar before insert on retail.precios_taller
  for each row execute function retail.fn_precio_taller_al_insertar();
create or replace trigger trg_precio_taller_inmutable before update or delete on retail.precios_taller
  for each row execute function retail.fn_precio_taller_inmutable();
revoke all on function retail.fn_precio_taller_al_insertar() from public, anon, authenticated;
revoke all on function retail.fn_precio_taller_inmutable() from public, anon, authenticated;

alter table retail.precios_taller enable row level security;
revoke all on retail.precios_taller from public, anon, authenticated;

-- ---------- 3. Lo que la hoja necesita para sugerir ----------
create or replace function retail.fn_precio_taller_contexto(p_produccion_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_id        uuid;
  v_ubic      uuid;
  v_estado    text;
  v_muestra   boolean;
  v_buenas    integer;
  v_costo_u   numeric;
  v_prod      uuid;
  v_ref       text;
  v_cat_id    uuid;
  v_cat       text;
  v_mes       integer;
  v_margen    numeric;
  v_alias     uuid;
  v_p_ini     date;
  v_p_fin     date;
  v_p_costo   numeric;
  v_vigente   jsonb;
  v_gastos    numeric;
  v_gasto_mes jsonb;
  v_antes     jsonb;
  v_afuera    jsonb;
begin
  select o.id, o.ubicacion_id, o.estado, o.es_muestra, o.cantidad_buenas, o.costo_unitario, o.producto_id, p.referencia, p.categoria_id, c.nombre
    into v_id, v_ubic, v_estado, v_muestra, v_buenas, v_costo_u, v_prod, v_ref, v_cat_id, v_cat
    from retail.producciones o
    join retail.productos p on p.id = o.producto_id
    left join retail.categorias c on c.id = p.categoria_id
   where o.id = p_produccion_id;
  if v_id is null then
    raise exception 'No encontramos esa orden.' using errcode = 'P0001', hint = 'orden_no_existe';
  end if;
  -- La misma puerta que ve los costos de la orden (Felipe 2026-12-04: todos los que usan Producción ven el sugerido).
  if not (retail.fn_es_lider() or (retail.fn_ve_modulo('produccion') and retail.fn_puede_operar_ubicacion(v_ubic))) then
    raise exception 'El precio del Taller lo ve quien usa Producción en el Taller.' using errcode = '42501';
  end if;

  select tp.prendas_mes_normal, tp.margen_pct, tp.proveedor_alias_id into v_mes, v_margen, v_alias
    from retail.taller_parametros tp where tp.ubicacion_id = v_ubic;

  v_vigente := (
    select jsonb_build_object('precio', pt.precio, 'fecha', (pt.created_at at time zone 'America/Lima')::date, 'motivo', pt.motivo)
      from retail.precios_taller pt
     where pt.producto_id = v_prod
     order by pt.created_at desc, pt.id desc
     limit 1);

  -- El gasto del Taller: la planilla del último período cerrado más sus gastos vigentes de esas mismas fechas (la regla de Eficiencia).
  -- Sin planilla no se inventa: queda nulo y la hoja lo dice.
  -- relleno-a-proposito: si la vista puente de la planilla no responde, el sugerido sale sin gasto del Taller y la hoja dice que falta.
  begin
    select ps.fecha_ini, ps.fecha_fin, ps.costo_total into v_p_ini, v_p_fin, v_p_costo
      from retail.planilla_por_sede ps
     where ps.sede_tipo = 'taller' and ps.fecha_fin <= retail.fn_hoy_lima()
     order by ps.fecha_fin desc
     limit 1;
  exception when others then
    v_p_fin := null;
  end;
  if v_p_fin is not null then
    v_gastos := coalesce((
      select sum(g.monto_total) from retail.gastos g
       where g.ubicacion_id = v_ubic and g.estado = 'vigente' and g.fecha between v_p_ini and v_p_fin), 0);
    v_gasto_mes := jsonb_build_object('monto', round(coalesce(v_p_costo, 0) + v_gastos, 2), 'planilla', v_p_costo,
                                      'gastos', v_gastos, 'desde', v_p_ini, 'hasta', v_p_fin);
  end if;

  -- Lo que el Taller cobró antes en la misma categoría: por modelo, su precio vigente aquí o, si no tiene, el último con que entró por Recibir
  -- con el alias del Taller. Otro modelo, no este (el suyo ya va como «vigente»).
  if v_cat_id is not null then
    v_antes := (
      with por_modelo as (
        select distinct on (pt.producto_id) pt.producto_id, pt.precio
          from retail.precios_taller pt
          join retail.productos p on p.id = pt.producto_id
         where p.categoria_id = v_cat_id and pt.producto_id <> v_prod
         order by pt.producto_id, pt.created_at desc, pt.id desc
      ), por_recibir as (
        select distinct on (v.producto_id) v.producto_id, ch.costo_unitario_nuevo as precio
          from retail.costo_historial ch
          join retail.movimientos m on m.id = ch.movimiento_id
          join retail.lotes l on l.id = m.lote_id
          join retail.variantes v on v.id = ch.variante_id
          join retail.productos p on p.id = v.producto_id
         where v_alias is not null and l.proveedor_id = v_alias
           and ch.origen = 'compra' and p.categoria_id = v_cat_id and v.producto_id <> v_prod
           and ch.created_at >= now() - interval '365 days'
         order by v.producto_id, ch.created_at desc, ch.id desc
      ), todos as (
        select producto_id, precio from por_modelo
        union all
        select r.producto_id, r.precio from por_recibir r where not exists (select 1 from por_modelo m where m.producto_id = r.producto_id)
      )
      select case when count(*) = 0 then null else
             jsonb_build_object('modelos', count(*), 'min', min(precio), 'max', max(precio), 'promedio', round(avg(precio), 2)) end
        from todos);

    -- Lo que cuesta la misma categoría comprada a los de afuera en los últimos 180 días (por prenda, ponderado por cantidad).
    v_afuera := (
      select case when coalesce(sum(ch.cantidad_nueva), 0) = 0 then null else
             jsonb_build_object('prendas', sum(ch.cantidad_nueva), 'promedio', round(sum(ch.costo_unitario_nuevo * ch.cantidad_nueva) / sum(ch.cantidad_nueva), 2)) end
        from retail.costo_historial ch
        join retail.movimientos m on m.id = ch.movimiento_id
        join retail.lotes l on l.id = m.lote_id
        join retail.variantes v on v.id = ch.variante_id
        join retail.productos p on p.id = v.producto_id
       where ch.origen = 'compra' and p.categoria_id = v_cat_id and l.proveedor_id is not null
         and l.proveedor_id is distinct from v_alias
         and ch.created_at >= now() - interval '180 days');
  end if;

  return jsonb_build_object(
    'produccion_id', v_id,
    'producto_id', v_prod,
    'referencia', v_ref,
    'categoria', v_cat,
    'terminada', v_estado = 'terminada',
    'es_muestra', v_muestra,
    'buenas', v_buenas,
    'costo_material', case when v_estado = 'terminada' and v_buenas is not null then v_costo_u end,
    'prendas_mes_normal', v_mes,
    'margen_pct', coalesce(v_margen, 10),
    'gasto_mes', v_gasto_mes,
    'vigente', v_vigente,
    'antes', v_antes,
    'afuera', v_afuera
  );
end
$$;
revoke all on function retail.fn_precio_taller_contexto(uuid) from public, anon;
grant execute on function retail.fn_precio_taller_contexto(uuid) to authenticated;
comment on function retail.fn_precio_taller_contexto(uuid) is
  'ADR-0733: para una orden, lo que la hoja «Precio del Taller» necesita para sugerir: costo de la orden, gasto del Taller del último período, mes normal, margen, precio vigente del modelo, lo cobrado antes en la categoría y lo de afuera.';

-- ---------- 4. Fijar el precio ----------
create or replace function retail.fijar_precio_taller(
  p_produccion_id      uuid,
  p_precio             numeric,
  p_motivo             text default null,
  p_sugerido           numeric default null,
  p_costo_material     numeric default null,
  p_gasto_fijo         numeric default null,
  p_margen_pct         numeric default null,
  p_prendas_mes_normal integer default null,
  p_token              uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actor       uuid;
  v_oid         uuid;
  v_ubic        uuid;
  v_estado      text;
  v_muestra     boolean;
  v_prod        uuid;
  v_prev_id     uuid;
  v_prev_precio numeric;
  v_mes         integer;
  v_id          uuid;
begin
  -- El mismo toque dos veces (red lenta, doble clic) devuelve lo que ya quedó.
  if p_token is not null then
    select pt.id, pt.precio into v_prev_id, v_prev_precio from retail.precios_taller pt where pt.token_cliente = p_token;
    if v_prev_id is not null then
      return jsonb_build_object('id', v_prev_id, 'precio', v_prev_precio, 'cambio', true, 'repetido', true);
    end if;
  end if;

  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Di quién fija el precio.' using errcode = 'P0001', hint = 'sin_responsable';
  end if;

  select o.id, o.ubicacion_id, o.estado, o.es_muestra, o.producto_id into v_oid, v_ubic, v_estado, v_muestra, v_prod
    from retail.producciones o where o.id = p_produccion_id;
  if v_oid is null then
    raise exception 'No encontramos esa orden.' using errcode = 'P0001', hint = 'orden_no_existe';
  end if;
  if not (retail.fn_es_lider() or (retail.fn_ve_modulo('produccion') and retail.fn_puede_operar_ubicacion(v_ubic))) then
    raise exception 'El precio del Taller lo fija quien usa Producción en el Taller.' using errcode = '42501';
  end if;
  if v_muestra then
    raise exception 'Una muestra no va a las tiendas: no lleva precio.' using errcode = 'P0001', hint = 'precio_de_muestra';
  end if;
  if v_estado <> 'terminada' then
    raise exception 'El precio se pone cuando la orden ya está guardada en el almacén del Taller.' using errcode = 'P0001', hint = 'precio_orden_no_terminada';
  end if;
  if p_precio is null or p_precio <= 0 or p_precio >= 100000 then
    raise exception 'Escribe el precio por prenda.' using errcode = 'P0001', hint = 'precio_invalido';
  end if;

  -- El mes normal se pregunta una vez, en la misma hoja; cambiarlo después queda en la historia de Configuración.
  if p_prendas_mes_normal is not null then
    if p_prendas_mes_normal < 1 or p_prendas_mes_normal > 100000 then
      raise exception 'Las prendas de un mes normal van de 1 a 100,000.' using errcode = 'P0001', hint = 'mes_normal_invalido';
    end if;
    insert into retail.taller_parametros (ubicacion_id) values (v_ubic) on conflict (ubicacion_id) do nothing;
    v_mes := (select tp.prendas_mes_normal from retail.taller_parametros tp where tp.ubicacion_id = v_ubic);
    if v_mes is distinct from p_prendas_mes_normal then
      update retail.taller_parametros
         set prendas_mes_normal = p_prendas_mes_normal, actualizado_por = v_actor, actualizado_en = now()
       where ubicacion_id = v_ubic;
      insert into retail.configuracion_historial (que, detalle, hecho_por)
      values ('taller_prendas_mes_normal', jsonb_build_object('ubicacion_id', v_ubic, 'antes', v_mes, 'despues', p_prendas_mes_normal), v_actor);
    end if;
  end if;

  -- Un modelo a la vez (el disparador toma el mismo candado): se lee el vigente ya con el candado puesto.
  perform pg_advisory_xact_lock(hashtextextended('precios_taller:' || v_prod::text, 0));
  v_prev_id := null;
  select pt.id, pt.precio into v_prev_id, v_prev_precio
    from retail.precios_taller pt where pt.producto_id = v_prod order by pt.created_at desc, pt.id desc limit 1;
  if v_prev_id is not null and v_prev_precio = round(p_precio, 2) then
    return jsonb_build_object('id', v_prev_id, 'precio', v_prev_precio, 'cambio', false, 'repetido', false);
  end if;

  insert into retail.precios_taller (producto_id, ubicacion_id, produccion_id, precio, sugerido, costo_material, gasto_fijo, margen_pct, motivo, fijado_por, token_cliente)
  values (v_prod, v_ubic, v_oid, round(p_precio, 2), round(p_sugerido, 2), round(p_costo_material, 2), round(p_gasto_fijo, 2),
          p_margen_pct, nullif(btrim(retail.fn_sin_invisibles(coalesce(p_motivo, ''))), ''), v_actor, p_token)
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'precio', round(p_precio, 2), 'cambio', true, 'repetido', false);
end
$$;
revoke all on function retail.fijar_precio_taller(uuid, numeric, text, numeric, numeric, numeric, numeric, integer, uuid) from public, anon;
grant execute on function retail.fijar_precio_taller(uuid, numeric, text, numeric, numeric, numeric, numeric, integer, uuid) to authenticated;
comment on function retail.fijar_precio_taller(uuid, numeric, text, numeric, numeric, numeric, numeric, integer, uuid) is
  'ADR-0733: el Taller fija el precio de un modelo desde una orden terminada (no muestra). Firma con fn_actor_persona_id(true). Un cambio lleva motivo; el mismo precio no agrega fila; el token evita el doble toque.';

-- ---------- 5. Que quedó como se prometió ----------
do $$
begin
  if to_regclass('retail.precios_taller') is null or to_regclass('retail.taller_parametros') is null then
    raise exception 'ADR-0733: faltan las tablas del precio del Taller';
  end if;
  if to_regprocedure('retail.fn_precio_taller_contexto(uuid)') is null
     or to_regprocedure('retail.fijar_precio_taller(uuid, numeric, text, numeric, numeric, numeric, numeric, integer, uuid)') is null then
    raise exception 'ADR-0733: faltan las funciones del precio del Taller';
  end if;
end $$;
