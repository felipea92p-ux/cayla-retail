-- ============================================================================
-- 20261229233000 — Las dos lecturas de Recibir: la portada y el catálogo para decir cuál es (ADR-0781)
--
-- EL PROBLEMA. La portada nueva («Sigue aquí», «Cerrar los 13», tres fotos por fila) necesita saber, de cada envío de la sede, cuánto se contó,
-- cuánto entró al stock y qué prendas trae. Hoy la web pregunta `fn_envio_conteos` una vez POR ENVÍO sin aviso abierto (18 en Trujillo el
-- 2026-12-29) y ninguna lectura trae la foto ni el id de lo que ya entró: `despacho_recibidos` no se lee desde la web.
--
-- CONTRATO de `retail.fn_portada_de_recibir(p_ubicacion_id)`, solo lectura:
--   PROMETE: un arreglo con un objeto por envío de esa sede que esté en camino, abierto o entre los 50 cerrados más recientes:
--     id, version, estado, sin_aviso, contadas, en_stock,
--                  (`version`: la que hay que mandar para cerrarlo o anularlo desde la portada; si alguien lo tocó después, la base lo rechaza),
--     esperadas    lo que decía su guía (0 si llegó sin aviso),
--     faltan       prendas que todavía no están en el stock: lo contado que no entró y lo de la guía que nadie contó. Una línea de la guía
--                  contada en 0 («no llegó nada») ya está dicha: no falta,
--     calza        no hay nada que decidir al cerrarlo: algo se contó, todo está en el stock y, si traía guía, llegó lo que decía,
--     marcas, proveedores (nombres), por_confirmar (algo contado sin proveedor),
--     sin_proveedor  las marcas que al cerrar pedirían elegir proveedor porque la base no tiene a quién proponer (ADR-0752),
--     modelos      cuántas prendas distintas trae,
--     nombres      los nombres de todas (para buscar el envío por una prenda; solo en los abiertos),
--     prendas      hasta 8, primero lo que falta: {id, nombre, foto, color_hex, prefijo, familia, categoria, en_stock, falta}. `id` nulo = contada
--                  sin decir cuál es.
--   PIDE: el módulo «Recibir mercadería» u «Órdenes de compra» y poder leer esa sede; si no, `[]`.
--   NO HACE: no devuelve costos ni precios (los ve quien ve el dinero de Compras, por su puerta), no escribe nada.
--
-- QUÉ REEMPLAZA. En la portada, una llamada a `fn_envio_conteos` por envío. `fn_envio_conteos` sigue igual: la usa el envío abierto.
--
-- EL SEGUNDO PROBLEMA. «¿Cuál es?» busca la prenda por su nombre, su color o su etiqueta en TODO el catálogo, y `fn_parecidas_para_recibir`
-- exige decir antes la categoría: quien tiene la prenda en la mano no sabe si CAYLA la guardó en «Blusas» o en «Tops».
-- CONTRATO de `retail.fn_catalogo_para_recibir(p_categoria_id, p_busqueda, p_marcas)`, solo lectura:
--   PROMETE: las prendas activas que calzan con lo escrito (palabras del nombre, código, marca, proveedor, categoría, color, o un código de
--     barras entero: las mismas de Catálogo), con la forma de `fn_parecidas_para_recibir` y además `categoria` {id, nombre, prefijo, familia}
--     y `exacta` (lo escrito es, entero, el código de esa prenda o de una de sus variantes: una etiqueta leída). Sin nada escrito, todas las
--     de la categoría o, sin categoría, primero las de `p_marcas` (las del envío) y lo creado más recién. Hasta 200 con categoría, 80 sin ella.
--   PIDE: el módulo «Recibir mercadería» u «Órdenes de compra»; si no, la misma respuesta 42501 de `fn_parecidas_para_recibir`.
--   NO HACE: no escribe nada, no filtra por sede (el catálogo es de todas).
--
-- LA WEB VA PRIMERO O DESPUÉS: si las funciones no están, la portada sigue preguntando como antes, sin fotos, y «¿Cuál es?» pide la categoría.
-- CÓMO VERIFICAR. pnpm pruebas:portada-de-recibir
-- CÓMO SE PEGA. Entera. Se puede pegar dos veces. No toca tablas ni políticas.
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

create or replace function retail.fn_portada_de_recibir(p_ubicacion_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'retail', 'public', 'extensions'
as $function$
begin
  if retail.fn_ve_modulo('recibir') is not true and retail.fn_ve_modulo('ordenes_compra') is not true then
    return '[]'::jsonb;
  end if;
  if retail.fn_recepcion_puede_leer_sede(p_ubicacion_id) is not true then
    return '[]'::jsonb;
  end if;

  return coalesce((
    with cerrados as (
      select x.id
        from retail.despachos x
       where x.ubicacion_destino_id = p_ubicacion_id and x.estado = 'cerrado'
       order by x.cerrado_en desc nulls last
       limit 50
    ), d as materialized (
      select x.id, x.version, x.estado, x.numero, s.despacho_id is not null as sin_aviso, s.proveedor_id
        from retail.despachos x
        left join retail.despachos_sin_aviso s on s.despacho_id = x.id
       where x.ubicacion_destino_id = p_ubicacion_id
         and (x.estado in ('en_camino', 'abierto') or x.id in (select c.id from cerrados c))
    ), linea as materialized (
      -- Lo que decía la guía, con la prenda del catálogo si quien compró la eligió.
      select di.despacho_id, di.id, di.cantidad, di.categoria_id, di.marca_id, i.producto_id, o.proveedor_id
        from d
        join retail.despacho_items di on di.despacho_id = d.id
        join retail.orden_compra_items i on i.id = di.orden_compra_item_id
        join retail.ordenes_compra o on o.id = i.orden_compra_id
    ), k as materialized (
      -- `renglon`: la clave de una línea contada en su envío (la de la guía o la posición de fuera de ella), para unir por igualdad.
      select k.despacho_id, k.despacho_item_id, coalesce(k.despacho_item_id::text, k.extra_posicion::text) as renglon, k.contadas, k.separado, k.marca_id, k.proveedor_id,
             coalesce(k.categoria_id, l.categoria_id) as categoria_id, l.producto_id,
             -- Cuántas tienen que terminar en el stock: lo contado y, si la guía decía más, lo de la guía (salvo «no llegó nada», contada en 0).
             case when k.contadas = 0 then 0 else greatest(k.contadas, coalesce(l.cantidad, 0)) end as van
        from d
        join retail.despacho_conteos k on k.despacho_id = d.id
        left join linea l on l.id = k.despacho_item_id
    ), entro as materialized (
      -- Lo que ya está en el stock, por prenda y color.
      select r.despacho_id, coalesce(r.despacho_item_id::text, r.extra_posicion::text) as renglon, v.producto_id, v.color_codigo, sum(r.cantidad)::integer as n
        from d
        join retail.despacho_recibidos r on r.despacho_id = d.id
        join retail.variantes v on v.id = r.variante_id
       group by 1, 2, 3, 4
    ), separada as materialized (
      select k.despacho_id, k.renglon, (x ->> 'producto_id')::uuid as producto_id, sum((x ->> 'cantidad')::integer)::integer as n
        from k cross join lateral jsonb_array_elements(coalesce(k.separado -> 'prendas', '[]'::jsonb)) x
       group by 1, 2, 3
    ), dicho as (
      -- Cuántas de cada línea ya se sabe qué prenda son (en el stock o separadas).
      select q.despacho_id, q.renglon, sum(q.n)::integer as n
        from (select e.despacho_id, e.renglon, e.n from entro e union all select s.despacho_id, s.renglon, s.n from separada s) q
       group by 1, 2
    ), pieza as (
      select e.despacho_id, e.producto_id, null::uuid as categoria_id, e.n as en_stock, 0 as falta from entro e
      union all
      select s.despacho_id, s.producto_id, null::uuid, 0, s.n from separada s
      union all
      -- Lo que falta de una línea ya contada: por la prenda de su guía si se sabe; si no, por su categoría.
      select k.despacho_id, k.producto_id, k.categoria_id, 0, k.van - coalesce(x.n, 0)
        from k
        join d on d.id = k.despacho_id and d.estado = 'abierto'
        left join dicho x on x.despacho_id = k.despacho_id and x.renglon = k.renglon
      union all
      -- Lo que dice la guía y nadie contó todavía.
      select l.despacho_id, l.producto_id, l.categoria_id, 0, l.cantidad
        from linea l
        join d on d.id = l.despacho_id and d.estado in ('en_camino', 'abierto')
        left join k on k.despacho_item_id = l.id
       where k.despacho_id is null
    ), prenda as (
      select z.despacho_id, z.producto_id, coalesce(p.categoria_id, z.categoria_id) as categoria_id, p.referencia as nombre,
             sum(z.en_stock)::integer as en_stock, sum(z.falta)::integer as falta
        from pieza z left join retail.productos p on p.id = z.producto_id
       where z.en_stock > 0 or z.falta > 0
       group by 1, 2, 3, 4
    ), orden as (
      select p.*, row_number() over (partition by p.despacho_id order by (p.falta > 0) desc, p.falta desc, p.en_stock desc, p.nombre, p.categoria_id) as lugar
        from prenda p
    ), color as (
      -- El color que más vino de cada prenda: el fondo de su miniatura si no tiene foto.
      select distinct on (q.despacho_id, q.producto_id) q.despacho_id, q.producto_id, co.hex
        from (select e.despacho_id, e.producto_id, e.color_codigo, sum(e.n) as n from entro e group by 1, 2, 3) q
        join retail.colores co on co.codigo = q.color_codigo
       order by q.despacho_id, q.producto_id, q.n desc, q.color_codigo
    ), fotos as (
      select o.despacho_id,
             jsonb_agg(jsonb_build_object(
               'id', o.producto_id, 'nombre', o.nombre, 'foto', f.url, 'color_hex', cx.hex,
               'prefijo', cat.prefijo, 'familia', cat.familia, 'categoria', cat.nombre,
               'en_stock', o.en_stock, 'falta', o.falta) order by o.lugar) as prendas
        from orden o
        left join retail.categorias cat on cat.id = o.categoria_id
        left join color cx on cx.despacho_id = o.despacho_id and cx.producto_id = o.producto_id
        left join lateral (select pf.url from retail.producto_fotos pf where pf.producto_id = o.producto_id
                            order by pf.es_principal desc, pf.orden limit 1) f on true
       where o.lugar <= 8
       group by 1
    ), modelos as (
      select o.despacho_id, count(o.producto_id)::integer as n, sum(o.falta)::integer as faltan, jsonb_agg(distinct o.nombre) filter (where o.nombre is not null) as nombres from orden o group by 1
    ), guia as (
      select l.despacho_id, sum(l.cantidad)::integer as esperadas, bool_or(k.contadas is distinct from l.cantidad) as difiere
        from linea l left join k on k.despacho_item_id = l.id group by 1
    ), contado as (
      select k.despacho_id, sum(k.contadas)::integer as contadas,
             bool_or(k.despacho_item_id is null and k.contadas > 0) as de_mas,
             bool_or(k.despacho_item_id is null and k.contadas > 0 and k.proveedor_id is null) as por_confirmar
        from k group by 1
    ), stock as (
      select e.despacho_id, sum(e.n)::integer as en_stock from entro e group by 1
    ), marca as (
      select q.despacho_id, jsonb_agg(m.nombre order by m.nombre) as nombres
        from (select k.despacho_id, k.marca_id from k where k.contadas > 0 union select l.despacho_id, l.marca_id from linea l) q
        join retail.marcas m on m.id = q.marca_id group by 1
    ), proveedor as (
      select q.despacho_id, jsonb_agg(pr.nombre order by pr.nombre) as nombres
        from (select k.despacho_id, k.proveedor_id from k union select l.despacho_id, l.proveedor_id from linea l union select d.id, d.proveedor_id from d) q
        join retail.proveedores pr on pr.id = q.proveedor_id group by 1
    ), sin_proveedor as (
      select q.despacho_id, jsonb_agg(coalesce(m.nombre, 'Sin marca') order by m.nombre) as nombres
        from (select distinct k.despacho_id, k.marca_id
                from k join d on d.id = k.despacho_id and d.estado = 'abierto' and d.sin_aviso
               where k.despacho_item_id is null and k.contadas > 0 and k.proveedor_id is null) q
        left join retail.marcas m on m.id = q.marca_id
       where q.marca_id is null or retail.fn_proveedor_sugerido_en_envio(q.despacho_id, q.marca_id) is null
       group by 1
    )
    select jsonb_agg(jsonb_build_object(
             'id', d.id,
             'version', d.version,
             'estado', d.estado,
             'sin_aviso', d.sin_aviso,
             'contadas', coalesce(c.contadas, 0),
             'en_stock', coalesce(s.en_stock, 0),
             'esperadas', coalesce(g.esperadas, 0),
             'faltan', case when d.estado = 'cerrado' then 0 else coalesce(o.faltan, 0) end,
             'calza', d.estado = 'abierto' and coalesce(c.contadas, 0) > 0 and coalesce(s.en_stock, 0) >= c.contadas
                      and not coalesce(g.difiere, false) and (d.sin_aviso or not c.de_mas),
             'marcas', coalesce(m.nombres, '[]'::jsonb),
             'proveedores', coalesce(p.nombres, '[]'::jsonb),
             'por_confirmar', d.sin_aviso and coalesce(c.por_confirmar, false),
             'sin_proveedor', coalesce(x.nombres, '[]'::jsonb),
             'modelos', coalesce(o.n, 0),
             'nombres', case when d.estado = 'abierto' then coalesce(o.nombres, '[]'::jsonb) else '[]'::jsonb end,
             'prendas', coalesce(f.prendas, '[]'::jsonb)
           ) order by d.numero)
      from d
      left join contado c on c.despacho_id = d.id
      left join stock s on s.despacho_id = d.id
      left join guia g on g.despacho_id = d.id
      left join marca m on m.despacho_id = d.id
      left join proveedor p on p.despacho_id = d.id
      left join sin_proveedor x on x.despacho_id = d.id
      left join modelos o on o.despacho_id = d.id
      left join fotos f on f.despacho_id = d.id
  ), '[]'::jsonb);
end;
$function$;

revoke all on function retail.fn_portada_de_recibir(uuid) from public, anon;
grant execute on function retail.fn_portada_de_recibir(uuid) to authenticated, service_role;
comment on function retail.fn_portada_de_recibir(uuid) is 'La portada de Recibir (ADR-0781): por envío de la sede, cuánto falta, si solo falta cerrarlo y hasta 8 prendas con su foto. Sin costos ni precios.';

create or replace function retail.fn_catalogo_para_recibir(p_categoria_id uuid default null, p_busqueda text default null, p_marcas uuid[] default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'retail', 'public', 'extensions'
as $function$
declare
  v_q text := retail.fn_clave_texto(p_busqueda);
  v_codigo text := lower(btrim(coalesce(p_busqueda, '')));
  v_ids uuid[] := case when retail.fn_clave_texto(p_busqueda) is null then null else retail.fn_productos_buscar_palabras(p_busqueda) end;
  v_exactas uuid[] := '{}';
begin
  if retail.fn_ve_modulo('recibir') is not true and retail.fn_ve_modulo('ordenes_compra') is not true then
    raise exception 'Ver las prendas para recibir necesita el módulo «Recibir mercadería» u «Órdenes de compra» en tu rol'
      using errcode = '42501', hint = 'recibir_sin_modulo';
  end if;
  if v_codigo <> '' then
    v_exactas := array(
      select pr.id from retail.productos pr where lower(pr.codigo) = v_codigo
      union select v.producto_id from retail.variantes v where lower(v.sku) = v_codigo or lower(v.codigo) = v_codigo
      union select v.producto_id from retail.codigos_barras cb join retail.variantes v on v.id = cb.variante_id where lower(cb.codigo) = v_codigo);
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', q.id,
             'nombre', q.referencia,
             'codigo', q.codigo,
             'estado_alta', q.estado_alta,
             'coincide', v_q is not null,
             'exacta', q.exacta,
             'categoria', (select jsonb_build_object('id', c.id, 'nombre', c.nombre, 'prefijo', c.prefijo, 'familia', c.familia)
                             from retail.categorias c where c.id = q.categoria_id),
             'marca', (select jsonb_build_object('id', m.id, 'nombre', m.nombre) from retail.marcas m where m.id = q.marca_id),
             'foto', (select f.url from retail.producto_fotos f where f.producto_id = q.id
                       order by f.es_principal desc, f.orden, f.created_at limit 1),
             'variantes', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'id', v.id,
                        'talla_id', v.talla_id,
                        'talla', t.valor,
                        'color_codigo', v.color_codigo,
                        'color', co.nombre,
                        'color_hex', co.hex,
                        'codigo', v.codigo,
                        'costo', v.costo,
                        'precio', v.precio
                      ) order by t.valor nulls first, co.nombre nulls first, v.id)
                 from retail.variantes v
                 left join retail.tallas t on t.id = v.talla_id
                 left join retail.colores co on co.codigo = v.color_codigo
                where v.producto_id = q.id and v.activo
             ), '[]'::jsonb)
           ) order by q.lugar)
      from (
        select x.*, row_number() over (order by x.exacta desc, x.de_marca desc, x.reciente desc nulls last, x.referencia, x.id) as lugar
          from (
            select pr.id, pr.referencia, pr.codigo, pr.estado_alta, pr.marca_id, pr.categoria_id,
                   coalesce(pr.id = any (v_exactas), false) as exacta,
                   coalesce(pr.marca_id = any (p_marcas), false) as de_marca,
                   case when p_categoria_id is null and v_q is null then pr.created_at end as reciente
              from retail.productos pr
             where pr.estado = 'activo'
               and pr.estado_alta <> 'rechazado'
               and (p_categoria_id is null or pr.categoria_id = p_categoria_id)
               and (v_q is null or pr.id = any (v_ids))
          ) x
         order by lugar
         limit case when p_categoria_id is null then 80 else 200 end
      ) q
  ), '[]'::jsonb);
end;
$function$;

revoke all on function retail.fn_catalogo_para_recibir(uuid, text, uuid[]) from public, anon;
grant execute on function retail.fn_catalogo_para_recibir(uuid, text, uuid[]) to authenticated, service_role;
comment on function retail.fn_catalogo_para_recibir(uuid, text, uuid[]) is '¿Cuál es? de Recibir (ADR-0781): busca la prenda en todo el catálogo por nombre, color o etiqueta, con su categoría, foto, tallas y colores.';

select 'QUEDÓ BIEN' as resultado;
