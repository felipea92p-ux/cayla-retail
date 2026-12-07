-- ============================================================================
-- 20261205153000_resumen_desempata_por_orden.sql — CAYLA V2 (2026-12-05; ADR-0113, ADR-0121, ADR-0614, ADR-0734 decisión 8)
-- Resumen y Comparar períodos leen el libro del costo en el orden en que LLEGARON las filas, no por la hora en que empezó cada transacción.
--
-- EL PROBLEMA PRIMERO. `fn_resumen_variantes` (Resumen de Inventario) y `fn_resumen_comparacion` (Comparar períodos) dicen si el costo de
-- cada talla es «oficial» (sale del libro `costo_historial`) o «alterado» (alguien lo movió por fuera del libro). Para eso toman la última
-- fila del libro (`ultimo`, que tiene que coincidir con `variantes.costo`) y revisan que cada fila empiece donde terminó la anterior
-- (`cadena_rota`). Las dos lecturas ordenaban por `created_at` y desempataban por `id`. Pero `created_at` es la hora en que EMPEZÓ la
-- transacción (`now()`) y el `id` es un uuid al azar. Una compra que trae dos líneas de la misma talla (dos facturas) escribe dos filas con la
-- misma hora: 15 → 20 y 20 → 25. La mitad de las veces el uuid las ponía al revés: la última fila parecía la de 20 y la cadena parecía rota
-- (la de 15 → 20 «venía» después de la de 25), y la talla salía «alterado» con un costo que es oficial. Lo mismo con dos compras de la misma
-- talla que se cruzan: la que empezó antes espera el candado de la talla y escribe después, con una hora anterior.
--
-- DECIDÍ: ordenar las dos lecturas por `orden` (la identidad que ADR-0614 agregó porque `created_at` no alcanza): `ultimo` es la fila de mayor
--   `orden` y la cadena se revisa de `orden` en `orden`. Es la regla de 20261205143000 (`fn_costo_variante_al`), de 20261205150000 (el reparto
--   de la carga inicial, PR #2105) y de ADR-0734, decisión 8 (en revisión en la rama `claude/business-units-empresa-40d327`). Las dos
--   lecturas cambian juntas, en UN reemplazo anclado por función: si
--   cambiara una sola, la última fila y la cadena se leerían en dos órdenes distintos y la misma talla podría salir «oficial» en una y
--   «alterado» en la otra.
-- DESCARTÉ: (1) `order by created_at, orden` (desempatar por `orden`). Arregla el empate dentro de una compra, pero no el cruce de dos: la fila
--   que llegó segunda tiene la hora anterior y la cadena se seguiría viendo rota. Es lo que ADR-0734 descartó, con el mismo argumento.
--   (2) Recrear las dos funciones enteras desde su última migración: son 440 y 333 líneas que otras migraciones ya parcharon, y la de
--   producción de `fn_resumen_comparacion` no es letra por letra la de main (un comentario de dos líneas en `permiso`). Recrearlas pisaría lo
--   que cambió en vivo; el reemplazo anclado (ADR-0377) toca solo estas líneas y se niega si no las encuentra exactamente una vez.
-- SE ROMPE SI: (1) alguien escribe en el libro sin tomar antes el candado de la talla (`for no key update` en `variantes`): dos filas podrían
--   llegar en un orden y encadenarse en otro, y la talla saldría «alterado». Hoy los dos que escriben el libro (`fn_recalcular_costo_variante`,
--   `fn_revertir_costo_de_entrada`) lo toman antes de leer el costo. (2) La secuencia `costo_historial_orden_seq` pasa a `cache` mayor que 1:
--   cada sesión guardaría su tanda de números y la que llega después podría sacar un `orden` menor (hoy es 1, comprobado en producción).
--   (3) Alguien rehace el bloque `costo_hist` de una de las dos funciones antes de pegar esto: el ancla no aparece, la migración se niega y no
--   queda a medias (todo va en una transacción).
--
-- CUÁNTO MUEVE (producción, solo lectura, 2026-12-05): ninguna talla cambia de estado. De las 1,045 tallas con libro, 49 salen «alterado», 989
-- «oficial» y 7 «sin_costo», con la lectura vieja y con la nueva: hoy el libro no tiene dos filas de una misma talla con la misma hora ni una
-- fila que llegó después con una hora anterior. Los 49 «alterado» son reales y esto no los toca: 48 tienen la cadena rota entre dos compras
-- y 1 tiene un costo que no es el de su última fila (backlog de esta rama). Cambia lo que venga: la próxima compra con dos líneas de la misma
-- talla deja de salir «alterado» la mitad de las veces. Re-medido el 2026-12-07: 1,114 tallas con libro, 49 / 1,058 / 7, ninguna cambia.
--
-- CONTRATO (Liskov)
--   PROMETE: el mismo `estado_costo` de siempre (oficial, alterado, sin_costo, declarado), con la última fila y la cadena leídas en el orden en
--            que llegaron. Nada más cambia: ni las firmas, ni las columnas, ni quién las puede llamar (`create or replace` conserva los
--            permisos y el comentario de cada función).
--   ASUME:   que, en una misma talla, `orden` crece en el orden en que llegan las filas (identidad con cache 1 y el candado de los escritores).
--   NO HACE: no toca el libro ni cómo se calcula el costo; no cambia `fn_costo_de_la_prenda` ni su familia (ver backlog de esta rama).
--
-- PRODUCCIÓN. Una sola parte, re-ejecutable: dos reemplazos anclados sobre la definición viva, sin tablas, políticas ni disparadores (ADR-0195
-- no aplica). Sin parches vivos pendientes: `fn_resumen_variantes` es la misma que main y `fn_resumen_comparacion` difiere de main solo en un
-- comentario fuera del ancla. Si `p_nuevo` ya está, el reemplazo no hace nada. La web no cambia: se pega antes o después de publicar.
-- ANTES DE PEGAR (solo lectura):
--   select md5(prosrc) from pg_proc where oid = 'retail.fn_resumen_variantes(uuid,integer,date,date,date,date)'::regprocedure;
--     → 48840d9e6eaacd968cbfb2d7565c15fa
--   select md5(prosrc) from pg_proc where oid = 'retail.fn_resumen_comparacion(uuid,date,date,date,date)'::regprocedure;
--     → d53001005fbaaa62cb867f72ef7b82b9
--   (si alguna da otro, alguien la cambió: no pegues y avisa).
-- VERIFICACIÓN (solo lectura, tras pegar):
--   select proname, position('order by h.orden desc' in prosrc) > 0 and position('partition by ch.variante_id order by ch.orden)' in prosrc) > 0
--          and position('h.created_at desc' in prosrc) = 0
--     from pg_proc where pronamespace = 'retail'::regnamespace and proname in ('fn_resumen_variantes', 'fn_resumen_comparacion');   → t, t
--   y las consultas de ANTES DE PEGAR → 17bd0ba9a2e32cd28eafafdf99d0ff8b (variantes) y 96a92aa86834c64ff4b8799e2f36415d (comparacion).
--   Medido en producción el 2026-12-05 con `md5(replace(prosrc, <ancla>, <reemplazo>))` en un select. En una base con todas las migraciones
--   (el CI) `fn_resumen_comparacion` queda en 1cc1b2665716ce2582d7cbda0fc543eb: difiere de producción solo en el comentario de `permiso`.
-- CÓMO SE DESHACE: pegar este mismo archivo con los dos textos de cada `reemplazar_anclado` intercambiados (el nuevo como ancla, el viejo como
-- reemplazo).
-- ============================================================================

set lock_timeout = '3s';

-- Reemplaza `p_viejo` por `p_nuevo` en la función viva; `p_viejo` tiene que aparecer exactamente una vez. Si `p_nuevo` ya está, no hace nada.
create or replace function pg_temp.reemplazar_anclado(p_firma text, p_viejo text, p_nuevo text)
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
  if v_n <> 1 then
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaba 1). Regenera el reemplazo desde su definición real.',
      p_firma, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- Resumen de Inventario: la última fila y la cadena del libro, en el orden en que LLEGARON.
select pg_temp.reemplazar_anclado(
  'retail.fn_resumen_variantes(uuid,integer,date,date,date,date)',
  $v$    (array_agg(h.costo_resultante order by h.created_at desc, h.id desc))[1] as ultimo,
    coalesce(bool_or(h.previo is not null and h.costo_anterior is distinct from h.previo), false) as cadena_rota
  from (
    select ch.*, lag(ch.costo_resultante) over (partition by ch.variante_id order by ch.created_at, ch.id) as previo$v$,
  $v$    -- 20261205153000: el libro, en el orden en que LLEGARON las filas (`orden`). `created_at` es la hora en que empezó la transacción: empata entre las líneas de una compra y se cruza entre dos compras de la misma talla.
    (array_agg(h.costo_resultante order by h.orden desc))[1] as ultimo,
    coalesce(bool_or(h.previo is not null and h.costo_anterior is distinct from h.previo), false) as cadena_rota
  from (
    select ch.*, lag(ch.costo_resultante) over (partition by ch.variante_id order by ch.orden) as previo$v$
);

-- Comparar períodos: la misma lectura, el mismo orden.
select pg_temp.reemplazar_anclado(
  'retail.fn_resumen_comparacion(uuid,date,date,date,date)',
  $v$    (array_agg(h.costo_resultante order by h.created_at desc, h.id desc))[1] as ultimo,
    coalesce(bool_or(h.previo is not null and h.costo_anterior is distinct from h.previo), false) as cadena_rota
  from (
    select ch.*, lag(ch.costo_resultante) over (partition by ch.variante_id order by ch.created_at, ch.id) as previo$v$,
  $v$    -- 20261205153000: el libro, en el orden en que LLEGARON las filas (`orden`). `created_at` es la hora en que empezó la transacción: empata entre las líneas de una compra y se cruza entre dos compras de la misma talla.
    (array_agg(h.costo_resultante order by h.orden desc))[1] as ultimo,
    coalesce(bool_or(h.previo is not null and h.costo_anterior is distinct from h.previo), false) as cadena_rota
  from (
    select ch.*, lag(ch.costo_resultante) over (partition by ch.variante_id order by ch.orden) as previo$v$
);

reset lock_timeout;
