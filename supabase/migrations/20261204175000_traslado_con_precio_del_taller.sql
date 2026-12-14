-- ============================================================================
-- 20261204175000 — Lo que sale del Taller lleva su precio y su costo real (ADR-0733, actividad 2)
--
-- EL PROBLEMA PRIMERO. Desde la actividad 1 el Taller fija a cuánto entrega cada modelo, pero el traslado que lleva las prendas a una tienda
-- no lo sabe: sale con la cantidad y nada más. Sin el precio en la línea, el ingreso del Taller (actividad 3) no tiene de dónde salir, y sin
-- el costo real en la misma línea, lo que el Taller gana con cada caja (y lo que el consolidado tiene que quitar, actividad 4) se perdería
-- en cuanto el costo de la prenda cambie con la orden siguiente.
--
-- CONTRATO (Liskov)
--   PROMETE: cada línea de un traslado que sale del Taller hacia otra sede, de un modelo que cosió ese Taller, guarda en
--            `transferencia_items_taller` el precio del Taller vigente al enviar (la fila de `precios_taller`, que no cambia) y su costo real
--            por prenda. Si el modelo no tiene precio, el envío entero no sale (pista `traslado_sin_precio_taller`, con el modelo en el
--            detalle). Lo guardado no se cambia ni se borra. `fn_taller_precios_para_enviar` le dice al formulario qué modelos del almacén
--            tienen precio y desde qué orden ponérselo; `fn_traslado_precios_taller` le da al detalle el precio de cada línea y su total.
--   ASUME:   `iniciar_traslado` es la única que escribe `transferencia_items` (consultado el 2026-12-04) y lo hace dentro de su transacción:
--            si esta revisión frena una línea, no sale ninguna. El costo de cada orden entra a `costo_historial` con origen `produccion` al
--            guardarla en el almacén, y revertirla deja su fila `reversion` (D-45, ADR-0067).
--   NO HACE: no registra el ingreso del Taller (actividad 3), no cambia `variantes.costo` ni el stock, no le pone precio a lo que vuelve al
--            Taller ni a lo que el Taller no cosió (una prenda comprada que vino por un arreglo sale como siempre).
--
-- EL COSTO REAL (Felipe 2026-12-04: «Promedio de sus órdenes», la misma regla del costo en todo el ERP). Es el costo de la prenda en el
-- ERP al enviarla, `variantes.costo`: el promedio ponderado que recalcula cada orden al guardarse en el almacén (ADR-0067), sin las órdenes
-- revertidas (revertir devuelve el costo al de antes). Una sola regla de costo en todo el sistema: el Taller y el inventario de las tiendas
-- dicen lo mismo de la misma prenda. Medido en producción el 2026-12-04: las 32 tallas y colores que cosió el Taller tienen una orden cada
-- una, sin compras mezcladas, y su costo en el ERP es exactamente el de su orden.
--
-- ESTADOS IMPOSIBLES QUE CIERRA
--   · Una prenda del Taller que sale a una tienda sin precio del Taller — la revisión frena el envío entero.
--   · Una línea con el precio de OTRO modelo — el precio se busca por el modelo de la prenda de esa misma línea, aquí y en ningún otro lado.
--   · Dos precios para la misma línea — la llave es la línea.
--   · Reescribir el precio o el costo con que salió una caja — disparador: lo enviado no se toca.
--   · Leer o escribir la tabla por fuera de las funciones — RLS sin políticas y revoke.
--
-- DECIDÍ una tabla al lado de `transferencia_items` (una fila por línea que sale del Taller) que guarda la fila de `precios_taller` y el
-- costo real, y un disparador en `transferencia_items` que la llena. DESCARTÉ agregar columnas a `transferencia_items`: es del núcleo del
-- stock, la usan todos los traslados entre tiendas (que no tienen precio del Taller) y quedarían nulas en casi todas las filas. DESCARTÉ
-- también recrear `iniciar_traslado`: tiene parches de varias ramas encima y recrearla los pisaría (memoria «parches vivos»); el
-- disparador corre dentro de su misma transacción, así que frena igual. Y DESCARTÉ copiar el precio en la línea: la fila de
-- `precios_taller` no cambia nunca, guardar su id ya lo congela y deja una sola fuente.
-- SE ROMPE SI una función nueva que arma traslados atrapa el error de esta revisión para seguir con las demás líneas: la caja saldría
-- con una prenda del Taller sin precio. El disparador corre igual por cualquier camino (es `security definer`); lo que no puede es
-- impedir que alguien se trague su error. Y si el Taller manda prendas de un modelo que cosió OTRO Taller: hoy hay uno solo. El costo
-- real SE ROMPE SI a una talla y color que el Taller cose le entra también una compra (Recibir con «CAYLA SAC» o con un proveedor): el
-- promedio del ERP la mezcla y el costo real sube con el precio de esa compra. El 2026-12-04 no había ninguna. La actividad 6 cierra la
-- puerta de «CAYLA SAC», pero no la de los confeccionistas de afuera, que traen los mismos modelos: Felipe decide antes de la actividad 4
-- si el costo del Taller sigue siendo el del ERP o solo el de sus órdenes (ADR-0733, decisión 10).
--
-- CÓMO VERIFICAR. pnpm pruebas:traslado-con-precio-del-taller
-- CÓMO SE PEGA. Después de 20261204154000 (la actividad 1: usa `precios_taller`). Una sola parte: crea una tabla nueva y un disparador en
-- `transferencia_items` (`create or replace trigger`, candado corto, con `lock_timeout`). Se puede pegar dos veces. Felipe 2026-12-04: las
-- migraciones de las 9 actividades se pegan al final, en orden. NO ANTES QUE LA WEB: desde que se pega, lo que el Taller cosió no sale sin
-- precio, y el precio solo se pone desde la web nueva. Orden: pegar 20261204154000 → fusionar y esperar la web publicada → el Taller les
-- pone precio a sus modelos desde la página de cada orden → pegar esta (ADR-0733, «SQL para producción»).
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- ---------- 1. ¿Este modelo lo cosió este Taller? ----------
-- Una orden de lote ya terminada en ese Taller. Una muestra sola no lo hace modelo del Taller (no va a las tiendas, ADR-0733 act. 1), y
-- una orden revertida vuelve a `en_proceso`, así que tampoco cuenta.
create or replace function retail.fn_es_modelo_del_taller(p_producto_id uuid, p_ubicacion_id uuid)
returns boolean
language sql
stable
set search_path = retail, public, extensions
as $$
  select exists (
    select 1 from retail.producciones o
     where o.producto_id = p_producto_id and o.ubicacion_id = p_ubicacion_id and o.estado = 'terminada' and not o.es_muestra)
$$;
revoke all on function retail.fn_es_modelo_del_taller(uuid, uuid) from public, anon, authenticated;
comment on function retail.fn_es_modelo_del_taller(uuid, uuid) is
  'ADR-0733: el modelo tiene una orden de lote terminada en ese Taller. Lo que sale de ahí hacia una tienda lleva precio del Taller.';

-- ---------- 2. El costo real de una prenda que sale del Taller ----------
-- El costo de la prenda en el ERP al enviarla: `variantes.costo`, el promedio ponderado que cada orden recalcula al guardarse en el almacén
-- (ADR-0067, la regla de costo de todo el ERP). Una orden revertida ya devolvió el costo al de antes (`fn_revertir_costo_del_cierre`), así
-- que no cuenta. Solo vale si esa talla y ese color se cosieron en este Taller (una fila `produccion` viva en `costo_historial`): si nunca se
-- cosió, su costo no es del Taller y queda nulo. El detalle lo dice; nunca inventa un costo.
create or replace function retail.fn_costo_real_taller(p_variante_id uuid, p_ubicacion_id uuid)
returns numeric
language sql
stable
set search_path = retail, public, extensions
as $$
  select v.costo
    from retail.variantes v
   where v.id = p_variante_id
     and exists (
       select 1
         from retail.costo_historial ch
         join retail.movimientos m on m.id = ch.movimiento_id
        where ch.variante_id = p_variante_id
          and ch.origen = 'produccion'
          and m.ubicacion_id = p_ubicacion_id
          and not exists (select 1 from retail.costo_historial r where r.revierte_movimiento_id = ch.movimiento_id))
$$;
revoke all on function retail.fn_costo_real_taller(uuid, uuid) from public, anon, authenticated;
comment on function retail.fn_costo_real_taller(uuid, uuid) is
  'ADR-0733: costo real por prenda que sale del Taller: el costo de la prenda en el ERP (variantes.costo, promedio ponderado de ADR-0067) si esa talla y color se cosió en ese Taller. Nulo si no.';

-- ---------- 3. Lo que cada línea que sale del Taller lleva ----------
create table if not exists retail.transferencia_items_taller (
  transferencia_item_id uuid primary key references retail.transferencia_items (id),
  -- El precio vigente al enviar. `precios_taller` solo agrega filas y no las cambia: guardar la fila es congelar el precio.
  precio_taller_id      uuid not null references retail.precios_taller (id),
  -- Lo que le costó al Taller cada prenda: su costo en el ERP al enviarla (tela, avíos y servicios de sus órdenes, en promedio ponderado;
  -- la planilla va como gasto del Taller). En céntimos, como `variantes.costo`. Nulo = esa talla y color no se cosió en el Taller.
  costo_real            numeric(12,2) check (costo_real is null or costo_real >= 0),
  created_at            timestamptz not null default now()
);
create index if not exists transferencia_items_taller_precio_idx on retail.transferencia_items_taller (precio_taller_id);
comment on table retail.transferencia_items_taller is
  'ADR-0733: por cada línea de un traslado que sale del Taller hacia una tienda, el precio del Taller con que salió (su fila de precios_taller) y su costo real por prenda. No se cambia ni se borra.';

create or replace function retail.fn_transferencia_item_taller_inmutable()
returns trigger
language plpgsql
set search_path = retail, public, extensions
as $$
begin
  raise exception 'El precio y el costo con que salió una caja del Taller no se cambian.' using errcode = 'P0001', hint = 'envio_taller_inmutable';
end
$$;
create or replace trigger trg_transferencia_item_taller_inmutable before update or delete on retail.transferencia_items_taller
  for each row execute function retail.fn_transferencia_item_taller_inmutable();
-- Una función de disparador la corre su tabla, no una cuenta: Postgres mira el permiso solo al crear el disparador, así que quitárselo a las
-- cuentas no la apaga y nadie (tampoco `anon`) la puede llamar suelta.
revoke all on function retail.fn_transferencia_item_taller_inmutable() from public, anon, authenticated;

alter table retail.transferencia_items_taller enable row level security;
revoke all on retail.transferencia_items_taller from public, anon, authenticated;

-- ---------- 4. Al enviar: sin precio no sale ----------
create or replace function retail.fn_traslado_precio_del_taller()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_origen  uuid;
  v_destino uuid;
  v_prod    uuid;
  v_ref     text;
  v_precio  uuid;
begin
  select t.ubicacion_origen_id, t.ubicacion_destino_id into v_origen, v_destino from retail.transferencias t where t.id = new.transferencia_id;
  -- Solo lo que sale del Taller hacia otra sede que no es un Taller.
  if not exists (select 1 from retail.ubicaciones u where u.id = v_origen and u.tipo = 'taller')
     or exists (select 1 from retail.ubicaciones u where u.id = v_destino and u.tipo = 'taller') then
    return null;
  end if;
  select v.producto_id, p.referencia into v_prod, v_ref
    from retail.variantes v join retail.productos p on p.id = v.producto_id
   where v.id = new.variante_id;
  -- Lo que el Taller no cosió (una prenda comprada que vino por un arreglo) sale como siempre.
  if not retail.fn_es_modelo_del_taller(v_prod, v_origen) then
    return null;
  end if;
  -- El vigente es el último que se fijó (la misma regla de la actividad 1). Sin candado: si alguien lo cambia en este mismo segundo, la
  -- caja sale con el que ya estaba guardado, que también era un precio válido del Taller.
  v_precio := (select pt.id from retail.precios_taller pt where pt.producto_id = v_prod order by pt.created_at desc, pt.id desc limit 1);
  if v_precio is null then
    raise exception '«%» todavía no tiene precio del Taller. Ponle precio y vuelve a enviar.', v_ref
      using errcode = 'P0001', hint = 'traslado_sin_precio_taller', detail = v_prod::text;
  end if;
  -- El costo se toma ANTES de que la salida descuente el stock (`iniciar_traslado` aplica el movimiento después de esta línea): lo que
  -- hay en el almacén incluye lo que se va en esta caja.
  insert into retail.transferencia_items_taller (transferencia_item_id, precio_taller_id, costo_real)
  values (new.id, v_precio, retail.fn_costo_real_taller(new.variante_id, v_origen));
  return null;
end
$$;
revoke all on function retail.fn_traslado_precio_del_taller() from public, anon, authenticated;

create or replace trigger trg_traslado_precio_del_taller after insert on retail.transferencia_items
  for each row execute function retail.fn_traslado_precio_del_taller();

-- ---------- 5. Para el formulario de envío: qué modelos del almacén tienen precio ----------
create or replace function retail.fn_taller_precios_para_enviar(p_ubicacion_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_puede_fijar boolean;
  v_ve_precio   boolean;
begin
  if not exists (select 1 from retail.ubicaciones u where u.id = p_ubicacion_id and u.tipo = 'taller') then
    return jsonb_build_object('es_taller', false, 'puede_fijar', false, 'modelos', '[]'::jsonb);
  end if;
  if not retail.fn_puede_operar_ubicacion(p_ubicacion_id) then
    raise exception 'No puedes enviar desde esa sede.' using errcode = '42501';
  end if;
  -- La misma puerta que fija el precio (`fijar_precio_taller`) y la que ve el costo de la prenda en el resto del ERP.
  v_puede_fijar := retail.fn_ve_costos_del_taller(p_ubicacion_id);
  v_ve_precio := v_puede_fijar or retail.fn_ve_costo_de_prenda();
  return jsonb_build_object(
    'es_taller', true,
    'puede_fijar', v_puede_fijar,
    'modelos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'producto_id', m.producto_id,
               'referencia', p.referencia,
               'tiene_precio', pv.precio is not null,
               'precio', case when v_ve_precio then pv.precio end,
               -- La orden desde la que se pone el precio: la última de lote ya guardada en el almacén.
               'produccion_id', (select o.id from retail.producciones o
                                  where o.producto_id = m.producto_id and o.ubicacion_id = p_ubicacion_id and o.estado = 'terminada' and not o.es_muestra
                                  order by coalesce(o.inventariado_at, o.created_at) desc, o.id desc limit 1),
               'variantes', (select jsonb_agg(distinct s.variante_id)
                               from retail.stock s join retail.variantes v on v.id = s.variante_id
                              where v.producto_id = m.producto_id and s.ubicacion_id = p_ubicacion_id and s.cantidad > 0))
             order by p.referencia, m.producto_id)
        from (select distinct o.producto_id from retail.producciones o
               where o.ubicacion_id = p_ubicacion_id and o.estado = 'terminada' and not o.es_muestra) m
        join retail.productos p on p.id = m.producto_id
        left join lateral (select pt.precio from retail.precios_taller pt where pt.producto_id = m.producto_id
                            order by pt.created_at desc, pt.id desc limit 1) pv on true
       where exists (select 1 from retail.stock s join retail.variantes v on v.id = s.variante_id
                      where v.producto_id = m.producto_id and s.ubicacion_id = p_ubicacion_id and s.cantidad > 0)
    ), '[]'::jsonb));
end
$$;
revoke all on function retail.fn_taller_precios_para_enviar(uuid) from public, anon;
grant execute on function retail.fn_taller_precios_para_enviar(uuid) to authenticated;
comment on function retail.fn_taller_precios_para_enviar(uuid) is
  'ADR-0733: para el formulario de traslado desde el Taller, los modelos del Taller con stock: si tienen precio (y cuál, a quien ve costos), sus prendas y la orden desde la que se fija.';

-- ---------- 6. Para el detalle del traslado: el precio de cada línea ----------
create or replace function retail.fn_traslado_precios_taller(p_transferencia_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_origen   uuid;
  v_destino  uuid;
  v_ve_costo boolean;
begin
  select t.ubicacion_origen_id, t.ubicacion_destino_id into v_origen, v_destino from retail.transferencias t where t.id = p_transferencia_id;
  -- Quien ve el traslado (la misma puerta de `fn_traslado_lineas`) y ve costos: el precio del Taller es el costo de la prenda en la tienda.
  if v_origen is null or not (retail.fn_puede_operar_ubicacion(v_origen) or retail.fn_puede_operar_ubicacion(v_destino)) then
    return null;
  end if;
  v_ve_costo := retail.fn_ve_costos_del_taller(v_origen);
  if not (v_ve_costo or retail.fn_ve_costo_de_prenda()) then
    return null;
  end if;
  return (
    select jsonb_build_object(
             've_costo', v_ve_costo,
             'lineas', jsonb_agg(jsonb_build_object(
                         'variante_id', ti.variante_id,
                         'cantidad', ti.cantidad,
                         'precio', pt.precio,
                         'costo_real', case when v_ve_costo then x.costo_real end) order by ti.id),
             'total_precio', sum(ti.cantidad * pt.precio),
             'total_costo', case when v_ve_costo and bool_and(x.costo_real is not null) then round(sum(ti.cantidad * x.costo_real), 2) end)
      from retail.transferencia_items_taller x
      join retail.transferencia_items ti on ti.id = x.transferencia_item_id
      join retail.precios_taller pt on pt.id = x.precio_taller_id
     where ti.transferencia_id = p_transferencia_id
    having count(*) > 0);
end
$$;
revoke all on function retail.fn_traslado_precios_taller(uuid) from public, anon;
grant execute on function retail.fn_traslado_precios_taller(uuid) to authenticated;
comment on function retail.fn_traslado_precios_taller(uuid) is
  'ADR-0733: el precio del Taller con que salió cada línea de un traslado y su total; el costo real, solo a quien ve los costos del Taller. Nulo si no salió del Taller o no se ve.';

-- ---------- 7. Que quedó como se prometió ----------
do $$
begin
  if to_regclass('retail.transferencia_items_taller') is null then
    raise exception 'ADR-0733 act. 2: falta la tabla transferencia_items_taller';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_traslado_precio_del_taller' and tgrelid = 'retail.transferencia_items'::regclass) then
    raise exception 'ADR-0733 act. 2: falta el disparador que pone el precio del Taller en el traslado';
  end if;
  if to_regprocedure('retail.fn_taller_precios_para_enviar(uuid)') is null or to_regprocedure('retail.fn_traslado_precios_taller(uuid)') is null then
    raise exception 'ADR-0733 act. 2: faltan las lecturas del precio del Taller en el traslado';
  end if;
end $$;
