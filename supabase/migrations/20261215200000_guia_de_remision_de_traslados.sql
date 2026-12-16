-- ============================================================================
-- 20261215200000 — Guía de remisión electrónica de un traslado (ADR-0745)
--
-- EL PROBLEMA PRIMERO. Cuando el Taller manda una caja a una tienda, la ley pide una guía de remisión que viaje con la caja. Hoy esa guía
-- se saca a mano en el portal de SUNAT y el ERP no sabe que existe: el traslado se mueve en el sistema y la guía vive en otro lado, sin
-- ningún enlace entre las dos. Esta migración le da al ERP dónde guardar la guía de cada traslado (la serie, el número, a quién se la lleva,
-- qué dijo SUNAT) para que Lucode la emita desde aquí.
--
-- CONTRATO (Liskov)
--   PROMETE: un traslado tiene, como mucho, UNA guía (`guias_remision.transferencia_id` es único). Pedirla dos veces (doble clic, dos
--            cuentas a la vez) devuelve la misma guía y no gasta otro número. Si todavía no salió a SUNAT, o SUNAT la rechazó, pedirla de
--            nuevo con otros datos la CORRIGE con el mismo número (como un comprobante rechazado); una ya enviada o aceptada no se toca. El número sale de `series_guias` con `for update`, igual que
--            los comprobantes, y `(serie, numero)` no se repite. Lo que la guía dice (de dónde sale, adónde llega, qué lleva, quién la
--            transporta) se COPIA al emitirla: si mañana cambia la dirección de una sede o el nombre de una prenda, la guía ya emitida no
--            se reescribe. Una guía que SUNAT aceptó no retrocede (ADR-0386). La respuesta de SUNAT la escribe SOLO el servidor.
--   ASUME:   los traslados no se tocan: `iniciar_traslado` y `transferencias` quedan como están (principio 1, núcleo estable). La guía es un
--            documento que CUELGA de un traslado, como `comprobantes` cuelga de `ventas`. Taller y tiendas son un solo RUC (Felipe,
--            2026-12-15): el destinatario de la guía es la misma empresa y el motivo es siempre «04, traslado entre establecimientos de la
--            misma empresa»; el transporte es siempre público (Marvisur u otro courier).
--   NO HACE: no frena ni cambia un traslado (si SUNAT o Lucode no responden, la caja ya salió: la guía queda pendiente y se reintenta); no
--            anula guías (SUNAT no las da de baja como una boleta: se emite otra, queda en BACKLOG); no maneja vehículo propio (conductor y
--            placa, BACKLOG); no habla con Lucode (eso lo hace el servidor, `apps/web/lib/transmitir-guia.ts`).
--
-- ESTADOS IMPOSIBLES QUE CIERRA
--   · Dos guías para el mismo traslado — llave única.
--   · Dos guías con el mismo número — `unique (serie, numero)` y el `for update` de la serie.
--   · Una guía de un traslado ajeno: solo la sede que envía o un líder la pide; la sede que RECIBE no la lee (cuenta a ciegas, ADR-0239).
--   · Una guía sin dirección, sin ubigeo o sin código de establecimiento — la reserva frena antes de gastar el número.
--   · Una guía aceptada que vuelve a «rechazada» o «pendiente» — la función no la baja.
--   · Que una cuenta de tienda escriba lo que SUNAT respondió — las tablas no se tocan por la API y esa función es solo del servidor.
--
-- DECIDÍ tablas nuevas en vez de ensanchar `series_comprobantes` (su check solo admite cuatro tipos y está en uso en producción) y en vez
-- de agregar columnas a `transferencias` (es del núcleo del stock y las usan todos los traslados). Y DESCARTÉ guardar solo el número de
-- guía en el traslado como `envios.numero_guia`: ese es el papel que trae el courier de FUERA, no la guía que CAYLA emite.
-- SE ROMPE SI una sede manda mercadería sin que alguien emita su guía: el sistema lo muestra («Falta guía») pero no lo impide, a propósito.
--
-- CÓMO VERIFICAR. pnpm pruebas:guia-de-remision-traslados
-- CÓMO SE PEGA. En DOS PARTES, en orden, cada una con su `lock_timeout` y repetible. La 1 es un `alter` de `ubicacion_datos_fiscales`
-- (tabla en uso); la 2 son tablas nuevas y funciones, sin una sola política (las tablas solo se leen por funciones `security definer`).
-- Después de pegar, cargar los datos: `registrar_datos_de_sede_para_guia` y `registrar_serie_guia` por sede, y `registrar_transportista`.
-- ============================================================================
set search_path = retail, public, extensions;

-- ===== PARTE 1 · el código de establecimiento de cada sede =====
set lock_timeout = '3s';

-- El código de 4 dígitos del establecimiento anexo, tal como sale de la consulta RUC de SUNAT («0000» es el domicilio fiscal). Lucode lo
-- pide en el punto de partida y en el de llegada de una guía entre establecimientos.
alter table retail.ubicacion_datos_fiscales
  add column if not exists codigo_establecimiento text
  check (codigo_establecimiento is null or codigo_establecimiento ~ '^[0-9]{4}$');

comment on column retail.ubicacion_datos_fiscales.codigo_establecimiento is
  'Código de 4 dígitos del establecimiento anexo en el RUC (consulta RUC de SUNAT). Lo pide Lucode en la guía de remisión (ADR-0745).';

-- ===== PARTE 2 · las guías, sus series y sus transportistas =====
set lock_timeout = '3s';

-- ---------- 1. Quién transporta (Marvisur casi siempre) ----------
create table if not exists retail.transportistas (
  ruc text primary key check (ruc ~ '^[0-9]{11}$'),
  razon_social text not null check (btrim(razon_social) <> ''),
  -- Lo que el padrón de SUNAT NO trae y Lucode pudiera pedir de una empresa de transporte público. Opcionales: se llenan si Lucode los exige.
  numero_registro_mtc text check (numero_registro_mtc is null or btrim(numero_registro_mtc) <> ''),
  numero_autorizacion text check (numero_autorizacion is null or btrim(numero_autorizacion) <> ''),
  codigo_entidad_autorizadora text check (codigo_entidad_autorizadora is null or btrim(codigo_entidad_autorizadora) <> ''),
  predeterminado boolean not null default false,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transportistas_predeterminado_activo check (not predeterminado or activo)
);
-- Un solo predeterminado: el que ya viene elegido en la hoja de la guía.
create unique index if not exists transportistas_un_predeterminado on retail.transportistas ((true)) where predeterminado;
alter table retail.transportistas enable row level security;
revoke all on retail.transportistas from public, anon, authenticated;
comment on table retail.transportistas is
  'Empresas de transporte público que llevan los traslados (Marvisur casi siempre). Se lee y se escribe por funciones, no por la API de tablas (ADR-0745).';

-- ---------- 2. El contador de guías de cada sede que envía ----------
create table if not exists retail.series_guias (
  ubicacion_id uuid primary key references retail.ubicaciones(id),
  -- Serie de guía de remisión remitente electrónica: «T» y tres letras o números (T001).
  serie text not null check (serie ~ '^T[A-Z0-9]{3}$'),
  siguiente_numero integer not null default 1 check (siguiente_numero > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Dos sedes con la misma serie se pisarían el correlativo.
  constraint series_guias_serie_unica unique (serie)
);
alter table retail.series_guias enable row level security;
revoke all on retail.series_guias from public, anon, authenticated;
comment on table retail.series_guias is
  'La serie y el correlativo de guías de remisión de cada sede que envía. Una fila por sede; el número se toma con for update (ADR-0745).';

-- ---------- 3. La guía de un traslado ----------
create table if not exists retail.guias_remision (
  id uuid primary key default gen_random_uuid(),
  -- UN traslado, UNA guía. Sin `on delete`: un traslado con guía no se borra (y los traslados no se borran).
  transferencia_id uuid not null unique references retail.transferencias(id),
  ubicacion_origen_id uuid not null references retail.ubicaciones(id),
  serie text not null,
  numero integer not null check (numero > 0),
  -- Día de emisión en hora de Lima, fijado al reservar: un reintento al día siguiente no cambia el día en que se emitió.
  fecha_emision date not null,
  motivo_traslado text not null default '04' check (motivo_traslado = '04'),
  modalidad_transporte text not null default '01' check (modalidad_transporte = '01'),
  fecha_entrega_transportista date not null,
  transportista_ruc text not null references retail.transportistas(ruc),
  -- Las copias de lo que dijo la guía al emitirse (ver CONTRATO): nada de esto se reescribe si cambia la fuente.
  transportista jsonb not null,
  destinatario jsonb not null,
  punto_partida jsonb not null,
  punto_llegada jsonb not null,
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  peso_bruto_total numeric(12, 3) not null check (peso_bruto_total > 0 and peso_bruto_total < 100000),
  numero_bultos integer not null check (numero_bultos > 0 and numero_bultos < 10000),
  observaciones text check (observaciones is null or length(observaciones) <= 250),
  -- Lo de SUNAT: dónde va la guía en su camino y qué respondió.
  estado text not null default 'pendiente' check (estado in ('pendiente', 'enviado', 'aceptado', 'rechazado')),
  entorno_transmision text check (entorno_transmision in ('sandbox', 'produccion')),
  hash text,
  xml_url text,
  cdr_url text,
  pdf_url text,
  respuesta_lucode jsonb,
  motivo_rechazo text,
  intentos_transmision integer not null default 0 check (intentos_transmision >= 0),
  ultimo_intento_en timestamptz,
  ultimo_error text,
  creado_por uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint guias_remision_serie_numero_unico unique (serie, numero)
);
create index if not exists guias_remision_origen_idx on retail.guias_remision (ubicacion_origen_id, created_at desc);
alter table retail.guias_remision enable row level security;
revoke all on retail.guias_remision from public, anon, authenticated;
comment on table retail.guias_remision is
  'La guía de remisión electrónica de un traslado entre sedes: una por traslado, con lo que dijo al emitirse y lo que respondió SUNAT (ADR-0745).';

-- ---------- 4. Cargar los datos de una sede para sus guías (solo un líder) ----------
create or replace function retail.registrar_datos_de_sede_para_guia(
  p_ubicacion_id uuid, p_codigo_establecimiento text, p_direccion text, p_ubigeo text
) returns void
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
begin
  perform retail.fn_actor_persona_id(true);
  if not retail.fn_es_lider() then
    raise exception 'Solo un líder puede cargar los datos de una sede para sus guías' using errcode = '42501';
  end if;
  if p_codigo_establecimiento is null or p_codigo_establecimiento !~ '^[0-9]{4}$' then
    raise exception 'El código de establecimiento son 4 números (el 0000 es el domicilio fiscal)';
  end if;
  if p_ubigeo is null or p_ubigeo !~ '^[0-9]{6}$' then
    raise exception 'El ubigeo son 6 números';
  end if;
  if p_direccion is null or btrim(p_direccion) = '' then
    raise exception 'Falta la dirección de la sede';
  end if;
  if not exists (select 1 from retail.ubicaciones u where u.id = p_ubicacion_id) then
    raise exception 'No encontramos esa sede';
  end if;
  insert into retail.ubicacion_datos_fiscales (ubicacion_id, direccion, ubigeo, codigo_establecimiento)
    values (p_ubicacion_id, btrim(p_direccion), p_ubigeo, p_codigo_establecimiento)
    on conflict (ubicacion_id) do update
      set direccion = excluded.direccion, ubigeo = excluded.ubigeo,
          codigo_establecimiento = excluded.codigo_establecimiento, updated_at = now();
end;
$$;
revoke all on function retail.registrar_datos_de_sede_para_guia(uuid, text, text, text) from public, anon;
grant execute on function retail.registrar_datos_de_sede_para_guia(uuid, text, text, text) to authenticated;

-- ---------- 5. Cargar la serie de guías de una sede (solo un líder) ----------
create or replace function retail.registrar_serie_guia(p_ubicacion_id uuid, p_serie text, p_siguiente_numero integer default null)
returns void
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_serie text := upper(btrim(coalesce(p_serie, '')));
  v_actual integer;
begin
  perform retail.fn_actor_persona_id(true);
  if not retail.fn_es_lider() then
    raise exception 'Solo un líder puede registrar la serie de guías de una sede' using errcode = '42501';
  end if;
  if v_serie !~ '^T[A-Z0-9]{3}$' then
    raise exception 'La serie de una guía empieza con T y lleva 4 caracteres (por ejemplo T001)';
  end if;
  if not exists (select 1 from retail.ubicaciones u where u.id = p_ubicacion_id) then
    raise exception 'No encontramos esa sede';
  end if;
  v_actual := (select sg.siguiente_numero from retail.series_guias sg where sg.ubicacion_id = p_ubicacion_id);
  if v_actual is not null and p_siguiente_numero is not null and p_siguiente_numero < v_actual then
    raise exception 'No puedes retroceder el correlativo: va en % y pediste %', v_actual, p_siguiente_numero;
  end if;
  insert into retail.series_guias (ubicacion_id, serie, siguiente_numero)
    values (p_ubicacion_id, v_serie, coalesce(p_siguiente_numero, 1))
    on conflict (ubicacion_id) do update
      set serie = excluded.serie,
          siguiente_numero = coalesce(p_siguiente_numero, retail.series_guias.siguiente_numero),
          updated_at = now();
end;
$$;
revoke all on function retail.registrar_serie_guia(uuid, text, integer) from public, anon;
grant execute on function retail.registrar_serie_guia(uuid, text, integer) to authenticated;

-- ---------- 6. Alta de un transportista (cualquiera con acceso; predeterminado, solo un líder) ----------
create or replace function retail.registrar_transportista(
  p_ruc text, p_razon_social text,
  p_numero_registro_mtc text default null, p_numero_autorizacion text default null, p_codigo_entidad_autorizadora text default null,
  p_predeterminado boolean default false
) returns text
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_ruc text := btrim(coalesce(p_ruc, ''));
begin
  perform retail.fn_actor_persona_id(true);
  if not retail.fn_tiene_acceso_retail() then
    raise exception 'No tienes acceso para registrar un transportista' using errcode = '42501';
  end if;
  if v_ruc !~ '^[0-9]{11}$' then
    raise exception 'El RUC del transportista son 11 números';
  end if;
  if p_razon_social is null or btrim(p_razon_social) = '' then
    raise exception 'Falta el nombre de la empresa de transporte';
  end if;
  if p_predeterminado and not retail.fn_es_lider() then
    raise exception 'Solo un líder puede elegir el transportista que sale por defecto' using errcode = '42501';
  end if;
  if p_predeterminado then
    update retail.transportistas set predeterminado = false, updated_at = now() where predeterminado and ruc <> v_ruc;
  end if;
  insert into retail.transportistas (ruc, razon_social, numero_registro_mtc, numero_autorizacion, codigo_entidad_autorizadora, predeterminado)
    values (v_ruc, btrim(p_razon_social), nullif(btrim(p_numero_registro_mtc), ''), nullif(btrim(p_numero_autorizacion), ''),
            nullif(btrim(p_codigo_entidad_autorizadora), ''), coalesce(p_predeterminado, false))
    on conflict (ruc) do update
      set razon_social = excluded.razon_social,
          numero_registro_mtc = coalesce(excluded.numero_registro_mtc, retail.transportistas.numero_registro_mtc),
          numero_autorizacion = coalesce(excluded.numero_autorizacion, retail.transportistas.numero_autorizacion),
          codigo_entidad_autorizadora = coalesce(excluded.codigo_entidad_autorizadora, retail.transportistas.codigo_entidad_autorizadora),
          predeterminado = retail.transportistas.predeterminado or excluded.predeterminado,
          activo = true,
          updated_at = now();
  return v_ruc;
end;
$$;
revoke all on function retail.registrar_transportista(text, text, text, text, text, boolean) from public, anon;
grant execute on function retail.registrar_transportista(text, text, text, text, text, boolean) to authenticated;

-- ---------- 7. Los transportistas que se ofrecen en la hoja de la guía ----------
create or replace function retail.fn_transportistas_para_guia()
returns table (ruc text, razon_social text, numero_registro_mtc text, numero_autorizacion text, codigo_entidad_autorizadora text, predeterminado boolean)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select t.ruc, t.razon_social, t.numero_registro_mtc, t.numero_autorizacion, t.codigo_entidad_autorizadora, t.predeterminado
    from retail.transportistas t
   where t.activo and retail.fn_tiene_acceso_retail()
   order by t.predeterminado desc, t.razon_social
$$;
revoke all on function retail.fn_transportistas_para_guia() from public, anon;
grant execute on function retail.fn_transportistas_para_guia() to authenticated;

-- ---------- 8. Reservar la guía de un traslado (el número, y lo que dirá) ----------
-- Idempotente: si el traslado ya tiene guía, devuelve esa, sin gastar otro número (doble clic, dos cuentas a la vez). Una guía pendiente o
-- rechazada se corrige con los datos nuevos; una enviada o aceptada vuelve igual.
create or replace function retail.reservar_guia_traslado(
  p_transferencia_id uuid, p_transportista_ruc text, p_fecha_entrega date,
  p_peso_bruto numeric, p_bultos integer, p_observaciones text default null
) returns uuid
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actor uuid;
  v_t record;
  v_guia uuid;
  v_antes record;
  v_tr record;
  v_empresa record;
  v_partida record;
  v_llegada record;
  v_serie text;
  v_numero integer;
  v_items jsonb;
  v_hoy date := retail.fn_hoy_lima();
begin
  v_actor := retail.fn_actor_persona_id(true);

  -- El traslado se bloquea mientras se reserva: dos personas a la vez hacen cola y la segunda encuentra la guía de la primera.
  for v_t in select t.id, t.ubicacion_origen_id, t.ubicacion_destino_id, t.anulado_en
               from retail.transferencias t where t.id = p_transferencia_id for update loop
    exit;
  end loop;
  if v_t.id is null then
    raise exception 'No encontramos ese traslado';
  end if;
  if not (retail.fn_es_lider() or retail.fn_puede_operar_ubicacion(v_t.ubicacion_origen_id)) then
    raise exception 'Solo la sede que envía, o un líder, puede emitir la guía de este traslado' using errcode = '42501';
  end if;
  if v_t.anulado_en is not null then
    raise exception 'Este traslado está anulado: no lleva guía';
  end if;

  -- Una guía que ya está en manos de SUNAT (enviada o aceptada) no se toca: se devuelve tal cual. Una pendiente o rechazada se corrige abajo.
  for v_antes in select g.id, g.estado from retail.guias_remision g where g.transferencia_id = p_transferencia_id loop
    exit;
  end loop;
  if v_antes.id is not null and v_antes.estado in ('enviado', 'aceptado') then
    return v_antes.id;
  end if;

  if p_fecha_entrega is null or p_fecha_entrega < v_hoy then
    raise exception 'La fecha en que se entrega la caja al transportista no puede ser anterior a hoy';
  end if;
  if p_peso_bruto is null or p_peso_bruto <= 0 then
    raise exception 'Falta el peso de la caja en kilos';
  end if;
  if p_bultos is null or p_bultos < 1 then
    raise exception 'Falta cuántos bultos van';
  end if;

  for v_tr in select t.ruc, t.razon_social, t.numero_registro_mtc, t.numero_autorizacion, t.codigo_entidad_autorizadora
                from retail.transportistas t where t.ruc = p_transportista_ruc and t.activo loop
    exit;
  end loop;
  if v_tr.ruc is null then
    raise exception 'Ese transportista no está registrado' using hint = 'transportista_desconocido';
  end if;

  for v_empresa in select c.ruc, c.razon_social from retail.configuracion_empresa c limit 1 loop
    exit;
  end loop;
  if v_empresa.ruc is null or v_empresa.ruc !~ '^[0-9]{11}$' or btrim(coalesce(v_empresa.razon_social, '')) = '' then
    raise exception 'Faltan el RUC y el nombre de la empresa en la configuración' using hint = 'empresa_sin_datos';
  end if;

  for v_partida in select u.nombre, f.direccion, f.ubigeo, f.codigo_establecimiento
                     from retail.ubicaciones u left join retail.ubicacion_datos_fiscales f on f.ubicacion_id = u.id
                    where u.id = v_t.ubicacion_origen_id loop
    exit;
  end loop;
  if coalesce(v_partida.direccion, '') = '' or coalesce(v_partida.ubigeo, '') !~ '^[0-9]{6}$'
     or coalesce(v_partida.codigo_establecimiento, '') !~ '^[0-9]{4}$' then
    raise exception 'A la sede % le faltan la dirección, el ubigeo o el código de establecimiento para la guía', v_partida.nombre
      using hint = 'sede_sin_datos_de_guia';
  end if;

  for v_llegada in select u.nombre, f.direccion, f.ubigeo, f.codigo_establecimiento
                     from retail.ubicaciones u left join retail.ubicacion_datos_fiscales f on f.ubicacion_id = u.id
                    where u.id = v_t.ubicacion_destino_id loop
    exit;
  end loop;
  if coalesce(v_llegada.direccion, '') = '' or coalesce(v_llegada.ubigeo, '') !~ '^[0-9]{6}$'
     or coalesce(v_llegada.codigo_establecimiento, '') !~ '^[0-9]{4}$' then
    raise exception 'A la sede % le faltan la dirección, el ubigeo o el código de establecimiento para la guía', v_llegada.nombre
      using hint = 'sede_sin_datos_de_guia';
  end if;

  -- Las prendas que van, una línea por prenda (una variante repetida en el traslado se suma).
  v_items := (
    select coalesce(jsonb_agg(
             jsonb_build_object(
               'codigo_interno', coalesce(va.codigo, va.sku, left(va.id::text, 8)),
               'descripcion', btrim(p.referencia || coalesce(' ' || co.nombre, '') || coalesce(' talla ' || ta.valor, '')),
               'unidad_de_medida', 'NIU',
               'cantidad', x.cantidad)
             order by p.referencia, va.codigo), '[]'::jsonb)
      from (select ti.variante_id, sum(ti.cantidad)::integer as cantidad
              from retail.transferencia_items ti where ti.transferencia_id = p_transferencia_id group by ti.variante_id) x
      join retail.variantes va on va.id = x.variante_id
      join retail.productos p on p.id = va.producto_id
      left join retail.colores co on co.codigo = va.color_codigo
      left join retail.tallas ta on ta.id = va.talla_id);
  if jsonb_array_length(v_items) = 0 then
    raise exception 'Este traslado no tiene prendas: no hay nada que declarar en la guía';
  end if;

  -- Pendiente o rechazada: se corrige lo que dirá, con el mismo número y sin tocar la serie.
  if v_antes.id is not null then
    update retail.guias_remision
       set fecha_entrega_transportista = p_fecha_entrega,
           transportista_ruc = v_tr.ruc,
           transportista = jsonb_build_object('ruc', v_tr.ruc, 'denominacion', v_tr.razon_social, 'numero_registro_mtc', v_tr.numero_registro_mtc,
                                              'numero_autorizacion', v_tr.numero_autorizacion, 'codigo_entidad_autorizadora', v_tr.codigo_entidad_autorizadora),
           destinatario = jsonb_build_object('tipo_de_documento', '6', 'numero_de_documento', v_empresa.ruc, 'denominacion', v_empresa.razon_social,
                                             'direccion', v_llegada.direccion),
           punto_partida = jsonb_build_object('sede', v_partida.nombre, 'ubigeo', v_partida.ubigeo, 'direccion', v_partida.direccion,
                                              'codigo_establecimiento', v_partida.codigo_establecimiento),
           punto_llegada = jsonb_build_object('sede', v_llegada.nombre, 'ubigeo', v_llegada.ubigeo, 'direccion', v_llegada.direccion,
                                              'codigo_establecimiento', v_llegada.codigo_establecimiento),
           items = v_items, peso_bruto_total = p_peso_bruto, numero_bultos = p_bultos,
           observaciones = nullif(btrim(p_observaciones), ''), updated_at = now()
     where id = v_antes.id;
    return v_antes.id;
  end if;

  -- El número: la fila de la serie se bloquea hasta el final, como en los comprobantes.
  for v_serie, v_numero in select sg.serie, sg.siguiente_numero from retail.series_guias sg
                            where sg.ubicacion_id = v_t.ubicacion_origen_id for update loop
    exit;
  end loop;
  if v_serie is null then
    raise exception 'La sede % no tiene serie de guías', v_partida.nombre using hint = 'sede_sin_serie_de_guia';
  end if;
  update retail.series_guias set siguiente_numero = v_numero + 1, updated_at = now() where ubicacion_id = v_t.ubicacion_origen_id;

  insert into retail.guias_remision (
    transferencia_id, ubicacion_origen_id, serie, numero, fecha_emision, fecha_entrega_transportista,
    transportista_ruc, transportista, destinatario, punto_partida, punto_llegada, items,
    peso_bruto_total, numero_bultos, observaciones, creado_por)
  values (
    p_transferencia_id, v_t.ubicacion_origen_id, v_serie, v_numero, v_hoy, p_fecha_entrega,
    v_tr.ruc,
    jsonb_build_object('ruc', v_tr.ruc, 'denominacion', v_tr.razon_social, 'numero_registro_mtc', v_tr.numero_registro_mtc,
                       'numero_autorizacion', v_tr.numero_autorizacion, 'codigo_entidad_autorizadora', v_tr.codigo_entidad_autorizadora),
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
revoke all on function retail.reservar_guia_traslado(uuid, text, date, numeric, integer, text) from public, anon;
grant execute on function retail.reservar_guia_traslado(uuid, text, date, numeric, integer, text) to authenticated;

-- ---------- 9. Leer la guía de un traslado (la sede que envía y los líderes; la que recibe, no) ----------
create or replace function retail.fn_guia_del_traslado(p_transferencia_id uuid)
returns setof retail.guias_remision
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select g.*
    from retail.guias_remision g
   where g.transferencia_id = p_transferencia_id
     and (retail.fn_es_lider() or retail.fn_puede_operar_ubicacion(g.ubicacion_origen_id))
$$;
revoke all on function retail.fn_guia_del_traslado(uuid) from public, anon;
grant execute on function retail.fn_guia_del_traslado(uuid) to authenticated;

-- ---------- 10. Los traslados que salieron y todavía no tienen guía ----------
-- Solo cuentan los que salieron DESPUÉS de que su sede tuvo serie de guías: los de antes (con guía hecha en el portal) no se reclaman.
create or replace function retail.fn_traslados_sin_guia()
returns table (transferencia_id uuid, numero integer, ubicacion_origen_id uuid, ubicacion_destino_id uuid, created_at timestamptz)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select t.id, t.numero, t.ubicacion_origen_id, t.ubicacion_destino_id, t.created_at
    from retail.transferencias t
    join retail.series_guias sg on sg.ubicacion_id = t.ubicacion_origen_id and t.created_at >= sg.created_at
   where t.anulado_en is null
     and not exists (select 1 from retail.guias_remision g where g.transferencia_id = t.id)
     and (retail.fn_es_lider() or retail.fn_puede_operar_ubicacion(t.ubicacion_origen_id))
   order by t.created_at
$$;
revoke all on function retail.fn_traslados_sin_guia() from public, anon;
grant execute on function retail.fn_traslados_sin_guia() to authenticated;

-- ---------- 11. Lo que respondió SUNAT (solo el servidor) ----------
-- Una guía aceptada no retrocede (ADR-0386): si llega otra respuesta para una guía ya aceptada, se ignora.
create or replace function retail.actualizar_transmision_guia(
  p_guia_id uuid, p_estado text, p_entorno text, p_respuesta jsonb default null,
  p_hash text default null, p_xml_url text default null, p_cdr_url text default null, p_pdf_url text default null,
  p_motivo_rechazo text default null
) returns void
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actual text;
begin
  if p_estado not in ('enviado', 'aceptado', 'rechazado') then
    raise exception 'El estado % no es una respuesta de SUNAT', p_estado;
  end if;
  if p_entorno not in ('sandbox', 'produccion') then
    raise exception 'El entorno % no existe', p_entorno;
  end if;
  v_actual := (select g.estado from retail.guias_remision g where g.id = p_guia_id for update);
  if v_actual is null then
    raise exception 'No encontramos esa guía';
  end if;
  if v_actual = 'aceptado' and p_estado <> 'aceptado' then
    return;
  end if;
  update retail.guias_remision
     set estado = p_estado,
         entorno_transmision = p_entorno,
         respuesta_lucode = coalesce(p_respuesta, respuesta_lucode),
         hash = coalesce(p_hash, hash),
         xml_url = coalesce(p_xml_url, xml_url),
         cdr_url = coalesce(p_cdr_url, cdr_url),
         pdf_url = coalesce(p_pdf_url, pdf_url),
         motivo_rechazo = case when p_estado = 'rechazado' then p_motivo_rechazo else null end,
         intentos_transmision = intentos_transmision + 1,
         ultimo_intento_en = now(),
         ultimo_error = null,
         updated_at = now()
   where id = p_guia_id;
end;
$$;
revoke all on function retail.actualizar_transmision_guia(uuid, text, text, jsonb, text, text, text, text, text) from public, anon, authenticated;
grant execute on function retail.actualizar_transmision_guia(uuid, text, text, jsonb, text, text, text, text, text) to service_role;

-- Un intento que no llegó a SUNAT (Lucode no respondió, token inválido…): la guía sigue pendiente y queda dicho por qué.
create or replace function retail.registrar_fallo_transmision_guia(p_guia_id uuid, p_error text)
returns void
language sql
security definer
set search_path = retail, public, extensions
as $$
  update retail.guias_remision
     set intentos_transmision = intentos_transmision + 1,
         ultimo_intento_en = now(),
         ultimo_error = left(coalesce(p_error, 'Sin detalle'), 500),
         updated_at = now()
   where id = p_guia_id and estado <> 'aceptado'
$$;
revoke all on function retail.registrar_fallo_transmision_guia(uuid, text) from public, anon, authenticated;
grant execute on function retail.registrar_fallo_transmision_guia(uuid, text) to service_role;
