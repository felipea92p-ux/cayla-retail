-- Propietario y «anotar por otra persona» (ADR-0741, Felipe 2026-12-13).
--
-- EL PROBLEMA PRIMERO. Quienes compran a veces olvidan anotar, y la cuenta de Felipe no podía hacerlo por ellos: la plata de un fondo
-- solo la mueve su titular y «Mis compras» muestra lo de la cuenta que entró. La salida que quedaba era entrar con la cuenta ajena, y
-- entonces todo queda firmado como si lo hubiera hecho la otra persona.
--
-- QUÉ CREA (PARTE 1): la lista de Propietarios, un escalón por encima de Líder que se maneja aparte (no sale de Dynamic: hoy 5 personas
-- son «Admin Líder» y Felipe decide quién de ellas, si alguna, puede tocar plata ajena). Nada se borra: quitar a alguien marca la fila.

-- ===== PARTE 1 · la lista de Propietarios =====
set lock_timeout = '3s';
set search_path = retail, public, extensions;

create table if not exists retail.propietarios (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references public.personas (id),
  agregado_por uuid references public.personas (id),
  agregado_at timestamptz not null default now(),
  quitado_por uuid references public.personas (id),
  quitado_at timestamptz,
  constraint propietarios_quitado_completo check ((quitado_at is null) = (quitado_por is null))
);
comment on table retail.propietarios is
  'ADR-0741: quién es Propietario (puede anotar compras, gastos y plata por otra persona). Activo = quitado_at vacío. No se borra.';

-- Una persona no puede estar dos veces activa: el índice lo hace imposible, no una validación.
create unique index if not exists propietarios_activo_uno on retail.propietarios (persona_id) where quitado_at is null;

alter table retail.propietarios enable row level security;
revoke all on table retail.propietarios from public, anon, authenticated;

-- Promete: ¿la CUENTA que entró es Propietaria? Se pierde sola si la persona deja de estar activa o de ser Líder. Una terminal nunca.
create or replace function retail.fn_es_propietario() returns boolean
language sql stable security definer
set search_path = retail, public, extensions
as $fn$
  select exists (
    select 1
      from retail.propietarios o
      join public.personas p on p.id = o.persona_id
      join retail.colaboradores c on c.persona_id = p.id
     where o.quitado_at is null and p.auth_user_id = auth.uid()
       and p.estado = 'activo' and c.estado = 'activo' and c.rol = 'lider'
  ) and not retail.fn_es_terminal();
$fn$;
revoke all on function retail.fn_es_propietario() from public, anon;
grant execute on function retail.fn_es_propietario() to authenticated, service_role;

-- El primero: Felipe, por nombre (el repo es público: aquí no van correos). Solo si la lista está vacía.
insert into retail.propietarios (persona_id, agregado_por)
select p.id, p.id
  from public.personas p
  join retail.colaboradores c on c.persona_id = p.id
 where p.nombres = 'Felipe' and p.apellidos = 'Alvarez' and p.estado = 'activo' and p.rol = 'admin'
   and c.rol = 'lider' and c.estado = 'activo'
   and not exists (select 1 from retail.propietarios where quitado_at is null);

-- Promete: la lista y a quién se puede sumar. Para quien no es Propietario: null (la pantalla no dibuja la sección).
create or replace function retail.fn_propietarios() returns jsonb
language plpgsql stable security definer
set search_path = retail, public, extensions
as $fn$
begin
  if not retail.fn_es_propietario() then
    return null;
  end if;
  return jsonb_build_object(
    'yo', (select p.id from public.personas p where p.auth_user_id = auth.uid()),
    'propietarios', coalesce((
      select jsonb_agg(jsonb_build_object('persona_id', p.id, 'nombre', trim(p.nombres || ' ' || coalesce(p.apellidos, '')))
                       order by o.agregado_at)
        from retail.propietarios o join public.personas p on p.id = o.persona_id
       where o.quitado_at is null), '[]'::jsonb),
    'candidatos', coalesce((
      select jsonb_agg(jsonb_build_object('persona_id', p.id, 'nombre', trim(p.nombres || ' ' || coalesce(p.apellidos, '')))
                       order by p.nombres, p.apellidos)
        from retail.colaboradores c join public.personas p on p.id = c.persona_id
       where c.rol = 'lider' and c.estado = 'activo' and p.estado = 'activo'
         and not exists (select 1 from retail.propietarios o where o.persona_id = p.id and o.quitado_at is null)), '[]'::jsonb));
end;
$fn$;
revoke all on function retail.fn_propietarios() from public, anon;
grant execute on function retail.fn_propietarios() to authenticated, service_role;

-- Promete: suma a un Líder activo. Solo un Propietario. Repetirlo no duplica. El candado serializa los cambios de la lista.
create or replace function retail.agregar_propietario(p_persona_id uuid) returns void
language plpgsql security definer
set search_path = retail, public, extensions
as $fn$
declare
  v_actor uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('propietarios', 0));
  if not retail.fn_es_propietario() then
    raise exception 'Solo un Propietario cambia la lista de Propietarios.' using errcode = '42501', hint = 'solo_propietario';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if not exists (select 1 from retail.colaboradores c join public.personas p on p.id = c.persona_id
                  where c.persona_id = p_persona_id and c.rol = 'lider' and c.estado = 'activo' and p.estado = 'activo') then
    raise exception 'Solo un Líder activo puede ser Propietario.' using errcode = 'P0001', hint = 'propietario_no_es_lider';
  end if;
  insert into retail.propietarios (persona_id, agregado_por)
  values (p_persona_id, v_actor)
  on conflict (persona_id) where quitado_at is null do nothing;
end;
$fn$;
revoke all on function retail.agregar_propietario(uuid) from public, anon;
grant execute on function retail.agregar_propietario(uuid) to authenticated, service_role;

-- Promete: quita marcando la fila. Nunca deja la lista sin alguien que pueda usarla.
create or replace function retail.quitar_propietario(p_persona_id uuid) returns void
language plpgsql security definer
set search_path = retail, public, extensions
as $fn$
declare
  v_actor uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('propietarios', 0));
  if not retail.fn_es_propietario() then
    raise exception 'Solo un Propietario cambia la lista de Propietarios.' using errcode = '42501', hint = 'solo_propietario';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if not exists (select 1
                   from retail.propietarios o
                   join retail.colaboradores c on c.persona_id = o.persona_id
                   join public.personas p on p.id = o.persona_id
                  where o.quitado_at is null and o.persona_id <> p_persona_id
                    and c.rol = 'lider' and c.estado = 'activo' and p.estado = 'activo') then
    raise exception 'Tiene que quedar al menos un Propietario.' using errcode = 'P0001', hint = 'ultimo_propietario';
  end if;
  update retail.propietarios set quitado_por = v_actor, quitado_at = now()
   where persona_id = p_persona_id and quitado_at is null;
end;
$fn$;
revoke all on function retail.quitar_propietario(uuid) from public, anon;
grant execute on function retail.quitar_propietario(uuid) to authenticated, service_role;

-- ===== PARTE 2 · Anotar por otra persona: quién es el titular mientras dura =====
set lock_timeout = '3s';
set search_path = retail, public, extensions;

-- Las ÚNICAS funciones donde un Propietario puede actuar por otra persona (las de Mis compras). Todo lo demás —confirmar plata,
-- revisar, entregar, ventas, colaboradores— ignora el modo NO: lo rechaza en voz alta, para que nada quede a nombre de quien no es.
create table if not exists retail.funciones_por_otra_persona (funcion text primary key);
comment on table retail.funciones_por_otra_persona is 'ADR-0741: RPC donde vale el encabezado x-por-cuenta-de. Lo que no esté aquí, se rechaza.';
alter table retail.funciones_por_otra_persona enable row level security;
revoke all on retail.funciones_por_otra_persona from public, anon, authenticated;

-- La lista se llena al final de la PARTE 3: el modo no existe hasta que la firma y la constancia ya están puestas.

-- Promete: ¿se puede anotar por esta persona? Colaboradora activa que COMPRA (módulo de Mis compras en su rol, o ya tiene ronda o
-- fondo). Una sola definición para la puerta de la base y para el selector de la pantalla.
create or replace function retail.fn_se_puede_anotar_por(p_persona uuid)
returns boolean language sql stable security definer set search_path = retail, public, extensions as $$
  select exists (
    select 1
      from retail.colaboradores c join public.personas p on p.id = c.persona_id
     where p.id = p_persona and c.estado = 'activo' and p.estado = 'activo'
       and (exists (select 1 from retail.rol_modulos rm where rm.rol_id = c.rol_id and rm.modulo = 'ordenes_compra')
         or (c.rol = 'lider' and not exists (select 1 from retail.lider_modulos_ocultos o where o.modulo = 'ordenes_compra'))
         or exists (select 1 from retail.compra_rondas r where r.persona_id = p.id)
         or exists (select 1 from retail.cuentas_dinero d where d.tipo = 'fondo' and d.persona_id = p.id and d.archivada_en is null)));
$$;
revoke all on function retail.fn_se_puede_anotar_por(uuid) from public, anon, authenticated;

-- Por quién se está actuando en ESTA llamada, o NULL (lo normal). La pantalla lo pide con el encabezado x-por-cuenta-de.
create or replace function retail.fn_por_cuenta_de()
returns uuid language plpgsql stable security definer set search_path = retail, public, extensions as $$
declare
  v_texto text;
  v_persona uuid;
  v_funcion text;
begin
  if coalesce(current_setting('retail.por_cuenta_apagado', true), '') = 'si' then
    return null;
  end if;
  begin
    v_texto := nullif(btrim(nullif(current_setting('request.headers', true), '')::json ->> 'x-por-cuenta-de'), '');
  exception when others then
    return null;
  end;
  if v_texto is null or auth.uid() is null then
    return null;
  end if;
  v_funcion := regexp_replace(coalesce(current_setting('request.path', true), ''), '^.*/rpc/', '');
  if not exists (select 1 from retail.funciones_por_otra_persona f where f.funcion = v_funcion) then
    raise exception 'Esto no se puede hacer por otra persona: sal de «Anotando por» y vuelve a intentar.'
      using errcode = '42501', hint = 'por_cuenta_no_permitido';
  end if;
  if not retail.fn_es_propietario() then
    raise exception 'Solo un Propietario puede anotar por otra persona. Toca «Salir» y vuelve a intentar.' using errcode = '42501', hint = 'solo_propietario';
  end if;
  begin
    v_persona := v_texto::uuid;
  exception when invalid_text_representation then
    raise exception 'La persona elegida no es válida. Toca «Salir» y elígela de nuevo.' using errcode = '22P02', hint = 'por_cuenta_invalida';
  end;
  -- Elegirse a uno mismo no es actuar por otro.
  if v_persona = (select p.id from public.personas p where p.auth_user_id = auth.uid()) then
    return null;
  end if;
  if not retail.fn_se_puede_anotar_por(v_persona) then
    raise exception 'A esa persona no se le puede anotar: ya no está activa o no compra. Toca «Salir».'
      using errcode = '42501', hint = 'por_cuenta_sin_acceso';
  end if;
  return v_persona;
end $$;

revoke all on function retail.fn_por_cuenta_de() from public, anon;
grant execute on function retail.fn_por_cuenta_de() to authenticated, service_role;

-- La «persona de la cuenta» (lo que Mis compras muestra) pasa a ser la elegida mientras dura el modo.
create or replace function retail.fn_persona_de_la_cuenta()
returns uuid language sql stable security definer set search_path = retail, public, extensions as $$
  select coalesce(retail.fn_por_cuenta_de(), (select p.id from public.personas p where p.auth_user_id = auth.uid()));
$$;

-- El firmante (titular de lo que se anota) también. Parche anclado: esta función tiene parches posteriores que se conservan.
create or replace function pg_temp.reemplazar_por_cuenta(p_firma text, p_viejo text, p_nuevo text, p_veces integer default 1)
returns void language plpgsql as $f$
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
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaba %). Regenera el reemplazo desde su definición real.',
      p_firma, v_n, p_veces;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end $f$;

select pg_temp.reemplazar_por_cuenta(
  'retail.fn_actor_persona_id(boolean)',
  $v$  if auth.uid() is null then
    return null;
  end if;
$v$,
  $v$  if auth.uid() is null then
    return null;
  end if;

  -- ADR-0741: un Propietario anotando por otra persona (solo en las funciones de Mis compras): el titular es ella.
  if p_de_tienda and retail.fn_por_cuenta_de() is not null then
    return retail.fn_por_cuenta_de();
  end if;
$v$);

-- El reintento («ya se guardó») compara por la DUEÑA de la fila: `registrado_por` pasa a guardar quién la tecleó (parte 3), y en el
-- modo no coinciden. Sin el modo son la misma persona, así que no cambia nada.
select pg_temp.reemplazar_por_cuenta('retail.fn_registrar_compra_rapida_base(uuid,uuid,text,numeric,text,jsonb)',
  'c.id, c.huella, c.registrado_por from retail.compra_papeles c', 'c.id, c.huella, c.persona_id from retail.compra_papeles c');
select pg_temp.reemplazar_por_cuenta('retail.fn_registrar_compra_rapida_base(uuid,uuid,text,numeric,text,jsonb)',
  'v_existente.registrado_por <> v_actor', 'v_existente.persona_id <> v_actor');
select pg_temp.reemplazar_por_cuenta('retail.apuntar_bolsas(uuid,uuid,uuid,text,numeric,text,numeric,text,jsonb)',
  'c.id, c.huella, c.registrado_por from retail.compra_papeles c', 'c.id, c.huella, c.persona_id from retail.compra_papeles c', 2);
select pg_temp.reemplazar_por_cuenta('retail.apuntar_bolsas(uuid,uuid,uuid,text,numeric,text,numeric,text,jsonb)',
  'v_existente.registrado_por <> v_actor', 'v_existente.persona_id <> v_actor', 2);
select pg_temp.reemplazar_por_cuenta('retail.fn_registrar_gasto_rapido_base(uuid,text,text,numeric,text)',
  'g.id, g.huella, g.registrado_por from retail.compra_gastos g', 'g.id, g.huella, g.persona_id from retail.compra_gastos g');
select pg_temp.reemplazar_por_cuenta('retail.fn_registrar_gasto_rapido_base(uuid,text,text,numeric,text)',
  'v_existente.registrado_por <> v_actor', 'v_existente.persona_id <> v_actor');

-- Definir una prenda por otra persona es solo la de ELLA: el permiso de Compras no alcanza la compra de un tercero a su nombre.
select pg_temp.reemplazar_por_cuenta('retail.definir_prenda_de_compra(uuid[],uuid,numeric,uuid)',
  'if not v_es_compras and v_papel.persona_id <> v_actor then',
  'if (not v_es_compras or retail.fn_por_cuenta_de() is not null) and v_papel.persona_id <> v_actor then');

-- ===== PARTE 3 · La constancia: quién anotó de verdad, y lo que la pantalla lee =====
set lock_timeout = '3s';
set search_path = retail, public, extensions;

create table if not exists retail.anotaciones_por_otra_persona (
  id bigint generated always as identity primary key,
  tabla text not null,
  fila_id uuid not null,
  titular_id uuid not null references public.personas (id),
  anotado_por uuid not null references public.personas (id),
  accion text not null check (accion in ('creo', 'cambio')),
  creado_at timestamptz not null default now(),
  constraint anotaciones_no_a_si_mismo check (titular_id <> anotado_por)
);
comment on table retail.anotaciones_por_otra_persona is
  'ADR-0741: una línea por cada fila de Mis compras que un Propietario creó o cambió por otra persona. La fila queda a nombre del titular.';
create index if not exists anotaciones_por_otra_persona_titular on retail.anotaciones_por_otra_persona (titular_id, fila_id);
alter table retail.anotaciones_por_otra_persona enable row level security;
revoke all on retail.anotaciones_por_otra_persona from public, anon, authenticated;

create or replace function retail.fn_constancia_por_otra_persona()
returns trigger language plpgsql security definer set search_path = retail, public, extensions as $$
declare
  v_titular uuid := retail.fn_por_cuenta_de();
begin
  if v_titular is not null then
    insert into retail.anotaciones_por_otra_persona (tabla, fila_id, titular_id, anotado_por, accion)
    values (tg_table_name, new.id, v_titular, (select p.id from public.personas p where p.auth_user_id = auth.uid()),
            case when tg_op = 'INSERT' then 'creo' else 'cambio' end);
  end if;
  return null;
end $$;

-- Lo que se anota en la actividad también dice quién lo tecleó.
create or replace function retail.fn_actividad_por_otra_persona()
returns trigger language plpgsql security definer set search_path = retail, public, extensions as $$
declare
  v_yo uuid;
begin
  if retail.fn_por_cuenta_de() is not null then
    v_yo := (select p.id from public.personas p where p.auth_user_id = auth.uid());
    new.descripcion := new.descripcion || ' (anotado por '
      || (select btrim(concat_ws(' ', p.nombres, p.apellidos)) from public.personas p where p.id = v_yo) || ')';
    new.detalle := coalesce(new.detalle, '{}'::jsonb) || jsonb_build_object('anotado_por', v_yo);
  end if;
  return new;
end $$;

revoke all on function retail.fn_constancia_por_otra_persona() from public, anon, authenticated;
revoke all on function retail.fn_actividad_por_otra_persona() from public, anon, authenticated;

-- Las columnas de «quién lo hizo» dicen la verdad: en el modo guardan a quien tecleó, no a la dueña. Importa además para la
-- segregación: quien anotó la plata de otra persona no aprueba después su rendición (`movimientos_dinero.registrado_por`).
-- NO se firman `despachos.despachado_por` ni `ordenes_compra.creada_por`: ahí significan «de quién es» y «quién compró».
create or replace function retail.fn_firma_quien_anota()
returns trigger language plpgsql security definer set search_path = retail, public, extensions as $$
declare
  v_columna text := tg_argv[0];
begin
  if retail.fn_por_cuenta_de() is null or (to_jsonb(new) ->> v_columna) is null then
    return new;
  end if;
  -- Una columna que ya estaba firmada antes de esta operación no se toca.
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) ->> v_columna) is not distinct from (to_jsonb(old) ->> v_columna) then
      return new;
    end if;
  end if;
  new := jsonb_populate_record(new, jsonb_build_object(v_columna, (select p.id from public.personas p where p.auth_user_id = auth.uid())));
  return new;
end $$;
revoke all on function retail.fn_firma_quien_anota() from public, anon, authenticated;

create or replace trigger trg_firma_quien_anota before insert on retail.movimientos_dinero for each row execute function retail.fn_firma_quien_anota('registrado_por');
create or replace trigger trg_firma_quien_anota before insert on retail.fondo_plata_anotada for each row execute function retail.fn_firma_quien_anota('anotada_por');
create or replace trigger trg_firma_quien_confirma before insert or update on retail.fondo_plata_anotada for each row execute function retail.fn_firma_quien_anota('confirmada_por');
create or replace trigger trg_firma_quien_anota before insert on retail.compra_papeles for each row execute function retail.fn_firma_quien_anota('registrado_por');
create or replace trigger trg_firma_quien_anota before insert on retail.compra_gastos for each row execute function retail.fn_firma_quien_anota('registrado_por');
create or replace trigger trg_firma_quien_anota before insert on retail.compra_bolsas for each row execute function retail.fn_firma_quien_anota('creada_por');
create or replace trigger trg_firma_quien_anota before insert on retail.compra_rondas for each row execute function retail.fn_firma_quien_anota('abierta_por');
create or replace trigger trg_firma_quien_anota before insert on retail.compra_cierres for each row execute function retail.fn_firma_quien_anota('cerrado_por');
create or replace trigger trg_firma_quien_anota before insert on retail.compra_correcciones for each row execute function retail.fn_firma_quien_anota('corregida_por');
create or replace trigger trg_firma_quien_anota before insert on retail.compra_gasto_correcciones for each row execute function retail.fn_firma_quien_anota('corregida_por');
create or replace trigger trg_firma_quien_anota before insert on retail.compra_cierres_reabiertos for each row execute function retail.fn_firma_quien_anota('reabierto_por');

-- Anular o corregir una compra (sus órdenes) en el modo también dice quién fue. `creada_por` no se toca: es quién compró.
create or replace function retail.fn_firma_orden_por_otra()
returns trigger language plpgsql security definer set search_path = retail, public, extensions as $$
declare
  v_yo uuid;
begin
  if retail.fn_por_cuenta_de() is null then
    return new;
  end if;
  v_yo := (select p.id from public.personas p where p.auth_user_id = auth.uid());
  if new.anulada_por is not null and old.anulada_por is null then
    new.anulada_por := v_yo;
  end if;
  if new.version is distinct from old.version then
    new.actualizada_por := v_yo;
  end if;
  return new;
end $$;
revoke all on function retail.fn_firma_orden_por_otra() from public, anon, authenticated;
create or replace trigger trg_firma_orden_por_otra before update on retail.ordenes_compra for each row execute function retail.fn_firma_orden_por_otra();

-- El mismo ayudante de la parte 2: en el SQL Editor cada parte es otra sesión y lo temporal no la cruza.
create or replace function pg_temp.reemplazar_por_cuenta(p_firma text, p_viejo text, p_nuevo text, p_veces integer default 1)
returns void language plpgsql as $f$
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
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaba %). Regenera el reemplazo desde su definición real.',
      p_firma, v_n, p_veces;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end $f$;

-- «Quien compró no recibe» cuenta también a quien ANOTÓ la compra por otra persona: la fila queda a nombre de la titular, así que sin
-- esto un Propietario que no es Admin podría anotarla y recibirla sin que nadie más la mire.
create or replace function retail.fn_anoto_la_compra(p_papel_id uuid, p_persona uuid)
returns boolean language sql stable security definer set search_path = retail, public, extensions as $$
  select p_papel_id is not null and p_persona is not null and exists (
    select 1 from retail.anotaciones_por_otra_persona a
     where a.tabla = 'compra_papeles' and a.fila_id = p_papel_id and a.anotado_por = p_persona and a.accion = 'creo');
$$;
revoke all on function retail.fn_anoto_la_compra(uuid, uuid) from public, anon, authenticated;

select pg_temp.reemplazar_por_cuenta('retail.fn_recepcion_exigir(uuid,uuid,uuid)',
  'and o.creada_por = p_actor',
  'and (o.creada_por = p_actor or retail.fn_anoto_la_compra(o.papel_id, p_actor))');
select pg_temp.reemplazar_por_cuenta('retail.unir_recepcion_con_compra(uuid,uuid,uuid)',
  'if v_p.persona_id = v_actor and not retail.fn_recepcion_puede_recibir_lo_propio() then',
  'if (v_p.persona_id = v_actor or retail.fn_anoto_la_compra(v_p.id, v_actor)) and not retail.fn_recepcion_puede_recibir_lo_propio() then');
-- El rastro «lo recibió quien hizo la compra» en Actividad. Los avisos previos de la pantalla (`fn_envio_detalle`, `fn_revisar_compras`)
-- siguen mirando solo `creada_por`: su texto lo vuelve a buscar 20261026161000 al pegarse de nuevo, y aquí no protegen nada.
select pg_temp.reemplazar_por_cuenta('retail.fn_despacho_recibido_por_quien_compro()',
  'and xo.creada_por = new.cerrado_por',
  'and (xo.creada_por = new.cerrado_por or retail.fn_anoto_la_compra(xo.papel_id, new.cerrado_por))');

create or replace trigger trg_por_otra_persona after insert or update on retail.compra_papeles for each row execute function retail.fn_constancia_por_otra_persona();
create or replace trigger trg_por_otra_persona after insert or update on retail.compra_gastos for each row execute function retail.fn_constancia_por_otra_persona();
create or replace trigger trg_por_otra_persona after insert or update on retail.fondo_plata_anotada for each row execute function retail.fn_constancia_por_otra_persona();
create or replace trigger trg_por_otra_persona after insert or update on retail.compra_rondas for each row execute function retail.fn_constancia_por_otra_persona();
create or replace trigger trg_por_otra_persona after insert or update on retail.compra_cierres for each row execute function retail.fn_constancia_por_otra_persona();
create or replace trigger trg_por_otra_persona after insert or update on retail.compra_bolsas for each row execute function retail.fn_constancia_por_otra_persona();
create or replace trigger trg_por_otra_persona after insert or update on retail.despachos for each row execute function retail.fn_constancia_por_otra_persona();
create or replace trigger trg_por_otra_persona after insert on retail.compra_correcciones for each row execute function retail.fn_constancia_por_otra_persona();
create or replace trigger trg_por_otra_persona after insert on retail.compra_gasto_correcciones for each row execute function retail.fn_constancia_por_otra_persona();
-- El gasto oficial (Finanzas) sigue «registrado por» la dueña: el tope de movilidad se cuenta por esa columna. Quién lo tecleó queda aquí.
create or replace trigger trg_por_otra_persona after insert on retail.gastos for each row execute function retail.fn_constancia_por_otra_persona();
create or replace trigger trg_actividad_por_otra_persona before insert on retail.actividad for each row execute function retail.fn_actividad_por_otra_persona();

-- «Me dieron plata» por otra persona: queda confirmada en el mismo acto, con el nombre del Propietario (no pasa por revisión).
create or replace function retail.anotar_plata_por_otra_persona(
  p_medio text, p_monto numeric, p_cuenta_origen_id uuid default null, p_foto_ruta text default null,
  p_token uuid default null, p_fecha date default null)
returns uuid language plpgsql security definer set search_path = retail, public, extensions as $$
declare
  v_id uuid;
begin
  if retail.fn_por_cuenta_de() is null then
    raise exception 'Elige por quién estás anotando.' using errcode = '42501', hint = 'por_cuenta_requerido';
  end if;
  if coalesce(p_medio, '') <> 'ya_tenia' and p_cuenta_origen_id is null then
    raise exception 'Elige de dónde salió la plata.' using errcode = 'P0001', hint = 'cuenta_origen_requerida';
  end if;
  v_id := retail.anotar_plata_compras(p_medio, p_monto, p_foto_ruta, p_token,
                                      case when p_medio = 'transferencia' then p_cuenta_origen_id end, p_fecha);
  if not exists (select 1 from retail.fondo_plata_anotada a where a.id = v_id and a.persona_id = retail.fn_por_cuenta_de()) then
    raise exception 'Ese envío ya se guardó para otra persona. Cierra la hoja y vuelve a anotarlo.' using errcode = 'P0001', hint = 'token_reusado';
  end if;
  -- La confirma quien la anotó, con SU nombre: para este paso el modo se apaga (así nadie «confirma su propia plata»).
  perform set_config('retail.por_cuenta_apagado', 'si', true);
  if exists (select 1 from retail.fondo_plata_anotada a where a.id = v_id and a.estado = 'por_confirmar') then
    perform retail.confirmar_plata_compras(v_id, null, case when p_medio <> 'ya_tenia' then p_cuenta_origen_id end);
  end if;
  perform set_config('retail.por_cuenta_apagado', '', true);
  return v_id;
end $$;

-- Lo que Mis compras marca con «Lo anotó …» (de la persona cuya plata se está mirando).
create or replace function retail.fn_anotaciones_por_otra_persona()
returns jsonb language plpgsql stable security definer set search_path = retail, public, extensions as $$
declare
  v_persona uuid := retail.fn_persona_de_la_cuenta();
begin
  if not (retail.fn_ve_modulo('ordenes_compra') or retail.fn_ve_modulo('fondos')) then
    raise exception 'Ver las anotaciones necesita el módulo Mis compras en tu rol.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_object_agg(x.fila_id, x.nombre) from (
      select distinct on (a.fila_id) a.fila_id, btrim(concat_ws(' ', p.nombres, p.apellidos)) as nombre
        from retail.anotaciones_por_otra_persona a join public.personas p on p.id = a.anotado_por
       -- Solo lo que CREÓ otra persona: corregir una compra ajena no la convierte en «anotada por» quien la corrigió.
       where a.titular_id = v_persona and a.accion = 'creo'
       order by a.fila_id, a.id) x), '{}'::jsonb);
end $$;

-- Por quién puede anotar un Propietario (el selector de Mis compras). NULL a quien no lo es.
create or replace function retail.fn_por_quien_anotar()
returns jsonb language plpgsql stable security definer set search_path = retail, public, extensions as $$
declare
  v_yo uuid := (select p.id from public.personas p where p.auth_user_id = auth.uid());
begin
  if not retail.fn_es_propietario() then
    return null;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('persona_id', p.id, 'nombre', btrim(concat_ws(' ', p.nombres, p.apellidos)))
                     order by p.nombres, p.apellidos)
      from retail.colaboradores c join public.personas p on p.id = c.persona_id
     where p.id <> v_yo and retail.fn_se_puede_anotar_por(p.id)
  ), '[]'::jsonb);
end $$;

revoke all on function retail.anotar_plata_por_otra_persona(text, numeric, uuid, text, uuid, date) from public, anon;
revoke all on function retail.fn_anotaciones_por_otra_persona() from public, anon;
revoke all on function retail.fn_por_quien_anotar() from public, anon;
grant execute on function retail.anotar_plata_por_otra_persona(text, numeric, uuid, text, uuid, date) to authenticated, service_role;
grant execute on function retail.fn_anotaciones_por_otra_persona() to authenticated, service_role;
grant execute on function retail.fn_por_quien_anotar() to authenticated, service_role;

-- Recién aquí se puede anotar por otra persona: con la firma, la constancia y los controles de dos personas ya puestos.
insert into retail.funciones_por_otra_persona (funcion) values
  ('fn_mi_plata_compras'), ('fn_mis_envios'), ('fn_compras_por_definir'), ('fn_compra_para_corregir'), ('fn_gasto_para_corregir'),
  ('fn_compra_correcciones'), ('fn_gasto_correcciones'), ('fn_anotaciones_por_otra_persona'),
  ('anotar_plata_por_otra_persona'), ('registrar_compra_rapida'), ('apuntar_bolsas'), ('registrar_gasto_rapido'),
  ('abrir_ronda_compras'), ('terminar_dia_compras'), ('reabrir_ronda_compras'), ('mandar_compras_a_tienda'),
  ('corregir_compra_rapida'), ('corregir_gasto_rapido'), ('definir_prenda_de_compra'), ('registrar_marca_de_compra')
on conflict (funcion) do nothing;

notify pgrst, 'reload schema';
