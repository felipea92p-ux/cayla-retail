-- scripts/rendimiento/tienda-web-sobre-volumen.sql — una tienda web «de verdad» encima del volumen sintético (ADR-0760)
--
-- EL PROBLEMA PRIMERO. El volumen de ADR-0194 (`scripts/carga/01_volumen.sql`) trae un año de ventas, pero ninguna tienda en la web: una
-- prenda publicada, cero tiendas, cero fotos y 1.000 unidades de cada talla en cada tienda. Medir ahí `tienda_catalogo` dice «0,5 KB en 2 ms»,
-- y ninguna venta cambia un nivel («hay» sigue siendo «hay»). Para medir la tienda hace falta lo que producción tiene: cientos de prendas
-- publicadas con fotos y recortes, campañas vigentes, looks, órdenes del Taller y stock de boutique (0 a 3 por talla y tienda).
--
-- QUÉ ARMA, sobre los productos `CG…` del volumen:
--   · 3 tiendas en la web (Trujillo, Lima y «Tienda Carga 1» como Arequipa).
--   · 750 prendas publicadas (1 de cada 4), con 4 fotos casi todas, 5 % sin foto y algunas con una foto de otro sitio.
--   · Largos típicos de la ropa y de los bolsos, y recortes del probador de toda prenda con foto (algunos sin revisar).
--   · Stock de boutique de esas prendas en las 3 tiendas de la web (la mitad de las tallas en 0; el resto con 1, 2 o 3), con algo
--     apartado y algo en cuarentena.
--     Cada cambio lleva su movimiento, para que el stock siga cuadrando con `movimientos` (principio 4).
--   · La primera llegada de cada prenda repartida en 200 días (así «Lo nuevo» tiene las de los últimos 30).
--   · 4 campañas con descuento (una empieza mañana, una solo en Lima), 3 insignias, 12 looks, precio propio de tienda en 40 prendas.
--   · 8 órdenes del Taller: 4 de prendas que ya están en tienda y 4 prendas nuevas que nunca llegaron (en producción, terminada en el
--     Taller, terminada sin stock y con la orden anulada).
--
-- DÓNDE CORRE. SOLO en una base aparte del Postgres local cuyo nombre empiece por `cayla_` (una copia con el volumen), nunca en `postgres`
-- (la comparten las otras sesiones), ni en las plantillas, ni en producción: se niega. Una sola vez por base: si ya hay tiendas en la web,
-- se niega también.
--
-- CÓMO. Como el volumen: inserta directo con los disparadores apagados (`session_replication_role = replica`), porque es escenografía y
-- no operación. Todo en una transacción. Las fechas son relativas a hoy.
--
-- USO: docker exec -i supabase_db_cayla-retail psql -U postgres -d <mi copia> -v ON_ERROR_STOP=1 -q -f - < scripts/rendimiento/tienda-web-sobre-volumen.sql

\set ON_ERROR_STOP on

do $$
begin
  if current_database() !~ '^cayla_' or current_database() in ('cayla_perf_base', 'cayla_perf_vol') then
    raise exception 'Esta tienda de prueba solo se arma en una copia propia del volumen (estás en %).', current_database();
  end if;
  if (select count(*) from retail.productos where codigo like 'CG%') < 3000 then
    raise exception 'Falta el volumen sintético (scripts/carga/01_volumen.sql) en %.', current_database();
  end if;
  if exists (select 1 from retail.ubicacion_datos_web where mostrar) then
    raise exception 'Esta base ya tiene tiendas en la web: la tienda de prueba se arma una sola vez por copia.';
  end if;
end
$$;

begin;
set local session_replication_role = replica;
set local search_path = retail, public, extensions;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Las tiendas de la web
-- ---------------------------------------------------------------------------------------------------------------
create temp table t_web on commit drop as
select u.id, x.nombre_web, x.orden, x.whatsapp,
       (select sb.id from sububicaciones sb where sb.ubicacion_id = u.id and sb.tipo = 'piso_venta' order by sb.created_at limit 1) as piso,
       (select sb.id from sububicaciones sb where sb.ubicacion_id = u.id and sb.tipo = 'cuarentena' order by sb.created_at limit 1) as cuarentena
  from (values ('Tienda Trujillo', 'Trujillo', 1, '987000001'),
               ('Tienda Lima', 'Lima', 2, '987000002'),
               ('Tienda Carga 1', 'Arequipa', 3, '987000003')) x (nombre, nombre_web, orden, whatsapp)
  join ubicaciones u on u.nombre = x.nombre;

do $$ begin
  if (select count(*) from t_web where piso is not null and cuarentena is not null) <> 3 then
    raise exception 'No encuentro las tres tiendas del volumen con su piso de venta y su cuarentena.';
  end if;
end $$;

update ubicaciones u set whatsapp_numero = w.whatsapp from t_web w where w.id = u.id;
insert into ubicacion_datos_web (ubicacion_id, nombre_web, direccion, mostrar, orden)
select id, nombre_web, 'Av. de prueba ' || orden, true, orden from t_web
on conflict (ubicacion_id) do update set nombre_web = excluded.nombre_web, direccion = excluded.direccion, mostrar = true, orden = excluded.orden;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Las prendas publicadas: 1 de cada 4 del volumen (750), repartidas entre todas las categorías
-- ---------------------------------------------------------------------------------------------------------------
-- El volumen reparte las categorías por `i % 44`: «1 de cada 4» a secas publicaría solo 11 de las 44 (4 divide a 44). Por eso el corte se
-- corre una posición en cada tanda de 44: en cuatro tandas seguidas pasa por todas las categorías.
create temp table t_pub on commit drop as
select p.id, p.codigo, p.categoria_id, c.prefijo, c.familia,
       row_number() over (order by p.codigo) as n
  from productos p
  join categorias c on c.id = p.categoria_id
 cross join lateral (select substring(p.codigo from 3)::integer as i) k
 where p.codigo ~ '^CG[0-9]{5}$' and ((k.i - 1) / 44 + k.i) % 4 = 0;
create index on t_pub (id);

do $$ begin
  if (select count(distinct prefijo) from t_pub) < 40 or not exists (select 1 from t_pub where prefijo = 'BLU') then
    raise exception 'Las prendas a publicar no cubren las categorías del volumen (% de 44).', (select count(distinct prefijo) from t_pub);
  end if;
end $$;

insert into vitrina_productos (producto_id, publicado, en_lo_nuevo, publicado_en, largo_cm)
select id, true,
       case when n % 33 = 0 then 'fijo' when n % 29 = 0 then 'quitado' else 'automatico' end,
       now() - make_interval(days => ((n * 7) % 120)::integer, hours => (n % 24)::integer),
       case when n % 11 = 0 then (40 + n % 60)::smallint end
  from t_pub
on conflict (producto_id) do nothing;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. Fotos: 4 por prenda (dos con su color, una sin color y una con «?v=2»); 1 de cada 20 sin fotos; algunas de otro sitio
-- ---------------------------------------------------------------------------------------------------------------
create temp table t_color on commit drop as
select v.producto_id, v.color_codigo, row_number() over (partition by v.producto_id order by v.color_codigo) as k
  from (select distinct v.producto_id, v.color_codigo from variantes v join t_pub t on t.id = v.producto_id where v.color_codigo is not null) v;

insert into producto_fotos (producto_id, url, orden, es_principal, color_codigo, created_at)
select t.id,
       'https://tiendaprueba.supabase.co/storage/v1/object/public/retail-productos-fotos/productos/' || lower(t.codigo) || '-' || k.k || '.webp'
         || case when k.k = 4 then '?v=2' else '' end,
       k.k - 1, k.k = 1,
       (select c.color_codigo from t_color c where c.producto_id = t.id and c.k = k.k and k.k <= 2),
       now() - interval '30 days' + make_interval(mins => k.k)
  from t_pub t
 cross join generate_series(1, 4) as k (k)
 where t.n % 20 <> 0;

insert into producto_fotos (producto_id, url, orden, es_principal, color_codigo)
select t.id, 'https://otro-sitio.example/fotos/' || lower(t.codigo) || '.jpg', 9, false, null
  from t_pub t where t.n % 50 = 0;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. El probador: largos típicos y recortes de toda prenda con foto (1 de cada 17, sin revisar)
-- ---------------------------------------------------------------------------------------------------------------
insert into vitrina_largos_tipicos (categoria_id, largo_cm)
select c.id, (40 + (row_number() over (order by c.prefijo)) % 60)::smallint
  from categorias c
 where c.familia = 'indumentaria' or c.prefijo = 'CAR'
on conflict (categoria_id) do nothing;

insert into foto_recortes (foto, recorte, proporcion, estado, medida_ia)
select 'productos/' || lower(t.codigo) || '-' || k.k || '.webp',
       'recortes/' || lower(t.codigo) || '-' || k.k || '.png',
       0.55 + ((t.n * 7 + k.k) % 40) / 100.0,
       case when t.n % 17 = 0 then 'por_revisar' else 'listo' end,
       case when t.n % 2 = 0
            then jsonb_build_object('recorte', 'recortes/' || lower(t.codigo) || '-' || k.k || '.png', 'tipo', 'blusa', 'holgura', 'normal',
                                    'metida', false, 'axila', 0.3, 'estilo', 'casual', 'medido_en', now(), 'modelo', 'prueba') end
  from t_pub t
 cross join generate_series(1, 2) as k (k)
 where t.n % 20 <> 0
on conflict (foto) do nothing;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. Stock de boutique en las tiendas de la web: la mitad de las tallas sin nada en esa tienda y el resto con 1, 2 o 3 (unas 6 unidades
--    por prenda y tienda). Cada cambio, con su movimiento.
-- ---------------------------------------------------------------------------------------------------------------
create temp table t_stock on commit drop as
select s.variante_id, s.ubicacion_id, s.sububicacion_id, s.cantidad as antes,
       abs(hashtext(s.variante_id::text || s.ubicacion_id::text)) as h
  from stock s
  join t_web w on w.id = s.ubicacion_id and w.piso = s.sububicacion_id
  join variantes v on v.id = s.variante_id
  join t_pub t on t.id = v.producto_id;
alter table t_stock add column despues integer;
update t_stock set despues = (array[0, 0, 0, 0, 0, 1, 1, 1, 2, 3])[1 + h % 10];

update stock s
   set cantidad = x.despues,
       cantidad_apartada = case when x.despues >= 2 and x.h % 50 in (8, 9) then 1 else 0 end,
       updated_at = now() - interval '20 days'
  from t_stock x
 where s.variante_id = x.variante_id and s.ubicacion_id = x.ubicacion_id and s.sububicacion_id = x.sububicacion_id;

insert into movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
select x.variante_id, x.ubicacion_id, x.sububicacion_id, 'ajuste', x.despues - x.antes, 'Tienda web de prueba: stock de boutique', now() - interval '20 days'
  from t_stock x
 where x.despues <> x.antes;

-- Algo en cuarentena (1 de cada 100 tallas): no cuenta como disponible.
insert into stock (variante_id, ubicacion_id, sububicacion_id, cantidad, cantidad_apartada, updated_at)
select x.variante_id, x.ubicacion_id, w.cuarentena, 1, 0, now() - interval '20 days'
  from t_stock x
  join t_web w on w.id = x.ubicacion_id
 where x.h % 100 = 3
on conflict do nothing;
insert into movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
select x.variante_id, x.ubicacion_id, w.cuarentena, 'entrada', 1, 'devolucion', now() - interval '20 days'
  from t_stock x
  join t_web w on w.id = x.ubicacion_id
 where x.h % 100 = 3;

-- ---------------------------------------------------------------------------------------------------------------
-- 6. La primera llegada de cada prenda, repartida en 200 días («Lo nuevo» mira los últimos 30). El volumen no trae ninguna: su carga
--    inicial lleva otro motivo. Entra una y sale una (un ajuste), para no mover el stock.
-- ---------------------------------------------------------------------------------------------------------------
create temp table t_llegada on commit drop as
select t.id as producto_id,
       (select v.id from variantes v where v.producto_id = t.id order by v.codigo limit 1) as variante_id,
       now() - make_interval(days => ((t.n * 13) % 200)::integer, hours => 3) as cuando
  from t_pub t;

insert into movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
select l.variante_id, w.id, w.piso, 'entrada', 1, 'carga_inicial', l.cuando
  from t_llegada l cross join (select id, piso from t_web where orden = 1) w;
insert into movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
select l.variante_id, w.id, w.piso, 'ajuste', -1, 'Tienda web de prueba: deshace la llegada', l.cuando
  from t_llegada l cross join (select id, piso from t_web where orden = 1) w;

-- ---------------------------------------------------------------------------------------------------------------
-- 7. Campañas con descuento, insignias y precios propios de tienda
-- ---------------------------------------------------------------------------------------------------------------
insert into etiquetas (nombre, estado, activo, descuento_pct, vigente_desde, vigente_hasta, estilo, sedes_permitidas) values
  ('Prueba de volumen: Verano', 'aprobado', true, 20, fn_hoy_lima() - 5, fn_hoy_lima() + 10, 'campana', null),
  ('Prueba de volumen: Liquidación', 'aprobado', true, 35, null, null, 'campana', null),
  ('Prueba de volumen: Mañana', 'aprobado', true, 15, fn_hoy_lima() + 1, fn_hoy_lima() + 8, 'campana', null),
  ('Prueba de volumen: Solo Lima', 'aprobado', true, 10, null, null, 'campana', (select array_agg(id) from t_web where nombre_web = 'Lima')),
  ('Prueba de volumen: Edición limitada', 'aprobado', true, null, null, null, 'urgencia', null),
  ('Prueba de volumen: Hecho en Perú', 'aprobado', true, null, null, null, 'positivo', null),
  ('Prueba de volumen: Favorito', 'aprobado', true, null, fn_hoy_lima() - 2, fn_hoy_lima() + 20, 'neutral', null);

insert into etiqueta_categorias (etiqueta_id, categoria_id)
select e.id, c.id
  -- En categorías SIN prendas del seed (Blusas, Jeans, Shorts, Polos, Tops): las suites de `scripts/pruebas` venden «Blusa Emma» (Camisas),
  -- «Pantalón Carla» y las demás a precio de lista, y una campaña de aquí sobre su categoría las haría fallar (`venta_campana_omitida`).
  from (values ('Prueba de volumen: Verano', 'BLU'), ('Prueba de volumen: Verano', 'JEA'), ('Prueba de volumen: Mañana', 'SHO'),
               ('Prueba de volumen: Solo Lima', 'POL'), ('Prueba de volumen: Hecho en Perú', 'TOP')) x (etiqueta, prefijo)
  join etiquetas e on e.nombre = x.etiqueta
  join categorias c on c.prefijo = x.prefijo;

insert into variante_etiquetas (variante_id, etiqueta_id)
select v.id, e.id
  from t_pub t
  join variantes v on v.producto_id = t.id
  join t_color c on c.producto_id = t.id and c.color_codigo = v.color_codigo and c.k = 1
  join etiquetas e on e.nombre = 'Prueba de volumen: Liquidación'
 where t.n % 25 = 0;
insert into variante_etiquetas (variante_id, etiqueta_id)
select v.id, e.id
  from t_pub t
  join variantes v on v.producto_id = t.id
  join etiquetas e on e.nombre = case when t.n % 18 = 0 then 'Prueba de volumen: Edición limitada' else 'Prueba de volumen: Favorito' end
 where t.n % 9 = 0
on conflict do nothing;

insert into precios_sede_prenda (producto_id, ubicacion_id, precio, motivo)
select t.id, w.id, 79.90 + (t.n % 60), 'Tienda web de prueba'
  from t_pub t
  join t_web w on w.nombre_web = case when t.n % 38 = 0 then 'Trujillo' else 'Lima' end
 where t.n % 19 = 0;

-- ---------------------------------------------------------------------------------------------------------------
-- 8. Looks: 12 de 3 prendas de ropa con foto (2 sin publicar)
-- ---------------------------------------------------------------------------------------------------------------
create temp table t_ropa on commit drop as
select t.id, row_number() over (order by t.n) as r,
       (select c.color_codigo from t_color c where c.producto_id = t.id and c.k = 1) as color
  from t_pub t
 where t.familia = 'indumentaria' and t.n % 20 <> 0;

with nuevos as (
  insert into vitrina_looks (nombre, frase, publicado, orden, piezas, publicado_en)
  select 'Prueba de volumen: look ' || g, 'Frase del look ' || g, g % 6 <> 0, g, 3, now() - make_interval(days => g)
    from generate_series(1, 12) g
  returning id, orden
)
insert into vitrina_look_piezas (look_id, posicion, producto_id, color_codigo, x, y, ancho, giro)
select l.id, k.k, r.id, r.color, 10 + k.k * 20, 10 + k.k * 15, 30, (k.k - 2) * 3
  from nuevos l
 cross join generate_series(1, 3) as k (k)
  join t_ropa r on r.r = (l.orden - 1) * 3 + k.k;

-- ---------------------------------------------------------------------------------------------------------------
-- 9. Órdenes del Taller. Cuatro de prendas que ya están en tienda, y cuatro prendas nuevas, publicadas, que nunca llegaron a una:
--    en producción, terminada con stock en el Taller, terminada sin stock y con la orden anulada.
-- ---------------------------------------------------------------------------------------------------------------
create temp table t_taller on commit drop as
select (select u.id from ubicaciones u where u.tipo = 'taller' order by u.nombre limit 1) as id;

insert into producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas)
select (select id from t_taller), t.id,
       case when t.n % 16 = 0 then 'terminada' else 'en_proceso' end, 24,
       case when t.n % 16 = 0 then 20 end
  from t_pub t
 where t.n in (8, 16, 24, 32);

create temp table t_nuevas on commit drop as
select gen_random_uuid() as id, x.k, x.estado, x.en_taller, m.id as modelo, m.categoria_id, m.codigo as codigo_modelo
  from (values (1, 'en_proceso', false), (2, 'terminada', true), (3, 'terminada', false), (4, 'anulada', false)) x (k, estado, en_taller)
 cross join (select t.id, t.categoria_id, t.codigo from t_pub t where t.prefijo = 'BLU' order by t.n limit 1) m;

insert into productos (id, categoria_id, referencia, descripcion, estado, codigo, marca_id, proveedor_id, estado_alta, created_at)
select n.id, n.categoria_id, 'TALLER PRUEBA ' || n.k, 'Prenda del Taller de prueba ' || n.k, 'activo', 'TP' || lpad(n.k::text, 5, '0'),
       p.marca_id, p.proveedor_id, 'aprobado', now() - interval '15 days'
  from t_nuevas n join productos p on p.id = n.modelo;

insert into variantes (producto_id, color_codigo, talla_id, sku, codigo, precio, costo, activo, created_at)
select n.id, v.color_codigo, v.talla_id, 'TP' || n.k || '-' || row_number() over (partition by n.id order by v.codigo),
       'TP' || n.k || row_number() over (partition by n.id order by v.codigo), v.precio, v.costo, true, now() - interval '15 days'
  from t_nuevas n join variantes v on v.producto_id = n.modelo;

insert into vitrina_productos (producto_id, publicado, en_lo_nuevo, publicado_en)
select n.id, true, 'automatico', now() - make_interval(days => n.k) from t_nuevas n;

insert into producto_fotos (producto_id, url, orden, es_principal, color_codigo)
select n.id, 'https://tiendaprueba.supabase.co/storage/v1/object/public/retail-productos-fotos/productos/tp' || n.k || '.webp', 0, true, null
  from t_nuevas n;

insert into producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas)
select (select id from t_taller), n.id, n.estado, 12, case when n.estado = 'terminada' then 12 end from t_nuevas n;

-- La terminada que sigue en el Taller: 3 unidades de cada talla ahí, con su movimiento.
insert into stock (variante_id, ubicacion_id, sububicacion_id, cantidad, cantidad_apartada)
select v.id, (select id from t_taller), null, 3, 0
  from t_nuevas n join variantes v on v.producto_id = n.id
 where n.en_taller;
insert into movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
select v.id, (select id from t_taller), null, 'entrada', 3, 'produccion', now() - interval '3 days'
  from t_nuevas n join variantes v on v.producto_id = n.id
 where n.en_taller;

commit;

analyze retail.vitrina_productos;
analyze retail.producto_fotos;
analyze retail.foto_recortes;
analyze retail.vitrina_largos_tipicos;
analyze retail.stock;
analyze retail.movimientos;
analyze retail.etiquetas;
analyze retail.etiqueta_categorias;
analyze retail.variante_etiquetas;
analyze retail.precios_sede_prenda;
analyze retail.vitrina_looks;
analyze retail.vitrina_look_piezas;
analyze retail.producciones;
analyze retail.productos;
analyze retail.variantes;
analyze retail.ubicacion_datos_web;

select 'tiendas en la web' as que, jsonb_array_length(retail.tienda_sedes() -> 'sedes')::text as cuanto
union all select 'prendas publicadas', count(*)::text from retail.vitrina_productos where publicado
union all select 'prendas en el catálogo («Todas»)', jsonb_array_length(retail.tienda_catalogo(null) -> 'prendas')::text
union all select 'tamaño del catálogo (bytes)', length(retail.tienda_catalogo(null)::text)::text
union all select 'prendas en el probador', jsonb_array_length(retail.tienda_probador(null) -> 'prendas')::text
union all select 'tamaño del probador (bytes)', length(retail.tienda_probador(null)::text)::text
union all select 'looks que se ven', jsonb_array_length(retail.tienda_looks(null) -> 'looks')::text;
