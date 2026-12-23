-- ============================================================================
-- 20261223021000_tienda_hay_probador.sql — CAYLA V2 · Tienda online: la cabecera pregunta «¿hay probador?» sin bajar el probador (ADR-0760)
--
-- EL PROBLEMA PRIMERO. La cabecera de toda página de la tienda muestra «Arma el tuyo» solo si hay algo que probar entre las prendas que se
-- ven. Para saberlo pedía `retail.tienda_probador(null)` entero: medido en producción el 2026-12-22, 187 veces al día, 692 ms y 520 KB cada
-- una, para contestar un sí o un no. De esa lectura la cabecera usa dos datos por prenda: su id y los códigos de sus colores. El precio de
-- cada color con su campaña, el stock por tienda, los recortes y lo que midió la IA (casi todo el peso y casi todo el tiempo) no los mira.
--
-- ANALOGÍA CAYLA. Para saber si conviene poner el cartel «Probador abierto» en la puerta, alguien bajaba al almacén, se probaba toda la
-- colección y la pesaba. Basta con la lista de qué prendas tienen su maniquí listo y en qué colores.
--
-- QUÉ HACE.
--   1. `retail.fn_tienda_ofrecidas(productos[], sede)` (nueva, regla interna): las tallas que la tienda OFRECE de esas prendas en esa tienda
--      (activas y con precio de lista mayor que cero; con «Todas», en alguna tienda de la web). Es la primera mitad de
--      `fn_tienda_precio_talla` —el precio de lista por tienda, con `fn_precios_en_sedes`— sin la segunda, que resuelve las campañas: qué
--      talla se ofrece no depende de la campaña, y resolverlas es lo caro (medido en la copia con volumen: 1,8 s de 2,8 s). Y con lo
--      barato primero: la talla con precio en su ficha se ofrece en toda tienda; solo la que está en S/ 0 se le pregunta a la regla.
--   2. `retail.tienda_hay_probador()` (nueva, puerta de la tienda): `{"prendas": {"<id>": ["BEI", "NEG"], …}}`, las prendas que
--      `tienda_probador(null)` devuelve y, de cada una, los códigos de sus colores. Con eso y el catálogo que la página ya leyó, la
--      cabecera decide igual que antes (`hayParaProbar`, apps/tienda/lib/probador.ts).
--
-- DECIDÍ: devolver la lista (id y colores) y no un `boolean` por tienda. El sí o no depende de qué prendas se ven en la página (el catálogo
--   de la tienda elegida, filtrado o no por lo que hay ahí) y de la zona de cada categoría en el probador, que es una regla de TypeScript
--   compartida con el ERP (`zonaDelProbador`, packages/shared). Un boolean obligaba a copiar en SQL esa regla y la del catálogo; con la
--   lista, la tienda sigue usando sus mismas reglas y la respuesta no puede decir otra cosa que la de antes.
--   Elegir las prendas con las mismas condiciones que `tienda_probador` (publicada, con largo, con un recorte listo de una foto del
--   almacén público, de una empresa que se ve, y vendible según `fn_vitrina_publicable`), con lo barato primero como ya hace
--   `tienda_catalogo`: la pasada solo dice «sí» cuando la regla dice «sí» con seguridad, y lo que no tiene claro lo decide la regla.
-- DESCARTÉ: (a) llamar a `fn_tienda_precios` para saber qué colores se ofrecen: es exacto por construcción, pero resuelve las campañas de
--   todas las prendas del probador para tirar el resultado. (b) Guardar la lista en una tabla: dato derivado que se queda viejo (principio 4;
--   es el DESCARTÉ de 20261031161000). (c) Que la cabecera use la copia del probador de la página: después de cada cambio, la primera
--   visita de cualquier página rearmaría el probador entero; fue la avalancha del 2026-11-07.
-- SE ROMPE SI: cambia qué prendas entran al probador (`tienda_probador`) o qué talla se ofrece (`fn_tienda_precio_talla`) y aquí no. Lo
--   vigila `node scripts/pruebas/tienda_hay_probador.mjs`: compara esta lista con la que sale de `tienda_probador(null)` y las tallas de
--   `fn_tienda_ofrecidas` con las de `fn_tienda_precios`, caso por caso, y falla si difieren.
--
-- QUÉ NO CAMBIA. `tienda_probador` no se toca: la página del probador y «Pruébatelo» la siguen pidiendo. La web que hoy está en producción
-- no llama a ninguna de las dos funciones nuevas: sigue igual con esta migración pegada.
--
-- CÓMO SE PEGA (en producción, solo con el OK de Felipe). UNA sola parte, re-ejecutable: dos `create or replace function`, sus `comment`,
-- `revoke` y `grant`. Sin `alter` ni políticas (no toma las tablas de auth ni de storage). Va ANTES de publicar la tienda: la tienda nueva,
-- sin esta función, no muestra «Arma el tuyo» en la cabecera (el probador sigue abriendo por su dirección).
-- VERIFICACIÓN: `select jsonb_object_length(retail.tienda_hay_probador() -> 'prendas'), jsonb_array_length(retail.tienda_probador(null) -> 'prendas');`
--   devuelve dos números iguales.
-- CAMINO DE VUELTA: `drop function retail.tienda_hay_probador(); drop function retail.fn_tienda_ofrecidas(uuid[], uuid);` (con la tienda
--   de antes publicada; la nueva deja de mostrar «Arma el tuyo» hasta volver a pegarla).
-- ============================================================================
set lock_timeout = '3s';

do $$
begin
  if to_regprocedure('retail.tienda_probador(uuid)') is null
     or to_regprocedure('retail.fn_tienda_sedes_web()') is null
     or to_regprocedure('retail.fn_tienda_sede_elegida(uuid, uuid[])') is null
     or to_regprocedure('retail.fn_precios_en_sedes(uuid[], uuid[])') is null
     or to_regprocedure('retail.fn_empresas_de_sede(uuid)') is null
     or to_regprocedure('retail.fn_vitrina_publicable(uuid)') is null
     or to_regprocedure('retail.fn_categoria_entra_a_motores(uuid)') is null then
    raise exception 'Faltan piezas de la tienda (tienda_probador, fn_precios_en_sedes, fn_vitrina_publicable…): pega antes las migraciones de la tienda de main.';
  end if;
end
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Las tallas que la tienda ofrece, sin resolver campañas
-- ---------------------------------------------------------------------------------------------------------------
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
  'Tienda online (ADR-0760, 20261223021000): las tallas que la tienda ofrece de esas prendas en esa tienda (activas y con precio de lista > 0; con «Todas», en alguna tienda de la web), sin resolver campañas. Es la primera mitad de fn_tienda_precio_talla: da las mismas tallas que fn_tienda_precios. Regla interna: solo la llaman funciones security definer.';

revoke all on function retail.fn_tienda_ofrecidas(uuid[], uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Lo que la cabecera necesita del probador: qué prendas tienen algo que probar y en qué colores
-- ---------------------------------------------------------------------------------------------------------------
create or replace function retail.tienda_hay_probador()
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public
as $$
declare
  v_empresas uuid[];
  v_sin_motores uuid[];
  v_ids uuid[];
begin
  -- Con «Todas», como la lectura del probador que usaba la cabecera (`tienda_probador(null)`).
  v_empresas := array(select e.id from retail.fn_empresas_de_sede(null) as e);
  -- Las categorías que NO entran a los motores (bolsas, cajas, empaque), preguntadas una vez por categoría (como `tienda_catalogo`).
  v_sin_motores := array(select c.id from retail.categorias c where not retail.fn_categoria_entra_a_motores(c.id));

  -- Las prendas del probador: las mismas condiciones que `tienda_probador` (publicada, con largo, con al menos un recorte listo de una
  -- foto del almacén público, de una empresa que se ve y vendible). La pasada barata solo dice «sí» cuando `fn_vitrina_publicable` dice
  -- «sí» con seguridad (cada condición niega un «no» de `fn_vitrina_por_que_no`; sin una orden viva del Taller no hay etapa que la
  -- esconda); lo que no deja en claro lo decide la regla.
  v_ids := array(
    -- Lo barato primero: publicada, con largo y de una empresa que se ve.
    with con_largo as materialized (
      select vp.producto_id
        from retail.vitrina_productos vp
        join retail.productos p on p.id = vp.producto_id
        left join retail.vitrina_largos_tipicos lt on lt.categoria_id = p.categoria_id
       where vp.publicado
         and coalesce(vp.largo_cm, lt.largo_cm) is not null
         and p.empresa_id = any (v_empresas)
    ),
    -- Con un recorte listo de una foto del almacén público: las mismas dos condiciones de `tienda_probador`, letra por letra. `offset 0`
    -- hace que Postgres las mire prenda por prenda y pare en la primera foto con recorte, en vez de pasar las dos expresiones regulares
    -- por TODAS las fotos de la Vitrina (medido en la copia con volumen: ~230 ms para 2.856 fotos; así, dos por prenda con recorte).
    candidatas as materialized (
      select c.producto_id
        from con_largo c
       where exists (
               select 1
                 from retail.producto_fotos pf
                 join retail.foto_recortes r
                   on r.foto = substring(split_part(pf.url, '?', 1) from '/storage/v1/object/public/retail-productos-fotos/(.+)$')
                where pf.producto_id = c.producto_id
                  and pf.url ~ '^https?://[^/?#]+/storage/v1/object/public/retail-productos-fotos/'
                  and r.estado = 'listo'
               offset 0)
    )
    select c.producto_id
      from candidatas c
      join retail.productos pe on pe.id = c.producto_id
     where (pe.estado = 'activo' and pe.estado_alta is distinct from 'rechazado' and pe.es_prueba is not true
            and pe.id <> '11111111-1111-4111-8111-111111111111'
            and coalesce(pe.categoria_id <> all (v_sin_motores), true)
            and not exists (select 1 from retail.producciones o where o.producto_id = pe.id and o.estado <> 'anulada')
            and exists (select 1 from retail.variantes va where va.producto_id = pe.id and va.activo and va.precio > 0))
        or retail.fn_vitrina_publicable(c.producto_id));

  -- De cada una, los colores que se ofrecen con «Todas» (los mismos que trae `tienda_probador(null)`: sus tallas ofrecidas con color).
  -- Una prenda sin ningún color ofrecido no sale, como allá.
  return jsonb_build_object('prendas', coalesce((
    select jsonb_object_agg(x.producto_id::text, x.colores)
      from (select o.producto_id, jsonb_agg(distinct o.color_codigo) as colores
              from retail.fn_tienda_ofrecidas(v_ids, null) o
             where o.color_codigo is not null
             group by o.producto_id) x), '{}'::jsonb));
end;
$$;

comment on function retail.tienda_hay_probador() is
  'Tienda online (ADR-0760, 20261223021000): lo que la cabecera necesita para mostrar «Arma el tuyo». {"prendas": {"<id>": ["<color>", …]}}: las prendas que devuelve tienda_probador(null) y los códigos de sus colores, sin precios, stock ni recortes. Solo lee. Solo la llama tienda_web.';

revoke all on function retail.tienda_hay_probador() from public, anon, authenticated;
grant execute on function retail.tienda_hay_probador() to tienda_web;
