-- ============================================================================
-- 20261223030000 — Las dos lecturas que ya se cortan a los 8 s: el historial de la prenda y la frescura del piso (ADR-0762)
--
-- EL PROBLEMA PRIMERO. En producción (`pg_stat_statements`, 40 días hasta el 2026-12-22; informe
-- `docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`, hallazgo H9):
--   fn_historial_prenda   3,7 s de media, 7,8 s la peor, 33 mil bloques por llamada · se cortó 2 veces en las últimas 24 h
--   fn_frescura_sede      1,9 s de media, 7,6 s la peor, 169 mil bloques por llamada · se cortó 1 vez
-- Las dos crecen con la historia de TODA la base, no con lo que se pide (una prenda; una tienda).
--
-- 1. `fn_historial_prenda(prenda)`. Para devolver las ~30 filas de UNA prenda recorría el ledger ENTERO
--    (`historial_producto_cambios`), lo cruzaba con todas las variantes y recién al final se quedaba con la prenda. Y por cada
--    fila de costo de todo el ledger —de cualquier prenda— preguntaba `fn_puede_ver_dinero_de_compras()`, que por dentro volvía a
--    planificar `fn_es_lider()` (y, si no es líder, `fn_capacidad_por_modulos`) en CADA llamada. Por eso 3,7 s con solo 33 mil
--    bloques: el tiempo no está en leer, está en hacer la misma pregunta miles de veces.
--    AHORA va de la prenda hacia el ledger por su índice (entidad, entidad_id): primero las filas del modelo, después las de cada
--    una de sus tallas. Y el permiso se pregunta UNA vez (un CTE que las dos ramas leen).
--
-- 2. `fn_frescura_sede(tienda, días)`. Su última consulta —la lista de prendas— hacía, por cada modelo+color y por cada talla de la
--    lista, su propia búsqueda en `movimientos`:
--      · la primera exhibición: los movimientos de TODAS las sedes de cada talla del modelo, y por cada entrada al piso una
--        subconsulta («¿se apartó en ese mismo instante?») que Postgres resolvía cruzando el índice de la hora exacta. En una carga
--        guardada en una sola transacción, miles de filas tienen la misma hora y cada búsqueda recorría la carga entera;
--      · la llegada a CAYLA: otra vez todos los movimientos de cada talla, modelo por modelo;
--      · el stock de hoy y la última llegada a la tienda: una búsqueda por talla cada uno;
--      · y el catálogo entero de temporadas, dos veces (el planificador duplicaba la subconsulta).
--    AHORA la historia de la tienda se lee UNA vez (`historia`) y de ahí salen lo apartado al instante, la primera exhibición y la
--    última llegada; las llegadas a CAYLA se leen en una pasada (`llegada_cayla_talla`) y el stock de la tienda en otra (`stock_de`).
--    Lo que entra al piso y lo que se aparta en un mismo instante se apila y se agrupa por prenda y hora: no se cruza (ver `exhibida`).
--    Las reglas son las mismas, escritas una vez: las tres de la primera exhibición (ADR-0208, revisión 9), la llegada a CAYLA
--    (decisiones de Felipe del 2026-09-27) y lo libre de hoy (R7-1). No se toca ni la puerta, ni la lista de prendas (`v_ids`, que
--    sigue preguntando la familia apagada de ADR-0377), ni lo apartado, ni las bajadas, ni el libro.
--
-- LO QUE NO CAMBIA. Para quien tiene acceso a Retail, ni una fila ni una columna de las dos respuestas, ni quién ve el costo; tampoco las
-- firmas, los permisos ni los ajustes (`plan_cache_mode = force_custom_plan` sigue en la frescura). La web no cambia.
--
-- LO QUE SÍ CAMBIA, A PROPÓSITO (Felipe, 2026-12-23): `fn_historial_prenda` pide la misma puerta que la ficha de la prenda
-- (`productos_select`: `fn_tiene_acceso_retail()`). Quien no ve el producto tampoco ve su historia: no recibe ninguna fila.
--
-- MEDIDO el 2026-12-23 (main de ese día con la identidad de ADR-0755 ya puesta y el año sintético de `scripts/carga/01_volumen.sql`:
-- 6 tiendas, 24 mil tallas por tienda, 407 mil movimientos; al historial, que el volumen no ejercita, se le sumó dentro de la
-- transacción un año de ledger: 93 mil filas, 36 mil de costo). Antes → después, medianas de dos rondas intercaladas; las de después, de
-- ocho llamadas seguidas en una conexión. Los bloques no dependen de la carga de la máquina; los milisegundos sí:
--   fn_historial_prenda, líder                 1.420 ms y 110 mil bloques → 3 ms y 234 bloques
--   fn_historial_prenda, integrante            7.020 ms y 438 mil bloques → 2 ms y 266 bloques
--   …con la puerta, medida aparte con 96 mil filas de ledger: 3,0 ms con ella y sin ella
--   fn_frescura_sede(tienda, 120 días)        38.560 ms y 6,0 millones de bloques → 950 ms y 141 mil bloques
--   …en una tienda con lo que el volumen no trae (4 mil apartados y 4,8 mil subidas al piso)
--                                             24.420 ms y 4,3 millones de bloques → 1.310 ms y 219 mil bloques
-- Sin ADR-0755 (como está producción mientras no se pegue 20261223002000) el historial de antes costaba 8.324 ms como líder y 45.151 ms
-- como integrante (medido el 2026-12-22): cada pregunta del permiso volvía a planificarse. ADR-0755 abarata la pregunta; esta la hace una vez.
--
-- IDÉNTICO. `node scripts/pruebas/analisis_bajo_el_tope.mjs` compara, dentro de una transacción, las funciones de antes con las
-- de ahora (md5 de la salida ordenada), como líder, como integrante con los módulos y sin ellos, y sin sesión (el historial, desde una
-- terminal, y sin acceso a Retail exige cero filas), con una escena que ejercita cada regla y con su control: con la regla rota a
-- propósito, la salida CAMBIA. Y en una copia con volumen enriquecida con lo
-- que el volumen no trae (apartados, bajadas, lotes, producción, traslados al piso), las seis tiendas dan el mismo md5 (ADR-0762).
--
-- CANDADO. Corre primero: el md5 del cuerpo vivo de cada función tiene que ser el de main o el de este archivo; si no, aborta
-- diciendo cuál. `fn_historial_prenda` está en producción con el mismo cuerpo SIN comentarios (comprobado el 2026-12-22): su
-- candado acepta también ese md5, el de la primera versión de este archivo (sin la puerta; solo llegó a bases locales) y el que deja la
-- vuelta atrás. Los dos reemplazos de la frescura son anclados: si su texto no está exactamente una vez, aborta.
--
-- CÓMO SE PEGA EN PRODUCCIÓN — UNA SOLA EJECUCIÓN. Dos `create or replace` (uno directo y otro por los reemplazos): sin tablas, sin
-- políticas, sin disparadores; no toma ninguna tabla de la tienda. El archivo entero, con sus comentarios: los reemplazos y el candado
-- miran el texto exacto. Idempotente: se puede pegar dos veces. Termina con «QUEDÓ BIEN». Se pega ANTES o DESPUÉS de publicar la web:
-- la web no cambia. No depende de 20261223031000 ni de 20261223002000.
-- PARA VOLVER ATRÁS: `node scripts/pruebas/analisis_bajo_el_tope.mjs --volver-atras` imprime el SQL que deja las siete funciones de las dos
-- migraciones como estaban (no toca ninguna base); se pega de una vez y comprueba sus md5. El historial vuelve a su consulta de antes,
-- pero CON la puerta: se vuelve atrás por lentitud, no para reabrirla.
-- SE ROMPE SI:
--   · el ledger suma una tercera entidad (hoy solo 'producto' y 'variante', por su `check`): `filas` no la leería;
--   · alguien cambia una de las tres reglas de la primera exhibición en `primera_de` y no en `exhibida`, que es donde viven ahora;
--   · alguien vuelve a CRUZAR lo que entra al piso con lo que se aparta: ninguna de las dos lecturas tiene índice, y si Postgres cree que
--     una trae tres filas las compara todas contra todas (con 17 mil subidas y 12 mil apartados, 5,3 s; apiladas, 1,2 s);
--   · una migración POSTERIOR reescribe `fn_frescura_sede` copiando un archivo anterior: vuelve la búsqueda por prenda.
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- ============================== CANDADO (corre primero) ==============================
do $candado$
declare r record; v_md5 text;
begin
  for r in select * from (values
    -- main · este archivo · (solo el historial) producción, que tiene el mismo cuerpo sin comentarios
    ('retail.fn_historial_prenda(uuid)', array['ee412bbc9f1e764a703007d2dee9b25c', 'a42d89fab91dedd87084a1e099de02bd', 'ed0a08734712cfd3ce74f2d6e74b154f', '811e72324c65edebb19e5555ce8cd17f', 'c78c95dce512151baea59435d9e21cc2']),
    ('retail.fn_frescura_sede(uuid, integer)', array['b458fa7a542c2de03e11365795a703e8', 'cec78d3f66007ca94783cb2292db8d15'])
  ) as t(firma, validos) loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(r.firma));
    if v_md5 is null then
      raise exception 'Falta %: esta migración no la crea, solo la reescribe.', r.firma;
    end if;
    if not (v_md5 = any (r.validos)) then
      raise exception '% tiene otro cuerpo en esta base (md5 %): no es el de main ni el de este archivo. Compara su definición real antes de pegar.', r.firma, v_md5;
    end if;
  end loop;
end
$candado$;

-- ============================== 1. El historial de la prenda ==============================
create or replace function retail.fn_historial_prenda(p_producto_id uuid)
returns table (
  id uuid,
  created_at timestamptz,
  entidad text,
  campo text,
  valor_anterior text,
  valor_nuevo text,
  nombre_anterior text,
  nombre_nuevo text,
  hex_anterior text,
  hex_nuevo text,
  variante_id uuid,
  variante_color text,
  variante_hex text,
  variante_talla text,
  usuario_id uuid,
  usuario_nombre text,
  usuario_rol text,
  usuario_sede text,
  sede text,
  -- La excepción de temporada de UN color (`temporada:NEG`): el nombre y el color de ese color.
  campo_color text,
  campo_hex text
)
language sql stable security definer set search_path = retail, public, extensions as $$
  -- ADR-0762 (rendimiento, 20261223030000). DECIDÍ ir de la prenda hacia el ledger: `filas` lee por el índice (entidad, entidad_id)
  -- las filas del modelo y las de cada una de sus tallas. Antes recorría el ledger ENTERO, lo cruzaba con todas las variantes y
  -- recién al final se quedaba con la prenda. Y `permiso` pregunta UNA vez «¿ve el dinero de compras?»: antes se preguntaba por cada
  -- fila de costo de todo el ledger, y cada pregunta volvía a planificar `fn_es_lider()`.
  -- DESCARTÉ pasarla a PL/pgSQL para guardar el plan: con esta forma una llamada entera cuesta ~15 ms; no paga el cambio de lenguaje.
  -- SE ROMPE SI el ledger suma una tercera entidad (hoy 'producto' y 'variante', por su `check`): `filas` no la leería.
  with entra as materialized (
    -- LA PUERTA (Felipe, 2026-12-23): la misma de la ficha (`productos_select`). Quien no tiene acceso a Retail no recibe ninguna fila,
    -- ni del ledger ni del nacimiento. Se pregunta una vez, y sin ella no se lee nada.
    select retail.fn_tiene_acceso_retail() as si
  ),
  permiso as materialized (
    -- El costo, solo a quien ve el dinero de compras (20260923193700). Una fila, calculada una vez y solo si hay filas de costo.
    select retail.fn_puede_ver_dinero_de_compras() as ve_dinero
  ),
  filas as (
    -- Lo que cambió en el modelo…
    select h.*, null::uuid as v_id, null::text as v_color, null::uuid as v_talla
      from retail.historial_producto_cambios h
     where h.entidad = 'producto' and h.entidad_id = p_producto_id
       and h.campo <> 'eliminado'
       and (h.campo not in ('costo', 'costo_declarado') or (select p.ve_dinero from permiso p))
       and (select e.si from entra e)
    union all
    -- …y lo que cambió en cada una de sus tallas (con su color y su talla, para decir cuál).
    select h.*, v.id as v_id, v.color_codigo as v_color, v.talla_id as v_talla
      from retail.variantes v
      join retail.historial_producto_cambios h on h.entidad = 'variante' and h.entidad_id = v.id
     where v.producto_id = p_producto_id
       and h.campo <> 'eliminado'
       and (h.campo not in ('costo', 'costo_declarado') or (select p.ve_dinero from permiso p))
       and (select e.si from entra e)
  ),
  quien as (
    select per.id,
           nullif(btrim(coalesce(per.nombres, '') || ' ' || coalesce(per.apellidos, '')), '') as nombre,
           coalesce(r.nombre, case when c.rol = 'lider' then 'Líder' else 'Integrante' end) as rol,
           u.nombre as sede
      from public.personas per
      left join retail.colaboradores c on c.persona_id = per.id
      left join retail.roles r on r.id = c.rol_id
      left join retail.ubicaciones u on u.id = c.ubicacion_asignada_id
  ),
  nacio as (
    select p.id as producto_id, p.created_at as cuando, o.persona_id, o.ubicacion_id
      from retail.productos p
      left join retail.producto_origen o on o.producto_id = p.id
     where p.id = p_producto_id
       and (select e.si from entra e)
  )
  select f.id, f.created_at, f.entidad, f.campo, f.valor_anterior, f.valor_nuevo,
         retail.fn_historial_nombre(f.campo, f.valor_anterior), retail.fn_historial_nombre(f.campo, f.valor_nuevo),
         retail.fn_historial_hex(f.campo, f.valor_anterior), retail.fn_historial_hex(f.campo, f.valor_nuevo),
         f.v_id, co.nombre, co.hex, ta.valor,
         f.usuario_id, q.nombre, q.rol, q.sede, ub.nombre, cc.nombre, cc.hex
    from filas f
    left join retail.colores co on co.codigo = f.v_color
    left join retail.tallas ta on ta.id = f.v_talla
    left join quien q on q.id = f.usuario_id
    left join retail.ubicaciones ub on ub.id = f.ubicacion_id
    left join retail.colores cc on f.campo like 'temporada:%' and cc.codigo = substr(f.campo, 11)
  union all
  -- El nacimiento: quién, cuándo y dónde (`producto_origen`, ADR-0283), con lo que traía (las variantes nacidas con ella y su
  -- precio de entonces: el primer «antes» del ledger o, si nunca cambió, el de hoy).
  select n.producto_id, n.cuando, 'producto', 'alta', null,
         jsonb_build_object(
           'nombre', coalesce((select h.valor_anterior from retail.historial_producto_cambios h
                                where h.entidad = 'producto' and h.entidad_id = n.producto_id and h.campo = 'referencia'
                                order by h.created_at, h.id limit 1),
                              (select p.referencia from retail.productos p where p.id = n.producto_id)),
           'categoria', (select k.nombre from retail.productos p join retail.categorias k on k.id = p.categoria_id where p.id = n.producto_id),
           -- Para dibujarla sin foto como siempre (ADR-0333): el ícono sale del prefijo, el tono de la familia.
           'prefijo', (select k.prefijo from retail.productos p join retail.categorias k on k.id = p.categoria_id where p.id = n.producto_id),
           'familia', (select k.familia from retail.productos p join retail.categorias k on k.id = p.categoria_id where p.id = n.producto_id),
           'colores', coalesce((select jsonb_agg(distinct jsonb_build_object('nombre', c.nombre, 'hex', c.hex))
                                  from retail.variantes v join retail.colores c on c.codigo = v.color_codigo
                                 where v.producto_id = n.producto_id and v.created_at = n.cuando), '[]'::jsonb),
           'tallas', coalesce((select jsonb_agg(distinct t.valor)
                                 from retail.variantes v join retail.tallas t on t.id = v.talla_id
                                where v.producto_id = n.producto_id and v.created_at = n.cuando), '[]'::jsonb),
           'variantes', (select count(*) from retail.variantes v where v.producto_id = n.producto_id and v.created_at = n.cuando),
           'precio', (select min(coalesce((select h.valor_anterior::numeric from retail.historial_producto_cambios h
                                           where h.entidad = 'variante' and h.entidad_id = v.id and h.campo = 'precio'
                                           order by h.created_at, h.id limit 1), v.precio))
                        from retail.variantes v where v.producto_id = n.producto_id and v.created_at = n.cuando)
         )::text,
         null, null, null, null,
         null, null, null, null,
         n.persona_id, q.nombre, q.rol, q.sede, ub.nombre, null, null
    from nacio n
    left join quien q on q.id = n.persona_id
    left join retail.ubicaciones ub on ub.id = n.ubicacion_id;
$$;
-- Los permisos de siempre (`create or replace` los conserva; se repiten para que el archivo diga quién la llama).
revoke all on function retail.fn_historial_prenda(uuid) from public, anon;
grant execute on function retail.fn_historial_prenda(uuid) to authenticated;

-- ============================== 2. La frescura del piso ==============================
-- Reemplazo anclado (el mismo de 20261008120000 y 20261010233000): falla si la función viva cambió, y es re-ejecutable.
create or replace function pg_temp.reemplazar_anclado(p_firma text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $f$
declare
  v_def text;
  v_n integer;
begin
  v_def := pg_get_functiondef(p_firma::regprocedure);
  -- Ya aplicado: el texto nuevo está. Se mira primero porque, una vez aplicado, el ancla vieja ya no aparece y el conteo de abajo abortaría.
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

-- 2a. El catálogo de temporadas se lee una vez (la lista lo usa para la temporada y para su origen).
-- 2b. La lista de prendas: de «una búsqueda por modelo+color y por talla» a «la historia de la tienda, una vez».
select pg_temp.reemplazar_anclado(
  'retail.fn_frescura_sede(uuid, integer)',
  $v$  temporada_de as (
    -- La temporada de cada modelo+color (ADR-0246: color → producto → categoría), por clave.$v$,
  $n$  temporada_de as materialized (
    -- La temporada de cada modelo+color (ADR-0246: color → producto → categoría), por clave. ADR-0762: `materialized`, porque
    -- `base` la usa dos veces (temporada y origen) y sin él Postgres recorría el catálogo entero dos veces.$n$
);

select pg_temp.reemplazar_anclado(
  'retail.fn_frescura_sede(uuid, integer)',
  $v$  primera_de as (
    -- La primera exhibición es del MODELO+COLOR (ADR-0208, decisiones 4 y 9: la novedad es del modelo+color y es una
    -- sola vez por tienda): la primera vez que CUALQUIERA de sus tallas entró al piso de esta tienda, esté o no en la
    -- lista (una talla agotada antes de la ventana no está, y su exhibición sí cuenta). Una búsqueda por modelo+color
    -- distinto (variantes por producto, movimientos por variante), que después se lee por clave.
    -- Lo que entra al piso y se aparta ENTERO en el mismo instante no es exhibición (revisión 9, N3): es la huella de
    -- `separar_pedido_para_apartar` (el pedido de otra sede sube al piso y se separa en una transacción: 0 segundos a la
    -- vista). La búsqueda del apartado es por el índice de tienda y hora exacta.
    -- Pero si la clienta no lo recoge y se libera sin entregarse, queda colgado: desde la LIBERACIÓN sí es exhibición.
    -- Una liberación en el piso de la tienda cuenta si libera más de lo que se vende de esa talla en el piso en los 10
    -- minutos siguientes (`v_entrega`, la entrega de la web). Solo pesa cuando todo lo de antes fue un pedido separado
    -- al instante: si el modelo+color ya se había colgado, esa entrada es anterior.
    select coalesce(jsonb_object_agg(x.clave, pe.primera), '{}'::jsonb) as m
      from modelos x
      cross join lateral (
        select min(m.created_at) as primera
          from variantes v2
          join movimientos m on m.variante_id = v2.id
         where v2.producto_id = x.producto_id
           and v2.color_codigo is not distinct from x.color_codigo
           and ((((m.ubicacion_id = p_ubicacion_id and m.sububicacion_id = v_piso
                   and (m.tipo = 'entrada' or (m.tipo = 'ajuste' and m.cantidad > 0)))
                  or (m.tipo = 'traslado' and m.ubicacion_destino_id = p_ubicacion_id and m.sububicacion_destino_id = v_piso))
                 and m.cantidad > coalesce((select sum(a.cantidad)
                                              from movimientos a
                                             where a.ubicacion_id = p_ubicacion_id and a.created_at = m.created_at
                                               and a.variante_id = m.variante_id and a.sububicacion_id = v_piso
                                               and a.tipo = 'apartado'), 0))
                or (m.ubicacion_id = p_ubicacion_id and m.sububicacion_id = v_piso and m.tipo = 'liberacion_apartado'
                    and m.cantidad > coalesce((select sum(s.cantidad)
                                                 from movimientos s
                                                 left join venta_items vi on vi.id = s.venta_item_id
                                                 left join ventas ve on ve.id = vi.venta_id
                                                where s.ubicacion_id = p_ubicacion_id
                                                  and s.created_at >= m.created_at and s.created_at <= m.created_at + v_entrega
                                                  and s.variante_id = m.variante_id and s.sububicacion_id = v_piso
                                                  and fn_es_venta_de_stock(s.tipo, s.motivo, s.cambio_id, s.venta_item_id, ve.estado)), 0)))
      ) pe
     where pe.primera is not null
  ),
  llegada_cayla_de as (
    -- La llegada A CAYLA del modelo+color que cuenta para su temporada, de cualquiera de sus tallas (esté o no en la
    -- lista, activa o no) en CUALQUIER sede (`fn_es_llegada_a_cayla`; la recepción de un traslado no cuenta: D1, Felipe
    -- 2026-09-27). La ÚLTIMA por lote (o recepción de compra) o producción del Taller; si el modelo+color no tiene
    -- ninguna, la PRIMERA carga inicial (pregunta 7 de la revisión 6, Felipe 2026-09-27): la carga es stock que ya estaba,
    -- y la de AQP o LIM al incorporarse no le reinicia la estación a lo que llegó de verdad. La novedad («Nueva») sigue
    -- siendo de esta tienda (`primera_de`): son dos preguntas distintas.
    -- Una entrada de producción cuenta solo si su orden SIGUE inventariada (revisión 9, R9-SQL-2; la convención de
    -- `fn_origen_producto`): la orden cerrada y revertida (o revertida y anulada) nunca llegó. Cerrada, revertida y vuelta
    -- a cerrar, sí: manda el segundo cierre.
    select coalesce(jsonb_object_agg(x.clave, lc.llegada), '{}'::jsonb) as m
      from modelos x
      cross join lateral (
        select coalesce(max(m.created_at) filter (where m.lote_id is not null or m.produccion_id is not null),
                        min(m.created_at) filter (where m.lote_id is null and m.produccion_id is null)) as llegada
          from variantes v2
          join movimientos m on m.variante_id = v2.id
         where v2.producto_id = x.producto_id
           and v2.color_codigo is not distinct from x.color_codigo
           and fn_es_llegada_a_cayla(m.tipo, m.motivo, m.lote_id, m.produccion_id, m.transferencia_recepcion_id)
           and (m.produccion_id is null
                or exists (select 1 from producciones pr where pr.id = m.produccion_id and pr.inventariado_at is not null))
      ) lc
     where lc.llegada is not null
  ),
  base as materialized (
    select u.*,
           st.piso - st.apartadas_piso as piso_libre,
           (st.total - st.piso) - (st.apartadas - st.apartadas_piso) as almacen_libre,
           st.apartadas,
           st.apartadas_piso,
           ((select pd.m from primera_de pd) ->> (u.producto_id::text || '|' || coalesce(u.color_codigo, '')))::timestamptz
             as primera_exhibicion,
           h.ultima_llegada,
           ((select lc.m from llegada_cayla_de lc) ->> (u.producto_id::text || '|' || coalesce(u.color_codigo, '')))::timestamptz
             as ultima_llegada_cayla,
           tp.par ->> 0 as temporada, tp.par ->> 1 as temporada_origen
      from u
      left join lateral (
        -- Lo de hoy en esta tienda: el piso y el total sin la cuarentena, y lo apartado de cada uno (R7-1).
        select coalesce(sum(s.cantidad) filter (where su.tipo = 'piso_venta'), 0)::integer as piso,
               coalesce(sum(s.cantidad_apartada) filter (where su.tipo = 'piso_venta'), 0)::integer as apartadas_piso,
               coalesce(sum(s.cantidad) filter (where su.tipo is distinct from 'cuarentena'), 0)::integer as total,
               coalesce(sum(s.cantidad_apartada) filter (where su.tipo is distinct from 'cuarentena'), 0)::integer as apartadas
          from stock s
          left join sububicaciones su on su.id = s.sububicacion_id
         where s.variante_id = u.variante_id and s.ubicacion_id = p_ubicacion_id
      ) st on true
      left join lateral (
        -- Toda la historia de esta talla en ESTA tienda: su última llegada.
        select max(m.created_at) as ultima_llegada
          from movimientos m
         where m.variante_id = u.variante_id
           and m.ubicacion_id = p_ubicacion_id
           and fn_es_llegada(m.tipo, m.motivo, m.lote_id, m.produccion_id, m.transferencia_recepcion_id)
      ) h on true
      cross join lateral (
        select (select td.m from temporada_de td) -> (u.producto_id::text || '|' || coalesce(u.color_codigo, '')) as par
      ) tp
  ),$v$,
  $n$  historia as materialized (
    -- ADR-0762 (rendimiento). Lo que esta lectura mira de la historia de la tienda, leído UNA vez: lo que entró (entradas
    -- y ajustes), lo que se apartó y lo que se liberó. De aquí salen `exhibida` y `llegada_aqui`. Antes cada modelo+color y
    -- cada talla hacía su propia búsqueda en `movimientos`: el costo crecía con la lista de prendas multiplicada por la
    -- historia. `materialized`: se lee una vez, aunque se use tres veces.
    select m.variante_id, m.created_at, m.tipo, m.cantidad, m.sububicacion_id, m.motivo,
           m.lote_id, m.produccion_id, m.transferencia_recepcion_id
      from movimientos m
     where m.ubicacion_id = p_ubicacion_id
       and m.tipo in ('entrada', 'ajuste', 'apartado', 'liberacion_apartado')
  ),
  exhibida as materialized (
    -- ADR-0762 (rendimiento). La primera vez que cada TALLA se colgó en el piso de esta tienda, con las tres reglas de
    -- `primera_de` tal cual: lo que entra al piso (entrada o ajuste a favor) y lo que llega por traslado al piso —las dos,
    -- solo si entra más de lo que se aparta en ese mismo instante, la huella de `separar_pedido_para_apartar`— y lo que se
    -- libera sin entregarse. Antes lo apartado era una subconsulta por CADA entrada al piso, que cruzaba el índice de la hora
    -- exacta: en una carga guardada en una sola transacción (miles de filas con la misma hora) recorría la carga entera.
    -- Lo que entra y lo que se aparta se APILAN y se agrupan por prenda e instante; no se cruzan. Con un cruce, Postgres
    -- creía que las subidas al piso eran tres y comparaba cada una con cada apartado de toda la historia de la tienda
    -- (4.761 por 4.033: 19 millones de comparaciones, 2 s). `max` y no `sum`: la regla mira cada entrada por separado.
    select e.variante_id, min(e.ts) as primera
      from (
        select p.variante_id, p.ts
          from (
            select m.variante_id, m.created_at as ts,
                   case when m.tipo <> 'apartado' then m.cantidad end as entra,
                   case when m.tipo = 'apartado' then m.cantidad end as se_aparta
              from historia m
             where m.sububicacion_id = v_piso
               and (m.tipo in ('entrada', 'apartado') or (m.tipo = 'ajuste' and m.cantidad > 0))
            union all
            select m.variante_id, m.created_at, m.cantidad, null
              from movimientos m
             where m.tipo = 'traslado' and m.ubicacion_destino_id = p_ubicacion_id and m.sububicacion_destino_id = v_piso
          ) p
         group by p.variante_id, p.ts
        having max(p.entra) > coalesce(sum(p.se_aparta), 0)
        union all
        select m.variante_id, m.created_at
          from historia m
         where m.sububicacion_id = v_piso and m.tipo = 'liberacion_apartado'
           and m.cantidad > coalesce((select sum(s.cantidad)
                                        from movimientos s
                                        left join venta_items vi on vi.id = s.venta_item_id
                                        left join ventas ve on ve.id = vi.venta_id
                                       where s.ubicacion_id = p_ubicacion_id
                                         and s.created_at >= m.created_at and s.created_at <= m.created_at + v_entrega
                                         and s.variante_id = m.variante_id and s.sububicacion_id = v_piso
                                         and fn_es_venta_de_stock(s.tipo, s.motivo, s.cambio_id, s.venta_item_id, ve.estado)), 0)
      ) e
     group by e.variante_id
  ),
  primera_de as (
    -- La primera exhibición es del MODELO+COLOR (ADR-0208, decisiones 4 y 9: la novedad es del modelo+color y es una
    -- sola vez por tienda): la primera vez que CUALQUIERA de sus tallas entró al piso de esta tienda, esté o no en la
    -- lista (una talla agotada antes de la ventana no está, y su exhibición sí cuenta).
    -- Lo que entra al piso y se aparta ENTERO en el mismo instante no es exhibición (revisión 9, N3): es la huella de
    -- `separar_pedido_para_apartar` (el pedido de otra sede sube al piso y se separa en una transacción: 0 segundos a la
    -- vista).
    -- Pero si la clienta no lo recoge y se libera sin entregarse, queda colgado: desde la LIBERACIÓN sí es exhibición.
    -- Una liberación en el piso de la tienda cuenta si libera más de lo que se vende de esa talla en el piso en los 10
    -- minutos siguientes (`v_entrega`, la entrega de la web). Solo pesa cuando todo lo de antes fue un pedido separado
    -- al instante: si el modelo+color ya se había colgado, esa entrada es anterior.
    -- ADR-0762: las tres reglas se leen en `exhibida`; aquí solo se toma, por modelo+color, la más antigua de sus tallas.
    select coalesce(jsonb_object_agg(g.clave, g.primera), '{}'::jsonb) as m
      from (
        select x.clave, min(e.primera) as primera
          from modelos x
          join variantes v2 on v2.producto_id = x.producto_id and v2.color_codigo is not distinct from x.color_codigo
          join exhibida e on e.variante_id = v2.id
         group by x.producto_id, x.color_codigo, x.clave
      ) g
  ),
  llegada_cayla_talla as materialized (
    -- ADR-0762 (rendimiento). Las llegadas a CAYLA de cada talla, en una pasada por `movimientos`: la última con lote o
    -- producción y la primera carga inicial. `materialized` a propósito: sin él, Postgres cree que las tallas de la lista
    -- son unas pocas y vuelve a buscar los movimientos talla por talla (445 mil bloques medidos, contra 10 mil). La orden del
    -- Taller se trae con `left join` (una por movimiento: es su llave) y no con `exists`: el `exists` le hacía creer a Postgres
    -- que cada fila costaba tanto que daba igual leer la tabla en desorden, por el índice de la prenda (413 mil bloques).
    select m.variante_id,
           max(m.created_at) filter (where m.lote_id is not null or m.produccion_id is not null) as ultima_con_origen,
           min(m.created_at) filter (where m.lote_id is null and m.produccion_id is null) as primera_carga
      from movimientos m
      left join producciones pr on pr.id = m.produccion_id
     where fn_es_llegada_a_cayla(m.tipo, m.motivo, m.lote_id, m.produccion_id, m.transferencia_recepcion_id)
       and (m.produccion_id is null or pr.inventariado_at is not null)
     group by m.variante_id
  ),
  llegada_cayla_de as (
    -- La llegada A CAYLA del modelo+color que cuenta para su temporada, de cualquiera de sus tallas (esté o no en la
    -- lista, activa o no) en CUALQUIER sede (`fn_es_llegada_a_cayla`; la recepción de un traslado no cuenta: D1, Felipe
    -- 2026-09-27). La ÚLTIMA por lote (o recepción de compra) o producción del Taller; si el modelo+color no tiene
    -- ninguna, la PRIMERA carga inicial (pregunta 7 de la revisión 6, Felipe 2026-09-27): la carga es stock que ya estaba,
    -- y la de AQP o LIM al incorporarse no le reinicia la estación a lo que llegó de verdad. La novedad («Nueva») sigue
    -- siendo de esta tienda (`primera_de`): son dos preguntas distintas.
    -- Una entrada de producción cuenta solo si su orden SIGUE inventariada (revisión 9, R9-SQL-2; la convención de
    -- `fn_origen_producto`): la orden cerrada y revertida (o revertida y anulada) nunca llegó. Cerrada, revertida y vuelta
    -- a cerrar, sí: manda el segundo cierre.
    -- ADR-0762: las llegadas se leen en `llegada_cayla_talla`; aquí se juntan las tallas de cada modelo+color (la última
    -- de las últimas y, si no hay ninguna con origen, la primera de las primeras cargas: lo mismo que antes).
    select coalesce(jsonb_object_agg(g.clave, g.llegada), '{}'::jsonb) as m
      from (
        select x.clave, coalesce(max(t.ultima_con_origen), min(t.primera_carga)) as llegada
          from modelos x
          join variantes v2 on v2.producto_id = x.producto_id and v2.color_codigo is not distinct from x.color_codigo
          join llegada_cayla_talla t on t.variante_id = v2.id
         group by x.producto_id, x.color_codigo, x.clave
      ) g
     where g.llegada is not null
  ),
  stock_de as (
    -- ADR-0762 (rendimiento). Lo de hoy en esta tienda, por prenda, en una pasada por su stock (antes, una búsqueda por
    -- prenda): el piso y el total sin la cuarentena, y lo apartado de cada uno (R7-1).
    select s.variante_id,
           coalesce(sum(s.cantidad) filter (where su.tipo = 'piso_venta'), 0)::integer as piso,
           coalesce(sum(s.cantidad_apartada) filter (where su.tipo = 'piso_venta'), 0)::integer as apartadas_piso,
           coalesce(sum(s.cantidad) filter (where su.tipo is distinct from 'cuarentena'), 0)::integer as total,
           coalesce(sum(s.cantidad_apartada) filter (where su.tipo is distinct from 'cuarentena'), 0)::integer as apartadas
      from stock s
      left join sububicaciones su on su.id = s.sububicacion_id
     where s.ubicacion_id = p_ubicacion_id
     group by s.variante_id
  ),
  llegada_aqui as (
    -- ADR-0762 (rendimiento). Toda la historia de cada talla en ESTA tienda: su última llegada.
    select m.variante_id, max(m.created_at) as ultima_llegada
      from historia m
     where fn_es_llegada(m.tipo, m.motivo, m.lote_id, m.produccion_id, m.transferencia_recepcion_id)
     group by m.variante_id
  ),
  base as materialized (
    -- Sin fila de stock en la tienda, los cuatro números son 0 (como los daba antes la suma por prenda).
    select u.*,
           coalesce(st.piso, 0) - coalesce(st.apartadas_piso, 0) as piso_libre,
           (coalesce(st.total, 0) - coalesce(st.piso, 0)) - (coalesce(st.apartadas, 0) - coalesce(st.apartadas_piso, 0)) as almacen_libre,
           coalesce(st.apartadas, 0) as apartadas,
           coalesce(st.apartadas_piso, 0) as apartadas_piso,
           ((select pd.m from primera_de pd) ->> (u.producto_id::text || '|' || coalesce(u.color_codigo, '')))::timestamptz
             as primera_exhibicion,
           h.ultima_llegada,
           ((select lc.m from llegada_cayla_de lc) ->> (u.producto_id::text || '|' || coalesce(u.color_codigo, '')))::timestamptz
             as ultima_llegada_cayla,
           tp.par ->> 0 as temporada, tp.par ->> 1 as temporada_origen
      from u
      left join stock_de st on st.variante_id = u.variante_id
      left join llegada_aqui h on h.variante_id = u.variante_id
      cross join lateral (
        select (select td.m from temporada_de td) -> (u.producto_id::text || '|' || coalesce(u.color_codigo, '')) as par
      ) tp
  ),$n$
);

-- ============================== COMPROBAR ==============================
do $comprobar$
declare r record; v_md5 text; v_def text;
begin
  for r in select * from (values
    ('retail.fn_historial_prenda(uuid)', 'a42d89fab91dedd87084a1e099de02bd'),
    ('retail.fn_frescura_sede(uuid, integer)', 'cec78d3f66007ca94783cb2292db8d15')
  ) as t(firma, md5_nuevo) loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(r.firma));
    if v_md5 is distinct from r.md5_nuevo then
      raise exception '20261223030000: % no quedó como se esperaba (md5 %). No se cambió nada: pega el archivo entero, con sus comentarios.', r.firma, v_md5;
    end if;
  end loop;
  -- El historial conserva su puerta: authenticated la llama, anon no; y sigue preguntando quién ve el dinero de compras.
  if not has_function_privilege('authenticated', 'retail.fn_historial_prenda(uuid)', 'execute')
     or has_function_privilege('anon', 'retail.fn_historial_prenda(uuid)', 'execute') then
    raise exception '20261223030000: fn_historial_prenda no quedó con sus permisos (authenticated sí, anon no).';
  end if;
  if position('fn_puede_ver_dinero_de_compras()' in pg_get_functiondef('retail.fn_historial_prenda(uuid)'::regprocedure)) = 0
     or position('fn_tiene_acceso_retail()' in pg_get_functiondef('retail.fn_historial_prenda(uuid)'::regprocedure)) = 0 then
    raise exception '20261223030000: fn_historial_prenda dejó de preguntar quién tiene acceso a Retail o quién ve el dinero de compras.';
  end if;
  -- La frescura sigue llamando UNA vez al libro y UNA al núcleo de las bajadas, y preguntando la familia apagada en UN lugar
  -- (lo que vigilan `pruebas:frescura-lectura` y `pruebas:motores-familias-apagadas`).
  v_def := pg_get_functiondef('retail.fn_frescura_sede(uuid, integer)'::regprocedure);
  if (length(v_def) - length(replace(v_def, 'fn_ledger_puntos(', ''))) / length('fn_ledger_puntos(') <> 1
     or (length(v_def) - length(replace(v_def, 'fn_bajadas_del_piso_nucleo(', ''))) / length('fn_bajadas_del_piso_nucleo(') <> 1
     or (length(v_def) - length(replace(v_def, 'fn_categoria_entra_a_motores', ''))) / length('fn_categoria_entra_a_motores') <> 1 then
    raise exception '20261223030000: fn_frescura_sede no quedó con una llamada al libro, una al núcleo y una pregunta por la familia.';
  end if;
end
$comprobar$;

reset lock_timeout;

select '20261223030000 · QUEDÓ BIEN: el historial va de la prenda al ledger y la frescura lee la historia de la tienda una vez' as resultado;
