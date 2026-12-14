-- ============================================================================
-- 20261208175000 — El Taller ofrece y la sede pide (ADR-0738, corte 7a; Felipe 2026-12-08: «Sistema propone, sede confirma»)
--
-- EL PROBLEMA PRIMERO. El reparto lo decide el Taller (ADR-0738), y el Taller cobra cuando la sede recibe (ADR-0734, decisión 20). Sin un
-- pedido de la sede, el Taller podría fabricarse ingreso mandando prendas. Al 2026-12-08 nunca salió una prenda del Taller por un traslado, en
-- su almacén esperan 139 prendas de 3 modelos desde el 5-nov y no existe ningún pedido de una sede al Taller.
--
-- CONTRATO (Liskov)
--   PROMETE: el Taller ofrece un modelo de su almacén a una o varias tiendas, con cuánto de cada talla y color (`ofrecer_a_las_sedes`); nunca
--            más de lo que tiene libre (su stock menos lo apartado, lo ya pedido y lo ofrecido a otras sedes que siguen sin responder). Cada
--            tienda ve lo que se le ofrece (`fn_ofertas_taller_de_la_sede`) y responde (`responder_oferta_taller`): pide hasta lo ofrecido, y lo
--            que pide se vuelve un pedido de los de siempre («Pedir a otra sede», `separacion_pedidos`, con el Taller como origen), o dice «No,
--            gracias». Ofrecer otra vez el mismo modelo a la misma sede retira la oferta anterior. Todo firma con el responsable.
--   ASUME:   el pedido entre sedes de ADR-0242 (D-7) es LA forma de pedir prendas: el Taller lo ve en «Te piden» de Traslados y lo envía con
--            `enviar_pedido_a_otra_sede` (un traslado de siempre, que desde la actividad 2 lleva el precio del Taller por línea).
--   NO HACE: no cobra nada (eso es el corte 7b: la venta interna contra el pedido y lo de más «a prueba») ni devuelve (7c). No calcula la
--            propuesta: la arma la pantalla con las reglas 9 a 14 de ADR-0730 (`lib/reparto-taller-reglas.ts`); la base pone los límites.
--
-- DECIDÍ usar el pedido de siempre para lo que la sede pide, y una tabla al lado solo para la oferta. `pedir_a_otra_sede` aceptaba solo
-- tiendas; aquí acepta también al Taller como origen (un reemplazo anclado de una línea). DESCARTÉ una tabla de pedidos al Taller: serían
-- dos listas de pedidos y dos formas de enviarlos, que es justo lo que ADR-0242 descartó. DESCARTÉ también calcular la oferta en vivo, sin
-- guardarla: el Taller no decidiría cuándo ni qué ofrecer, y un «No, gracias» no tendría dónde quedar (el aviso volvería cada día).
-- SE ROMPE SI dos sedes responden a la vez y el Taller ya no tiene para las dos: la segunda recibe el mensaje de stock de `pedir_a_otra_sede`
-- («El Taller ya no tiene…») y puede pedir menos o decir que no. Y si una sede pide directo al Taller, sin oferta: es un pedido válido (lo
-- que se quiere: que pida la sede), pero puede comerse la reserva del 30 %. El Taller responde «No la tengo» como a cualquier pedido.
--
-- ESTADOS IMPOSIBLES QUE CIERRA
--   · Una oferta de algo que no es el Taller, o a algo que no es una tienda (disparador).
--   · Dos ofertas sin responder del mismo modelo a la misma tienda (índice único parcial).
--   · Una línea de otro modelo (disparador), o con cero prendas (check).
--   · Pedir más de lo ofrecido (check), una oferta pedida sin su pedido o un pedido sin oferta pedida (check), cerrada sin fecha (check).
--   · Ofrecer más de lo que el Taller tiene libre (la función, bajo un candado por Taller y modelo que también toma la respuesta).
--   · Ofrecer un modelo sin precio del Taller, que no podría salir (la función; el traslado ya lo frena, actividad 2).
--   · Leer o escribir las tablas por fuera de las funciones (RLS sin políticas y revoke).
--
-- CÓMO SE PEGA: una sola parte. Dos tablas nuevas, sus disparadores (`create or replace trigger`), funciones nuevas y dos reemplazos anclados:
-- `pedir_a_otra_sede` y el plan de la fusión de productos (`fn_fusion_productos_plan`: una oferta sin responder frena fusionar su modelo). Sin
-- `alter` de tablas en uso, sin políticas, sin `drop trigger`. Se puede pegar dos veces.
-- VERIFICACIÓN (después de pegar; t | t | t | t):
--   select to_regclass('retail.ofertas_taller') is not null,
--          position('''taller''' in pg_get_functiondef('retail.pedir_a_otra_sede(uuid,uuid,jsonb,text,uuid)'::regprocedure)) > 0,
--          has_function_privilege('authenticated', 'retail.responder_oferta_taller(uuid,jsonb,uuid)', 'execute'),
--          position('oferta_del_taller' in pg_get_functiondef('retail.fn_fusion_productos_plan(uuid,uuid[],jsonb)'::regprocedure)) > 0;
-- ============================================================================

set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- ---------- 1. La oferta ----------
create table if not exists retail.ofertas_taller (
  id            uuid primary key default gen_random_uuid(),
  taller_id     uuid not null references retail.ubicaciones (id),
  sede_id       uuid not null references retail.ubicaciones (id),
  producto_id   uuid not null references retail.productos (id),
  -- ofrecida: espera a la sede. pedida: la sede pidió (con su pedido en `grupo_id`). declinada: «No, gracias». retirada: el Taller la ofreció otra vez.
  estado        text not null default 'ofrecida' check (estado in ('ofrecida', 'pedida', 'declinada', 'retirada')),
  ofrecida_por  uuid not null references public.personas (id),
  ofrecida_en   timestamptz not null default now(),
  cerrada_por   uuid references public.personas (id),
  cerrada_en    timestamptz,
  -- El pedido de siempre (`separacion_pedidos.grupo_id`) que nació de pedirla.
  grupo_id      uuid,
  token_cliente uuid unique,
  constraint ofertas_taller_cerrada_con_fecha check ((estado = 'ofrecida') = (cerrada_en is null)),
  constraint ofertas_taller_pedida_con_pedido check ((estado = 'pedida') = (grupo_id is not null))
);
comment on table retail.ofertas_taller is
  'ADR-0738 (7a): el Taller ofrece un modelo de su almacén a una tienda; la tienda pide (y nace un pedido de separacion_pedidos) o dice que no.';
create unique index if not exists ofertas_taller_una_sin_responder on retail.ofertas_taller (sede_id, producto_id) where estado = 'ofrecida';
create index if not exists ofertas_taller_por_modelo on retail.ofertas_taller (taller_id, producto_id);

create table if not exists retail.oferta_taller_lineas (
  oferta_id   uuid not null references retail.ofertas_taller (id),
  variante_id uuid not null references retail.variantes (id),
  propuesta   integer not null check (propuesta > 0),
  -- Lo que la sede pidió de esa talla y color (0 = nada); nulo mientras no responde.
  pedida      integer check (pedida >= 0),
  primary key (oferta_id, variante_id),
  constraint oferta_taller_lineas_hasta_lo_ofrecido check (pedida is null or pedida <= propuesta)
);
comment on table retail.oferta_taller_lineas is 'ADR-0738 (7a): cuánto de cada talla y color ofreció el Taller y cuánto pidió la tienda.';

alter table retail.ofertas_taller enable row level security;
alter table retail.oferta_taller_lineas enable row level security;
revoke all on retail.ofertas_taller from anon, authenticated;
revoke all on retail.oferta_taller_lineas from anon, authenticated;

-- Del Taller a una tienda.
create or replace function retail.fn_oferta_taller_sedes_validas()
returns trigger
language plpgsql
set search_path = retail, public, extensions
as $$
begin
  if not exists (select 1 from retail.ubicaciones u where u.id = new.taller_id and u.tipo = 'taller') then
    raise exception 'Solo el Taller ofrece.' using errcode = 'P0001', hint = 'oferta_no_es_del_taller';
  end if;
  if not exists (select 1 from retail.ubicaciones u where u.id = new.sede_id and u.tipo = 'tienda') then
    raise exception 'Solo se le ofrece a una tienda.' using errcode = 'P0001', hint = 'oferta_no_es_a_una_tienda';
  end if;
  return new;
end
$$;
create or replace trigger trg_ofertas_taller_sedes before insert or update of taller_id, sede_id on retail.ofertas_taller
  for each row execute function retail.fn_oferta_taller_sedes_validas();
revoke all on function retail.fn_oferta_taller_sedes_validas() from public, anon, authenticated;

-- Cada línea, del modelo de su oferta.
create or replace function retail.fn_oferta_taller_linea_del_modelo()
returns trigger
language plpgsql
set search_path = retail, public, extensions
as $$
begin
  if not exists (select 1 from retail.ofertas_taller o join retail.variantes v on v.producto_id = o.producto_id
                  where o.id = new.oferta_id and v.id = new.variante_id) then
    raise exception 'Esa prenda no es del modelo que se ofrece.' using errcode = 'P0001', hint = 'oferta_linea_de_otro_modelo';
  end if;
  return new;
end
$$;
create or replace trigger trg_oferta_taller_lineas_del_modelo before insert or update of oferta_id, variante_id on retail.oferta_taller_lineas
  for each row execute function retail.fn_oferta_taller_linea_del_modelo();
revoke all on function retail.fn_oferta_taller_linea_del_modelo() from public, anon, authenticated;

-- ---------- 2. El Taller también recibe pedidos ----------
create or replace function pg_temp.reemplazar_20261208175000(p_firma text, p_viejo text, p_nuevo text)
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
  if v_n <> 1 then
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaba 1). Regenera el reemplazo desde su definición real.',
      p_firma, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

select pg_temp.reemplazar_20261208175000(
  'retail.pedir_a_otra_sede(uuid,uuid,jsonb,text,uuid)',
  $v$  if (select count(*) from ubicaciones where id in (p_ubicacion_id, p_origen_id) and tipo = 'tienda') <> 2 then
    raise exception 'Solo se pide entre tiendas';
  end if;$v$,
  $v$  -- 20261208175000 (ADR-0738, 7a): una tienda pide a otra tienda o al Taller.
  if not exists (select 1 from ubicaciones where id = p_ubicacion_id and tipo = 'tienda')
     or not exists (select 1 from ubicaciones where id = p_origen_id and tipo in ('tienda', 'taller')) then
    raise exception 'Una tienda pide a otra tienda o al Taller';
  end if;$v$
);

-- ---------- 2b. Una oferta sin responder frena la fusión de su modelo ----------
-- Si el modelo ofrecido se fusiona en otro, la tienda pediría tallas que ya no están a la venta. Como una prenda pendiente de recibir, frena al
-- duplicado (el que queda sigue igual); una oferta ya respondida es historia y se queda con él (`fusionar_productos.mjs`, caso 21).
select pg_temp.reemplazar_20261208175000(
  'retail.fn_fusion_productos_plan(uuid,uuid[],jsonb)',
  $v$        'mensaje', '«' || r.referencia || '» tiene una prenda pendiente en un envío por recibir. Resuélvela primero en Recibir.');
    end if;$v$,
  $v$        'mensaje', '«' || r.referencia || '» tiene una prenda pendiente en un envío por recibir. Resuélvela primero en Recibir.');
    end if;
    -- 20261208175000 (ADR-0738, 7a): una oferta del Taller sin responder.
    if r.id <> p_queda and exists (select 1 from retail.ofertas_taller ot where ot.producto_id = r.id and ot.estado = 'ofrecida') then
      v_bloqueos := v_bloqueos || jsonb_build_object('codigo', 'oferta_del_taller', 'producto_id', r.id,
        'mensaje', '«' || r.referencia || '» tiene una oferta del Taller sin responder. Que la tienda la responda en su Inicio antes de fusionar.');
    end if;$v$
);

-- ---------- 3. Lo que el Taller tiene libre para ofrecer, por talla y color ----------
-- Su stock menos lo apartado, lo que las sedes ya le pidieron y todavía no sale, y lo ofrecido sin respuesta a las sedes de `p_fuera_de`
-- (las que no se vuelven a ofrecer en esta tanda). Lo usan la lectura y la oferta: una sola cuenta.
create or replace function retail.fn_taller_libre_para_ofrecer(p_taller_id uuid, p_producto_id uuid, p_fuera_de uuid[])
returns table (variante_id uuid, disponible integer, pedido integer, ofrecido integer, libre integer)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select v.id,
         d.disponible,
         p.pedido,
         o.ofrecido,
         greatest(d.disponible - p.pedido - o.ofrecido, 0)
    from retail.variantes v
   cross join lateral (select coalesce(sum(s.cantidad - s.cantidad_apartada), 0)::integer as disponible
                         from retail.stock s where s.variante_id = v.id and s.ubicacion_id = p_taller_id) d
   cross join lateral (select coalesce(sum(sp.cantidad), 0)::integer as pedido
                         from retail.separacion_pedidos sp
                        where sp.variante_id = v.id and sp.ubicacion_origen_id = p_taller_id and sp.estado = 'pedido') p
   cross join lateral (select coalesce(sum(l.propuesta), 0)::integer as ofrecido
                         from retail.ofertas_taller ot join retail.oferta_taller_lineas l on l.oferta_id = ot.id
                        where ot.taller_id = p_taller_id and ot.estado = 'ofrecida' and l.variante_id = v.id
                          and not (ot.sede_id = any (coalesce(p_fuera_de, '{}'::uuid[])))) o
   where v.producto_id = p_producto_id;
$$;
revoke all on function retail.fn_taller_libre_para_ofrecer(uuid, uuid, uuid[]) from public, anon, authenticated;

-- ---------- 4. La lectura del Taller: lo que tiene libre, lo que vende cada tienda y cómo quedaron sus ofertas ----------
create or replace function retail.fn_reparto_del_taller(p_taller_id uuid, p_producto_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_categoria uuid;
  v_motores boolean;
begin
  if not (retail.fn_ve_modulo('produccion') and retail.fn_puede_operar_ubicacion(p_taller_id)) then
    raise exception 'Solo quien opera el Taller ve su reparto.' using errcode = '42501', hint = 'reparto_sin_permiso';
  end if;
  v_categoria := (select p.categoria_id from retail.productos p where p.id = p_producto_id);
  v_motores := coalesce(retail.fn_categoria_entra_a_motores(v_categoria), true);
  return jsonb_build_object(
    'categoria_entra_a_motores', v_motores,
    -- Cada talla y color con lo libre (todo, sin restar lo ofrecido sin respuesta: volver a ofrecer a una sede retira su oferta anterior).
    'variantes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'variante_id', l.variante_id, 'talla', t.valor, 'color', c.nombre, 'color_hex', c.hex,
               'disponible', l.disponible, 'pedido', l.pedido, 'libre', greatest(l.disponible - l.pedido, 0))
             order by c.nombre nulls first, t.valor nulls first)
        from retail.fn_taller_libre_para_ofrecer(p_taller_id, p_producto_id, array(select u.id from retail.ubicaciones u)) l
        join retail.variantes v on v.id = l.variante_id
        left join retail.tallas t on t.id = v.talla_id
        left join retail.colores c on c.codigo = v.color_codigo
       where v.activo), '[]'::jsonb),
    -- Cada tienda: lo que vendió de la categoría en los últimos 30 días (regla 13 de ADR-0730) y su última oferta de este modelo.
    'sedes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'sede_id', u.id, 'nombre', u.nombre,
               'vendidas', case when v_motores then (
                   select coalesce(sum(vi.cantidad), 0) from retail.ventas ve
                     join retail.venta_items vi on vi.venta_id = ve.id
                     join retail.variantes va on va.id = vi.variante_id
                     join retail.productos pr on pr.id = va.producto_id
                    where ve.ubicacion_id = u.id and ve.estado = 'completada' and not coalesce(ve.es_prueba, false)
                      and pr.categoria_id = v_categoria and ve.created_at >= now() - interval '30 days') end,
               'oferta', (select jsonb_build_object('id', o.id, 'estado', o.estado, 'ofrecida_en', o.ofrecida_en, 'cerrada_en', o.cerrada_en,
                                                    'propuesta', (select sum(l.propuesta) from retail.oferta_taller_lineas l where l.oferta_id = o.id),
                                                    'pedida', (select sum(l.pedida) from retail.oferta_taller_lineas l where l.oferta_id = o.id))
                            from retail.ofertas_taller o
                           where o.taller_id = p_taller_id and o.producto_id = p_producto_id and o.sede_id = u.id and o.estado <> 'retirada'
                           order by o.ofrecida_en desc limit 1))
             order by u.nombre)
        from retail.ubicaciones u
       where u.tipo = 'tienda' and u.activo), '[]'::jsonb)
  );
end
$$;
revoke all on function retail.fn_reparto_del_taller(uuid, uuid) from public, anon;
grant execute on function retail.fn_reparto_del_taller(uuid, uuid) to authenticated;

-- ---------- 5. Ofrecer ----------
-- p_ofertas: [{ "sede_id": uuid, "lineas": [{ "variante_id": uuid, "cantidad": int }] }]. Devuelve los ids de las ofertas, por sede.
create or replace function retail.ofrecer_a_las_sedes(p_taller_id uuid, p_producto_id uuid, p_ofertas jsonb, p_token uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_persona uuid;
  v_sedes uuid[];
  v_oferta uuid;
  v_hechas jsonb := '[]'::jsonb;
  v_primera boolean := true;
  r record;
  s record;
begin
  perform retail.fn_intento_con_huella('ofrecer_a_las_sedes', p_token,
    md5(jsonb_build_array(p_taller_id, p_producto_id, p_ofertas)::text));
  if p_token is not null then
    perform pg_advisory_xact_lock(hashtextextended('ofertas_taller:' || p_token::text, 0));
    if exists (select 1 from retail.ofertas_taller o where o.token_cliente = p_token) then
      -- Un reintento devuelve lo que ya se ofreció con ese token (la tanda entera nació en la misma transacción que su primera fila).
      return (select jsonb_agg(jsonb_build_object('sede_id', o.sede_id, 'oferta_id', o.id))
                from retail.ofertas_taller o
               where o.taller_id = p_taller_id and o.producto_id = p_producto_id
                 and o.ofrecida_en = (select o2.ofrecida_en from retail.ofertas_taller o2 where o2.token_cliente = p_token));
    end if;
  end if;
  if not (retail.fn_ve_modulo('produccion') and retail.fn_puede_operar_ubicacion(p_taller_id)) then
    raise exception 'Solo quien opera el Taller ofrece sus prendas.' using errcode = '42501', hint = 'reparto_sin_permiso';
  end if;
  if p_ofertas is null or jsonb_typeof(p_ofertas) <> 'array' or jsonb_array_length(p_ofertas) = 0 then
    raise exception 'Ofrece a por lo menos una tienda.' using errcode = 'P0001', hint = 'oferta_vacia';
  end if;
  if exists (select 1 from jsonb_array_elements(p_ofertas) e
              where jsonb_typeof(e -> 'lineas') <> 'array' or jsonb_array_length(e -> 'lineas') = 0 or jsonb_array_length(e -> 'lineas') > 100
                 or exists (select 1 from jsonb_array_elements(e -> 'lineas') l
                             where case when coalesce(l ->> 'cantidad', '') ~ '^[0-9]{1,6}$' then (l ->> 'cantidad')::integer < 1 else true end)) then
    raise exception 'Cada tienda lleva de 1 a 100 tallas y colores, cada una con 1 prenda o más.' using errcode = 'P0001', hint = 'oferta_lineas_invalidas';
  end if;
  -- Sin precio del Taller el modelo no puede salir (actividad 2, `traslado_sin_precio_taller`): ofrecerlo dejaría un pedido que no se puede mandar.
  if not exists (select 1 from retail.precios_taller pt where pt.producto_id = p_producto_id and pt.ubicacion_id = p_taller_id) then
    raise exception 'Ponle precio a este modelo antes de ofrecerlo.' using errcode = 'P0001', hint = 'oferta_sin_precio';
  end if;
  v_sedes := array(select distinct (e ->> 'sede_id')::uuid from jsonb_array_elements(p_ofertas) e);
  if cardinality(v_sedes) <> jsonb_array_length(p_ofertas) then
    raise exception 'Cada tienda va una sola vez.' using errcode = 'P0001', hint = 'oferta_sede_repetida';
  end if;

  -- Una oferta a la vez por Taller y modelo: dos ofertas (o una oferta y una respuesta) no se reparten lo mismo.
  perform pg_advisory_xact_lock(hashtextextended('reparto_taller:' || p_taller_id::text || ':' || p_producto_id::text, 0));

  -- Lo que se ofrece en esta tanda, por talla y color, contra lo libre (sin contar las ofertas que esta tanda retira).
  for r in
    select x.variante_id, x.cantidad, l.libre,
           (select p.referencia || coalesce(' ' || co.nombre, '') || coalesce(' ' || ta.valor, '')
              from retail.variantes va join retail.productos p on p.id = va.producto_id
              left join retail.colores co on co.codigo = va.color_codigo left join retail.tallas ta on ta.id = va.talla_id
             where va.id = x.variante_id) as nombre
      from (select (l ->> 'variante_id')::uuid as variante_id, sum((l ->> 'cantidad')::integer) as cantidad
              from jsonb_array_elements(p_ofertas) e cross join lateral jsonb_array_elements(e -> 'lineas') l
             group by 1) x
      left join retail.fn_taller_libre_para_ofrecer(p_taller_id, p_producto_id, v_sedes) l on l.variante_id = x.variante_id
  loop
    if r.libre is null then
      raise exception 'Esa prenda no es del modelo que se ofrece.' using errcode = 'P0001', hint = 'oferta_linea_de_otro_modelo';
    end if;
    if r.cantidad > r.libre then
      raise exception 'De % el Taller tiene % libres: no puede ofrecer %.', r.nombre, r.libre, r.cantidad
        using errcode = 'P0001', hint = 'oferta_mas_de_lo_libre';
    end if;
  end loop;

  v_persona := retail.fn_actor_persona_id(true);
  -- Ofrecer otra vez a una sede retira su oferta anterior sin responder.
  update retail.ofertas_taller o
     set estado = 'retirada', cerrada_por = v_persona, cerrada_en = now()
   where o.taller_id = p_taller_id and o.producto_id = p_producto_id and o.estado = 'ofrecida' and o.sede_id = any (v_sedes);

  for s in select (e ->> 'sede_id')::uuid as sede_id, e -> 'lineas' as lineas from jsonb_array_elements(p_ofertas) e loop
    insert into retail.ofertas_taller (taller_id, sede_id, producto_id, ofrecida_por, token_cliente)
      values (p_taller_id, s.sede_id, p_producto_id, v_persona, case when v_primera then p_token end)
      returning id into v_oferta;
    v_primera := false;
    insert into retail.oferta_taller_lineas (oferta_id, variante_id, propuesta)
      select v_oferta, (l ->> 'variante_id')::uuid, sum((l ->> 'cantidad')::integer)
        from jsonb_array_elements(s.lineas) l group by 2;
    v_hechas := v_hechas || jsonb_build_object('sede_id', s.sede_id, 'oferta_id', v_oferta);
  end loop;
  return v_hechas;
end
$$;
revoke all on function retail.ofrecer_a_las_sedes(uuid, uuid, jsonb, uuid) from public, anon;
grant execute on function retail.ofrecer_a_las_sedes(uuid, uuid, jsonb, uuid) to authenticated;

-- ---------- 6. Lo que se le ofrece a una tienda ----------
create or replace function retail.fn_ofertas_taller_de_la_sede(p_ubicacion_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
begin
  if not retail.fn_puede_operar_ubicacion(p_ubicacion_id) then
    raise exception 'No ves lo que se le ofrece a esa sede.' using errcode = '42501', hint = 'oferta_sin_permiso';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', o.id, 'ofrecida_en', o.ofrecida_en, 'taller', ut.nombre,
             'producto_id', p.id, 'referencia', p.referencia,
             'categoria', jsonb_build_object('nombre', c.nombre, 'prefijo', c.prefijo, 'familia', c.familia),
             'lineas', (select jsonb_agg(jsonb_build_object('variante_id', l.variante_id, 'talla', t.valor, 'color', co.nombre, 'color_hex', co.hex,
                                                           'propuesta', l.propuesta)
                                         order by co.nombre nulls first, t.valor nulls first)
                          from retail.oferta_taller_lineas l join retail.variantes v on v.id = l.variante_id
                          left join retail.tallas t on t.id = v.talla_id left join retail.colores co on co.codigo = v.color_codigo
                         where l.oferta_id = o.id))
           order by o.ofrecida_en)
      from retail.ofertas_taller o
      join retail.productos p on p.id = o.producto_id
      join retail.categorias c on c.id = p.categoria_id
      join retail.ubicaciones ut on ut.id = o.taller_id
     where o.sede_id = p_ubicacion_id and o.estado = 'ofrecida'), '[]'::jsonb);
end
$$;
revoke all on function retail.fn_ofertas_taller_de_la_sede(uuid) from public, anon;
grant execute on function retail.fn_ofertas_taller_de_la_sede(uuid) to authenticated;

-- ---------- 7. Responder: pedir o «No, gracias» ----------
-- p_lineas: [{ "variante_id": uuid, "cantidad": int }], de 0 a lo ofrecido. Todo en 0 = «No, gracias». Devuelve { estado, grupo_id }.
create or replace function retail.responder_oferta_taller(p_oferta_id uuid, p_lineas jsonb, p_token uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_o retail.ofertas_taller%rowtype;
  v_persona uuid;
  v_pedir jsonb;
  v_grupo uuid;
  v_malas integer;
begin
  perform retail.fn_intento_con_huella('responder_oferta_taller', p_token, md5(jsonb_build_array(p_oferta_id, p_lineas)::text));
  for v_o in select * from retail.ofertas_taller o where o.id = p_oferta_id loop exit; end loop;
  if v_o.id is null then
    raise exception 'Esa oferta ya no existe.' using errcode = 'P0001', hint = 'oferta_no_existe';
  end if;
  if not retail.fn_puede_operar_ubicacion(v_o.sede_id) then
    raise exception 'Solo la tienda a la que se le ofrece responde.' using errcode = '42501', hint = 'oferta_sin_permiso';
  end if;
  -- El mismo candado que la oferta: responder y volver a ofrecer no se cruzan.
  perform pg_advisory_xact_lock(hashtextextended('reparto_taller:' || v_o.taller_id::text || ':' || v_o.producto_id::text, 0));
  for v_o in select * from retail.ofertas_taller o where o.id = p_oferta_id for update loop exit; end loop;
  if v_o.estado <> 'ofrecida' then
    -- Un reintento de la misma respuesta devuelve lo que quedó; otra respuesta, el aviso.
    if p_token is not null and v_o.estado in ('pedida', 'declinada') and exists (
         select 1 from retail.intentos_con_token i where i.operacion = 'responder_oferta_taller' and i.token = p_token) then
      return jsonb_build_object('estado', v_o.estado, 'grupo_id', v_o.grupo_id);
    end if;
    raise exception 'Esta oferta ya se respondió o el Taller la cambió: vuelve a abrirla.' using errcode = 'P0001', hint = 'oferta_ya_respondida';
  end if;
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' then
    raise exception 'Di cuántas pides de cada talla y color.' using errcode = 'P0001', hint = 'oferta_lineas_invalidas';
  end if;
  v_malas := (select count(*) from jsonb_array_elements(p_lineas) e
               where not exists (select 1 from retail.oferta_taller_lineas l
                                  where l.oferta_id = p_oferta_id and l.variante_id::text = e ->> 'variante_id')
                  or case when coalesce(e ->> 'cantidad', '') ~ '^[0-9]{1,6}$' then false else true end);
  if v_malas > 0 then
    raise exception 'Cada línea es una talla y color de la oferta, con 0 prendas o más.' using errcode = 'P0001', hint = 'oferta_lineas_invalidas';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lineas) e join retail.oferta_taller_lineas l
               on l.oferta_id = p_oferta_id and l.variante_id::text = e ->> 'variante_id'
              group by l.variante_id, l.propuesta having sum((e ->> 'cantidad')::integer) > l.propuesta) then
    raise exception 'No se puede pedir más de lo que ofrece el Taller.' using errcode = 'P0001', hint = 'oferta_pide_de_mas';
  end if;

  v_persona := retail.fn_actor_persona_id(true);
  update retail.oferta_taller_lineas l
     set pedida = coalesce((select sum((e ->> 'cantidad')::integer) from jsonb_array_elements(p_lineas) e
                             where e ->> 'variante_id' = l.variante_id::text), 0)
   where l.oferta_id = p_oferta_id;
  v_pedir := (select jsonb_agg(jsonb_build_object('variante_id', l.variante_id, 'cantidad', l.pedida))
                from retail.oferta_taller_lineas l where l.oferta_id = p_oferta_id and l.pedida > 0);
  if v_pedir is null then
    update retail.ofertas_taller set estado = 'declinada', cerrada_por = v_persona, cerrada_en = now() where id = p_oferta_id;
    return jsonb_build_object('estado', 'declinada', 'grupo_id', null);
  end if;
  -- El pedido de siempre: el Taller lo ve en «Te piden» y lo envía con su traslado.
  v_grupo := retail.pedir_a_otra_sede(v_o.sede_id, v_o.taller_id, v_pedir, 'Oferta del Taller', p_token);
  update retail.ofertas_taller set estado = 'pedida', grupo_id = v_grupo, cerrada_por = v_persona, cerrada_en = now() where id = p_oferta_id;
  return jsonb_build_object('estado', 'pedida', 'grupo_id', v_grupo);
end
$$;
revoke all on function retail.responder_oferta_taller(uuid, jsonb, uuid) from public, anon;
grant execute on function retail.responder_oferta_taller(uuid, jsonb, uuid) to authenticated;
