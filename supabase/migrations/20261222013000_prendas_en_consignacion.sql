-- Prendas en consignación, paso 1: etiquetarlas sin pasar por el catálogo (2026-12-21, ADR-0751).
--
-- EL PROBLEMA. Una persona (hoy un solo dueño, BHKM) deja prendas suyas para que CAYLA las venda en sus tiendas; la plata de lo vendido es
-- suya y se le paga después. El ERP solo sabía poner una prenda en la tienda de dos formas, y ninguna servía: darla de alta en el catálogo
-- (una ficha de producto por cada prenda única, de 1 a 2 minutos, y su venta contaba como ingreso de CAYLA) o venderla como «prenda sin
-- registrar» (ADR-0179: sin etiqueta, la descripción y el precio los inventa la caja en hora punta). Felipe (2026-12-21): etiquetarlas al
-- instante con categoría, talla, color y precio, sin catálogo, con «BHKM» arriba en el papel para que se vea que la prenda es distinta.
--
-- EL DISEÑO (análisis y las diez decisiones de Felipe: docs/investigacion/2026-12-21-prendas-en-consignacion-bhkm.md):
--   · `retail.consignantes`: los dueños que dejan prendas. Hoy una fila, BHKM. Su `sigla` es la del código de sus prendas y la del papel, y
--     `siguiente_numero` es su correlativo: se toma con la fila del dueño bloqueada, así que dos tandas a la vez nunca repiten un código ni
--     dejan un hueco.
--   · `retail.prendas_consignadas`: UNA FILA POR PRENDA FÍSICA, con su código (`BHKM-0001`), su sede, categoría, talla, color, precio y
--     estado. No es catálogo ni stock de CAYLA: nunca entra a `productos`, `variantes`, `stock` ni `movimientos`, que son el inventario de
--     CAYLA (principio 4). El estado y la historia son el libro de lo que es de BHKM. Los estados de venderla, devolverla al dueño o perderla
--     ya están en el candado (el modelo se diseña una vez, principio 1); las funciones que los usan llegan con los pasos 2 a 4. Una prenda no
--     se borra nunca (un disparador lo rechaza): una etiqueta hecha por error se anula (estado `anulada`, actividad 3).
--   · `retail.prendas_consignadas_historia`: lo que le pasó a cada prenda (etiquetada, corregida, vendida…). Solo se agrega: un disparador
--     rechaza editar y borrar.
--   · `etiquetar_prendas_consignadas(sede, dueño, prendas, token)`: guarda una tanda en una transacción. Cada línea es una prenda con
--     `cantidad` unidades iguales (cada unidad es una fila con su código). El token lo inventa la pantalla por cada toque de «Guardar»:
--     el mismo token devuelve la misma tanda (doble toque, reintento tras un corte), nunca dos. Firma con `fn_actor_persona_id(true)`
--     (ADR-0161). Devuelve las prendas de la tanda, con lo que dice su etiqueta.
--   · `fn_prendas_consignadas(sede, tanda)`: las prendas en tienda de una sede (o las de una tanda), con lo que dice su etiqueta.
--     `fn_consignantes()`: los dueños activos. Sin permiso devuelven una lista vacía (como `movimientos_select`).
--   · `corregir_prenda_consignada(prenda, categoría, talla, color, precio)`: arregla lo que se etiquetó mal mientras la prenda está en
--     tienda (la pantalla reimprime su etiqueta); lo de antes y lo de después quedan en la historia. Sin cambios, no deja nada.
--   · `anular_prenda_consignada(prenda, motivo)`: una etiqueta hecha por error (una de más, una prenda que no era). El mismo día la anula
--     quien etiqueta; después, solo el líder (Felipe, 2026-12-21: una etiqueta de más que nadie anula se ve después como una prenda que
--     falta, y una que falta CAYLA se la paga al dueño). La prenda queda `anulada` con su motivo; su código no se vuelve a usar.
--   · `fn_validar_prenda_consignada`: lo que una prenda tiene que cumplir (categoría y color activos, una talla de su categoría, el
--     precio), una sola regla para etiquetar y para corregir.
--   Permisos: quien opera la sede (`fn_puede_operar_ubicacion`) y ve Recibir mercadería (`fn_ve_modulo('recibir')`), o el líder. Solo en una
--   tienda (`ubicaciones.tipo = 'tienda'`): el Taller no vende. Las tablas tienen RLS encendido y SIN políticas: solo las tocan estas
--   funciones `security definer` (ADR-0195).
--
-- PRODUCCIÓN. Una sola parte: tablas nuevas, sus disparadores y funciones nuevas; no altera una tabla en uso ni crea políticas (ADR-0195;
-- las llaves foráneas solo toman un candado corto sobre las tablas a las que apuntan). Idempotente: se puede pegar dos veces. `lock_timeout`
-- de 3 s. Prueba: `pnpm pruebas:consignacion`. Va antes que la web de `/recibir/consignacion`.
-- Para deshacer (solo mientras no haya prendas guardadas): `drop function retail.etiquetar_prendas_consignadas(uuid, uuid, jsonb, uuid),
-- retail.corregir_prenda_consignada(uuid, uuid, uuid, text, numeric), retail.anular_prenda_consignada(uuid, text),
-- retail.fn_validar_prenda_consignada(uuid, uuid, text, numeric),
-- retail.fn_prendas_consignadas(uuid, uuid), retail.fn_consignantes(); drop table retail.prendas_consignadas_historia,
-- retail.prendas_consignadas, retail.consignantes; drop function retail.fn_prendas_consignadas_historia_solo_agregar(),
-- retail.fn_prendas_consignadas_no_se_borran();`

set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- ---------------------------------------------------------------------------------------------------------------------------
-- Los dueños
create table if not exists retail.consignantes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  -- La del código de sus prendas (BHKM-0001) y la que va arriba en el papel.
  sigla text not null,
  celular text,
  activo boolean not null default true,
  -- El número de su próxima prenda. Solo lo mueve `etiquetar_prendas_consignadas`, con la fila bloqueada.
  siguiente_numero integer not null default 1,
  created_at timestamptz not null default now(),
  constraint consignantes_nombre_valido check (char_length(btrim(nombre)) between 1 and 80),
  constraint consignantes_sigla_valida check (sigla ~ '^[A-Z]{2,6}$'),
  constraint consignantes_celular_valido check (celular is null or celular ~ '^[0-9+ ]{6,20}$'),
  constraint consignantes_siguiente_valido check (siguiente_numero between 1 and 999999)
);

comment on table retail.consignantes is
  'Dueños que dejan prendas en consignación (ADR-0751). La sigla es la de sus códigos y la de su etiqueta; siguiente_numero, su correlativo.';

create unique index if not exists consignantes_sigla_unica on retail.consignantes (sigla);

alter table retail.consignantes enable row level security;
revoke all on table retail.consignantes from anon, authenticated;

-- BHKM: el único dueño por ahora (Felipe, 2026-12-21). Su nombre y su celular se completan cuando Felipe los dé.
insert into retail.consignantes (nombre, sigla) values ('BHKM', 'BHKM') on conflict (sigla) do nothing;

-- ---------------------------------------------------------------------------------------------------------------------------
-- Una fila por prenda física
create table if not exists retail.prendas_consignadas (
  id uuid primary key default gen_random_uuid(),
  consignante_id uuid not null references retail.consignantes (id),
  numero integer not null,
  -- Lo que dice el QR y el papel: la sigla del dueño y su número (BHKM-0001).
  codigo text not null,
  -- Dónde está la prenda.
  ubicacion_id uuid not null references retail.ubicaciones (id),
  categoria_id uuid not null references retail.categorias (id),
  talla_id uuid not null references retail.tallas (id),
  color_codigo text not null references retail.colores (codigo),
  precio numeric(10, 2) not null,
  -- en_tienda: etiquetada y a la venta · vendida (paso 2) · devuelta_al_dueno y perdida (paso 4) · anulada: etiqueta hecha por error.
  estado text not null default 'en_tienda',
  -- El token del toque que la guardó: las prendas de una misma tanda.
  tanda_id uuid not null,
  etiquetada_por uuid not null references public.personas (id),
  etiquetada_en timestamptz not null default now(),
  -- La línea de venta que la vendió (paso 2).
  venta_item_id uuid references retail.venta_items (id),
  -- Lo que se le reconoce al dueño por una prenda perdida (paso 4: su precio de etiqueta, Felipe 2026-12-21).
  monto_perdida numeric(10, 2),
  constraint prendas_consignadas_numero_valido check (numero >= 1),
  constraint prendas_consignadas_codigo_valido check (codigo ~ '^[A-Z]{2,6}-[0-9]{4,}$'),
  constraint prendas_consignadas_precio_valido check (precio > 0 and precio <= 99999.99),
  constraint prendas_consignadas_estado_valido check (estado in ('en_tienda', 'vendida', 'devuelta_al_dueno', 'perdida', 'anulada')),
  -- Vendida si y solo si tiene su línea de venta; perdida si y solo si tiene lo que se le reconoce al dueño.
  constraint prendas_consignadas_vendida_con_linea check ((estado = 'vendida') = (venta_item_id is not null)),
  constraint prendas_consignadas_perdida_con_monto check ((estado = 'perdida') = (monto_perdida is not null)),
  constraint prendas_consignadas_monto_perdida_valido check (monto_perdida is null or monto_perdida >= 0)
);

comment on table retail.prendas_consignadas is
  'Prendas en consignación (ADR-0751): una fila por prenda física, con su código (BHKM-0001). No son catálogo ni stock de CAYLA. Solo la tocan las funciones de consignación; no se borra.';

create unique index if not exists prendas_consignadas_codigo_unico on retail.prendas_consignadas (codigo);
create unique index if not exists prendas_consignadas_numero_unico on retail.prendas_consignadas (consignante_id, numero);
-- Una línea de venta vende una sola prenda.
create unique index if not exists prendas_consignadas_venta_item_unico on retail.prendas_consignadas (venta_item_id) where venta_item_id is not null;
-- «En tienda» de cada sede, lo más nuevo primero.
create index if not exists prendas_consignadas_por_sede on retail.prendas_consignadas (ubicacion_id, estado, numero desc);
create index if not exists prendas_consignadas_por_tanda on retail.prendas_consignadas (tanda_id);

alter table retail.prendas_consignadas enable row level security;
revoke all on table retail.prendas_consignadas from anon, authenticated;

-- Nunca se borra una prenda (CLAUDE.md, «Nunca borres datos»): una etiqueta hecha por error se anula.
create or replace function retail.fn_prendas_consignadas_no_se_borran()
returns trigger
language plpgsql
set search_path = retail, public, extensions
as $$
begin
  raise exception 'Una prenda en consignación no se borra: si la etiqueta se hizo por error, se anula.'
    using errcode = 'P0001', hint = 'consignada_no_se_borra';
end;
$$;
revoke all on function retail.fn_prendas_consignadas_no_se_borran() from public, anon, authenticated;

create or replace trigger trg_prendas_consignadas_no_se_borran
  before delete on retail.prendas_consignadas
  for each row execute function retail.fn_prendas_consignadas_no_se_borran();

-- ---------------------------------------------------------------------------------------------------------------------------
-- La historia de cada prenda: solo se agrega
create table if not exists retail.prendas_consignadas_historia (
  id bigint generated always as identity primary key,
  prenda_id uuid not null references retail.prendas_consignadas (id),
  evento text not null,
  -- Quién lo hizo (el responsable que firmó, ADR-0162).
  persona_id uuid references public.personas (id),
  -- Lo que hace falta para leer el evento: el precio con que se etiquetó, lo que se corrigió (antes y después), el motivo.
  detalle jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint prendas_consignadas_historia_evento_valido check (
    evento in ('etiquetada', 'corregida', 'anulada', 'vendida', 'devuelta_por_cliente', 'venta_anulada', 'devuelta_al_dueno', 'perdida')
  ),
  constraint prendas_consignadas_historia_detalle_objeto check (jsonb_typeof(detalle) = 'object')
);

comment on table retail.prendas_consignadas_historia is
  'Lo que le pasó a cada prenda en consignación (ADR-0751). Solo se agrega: un disparador rechaza editar y borrar.';

create index if not exists prendas_consignadas_historia_por_prenda on retail.prendas_consignadas_historia (prenda_id, created_at);

alter table retail.prendas_consignadas_historia enable row level security;
revoke all on table retail.prendas_consignadas_historia from anon, authenticated;

create or replace function retail.fn_prendas_consignadas_historia_solo_agregar()
returns trigger
language plpgsql
set search_path = retail, public, extensions
as $$
begin
  raise exception 'La historia de una prenda en consignación solo se agrega: no se edita ni se borra.'
    using errcode = 'P0001', hint = 'historia_solo_agregar';
end;
$$;
revoke all on function retail.fn_prendas_consignadas_historia_solo_agregar() from public, anon, authenticated;

create or replace trigger trg_prendas_consignadas_historia_solo_agregar
  before update or delete on retail.prendas_consignadas_historia
  for each row execute function retail.fn_prendas_consignadas_historia_solo_agregar();

-- ---------------------------------------------------------------------------------------------------------------------------
-- Leer: los dueños activos
create or replace function retail.fn_consignantes()
returns table (id uuid, nombre text, sigla text)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select c.id, c.nombre, c.sigla
    from retail.consignantes c
   where c.activo
     and (coalesce(retail.fn_es_lider(), false) or retail.fn_ve_modulo('recibir'))
   order by c.sigla;
$$;

comment on function retail.fn_consignantes() is
  'ADR-0751: los dueños activos que dejan prendas en consignación. La ve quien tiene Recibir mercadería (o el líder); los demás, nada.';
revoke all on function retail.fn_consignantes() from public, anon;
grant execute on function retail.fn_consignantes() to authenticated;

-- Leer: las prendas de una sede (en tienda) o de una tanda, con lo que dice su etiqueta
create or replace function retail.fn_prendas_consignadas(p_ubicacion_id uuid, p_tanda uuid default null)
returns table (
  id uuid,
  codigo text,
  numero integer,
  sigla text,
  categoria_id uuid,
  categoria text,
  categoria_prefijo text,
  categoria_familia text,
  talla_id uuid,
  talla text,
  color_codigo text,
  color text,
  color_hex text,
  precio numeric,
  estado text,
  etiquetada_en timestamptz,
  tanda_id uuid
)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select pc.id, pc.codigo, pc.numero, c.sigla,
         pc.categoria_id, cat.nombre, cat.prefijo, cat.familia,
         pc.talla_id, t.valor,
         pc.color_codigo, col.nombre, col.hex,
         pc.precio, pc.estado, pc.etiquetada_en, pc.tanda_id
    from retail.prendas_consignadas pc
    join retail.consignantes c on c.id = pc.consignante_id
    join retail.categorias cat on cat.id = pc.categoria_id
    join retail.tallas t on t.id = pc.talla_id
    join retail.colores col on col.codigo = pc.color_codigo
   where pc.ubicacion_id = p_ubicacion_id
     and (case when p_tanda is null then pc.estado = 'en_tienda' else pc.tanda_id = p_tanda end)
     and retail.fn_puede_operar_ubicacion(p_ubicacion_id)
     and (coalesce(retail.fn_es_lider(), false) or retail.fn_ve_modulo('recibir'))
   order by pc.numero desc;
$$;

comment on function retail.fn_prendas_consignadas(uuid, uuid) is
  'ADR-0751: las prendas en consignación en tienda de una sede (o las de una tanda, en cualquier estado), con lo que dice su etiqueta. Sin permiso, lista vacía.';
revoke all on function retail.fn_prendas_consignadas(uuid, uuid) from public, anon;
grant execute on function retail.fn_prendas_consignadas(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------------------
-- Lo que una prenda tiene que cumplir: una sola regla para etiquetar y para corregir
create or replace function retail.fn_validar_prenda_consignada(p_categoria_id uuid, p_talla_id uuid, p_color_codigo text, p_precio numeric)
returns void
language plpgsql
stable
set search_path = retail, public, extensions
as $$
declare
  v_talla_valor text;
begin
  if p_categoria_id is null or p_talla_id is null or p_color_codigo is null then
    raise exception 'A una prenda le falta la categoría, la talla o el color.' using errcode = '22023', hint = 'prenda_incompleta';
  end if;
  if p_precio is null or p_precio <= 0 or p_precio > 99999.99 or p_precio <> round(p_precio, 2) then
    raise exception 'El precio va de S/ 0.01 a S/ 99,999.99, con dos decimales como mucho.' using errcode = '22023', hint = 'precio_fuera_de_rango';
  end if;
  if not exists (select 1 from retail.categorias cat where cat.id = p_categoria_id and cat.activo) then
    raise exception 'Una categoría de la tanda no existe o está desactivada.' using errcode = 'P0002', hint = 'categoria_no_existe';
  end if;
  select t.valor into v_talla_valor from retail.tallas t where t.id = p_talla_id and t.activo and t.estado = 'aprobado';
  if v_talla_valor is null then
    raise exception 'Una talla de la tanda no existe o no está aprobada.' using errcode = 'P0002', hint = 'talla_no_existe';
  end if;
  -- La talla es una de las de su categoría (`categoria_tallas`); una categoría sin tallas configuradas solo lleva «Única», la misma regla
  -- de la prenda sin registrar (ADR-0179, act. 2026-10-01): nunca una talla ajena a la categoría.
  if exists (select 1 from retail.categoria_tallas ct where ct.categoria_id = p_categoria_id) then
    if not exists (select 1 from retail.categoria_tallas ct where ct.categoria_id = p_categoria_id and ct.talla_id = p_talla_id) then
      raise exception 'La talla % no es de esa categoría.', v_talla_valor using errcode = '22023', hint = 'talla_ajena';
    end if;
  elsif v_talla_valor <> 'Única' then
    raise exception 'Esa categoría no tiene tallas: va con talla única.' using errcode = '22023', hint = 'talla_ajena';
  end if;
  if not exists (select 1 from retail.colores col where col.codigo = p_color_codigo and col.activo) then
    raise exception 'Un color de la tanda no existe o está desactivado.' using errcode = 'P0002', hint = 'color_no_existe';
  end if;
end
$$;

comment on function retail.fn_validar_prenda_consignada(uuid, uuid, text, numeric) is
  'ADR-0751: lo que una prenda en consignación tiene que cumplir (categoría y color activos, una talla de su categoría, precio de S/ 0.01 a S/ 99,999.99). Uso interno: la llaman etiquetar y corregir.';
revoke all on function retail.fn_validar_prenda_consignada(uuid, uuid, text, numeric) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------------------
-- Guardar una tanda
create or replace function retail.etiquetar_prendas_consignadas(
  p_ubicacion_id uuid,
  p_consignante_id uuid,
  p_prendas jsonb,
  p_token uuid
)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actor uuid;
  v_sigla text;
  v_activo boolean;
  v_numero integer;
  v_item jsonb;
  v_texto text;
  v_categoria uuid;
  v_talla uuid;
  v_color text;
  v_precio numeric;
  v_cuantas integer;
  v_total integer := 0;
  v_codigo text;
  v_id uuid;
  v_i integer;
begin
  if auth.uid() is null then
    raise exception 'Hace falta una sesión para etiquetar.' using errcode = '42501', hint = 'sin_sesion';
  end if;
  if p_ubicacion_id is null or not retail.fn_puede_operar_ubicacion(p_ubicacion_id) then
    raise exception 'No operas en esa sede.' using errcode = '42501', hint = 'sede_ajena';
  end if;
  if not (coalesce(retail.fn_es_lider(), false) or retail.fn_ve_modulo('recibir')) then
    raise exception 'Etiquetar prendas en consignación es de quien usa Recibir mercadería.' using errcode = '42501', hint = 'sin_modulo';
  end if;
  if not exists (select 1 from retail.ubicaciones u where u.id = p_ubicacion_id and u.tipo = 'tienda' and u.activo) then
    raise exception 'Las prendas en consignación se etiquetan en una tienda.' using errcode = '22023', hint = 'no_es_tienda';
  end if;
  if p_token is null then
    raise exception 'Falta el token de la tanda.' using errcode = '22023', hint = 'sin_token';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Di quién etiqueta.' using errcode = 'P0001', hint = 'sin_responsable';
  end if;

  -- El dueño, bloqueado: las tandas de un mismo dueño se turnan. Así el correlativo nunca se repite ni deja huecos, y un reintento con el
  -- mismo token espera a que termine el primero y encuentra lo que guardó.
  select c.sigla, c.activo, c.siguiente_numero into v_sigla, v_activo, v_numero
    from retail.consignantes c
   where c.id = p_consignante_id
     for update;
  if v_sigla is null or not v_activo then
    raise exception 'Ese dueño no existe o ya no deja prendas.' using errcode = 'P0002', hint = 'dueno_no_existe';
  end if;

  -- El mismo toque, otra vez: la misma tanda (antes de validar, así un reintento nunca falla por algo que ya pasó).
  if exists (select 1 from retail.prendas_consignadas pc where pc.tanda_id = p_token) then
    return (
      select coalesce(jsonb_agg(to_jsonb(t) order by t.numero), '[]'::jsonb)
        from retail.fn_prendas_consignadas(p_ubicacion_id, p_token) t
    );
  end if;

  if p_prendas is null or jsonb_typeof(p_prendas) <> 'array' or jsonb_array_length(p_prendas) = 0 then
    raise exception 'No hay prendas que etiquetar.' using errcode = '22023', hint = 'sin_prendas';
  end if;
  if jsonb_array_length(p_prendas) > 100 then
    raise exception 'Son demasiadas prendas distintas para una tanda (máximo 100).' using errcode = '22023', hint = 'demasiadas_lineas';
  end if;

  -- Primero se revisa todo; recién después se guarda (una tanda entra entera o no entra).
  for v_item in select e.value from jsonb_array_elements(p_prendas) e loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Una prenda de la tanda no viene bien armada.' using errcode = '22023', hint = 'prenda_invalida';
    end if;
    begin
      v_categoria := (v_item ->> 'categoria_id')::uuid;
      v_talla := (v_item ->> 'talla_id')::uuid;
    exception when invalid_text_representation then
      raise exception 'Una prenda de la tanda no viene bien armada.' using errcode = '22023', hint = 'prenda_invalida';
    end;
    v_color := v_item ->> 'color_codigo';
    if jsonb_typeof(v_item -> 'precio') <> 'number' then
      raise exception 'El precio de una prenda no es un número.' using errcode = '22023', hint = 'precio_invalido';
    end if;
    v_precio := (v_item ->> 'precio')::numeric;

    v_texto := v_item ->> 'cantidad';
    if jsonb_typeof(v_item -> 'cantidad') <> 'number' or v_texto !~ '^[0-9]+$' then
      raise exception 'Cuántas de una prenda tiene que ser un número entero.' using errcode = '22023', hint = 'cantidad_invalida';
    end if;
    v_cuantas := v_texto::integer;
    if v_cuantas < 1 or v_cuantas > 200 then
      raise exception 'Cada prenda lleva de 1 a 200 etiquetas.' using errcode = '22023', hint = 'cantidad_fuera_de_rango';
    end if;

    perform retail.fn_validar_prenda_consignada(v_categoria, v_talla, v_color, v_precio);

    v_total := v_total + v_cuantas;
  end loop;
  -- Un rollo DK-22205 rinde unas 700 etiquetas: 500 de una vez ya es un error de dedo.
  if v_total > 500 then
    raise exception 'Son demasiadas etiquetas para una tanda (máximo 500).' using errcode = '22023', hint = 'demasiadas_etiquetas';
  end if;

  for v_item in select e.value from jsonb_array_elements(p_prendas) e loop
    for v_i in 1 .. (v_item ->> 'cantidad')::integer loop
      -- El código: la sigla y el número, con 4 cifras como mínimo (BHKM-0001 … BHKM-9999, BHKM-10000). Si alguna prenda del catálogo ya usa
      -- ese texto como código (la caja no sabría cuál es), se salta al siguiente número.
      loop
        v_codigo := v_sigla || '-' || lpad(v_numero::text, greatest(4, length(v_numero::text)), '0');
        exit when not exists (select 1 from retail.variantes v where v.codigo = v_codigo or v.sku = v_codigo);
        v_numero := v_numero + 1;
      end loop;

      insert into retail.prendas_consignadas (
        consignante_id, numero, codigo, ubicacion_id, categoria_id, talla_id, color_codigo, precio, tanda_id, etiquetada_por
      ) values (
        p_consignante_id, v_numero, v_codigo, p_ubicacion_id, (v_item ->> 'categoria_id')::uuid, (v_item ->> 'talla_id')::uuid,
        v_item ->> 'color_codigo', round((v_item ->> 'precio')::numeric, 2), p_token, v_actor
      )
      returning prendas_consignadas.id into v_id;

      insert into retail.prendas_consignadas_historia (prenda_id, evento, persona_id, detalle)
      values (v_id, 'etiquetada', v_actor, jsonb_build_object('precio', round((v_item ->> 'precio')::numeric, 2)));

      v_numero := v_numero + 1;
    end loop;
  end loop;

  update retail.consignantes c set siguiente_numero = v_numero where c.id = p_consignante_id;

  return (
    select coalesce(jsonb_agg(to_jsonb(t) order by t.numero), '[]'::jsonb)
      from retail.fn_prendas_consignadas(p_ubicacion_id, p_token) t
  );
end
$$;

comment on function retail.etiquetar_prendas_consignadas(uuid, uuid, jsonb, uuid) is
  'ADR-0751: guarda una tanda de prendas en consignación (cada unidad, una fila con su código correlativo del dueño). El mismo token devuelve la misma tanda. Firma con fn_actor_persona_id(true).';
revoke all on function retail.etiquetar_prendas_consignadas(uuid, uuid, jsonb, uuid) from public, anon;
grant execute on function retail.etiquetar_prendas_consignadas(uuid, uuid, jsonb, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------------------
-- Corregir lo que se etiquetó mal (la prenda sigue en tienda)
create or replace function retail.corregir_prenda_consignada(
  p_prenda_id uuid,
  p_categoria_id uuid,
  p_talla_id uuid,
  p_color_codigo text,
  p_precio numeric
)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actor uuid;
  v_sede uuid;
  v_tanda uuid;
  v_estado text;
  v_antes jsonb;
  v_despues jsonb;
begin
  if auth.uid() is null then
    raise exception 'Hace falta una sesión para corregir.' using errcode = '42501', hint = 'sin_sesion';
  end if;
  -- La prenda, bloqueada: dos correcciones a la vez se turnan, y una anulación no se cruza con una corrección.
  select pc.ubicacion_id, pc.tanda_id, pc.estado,
         jsonb_build_object('categoria_id', pc.categoria_id, 'talla_id', pc.talla_id, 'color_codigo', pc.color_codigo, 'precio', pc.precio)
    into v_sede, v_tanda, v_estado, v_antes
    from retail.prendas_consignadas pc
   where pc.id = p_prenda_id
     for update;
  if v_sede is null then
    raise exception 'Esa prenda no existe.' using errcode = 'P0002', hint = 'prenda_no_existe';
  end if;
  if not retail.fn_puede_operar_ubicacion(v_sede) then
    raise exception 'No operas en la sede de esa prenda.' using errcode = '42501', hint = 'sede_ajena';
  end if;
  if not (coalesce(retail.fn_es_lider(), false) or retail.fn_ve_modulo('recibir')) then
    raise exception 'Corregir prendas en consignación es de quien usa Recibir mercadería.' using errcode = '42501', hint = 'sin_modulo';
  end if;
  if v_estado <> 'en_tienda' then
    raise exception 'Esa prenda ya no está en la tienda: no se corrige.' using errcode = 'P0001', hint = 'no_en_tienda';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Di quién corrige.' using errcode = 'P0001', hint = 'sin_responsable';
  end if;
  perform retail.fn_validar_prenda_consignada(p_categoria_id, p_talla_id, p_color_codigo, p_precio);

  v_despues := jsonb_build_object('categoria_id', p_categoria_id, 'talla_id', p_talla_id, 'color_codigo', p_color_codigo, 'precio', round(p_precio, 2));
  -- Sin cambios no hay nada que anotar (un «Guardar» de más no llena la historia).
  if v_despues is distinct from v_antes then
    update retail.prendas_consignadas pc
       set categoria_id = p_categoria_id, talla_id = p_talla_id, color_codigo = p_color_codigo, precio = round(p_precio, 2)
     where pc.id = p_prenda_id;
    insert into retail.prendas_consignadas_historia (prenda_id, evento, persona_id, detalle)
    values (p_prenda_id, 'corregida', v_actor, jsonb_build_object('antes', v_antes, 'despues', v_despues));
  end if;

  return (select to_jsonb(t) from retail.fn_prendas_consignadas(v_sede, v_tanda) t where t.id = p_prenda_id);
end
$$;

comment on function retail.corregir_prenda_consignada(uuid, uuid, uuid, text, numeric) is
  'ADR-0751: corrige categoría, talla, color o precio de una prenda en consignación que sigue en tienda; lo de antes y lo de después van a su historia. Firma con fn_actor_persona_id(true).';
revoke all on function retail.corregir_prenda_consignada(uuid, uuid, uuid, text, numeric) from public, anon;
grant execute on function retail.corregir_prenda_consignada(uuid, uuid, uuid, text, numeric) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------------------
-- Anular una etiqueta hecha por error
create or replace function retail.anular_prenda_consignada(p_prenda_id uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actor uuid;
  v_motivo text := nullif(btrim(p_motivo), '');
  v_sede uuid;
  v_tanda uuid;
  v_estado text;
  v_etiquetada timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Hace falta una sesión para anular.' using errcode = '42501', hint = 'sin_sesion';
  end if;
  if v_motivo is null then
    raise exception 'Di por qué se anula la etiqueta.' using errcode = '22023', hint = 'motivo_requerido';
  end if;
  if char_length(v_motivo) > 200 then
    raise exception 'El motivo va en 200 letras como mucho.' using errcode = '22023', hint = 'motivo_largo';
  end if;
  select pc.ubicacion_id, pc.tanda_id, pc.estado, pc.etiquetada_en into v_sede, v_tanda, v_estado, v_etiquetada
    from retail.prendas_consignadas pc
   where pc.id = p_prenda_id
     for update;
  if v_sede is null then
    raise exception 'Esa prenda no existe.' using errcode = 'P0002', hint = 'prenda_no_existe';
  end if;
  if not retail.fn_puede_operar_ubicacion(v_sede) then
    raise exception 'No operas en la sede de esa prenda.' using errcode = '42501', hint = 'sede_ajena';
  end if;
  if not (coalesce(retail.fn_es_lider(), false) or retail.fn_ve_modulo('recibir')) then
    raise exception 'Anular prendas en consignación es de quien usa Recibir mercadería.' using errcode = '42501', hint = 'sin_modulo';
  end if;
  if v_estado <> 'en_tienda' then
    raise exception 'Esa prenda ya no está en la tienda: no se anula.' using errcode = 'P0001', hint = 'no_en_tienda';
  end if;
  -- El mismo día la anula quien etiqueta; después, solo el líder (Felipe, 2026-12-21).
  if (v_etiquetada at time zone 'America/Lima')::date <> retail.fn_hoy_lima() and not coalesce(retail.fn_es_lider(), false) then
    raise exception 'Una etiqueta de otro día la anula un líder.' using errcode = '42501', hint = 'anular_solo_lider';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Di quién anula.' using errcode = 'P0001', hint = 'sin_responsable';
  end if;

  update retail.prendas_consignadas pc set estado = 'anulada' where pc.id = p_prenda_id;
  insert into retail.prendas_consignadas_historia (prenda_id, evento, persona_id, detalle)
  values (p_prenda_id, 'anulada', v_actor, jsonb_build_object('motivo', v_motivo));

  return (select to_jsonb(t) from retail.fn_prendas_consignadas(v_sede, v_tanda) t where t.id = p_prenda_id);
end
$$;

comment on function retail.anular_prenda_consignada(uuid, text) is
  'ADR-0751: anula la etiqueta de una prenda en consignación hecha por error (en tienda, con su motivo). El mismo día, quien etiqueta; después, solo el líder. El código no se vuelve a usar.';
revoke all on function retail.anular_prenda_consignada(uuid, text) from public, anon;
grant execute on function retail.anular_prenda_consignada(uuid, text) to authenticated;

reset lock_timeout;
