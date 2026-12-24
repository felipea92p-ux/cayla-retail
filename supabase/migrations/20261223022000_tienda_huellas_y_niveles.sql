-- ============================================================================
-- 20261223022000_tienda_huellas_y_niveles.sql — CAYLA V2 · Tienda online: el catálogo deja de rearmarse con cada venta (ADR-0760)
--
-- EL PROBLEMA PRIMERO. La tienda guarda sus lecturas caras (`tienda_catalogo`: 862 KB y 605 ms; `tienda_probador`: 520 KB y 737 ms, medidos
-- en producción el 2026-12-22) y las vuelve a pedir cuando cambia una huella, `tienda_catalogo_version()` (20261113202000). Esa huella lleva
-- la CUENTA de los movimientos de inventario desde ayer: cualquier venta, traslado, recepción o ajuste, de cualquier sede y de cualquier
-- prenda, la cambia y rearma todo, aunque lo que la tienda muestra siga igual. Y la tienda, además, rehace cada copia a los 10 minutos por
-- si la huella no vio algo. Resultado: el catálogo se rearma ~780 veces al día y el probador ~390.
--
-- De todo lo que muestra el catálogo, una venta solo puede cambiar UNA cosa: el nivel de stock de la prenda («hay», «quedan 2», «última»,
-- «no hay»). El nombre, las fotos, los colores, el precio y la campaña —casi todo el peso y casi todo el tiempo de la lectura— no cambian.
--
-- ANALOGÍA CAYLA. Hoy, cada vez que alguien vende una blusa en cualquier tienda, se reimprime el catálogo entero de la vitrina, con sus
-- fotos y sus precios. Lo sensato: el catálogo impreso se queda como está mientras nadie cambie una prenda o un precio, y al lado va una
-- hojita chica con «cuánto queda de cada cosa en cada tienda», que es la única que se reescribe cuando se vende.
--
-- QUÉ HACE. Cinco funciones nuevas. Ninguna de las que ya existen se toca.
--   1. `retail.tienda_huella_estable()`: la huella de todo lo que la tienda muestra y NO es un nivel de stock. Es la de hoy sin la cuenta
--      de movimientos. En su lugar lleva las dos únicas cosas, además de los niveles, que la tienda saca de los movimientos:
--        a. si una prenda publicada con orden del Taller ya llegó a una tienda o sigue en el Taller (la esconde `fn_productos_por_etapa`);
--        b. de qué prendas se anotó desde ayer su PRIMERA llegada a una tienda («Lo nuevo» cuenta los días desde ella), también la que se
--           contó sin conexión y se subió días después.
--      Y suma lo que leen los looks y la ficha, que hasta hoy no iban por huella (`vitrina_looks`, `vitrina_look_piezas` y sus funciones).
--   2. `retail.tienda_huella_stock()`: la huella de los niveles. Un hash de lo libre de cada talla activa de cada prenda publicada en cada
--      tienda de la web, con tope en 4 (la tienda nunca muestra una cifra mayor que 3: de 4 para arriba es «hay»). Cambia cuando una
--      talla pasa de 3 a 2, de 1 a 0 o de 0 a 1 en una tienda de la web; NO cambia si pasa de 9 a 8, si la venta fue de una prenda sin
--      publicar, si el movimiento fue en el Taller o si solo se movió del almacén al piso.
--   3. `retail.fn_tienda_libres_web()` (regla interna): las filas que esa huella mira.
--      `retail.fn_tienda_ofrecidas(productos[], sede)` (regla interna): qué tallas se ofrecen, sin resolver campañas.
--   4. `retail.tienda_niveles(sede)`: la hojita. El nivel de cada prenda publicada y de cada uno de sus colores, en cada tienda de la web y
--      en todas, con las mismas reglas del catálogo y del probador (`fn_tienda_disponible`, `fn_tienda_nivel`, las tallas que se ofrecen).
--      Con ella la tienda pone al día el stock de la copia guardada del catálogo y del probador sin volver a armarlos.
--
-- CÓMO LAS USA LA TIENDA (apps/tienda/lib/compartido-servidor.ts). Pregunta las dos huellas juntas cada medio minuto, como hoy pregunta una.
--   · El catálogo y el probador se guardan bajo la huella ESTABLE: una venta no los rearma. Su stock sale de `tienda_niveles`, guardada
--     bajo las dos huellas: se vuelve a pedir cuando cambia un nivel (la hojita, no el catálogo).
--   · Los filtros, los looks, cada look y cada ficha se guardan bajo las dos huellas (dependen del stock por dentro).
--   Lo que se ve es lo mismo de hoy y a más tardar igual de tarde: un precio, una prenda nueva, una campaña o un nivel, en medio minuto.
--
-- MEDIDO (2026-12-23, copia con el volumen de ADR-0194 y la tienda de prueba de scripts/rendimiento/tienda-web-sobre-volumen.sql: 755
-- prendas publicadas, catálogo de 830 KB, 144 mil filas de stock). Un día de boutique simulado, de 105 transacciones (63 ventas, 8
-- devoluciones, 4 apartados, 2 traslados, 1 recepción, 6 ediciones del catálogo…): la huella de antes cambia 105 veces; la estable, 7; la
-- del stock, 81. `tienda_catalogo` lee 54.876 bloques; `tienda_niveles`, 10.608, en una décima parte del tiempo. La pregunta de las dos
-- huellas cuesta más que la de antes (76 ms y 11.307 bloques contra 10 ms y 3.797) porque la del stock recorre el stock de las tiendas de
-- la web: crece con esas filas (producción tiene 14 veces menos). El detalle y lo que se gana por día, en ADR-0760.
--
-- DECIDÍ: (b) partir lo estable de los niveles, con dos huellas, y no (a) una sola huella con el hash de los niveles adentro. Con (a), en
--   una boutique casi toda venta cambia un nivel (se va la última M de una tienda) y el catálogo entero se seguiría rearmando con casi
--   toda venta. Con (b) una venta reescribe solo la hojita. Y hacerlo SIN una segunda copia del catálogo: `tienda_catalogo` y
--   `tienda_probador` siguen siendo las que arman la parte pesada (la tienda descarta el stock que traen y pone el de la hojita), así que la
--   regla del catálogo sigue viviendo en un solo lugar.
--   La huella de los niveles lee `stock` directamente, restringida a las tiendas de la web y a lo publicado, con la cuenta de «libre» de
--   `fn_existencias_base` escrita aquí (físico, menos cuarentena, menos apartado). Es una copia de tres sumas, a propósito: llamar a la
--   regla recorre el stock de TODAS las sedes en cada pregunta. La prueba compara sus filas con las de la regla (`fn_tienda_disponible`).
--   La hojita, en cambio, sí llama a la regla: se pide solo cuando algo cambió, y es lo que la persona ve.
--
-- CAMBIA UN DESCARTE DE 20261113202000. Aquella migración descartó «(c) la suma de hashes de `stock`: exacta, pero recorre todas sus filas
--   en cada pregunta; los movimientos de desde ayer son unos cientos». Sigue siendo cierto para TODO el stock. Lo que se hashea aquí es
--   otra cosa: solo lo que la tienda muestra (tallas activas de prendas publicadas, en las tiendas de la web, con tope en 4). Medido, en
--   ADR-0760. Los otros dos descartes siguen en pie y esta migración los respeta: (a) ningún contador con disparador en `stock` (fila
--   caliente y abrazo mortal entre traslados cruzados): estas funciones solo LEEN, una venta del ERP no paga nada por ellas; (b) nada de
--   `max(stock.updated_at)`.
-- DESCARTÉ: (a) una sola huella con los niveles adentro (arriba). (b) Una función `tienda_catalogo_estable` sin el stock: dos copias de la
--   regla del catálogo que terminan diciendo cosas distintas. (c) Guardar el catálogo armado en una tabla (el DESCARTE de 20261031161000).
--   (d) Seguir «Más vendidos» en la huella: su puesto sale de las ventas de 30 días y cambiaría con cada venta; queda como hoy, fuera de
--   la huella, y su copia dura lo que dura la huella estable, que lleva el día de Lima: se rehace al menos una vez al día (Felipe aprobó
--   quitar el tope de 10 minutos). (e) Cambiar `tienda_catalogo_version()`: la usa la tienda que hoy está publicada; se queda como está.
--
-- SE ROMPE SI: una lectura de la tienda empieza a mostrar algo que sale de `stock` o de `movimientos` y no es un nivel (la huella estable no
--   lo vería hasta el cambio de día); si cambia la cuenta de «libre» de `fn_existencias_base` y no la de `fn_tienda_libres_web`; o si cambia
--   qué talla se ofrece (`fn_tienda_precio_talla`) y no `fn_tienda_ofrecidas`. Lo vigila `node scripts/pruebas/tienda_huellas.mjs`:
--   recorre las funciones que arman las lecturas y falla si una lee `stock` o `movimientos` y no está en su lista de «cómo la cubre la
--   huella», si lee una tabla que la huella no mira o si mira el reloj (lo que cambia con la hora y no con el día no movería la huella);
--   compara las filas de la huella y las tallas ofrecidas con las de sus reglas; y exige que cada cambio que se ve mueva la huella que
--   toca, y que una venta que no cambia ningún nivel no mueva ninguna.
--
-- QUÉ NO CAMBIA. `tienda_catalogo`, `tienda_probador`, `tienda_filtros`, `tienda_looks`, `tienda_look`, `tienda_ficha` y
-- `tienda_catalogo_version` no se tocan. La tienda que hoy está en producción sigue igual con esta migración pegada.
--
-- CÓMO SE PEGA (en producción, solo con el OK de Felipe). UNA sola parte, re-ejecutable: cinco `create or replace function`, sus `comment`,
-- `revoke` y `grant`. Sin `alter` ni políticas. Va ANTES de publicar la tienda: la tienda nueva, sin estas funciones, muestra lo mismo pero
-- arma cada lectura cada medio minuto, como antes de las huellas.
-- VERIFICACIÓN: `select length(retail.tienda_huella_estable()), length(retail.tienda_huella_stock()),
--   (select count(*) from jsonb_object_keys(retail.tienda_niveles(null) -> 'prendas'));` devuelve 32, 32 y las prendas publicadas con algo libre.
-- CAMINO DE VUELTA: `drop function retail.tienda_niveles(uuid), retail.tienda_huella_stock(), retail.tienda_huella_estable(),
--   retail.fn_tienda_libres_web(), retail.fn_tienda_ofrecidas(uuid[], uuid);` (la tienda nueva vuelve sola a armar cada medio minuto).
-- ============================================================================
set lock_timeout = '3s';

do $$
begin
  if to_regprocedure('retail.tienda_catalogo_version()') is null
     or to_regprocedure('retail.fn_tienda_sedes_web()') is null
     or to_regprocedure('retail.fn_tienda_sede_elegida(uuid, uuid[])') is null
     or to_regprocedure('retail.fn_precios_en_sedes(uuid[], uuid[])') is null
     or to_regprocedure('retail.fn_catalogo_version()') is null
     or to_regprocedure('retail.fn_tienda_disponible(uuid[], uuid[])') is null
     or to_regprocedure('retail.fn_tienda_nivel(integer, integer)') is null
     or to_regprocedure('retail.fn_es_llegada(text, text, uuid, uuid, uuid)') is null
     or to_regclass('retail.vitrina_looks') is null
     or to_regclass('retail.campana_regla_variantes') is null
     or not exists (select 1 from information_schema.columns c where c.table_schema = 'retail' and c.table_name = 'lotes' and c.column_name = 'subida_en') then
    raise exception 'Faltan piezas de la tienda (la huella de 20261113202000 y las que la siguieron, los looks, lotes.subida_en…): pega antes las migraciones de main.';
  end if;
end
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Las tallas que la tienda ofrece, sin resolver campañas
-- ---------------------------------------------------------------------------------------------------------------
-- Es la primera mitad de `fn_tienda_precio_talla` (el precio de lista por tienda) sin la segunda, que resuelve las campañas: qué talla se
-- ofrece no depende de la campaña, y resolverlas es lo caro (en la copia con volumen, 1,8 s de 2,8 s). `tienda_niveles` la necesita para
-- sumar solo lo que se ofrece, como hacen el catálogo y el probador.
create or replace function retail.fn_tienda_ofrecidas(p_producto_ids uuid[], p_sede uuid)
returns table (variante_id uuid, producto_id uuid, color_codigo text)
language sql
stable
set search_path = retail, public
as $$
  with tallas as materialized (
    select v.id, v.producto_id, v.color_codigo, v.precio
      from retail.variantes v
     where v.producto_id = any (coalesce(p_producto_ids, '{}'::uuid[]))
       and v.activo
  ),
  -- Lo barato primero: una talla con precio en su ficha se ofrece en TODA tienda, sin preguntar más. El precio propio de una tienda (de la
  -- prenda o de la combinación) siempre es mayor que cero (`precios_sede_prenda_precio_positivo`, `precios_sede_variante_precio_con_tope`),
  -- y el obsequio en S/ 0 solo alcanza a la talla que ya está en S/ 0. Es el mismo atajo de `fn_vitrina_por_que_no`.
  con_precio as (
    select t.id, t.producto_id, t.color_codigo from tallas t where t.precio > 0
  ),
  -- Las tallas en S/ 0 en su ficha sí se le preguntan a la regla: la misma cuenta del precio de lista que `fn_tienda_precio_talla` (sus
  -- CTE `web`, `precio_de`, `precio_en_tiendas` y `base`) y su misma condición de «se ofrece». Las tiendas cuyo precio cuenta son la
  -- elegida o, con «Todas», todas las de la web (el mayor entre ellas); sin tiendas en la web, el precio de la grilla.
  en_cero as materialized (
    select t.id, t.producto_id, t.color_codigo, t.precio from tallas t where not t.precio > 0
  ),
  precio_de as materialized (
    select case when retail.fn_tienda_sede_elegida(p_sede, w.sedes) is not null then array[p_sede] else w.sedes end as sedes
      from (select retail.fn_tienda_sedes_web() as sedes where exists (select 1 from en_cero)) w
  ),
  precio_en_tiendas as materialized (
    select x.variante_id, max(x.precio) as precio
      from precio_de d
      cross join lateral retail.fn_precios_en_sedes(array(select c.id from en_cero c), d.sedes) as x
     group by x.variante_id
  )
  select c.id, c.producto_id, c.color_codigo from con_precio c
  union all
  select c.id, c.producto_id, c.color_codigo
    from en_cero c
    cross join precio_de d
    left join precio_en_tiendas pt on pt.variante_id = c.id
   where coalesce(case when coalesce(cardinality(d.sedes), 0) = 0 then c.precio else pt.precio end, 0) > 0
$$;

comment on function retail.fn_tienda_ofrecidas(uuid[], uuid) is
  'Tienda online (ADR-0760, 20261223022000): las tallas que la tienda ofrece de esas prendas en esa tienda (activas y con precio de lista > 0; con «Todas», en alguna tienda de la web), sin resolver campañas. Es la primera mitad de fn_tienda_precio_talla: da las mismas tallas que fn_tienda_precios. Regla interna: solo la llaman funciones security definer.';

revoke all on function retail.fn_tienda_ofrecidas(uuid[], uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Lo que la huella de los niveles mira: lo libre de cada talla, como la tienda lo muestra
-- ---------------------------------------------------------------------------------------------------------------
create or replace function retail.fn_tienda_libres_web()
returns table (variante_id uuid, ubicacion_id uuid, libre integer)
language sql
stable
set search_path = retail, public
as $$
  -- Una fila por talla y tienda de la web con algo libre, y cuánto, con tope en 4. Son las mismas filas de
  -- `fn_tienda_disponible(<lo publicado>, <las tiendas de la web>)` con su cifra recortada: lo libre es lo físico, menos lo que está en
  -- Cuarentena, menos lo apartado (la cuenta de `fn_existencias_base`); solo tallas activas, y nunca la prenda de prueba.
  -- El tope en 4 no pierde nada: la tienda muestra el nivel de una suma de tallas (por prenda, por color, por tienda o en todas) y el
  -- nivel solo distingue 0, 1, 2, 3 y «4 o más»; la suma de cifras recortadas a 4 cae en el mismo nivel que la suma de las cifras enteras.
  select s.variante_id, s.ubicacion_id,
         least(sum(s.cantidad) - coalesce(sum(s.cantidad) filter (where sb.tipo = 'cuarentena'), 0) - sum(s.cantidad_apartada), 4)::integer
    from retail.stock s
    join retail.variantes v on v.id = s.variante_id and v.activo
    join retail.productos pr on pr.id = v.producto_id and not pr.es_prueba and pr.id <> '11111111-1111-4111-8111-111111111111'
    join retail.vitrina_productos vp on vp.producto_id = v.producto_id and vp.publicado
    left join retail.sububicaciones sb on sb.id = s.sububicacion_id
   -- Las tiendas de la web se preguntan UNA vez (subconsulta): escrita la función a secas, Postgres calcula como si la llamara por cada
   -- fila de `stock` y prefiere ir por el índice de la sede, que con un año de datos lee el doble de bloques (medido: 6.219 contra 3.481).
   where s.ubicacion_id = any ((select retail.fn_tienda_sedes_web())::uuid[])
   group by s.variante_id, s.ubicacion_id
  having sum(s.cantidad) - coalesce(sum(s.cantidad) filter (where sb.tipo = 'cuarentena'), 0) - sum(s.cantidad_apartada) > 0
$$;

comment on function retail.fn_tienda_libres_web() is
  'Tienda online (ADR-0760, 20261223022000): lo libre (con tope en 4) de cada talla activa de cada prenda publicada en cada tienda de la web. Las mismas filas de fn_tienda_disponible para lo publicado, con la cuenta de «libre» de fn_existencias_base. Es lo que mira tienda_huella_stock. Regla interna.';

revoke all on function retail.fn_tienda_libres_web() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 3. La huella de los niveles
-- ---------------------------------------------------------------------------------------------------------------
create or replace function retail.tienda_huella_stock()
returns text
language sql
stable
security definer
set search_path = retail, public
as $$
  -- Suma de un hash de 64 bits por fila (exacta en numeric), como las tablas chicas de la huella estable: si un nivel vuelve a un valor
  -- anterior (se vende y se devuelve la misma prenda), la huella vuelve también, y la copia guardada con ella sigue siendo exacta.
  select md5(concat_ws('|', 's1',
    (select coalesce(sum(hash_record_extended(row(l.variante_id, l.ubicacion_id, l.libre), 0)), 0) || ':' || count(*)
       from retail.fn_tienda_libres_web() l)));
$$;

comment on function retail.tienda_huella_stock() is
  'Tienda online (ADR-0760, 20261223022000): la huella (md5) de los niveles de stock que la tienda muestra: lo libre, con tope en 4, de cada talla activa de cada prenda publicada en cada tienda de la web. No cambia con una venta que no mueve ningún nivel. La tienda la pide junto con tienda_huella_estable y, con las dos, guarda tienda_niveles, los filtros, los looks y la ficha. Solo lee.';

revoke all on function retail.tienda_huella_stock() from public, anon, authenticated;
grant execute on function retail.tienda_huella_stock() to tienda_web;

-- ---------------------------------------------------------------------------------------------------------------
-- 4. La huella de lo estable: todo lo que la tienda muestra y no es un nivel de stock
-- ---------------------------------------------------------------------------------------------------------------
create or replace function retail.tienda_huella_estable()
returns text
language sql
stable
security definer
set search_path = retail, public
as $$
  select md5(concat_ws('|',
    'e1',
    -- 1. El día de Lima: campañas, ofertas, insignias y «Lo nuevo» cambian por fecha, sin escribir nada. Y con el día se rehace
    --    «Más vendidos», que esta huella no sigue a propósito (su puesto sale de las ventas de 30 días).
    retail.fn_hoy_lima()::text,
    -- 2. Catálogo y precios por sede (el contador de 20260923184300, con su disparador por sentencia).
    retail.fn_catalogo_version()::text,
    -- 3. Lo que la tienda saca de `stock` y de `movimientos` y NO es un nivel (los niveles van en `tienda_huella_stock`):
    --    a. La etapa de las prendas publicadas con una orden viva del Taller. `fn_productos_por_etapa` esconde la que todavía no llegó a
    --       una tienda («en producción» o «terminada»). Sus preguntas, letra por letra: ¿tiene stock en una tienda o algún movimiento suyo
    --       tocó una tienda? y, solo si no llegó, ¿tiene stock en el Taller? (si ya llegó es «en tienda», haya o no en el Taller: por eso
    --       una entrada de producción de una prenda que ya se vende no mueve la huella). Son un puñado de prendas: se pregunta por índice.
    (select coalesce(sum(hash_record_extended(row(e.producto_id, e.llego_a_tienda, e.en_taller), 0)), 0)
       from (select c.producto_id, t.llego_a_tienda,
                    case when t.llego_a_tienda then null
                         else exists (select 1 from retail.variantes v
                                        join retail.stock s on s.variante_id = v.id and s.cantidad > 0
                                        join retail.ubicaciones u on u.id = s.ubicacion_id and u.tipo = 'taller'
                                       where v.producto_id = c.producto_id) end as en_taller
               from (select distinct o.producto_id
                       from retail.producciones o
                       join retail.vitrina_productos vq on vq.producto_id = o.producto_id and vq.publicado
                      where o.estado <> 'anulada') c
              cross join lateral (
                select exists (select 1 from retail.variantes v
                                 join retail.stock s on s.variante_id = v.id and s.cantidad > 0
                                 join retail.ubicaciones u on u.id = s.ubicacion_id and u.tipo = 'tienda'
                                where v.producto_id = c.producto_id)
                       or exists (select 1 from retail.variantes v
                                    join retail.movimientos m on m.variante_id = v.id
                                    join retail.ubicaciones u on u.id in (m.ubicacion_id, m.ubicacion_destino_id) and u.tipo = 'tienda'
                                   where v.producto_id = c.producto_id) as llego_a_tienda) t) e)::text,
    --    b. Las prendas cuya PRIMERA llegada a una tienda se ANOTÓ desde ayer (Lima). «Lo nuevo» cuenta los días desde la primera llegada
    --       de la prenda (`fn_tienda_lo_nuevo`, con su misma condición de llegada y de tienda). Se anotó, y no «fue»: lo que se contó sin
    --       conexión entra con la hora en que se contó, hasta 7 días atrás (ADR-0725), y su lote dice cuándo se subió (`subida_en`). La
    --       que llega y ya había llegado antes no cambia nada: por eso una recepción o un traslado de algo que ya estaba en la web no
    --       mueve la huella.
    (select coalesce(sum(hash_record_extended(row(q.producto_id, (q.primera at time zone 'America/Lima')::date), 0)), 0)
       from (select v.producto_id, min(a.created_at) as primera
               from (select m.variante_id, m.ubicacion_id, m.created_at, m.tipo, m.motivo, m.lote_id, m.produccion_id, m.transferencia_recepcion_id
                       from retail.movimientos m
                      where m.created_at >= ((retail.fn_hoy_lima() - 1)::timestamp at time zone 'America/Lima')
                     union all
                     select m.variante_id, m.ubicacion_id, m.created_at, m.tipo, m.motivo, m.lote_id, m.produccion_id, m.transferencia_recepcion_id
                       from retail.lotes l
                       join retail.movimientos m on m.lote_id = l.id
                      where l.subida_en >= ((retail.fn_hoy_lima() - 1)::timestamp at time zone 'America/Lima')
                        and m.created_at < ((retail.fn_hoy_lima() - 1)::timestamp at time zone 'America/Lima')) a
               join retail.ubicaciones u on u.id = a.ubicacion_id and u.tipo = 'tienda'
               join retail.variantes v on v.id = a.variante_id
              where retail.fn_es_llegada(a.tipo, a.motivo, a.lote_id, a.produccion_id, a.transferencia_recepcion_id)
              group by v.producto_id) q
      where not exists (select 1
                          from retail.variantes v2
                          join retail.movimientos m2 on m2.variante_id = v2.id and m2.created_at < q.primera
                          join retail.ubicaciones u2 on u2.id = m2.ubicacion_id and u2.tipo = 'tienda'
                         where v2.producto_id = q.producto_id
                           and retail.fn_es_llegada(m2.tipo, m2.motivo, m2.lote_id, m2.produccion_id, m2.transferencia_recepcion_id)))::text,
    -- 4. Las tablas chicas que la tienda lee y el contador no cubre: suma de un hash de 64 bits por fila (exacta en numeric).
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.vitrina_productos t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.vitrina_largos_tipicos t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.vitrina_looks t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.vitrina_look_piezas t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.foto_recortes t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.familias t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.empresas t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.empresa_sedes t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.etiquetas t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.variante_etiquetas t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.etiqueta_categorias t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.campana_reglas t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.campana_regla_categorias t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.campana_regla_sedes t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.campana_regla_productos t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.campana_regla_cesiones t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.campana_regla_insignias t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.campana_regla_variantes t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.campana_sedes t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.sububicaciones t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.ubicaciones t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.ubicacion_datos_web t)::text,
    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.configuracion_tienda_web t)::text,
    --    De las órdenes del Taller solo cuentan la prenda y el estado (fn_productos_por_etapa): el resto cambia con cada avance.
    (select coalesce(sum(hash_record_extended(row(t.id, t.producto_id, t.estado), 0)), 0) from retail.producciones t)::text,
    -- 5. Las funciones que arman las lecturas: una migración que cambia una regla (el precio, «hay») rearma todo. La lista es la de
    --    las funciones que esas lecturas llaman; la prueba la recorre y falla si falta una.
    (select coalesce(sum(p.xmin::text::bigint), 0) || ':' || count(*)
       from pg_catalog.pg_proc p
      where p.pronamespace = 'retail'::regnamespace
        and p.proname = any (array[
          'tienda_catalogo', 'tienda_filtros', 'tienda_probador', 'tienda_looks', 'tienda_look', 'tienda_ficha', 'tienda_sedes',
          'tienda_niveles', 'tienda_huella_estable', 'tienda_huella_stock',
          'fn_tienda_sedes_web', 'fn_tienda_umbral', 'fn_tienda_sede_elegida', 'fn_tienda_nivel', 'fn_tienda_disponible',
          'fn_tienda_precios', 'fn_tienda_precio_talla', 'fn_tienda_lo_nuevo', 'fn_tienda_mas_vendidos', 'fn_tienda_insignias_de',
          'fn_tienda_insignias', 'fn_tienda_empresa_se_ve', 'fn_tienda_looks_json', 'fn_vitrina_look_se_ve', 'fn_actividad_peso_talla',
          'fn_tienda_ofrecidas', 'fn_tienda_libres_web',
          'fn_precios_en_sedes', 'fn_campanas_en_sede', 'fn_campana_rige_en_sede', 'fn_regla_rige_en', 'fn_descuento_campana',
          'fn_regla_alcanza_variante', 'fn_oferta_alcanza_variante', 'fn_oferta_alcanza_variante_con_insignias', 'fn_insignia_viva',
          'fn_variantes_de_regla', 'fn_variantes_de_oferta_con_insignias',
          'fn_regla_con_variantes', 'fn_regla_solo_variantes', 'fn_variantes_sueltas_de_regla',
          'fn_existencias_base', 'fn_productos_por_etapa', 'fn_producto_etapa', 'fn_vitrina_publicable', 'fn_vitrina_por_que_no',
          'fn_empresas_de_sede', 'fn_categoria_entra_a_motores', 'fn_categoria_admite_precio_cero', 'fn_es_llegada',
          'fn_campana_alcanza_empresa', 'fn_empresa_casa_id',
          'fn_sede_web_falta', 'fn_hoy_lima', 'fn_catalogo_version']::name[]))
  ));
$$;

comment on function retail.tienda_huella_estable() is
  'Tienda online (ADR-0760, 20261223022000): la huella (md5) de todo lo que la tienda muestra y NO es un nivel de stock: el día de Lima, el contador del catálogo y los precios, la etapa de las prendas con orden del Taller, las prendas que llegan por primera vez a una tienda («Lo nuevo»), las tablas chicas que las lecturas leen (también los looks) y las funciones que las arman. Una venta no la cambia. La tienda guarda bajo ella el catálogo y el probador; el stock lo pone tienda_niveles. Excepción a propósito: «Más vendidos» (se rehace con el día). Solo lee.';

revoke all on function retail.tienda_huella_estable() from public, anon, authenticated;
grant execute on function retail.tienda_huella_estable() to tienda_web;

-- ---------------------------------------------------------------------------------------------------------------
-- 5. La hojita: los niveles de cada prenda y de cada color, para poner al día el catálogo y el probador guardados
-- ---------------------------------------------------------------------------------------------------------------
create or replace function retail.tienda_niveles(p_sede uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public
as $$
declare
  v_sedes uuid[] := retail.fn_tienda_sedes_web();
  v_umbral integer := retail.fn_tienda_umbral();
  v_sede uuid;
  v_ids uuid[];
begin
  v_sede := retail.fn_tienda_sede_elegida(p_sede, v_sedes);
  -- Todo lo publicado: es más de lo que el catálogo muestra (él quita lo que no es vendible o no llegó a una tienda), y no importa. La
  -- tienda busca aquí solo las prendas que el catálogo trae; las reglas de qué se ve siguen viviendo en `tienda_catalogo`.
  v_ids := array(select vp.producto_id from retail.vitrina_productos vp where vp.publicado);

  return (
    -- Las tallas que se ofrecen en la tienda elegida (las mismas de `fn_tienda_precios`, sin resolver campañas) y lo libre de cada una
    -- en cada tienda de la web, con LA regla de «hay» (`fn_tienda_disponible`): lo mismo que suman el catálogo y el probador.
    with ofrecidas as materialized (
      select o.variante_id, o.producto_id, o.color_codigo from retail.fn_tienda_ofrecidas(v_ids, v_sede) o
    ),
    libre as materialized (
      select o.producto_id, o.color_codigo, d.ubicacion_id, sum(d.disponible)::integer as n
        from retail.fn_tienda_disponible(v_ids, v_sedes) d
        join ofrecidas o on o.variante_id = d.variante_id
       group by o.producto_id, o.color_codigo, d.ubicacion_id
    ),
    -- Por prenda (todas sus tallas ofrecidas, también las que no tienen color): lo que muestra `tienda_catalogo`.
    de_prenda as materialized (
      select l.producto_id, l.ubicacion_id, sum(l.n)::integer as n from libre l group by l.producto_id, l.ubicacion_id
    ),
    prenda_total as materialized (
      select d.producto_id, sum(d.n)::integer as n from de_prenda d group by d.producto_id
    ),
    -- Por color (sus tallas ofrecidas con color): lo que muestra `tienda_probador`.
    de_color as materialized (
      select l.producto_id, l.color_codigo, l.ubicacion_id, l.n from libre l where l.color_codigo is not null
    ),
    color_total as materialized (
      select d.producto_id, d.color_codigo, sum(d.n)::integer as n from de_color d group by d.producto_id, d.color_codigo
    ),
    -- El nivel («0», la cifra o «hay») de cada cantidad que aparece, preguntado UNA vez por cantidad a la regla `fn_tienda_nivel` (como
    -- hace `tienda_catalogo`).
    niveles as materialized (
      select c.n, retail.fn_tienda_nivel(c.n, v_umbral) as nivel
        from (select 0 as n
              union select d.n from de_prenda d
              union select t.n from prenda_total t
              union select d.n from de_color d
              union select t.n from color_total t) c
    ),
    -- Cada lista es [todas, tienda 1, tienda 2…], en el orden de `sedes`; cada cifra, ya como nivel. Las tiendas donde no hay, en 0.
    lista_prenda as (
      select t.producto_id,
             jsonb_build_array(nt.nivel) || coalesce(jsonb_agg(nv.nivel order by s.n) filter (where s.id is not null), '[]'::jsonb) as niveles
        from prenda_total t
        join niveles nt on nt.n = t.n
        left join unnest(v_sedes) with ordinality as s (id, n) on true
        left join de_prenda d on d.producto_id = t.producto_id and d.ubicacion_id = s.id
        left join niveles nv on nv.n = coalesce(d.n, 0)
       group by t.producto_id, nt.nivel
    ),
    lista_color as (
      select x.producto_id, jsonb_object_agg(x.color_codigo, x.niveles) as colores
        from (select t.producto_id, t.color_codigo,
                     jsonb_build_array(nt.nivel) || coalesce(jsonb_agg(nv.nivel order by s.n) filter (where s.id is not null), '[]'::jsonb) as niveles
                from color_total t
                join niveles nt on nt.n = t.n
                left join unnest(v_sedes) with ordinality as s (id, n) on true
                left join de_color d on d.producto_id = t.producto_id and d.color_codigo = t.color_codigo and d.ubicacion_id = s.id
                left join niveles nv on nv.n = coalesce(d.n, 0)
               group by t.producto_id, t.color_codigo, nt.nivel) x
       group by x.producto_id
    )
    select jsonb_build_object(
      'sede', v_sede,
      'sedes', to_jsonb(v_sedes),
      'prendas', coalesce((
        select jsonb_object_agg(p.producto_id::text, jsonb_build_object('n', p.niveles, 'c', coalesce(c.colores, '{}'::jsonb)))
          from lista_prenda p
          left join lista_color c on c.producto_id = p.producto_id), '{}'::jsonb))
  );
end;
$$;

comment on function retail.tienda_niveles(uuid) is
  'Tienda online (ADR-0760, 20261223022000): los niveles de stock de lo publicado, para poner al día el catálogo y el probador guardados sin rearmarlos. {sede, sedes: [ids], prendas: {"<id>": {n: [todas, tienda 1, …], c: {"<color>": [todas, tienda 1, …]}}}}; cada cifra es un nivel (0 a 3 o "hay"); una prenda o un color que no aparece no tiene nada libre. Con las mismas reglas que tienda_catalogo y tienda_probador. Solo la llama tienda_web.';

revoke all on function retail.tienda_niveles(uuid) from public, anon, authenticated;
grant execute on function retail.tienda_niveles(uuid) to tienda_web;
