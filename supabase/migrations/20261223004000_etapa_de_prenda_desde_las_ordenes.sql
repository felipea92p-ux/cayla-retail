-- ============================================================================
-- 20261223004000 — La etapa de una prenda del Taller se busca prenda por prenda, no armando listas de toda la red (ADR-0756, primera de dos)
--
-- EL PROBLEMA PRIMERO (medido en producción el 2026-12-22, informe `docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`, H2).
-- `fn_productos_por_etapa` dice en qué etapa está cada prenda con orden de producción (ADR-0614). Ese día había 7. Para responder leía
-- 162.024 bloques en 223 ms: armaba la lista de TODAS las variantes con stock en una tienda y la de TODOS los movimientos que tocan una
-- tienda (23.636), y cada lista dos veces, porque la consulta preguntaba lo mismo en el `select` y otra vez en el `where`.
-- La llaman `fn_productos_filtro` (Catálogo ▸ Productos: 566 entradas al día, dos veces por entrada), `fn_productos_aun_no_en_tienda`
-- (Vender, Apartados, Cambios, Buscar y Existencias: 607 ms de media) y `tienda_catalogo`.
--
-- POR QUÉ PASABA. Postgres creía que había 189 prendas con orden (medido). La explicación más probable, deducida de ese 189 y sin haber
-- leído el catálogo de producción: `producciones` tiene tan pocas filas que nunca le tomó estadísticas, y a una tabla así le supone 10
-- páginas. Con 189 por delante, y con tablas del tamaño de las de hoy, calcula que le sale más barato copiar las listas enteras a
-- memoria (un SubPlan con hash) que buscar prenda por prenda. Con 7 es al revés, cientos de veces.
--
-- ANALOGÍA CAYLA. Para saber si 7 prendas del Taller ya llegaron a una tienda, la encargada copiaba en un cuaderno el stock de todas las
-- tiendas y en otro todos los movimientos del año, y recién después buscaba sus 7 prendas. Y lo hacía dos veces. Ahora toma cada prenda,
-- abre su kardex y lee hasta el primer renglón que diga «tienda».
--
-- QUÉ CAMBIA. Solo el camino: la misma regla, escrita desde las prendas con orden hacia afuera.
--   · Cada pregunta («¿tiene stock en el Taller?», «¿en una tienda?», «¿pasó alguna vez por una tienda?») es una búsqueda por prenda que
--     corta en la primera coincidencia (`left join lateral … limit 1`). Postgres ya no tiene una lista entera que armar: el costo es el
--     de las prendas con orden, crea lo que crea sobre cuántas son.
--   · Las dos lecturas son `materialized`: cada pregunta se hace una vez, no una en el `select` y otra en el `where`.
--   · «¿Pasó alguna vez por una tienda?» solo importa si hoy no tiene stock en ninguna (`on a.llego is null`).
--   El filtro `p_ids`, la firma, PL/pgSQL (lo exige `20261106014000`: en SQL se volvía a planear en cada llamada de la tienda web), el
--   `security definer`, el `search_path` y los permisos quedan como estaban.
--
-- MEDIDO.
--   Producción (2026-12-22, solo lectura, la consulta nueva junto a la de hoy): 223 ms y 162.024 bloques → 2,5 ms y 740 bloques, las
--     mismas 7 filas.
--   Copia local con un año de volumen (24 mil variantes, 144 mil filas de stock, 407 mil movimientos) y 23 prendas con orden en todas las
--     etapas: 817 bloques y ~2 ms. Allí la de antes tampoco era lenta (809 bloques): con tablas 15 veces más grandes Postgres ya prefería
--     buscar prenda por prenda. La lentitud era de producción, de sus tamaños de hoy; la consulta nueva no depende de esa cuenta.
--     El plan que producción elegía, escrito a propósito en esa copia (la lista entera de lo que pasó por una tienda) y con la escena
--     de la prueba (19 prendas con orden): 41.341 bloques y 443 ms, contra 668 bloques y 1,5 ms de la función, con las mismas filas.
--
-- IDÉNTICO. `pnpm pruebas:productos-por-etapa-rapida` compara, por md5 de la salida ordenada, esta función contra la de antes (el cuerpo
-- de `20261106014000`, recreado con otro nombre dentro de la transacción) en 19 prendas armadas para cubrir cada rama: en producción,
-- terminada, en tienda; solo órdenes anuladas; una anulada y una abierta; abierta con stock solo en el Taller o solo en una tienda;
-- sin stock hoy y con un movimiento que pasó por una tienda como origen o como destino; stock en cero; sin variantes; stock solo en un
-- almacén; cerrada sin nada. Y con cada forma de `p_ids`: nulo, vacío, uno, varios, uno sin orden, uno que no existe, con un nulo
-- adentro y repetidos. Con sus controles: una regla cambiada a propósito da otro md5, y una versión que arma la lista entera lee de más.
--
-- DECIDÍ: reescribir la consulta (opción A del informe). No cambia el esquema ni lo que responde, y se puede volver atrás pegando un archivo.
-- DESCARTÉ: guardar el hecho en `productos.llego_a_tienda_en` con un disparador en `movimientos` (opción B): columna, disparador y una
--   carga del pasado para una pregunta que ahora cuesta 2 ms; y la etapa dejaría de derivarse (principio 4, ADR-0614).
--   Subir el detalle de estadísticas de `producciones` o analizarla a mano (opción C): arregla el día de hoy y vuelve a fallar cuando
--   cambie la proporción entre órdenes y movimientos.
--   Mover `a.llego is null` adentro de la tercera búsqueda para que ni siquiera se abra: ahorra unos bloques por prenda que ya está en
--   una tienda, pero ya no sería el texto que se midió en producción.
-- SE ROMPE SI: alguien vuelve a escribir las preguntas como `exists (…)` sueltos en el `select` y el `where` (vuelve la lentitud, no un
--   error): lo frena la prueba, que cuenta cuántas filas de `movimientos` y de `stock` lee. O si la regla de ADR-0614 cambia aquí y no
--   en la prueba: da otro md5.
--
-- CANDADO (ADR-0622). Corre primero: el cuerpo vivo tiene que ser el de main (`20261106014000`) o el de este archivo; si es otro, aborta
-- sin tocar nada y dice cuál encontró.
--
-- CÓMO SE PEGA EN PRODUCCIÓN (esperar el OK de Felipe). Este archivo tal cual, de una vez. Un solo `create or replace function`: sin
-- tablas, políticas ni disparadores (ADR-0195). `lock_timeout` 3 s. Se puede pegar dos veces. No depende de la web ni de otra migración
-- pendiente: la web de hoy la usa sin enterarse. La tienda web rearma su catálogo una vez: su huella (`tienda_catalogo_version`,
-- `20261113202000`) cambia cuando cambia una de las funciones que arman lo que muestra, y esta es una.
-- PARA VOLVER ATRÁS: pegar la función `fn_productos_por_etapa` de `20261106014000_etapa_de_prenda_sin_replanear.sql`.
-- CAÍDA EXTERNA. Nada llama a la red.
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- ============================== CANDADO (corre primero) ==============================
do $candado$
declare
  c_firma constant text := 'retail.fn_productos_por_etapa(uuid[])';
  c_md5_main constant text := 'a017906bb2196e1cd27681acc9bb47cd';
  c_md5_nuevo constant text := '6abd001770baeebc3e65c459f9adf8e2';
  v_md5 text;
begin
  v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(c_firma));
  if v_md5 is null then
    raise exception 'Falta %: pega antes 20261106004000 y 20261106014000 (ADR-0614).', c_firma;
  end if;
  if v_md5 not in (c_md5_main, c_md5_nuevo) then
    raise exception '% tiene otro cuerpo en esta base (md5 %): no es el de main ni el de este archivo. Mira qué cambió antes de pegar.', c_firma, v_md5;
  end if;
end
$candado$;

create or replace function retail.fn_productos_por_etapa(p_ids uuid[] default null)
returns table (producto_id uuid, etapa text)
language plpgsql
stable
security definer
set search_path = retail, public
as $$
#variable_conflict use_column
begin
  -- ADR-0756: de las prendas con orden hacia afuera. Cada pregunta corta en la primera coincidencia y se hace una sola vez.
  return query
  with con_orden as materialized (
    -- Una orden anulada no cuenta: nunca hubo prenda.
    select o.producto_id, bool_or(o.estado = 'en_proceso') as abierta
    from retail.producciones o
    where o.estado <> 'anulada'
      and (p_ids is null or o.producto_id = any (p_ids))
    group by o.producto_id
  ),
  leida as materialized (
    select c.producto_id, c.abierta, t.en_taller, coalesce(a.llego, b.llego, false) as llego_a_tienda
    from con_orden c
    left join lateral (
      select true as en_taller
      from retail.variantes v
      join retail.stock s on s.variante_id = v.id and s.cantidad > 0
      join retail.ubicaciones u on u.id = s.ubicacion_id and u.tipo = 'taller'
      where v.producto_id = c.producto_id
      limit 1
    ) t on true
    left join lateral (
      select true as llego
      from retail.variantes v
      join retail.stock s on s.variante_id = v.id and s.cantidad > 0
      join retail.ubicaciones u on u.id = s.ubicacion_id and u.tipo = 'tienda'
      where v.producto_id = c.producto_id
      limit 1
    ) a on true
    -- «Alguna vez lo hubo» (ADR-0614): solo se mira si hoy no hay stock en ninguna tienda.
    left join lateral (
      select true as llego
      from retail.variantes v
      join retail.movimientos m on m.variante_id = v.id
      join retail.ubicaciones u on u.id in (m.ubicacion_id, m.ubicacion_destino_id) and u.tipo = 'tienda'
      where v.producto_id = c.producto_id
      limit 1
    ) b on a.llego is null
  )
  select l.producto_id,
         case when l.llego_a_tienda then 'en_tienda'
              when coalesce(l.en_taller, false) then 'terminada'
              else 'en_produccion' end
  from leida l
  where l.llego_a_tienda or coalesce(l.en_taller, false) or l.abierta;
end
$$;

-- Los permisos de siempre (`20261106004000`): es una regla, nadie de afuera la llama.
revoke all on function retail.fn_productos_por_etapa(uuid[]) from public, anon, authenticated;

reset lock_timeout;

-- ¿SE PEGÓ ENTERO? Esta es la ÚLTIMA instrucción del archivo. Si no ves «QUEDÓ BIEN», el texto se pegó cortado: es seguro volver a pegarlo completo.
select '20261223004000 · la etapa de una prenda, prenda por prenda' as parte,
       case when (select md5(p.prosrc) from pg_proc p where p.oid = 'retail.fn_productos_por_etapa(uuid[])'::regprocedure) = '6abd001770baeebc3e65c459f9adf8e2'
             and (select l.lanname from pg_proc p join pg_language l on l.oid = p.prolang where p.oid = 'retail.fn_productos_por_etapa(uuid[])'::regprocedure) = 'plpgsql'
             and not has_function_privilege('authenticated', 'retail.fn_productos_por_etapa(uuid[])', 'execute')
             and not has_function_privilege('anon', 'retail.fn_productos_por_etapa(uuid[])', 'execute')
            then 'QUEDÓ BIEN' else 'REVISAR: fn_productos_por_etapa no quedó con el cuerpo de este archivo o cambiaron sus permisos' end as resultado;
