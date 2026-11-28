-- ADR-0721 · Compras por bolsa, actividad 1: apuntar una bolsa.
--
-- Cada bolsa que sale de Lima lleva un número (sticker numerado). La compradora la apunta al pagar: el papel de siempre
-- (`compra_papeles`: proveedor, total del ticket, cuánto pagó y cómo, foto, ronda) y, colgadas de él, una bolsa por tienda
-- (`compra_bolsas`: tienda, sticker, prendas y lo que costó). Ya no se escribe prenda por prenda ni el precio de venta: eso lo
-- pone la tienda al contar (ADR-0721). El fardo es el envío de siempre (`despachos`); una bolsa sin envío todavía está «por salir».
--
-- Por qué una tabla propia y no `ordenes_compra`: las órdenes esperan una línea por prenda (`orden_compra_items`) y varias funciones
-- las suman, y las compras ya anotadas con líneas siguen pendientes de mandar. Con una tabla aparte lo viejo y lo nuevo conviven.
--
-- Partes (sql-produccion.md, «Políticas y deadlocks»): la 1 crea la tabla (nadie la usa todavía), la 2 la función de guardar y la
-- de leer, la 3 le enseña a «Mis compras» las bolsas de cada papel. Sin políticas: la tabla se lee y se escribe solo por funciones
-- `security definer`, así que queda con RLS encendido y sin políticas.

-- ===== PARTE 1 · La tabla de las bolsas =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

create table if not exists retail.compra_bolsas (
  id uuid primary key default gen_random_uuid(),
  papel_id uuid not null references retail.compra_papeles (id),
  ubicacion_destino_id uuid not null references retail.ubicaciones (id),
  marca_id uuid references retail.marcas (id),
  -- El número impreso en el sticker (rollo numerado): se guarda como número para que «412» y «0412» sean el mismo.
  sticker integer not null check (sticker between 1 and 999999),
  prendas integer not null check (prendas between 1 and 2000),
  -- Lo que costó lo de esta bolsa: su parte del ticket. Las bolsas de un papel suman el total del papel. Nunca S/ 0: una bolsa lleva
  -- prendas, y a S/ 0 la tienda las recibiría sin costo (caos semilla 721, Felipe 2026-11-28).
  monto numeric(12, 2) not null check (monto > 0),
  -- El fardo (envío) en que salió; sin él, la bolsa está «por salir».
  despacho_id uuid references retail.despachos (id),
  estado text not null default 'vigente' check (estado in ('vigente', 'anulada')),
  creada_por uuid not null,
  creada_en timestamptz not null default now(),
  constraint compra_bolsas_una_por_tienda unique (papel_id, ubicacion_destino_id)
);
comment on table retail.compra_bolsas is
  'ADR-0721: cada bolsa que sale de Lima, con su sticker numerado, su tienda, sus prendas y lo que costó. Cuelga del papel de la compra (compra_papeles); el fardo es el envío (despachos). Solo por funciones security definer.';

-- Un sticker no se repite entre las bolsas vigentes: la tienda abre la bolsa por su número.
create unique index if not exists compra_bolsas_sticker_vigente on retail.compra_bolsas (sticker) where estado = 'vigente';
create index if not exists compra_bolsas_por_salir on retail.compra_bolsas (ubicacion_destino_id) where despacho_id is null and estado = 'vigente';
create index if not exists compra_bolsas_despacho on retail.compra_bolsas (despacho_id) where despacho_id is not null;

alter table retail.compra_bolsas enable row level security;
revoke all on table retail.compra_bolsas from anon, authenticated;

-- ===== PARTE 2 · Apuntar una bolsa (o varias, una por tienda) =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- p_bolsas: [{ "destino_id": uuid, "prendas": int, "monto": numeric, "sticker": int }], una por tienda.
-- p_id es el identificador del papel que pone la pantalla al abrirse: un doble toque o un reintento tras un corte devuelve lo que ya quedó.
create or replace function retail.apuntar_bolsas(
  p_id uuid,
  p_proveedor_id uuid,
  p_marca_id uuid,
  p_tipo text,
  p_monto numeric,
  p_foto_ruta text,
  p_pagado numeric,
  p_medio text,
  p_bolsas jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actor uuid;
  v_tipo text := lower(btrim(coalesce(p_tipo, '')));
  v_monto numeric := round(p_monto, 2);
  v_pagado numeric := round(p_pagado, 2);
  v_medio text := nullif(lower(btrim(coalesce(p_medio, ''))), '');
  v_foto text := nullif(btrim(coalesce(p_foto_ruta, '')), '');
  v_huella text;
  v_b jsonb;
  v_pos integer := 0;
  v_destino uuid;
  v_prendas integer;
  v_monto_b numeric;
  v_sticker integer;
  v_suma_monto numeric := 0;
  v_destinos uuid[] := '{}';
  v_stickers integer[] := '{}';
  v_existente record;
  v_otra text;
  v_restriccion text;
begin
  if retail.fn_ve_modulo('ordenes_compra') is not true then
    raise exception 'Apuntar una bolsa necesita el módulo «Mi plata para compras» en tu rol' using errcode = '42501', hint = 'ordenes_compra_sin_modulo';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Elige quién hace esta compra' using errcode = '42501', hint = 'responsable_requerido';
  end if;
  if p_id is null then
    raise exception 'Falta el identificador de la compra: vuelve a abrirla' using errcode = 'P0001', hint = 'compra_rapida_sin_id';
  end if;

  v_huella := md5(jsonb_build_array('bolsa', p_proveedor_id, p_marca_id, v_tipo, p_monto::text, v_foto, p_pagado::text, v_medio, p_bolsas)::text);

  -- El mismo papel otra vez (doble toque, reintento): devuelve lo que ya quedó; con otros datos, lo dice.
  for v_existente in select c.id, c.huella, c.registrado_por from retail.compra_papeles c where c.id = p_id loop
    if v_existente.huella <> v_huella or v_existente.registrado_por <> v_actor then
      raise exception 'Esa compra ya se guardó con otros datos: recarga la pantalla' using errcode = 'P0001', hint = 'compra_rapida_otros_datos';
    end if;
    return jsonb_build_object('papel_id', p_id, 'bolsas', retail.fn_bolsas_del_papel(p_id));
  end loop;

  if p_proveedor_id is null or not exists (select 1 from retail.proveedores p where p.id = p_proveedor_id) then
    raise exception 'Elige de qué marca o proveedor es' using errcode = 'P0001', hint = 'orden_compra_proveedor';
  end if;
  if p_marca_id is not null and not exists (select 1 from retail.marcas m where m.id = p_marca_id) then
    raise exception 'Esa marca ya no está: elígela de nuevo' using errcode = 'P0001', hint = 'bolsa_marca';
  end if;
  if v_tipo not in ('factura', 'boleta', 'nota_venta', 'sin_comprobante') then
    raise exception 'Elige qué papel te dieron: factura, boleta, nota de venta o ninguno' using errcode = 'P0001', hint = 'compra_rapida_tipo';
  end if;
  if v_monto is null or v_monto = 'NaN'::numeric or v_monto <= 0 or v_monto > 1000000 then
    raise exception 'Escribe el total del ticket: un monto mayor que cero' using errcode = 'P0001', hint = 'monto_invalido';
  end if;
  if v_monto <> p_monto then
    raise exception 'El total admite como máximo 2 decimales' using errcode = 'P0001', hint = 'monto_invalido';
  end if;
  if v_foto is not null and v_foto !~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$' then
    raise exception 'La foto del ticket no se subió bien: vuelve a tomarla' using errcode = 'P0001', hint = 'compra_rapida_foto';
  end if;

  -- Cuánto pagó ahora: de 0 al total; con algo pagado, cómo (de eso sale de qué plata se descuenta).
  if v_pagado is null or v_pagado = 'NaN'::numeric or v_pagado < 0 or v_pagado > v_monto then
    raise exception 'Lo que pagas ahora va de S/ 0 al total del ticket' using errcode = 'P0001', hint = 'compra_rapida_pagado';
  end if;
  if v_pagado <> p_pagado then
    raise exception 'Lo que pagas ahora admite como máximo 2 decimales' using errcode = 'P0001', hint = 'compra_rapida_pagado';
  end if;
  if v_pagado = 0 then
    v_medio := null;
  elsif v_medio is null or v_medio not in ('yape', 'efectivo', 'transferencia') then
    raise exception 'Elige cómo pagaste: Yape, efectivo o transferencia' using errcode = 'P0001', hint = 'compra_rapida_medio';
  end if;

  -- Las bolsas: una por tienda, con su sticker; entre todas, el total del ticket.
  if p_bolsas is null or jsonb_typeof(p_bolsas) <> 'array' or jsonb_array_length(p_bolsas) = 0 then
    raise exception 'Elige a qué tienda va' using errcode = 'P0001', hint = 'bolsa_sin_tienda';
  end if;
  if jsonb_array_length(p_bolsas) > 10 then
    raise exception 'Una compra va a 10 tiendas como máximo' using errcode = 'P0001', hint = 'bolsa_muchas';
  end if;
  for v_b in select value from jsonb_array_elements(p_bolsas) loop
    v_pos := v_pos + 1;
    if jsonb_typeof(v_b) <> 'object' then
      raise exception 'La bolsa % no se entiende', v_pos using errcode = 'P0001', hint = 'bolsa_no_se_entiende';
    end if;
    begin
      v_destino := (v_b ->> 'destino_id')::uuid;
      v_prendas := (v_b ->> 'prendas')::integer;
      v_monto_b := (v_b ->> 'monto')::numeric;
      v_sticker := (v_b ->> 'sticker')::integer;
    exception when others then
      raise exception 'La bolsa % no se entiende', v_pos using errcode = 'P0001', hint = 'bolsa_no_se_entiende';
    end;
    if v_destino is null or not exists (select 1 from retail.ubicaciones u where u.id = v_destino and u.tipo in ('tienda', 'almacen') and u.activo) then
      raise exception 'Elige a qué tienda va la bolsa %', v_pos using errcode = 'P0001', hint = 'compra_rapida_destino';
    end if;
    if v_destino = any (v_destinos) then
      raise exception 'Una tienda va una sola vez: junta sus prendas en una bolsa' using errcode = 'P0001', hint = 'bolsa_tienda_repetida';
    end if;
    if v_prendas is null or v_prendas < 1 or v_prendas > 2000 then
      raise exception 'Escribe cuántas prendas lleva la bolsa %: de 1 a 2000', v_pos using errcode = 'P0001', hint = 'bolsa_prendas';
    end if;
    if v_monto_b is null or v_monto_b = 'NaN'::numeric or v_monto_b < 0 or round(v_monto_b, 2) <> v_monto_b then
      raise exception 'El monto de la bolsa % no se entiende', v_pos using errcode = 'P0001', hint = 'bolsa_monto';
    end if;
    if v_monto_b = 0 then
      raise exception 'La bolsa % va en S/ 0: cada bolsa lleva su parte del ticket', v_pos using errcode = 'P0001', hint = 'bolsa_monto';
    end if;
    if v_sticker is null or v_sticker < 1 or v_sticker > 999999 then
      raise exception 'Escribe el número del sticker de la bolsa %', v_pos using errcode = 'P0001', hint = 'bolsa_sticker';
    end if;
    if v_sticker = any (v_stickers) then
      raise exception 'Cada bolsa lleva su propio sticker: el % está dos veces', lpad(v_sticker::text, greatest(4, length(v_sticker::text)), '0') using errcode = 'P0001', hint = 'bolsa_sticker_repetido';
    end if;
    v_otra := (select coalesce(m.nombre, pr.nombre)
                 from retail.compra_bolsas b
                 join retail.compra_papeles c on c.id = b.papel_id
                 join retail.proveedores pr on pr.id = c.proveedor_id
                 left join retail.marcas m on m.id = b.marca_id
                where b.sticker = v_sticker and b.estado = 'vigente');
    if v_otra is not null then
      raise exception 'El sticker % ya está en otra bolsa (%): revisa el número', lpad(v_sticker::text, greatest(4, length(v_sticker::text)), '0'), v_otra
        using errcode = 'P0001', hint = 'bolsa_sticker_repetido';
    end if;
    v_destinos := v_destinos || v_destino;
    v_stickers := v_stickers || v_sticker;
    v_suma_monto := v_suma_monto + v_monto_b;
  end loop;
  if v_suma_monto <> v_monto then
    raise exception 'Las bolsas suman S/ % y el ticket dice S/ %: corrige los montos', to_char(v_suma_monto, 'FM999999990.00'), to_char(v_monto, 'FM999999990.00')
      using errcode = 'P0001', hint = 'bolsa_suma_monto';
  end if;

  -- El papel de siempre (la ronda la pone su disparador y exige que esté abierta). Se dice cuánto pagó y cómo: el disparador del pago
  -- solo pone «todo en efectivo» cuando no viene.
  --
  -- Dos guardados en el mismo instante (dos pestañas con la misma compra, o dos compradoras con el mismo sticker) pasan juntos las
  -- revisiones de arriba: ninguno ve lo del otro hasta que se confirma. El segundo tropieza con la llave del papel o con el índice del
  -- sticker; aquí se le responde como si hubiera llegado después, nunca con el error crudo de Postgres (caos semilla 721, 2026-11-28).
  -- El bloque deshace lo suyo, así que un papel nunca queda sin sus bolsas.
  begin
    insert into retail.compra_papeles (id, persona_id, proveedor_id, tipo, monto, foto_ruta, fecha, huella, registrado_por, pagado, medio_pago)
    values (p_id, v_actor, p_proveedor_id, v_tipo, v_monto, v_foto, retail.fn_hoy_lima(), v_huella, v_actor, v_pagado, v_medio);

    insert into retail.compra_bolsas (papel_id, ubicacion_destino_id, marca_id, sticker, prendas, monto, creada_por)
    select p_id, (b ->> 'destino_id')::uuid, p_marca_id, (b ->> 'sticker')::integer, (b ->> 'prendas')::integer, (b ->> 'monto')::numeric, v_actor
      from jsonb_array_elements(p_bolsas) b;
  exception when unique_violation then
    get stacked diagnostics v_restriccion = constraint_name;
    if v_restriccion = 'compra_papeles_pkey' then
      for v_existente in select c.id, c.huella, c.registrado_por from retail.compra_papeles c where c.id = p_id loop
        if v_existente.huella <> v_huella or v_existente.registrado_por <> v_actor then
          raise exception 'Esa compra ya se guardó con otros datos: recarga la pantalla' using errcode = 'P0001', hint = 'compra_rapida_otros_datos';
        end if;
        return jsonb_build_object('papel_id', p_id, 'bolsas', retail.fn_bolsas_del_papel(p_id));
      end loop;
    elsif v_restriccion = 'compra_bolsas_sticker_vigente' then
      -- La misma frase que el camino en orden: qué sticker y de quién es la bolsa que lo tiene.
      for v_existente in select b.sticker, coalesce(m.nombre, pr.nombre) as nombre
                           from retail.compra_bolsas b
                           join retail.compra_papeles c on c.id = b.papel_id
                           join retail.proveedores pr on pr.id = c.proveedor_id
                           left join retail.marcas m on m.id = b.marca_id
                          where b.estado = 'vigente' and b.sticker = any (v_stickers)
                          order by b.sticker
                          limit 1 loop
        raise exception 'El sticker % ya está en otra bolsa (%): revisa el número', lpad(v_existente.sticker::text, greatest(4, length(v_existente.sticker::text)), '0'), v_existente.nombre
          using errcode = 'P0001', hint = 'bolsa_sticker_repetido';
      end loop;
      raise exception 'Uno de los stickers ya está en otra bolsa: revisa los números' using errcode = 'P0001', hint = 'bolsa_sticker_repetido';
    end if;
    raise;
  end;

  -- Actividad (ADR-0207), en el módulo donde vive el botón. Si falla, igual queda.
  begin
    perform retail.fn_actividad_anotar('ordenes_compra', 'bolsa_apuntada',
      format('apuntó %s %s, sticker %s', jsonb_array_length(p_bolsas), case when jsonb_array_length(p_bolsas) = 1 then 'bolsa' else 'bolsas' end,
             array_to_string(array(select lpad(s::text, greatest(4, length(s::text)), '0') from unnest(v_stickers) s), ', ')),
      v_actor, retail.fn_actividad_terminal_ahora(), null, null, 'compra_papeles', p_id::text, now(),
      jsonb_build_object('bolsas', jsonb_array_length(p_bolsas), 'monto', v_monto, 'pagado', v_pagado), 'vivo');
  exception when others then
    raise warning 'actividad: no se anotó la bolsa %: %', p_id, sqlerrm;
  end;

  return jsonb_build_object('papel_id', p_id, 'bolsas', retail.fn_bolsas_del_papel(p_id));
end $$;

-- Las bolsas de un papel, para la pantalla: tienda, sticker, prendas, lo que costó y en qué fardo salió (si salió).
create or replace function retail.fn_bolsas_del_papel(p_papel_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', b.id,
           'tienda_id', b.ubicacion_destino_id,
           'tienda', u.nombre,
           'sticker', b.sticker,
           'prendas', b.prendas,
           'monto', b.monto,
           'marca', m.nombre,
           'envio', case when d.id is not null then 'ENV-' || lpad(d.numero::text, 6, '0') end,
           'envio_estado', d.estado
         ) order by u.nombre), '[]'::jsonb)
    from retail.compra_bolsas b
    join retail.ubicaciones u on u.id = b.ubicacion_destino_id
    left join retail.marcas m on m.id = b.marca_id
    left join retail.despachos d on d.id = b.despacho_id
   where b.papel_id = p_papel_id and b.estado = 'vigente'
$$;

comment on function retail.apuntar_bolsas(uuid, uuid, uuid, text, numeric, text, numeric, text, jsonb) is
  'ADR-0721: apunta una compra por bolsas (una por tienda, con su sticker): el papel con lo pagado y cómo, y sus bolsas. Mismo id, mismos datos: devuelve lo que ya quedó.';
comment on function retail.fn_bolsas_del_papel(uuid) is 'ADR-0721: las bolsas vigentes de un papel, con su tienda, sticker, prendas, monto y fardo.';

revoke all on function retail.apuntar_bolsas(uuid, uuid, uuid, text, numeric, text, numeric, text, jsonb) from public, anon;
grant execute on function retail.apuntar_bolsas(uuid, uuid, uuid, text, numeric, text, numeric, text, jsonb) to authenticated;
revoke all on function retail.fn_bolsas_del_papel(uuid) from public, anon, authenticated;

-- ===== PARTE 3 · «Mis compras» ve las bolsas de cada papel =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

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

select pg_temp.reemplazar('retail.fn_mi_plata_compras()',
$v$'pagado', c.pagado, 'medio_pago', c.medio_pago,$v$,
$v$'pagado', c.pagado, 'medio_pago', c.medio_pago, 'bolsas', retail.fn_bolsas_del_papel(c.id),$v$, 1);
