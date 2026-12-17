-- ============================================================================
-- 20261216225000 — Guía de remisión en vehículo propio, y guía sin traslado (ADR-0748)
--
-- EL PROBLEMA PRIMERO. La guía de ADR-0745 solo sabía de transporte público (Marvisur) y solo nacía de un traslado registrado en el ERP.
-- Dos casos quedaban fuera: (1) la caja que va en un vehículo propio, para la que SUNAT pide la placa, el conductor (documento, nombres,
-- apellidos y licencia) y la fecha de inicio del traslado (art. 19, num. 6, 8 y 10, de la RS 188-2010, texto de la RS 000123-2022); y (2) lo
-- que el Taller manda sin registrarlo como traslado: hoy no tiene cómo sacar su guía desde el ERP.
--
-- CONTRATO (Liskov)
--   PROMETE: `reservar_guia_remision` reserva o corrige la guía de un traslado (como antes) o una guía SIN traslado, entre dos sedes de CAYLA,
--            que declara categorías y cantidades (Felipe 2026-12-16: SUNAT no pide el modelo). La guía sin traslado NO mueve stock. Las dos
--            van con transporte público (transportista) o privado (vehículo y conductor guardados), y la fecha es hoy o mañana. Lo de antes
--            sigue: una guía enviada o aceptada no se toca, una pendiente o rechazada se corrige con el mismo número y se fecha de hoy.
--            `reservar_guia_traslado` sigue existiendo y hace lo mismo que antes (transporte público): la web publicada la usa.
--            Un vehículo o un conductor nuevo lo da de alta cualquiera con acceso; uno ya guardado solo lo cambia un líder (su nombre y su
--            placa van al papel legal), igual que la empresa de transporte (20261216215000).
--   ASUME:   la sede que envía tiene serie, y las dos sedes tienen dirección, ubigeo y código de establecimiento (ADR-0745).
--   NO HACE: no registra el traslado ni toca el stock de una guía sin traslado; no anula guías; no emite la guía del transportista.
--
-- ESTADOS IMPOSIBLES QUE CIERRA
--   · Una guía pública sin transportista o sin fecha de entrega, o una privada sin vehículo, sin conductor o sin fecha de inicio: un `check`.
--   · Una guía sin sede de destino: `ubicacion_destino_id` no admite vacío.
--   · Una guía sin traslado que sale y llega a la misma sede, o que cambia la sede que envía al corregirse (la serie es de esa sede).
--   · Dos guías sin traslado por un mismo pedido (doble clic, reintento): la hoja manda una `clave_emision` y la base devuelve la misma guía
--     (/chaos del 2026-12-16: tres clics a la vez daban tres guías con tres números).
--
-- CÓMO VERIFICAR. pnpm pruebas:guia-de-remision-traslados
-- CÓMO SE PEGA. En DOS PARTES, en orden, cada una con su `lock_timeout` y repetible. La 1 es el `alter` de `guias_remision`; la 2, tablas
-- nuevas y funciones, sin una sola política (las tablas solo se leen por funciones `security definer`).
-- ============================================================================
set search_path = retail, public, extensions;

-- ===== PARTE 1 · la guía admite transporte privado y no necesita un traslado =====
set lock_timeout = '3s';

alter table retail.guias_remision
  alter column transferencia_id drop not null,
  alter column fecha_entrega_transportista drop not null,
  alter column transportista_ruc drop not null,
  alter column transportista drop not null,
  add column if not exists ubicacion_destino_id uuid references retail.ubicaciones(id),
  add column if not exists fecha_inicio_traslado date,
  add column if not exists vehiculo jsonb,
  add column if not exists conductor jsonb,
  add column if not exists vehiculo_m1_l boolean not null default false,
  add column if not exists clave_emision uuid;

-- La clave con que la hoja pidió una guía sin traslado: pedirla dos veces con la misma clave devuelve la misma guía.
create unique index if not exists guias_remision_clave_emision_unica on retail.guias_remision (clave_emision) where clave_emision is not null;

update retail.guias_remision g
   set ubicacion_destino_id = t.ubicacion_destino_id
  from retail.transferencias t
 where t.id = g.transferencia_id and g.ubicacion_destino_id is null;

alter table retail.guias_remision alter column ubicacion_destino_id set not null;

alter table retail.guias_remision
  drop constraint if exists guias_remision_modalidad_transporte_check,
  drop constraint if exists guias_remision_modalidad_valida,
  drop constraint if exists guias_remision_segun_modalidad,
  drop constraint if exists guias_remision_sedes_distintas;
alter table retail.guias_remision
  add constraint guias_remision_modalidad_valida check (modalidad_transporte in ('01', '02')),
  -- Público: transportista y fecha de entrega. Privado: vehículo, conductor y fecha de inicio (art. 19, num. 6 y 8).
  add constraint guias_remision_segun_modalidad check (
    (modalidad_transporte = '01' and transportista_ruc is not null and transportista is not null and fecha_entrega_transportista is not null)
    or (modalidad_transporte = '02' and vehiculo is not null and conductor is not null and fecha_inicio_traslado is not null)),
  add constraint guias_remision_sedes_distintas check (ubicacion_destino_id <> ubicacion_origen_id);

comment on column retail.guias_remision.transferencia_id is
  'El traslado del que sale la guía, o vacío si es una guía sin traslado (lo que el Taller manda sin registrar; no mueve stock, ADR-0748).';
comment on column retail.guias_remision.fecha_inicio_traslado is 'Transporte privado: el día en que sale la caja (art. 19, num. 6).';
comment on column retail.guias_remision.vehiculo is 'Transporte privado: copia del vehículo al emitirse (placa).';
comment on column retail.guias_remision.conductor is 'Transporte privado: copia del conductor al emitirse (documento, nombres, apellidos, licencia).';
comment on column retail.guias_remision.vehiculo_m1_l is 'Va en un auto o una moto (categoría M1 o L del Reglamento Nacional de Vehículos, art. 19, num. 10).';

-- ===== PARTE 2 · vehículos, conductores y las funciones =====
set lock_timeout = '3s';

-- ---------- 1. Los vehículos propios ----------
create table if not exists retail.vehiculos (
  placa text primary key check (placa ~ '^[A-Z0-9]{6,8}$'),
  descripcion text check (descripcion is null or (btrim(descripcion) <> '' and length(descripcion) <= 60)),
  -- Auto o moto (categoría M1 o L): la guía lo indica (art. 19, num. 10).
  categoria_m1_l boolean not null default false,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table retail.vehiculos enable row level security;
revoke all on retail.vehiculos from public, anon, authenticated;
comment on table retail.vehiculos is 'Los vehículos propios con que viaja una caja en una guía de transporte privado (ADR-0748).';

-- ---------- 2. Quienes manejan ----------
create table if not exists retail.conductores (
  numero_documento text primary key,
  -- 1 DNI, 4 carné de extranjería (catálogo 06 de SUNAT).
  tipo_documento text not null default '1' check (tipo_documento in ('1', '4')),
  nombres text not null check (btrim(nombres) <> '' and length(nombres) <= 100),
  apellidos text not null check (btrim(apellidos) <> '' and length(apellidos) <= 100),
  licencia text not null check (licencia ~ '^[A-Z0-9]{5,12}$'),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint conductores_documento_valido check (
    (tipo_documento = '1' and numero_documento ~ '^[0-9]{8}$') or (tipo_documento = '4' and numero_documento ~ '^[A-Z0-9]{8,12}$'))
);
alter table retail.conductores enable row level security;
revoke all on retail.conductores from public, anon, authenticated;
comment on table retail.conductores is 'Las personas que manejan el vehículo propio en una guía de transporte privado (ADR-0748).';

-- ---------- 3. Alta de un vehículo (uno nuevo, cualquiera con acceso; uno guardado, solo un líder) ----------
create or replace function retail.registrar_vehiculo(p_placa text, p_categoria_m1_l boolean default false, p_descripcion text default null)
returns text
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_placa text := upper(regexp_replace(coalesce(p_placa, ''), '[[:space:]-]', '', 'g'));
  v_activo boolean;
begin
  perform retail.fn_actor_persona_id(true);
  if not retail.fn_tiene_acceso_retail() then
    raise exception 'No tienes acceso para registrar un vehículo' using errcode = '42501';
  end if;
  if v_placa !~ '^[A-Z0-9]{6,8}$' then
    raise exception 'La placa son 6 letras o números, como ABC123';
  end if;
  if not retail.fn_es_lider() then
    insert into retail.vehiculos (placa, descripcion, categoria_m1_l)
      values (v_placa, nullif(btrim(p_descripcion), ''), coalesce(p_categoria_m1_l, false))
      on conflict (placa) do nothing;
    for v_activo in select v.activo from retail.vehiculos v where v.placa = v_placa loop
      exit;
    end loop;
    if not v_activo then
      raise exception 'Ese vehículo está desactivado: pídele a un líder que lo active' using errcode = '42501';
    end if;
    return v_placa;
  end if;
  insert into retail.vehiculos (placa, descripcion, categoria_m1_l)
    values (v_placa, nullif(btrim(p_descripcion), ''), coalesce(p_categoria_m1_l, false))
    on conflict (placa) do update
      set descripcion = coalesce(excluded.descripcion, retail.vehiculos.descripcion),
          categoria_m1_l = excluded.categoria_m1_l,
          activo = true,
          updated_at = now();
  return v_placa;
end;
$$;
revoke all on function retail.registrar_vehiculo(text, boolean, text) from public, anon;
grant execute on function retail.registrar_vehiculo(text, boolean, text) to authenticated;

-- ---------- 4. Alta de un conductor (la misma regla) ----------
create or replace function retail.registrar_conductor(
  p_numero_documento text, p_nombres text, p_apellidos text, p_licencia text, p_tipo_documento text default '1'
) returns text
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_tipo text := coalesce(nullif(btrim(p_tipo_documento), ''), '1');
  v_doc text := upper(regexp_replace(coalesce(p_numero_documento, ''), '[[:space:]-]', '', 'g'));
  v_licencia text := upper(regexp_replace(coalesce(p_licencia, ''), '[[:space:]-]', '', 'g'));
  v_activo boolean;
begin
  perform retail.fn_actor_persona_id(true);
  if not retail.fn_tiene_acceso_retail() then
    raise exception 'No tienes acceso para registrar un conductor' using errcode = '42501';
  end if;
  if v_tipo not in ('1', '4') then
    raise exception 'El documento del conductor es un DNI o un carné de extranjería';
  end if;
  if (v_tipo = '1' and v_doc !~ '^[0-9]{8}$') or (v_tipo = '4' and v_doc !~ '^[A-Z0-9]{8,12}$') then
    raise exception 'El DNI son 8 números';
  end if;
  if btrim(coalesce(p_nombres, '')) = '' or btrim(coalesce(p_apellidos, '')) = '' then
    raise exception 'Faltan los nombres y apellidos de quien maneja';
  end if;
  if length(btrim(p_nombres)) > 100 or length(btrim(p_apellidos)) > 100 then
    raise exception 'El nombre de quien maneja no puede pasar de 100 letras';
  end if;
  if v_licencia !~ '^[A-Z0-9]{5,12}$' then
    raise exception 'La licencia de conducir son letras y números, como Q43101919';
  end if;
  if not retail.fn_es_lider() then
    insert into retail.conductores (numero_documento, tipo_documento, nombres, apellidos, licencia)
      values (v_doc, v_tipo, btrim(p_nombres), btrim(p_apellidos), v_licencia)
      on conflict (numero_documento) do nothing;
    for v_activo in select c.activo from retail.conductores c where c.numero_documento = v_doc loop
      exit;
    end loop;
    if not v_activo then
      raise exception 'Ese conductor está desactivado: pídele a un líder que lo active' using errcode = '42501';
    end if;
    return v_doc;
  end if;
  insert into retail.conductores (numero_documento, tipo_documento, nombres, apellidos, licencia)
    values (v_doc, v_tipo, btrim(p_nombres), btrim(p_apellidos), v_licencia)
    on conflict (numero_documento) do update
      set tipo_documento = excluded.tipo_documento, nombres = excluded.nombres, apellidos = excluded.apellidos,
          licencia = excluded.licencia, activo = true, updated_at = now();
  return v_doc;
end;
$$;
revoke all on function retail.registrar_conductor(text, text, text, text, text) from public, anon;
grant execute on function retail.registrar_conductor(text, text, text, text, text) to authenticated;

-- ---------- 5. Lo que se ofrece en la hoja de la guía ----------
create or replace function retail.fn_vehiculos_para_guia()
returns table (placa text, descripcion text, categoria_m1_l boolean)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select v.placa, v.descripcion, v.categoria_m1_l from retail.vehiculos v where v.activo and retail.fn_tiene_acceso_retail() order by v.placa
$$;
revoke all on function retail.fn_vehiculos_para_guia() from public, anon;
grant execute on function retail.fn_vehiculos_para_guia() to authenticated;

create or replace function retail.fn_conductores_para_guia()
returns table (numero_documento text, tipo_documento text, nombres text, apellidos text, licencia text)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select c.numero_documento, c.tipo_documento, c.nombres, c.apellidos, c.licencia
    from retail.conductores c where c.activo and retail.fn_tiene_acceso_retail() order by c.apellidos, c.nombres
$$;
revoke all on function retail.fn_conductores_para_guia() from public, anon;
grant execute on function retail.fn_conductores_para_guia() to authenticated;

-- Las sedes que pueden salir o llegar en una guía: con dirección, ubigeo y código de establecimiento; y de cuáles puede enviar esta cuenta.
create or replace function retail.fn_sedes_para_guia()
returns table (ubicacion_id uuid, nombre text, tipo text, ubigeo text, serie text, puede_enviar boolean)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select u.id, u.nombre, u.tipo, f.ubigeo, sg.serie, (retail.fn_es_lider() or retail.fn_puede_operar_ubicacion(u.id))
    from retail.ubicaciones u
    join retail.ubicacion_datos_fiscales f on f.ubicacion_id = u.id
    left join retail.series_guias sg on sg.ubicacion_id = u.id
   where u.activo and retail.fn_tiene_acceso_retail()
     and coalesce(f.direccion, '') <> '' and coalesce(f.ubigeo, '') ~ '^[0-9]{6}$' and coalesce(f.codigo_establecimiento, '') ~ '^[0-9]{4}$'
   order by u.tipo desc, u.nombre
$$;
revoke all on function retail.fn_sedes_para_guia() from public, anon;
grant execute on function retail.fn_sedes_para_guia() to authenticated;

-- ---------- 6. Reservar (o corregir) una guía, con traslado o sin él ----------
-- Idempotente como antes: una guía enviada o aceptada vuelve igual; una pendiente o rechazada se corrige con el mismo número y se fecha de
-- hoy (Lucode no acepta otro día). Con `p_transferencia_id`, la guía del traslado (sus prendas, una línea por prenda). Sin él, una guía
-- entre dos sedes que declara `p_lineas` = [{ categoria_id, cantidad }]. `p_guia_id` corrige una guía ya guardada (con o sin traslado);
-- sin `p_lineas`, la corrección conserva las líneas que tenía.
create or replace function retail.reservar_guia_remision(
  p_transferencia_id uuid default null,
  p_guia_id uuid default null,
  p_ubicacion_origen_id uuid default null,
  p_ubicacion_destino_id uuid default null,
  p_lineas jsonb default null,
  p_modalidad text default '01',
  p_transportista_ruc text default null,
  p_placa text default null,
  p_conductor_documento text default null,
  p_fecha date default null,
  p_peso_bruto numeric default null,
  p_bultos integer default null,
  p_observaciones text default null,
  p_clave uuid default null
) returns uuid
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actor uuid;
  v_hoy date := retail.fn_hoy_lima();
  v_antes_id uuid;
  v_antes_estado text;
  v_antes_transferencia uuid;
  v_antes_origen uuid;
  v_antes_destino uuid;
  v_transferencia uuid;
  v_t_id uuid;
  v_t_anulado timestamptz;
  v_origen uuid;
  v_destino uuid;
  v_transportista jsonb;
  v_transportista_ruc text;
  v_vehiculo jsonb;
  v_conductor jsonb;
  v_m1_l boolean := false;
  v_tr record;
  v_ve record;
  v_co record;
  v_empresa record;
  v_partida record;
  v_llegada record;
  v_serie text;
  v_numero integer;
  v_items jsonb;
  v_guia uuid;
  v_placa text := upper(regexp_replace(coalesce(p_placa, ''), '[[:space:]-]', '', 'g'));
begin
  v_actor := retail.fn_actor_persona_id(true);

  -- 1. ¿Qué guía es? Una ya guardada (para corregirla), la de un traslado, o una nueva sin traslado.
  if p_guia_id is not null then
    for v_antes_id, v_antes_estado, v_antes_transferencia, v_antes_origen, v_antes_destino in
        select g.id, g.estado, g.transferencia_id, g.ubicacion_origen_id, g.ubicacion_destino_id from retail.guias_remision g where g.id = p_guia_id for update loop
      exit;
    end loop;
    if v_antes_id is null then
      raise exception 'No encontramos esa guía';
    end if;
    v_transferencia := v_antes_transferencia;
  else
    v_transferencia := p_transferencia_id;
  end if;

  -- Una guía sin traslado se pide con su clave: si ya llegó (doble clic, reintento), es esa misma guía. Dos pedidos a la vez con la misma
  -- clave hacen cola en el candado y el segundo la encuentra.
  if p_guia_id is null and v_transferencia is null and p_clave is not null then
    perform pg_advisory_xact_lock(hashtext('guia_remision:' || p_clave::text));
    for v_antes_id, v_antes_estado, v_antes_origen, v_antes_destino in
        select g.id, g.estado, g.ubicacion_origen_id, g.ubicacion_destino_id from retail.guias_remision g where g.clave_emision = p_clave for update loop
      exit;
    end loop;
  end if;

  if v_transferencia is not null then
    -- El traslado se bloquea mientras se reserva: dos personas a la vez hacen cola y la segunda encuentra la guía de la primera.
    for v_t_id, v_origen, v_destino, v_t_anulado in
        select t.id, t.ubicacion_origen_id, t.ubicacion_destino_id, t.anulado_en from retail.transferencias t where t.id = v_transferencia for update loop
      exit;
    end loop;
    if v_t_id is null then
      raise exception 'No encontramos ese traslado';
    end if;
    if p_guia_id is null then
      for v_antes_id, v_antes_estado in select g.id, g.estado from retail.guias_remision g where g.transferencia_id = v_transferencia for update loop
        exit;
      end loop;
    end if;
  else
    if v_antes_id is not null and p_ubicacion_origen_id is not null and p_ubicacion_origen_id <> v_antes_origen then
      raise exception 'La sede que envía no se cambia: la serie de la guía es suya';
    end if;
    v_origen := coalesce(v_antes_origen, p_ubicacion_origen_id);
    v_destino := coalesce(p_ubicacion_destino_id, v_antes_destino);
    if v_origen is null or v_destino is null then
      raise exception 'Elige de qué sede sale la caja y a cuál llega';
    end if;
    if v_origen = v_destino then
      raise exception 'La sede que envía y la que recibe no pueden ser la misma';
    end if;
  end if;

  if not (retail.fn_es_lider() or retail.fn_puede_operar_ubicacion(v_origen)) then
    raise exception 'Solo la sede que envía, o un líder, puede emitir esta guía' using errcode = '42501';
  end if;
  if v_t_anulado is not null then
    raise exception 'Este traslado está anulado: no lleva guía';
  end if;

  -- Una guía que ya está en manos de SUNAT (enviada o aceptada) no se toca: se devuelve tal cual.
  if v_antes_id is not null and v_antes_estado in ('enviado', 'aceptado') then
    return v_antes_id;
  end if;

  -- 2. Lo que se valida, con las frases de la hoja.
  if p_modalidad is null or p_modalidad not in ('01', '02') then
    raise exception 'Elige cómo viaja la caja: con una empresa de transporte o en vehículo propio';
  end if;
  if p_fecha is null or p_fecha < v_hoy then
    raise exception '%', case when p_modalidad = '01' then 'La fecha en que se entrega la caja al transportista no puede ser anterior a hoy'
                              else 'La fecha en que sale la caja no puede ser anterior a hoy' end;
  end if;
  if p_fecha > v_hoy + 1 then
    raise exception '%', case when p_modalidad = '01' then 'La caja se entrega hoy o mañana: la guía no vale para después'
                              else 'La caja sale hoy o mañana: la guía no vale para después' end;
  end if;
  -- «NaN» es mayor que cualquier número para Postgres, y 0.0004 se guardaría como 0.
  if p_peso_bruto is null or p_peso_bruto = 'NaN'::numeric or p_peso_bruto < 0.001 then
    raise exception 'Falta el peso de la caja en kilos';
  end if;
  if p_peso_bruto >= 100000 then
    raise exception 'Ese peso no parece una caja';
  end if;
  if p_bultos is null or p_bultos < 1 then
    raise exception 'Falta cuántos bultos van';
  end if;
  if p_bultos >= 10000 then
    raise exception 'Esos bultos no parecen una caja';
  end if;
  if length(btrim(coalesce(p_observaciones, ''))) > 250 then
    raise exception 'La nota no puede pasar de 250 letras';
  end if;

  if p_modalidad = '01' then
    for v_tr in select t.ruc, t.razon_social, t.numero_registro_mtc, t.numero_autorizacion, t.codigo_entidad_autorizadora
                  from retail.transportistas t where t.ruc = p_transportista_ruc and t.activo loop
      exit;
    end loop;
    if v_tr.ruc is null then
      raise exception 'Ese transportista no está registrado' using hint = 'transportista_desconocido';
    end if;
    v_transportista_ruc := v_tr.ruc;
    v_transportista := jsonb_build_object('ruc', v_tr.ruc, 'denominacion', v_tr.razon_social, 'numero_registro_mtc', v_tr.numero_registro_mtc,
                                          'numero_autorizacion', v_tr.numero_autorizacion, 'codigo_entidad_autorizadora', v_tr.codigo_entidad_autorizadora);
  else
    for v_ve in select v.placa, v.categoria_m1_l from retail.vehiculos v where v.placa = v_placa and v.activo loop
      exit;
    end loop;
    if v_ve.placa is null then
      raise exception 'Ese vehículo no está registrado' using hint = 'vehiculo_desconocido';
    end if;
    for v_co in select c.tipo_documento, c.numero_documento, c.nombres, c.apellidos, c.licencia
                  from retail.conductores c where c.numero_documento = upper(btrim(coalesce(p_conductor_documento, ''))) and c.activo loop
      exit;
    end loop;
    if v_co.numero_documento is null then
      raise exception 'Ese conductor no está registrado' using hint = 'conductor_desconocido';
    end if;
    v_vehiculo := jsonb_build_object('placa', v_ve.placa);
    v_m1_l := v_ve.categoria_m1_l;
    v_conductor := jsonb_build_object('tipo_documento', v_co.tipo_documento, 'numero_documento', v_co.numero_documento,
                                      'nombres', v_co.nombres, 'apellidos', v_co.apellidos, 'licencia', v_co.licencia);
  end if;

  for v_empresa in select c.ruc, c.razon_social from retail.configuracion_empresa c limit 1 loop
    exit;
  end loop;
  if v_empresa.ruc is null or v_empresa.ruc !~ '^[0-9]{11}$' or btrim(coalesce(v_empresa.razon_social, '')) = '' then
    raise exception 'Faltan el RUC y el nombre de la empresa en la configuración' using hint = 'empresa_sin_datos';
  end if;

  for v_partida in select u.nombre, f.direccion, f.ubigeo, f.codigo_establecimiento
                     from retail.ubicaciones u left join retail.ubicacion_datos_fiscales f on f.ubicacion_id = u.id
                    where u.id = v_origen loop
    exit;
  end loop;
  if coalesce(v_partida.direccion, '') = '' or coalesce(v_partida.ubigeo, '') !~ '^[0-9]{6}$'
     or coalesce(v_partida.codigo_establecimiento, '') !~ '^[0-9]{4}$' then
    raise exception 'A la sede % le faltan la dirección, el ubigeo o el código de establecimiento para la guía', coalesce(v_partida.nombre, 'elegida')
      using hint = 'sede_sin_datos_de_guia';
  end if;

  for v_llegada in select u.nombre, f.direccion, f.ubigeo, f.codigo_establecimiento
                     from retail.ubicaciones u left join retail.ubicacion_datos_fiscales f on f.ubicacion_id = u.id
                    where u.id = v_destino loop
    exit;
  end loop;
  if coalesce(v_llegada.direccion, '') = '' or coalesce(v_llegada.ubigeo, '') !~ '^[0-9]{6}$'
     or coalesce(v_llegada.codigo_establecimiento, '') !~ '^[0-9]{4}$' then
    raise exception 'A la sede % le faltan la dirección, el ubigeo o el código de establecimiento para la guía', coalesce(v_llegada.nombre, 'elegida')
      using hint = 'sede_sin_datos_de_guia';
  end if;

  -- 3. Lo que va. Del traslado: una línea por prenda. Sin traslado: una línea por categoría (Felipe 2026-12-16).
  if v_transferencia is not null then
    v_items := (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'codigo_interno', coalesce(va.codigo, va.sku, left(va.id::text, 8)),
                 'descripcion', btrim(p.referencia || coalesce(' ' || co.nombre, '') || coalesce(' talla ' || ta.valor, '')),
                 'unidad_de_medida', 'NIU',
                 'cantidad', x.cantidad)
               order by p.referencia, va.codigo), '[]'::jsonb)
        from (select ti.variante_id, sum(ti.cantidad)::integer as cantidad
                from retail.transferencia_items ti where ti.transferencia_id = v_transferencia group by ti.variante_id) x
        join retail.variantes va on va.id = x.variante_id
        join retail.productos p on p.id = va.producto_id
        left join retail.colores co on co.codigo = va.color_codigo
        left join retail.tallas ta on ta.id = va.talla_id);
    if jsonb_array_length(v_items) = 0 then
      raise exception 'Este traslado no tiene prendas: no hay nada que declarar en la guía';
    end if;
  elsif p_lineas is null and v_antes_id is not null then
    -- Corregir sin decir las líneas (volver a enviar otro día): se quedan las que tenía.
    v_items := (select g.items from retail.guias_remision g where g.id = v_antes_id);
  else
    if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then
      raise exception 'Agrega al menos una categoría con su cantidad';
    end if;
    if jsonb_array_length(p_lineas) > 50 then
      raise exception 'Una guía lleva como mucho 50 líneas';
    end if;
    if exists (select 1 from jsonb_array_elements(p_lineas) l
                where jsonb_typeof(l) <> 'object' or coalesce(l ->> 'cantidad', '') !~ '^[0-9]{1,5}$' or (l ->> 'cantidad')::integer < 1) then
      -- El mismo tope de la hoja (/chaos 2026-12-16: la base aceptaba 999 999).
      raise exception 'Cada categoría lleva una cantidad de 1 a 99999';
    end if;
    if exists (select 1 from jsonb_array_elements(p_lineas) l
                 left join retail.categorias c on c.id::text = l ->> 'categoria_id' and c.activo
                where c.id is null) then
      raise exception 'Una de las categorías ya no existe';
    end if;
    v_items := (
      select jsonb_agg(jsonb_build_object('codigo_interno', coalesce(c.prefijo, left(c.id::text, 8)), 'descripcion', c.nombre,
                                          'unidad_de_medida', 'NIU', 'cantidad', x.cantidad, 'categoria_id', c.id) order by c.nombre)
        from (select l ->> 'categoria_id' as categoria_id, sum((l ->> 'cantidad')::integer)::integer as cantidad
                from jsonb_array_elements(p_lineas) l group by 1) x
        join retail.categorias c on c.id::text = x.categoria_id);
  end if;

  -- 4. Pendiente o rechazada: se corrige lo que dirá, con el mismo número y sin tocar la serie. Se emite HOY.
  if v_antes_id is not null then
    update retail.guias_remision
       set fecha_emision = v_hoy,
           ubicacion_destino_id = v_destino,
           modalidad_transporte = p_modalidad,
           fecha_entrega_transportista = case when p_modalidad = '01' then p_fecha end,
           fecha_inicio_traslado = case when p_modalidad = '02' then p_fecha end,
           transportista_ruc = v_transportista_ruc,
           transportista = v_transportista,
           vehiculo = v_vehiculo,
           conductor = v_conductor,
           vehiculo_m1_l = v_m1_l,
           destinatario = jsonb_build_object('tipo_de_documento', '6', 'numero_de_documento', v_empresa.ruc, 'denominacion', v_empresa.razon_social,
                                             'direccion', v_llegada.direccion),
           punto_partida = jsonb_build_object('sede', v_partida.nombre, 'ubigeo', v_partida.ubigeo, 'direccion', v_partida.direccion,
                                              'codigo_establecimiento', v_partida.codigo_establecimiento),
           punto_llegada = jsonb_build_object('sede', v_llegada.nombre, 'ubigeo', v_llegada.ubigeo, 'direccion', v_llegada.direccion,
                                              'codigo_establecimiento', v_llegada.codigo_establecimiento),
           items = v_items, peso_bruto_total = p_peso_bruto, numero_bultos = p_bultos,
           observaciones = nullif(btrim(p_observaciones), ''), updated_at = now()
     where id = v_antes_id;
    return v_antes_id;
  end if;

  -- 5. El número: la fila de la serie se bloquea hasta el final, como en los comprobantes.
  for v_serie, v_numero in select sg.serie, sg.siguiente_numero from retail.series_guias sg where sg.ubicacion_id = v_origen for update loop
    exit;
  end loop;
  if v_serie is null then
    raise exception 'La sede % no tiene serie de guías', v_partida.nombre using hint = 'sede_sin_serie_de_guia';
  end if;
  update retail.series_guias set siguiente_numero = v_numero + 1, updated_at = now() where ubicacion_id = v_origen;

  insert into retail.guias_remision (
    transferencia_id, clave_emision, ubicacion_origen_id, ubicacion_destino_id, serie, numero, fecha_emision, modalidad_transporte,
    fecha_entrega_transportista, fecha_inicio_traslado, transportista_ruc, transportista, vehiculo, conductor, vehiculo_m1_l,
    destinatario, punto_partida, punto_llegada, items, peso_bruto_total, numero_bultos, observaciones, creado_por)
  values (
    v_transferencia, case when v_transferencia is null then p_clave end, v_origen, v_destino, v_serie, v_numero, v_hoy, p_modalidad,
    case when p_modalidad = '01' then p_fecha end, case when p_modalidad = '02' then p_fecha end,
    v_transportista_ruc, v_transportista, v_vehiculo, v_conductor, v_m1_l,
    jsonb_build_object('tipo_de_documento', '6', 'numero_de_documento', v_empresa.ruc, 'denominacion', v_empresa.razon_social,
                       'direccion', v_llegada.direccion),
    jsonb_build_object('sede', v_partida.nombre, 'ubigeo', v_partida.ubigeo, 'direccion', v_partida.direccion,
                       'codigo_establecimiento', v_partida.codigo_establecimiento),
    jsonb_build_object('sede', v_llegada.nombre, 'ubigeo', v_llegada.ubigeo, 'direccion', v_llegada.direccion,
                       'codigo_establecimiento', v_llegada.codigo_establecimiento),
    v_items, p_peso_bruto, p_bultos, nullif(btrim(p_observaciones), ''), v_actor)
  returning id into v_guia;

  return v_guia;
end;
$$;
revoke all on function retail.reservar_guia_remision(uuid, uuid, uuid, uuid, jsonb, text, text, text, text, date, numeric, integer, text, uuid) from public, anon;
grant execute on function retail.reservar_guia_remision(uuid, uuid, uuid, uuid, jsonb, text, text, text, text, date, numeric, integer, text, uuid) to authenticated;

-- La de antes, para la web publicada hasta que llegue la nueva: una guía de traslado con transporte público.
create or replace function retail.reservar_guia_traslado(
  p_transferencia_id uuid, p_transportista_ruc text, p_fecha_entrega date,
  p_peso_bruto numeric, p_bultos integer, p_observaciones text default null
) returns uuid
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
begin
  return retail.reservar_guia_remision(
    p_transferencia_id => p_transferencia_id, p_modalidad => '01', p_transportista_ruc => p_transportista_ruc, p_fecha => p_fecha_entrega,
    p_peso_bruto => p_peso_bruto, p_bultos => p_bultos, p_observaciones => p_observaciones);
end;
$$;
revoke all on function retail.reservar_guia_traslado(uuid, text, date, numeric, integer, text) from public, anon;
grant execute on function retail.reservar_guia_traslado(uuid, text, date, numeric, integer, text) to authenticated;

-- ---------- 7. Leer una guía por su id, y la lista de guías ----------
create or replace function retail.fn_guia_remision(p_guia_id uuid)
returns setof retail.guias_remision
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select g.* from retail.guias_remision g
   where g.id = p_guia_id and (retail.fn_es_lider() or retail.fn_puede_operar_ubicacion(g.ubicacion_origen_id))
$$;
revoke all on function retail.fn_guia_remision(uuid) from public, anon;
grant execute on function retail.fn_guia_remision(uuid) to authenticated;

-- Las guías que esta cuenta puede ver (las de las sedes que envía, o todas si es líder), las más nuevas primero.
create or replace function retail.fn_guias_remision(p_limite integer default 100)
returns table (
  id uuid, serie text, numero integer, estado text, entorno_transmision text, fecha_emision date, modalidad_transporte text,
  transferencia_id uuid, traslado_numero integer, origen text, destino text, unidades integer, created_at timestamptz
)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select g.id, g.serie, g.numero, g.estado, g.entorno_transmision, g.fecha_emision, g.modalidad_transporte,
         g.transferencia_id, t.numero, g.punto_partida ->> 'sede', g.punto_llegada ->> 'sede',
         (select coalesce(sum((i ->> 'cantidad')::integer), 0)::integer from jsonb_array_elements(g.items) i), g.created_at
    from retail.guias_remision g
    left join retail.transferencias t on t.id = g.transferencia_id
   where retail.fn_es_lider() or retail.fn_puede_operar_ubicacion(g.ubicacion_origen_id)
   order by g.created_at desc
   limit least(greatest(coalesce(p_limite, 100), 1), 500)
$$;
revoke all on function retail.fn_guias_remision(integer) from public, anon;
grant execute on function retail.fn_guias_remision(integer) to authenticated;
