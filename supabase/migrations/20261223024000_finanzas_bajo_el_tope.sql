-- ============================================================================
-- 20261223024000 — Finanzas bajo el tope de 8 segundos: lo que se calculaba de más (ADR-0761; hallazgo H9 del informe de rendimiento del 2026-12-22)
--
-- EL PROBLEMA PRIMERO. En producción, en 40 días, cinco lecturas de Finanzas rozan el corte de 8 segundos de la API y ya se están cortando:
-- `fn_balance_por_tienda` (3,1 s de media, 107 mil bloques por llamada), `fn_presupuesto_vs_real` (3,2 s, 74 mil),
-- `fn_resumen_finanzas_partes` (2,4 s, 65 mil), `fn_flujo_caja_real_dias` (4,2 s, 44 mil) y `fn_estado_resultados` (1,4 s, 38 mil). A quien mira
-- Finanzas le sale «no se pudo leer». Abiertas una por una en una copia con un año de operación (131 mil ventas, 407 mil movimientos, la foto
-- del diario al día y el punto de partida del Balance puesto, como en producción), no les falta memoria ni un índice grande: repiten trabajo.
--
-- LO QUE SE ENCONTRÓ Y CAMBIA (ninguna respuesta cambia: es la misma cuenta, hecha una vez).
--   1. `fn_estado_resultados` calculaba CINCO cosas una vez por cada unidad de la lista (8 con seis tiendas, el Taller y la empresa): el IGV de
--      lo vendido, las prendas vendidas sin costo, las mermas sin costo, los asientos descuadrados y la nota de la planilla. Cada una era un
--      `with` sin `materialized` usado en una subconsulta por fila, así que Postgres lo volvía a ejecutar entero por unidad: `venta_items`
--      completa 8 veces, los movimientos del rango 8 veces y el diario entero 24 veces (con un año, 404 mil bloques de disco temporal). Ahora
--      cada una se arma una vez. Con un año de datos: el mes anterior, 66.800 → 5.400 bloques; un año entero, 404 mil → 91 mil bloques temporales.
--   2. `fn_presupuesto_vs_real_de` armaba las metas de las seis tiendas una vez por cada unidad (48 `fn_meta_mes` donde bastan 6) y preguntaba
--      los días 1..corte dos veces: 2.544 llamadas a `fn_parametros_caja` por lectura. Ahora, una por tienda y por día: 186.
--   3. `fn_bal_stock` (la mercadería de cada sede en el balance) a una fecha PASADA llamaba a `fn_costo_en_al` una vez por cada línea de stock:
--      144 mil llamadas y 907 mil bloques con un año de datos. Ahora cruza una vez con la historia de costos: 43 mil.
--   4. Cuatro índices parciales (PARTES 2, 3 y 4). El diario vivo de un mes leía `movimientos` ENTERA siete veces que estos índices quitan (seis por los
--      cambios de prenda de una empresa aliada y una por lo que está a prueba) y `ventas` entera dos veces por las anuladas. Con ellos, el
--      diario del mes en curso baja de 158.900 a 83.200 bloques. (Queda una lectura completa de `movimientos`, la de los conteos explicados:
--      ADR-0761, «lo que no se pudo».) El cuarto es de las líneas vendidas sin costo: `fn_estado_resultados` leía `venta_items` entera para
--      encontrarlas y, desde la sexta llamada en una misma conexión (el plan genérico de PL/pgSQL), las buscaba venta por venta: el mes anterior,
--      leído de su foto, pasaba de 9.400 a 61.000 bloques. Con el índice son 5.400 en la segunda llamada y también en la octava.
--
-- DECIDÍ tocar lo mínimo de cada función: reemplazos anclados (el `with` gana `materialized`, la CTE `metas` se reescribe) en vez de pegar el
--   cuerpo entero. `fn_estado_resultados` lleva nueve migraciones que la parchan por ancla y decenas de pruebas las vuelven a pegar: un cuerpo
--   nuevo las rompería a todas. Solo `fn_bal_stock` cambia entera (doce líneas), con su texto de antes al lado para poder deshacerla.
-- DESCARTÉ que el balance y el estado de resultados compartan el diario del mes (hoy se arma dos veces dentro de `fn_balance_por_tienda`: para
--   el resultado y para la tela, lo que está en proceso y lo que está a prueba del Taller): habría que pasarle el diario ya armado a
--   `fn_estado_resultados`, o sea mover su cuerpo, y eso rompe las mismas nueve migraciones. Queda dicho en ADR-0761 con sus números.
-- DESCARTÉ reescribir `fn_asientos_claure` para que llame una vez (y no seis) a los cambios de las aliadas: veinte pruebas vuelven a pegar sus
--   migraciones por ancla. El índice de `movimientos.cambio_id` le quita casi todo el costo a cada una de las seis llamadas sin tocar su texto.
-- DESCARTÉ cerrar meses (ADR-0622): es decisión de negocio. Y `fn_flujo_caja_real_dias` no entra aquí: arma el libro del dinero 13 veces para
--   6 días, pero quitarlo pide cambiar `fn_dinero_libro`, `fn_flujo_lineas` y `fn_cuentas_dinero_saldos` a la vez (ADR-0761, «lo que no se pudo»).
-- SE ROMPE SI alguien cambia `fn_costo_en_al` o `fn_costo_variante_al` (el costo de una prenda a una fecha) sin cambiar `fn_bal_stock`, o
--   `fn_meta_mes` sin cambiar la CTE `metas`: la misma regla quedó escrita en dos lugares. `node scripts/pruebas/finanzas_bajo_el_tope.mjs`
--   compara las dos versiones con datos de verdad y falla si dejan de coincidir.
--
-- IDÉNTICO. En la copia con volumen, antes y después por md5 de la salida ordenada: como líder, como integrante con «Reportes financieros»,
-- como terminal de una sola sede y sin cuenta; por cada sede; el mes en curso, el anterior, un año, un rango vacío y uno al revés.
-- Todas las comparaciones iguales (ADR-0761 las cuenta).
--
-- CÓMO SE PEGA. Cuatro partes, en orden, cada una en su ejecución. PARTE 1: solo `create or replace function` (reemplazos anclados y un candado de
-- md5 que frena si alguna de las tres funciones no es la de `main` ni la nueva). PARTES 2, 3 y 4: cuatro `create index` parciales, UNA TABLA POR
-- PARTE (`movimientos`, `ventas`, `venta_items`); cada uno bloquea la escritura de su tabla mientras se construye (de 14 a 38 ms con un año de
-- datos) y, si la tabla está ocupada, corta al segundo sin aplicar nada: se repite. NO JUNTARLAS: en una sola transacción toman `movimientos` y
-- después piden `ventas`, al revés que `registrar_venta`, y se traban con una venta en curso (probado con cuatro cajas vendiendo a la vez:
-- juntas, `deadlock detected`; separadas, 280 ventas sin un error y la más lenta en 0,21 s). Sin políticas, sin `alter` de tablas, sin
-- `drop trigger`. Las cuatro se pueden pegar dos veces. La web no depende de esto: se puede pegar antes o después de publicar.
--
-- VOLVER ATRÁS. PARTE 1: cada reemplazo al revés (`scripts/pruebas/_deshacer_20261223024000.mjs` lo arma leyendo este archivo). PARTES 2 a 4:
-- `drop index retail.movimientos_cambio_idx, retail.movimientos_transferencia_recepcion_idx, retail.ventas_anulado_en_idx, retail.venta_items_sin_costo_idx;`.
-- ============================================================================

-- ===== PARTE 1 · Las tres funciones =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- 1. El candado (ADR-0622): solo se toca una función que sigue siendo la de `main` o que ya es la nueva.
do $candado$
declare
  v record;
begin
  for v in
    select * from (values
      ('retail.fn_estado_resultados(date,date,uuid)', '92b8eac3cc9e3d757cf3960ae0248a36', 'f45ad4c74d95ec12c2f876af31d7cde3'),
      ('retail.fn_presupuesto_vs_real_de(date,uuid,date,retail.fila_estado_resultados[],date,date,uuid)', 'cf24559f2224ccc1c890bc0c79500c2b', 'db5f56e99ceb88a4f8444a196108dd59'),
      ('retail.fn_bal_stock(date)', '55b0139fd65676f1e889a7fc12c548cd', '2a32d6738f10483b64e65b4f10eeb939')
    ) as t(firma, de_main, nueva)
  loop
    if to_regprocedure(v.firma) is null then
      raise exception '20261223024000: falta % (¿se pegaron las migraciones anteriores?). No se cambió nada.', v.firma;
    end if;
    if (select md5(p.prosrc) from pg_proc p where p.oid = v.firma::regprocedure) not in (v.de_main, v.nueva) then
      raise exception '20261223024000: % cambió (md5 %; se esperaba % de main). Mira qué cambió antes de pegar. No se cambió nada.',
        v.firma, (select md5(p.prosrc) from pg_proc p where p.oid = v.firma::regprocedure), v.de_main;
    end if;
  end loop;
end
$candado$;

-- Nombre propio (no `reemplazar`): dos funciones temporales con la misma firma en una sesión dejarían «is not unique».
create or replace function pg_temp.bajo_el_tope_reemplazar(p_firma text, p_viejo text, p_nuevo text, p_veces integer)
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
    raise exception '% cambió desde que se escribió esta migración: se esperaban % apariciones de «%» y hay %. Regenera el reemplazo desde su definición real.',
      p_firma, p_veces, p_viejo, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- 2. `fn_estado_resultados`: cinco listas que se armaban una vez POR UNIDAD, ahora una sola vez.
-- Cada una es un `with` que se usa dentro de una subconsulta por fila (`(select … from iv i where i.u is not distinct from p.id)`). Sin
-- `materialized`, Postgres mete el `with` dentro de esa subconsulta y lo ejecuta de nuevo por cada unidad, con el filtro de la unidad empujado
-- adentro (que no usa índice: es un `is not distinct from`). Con `materialized` se arma una vez, agrupado por unidad, y cada fila solo lo lee.
-- El resultado es el mismo conjunto: el `with` agrupa por unidad y la subconsulta se queda con la suya.
-- 2a. El IGV de lo vendido: leía el diario entero una vez por unidad.
select pg_temp.bajo_el_tope_reemplazar(
  'retail.fn_estado_resultados(date,date,uuid)',
  $v$
  iv as (
    select a.ubicacion_id as u, sum(a.haber - a.debe) as igv$v$,
  $n$
  iv as materialized (
    select a.ubicacion_id as u, sum(a.haber - a.debe) as igv$n$, 1);
-- 2b. La nota de la planilla: otra lectura del diario entero por unidad.
select pg_temp.bajo_el_tope_reemplazar(
  'retail.fn_estado_resultados(date,date,uuid)',
  $v$ pln as (select a.ubicacion_id as u, string_agg(distinct a.glosa,$v$,
  $n$ pln as materialized (select a.ubicacion_id as u, string_agg(distinct a.glosa,$n$, 1);
-- 2c. Las prendas vendidas sin costo: recorría `venta_items` COMPLETA una vez por unidad.
select pg_temp.bajo_el_tope_reemplazar(
  'retail.fn_estado_resultados(date,date,uuid)',
  $v$
  sc as (
    select v.ubicacion_id as u, sum(vi.cantidad)::bigint as n$v$,
  $n$
  sc as materialized (
    select v.ubicacion_id as u, sum(vi.cantidad)::bigint as n$n$, 1);
-- 2d. Las mermas sin costo: recorría los movimientos del rango una vez por unidad.
select pg_temp.bajo_el_tope_reemplazar(
  'retail.fn_estado_resultados(date,date,uuid)',
  $v$
  msc as (
    select m.ubicacion_id as u, sum(abs(m.cantidad))::bigint as n$v$,
  $n$
  msc as materialized (
    select m.ubicacion_id as u, sum(abs(m.cantidad))::bigint as n$n$, 1);
-- 2e. Los asientos descuadrados: agrupaba el diario entero por asiento una vez por unidad (con un año, a disco cada vez).
select pg_temp.bajo_el_tope_reemplazar(
  'retail.fn_estado_resultados(date,date,uuid)',
  $v$
  dz as (
    select x.u, count(*)::bigint as n$v$,
  $n$
  dz as materialized (
    select x.u, count(*)::bigint as n$n$, 1);

-- 3. `fn_presupuesto_vs_real_de`: las metas de cada tienda, una vez y con cada día preguntado una sola vez.
select pg_temp.bajo_el_tope_reemplazar(
  'retail.fn_presupuesto_vs_real_de(date,uuid,date,retail.fila_estado_resultados[],date,date,uuid)',
  $v$  metas as (
    select un.u,
           round(retail.fn_meta_mes(un.u, v_ini) / (1 + v_tasa), 2) as meta_mes,
           case when v_momento = 'en_curso' then
             round((select sum(pc.meta) from generate_series(v_ini, v_corte, interval '1 day') d,
                            lateral retail.fn_parametros_caja(un.u, d::date) pc) / (1 + v_tasa), 2)
           end as meta_fecha
      from unid un where un.un = 'tienda' and un.u is not null
  ),$v$,
  $n$  -- 20261223024000 (ADR-0761): las metas de cada tienda se arman UNA vez (antes, una vez por cada unidad de la lista: 8 veces las 6 tiendas) y
  -- cada día del mes se pregunta UNA vez (antes dos: `fn_meta_mes` recorría el mes entero y, aparte, se volvían a pedir los días 1..corte).
  -- Es la misma suma: la del mes es la de `fn_meta_mes` (los mismos días, la misma `fn_parametros_caja`) y la de la fecha es la de esos días
  -- hasta el corte. Si cambia `fn_meta_mes`, cambia también aquí: `scripts/pruebas/finanzas_bajo_el_tope.mjs` compara las dos.
  metas as materialized (
    select un.u,
           round(md.mes / (1 + v_tasa), 2) as meta_mes,
           case when v_momento = 'en_curso' then round(md.fecha / (1 + v_tasa), 2) end as meta_fecha
      from unid un
     cross join lateral (
       select sum(pc.meta) as mes, sum(pc.meta) filter (where d::date <= v_corte) as fecha
         from generate_series(v_ini, v_fin, interval '1 day') d,
              lateral retail.fn_parametros_caja(un.u, d::date) pc
     ) md
     where un.un = 'tienda' and un.u is not null
  ),$n$, 1);

-- 4. `fn_bal_stock`: el costo de cada prenda a una fecha pasada, en una pasada por la historia de costos (el cuerpo entero: son doce líneas).
select pg_temp.bajo_el_tope_reemplazar(
  'retail.fn_bal_stock(date)',
  $v$
  -- ADR-0734 (antes de la actividad 4): la mercadería al corte sale de `fn_bal_stock_lineas`, una sola vez; aquí se valoriza.
  with fin as (select ((p_corte + 1)::timestamp at time zone 'America/Lima') as t, p_corte >= retail.fn_hoy_lima() as es_hoy)
  select a.ubicacion_id, sum(a.cantidad)::bigint,
         round(sum(a.cantidad * case when fin.es_hoy then coalesce(ct.costo, v.costo)
                                     else retail.fn_costo_en_al(a.variante_id, a.ubicacion_id, fin.t) end), 2)
    from retail.fn_bal_stock_lineas(p_corte) a join retail.variantes v on v.id = a.variante_id cross join fin
    -- ADR-0734: cada sede a su costo; hoy, la vista del Taller (las tiendas no aparecen en ella); a una fecha, fn_costo_en_al.
    left join retail.costo_taller_hoy ct on ct.variante_id = a.variante_id and ct.ubicacion_id = a.ubicacion_id
   group by a.ubicacion_id;
$v$,
  $n$
  -- ADR-0734 (antes de la actividad 4): la mercadería al corte sale de `fn_bal_stock_lineas`, una sola vez; aquí se valoriza.
  -- 20261223024000 (ADR-0761): a una fecha pasada, el costo de cada prenda sale de UNA pasada por la historia de costos, no de `fn_costo_en_al`
  -- línea por línea (144 mil llamadas con un año de datos). Es la misma regla, escrita como cruce: en un Taller, su
  -- último costo hasta ese instante (`costo_taller_historial`); si no hay, el último de `costo_historial` hasta ese instante; si no, el
  -- `costo_anterior` de la primera fila posterior; si la prenda no tiene historia, su costo de hoy; y si no, 0. Si cambia `fn_costo_en_al` o
  -- `fn_costo_variante_al`, cambia también aquí: `scripts/pruebas/finanzas_bajo_el_tope.mjs` compara las dos, sede por sede.
  with fin as (select ((p_corte + 1)::timestamp at time zone 'America/Lima') as t, p_corte >= retail.fn_hoy_lima() as es_hoy),
  del_taller as (
    select distinct on (h.variante_id, h.ubicacion_id) h.variante_id, h.ubicacion_id, h.costo_resultante as costo
      from retail.costo_taller_historial h cross join fin
     where not fin.es_hoy and h.created_at <= fin.t
       and h.ubicacion_id in (select u.id from retail.ubicaciones u where u.tipo = 'taller')
     order by h.variante_id, h.ubicacion_id, h.orden desc
  ),
  hasta_el_corte as (
    select distinct on (h.variante_id) h.variante_id, h.costo_resultante as costo
      from retail.costo_historial h cross join fin
     where not fin.es_hoy and h.created_at <= fin.t
     order by h.variante_id, h.orden desc
  ),
  despues_del_corte as (
    select distinct on (h.variante_id) h.variante_id, h.costo_anterior as costo
      from retail.costo_historial h cross join fin
     where not fin.es_hoy and h.created_at > fin.t
     order by h.variante_id, h.orden asc
  )
  select a.ubicacion_id, sum(a.cantidad)::bigint,
         round(sum(a.cantidad * case when fin.es_hoy then coalesce(ct.costo, v.costo)
                                     else coalesce(dt.costo, hc.costo, dc.costo, v.costo, 0) end), 2)
    from retail.fn_bal_stock_lineas(p_corte) a join retail.variantes v on v.id = a.variante_id cross join fin
    -- ADR-0734: cada sede a su costo; hoy, la vista del Taller (las tiendas no aparecen en ella); a una fecha, la historia de costos.
    left join retail.costo_taller_hoy ct on ct.variante_id = a.variante_id and ct.ubicacion_id = a.ubicacion_id
    left join del_taller dt on dt.variante_id = a.variante_id and dt.ubicacion_id = a.ubicacion_id
    left join hasta_el_corte hc on hc.variante_id = a.variante_id
    left join despues_del_corte dc on dc.variante_id = a.variante_id
   group by a.ubicacion_id;
$n$, 1);

-- 5. Comprobación: las tres quedaron con su cuerpo nuevo (o no se aplicó nada: todo va en una transacción).
do $comprobar$
declare
  v_er text := pg_get_functiondef('retail.fn_estado_resultados(date,date,uuid)'::regprocedure);
begin
  if position('iv as materialized (' in v_er) = 0 or position('pln as materialized (' in v_er) = 0 or position('sc as materialized (' in v_er) = 0
     or position('msc as materialized (' in v_er) = 0 or position('dz as materialized (' in v_er) = 0 then
    raise exception '20261223024000: fn_estado_resultados no quedó con sus cinco listas armadas una vez.';
  end if;
  if (select md5(prosrc) from pg_proc where oid = 'retail.fn_estado_resultados(date,date,uuid)'::regprocedure) <> 'f45ad4c74d95ec12c2f876af31d7cde3'
     or (select md5(prosrc) from pg_proc where oid = 'retail.fn_presupuesto_vs_real_de(date,uuid,date,retail.fila_estado_resultados[],date,date,uuid)'::regprocedure) <> 'db5f56e99ceb88a4f8444a196108dd59'
     or (select md5(prosrc) from pg_proc where oid = 'retail.fn_bal_stock(date)'::regprocedure) <> '2a32d6738f10483b64e65b4f10eeb939' then
    raise exception '20261223024000: alguna de las tres funciones no quedó con el cuerpo de esta migración.';
  end if;
  -- Siguen siendo de uso interno las que lo eran, y la puerta sigue abierta solo a quien tiene sesión.
  if has_function_privilege('authenticated', 'retail.fn_bal_stock(date)', 'execute')
     or has_function_privilege('authenticated', 'retail.fn_presupuesto_vs_real_de(date,uuid,date,retail.fila_estado_resultados[],date,date,uuid)', 'execute')
     or not has_function_privilege('authenticated', 'retail.fn_estado_resultados(date,date,uuid)', 'execute')
     or has_function_privilege('anon', 'retail.fn_estado_resultados(date,date,uuid)', 'execute') then
    raise exception '20261223024000: los permisos de alguna de las tres funciones cambiaron.';
  end if;
end
$comprobar$;

reset lock_timeout;
select '20261223024000 · PARTE 1 · QUEDÓ BIEN: el estado de resultados, las metas del presupuesto y el valor del stock se calculan una vez' as resultado;

-- ===== PARTE 2 · Los dos índices de movimientos =====
-- Parciales: solo guardan las filas que tienen el dato, así que una venta o un movimiento de todos los días no los toca (`cambio_id`,
-- `transferencia_recepcion_id` y `anulado_en` nacen vacíos; una prenda se vende con su costo). DECIDÍ índices y no reescribir las funciones que
-- hacían la lectura completa (`fn_aliada_cambios`, `fn_a_prueba_cobrado_de`, `fn_asientos`, `fn_aliada_ventas`): el índice les sirve sin tocar su
-- texto, que muchas pruebas vuelven a pegar por ancla. DESCARTÉ `create index concurrently`: el SQL Editor pega todo en una transacción. SE
-- ROMPE SI la tabla está ocupada más de un segundo al pegar: esa parte corta sin aplicar nada y se repite.
set search_path = retail, public, extensions;
set lock_timeout = '1s';

-- Los cambios de prenda de una empresa aliada: `fn_aliada_cambios` busca las salidas de cada cambio (`m.cambio_id = …`) y, sin índice, leía
-- `movimientos` entera; el diario la llama seis veces por lectura.
create index if not exists movimientos_cambio_idx on retail.movimientos (cambio_id) where cambio_id is not null;
comment on index retail.movimientos_cambio_idx is
  'ADR-0761: las salidas de un cambio de prenda. Sin él, el diario de un mes leía movimientos entera seis veces (fn_aliada_cambios).';

-- Lo que llegó a una tienda desde el Taller: `fn_a_prueba_cobrado_de` cruza cada recepción con su movimiento y leía todos los movimientos
-- anteriores al corte para encontrar unas decenas.
create index if not exists movimientos_transferencia_recepcion_idx on retail.movimientos (transferencia_recepcion_id) where transferencia_recepcion_id is not null;
comment on index retail.movimientos_transferencia_recepcion_idx is
  'ADR-0761: el movimiento de cada recepción de un traslado. Sin él, lo que está a prueba se buscaba leyendo todos los movimientos (fn_a_prueba_cobrado_de).';

reset lock_timeout;
select '20261223024000 · PARTE 2 · QUEDÓ BIEN: los dos índices de movimientos están' as resultado;

-- ===== PARTE 3 · El índice de ventas =====
set search_path = retail, public, extensions;
set lock_timeout = '1s';

-- Las ventas anuladas en un rango: el diario (`fn_asientos`) y lo de las aliadas (`fn_aliada_ventas`) las buscan por la fecha en que se
-- anularon y leían `ventas` entera cada vez.
create index if not exists ventas_anulado_en_idx on retail.ventas (anulado_en) where anulado_en is not null;
comment on index retail.ventas_anulado_en_idx is
  'ADR-0761: las ventas anuladas por la fecha en que se anularon. Sin él, el diario leía ventas entera dos veces por lectura.';

reset lock_timeout;
select '20261223024000 · PARTE 3 · QUEDÓ BIEN: el índice de ventas está' as resultado;

-- ===== PARTE 4 · El índice de venta_items =====
set search_path = retail, public, extensions;
set lock_timeout = '1s';

-- Las líneas vendidas sin costo cargado: `fn_estado_resultados` las cuenta aparte (el margen sale inflado) y leía `venta_items` entera o, desde
-- la sexta llamada en una misma conexión, la buscaba venta por venta. Son pocas: con el índice, los dos planes leen solo esas.
create index if not exists venta_items_sin_costo_idx on retail.venta_items (venta_id) where costo_unitario = 0;
comment on index retail.venta_items_sin_costo_idx is
  'ADR-0761: las líneas vendidas sin costo cargado. Sin él, el estado de resultados leía venta_items entera (o venta por venta) para contarlas.';

do $comprobar_indices$
begin
  if to_regclass('retail.movimientos_cambio_idx') is null or to_regclass('retail.movimientos_transferencia_recepcion_idx') is null
     or to_regclass('retail.ventas_anulado_en_idx') is null or to_regclass('retail.venta_items_sin_costo_idx') is null then
    raise exception '20261223024000: falta alguno de los cuatro índices.';
  end if;
end
$comprobar_indices$;

reset lock_timeout;
select '20261223024000 · PARTE 4 · QUEDÓ BIEN: los cuatro índices están' as resultado;
