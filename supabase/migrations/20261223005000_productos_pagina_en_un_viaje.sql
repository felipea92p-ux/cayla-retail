-- ============================================================================
-- 20261223005000 — Catálogo ▸ Productos pide UNA función: `retail.fn_productos_pagina` (ADR-0756, segunda de dos)
--
-- EL PROBLEMA PRIMERO (medido en producción el 2026-12-22, informe `docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`,
-- H2 y H5). Productos se abre unas 566 veces al día y cada vez pide dos funciones con los mismos filtros: `fn_productos_listado` (la página:
-- 768 ms de media) y `fn_productos_facetas` (cuántas prendas hay en cada opción del filtro: 1.067 ms). Son las dos consultas del ERP que más
-- tiempo le cuestan a la base (17 % entre las dos). Cada una calcula por dentro `fn_productos_filtro`, que recorre todas las variantes del
-- catálogo con su precio en la sede, su temporada y su foto, corre el buscador y pregunta la etapa de las prendas del Taller. Es lo mismo,
-- hecho dos veces, en dos peticiones que además compiten por los 2 núcleos de la base.
--
-- ANALOGÍA CAYLA. Para armar la vitrina y para contar cuántas prendas hay de cada categoría, dos personas sacaban del almacén TODAS las
-- prendas, cada una por su lado, y las revisaban una por una. Ahora las saca una sola, una vez, y de esa misma mesa se arma la vitrina y
-- se hace el conteo.
--
-- QUÉ HACE. `retail.fn_productos_pagina(…)` (puerta: `security definer`, la llama `authenticated`) recibe los argumentos de
-- `fn_productos_listado` y devuelve un sobre:
--   { "listado": [ las filas de fn_productos_listado, en su orden y con sus nombres ], "facetas": { lo que devuelve fn_productos_facetas } }
-- Calcula el filtro UNA vez (`filas as materialized`) y con esas filas arma las dos respuestas. Cada respuesta se arma con la cadena de su
-- función COPIADA TAL CUAL (los mismos CTE, en el mismo orden, con sus comentarios): lo único propio de esta función es el filtro compartido
-- y el sobre.
--   · EL FILTRO COMPARTIDO va con el stock de la sede cuando hay sede (`p_con_stock = p_ubicacion_id is not null`), que es como lo piden los
--     conteos. La lista lo pide con stock solo con «hay en la sede» y «sin stock en la sede»; en los demás casos no lee esas columnas (ni
--     `disp_sede`, ni `talla_retirada`; `con_stock_aqui` se calcula y no llega a ninguna salida ni a ningún `where`), así que su respuesta
--     es la misma con el stock calculado o sin él.
--   · EL ORDEN de las filas viaja en `n_fila` (un `row_number()` con las mismas claves del `order by` de la lista) hasta el arreglo.
--   · EL TOTAL sigue viniendo repetido en cada fila (`total_productos`) y en los conteos (`total`): no hay una tercera cifra.
--   · `plan_cache_mode = force_custom_plan`, por la misma razón que sus dos vecinas (ADR-0194): es PL/pgSQL con filtros opcionales, y desde
--     la sexta llamada en una conexión Postgres pasaría a un plan genérico que no sabe qué filtros vienen vacíos y no puede descartar ramas
--     (70 ms → 800 ms medidos en `fn_productos`). PostgREST reutiliza las conexiones: casi todas las llamadas caerían ahí.
-- Las dos de antes NO se tocan ni se borran: la web publicada las sigue llamando, la web nueva vuelve a ellas si esta no está o falla, y
-- son el oráculo de la prueba.
--
-- MISMAS RESPUESTAS. `pnpm pruebas:productos-pagina` compara, parte por parte (igualdad de jsonb), esta función con las dos de antes en
-- 51 combinaciones de argumentos como líder y 8 como integrante: sin filtros, con búsqueda, por categoría, con y sin descontinuadas, cada
-- página del paginado y la que ya no existe, por empresa, marca y proveedor (y «sin»), colores, familias, tallas, temporada, lo que falta
-- en la ficha, precio, las cinco disponibilidades y los seis órdenes, con sede y sin ella; con prendas en las tres etapas del Taller.
-- Con controles: una regla cambiada a propósito en la copia, o en una de las dos de antes sin tocar la copia, sale en rojo.
--
-- MEDIDO (copia local con un año de volumen: 24 mil variantes, 144 mil filas de stock, 407 mil movimientos; como líder, activas, con la
-- sede elegida, página 1; bloques de `explain (analyze, buffers)`, la menor de dos corridas):
--                               las dos de antes (lista + conteos)             una función
--   al entrar, sin búsqueda     6.765 + 118.847 = 125.612 bloques, 2.072 ms    124.416 bloques, 1.908 ms   (-1 % y -8 %)
--   con una búsqueda de texto   45.498 + 140.370 = 185.868 bloques, 3.003 ms   145.200 bloques, 1.998 ms   (-22 % y -33 %)
--   El filtro, el buscador y la etapa de las prendas corren una vez (por las dos de antes, dos): lo cuenta la prueba. Al entrar se gana
--   poco en bloques porque el filtro gasta en calcular el precio de cada variante, no en leer; con búsqueda se ahorra un buscador entero.
--   LO QUE ESPERA LA PANTALLA (reloj de pared: el par pedido a la vez por dos conexiones contra la función por una; mediana de 5 a 7
--     vueltas con la máquina cargada). Al entrar: 1.295 → 1.283 ms y 1.679 → 1.746 ms en dos series, igual dentro del ruido. Con
--     búsqueda: 1.518 → 1.666 ms (+10 %). El trabajo sumado de esas mismas vueltas: -14 % al entrar y -37 % con búsqueda.
--   LO QUE SE GANA: trabajo de la base y peticiones. 2 → 1 por entrada a Productos, y 4 → 2 cuando lo buscado solo existe entre las
--     descontinuadas (ahí la pantalla pide el par dos veces).
--   LO QUE SE PAGA: las dos de antes corren a la vez en dos conexiones; la función única hace una cosa tras otra. Con núcleos libres la
--     pantalla puede esperar algo más (el +10 % de la búsqueda). Con la base ocupada pide menos: es el caso medido en producción (2
--     núcleos y ~26 consultas por pantalla; por eso las medias de 1.067 y 768 ms de dos funciones que corren en 692 y 312).
--   En producción no se midió. Con los tiempos de la traza del 2026-12-22 y la parte 1 ya puesta, el filtro repetido serían unos 65 ms
--     de 590 al entrar (estimado).
--
-- DECIDÍ: copiar las dos cadenas adentro, tal cual. Es la única forma de calcular el filtro una vez sin cambiar las dos funciones de antes
--   (que tienen que seguir sirviendo a la web publicada). El precio es una regla escrita en dos lugares; lo cuida la prueba, que compara
--   las respuestas y además exige que el texto de cada cadena esté idéntico dentro de esta función.
-- DESCARTÉ: componer (llamar adentro a `fn_productos_listado` y a `fn_productos_facetas`, como `fn_mi_sesion` hace con las suyas, ADR-0657):
--   ahorra una petición pero no el filtro repetido, que es el costo.
--   Pasar las filas del filtro como parámetro a las dos de antes (un arreglo): habría que reescribirlas, y un arreglo de 24 mil filas pesa
--   más que el CTE.
--   Que la red de la página salga de la de los conteos (una llamada menos a `fn_existencias_base`): medido con un año de volumen, 2.417
--   bloques menos de 124 mil y unos 150 ms de 1.984; a cambio la copia de la lista dejaría de ser el texto de `fn_productos_listado` y
--   dependería de un CTE de los conteos. La causa de fondo es otra y queda anotada: `fn_existencias_base` con una lista corta de prendas
--   recorre todo `stock`.
-- SE ROMPE SI: alguien cambia `fn_productos_listado` o `fn_productos_facetas` y no esta función (la pantalla mostraría una cosa u otra
--   según el camino). Lo frena `pnpm pruebas:productos-pagina`: dice qué tramo del texto ya no coincide. El mismo reemplazo anclado que se
--   aplique a una de las dos se aplica aquí: el texto es el mismo, solo cambia la sangría.
--   O si `fn_productos_filtro` cambia lo que significa `p_con_stock`: la lista dejaría de poder compartir el filtro de los conteos.
--
-- CANDADO (ADR-0622). Corre primero. Las tres funciones de las que esta se arma tienen que tener el cuerpo de main: si una es otra, la copia
-- de este archivo ya no es su texto y aborta diciendo cuál. Y si `fn_productos_pagina` ya existe con un cuerpo que no es el de este archivo
-- (un parche posterior), no la pisa.
--
-- CÓMO SE PEGA EN PRODUCCIÓN (esperar el OK de Felipe). DESPUÉS de `20261223004000` (no la necesita para funcionar, pero es la que le quita
-- al filtro la etapa de las prendas, unos 200 ms en producción). Este archivo tal cual, de una vez: una función nueva, su comentario y
-- sus permisos. Sin tablas, políticas ni disparadores (ADR-0195). `lock_timeout` 3 s. Se puede pegar dos veces. La web puede publicarse
-- antes o después: sin la función (PGRST202) pide las dos de siempre.
-- PARA VOLVER ATRÁS, sin publicar nada: `revoke execute on function retail.fn_productos_pagina(text, uuid, uuid, uuid, text[], text[], uuid[],
--   text, text, text, numeric, numeric, text, uuid, text, integer, integer, uuid) from authenticated;` La web vuelve sola a las dos de antes.
-- CAÍDA EXTERNA. Nada llama a la red.
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- ============================== CANDADO (corre primero) ==============================
do $candado$
declare
  c_pagina constant text := 'retail.fn_productos_pagina(text, uuid, uuid, uuid, text[], text[], uuid[], text, text, text, numeric, numeric, text, uuid, text, integer, integer, uuid)';
  c_md5_nuevo constant text := '1424e1df370e2422de3c48be09496bc1';
  r record;
  v_md5 text;
begin
  for r in select * from (values
    ('retail.fn_productos_listado(text, uuid, uuid, uuid, text[], text[], uuid[], text, text, text, numeric, numeric, text, uuid, text, integer, integer, uuid)', 'fd27810ac1a66402a2a17005afcdc181'),
    ('retail.fn_productos_facetas(text, uuid, uuid, uuid, text[], text[], uuid[], text, text, text, numeric, numeric, text, uuid, uuid)', '9eb74d36e803c4237b33260db6b61366'),
    ('retail.fn_productos_filtro(text, uuid, uuid, uuid, text[], text[], uuid[], text, text, text, numeric, numeric, text, uuid, boolean, uuid)', '7a2aea8dc6a9888093f40e34503e7e35')
  ) as t(firma, md5_main) loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(r.firma));
    if v_md5 is null then
      raise exception 'Falta %: esta migración se arma sobre ella (ADR-0308, ADR-0467).', r.firma;
    end if;
    if v_md5 <> r.md5_main then
      raise exception '% tiene otro cuerpo en esta base (md5 %): la copia de este archivo ya no es su texto. Rehaz fn_productos_pagina desde las definiciones vivas antes de pegar.', r.firma, v_md5;
    end if;
  end loop;
  v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(c_pagina));
  if v_md5 is not null and v_md5 <> c_md5_nuevo then
    raise exception '% tiene otro cuerpo en esta base (md5 %): no es el de este archivo. No se pisa: mira qué cambió.', c_pagina, v_md5;
  end if;
end
$candado$;

create or replace function retail.fn_productos_pagina(
  p_busqueda text default null, p_categoria_id uuid default null, p_marca_id uuid default null, p_proveedor_id uuid default null,
  p_colores text[] default null, p_familias text[] default null, p_tallas uuid[] default null, p_temporada text default null,
  p_falta text default null, p_estado text default null, p_precio_min numeric default null, p_precio_max numeric default null,
  p_disponibilidad text default null, p_ubicacion_id uuid default null, p_orden text default null,
  p_pagina integer default 1, p_por_pagina integer default 20, p_empresa_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
set plan_cache_mode = force_custom_plan
as $$
#variable_conflict use_column
declare
  v_pagina integer := greatest(1, coalesce(p_pagina, 1));
  v_por_pagina integer := greatest(1, least(coalesce(p_por_pagina, 20), 100));
  v_salida jsonb;
begin
  -- Las mismas puertas que `fn_productos_listado`, con sus mismos mensajes (las de `fn_productos_facetas` están entre ellas).
  if not retail.fn_tiene_acceso_retail() then
    raise exception 'Sin acceso al catálogo' using errcode = '42501';
  end if;
  if p_estado is not null and p_estado not in ('activo', 'descontinuado') then
    raise exception 'Estado de producto desconocido: %', p_estado;
  end if;
  if p_disponibilidad is not null and p_disponibilidad not in ('en_sede', 'sin_sede', 'sin_red', 'bajo', 'reponer') then
    raise exception 'Filtro de disponibilidad desconocido: %', p_disponibilidad;
  end if;
  if p_disponibilidad in ('en_sede', 'sin_sede') and p_ubicacion_id is null then
    raise exception 'Para filtrar por la sede hace falta la sede (p_ubicacion_id)';
  end if;
  if p_falta is not null and p_falta not in ('foto', 'temporada', 'marca', 'proveedor', 'costo') -- ADR: sin costo (20261112155000)
     then
    raise exception 'Falta desconocida: %', p_falta;
  end if;
  if p_orden is not null and p_orden not in ('precio_asc', 'precio_desc', 'recientes', 'antiguos', 'vendidos_desc', 'vendidos_asc') then
    raise exception 'Orden de catálogo desconocido: %', p_orden;
  end if;

  -- EL FILTRO, UNA VEZ (`materialized`: lo leen las dos cadenas de abajo). `fn_productos_listado` y `fn_productos_facetas` lo piden cada una
  -- por su lado. Va con el stock de la sede cuando hay sede, como lo piden los conteos: la página solo mira ese stock con «hay en la sede»
  -- y «sin stock en la sede», y en esos dos casos ella también lo pide con stock. En los demás no lo lee: su respuesta no cambia.
  with filas as materialized (
    select * from retail.fn_productos_filtro(
      p_busqueda, p_categoria_id, p_marca_id, p_proveedor_id, p_colores, p_familias, p_tallas, p_temporada, p_falta,
      p_estado, p_precio_min, p_precio_max, p_disponibilidad, p_ubicacion_id, p_ubicacion_id is not null, p_empresa_id)
  )
  select jsonb_build_object(
    'listado', (
      -- ══════ LA PÁGINA: la cadena de `fn_productos_listado`, COPIADA TAL CUAL (de `por_producto` a `pagina`) ══════
      with
        -- Una prenda pasa si UNA MISMA variante cumple todo (`cumple`). «Sin stock en la sede» mira las variantes que cumplen
        -- los demás filtros (`cumple_sin_disp`) y exige que ninguna tenga stock aquí.
        por_producto as (
          select fi.producto_id,
                 bool_or(fi.f_busqueda and fi.f_categoria and fi.f_marca and fi.f_proveedor and fi.f_estado and fi.f_falta
                         and fi.f_color and fi.f_talla and fi.f_precio and fi.f_temporada and fi.f_disp) as cumple,
                 bool_or(fi.f_busqueda and fi.f_categoria and fi.f_marca and fi.f_proveedor and fi.f_estado and fi.f_falta
                         and fi.f_color and fi.f_talla and fi.f_precio and fi.f_temporada
                         and fi.disp_sede > 0 and not fi.talla_retirada) as con_stock_aqui,
                 min(fi.precio) as precio_min,
                 bool_and(fi.estado = 'activo' and not fi.es_prueba) as vendible
          from filas fi
          group by fi.producto_id
        ),
        base as (
          select p.id, p.referencia, p.codigo, p.categoria_id, c.nombre as categoria_nombre, p.estado, p.stock_minimo,
                 p.marca_id, mc.nombre as marca_nombre, p.proveedor_id, pv.nombre as proveedor_nombre, p.es_prueba,
                 p.created_at, pp.precio_min, pp.con_stock_aqui, pp.vendible
          from por_producto pp
          join retail.productos p on p.id = pp.producto_id
          left join retail.categorias c on c.id = p.categoria_id
          left join retail.marcas mc on mc.id = p.marca_id
          left join retail.proveedores pv on pv.id = p.proveedor_id
          where pp.cumple
            and (p_disponibilidad is distinct from 'sin_sede' or (pp.vendible and not pp.con_stock_aqui))
        ),
        vendidas as (
          select v2.producto_id, sum(m.cantidad)::numeric as unidades
          from retail.movimientos m
          join retail.variantes v2 on v2.id = m.variante_id
          where p_orden in ('vendidos_desc', 'vendidos_asc')
            and m.tipo = 'salida' and m.motivo = 'venta'
            and m.created_at >= now() - interval '30 days'
            and v2.producto_id in (select b.id from base b)
          group by v2.producto_id
        ),
        candidatos as (
          select b.*, coalesce(vd.unidades, 0) as vendidas
          from base b left join vendidas vd on vd.producto_id = b.id
        ),
        -- Sin filtro de la red (sin_red, bajo, reponer) la página no depende de las cifras: se elige antes y las cifras se
        -- calculan solo para ella. Con uno de esos filtros hay que calcularlas para todos, como en `fn_productos`.
        pagina_previa as (
          select c.id from candidatos c
          where p_disponibilidad is null or p_disponibilidad not in ('sin_red', 'bajo', 'reponer')
          order by
            case when p_orden = 'precio_asc' then c.precio_min end asc,
            case when p_orden = 'precio_desc' then c.precio_min end desc,
            case when p_orden = 'recientes' then c.created_at end desc,
            case when p_orden = 'antiguos' then c.created_at end asc,
            case when p_orden = 'vendidos_desc' then c.vendidas end desc,
            case when p_orden = 'vendidos_asc' then c.vendidas end asc,
            c.referencia, c.id
          limit v_por_pagina offset (v_pagina - 1) * v_por_pagina
        ),
        objetivo as (
          select c.id from candidatos c where p_disponibilidad in ('sin_red', 'bajo', 'reponer')
          union all
          select pp.id from pagina_previa pp
        ),
        por_stock as (
          select e.producto_id, sum(e.disponible) as cantidad
          from retail.fn_existencias_base(null, array(select o.id from objetivo o)) e
          where not e.talla_retirada
          group by e.producto_id
        ),
        demanda as (
          select v2.producto_id, sum(m.cantidad)::numeric / 30 as demanda_diaria
          from retail.movimientos m
          join retail.variantes v2 on v2.id = m.variante_id
          where m.tipo = 'salida' and m.motivo = 'venta'
            and m.created_at >= now() - interval '30 days'
            and v2.producto_id in (select o.id from objetivo o)
          group by v2.producto_id
        ),
        lead_time as (
          select v3.producto_id, avg(lo.fecha_recepcion::date - cm.fecha_emision)::numeric as lead_time_dias
          from retail.movimientos m3
          join retail.variantes v3 on v3.id = m3.variante_id
          join retail.lotes lo on lo.id = m3.lote_id
          join retail.compra_items ci on ci.id = m3.compra_item_id
          join retail.compras cm on cm.id = ci.compra_id
          where m3.tipo = 'entrada' and m3.motivo = 'recepcion'
            and v3.producto_id in (select o.id from objetivo o)
          group by v3.producto_id
        ),
        agregado as (
          select c.*,
                 coalesce(ps.cantidad, 0)::integer as stock_total,
                 coalesce(d.demanda_diaria, 0) as demanda_diaria,
                 coalesce(lt.lead_time_dias, 14) as lead_time_dias
          from candidatos c
          join objetivo o on o.id = c.id
          left join por_stock ps on ps.producto_id = c.id
          left join demanda d on d.producto_id = c.id
          left join lead_time lt on lt.producto_id = c.id
        ),
        con_reorden as (
          select a.*, ceil(a.demanda_diaria * a.lead_time_dias)::integer + coalesce(a.stock_minimo, 0) as punto_reorden
          from agregado a
        ),
        filtrado as (
          select cr.*,
                 (cr.estado = 'activo' and not cr.es_prueba and cr.stock_total <= cr.punto_reorden and cr.demanda_diaria > 0) as reponer_de_proveedor
          from con_reorden cr
          where p_disponibilidad is null
             or p_disponibilidad in ('en_sede', 'sin_sede')
             or (p_disponibilidad = 'sin_red' and cr.estado = 'activo' and not cr.es_prueba and cr.stock_total = 0)
             or (p_disponibilidad = 'bajo' and cr.estado = 'activo' and not cr.es_prueba and cr.stock_total > 0
                 and cr.stock_minimo is not null and cr.stock_total < cr.stock_minimo)
             or (p_disponibilidad = 'reponer' and cr.estado = 'activo' and not cr.es_prueba
                 and cr.stock_total <= cr.punto_reorden and cr.demanda_diaria > 0)
        ),
        pagina as (
          select f.*,
                 case when p_disponibilidad in ('sin_red', 'bajo', 'reponer') then count(*) over ()
                      else (select count(*) from candidatos) end::bigint as total
          from filtrado f
          order by
            case when p_orden = 'precio_asc' then f.precio_min end asc,
            case when p_orden = 'precio_desc' then f.precio_min end desc,
            case when p_orden = 'recientes' then f.created_at end desc,
            case when p_orden = 'antiguos' then f.created_at end asc,
            case when p_orden = 'vendidos_desc' then f.vendidas end desc,
            case when p_orden = 'vendidos_asc' then f.vendidas end asc,
            f.referencia, f.id
          limit v_por_pagina
          offset case when p_disponibilidad in ('sin_red', 'bajo', 'reponer') then (v_pagina - 1) * v_por_pagina else 0 end
        )
      -- Las mismas filas, con el nombre de cada columna de `fn_productos_listado`. `n_fila` lleva su orden hasta el arreglo y no viaja.
      select coalesce(jsonb_agg(to_jsonb(q) - 'n_fila' order by q.n_fila), '[]'::jsonb)
      from (
        select pg.total, pg.id, pg.referencia, pg.codigo, pg.categoria_id, pg.categoria_nombre, pg.estado, pg.stock_minimo,
               pg.stock_total, pg.demanda_diaria, pg.lead_time_dias, pg.punto_reorden, pg.reponer_de_proveedor,
               v.id, v.codigo, v.sku, ta.valor, v.color_codigo, co.nombre, co.hex, foto.url, v.precio,
               case when (select retail.fn_puede_ver_dinero_de_compras()) then v.costo end,
               v.activo, coalesce(cb.codigos, '{}'::text[]), pg.marca_id, pg.marca_nombre, pg.proveedor_id, pg.proveedor_nombre,
               row_number() over (
                 order by
                    case when p_orden = 'precio_asc' then pg.precio_min end asc,
                    case when p_orden = 'precio_desc' then pg.precio_min end desc,
                    case when p_orden = 'recientes' then pg.created_at end desc,
                    case when p_orden = 'antiguos' then pg.created_at end asc,
                    case when p_orden = 'vendidos_desc' then pg.vendidas end desc,
                    case when p_orden = 'vendidos_asc' then pg.vendidas end asc,
                    pg.referencia, pg.id, ta.valor, v.color_codigo
               )
        from pagina pg
        join retail.variantes v on v.producto_id = pg.id
        left join retail.tallas ta on ta.id = v.talla_id
        left join retail.colores co on co.codigo = v.color_codigo
        left join lateral (
          select pf.url from retail.producto_fotos pf
          where pf.producto_id = pg.id and (pf.color_codigo is not distinct from v.color_codigo or pf.color_codigo is null)
          order by (pf.color_codigo is null), pf.es_principal desc, pf.orden
          limit 1
        ) foto on true
        left join lateral (
          select array_agg(cb2.codigo order by cb2.codigo) as codigos from retail.codigos_barras cb2 where cb2.variante_id = v.id
        ) cb on true
      ) as q(
        total_productos, producto_id, referencia, codigo, categoria_id, categoria_nombre, estado, stock_minimo,
        stock_total, demanda_diaria, lead_time_dias, punto_reorden, reponer_de_proveedor,
        variante_id, variante_codigo, sku, talla, color_codigo, color_nombre, color_hex, foto_url, precio,
        costo,
        activo, codigos_barras, marca_id, marca_nombre, proveedor_id, proveedor_nombre,
        n_fila)
    ),
    'facetas', (
      -- ══════ LOS CONTEOS: la cadena de `fn_productos_facetas`, COPIADA TAL CUAL (de `f` a `tramos_n`, y su respuesta) ══════
      with
        -- Una marca por filtro que se «suelta»: `t_x` = todos los filtros salvo `x` (y salvo la disponibilidad, que se aplica
        -- aparte por prenda). `t` = todos.
        f as (
          select fi.*,
            (fi.f_busqueda and fi.f_categoria and fi.f_marca and fi.f_proveedor and fi.f_estado and fi.f_falta
              and fi.f_color and fi.f_talla and fi.f_precio and fi.f_temporada) as t,
            (fi.f_busqueda and fi.f_marca and fi.f_proveedor and fi.f_estado and fi.f_falta
              and fi.f_color and fi.f_talla and fi.f_precio and fi.f_temporada) as t_categoria,
            (fi.f_busqueda and fi.f_categoria and fi.f_proveedor and fi.f_estado and fi.f_falta
              and fi.f_color and fi.f_talla and fi.f_precio and fi.f_temporada) as t_marca,
            (fi.f_busqueda and fi.f_categoria and fi.f_marca and fi.f_estado and fi.f_falta
              and fi.f_color and fi.f_talla and fi.f_precio and fi.f_temporada) as t_proveedor,
            (fi.f_busqueda and fi.f_categoria and fi.f_marca and fi.f_proveedor and fi.f_falta
              and fi.f_color and fi.f_talla and fi.f_precio and fi.f_temporada) as t_estado,
            (fi.f_busqueda and fi.f_categoria and fi.f_marca and fi.f_proveedor and fi.f_estado
              and fi.f_color and fi.f_talla and fi.f_precio and fi.f_temporada) as t_falta,
            (fi.f_busqueda and fi.f_categoria and fi.f_marca and fi.f_proveedor and fi.f_estado and fi.f_falta
              and fi.f_talla and fi.f_precio and fi.f_temporada) as t_color,
            (fi.f_busqueda and fi.f_categoria and fi.f_marca and fi.f_proveedor and fi.f_estado and fi.f_falta
              and fi.f_color and fi.f_precio and fi.f_temporada) as t_talla,
            (fi.f_busqueda and fi.f_categoria and fi.f_marca and fi.f_proveedor and fi.f_estado and fi.f_falta
              and fi.f_color and fi.f_talla and fi.f_temporada) as t_precio,
            (fi.f_busqueda and fi.f_categoria and fi.f_marca and fi.f_proveedor and fi.f_estado and fi.f_falta
              and fi.f_color and fi.f_talla and fi.f_precio) as t_temporada
          from filas fi
        ),
        -- Las cifras de la RED, una vez (de ellas salen «sin stock en ninguna», «bajo» y «reponer»: la misma definición que
        -- `fn_productos_listado`). Para las prendas que calzan con todo; y si el filtro puesto es uno de la red, también para las
        -- que suma cualquier filtro «soltado» (sin ellas, el conteo de otra categoría con «sin stock en ninguna» saldría corto).
        candidatos as (
          select distinct f.producto_id from f
          where f.t
             or (p_disponibilidad in ('sin_red', 'bajo', 'reponer')
                 and (f.t_categoria or f.t_marca or f.t_proveedor or f.t_estado or f.t_falta or f.t_color or f.t_talla
                      or f.t_precio or f.t_temporada))
        ),
        red as (
          select e.producto_id, sum(e.disponible)::integer as cantidad
          from retail.fn_existencias_base(null, array(select c.producto_id from candidatos c)) e
          where not e.talla_retirada
          group by e.producto_id
        ),
        -- ADR-0656: ventas de una vez (20261113225000). Las ventas de 30 días se toman primero, por fecha, y recién
        -- después se busca su prenda: con las dos cosas juntas, Postgres podía recorrer todas las variantes (seis veces más bloques).
        ventas_30d as materialized (
          select m.variante_id, m.cantidad
          from retail.movimientos m
          where m.tipo = 'salida' and m.motivo = 'venta' and m.created_at >= now() - interval '30 days'
        ),
        demanda as (
          select v2.producto_id, sum(m.cantidad)::numeric / 30 as diaria
          from ventas_30d m
          join retail.variantes v2 on v2.id = m.variante_id
          where v2.producto_id in (select c.producto_id from candidatos c)
          group by v2.producto_id
        ),
        lead_time as (
          select v3.producto_id, avg(lo.fecha_recepcion::date - cm.fecha_emision)::numeric as dias
          from retail.movimientos m3
          join retail.variantes v3 on v3.id = m3.variante_id
          join retail.lotes lo on lo.id = m3.lote_id
          join retail.compra_items ci on ci.id = m3.compra_item_id
          join retail.compras cm on cm.id = ci.compra_id
          where m3.tipo = 'entrada' and m3.motivo = 'recepcion'
            and v3.producto_id in (select c.producto_id from candidatos c)
          group by v3.producto_id
        ),
        prenda as (
          -- Por prenda. La red vale 0 para una candidata sin stock en ninguna parte y null para las demás (no hacía falta).
          select fi.producto_id,
                 bool_and(fi.estado = 'activo' and not fi.es_prueba) as vendible,
                 max(fi.stock_minimo) as stock_minimo,
                 coalesce(max(r.cantidad), case when bool_or(c.producto_id is not null) then 0 end) as red,
                 ceil(coalesce(max(d.diaria), 0) * coalesce(max(lt.dias), 14))::integer + coalesce(max(fi.stock_minimo), 0) as punto,
                 coalesce(max(d.diaria), 0) as demanda
          from f fi
          left join candidatos c on c.producto_id = fi.producto_id
          left join red r on r.producto_id = fi.producto_id
          left join demanda d on d.producto_id = fi.producto_id
          left join lead_time lt on lt.producto_id = fi.producto_id
          group by fi.producto_id
        ),
        -- Una fila por (prenda, opción) con «alguna variante cumple» (m) y «alguna que cumple hay en la sede» (mh).
        opciones as (
          select 'categoria' as faceta, coalesce(fi.categoria_id::text, 'sin') as valor, fi.producto_id,
                 bool_or(fi.t_categoria) as m, bool_or(fi.t_categoria and fi.hay_en_sede) as mh
          from f fi group by 1, 2, 3
          union all
          select 'marca', coalesce(fi.marca_id::text, 'sin'), fi.producto_id, bool_or(fi.t_marca), bool_or(fi.t_marca and fi.hay_en_sede)
          from f fi group by 1, 2, 3
          union all
          select 'proveedor', coalesce(fi.proveedor_id::text, 'sin'), fi.producto_id, bool_or(fi.t_proveedor), bool_or(fi.t_proveedor and fi.hay_en_sede)
          from f fi group by 1, 2, 3
          union all
          select 'estado', fi.estado, fi.producto_id, bool_or(fi.t_estado), bool_or(fi.t_estado and fi.hay_en_sede)
          from f fi group by 1, 2, 3
          union all
          select 'color', fi.color_codigo, fi.producto_id, bool_or(fi.t_color), bool_or(fi.t_color and fi.hay_en_sede)
          from f fi where fi.color_codigo is not null group by 1, 2, 3
          union all
          select 'familia', fi.familia_color, fi.producto_id, bool_or(fi.t_color), bool_or(fi.t_color and fi.hay_en_sede)
          from f fi where fi.familia_color is not null group by 1, 2, 3
          union all
          select 'talla', fi.talla_id::text, fi.producto_id, bool_or(fi.t_talla), bool_or(fi.t_talla and fi.hay_en_sede)
          from f fi where fi.talla_id is not null group by 1, 2, 3
          union all
          select 'temporada', coalesce(fi.temporada, 'sin'), fi.producto_id, bool_or(fi.t_temporada), bool_or(fi.t_temporada and fi.hay_en_sede)
          from f fi group by 1, 2, 3
          union all
          -- Cada falta es su propia condición (una prenda puede faltarle foto Y marca: cuenta en las dos).
          select 'falta', x.falta, fi.producto_id, bool_or(fi.t_falta and x.cumple), bool_or(fi.t_falta and x.cumple and fi.hay_en_sede)
          from f fi
          cross join lateral (values
            ('foto', fi.sin_foto),
            ('temporada', fi.temporada is null),
            ('marca', fi.marca_id is null),
            ('proveedor', fi.proveedor_id is null),
            ('costo', (select retail.fn_puede_ver_dinero_de_compras()) and exists (select 1 from retail.variantes vc where vc.id = fi.variante_id and coalesce(vc.costo, 0) <= 0)) -- ADR: sin costo (20261112155000)
          ) as x(falta, cumple)
          group by 1, 2, 3
        ),
        conteos as (
          select o.faceta, o.valor, count(*) as n
          from opciones o
          join prenda pr on pr.producto_id = o.producto_id
          where retail.fn_productos_pasa_disponibilidad(p_disponibilidad, o.m, o.mh, pr.vendible, pr.red, pr.stock_minimo, pr.punto, pr.demanda)
          group by o.faceta, o.valor
        ),
        -- La disponibilidad se cuenta con todos los demás filtros (t) y cada opción a su turno.
        por_prenda as (
          select fi.producto_id, bool_or(fi.t) as m, bool_or(fi.t and fi.hay_en_sede) as mh
          from f fi group by fi.producto_id
        ),
        disponibilidad as (
          select d.opcion, count(*) filter (
                   where retail.fn_productos_pasa_disponibilidad(d.opcion, pp.m, pp.mh, pr.vendible, pr.red, pr.stock_minimo, pr.punto, pr.demanda)
                 ) as n
          from (values ('en_sede'), ('sin_sede'), ('sin_red'), ('bajo'), ('reponer')) as d(opcion)
          cross join por_prenda pp
          join prenda pr on pr.producto_id = pp.producto_id
          -- Sin sede elegida, «hay / no hay en la sede» no se cuentan (no hay a qué sede mirar).
          where p_ubicacion_id is not null or d.opcion not in ('en_sede', 'sin_sede')
          group by d.opcion
        ),
        total as (
          select count(*) as n
          from por_prenda pp join prenda pr on pr.producto_id = pp.producto_id
          where retail.fn_productos_pasa_disponibilidad(p_disponibilidad, pp.m, pp.mh, pr.vendible, pr.red, pr.stock_minimo, pr.punto, pr.demanda)
        ),
        -- ── Precio: con todos los filtros menos el suyo ─────────────────────────────────────────────────────────────────────
        -- Las variantes que entran en el rango: cumplen lo demás, y con «hay en la sede» las que hay; con «sin stock en la sede»
        -- las que NO hay (en una prenda partida —una talla aquí, otra no—, la que no hay es la que la hace pasar con un precio).
        precio_filas as (
          select fi.producto_id, fi.precio, fi.hay_en_sede
          from f fi
          where fi.t_precio
            and (p_disponibilidad is distinct from 'en_sede' or fi.hay_en_sede)
            and (p_disponibilidad is distinct from 'sin_sede' or not fi.hay_en_sede)
        ),
        precio_prenda as (
          select fi.producto_id, bool_or(fi.t_precio) as m, bool_or(fi.t_precio and fi.hay_en_sede) as mh
          from f fi group by fi.producto_id
        ),
        precio_ok as (
          -- Prendas que pueden salir con ALGÚN rango de precio: las que pasan la disponibilidad sin mirar el precio; con «sin stock
          -- en la sede», basta que tengan una variante que cumple y no hay aquí (con el rango justo, esa sola la hace pasar).
          select pp.producto_id, min(pf.precio) as pmin, max(pf.precio) as pmax
          from precio_prenda pp
          join prenda pr on pr.producto_id = pp.producto_id
          join precio_filas pf on pf.producto_id = pp.producto_id
          where (p_disponibilidad = 'sin_sede' and pr.vendible)
             or (p_disponibilidad is distinct from 'sin_sede'
                 and retail.fn_productos_pasa_disponibilidad(p_disponibilidad, pp.m, pp.mh, pr.vendible, pr.red, pr.stock_minimo, pr.punto, pr.demanda))
          group by pp.producto_id
        ),
        rango as (
          select min(pmin) as minimo, max(pmax) as maximo, count(*) as prendas,
                 percentile_disc(array[0.25, 0.5, 0.75]) within group (order by pmin) as cuartiles
          from precio_ok
        ),
        cortes as (
          -- Los cuartiles redondeados a 10, sin repetir, estrictamente dentro del rango redondeado. Con menos de 4 prendas no
          -- hay tramos: con 3 prendas un «tramo» es una prenda, y la caja «Hasta» ya alcanza.
          select coalesce(array_agg(distinct c order by c), '{}'::numeric[]) as lista
          from rango r, unnest(r.cuartiles) as q, lateral (select round(q / 10) * 10 as c) x
          where r.prendas >= 4 and c > floor(r.minimo / 10) * 10 and c < ceil(r.maximo / 10) * 10
        ),
        tramos as (
          select i, case when i = 1 then null else co.lista[i - 1] end as desde,
                    case when i = array_length(co.lista, 1) + 1 then null else co.lista[i] end as hasta
          from cortes co, generate_series(1, coalesce(array_length(co.lista, 1), 0) + 1) as i
          where coalesce(array_length(co.lista, 1), 0) > 0
        ),
        tramos_n as (
          -- Cada tramo decide la disponibilidad CON su rango (como lo hace la lista al elegirlo): alguna variante en el rango que
          -- cumple lo demás (m) y alguna de esas que hay en la sede (mh), y la misma regla de siempre.
          select x.i, x.desde, x.hasta, count(*) as n
          from (
            select t.i, t.desde, t.hasta, fi.producto_id,
                   bool_or(fi.t_precio) as m, bool_or(fi.t_precio and fi.hay_en_sede) as mh
            from tramos t
            join f fi on (t.desde is null or fi.precio >= t.desde) and (t.hasta is null or fi.precio <= t.hasta)
            group by t.i, t.desde, t.hasta, fi.producto_id
          ) x
          join prenda pr on pr.producto_id = x.producto_id
          where retail.fn_productos_pasa_disponibilidad(p_disponibilidad, x.m, x.mh, pr.vendible, pr.red, pr.stock_minimo, pr.punto, pr.demanda)
          group by x.i, x.desde, x.hasta
        )
      select jsonb_build_object(
        'total', (select n from total),
        'facetas', coalesce((
          select jsonb_object_agg(x.faceta, x.valores) from (
            select c.faceta, jsonb_object_agg(c.valor, c.n) as valores from conteos c group by c.faceta
          ) x), '{}'::jsonb)
          || jsonb_build_object('disponibilidad', coalesce((select jsonb_object_agg(d.opcion, d.n) from disponibilidad d), '{}'::jsonb)),
        'precio', (select jsonb_build_object('min', r.minimo, 'max', r.maximo) from rango r),
        'tramos', coalesce((select jsonb_agg(jsonb_build_object('desde', tn.desde, 'hasta', tn.hasta, 'n', tn.n) order by tn.i) from tramos_n tn), '[]'::jsonb)
      )
    )
  )
  into v_salida;

  return v_salida;
end;
$$;

comment on function retail.fn_productos_pagina(text, uuid, uuid, uuid, text[], text[], uuid[], text, text, text, numeric, numeric, text, uuid, text, integer, integer, uuid) is
  'Catálogo ▸ Productos en un viaje (ADR-0756): { listado: las filas de fn_productos_listado, facetas: lo de fn_productos_facetas }, con el filtro del catálogo (fn_productos_filtro) calculado una sola vez. Cada parte lleva copiada la cadena de su función: quien cambie una, cambia esta (pnpm pruebas:productos-pagina las compara). Puerta security definer.';

-- Los permisos de sus dos vecinas (`20261021004000`).
revoke all on function retail.fn_productos_pagina(text, uuid, uuid, uuid, text[], text[], uuid[], text, text, text, numeric, numeric, text, uuid, text, integer, integer, uuid) from public, anon;
grant execute on function retail.fn_productos_pagina(text, uuid, uuid, uuid, text[], text[], uuid[], text, text, text, numeric, numeric, text, uuid, text, integer, integer, uuid) to authenticated, service_role;

reset lock_timeout;

-- ¿SE PEGÓ ENTERO? Esta es la ÚLTIMA instrucción del archivo. Si no ves «QUEDÓ BIEN», el texto se pegó cortado: es seguro volver a pegarlo completo.
select '20261223005000 · Productos pide una función' as parte,
       case when (select md5(p.prosrc) from pg_proc p where p.oid = 'retail.fn_productos_pagina(text, uuid, uuid, uuid, text[], text[], uuid[], text, text, text, numeric, numeric, text, uuid, text, integer, integer, uuid)'::regprocedure) = '1424e1df370e2422de3c48be09496bc1'
             and has_function_privilege('authenticated', 'retail.fn_productos_pagina(text, uuid, uuid, uuid, text[], text[], uuid[], text, text, text, numeric, numeric, text, uuid, text, integer, integer, uuid)', 'execute')
             and not has_function_privilege('anon', 'retail.fn_productos_pagina(text, uuid, uuid, uuid, text[], text[], uuid[], text, text, text, numeric, numeric, text, uuid, text, integer, integer, uuid)', 'execute')
            then 'QUEDÓ BIEN' else 'REVISAR: fn_productos_pagina no quedó con el cuerpo de este archivo o con sus permisos' end as resultado;
