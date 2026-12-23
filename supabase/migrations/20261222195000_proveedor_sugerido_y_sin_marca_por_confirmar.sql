-- ============================================================================
-- 20261222195000_proveedor_sugerido_y_sin_marca_por_confirmar.sql — CAYLA V2 · ADR-0752
-- Cerrar un envío sin aviso deja de pedir lo que el sistema ya sabe.
--
-- EL PROBLEMA PRIMERO. El 2026-12-22 había 14 envíos sin aviso abiertos y a 12 les faltaba algún proveedor, casi todos ya enteros en el stock. La base ponía
-- el proveedor de la marca UNA vez, al guardar la línea, y solo si la marca tenía uno solo en ese momento: lo contado antes se quedaba vacío para
-- siempre (Strend, Mias), y una marca con dos proveedores nunca se adivinaba (Lady Girl trababa seis envíos).
--
-- QUÉ CAMBIA
--   1. `fn_proveedor_sugerido_de_marca`: el único proveedor activo de la marca; si tiene varios, el que la trajo la última vez (Felipe, 2026-12-22), si
--      sigue activo y unido a ella; si nunca se recibió de ninguno, `null` (se pregunta).
--   2. `fn_proveedor_sugerido_en_envio`: lo mismo, pero si en ESTE envío ya se eligió uno para la marca, manda ese.
--   3. `guardar_conteo_envio` usa la 2 al guardar una línea.
--   4. `fn_envio_conteos` trae `sugeridos`: las marcas de un envío abierto a las que les falta proveedor y cuál sería. «Revisa y cierra» lo muestra ya
--      elegido, con «Cambiar», y lo guarda al tocar «Cerrar» con `poner_proveedor_de_marca` (que ya sabía hacerlo).
--   5. `cerrar_conteo_envio` ya no se frena por lo SIN MARCA (Felipe, 2026-12-22): la tienda no puede saber de quién es. Entra al lote «Por confirmar» y su
--      línea queda sin proveedor, que es lo que Compras completa después con `corregir_proveedor_de_marca`. Una marca sin proveedor sí sigue frenando:
--      eso se pregunta una vez. `resolver_pendiente_envio` hace lo mismo con lo que se detalla después del cierre.
--   6. `fn_llegadas_por_confirmar`: lo ya cerrado que sigue sin proveedor, para el aviso de Compras. Se completa con `corregir_proveedor_de_marca`, que ya
--      existía: cambia el lote y lo recibido, nunca el stock ni el costo.
--
-- POR QUÉ EL CIERRE NO LO PONE ÉL MISMO. `poner_proveedor_de_marca` toma `movimientos` en exclusiva para pasar lo del lote «Por confirmar» a su lote real. En
-- la misma transacción, el cierre toma después variantes y stock: una venta los toma al revés y las dos se trabarían (40P01). En transacciones aparte
-- no hay cruce, y si el cierre falla, lo ya puesto está bien puesto.
--
-- CÓMO SE PEGA EN PRODUCCIÓN (con el OK de Felipe). UNA parte, idempotente, sin tablas, políticas ni `drop trigger`. Cada reemplazo se niega si la función
-- viva cambió.
-- ============================================================================

set lock_timeout = '3s';
set search_path = retail, public, extensions;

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
    raise exception '% cambió desde que se escribió esta migración: se esperaban % apariciones de «%» y hay %. Regenera el reemplazo desde su definición viva.',
      p_firma, p_veces, p_viejo, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- ---------- 1. De quién es una marca ----------
create or replace function retail.fn_proveedor_sugerido_de_marca(p_marca_id uuid)
returns uuid
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select coalesce(
    retail.fn_proveedor_unico_de_marca(p_marca_id),
    -- Varios activos: el de la recepción cerrada más reciente de esa marca, haya llegado con orden de compra o sin aviso.
    (select coalesce(o.proveedor_id, k.proveedor_id)
       from retail.despacho_conteos k
       join retail.despachos d on d.id = k.despacho_id and d.estado = 'cerrado'
       left join retail.despacho_items di on di.id = k.despacho_item_id
       left join retail.orden_compra_items i on i.id = di.orden_compra_item_id
       left join retail.ordenes_compra o on o.id = i.orden_compra_id
       join retail.marca_proveedores mp on mp.marca_id = p_marca_id and mp.proveedor_id = coalesce(o.proveedor_id, k.proveedor_id)
       join retail.proveedores pr on pr.id = mp.proveedor_id and pr.activo and not coalesce(pr.por_confirmar, false)
      where coalesce(di.marca_id, k.marca_id) = p_marca_id and k.contadas > 0
      order by d.cerrado_en desc, k.contadas desc, k.id
      limit 1));
$$;
comment on function retail.fn_proveedor_sugerido_de_marca(uuid) is
  'ADR-0752: de quién es una marca. Su único proveedor activo; si tiene varios, el que la trajo la última vez (recepción cerrada más reciente), si sigue activo y unido a ella; si no, null.';
revoke all on function retail.fn_proveedor_sugerido_de_marca(uuid) from public, anon, authenticated;

create or replace function retail.fn_proveedor_sugerido_en_envio(p_despacho_id uuid, p_marca_id uuid)
returns uuid
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select coalesce(
    -- Lo que ya se eligió en este envío para la marca, si es uno solo: lo dijo una persona mirando la mercadería.
    (select case when count(distinct k.proveedor_id) = 1 then (array_agg(k.proveedor_id))[1] end
       from retail.despacho_conteos k
       join retail.proveedores pr on pr.id = k.proveedor_id and pr.activo and not coalesce(pr.por_confirmar, false)
      where k.despacho_id = p_despacho_id and k.despacho_item_id is null and k.marca_id = p_marca_id and k.contadas > 0),
    retail.fn_proveedor_sugerido_de_marca(p_marca_id));
$$;
comment on function retail.fn_proveedor_sugerido_en_envio(uuid, uuid) is
  'ADR-0752: de quién es una marca dentro de un envío sin aviso: el que ya se eligió ahí para ella; si no, fn_proveedor_sugerido_de_marca.';
revoke all on function retail.fn_proveedor_sugerido_en_envio(uuid, uuid) from public, anon, authenticated;

-- ---------- 2. guardar_conteo_envio: la línea nace con el sugerido ----------
select pg_temp.reemplazar(
  'retail.guardar_conteo_envio(uuid,uuid,integer,jsonb,integer,integer,uuid,uuid,uuid)',
  $v$        v_prov := retail.fn_proveedor_unico_de_marca(v_marca);$v$,
  $v$        -- ADR-0752: con dos proveedores, el que ya se eligió en este envío o el que la trajo la última vez.
        v_prov := retail.fn_proveedor_sugerido_en_envio(p_despacho_id, v_marca);$v$,
  1);

-- ---------- 3. fn_envio_conteos: de quién sería lo que falta ----------
select pg_temp.reemplazar(
  'retail.fn_envio_conteos(uuid)',
  $v$    -- Los proveedores del envío: los de sus órdenes, o el de un envío sin aviso (para lo que no estaba en la guía).
$v$,
  $v$    -- ADR-0752: las marcas a las que les falta proveedor y de quién serían. Es una propuesta: se guarda al cerrar.
    'sugeridos', case when v_estado = 'abierto' and exists (select 1 from retail.despachos_sin_aviso s where s.despacho_id = p_despacho_id) then coalesce((
      select jsonb_agg(jsonb_build_object('marca_id', q.marca_id, 'proveedor', jsonb_build_object('id', pr.id, 'nombre', pr.nombre)) order by q.marca_id)
        from (select f.marca_id, retail.fn_proveedor_sugerido_en_envio(p_despacho_id, f.marca_id) as proveedor_id
                from (select distinct k.marca_id
                        from retail.despacho_conteos k
                       where k.despacho_id = p_despacho_id and k.despacho_item_id is null and k.contadas > 0
                         and k.proveedor_id is null and k.marca_id is not null) f) q
        join retail.proveedores pr on pr.id = q.proveedor_id), '[]'::jsonb) else '[]'::jsonb end,
    -- Los proveedores del envío: los de sus órdenes, o el de un envío sin aviso (para lo que no estaba en la guía).
$v$,
  1);

-- ---------- 4. cerrar_conteo_envio: lo sin marca no frena, entra «Por confirmar» ----------
select pg_temp.reemplazar(
  'retail.cerrar_conteo_envio(uuid,integer,jsonb,text,uuid)',
  $v$k.despacho_item_id is null and k.contadas > 0 and k.proveedor_id is null)$v$,
  $v$k.despacho_item_id is null and k.contadas > 0 and k.proveedor_id is null and k.marca_id is not null)$v$,
  2);
select pg_temp.reemplazar(
  'retail.cerrar_conteo_envio(uuid,integer,jsonb,text,uuid)',
  $v$coalesce(o.proveedor_id, k.proveedor_id) as proveedor_id,$v$,
  $v$coalesce(o.proveedor_id, k.proveedor_id, (select p.id from retail.proveedores p where p.por_confirmar)) as proveedor_id,$v$,
  1);

-- ---------- 5. resolver_pendiente_envio: lo que se detalla después del cierre, igual ----------
select pg_temp.reemplazar(
  'retail.resolver_pendiente_envio(uuid,uuid,integer,uuid,jsonb,boolean,uuid)',
  $v$coalesce(o.proveedor_id, k.proveedor_id) as proveedor_id,$v$,
  $v$coalesce(o.proveedor_id, k.proveedor_id, (select p.id from retail.proveedores p where p.por_confirmar)) as proveedor_id,$v$,
  1);

-- ---------- 6. Lo que Compras tiene que completar ----------
create or replace function retail.fn_llegadas_por_confirmar()
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
begin
  if retail.fn_puede_ver_dinero_de_compras() is not true then
    raise exception 'Ver de quién falta decir que llegó necesita ver el dinero de Compras' using errcode = '42501', hint = 'sin_dinero_de_compras';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'despacho_id', g.despacho_id,
             'numero', retail.fn_envio_numero_texto(g.numero),
             'sede', g.sede,
             'cerrado_en', g.cerrado_en,
             'marca', case when g.marca_id is not null then jsonb_build_object('id', g.marca_id, 'nombre', g.marca) end,
             'prendas', g.prendas,
             'categorias', g.categorias,
             -- Cómo se llaman, para reconocerlas: lo que ya entró al stock de esa marca en ese envío.
             'modelos', coalesce((
               select jsonb_agg(m.referencia order by m.cuantas desc, m.referencia)
                 from (select p.referencia, sum(r.cantidad) as cuantas
                         from retail.despacho_recibidos r
                         join retail.variantes v on v.id = r.variante_id
                         join retail.productos p on p.id = v.producto_id
                        where r.despacho_id = g.despacho_id and r.despacho_item_id is null and r.marca_id is not distinct from g.marca_id
                        group by p.referencia) m), '[]'::jsonb))
             order by g.cerrado_en, g.numero, g.marca nulls last)
      from (select d.id as despacho_id, d.numero, u.nombre as sede, d.cerrado_en, k.marca_id, ma.nombre as marca,
                   sum(k.contadas)::integer as prendas, jsonb_agg(distinct c.nombre) as categorias
              from retail.despachos d
              join retail.despachos_sin_aviso s on s.despacho_id = d.id
              join retail.despacho_conteos k on k.despacho_id = d.id and k.despacho_item_id is null and k.contadas > 0 and k.proveedor_id is null
              join retail.ubicaciones u on u.id = d.ubicacion_destino_id
              join retail.categorias c on c.id = k.categoria_id
              left join retail.marcas ma on ma.id = k.marca_id
             where d.estado = 'cerrado'
             group by d.id, d.numero, u.nombre, d.cerrado_en, k.marca_id, ma.nombre) g), '[]'::jsonb);
end;
$$;
comment on function retail.fn_llegadas_por_confirmar() is
  'ADR-0752: lo que llegó sin aviso, ya se cerró y sigue sin proveedor, por envío y marca. Lo lee quien ve el dinero de Compras; se completa con corregir_proveedor_de_marca.';
revoke all on function retail.fn_llegadas_por_confirmar() from public, anon;
grant execute on function retail.fn_llegadas_por_confirmar() to authenticated;

reset search_path;
reset lock_timeout;
