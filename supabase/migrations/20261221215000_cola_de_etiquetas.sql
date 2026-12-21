-- La cola de etiquetas: pedir las etiquetas de precio desde el celular y que salgan en la Brother del almacén (2026-12-21).
--
-- EL PROBLEMA. El celular no puede imprimir en la Brother QL-1110NWB: su Bluetooth solo lo usan las apps de Brother (una página
-- web no llega a él), y por Wi-Fi el celular no sabe cortar el rollo de 62 mm cada 40,1 mm (sale larga o girada, como pasaba en
-- la Mac antes del ayudante, ADR-0304). La computadora del almacén sí: su driver está calibrado y su Chrome imprime sin cuadro
-- (ADR-0670). Lo que falta es que el celular le pase el trabajo.
--
-- EL DISEÑO (el mismo de la cola de boletas, `20261116204000_cola_de_impresion.sql`, ADR-0670):
--   · `retail.impresiones_etiquetas`: una fila por tanda que se pidió imprimir en el almacén. Solo cambia de estado (pendiente →
--     tomada → impresa); no es un libro de stock ni de dinero.
--   · Lo que viaja es QUÉ imprimir, nunca el precio: las prendas (`variante_id`) con cuántas etiquetas de cada una, si salen «sin
--     el descuento» y si llevan el rótulo de la prenda. El almacén vuelve a leer el precio de la base al imprimir, con su sede:
--     una sola fuente de verdad, y una etiqueta nunca dice un precio que la caja no cobra.
--   · `pedir_etiquetas(sede, unidades, sin_descuento, con_rotulo, token)`: la llama el celular. El `token` lo inventa el celular
--     por cada toque de «Imprimir en el almacén»: pedir dos veces con el mismo token (doble toque, reintento tras un corte)
--     devuelve la misma tanda, nunca dos.
--   · `pedir_rotulos(sede, rotulos, token)`: lo mismo desde la pantalla de Rótulos de anaquel. Viaja cada rótulo por su clave (la
--     prenda, o hasta 4 prendas «todas en uno», o una marca) con sus copias; el almacén vuelve a leer el nombre, la marca y las
--     tallas de la base al imprimir.
--   · `fn_etiquetas_estado(id)`: el celular pregunta si ya salió («En la cola del almacén» → «Impresas en el almacén»).
--   · `tomar_etiquetas(sede, equipo)` y `marcar_etiquetas(id, impresa)`: la estación del almacén toma la más antigua (dos
--     estaciones nunca la misma), la imprime sin cuadro y la marca; si no salió, vuelve a la cola.
--   Permisos: operar esa sede (`fn_puede_operar_ubicacion`). No pide un módulo: Etiquetas de precio no es un módulo del menú
--   (ADR-0161), es la salida de otras pantallas, y hoy imprimir con el cuadro tampoco pide uno. No firma con el responsable: una
--   etiqueta impresa no es una operación de stock ni de dinero (la misma decisión que la cola de boletas); queda la cuenta que
--   la pidió (`pedida_por`, `auth.uid()`).
--   La tabla tiene RLS encendido y SIN políticas: solo la tocan estas funciones `security definer` (ADR-0195).
--
-- PRODUCCIÓN. Una sola parte: crea una tabla nueva y funciones nuevas; no toca ninguna tabla en uso ni crea políticas
-- (ADR-0195). Idempotente: se puede pegar dos veces. `lock_timeout` de 3 s. Prueba: `pnpm pruebas:cola-de-etiquetas`.
-- Para deshacer: `drop function retail.pedir_etiquetas(uuid, jsonb, boolean, boolean, uuid), retail.pedir_rotulos(uuid, jsonb, uuid), retail.fn_etiquetas_estado(uuid),
-- retail.tomar_etiquetas(uuid, text), retail.marcar_etiquetas(uuid, boolean); drop table retail.impresiones_etiquetas;` (el celular
-- vuelve a imprimir con el cuadro, como antes).

set search_path = retail, public, extensions;
set lock_timeout = '3s';

create table if not exists retail.impresiones_etiquetas (
  id uuid primary key default gen_random_uuid(),
  ubicacion_id uuid not null references retail.ubicaciones (id),
  -- Lo inventa el celular por cada toque: pedir dos veces con el mismo token devuelve la misma tanda.
  token_cliente uuid not null,
  -- Una tanda de etiquetas de precio (con o sin el rótulo de cada prenda) o una de rótulos de anaquel sueltos.
  tipo text not null default 'etiquetas' check (tipo in ('etiquetas', 'rotulos')),
  -- Etiquetas: {"<variante_id>": <cuántas etiquetas>, …}. El precio no viaja (lo lee el almacén al imprimir).
  unidades jsonb not null default '{}'::jsonb,
  -- Rótulos: [{"clave": "<producto_id>[+<producto_id>…]" o "marca:<marca_id>", "copias": n}, …], como los arma la pantalla de Rótulos.
  rotulos jsonb,
  total integer not null check (total between 1 and 2000),
  sin_descuento boolean not null default false,
  con_rotulo boolean not null default false,
  pedida_en timestamptz not null default now(),
  pedida_por uuid,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'tomada', 'impresa')),
  tomada_en timestamptz,
  tomada_por_equipo text check (tomada_por_equipo is null or char_length(tomada_por_equipo) between 1 and 80),
  impresa_en timestamptz,
  intentos integer not null default 0 check (intentos >= 0),
  constraint impresiones_etiquetas_unidades_objeto check (jsonb_typeof(unidades) = 'object'),
  constraint impresiones_etiquetas_rotulos_lista check ((tipo = 'rotulos') = (rotulos is not null and jsonb_typeof(rotulos) = 'array')),
  constraint impresiones_etiquetas_impresa_con_fecha check ((estado = 'impresa') = (impresa_en is not null)),
  constraint impresiones_etiquetas_tomada_con_fecha check (estado = 'pendiente' or tomada_en is not null)
);

comment on table retail.impresiones_etiquetas is
  'Tandas de etiquetas que se pidieron imprimir en la Brother del almacén (2026-12-21). Solo la tocan pedir_etiquetas, tomar_etiquetas, marcar_etiquetas y fn_etiquetas_estado.';

-- Un toque, una tanda: el reintento con el mismo token no imprime dos veces.
create unique index if not exists impresiones_etiquetas_token on retail.impresiones_etiquetas (token_cliente);
-- La cola de cada sede, en orden de llegada.
create index if not exists impresiones_etiquetas_cola_por_sede on retail.impresiones_etiquetas (ubicacion_id, pedida_en) where estado <> 'impresa';

alter table retail.impresiones_etiquetas enable row level security;
revoke all on table retail.impresiones_etiquetas from anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------------------
create or replace function retail.pedir_etiquetas(
  p_ubicacion_id uuid,
  p_unidades jsonb,
  p_sin_descuento boolean,
  p_con_rotulo boolean,
  p_token uuid
)
returns uuid
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_id uuid;
  v_clave text;
  v_valor jsonb;
  v_cuantas integer;
  v_total integer := 0;
  v_prendas integer := 0;
  v_variante uuid;
begin
  if auth.uid() is null then
    raise exception 'Hace falta una sesión para pedir etiquetas.' using errcode = '42501', hint = 'sin_sesion';
  end if;
  if p_ubicacion_id is null or not retail.fn_puede_operar_ubicacion(p_ubicacion_id) then
    raise exception 'No operas en esa sede.' using errcode = '42501', hint = 'sede_ajena';
  end if;
  if p_token is null then
    raise exception 'Falta el token del pedido.' using errcode = '22023', hint = 'sin_token';
  end if;

  -- El mismo toque, otra vez: la misma tanda (antes de validar, así un reintento nunca falla por algo que ya pasó).
  select i.id into v_id from retail.impresiones_etiquetas i where i.token_cliente = p_token;
  if v_id is not null then
    return v_id;
  end if;

  if p_unidades is null or jsonb_typeof(p_unidades) <> 'object' then
    raise exception 'Las etiquetas no vienen bien armadas.' using errcode = '22023', hint = 'unidades_invalidas';
  end if;
  -- Antes de mirar prenda por prenda: la estación las vuelve a leer por la dirección (`?unidades=`, unos 40 caracteres por prenda), y 250
  -- prendas distintas son unos 10 KB.
  if (select count(*) from jsonb_object_keys(p_unidades)) > 250 then
    raise exception 'Son demasiadas prendas distintas para una sola tanda (máximo 250).' using errcode = '22023', hint = 'demasiadas_prendas';
  end if;
  for v_clave, v_valor in select e.key, e.value from jsonb_each(p_unidades) e loop
    v_prendas := v_prendas + 1;
    begin
      v_variante := v_clave::uuid;
    exception when invalid_text_representation then
      raise exception 'Una prenda de la lista no es válida.' using errcode = '22023', hint = 'variante_invalida';
    end;
    if jsonb_typeof(v_valor) <> 'number' or (v_valor #>> '{}') !~ '^[0-9]+$' then
      raise exception 'Una cantidad de la lista no es un número entero.' using errcode = '22023', hint = 'cantidad_invalida';
    end if;
    v_cuantas := (v_valor #>> '{}')::integer;
    -- 999 por prenda, como la pantalla (`MAX_POR_PRENDA`).
    if v_cuantas < 1 or v_cuantas > 999 then
      raise exception 'Cada prenda lleva de 1 a 999 etiquetas.' using errcode = '22023', hint = 'cantidad_fuera_de_rango';
    end if;
    if not exists (select 1 from retail.variantes v where v.id = v_variante) then
      raise exception 'Una prenda de la lista ya no existe.' using errcode = 'P0002', hint = 'variante_no_existe';
    end if;
    v_total := v_total + v_cuantas;
  end loop;
  if v_prendas = 0 then
    raise exception 'No hay etiquetas que imprimir.' using errcode = '22023', hint = 'sin_etiquetas';
  end if;
  -- Un rollo DK-22205 rinde unas 700: 2000 de una vez es un error de dedo, no una tanda.
  if v_total > 2000 then
    raise exception 'Son demasiadas etiquetas para una sola tanda (máximo 2000).' using errcode = '22023', hint = 'demasiadas_etiquetas';
  end if;

  insert into retail.impresiones_etiquetas (ubicacion_id, token_cliente, unidades, total, sin_descuento, con_rotulo, pedida_por)
  values (p_ubicacion_id, p_token, p_unidades, v_total, coalesce(p_sin_descuento, false), coalesce(p_con_rotulo, false), auth.uid())
  on conflict (token_cliente) do nothing
  returning id into v_id;

  -- Dos pedidos con el mismo token a la vez: el segundo no insertó, y devuelve la del primero.
  if v_id is null then
    select i.id into v_id from retail.impresiones_etiquetas i where i.token_cliente = p_token;
  end if;
  return v_id;
end
$$;

-- ---------------------------------------------------------------------------------------------------------------------------
-- Rótulos de anaquel desde el celular. Cada rótulo es su clave, la misma que arma la pantalla (`armarRotulos`, `rotuloDeMarca`): una
-- prenda, de 2 a 4 prendas «todas en uno» unidas con «+», o «marca:<id>». De 1 a 20 copias cada uno (`MAX_COPIAS`), hasta 100 rótulos.
create or replace function retail.pedir_rotulos(p_ubicacion_id uuid, p_rotulos jsonb, p_token uuid)
returns uuid
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_id uuid;
  v_item jsonb;
  v_clave text;
  v_copias integer;
  v_total integer := 0;
  v_parte text;
  v_partes text[];
begin
  if auth.uid() is null then
    raise exception 'Hace falta una sesión para pedir rótulos.' using errcode = '42501', hint = 'sin_sesion';
  end if;
  if p_ubicacion_id is null or not retail.fn_puede_operar_ubicacion(p_ubicacion_id) then
    raise exception 'No operas en esa sede.' using errcode = '42501', hint = 'sede_ajena';
  end if;
  if p_token is null then
    raise exception 'Falta el token del pedido.' using errcode = '22023', hint = 'sin_token';
  end if;

  select i.id into v_id from retail.impresiones_etiquetas i where i.token_cliente = p_token;
  if v_id is not null then
    return v_id;
  end if;

  if p_rotulos is null or jsonb_typeof(p_rotulos) <> 'array' or jsonb_array_length(p_rotulos) = 0 then
    raise exception 'No hay rótulos que imprimir.' using errcode = '22023', hint = 'sin_rotulos';
  end if;
  if jsonb_array_length(p_rotulos) > 100 then
    raise exception 'Son demasiados rótulos para una sola tanda (máximo 100).' using errcode = '22023', hint = 'demasiados_rotulos';
  end if;
  for v_item in select e.value from jsonb_array_elements(p_rotulos) e loop
    v_clave := v_item ->> 'clave';
    -- `coalesce`: sin «copias», comparar con nada da desconocido en Postgres y el `if` no saltaría.
    if jsonb_typeof(v_item) <> 'object' or v_clave is null or coalesce(jsonb_typeof(v_item -> 'copias'), '') <> 'number' or coalesce(v_item ->> 'copias', '') !~ '^[0-9]+$' then
      raise exception 'Un rótulo de la lista no viene bien armado.' using errcode = '22023', hint = 'rotulo_invalido';
    end if;
    v_copias := (v_item ->> 'copias')::integer;
    if v_copias < 1 or v_copias > 20 then
      raise exception 'Cada rótulo lleva de 1 a 20 copias.' using errcode = '22023', hint = 'copias_fuera_de_rango';
    end if;
    if v_clave ~ '^marca:[0-9a-f-]{36}$' then
      if not exists (select 1 from retail.marcas m where m.id::text = substr(v_clave, 7)) then
        raise exception 'Una marca de la lista ya no existe.' using errcode = 'P0002', hint = 'marca_no_existe';
      end if;
    elsif v_clave ~ '^[0-9a-f-]{36}(\+[0-9a-f-]{36}){0,3}$' then
      v_partes := string_to_array(v_clave, '+');
      foreach v_parte in array v_partes loop
        if not exists (select 1 from retail.productos p where p.id::text = v_parte) then
          raise exception 'Una prenda de la lista ya no existe.' using errcode = 'P0002', hint = 'producto_no_existe';
        end if;
      end loop;
    else
      raise exception 'Un rótulo de la lista no es una prenda ni una marca.' using errcode = '22023', hint = 'rotulo_invalido';
    end if;
    v_total := v_total + v_copias;
  end loop;

  insert into retail.impresiones_etiquetas (ubicacion_id, token_cliente, tipo, rotulos, total, pedida_por)
  values (p_ubicacion_id, p_token, 'rotulos', p_rotulos, v_total, auth.uid())
  on conflict (token_cliente) do nothing
  returning id into v_id;
  if v_id is null then
    select i.id into v_id from retail.impresiones_etiquetas i where i.token_cliente = p_token;
  end if;
  return v_id;
end
$$;

-- ---------------------------------------------------------------------------------------------------------------------------
create or replace function retail.fn_etiquetas_estado(p_impresion_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_ubicacion uuid;
  v_estado text;
begin
  select i.ubicacion_id, i.estado into v_ubicacion, v_estado from retail.impresiones_etiquetas i where i.id = p_impresion_id;
  if v_ubicacion is null or not retail.fn_puede_operar_ubicacion(v_ubicacion) then
    return null;
  end if;
  return v_estado;
end
$$;

-- ---------------------------------------------------------------------------------------------------------------------------
-- La estación del almacén: la ventana que imprime en la Brother sin cuadro (Windows con `--kiosk-printing` y `?ventana=etiquetas`, o la
-- Mac cuyo ayudante ve la Brother, ADR-0670 y ADR-0304). Toma la más antigua de su sede con `for update skip locked`: dos estaciones
-- nunca toman la misma. Una tomada que no se marcó en 2 minutos (se colgó a mitad) vuelve a la cola; tras 5 intentos se deja (algo la
-- rompe, y reimprimirla en bucle gastaría el rollo). Solo toma lo pedido en las últimas 24 horas: unas etiquetas pedidas en la tarde
-- salen al prender el almacén a la mañana siguiente (a diferencia de la boleta, la prenda sigue ahí), pero no las de hace días.
-- (Antes de pegarse en producción, la primera versión de esta función devolvía menos columnas: se borra para poder cambiarlas. En
-- producción no existe todavía y el `drop … if exists` no hace nada.)
drop function if exists retail.tomar_etiquetas(uuid, text);
create or replace function retail.tomar_etiquetas(p_ubicacion_id uuid, p_equipo text)
returns table (impresion_id uuid, tipo text, unidades jsonb, rotulos jsonb, sin_descuento boolean, con_rotulo boolean, pendientes integer)
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_id uuid;
  v_tipo text;
  v_unidades jsonb;
  v_rotulos jsonb;
  v_sin_descuento boolean;
  v_con_rotulo boolean;
  v_pendientes integer;
begin
  if auth.uid() is null or p_ubicacion_id is null or not retail.fn_puede_operar_ubicacion(p_ubicacion_id) then
    raise exception 'No operas en esa sede.' using errcode = '42501', hint = 'sede_ajena';
  end if;
  if p_equipo is null or char_length(btrim(p_equipo)) not between 1 and 80 then
    raise exception 'Falta el nombre del equipo que imprime.' using errcode = '22023', hint = 'equipo_invalido';
  end if;

  with siguiente as (
    select i.id
      from retail.impresiones_etiquetas i
     where i.ubicacion_id = p_ubicacion_id
       and i.pedida_en > now() - interval '24 hours'
       and i.intentos < 5
       and (i.estado = 'pendiente' or (i.estado = 'tomada' and i.tomada_en < now() - interval '2 minutes'))
     order by i.pedida_en, i.id
     limit 1
     for update of i skip locked
  )
  update retail.impresiones_etiquetas i
     set estado = 'tomada', tomada_en = now(), tomada_por_equipo = btrim(p_equipo), intentos = i.intentos + 1
    from siguiente
   where i.id = siguiente.id
  returning i.id, i.tipo, i.unidades, i.rotulos, i.sin_descuento, i.con_rotulo into v_id, v_tipo, v_unidades, v_rotulos, v_sin_descuento, v_con_rotulo;

  select count(*)::integer into v_pendientes
    from retail.impresiones_etiquetas i
   where i.ubicacion_id = p_ubicacion_id
     and i.estado <> 'impresa'
     and i.pedida_en > now() - interval '24 hours'
     and i.intentos < 5
     and i.id is distinct from v_id;

  return query select v_id, v_tipo, v_unidades, v_rotulos, v_sin_descuento, v_con_rotulo, v_pendientes;
end
$$;

-- ---------------------------------------------------------------------------------------------------------------------------
-- Impresa, o de vuelta a la cola si no salió. Solo cambia la que está tomada: marcar dos veces (o tarde, cuando otra estación ya la
-- retomó y la imprimió) no hace nada.
create or replace function retail.marcar_etiquetas(p_impresion_id uuid, p_impresa boolean)
returns void
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_ubicacion uuid;
begin
  select i.ubicacion_id into v_ubicacion from retail.impresiones_etiquetas i where i.id = p_impresion_id for update;
  if v_ubicacion is null then
    raise exception 'Esa tanda no existe.' using errcode = 'P0002', hint = 'tanda_no_existe';
  end if;
  if not retail.fn_puede_operar_ubicacion(v_ubicacion) then
    raise exception 'No operas en esa sede.' using errcode = '42501', hint = 'sede_ajena';
  end if;
  if p_impresa then
    update retail.impresiones_etiquetas set estado = 'impresa', impresa_en = now() where id = p_impresion_id and estado = 'tomada';
  else
    update retail.impresiones_etiquetas set estado = 'pendiente' where id = p_impresion_id and estado = 'tomada';
  end if;
end
$$;

revoke all on function retail.pedir_etiquetas(uuid, jsonb, boolean, boolean, uuid) from public, anon;
revoke all on function retail.pedir_rotulos(uuid, jsonb, uuid) from public, anon;
revoke all on function retail.fn_etiquetas_estado(uuid) from public, anon;
revoke all on function retail.tomar_etiquetas(uuid, text) from public, anon;
revoke all on function retail.marcar_etiquetas(uuid, boolean) from public, anon;
grant execute on function retail.pedir_etiquetas(uuid, jsonb, boolean, boolean, uuid) to authenticated;
grant execute on function retail.pedir_rotulos(uuid, jsonb, uuid) to authenticated;
grant execute on function retail.fn_etiquetas_estado(uuid) to authenticated;
grant execute on function retail.tomar_etiquetas(uuid, text) to authenticated;
grant execute on function retail.marcar_etiquetas(uuid, boolean) to authenticated;
