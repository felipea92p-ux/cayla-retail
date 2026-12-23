-- ============================================================================
-- 20261223032000_higiene_de_indices.sql — CAYLA V2 · Higiene de índices (ADR-0763)
--
-- Hallazgo H13 del informe de rendimiento (docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md).
--
-- EL PROBLEMA PRIMERO.
--   1. `retail.trafico_web` (los pasos de la tienda online, ADR-0495) se lee SIEMPRE por un rango de fechas (`ocurrio_en`): Tienda web ▸
--      Tráfico la lee 22 veces por apertura (hoy, ayer, 28 días, el mes, 90 días, los 180 días de antes y los últimos 5 minutos). Su
--      índice por fecha era un BRIN, que guarda un mínimo y un máximo por cada 128 páginas: con las ~140 páginas de hoy eso es la tabla
--      entera, y Postgres prefiere recorrerla. Medido en producción del 12-nov al 22-dic de 2026: 21.432 recorridos completos (120
--      millones de filas leídas), 160 búsquedas por índice y CERO usos del BRIN.
--   2. Al medirlo salió otra causa, más grande que el índice. Postgres guarda el plan de cada consulta de una función por conexión:
--      las primeras 5 veces lo arma con las fechas que le pasan y desde la sexta puede quedarse con un plan «genérico», armado sin
--      conocerlas. Para `resumen_trafico_web` ese plan supone que cada ventana trae un puñado de filas y cruza todo con bucles anidados.
--      Medido en una copia local con el tamaño de hoy (11,8 mil filas), llamando 8 veces seguidas en una conexión: de la 1 a la 5, 21
--      recorridos por llamada y de 0,15 a 0,2 s; desde la 6, 172 recorridos y de 0,7 a 0,9 s. Los 138 recorridos por apertura que da
--      producción (21.432 entre 155 lecturas de la llave) no cuadran con planes a la medida (21) y sí con una mezcla de los dos.
--      Y con el B-tree solo, sin más, el plan genérico es PEOR: 4.725 búsquedas y de 6 a 8 s por llamada, porque ahora tiene un
--      índice barato que repetir dentro del bucle. El índice no se puede pegar sin el punto 1 de «Qué hace».
--   3. `retail.produccion_fases` tiene dos índices con las mismas columnas `(produccion_id, secuencia)`: el de la restricción única
--      `produccion_fases_secuencia_unica` y `produccion_fases_orden_idx`, que nació en la misma migración (20261014154000). El segundo no
--      agrega nada: toda búsqueda y todo orden que sirve uno lo sirve el otro, y cada fase nueva se anotaba en los dos.
--
-- QUÉ HACE, en este orden (el ajuste de la función va ANTES que el índice: así ni a medio pegar existe el índice sin el ajuste)
--   1. `resumen_trafico_web` arma su plan en cada llamada con las fechas que le pasan (`plan_cache_mode = force_custom_plan`, solo
--      dentro de esa función). No cambia su cuerpo, su firma, sus permisos ni lo que devuelve.
--   2. Crea `retail.trafico_web_por_fecha`, un B-tree en `(ocurrio_en)`, y quita el BRIN `retail.trafico_web_cuando`.
--   3. Quita `retail.produccion_fases_orden_idx`, después de comprobar que el índice único es su gemelo exacto y está sano.
--
-- DECIDÍ
--   · Un B-tree simple en `(ocurrio_en)`. Todas las lecturas de la tabla filtran por un rango de esa columna
--     (`fn_trafico_web_personas`, `fn_trafico_web_prendas` y tres consultas de `resumen_trafico_web`); el paso (`paso = 0`, `in (2, 3)`,
--     `between 1 and 4`) se filtra después, sobre las filas del rango. Como la tabla solo se agrega y llega en orden de tiempo, las filas
--     de un rango están juntas: el índice lee las páginas de ese rango y nada más. Además el planificador lee en él la fecha más nueva
--     de verdad: el día que la tabla todavía no se midió ya no se calcula en «1 fila» (el corte del 2026-11-18, 20261119002000).
--   · Planes a la medida en `resumen_trafico_web`, en la misma migración que el índice. Lo que cambia de una llamada a otra son las
--     fechas, y de ellas depende todo (un día son 250 filas; 180 días, 45 mil): un plan que no las conoce no sirve. Se paga planificar
--     en cada llamada, que es lo que ya hacen las 5 primeras de cada conexión (está dentro de sus 0,2 s).
--   · Quitar el BRIN. Con el B-tree al lado y el costo de página de producción (`random_page_cost = 1.1`), el planificador no lo eligió
--     ni una vez en ninguna de las formas medidas (el tamaño de hoy, 500 mil filas al ritmo de hoy y 500 mil filas en un año).
--   · Que la migración compruebe antes de quitar: si el índice único de `produccion_fases` no es el gemelo exacto y válido, o si ya hay
--     un `trafico_web_por_fecha` que es otra cosa, aborta con un mensaje y no cambia nada.
--
-- DESCARTÉ
--   · El índice solo, sin tocar la función: es una regresión medida (ver el punto 2 del problema).
--   · Un segundo índice `(visitante, ocurrio_en)` para que los bucles del plan genérico salgan baratos: es acomodar la base a un plan
--     que parte de un cálculo equivocado; con planes a la medida esos cruces se hacen con una sola pasada por el rango.
--   · Afinar el BRIN (rangos de 8 páginas y resumen automático). En su mejor caso lee casi lo mismo que el B-tree y pesa 40 kB contra
--     11 MB con 500 mil filas, pero un rango que todavía no se resumió se lee SIEMPRE entero y el planificador no lo sabe; quién resume y
--     cuándo depende de la aspiradora automática, que en una tabla que solo se agrega pasa cada +20 % de filas. Los 11 MB no pesan en una
--     base de 235 MB que cabe cuatro veces en memoria.
--   · Un índice `(ocurrio_en, paso)`, uno parcial por paso, o uno que cubra `visitante`: las filas del rango ya están juntas en la tabla,
--     así que filtrar el paso dentro del índice no ahorra páginas; y leer solo el índice pide que la aspiradora haya marcado las páginas,
--     que es justo lo que no pasa con las filas de hoy.
--   · Dejar los dos índices por fecha: es un índice más que mantener en cada paso anotado y una decisión más para el planificador. Con el
--     costo de página de fábrica (4, el del Postgres local) eligió el BRIN para 28 días con el tamaño de hoy y leyó la tabla entera
--     (134 bloques contra 87 del B-tree solo).
--   · Quitar el índice único y quedarse con el otro: el único es el que impide dos fases en el mismo lugar de la ruta de una orden.
--
-- SE ROMPE SI
--   · Alguien reescribe `resumen_trafico_web` con `create or replace` y no repite `set plan_cache_mode = force_custom_plan`: la función
--     vuelve al plan genérico desde la sexta llamada de cada conexión. `scripts/pruebas/higiene_de_indices.mjs` la llama 7 veces
--     seguidas y sale en rojo.
--   · Alguien cambia las lecturas para que dejen de filtrar por `ocurrio_en` (por ejemplo, por `visitante` a secas): este índice no las
--     sirve. La misma prueba lee los planes de la función con la tabla crecida y sale en rojo.
--   · El tráfico crece unas 5 veces y las ventanas largas (90 y 180 días) pasan a ser media tabla: ahí un BRIN recién resumido lee
--     menos bloques que el B-tree, que además lee sus hojas (17.732 contra 23.548 por apertura con 500 mil filas en un año, y 1,4 s
--     contra unos 2; con el 10 % del BRIN sin resumir, lo mismo que el B-tree). Si un día pesa, el BRIN se vuelve a crear en un segundo.
--
-- QUÉ NO HACE. No toca filas, cuerpos de función, políticas ni permisos, y no cambia ninguna respuesta: solo por dónde lee Postgres y
-- cuándo arma el plan.
--
-- CÓMO SE PEGA EN PRODUCCIÓN. Entera, de una vez: no crea políticas ni disparadores (no toma las tablas de `auth` ni de `storage`,
-- ADR-0195). Toma por unos milisegundos `trafico_web` y `produccion_fases` en exclusiva (quitar un índice lo pide); si alguien las tiene
-- ocupadas más de 3 s, falla sin cambiar nada y se vuelve a pegar. Se puede pegar dos veces: la segunda no encuentra nada que hacer. No
-- depende de la web ni la web de ella.
-- Para volver atrás, en este orden (el índice se va antes que el ajuste; el ajuste se puede dejar aunque se quite el índice):
--   create index if not exists trafico_web_cuando on retail.trafico_web using brin (ocurrio_en);
--   drop index if exists retail.trafico_web_por_fecha;
--   alter function retail.resumen_trafico_web(date, date, text, text, date, date, timestamptz) reset plan_cache_mode;
--   create index if not exists produccion_fases_orden_idx on retail.produccion_fases (produccion_id, secuencia);
-- ============================================================================
set lock_timeout = '3s';

-- ---------- 1. Tráfico: la pantalla arma su plan con las fechas de cada llamada ----------

-- Va primero: con el índice puesto y sin este ajuste, la sexta llamada de una conexión es más lenta que hoy.
-- Solo dentro de esta función (y de lo que ella llama): `fn_trafico_web_personas` y `fn_trafico_web_prendas` se abren dentro de sus
-- consultas, así que quedan cubiertas. No es `create or replace`: el cuerpo, `security definer`, `search_path = retail, public` y los
-- permisos quedan como están. Si la función de 7 parámetros no existe, esto falla y no se aplica nada de la migración.
alter function retail.resumen_trafico_web(date, date, text, text, date, date, timestamptz) set plan_cache_mode = force_custom_plan;

-- ---------- 2. Tráfico de la tienda web: el índice por fecha ----------

-- Si ya existe algo llamado `trafico_web_por_fecha` y no es el B-tree por `(ocurrio_en)`, `create index if not exists` lo dejaría pasar
-- en silencio y la tabla se quedaría sin índice por fecha al quitar el BRIN. Se comprueba antes de tocar los índices.
do $$
declare
  v_nuevo oid := to_regclass('retail.trafico_web_por_fecha');
begin
  if v_nuevo is not null and not exists (
    select 1
    from pg_index i
    join pg_class c on c.oid = i.indexrelid
    join pg_am a on a.oid = c.relam
    where i.indexrelid = v_nuevo
      and i.indrelid = 'retail.trafico_web'::regclass
      and a.amname = 'btree'
      and i.indisvalid and i.indisready
      and i.indpred is null and i.indexprs is null
      and i.indnatts = 1
      and i.indkey[0] = (select t.attnum from pg_attribute t where t.attrelid = i.indrelid and t.attname = 'ocurrio_en')
  ) then
    raise exception 'Higiene de índices (ADR-0763): ya existe retail.trafico_web_por_fecha y no es el B-tree por (ocurrio_en) de retail.trafico_web. No se cambia nada: mira qué es antes de volver a pegar.';
  end if;
end
$$;

-- Primero el que pide el candado más fuerte, así la transacción no lo sube a mitad de camino.
drop index if exists retail.trafico_web_cuando;

create index if not exists trafico_web_por_fecha on retail.trafico_web (ocurrio_en);

comment on index retail.trafico_web_por_fecha is
  'Tienda web ▸ Tráfico (ADR-0495, ADR-0763): toda lectura de retail.trafico_web filtra por un rango de ocurrio_en (fn_trafico_web_personas, fn_trafico_web_prendas, resumen_trafico_web). Reemplaza al BRIN trafico_web_cuando, que tuvo cero usos.';

-- ---------- 3. Fases de una orden de producción: el índice repetido ----------

-- Solo se quita el gemelo si el único sigue ahí, es válido y es EXACTAMENTE igual (método, columnas, orden, clases y sin condición), y
-- si nada se apoya en el que se va. En la segunda pegada el gemelo ya no está y no hay nada que comprobar.
do $$
declare
  v_gemelo oid := to_regclass('retail.produccion_fases_orden_idx');
  v_unico oid := to_regclass('retail.produccion_fases_secuencia_unica');
begin
  if v_gemelo is null then
    return;
  end if;
  if v_unico is null or not exists (
    select 1
    from pg_index u
    join pg_index g on g.indexrelid = v_gemelo
    join pg_class cu on cu.oid = u.indexrelid
    join pg_class cg on cg.oid = g.indexrelid
    where u.indexrelid = v_unico
      and u.indrelid = 'retail.produccion_fases'::regclass
      and g.indrelid = u.indrelid
      and u.indisunique and u.indisvalid and u.indisready and u.indimmediate
      and cu.relam = cg.relam
      and u.indnatts = g.indnatts and u.indnkeyatts = g.indnkeyatts
      and u.indkey = g.indkey and u.indclass = g.indclass and u.indcollation = g.indcollation and u.indoption = g.indoption
      and u.indpred is null and g.indpred is null
      and u.indexprs is null and g.indexprs is null
  ) then
    raise exception 'Higiene de índices (ADR-0763): retail.produccion_fases_secuencia_unica no es el gemelo único, válido y exacto de retail.produccion_fases_orden_idx. No se quita nada: mira los índices de retail.produccion_fases antes de volver a pegar.';
  end if;
  if exists (select 1 from pg_constraint c where c.conindid = v_gemelo)
     or exists (select 1 from pg_index g where g.indexrelid = v_gemelo and (g.indisclustered or g.indisreplident)) then
    raise exception 'Higiene de índices (ADR-0763): algo se apoya en retail.produccion_fases_orden_idx (una restricción, un cluster o la identidad de réplica). No se quita nada.';
  end if;
end
$$;

drop index if exists retail.produccion_fases_orden_idx;

reset lock_timeout;
