-- ============================================================================
-- 20261223031000 — Rendimiento, Análisis, el plan de campaña y la demanda por sede, bajo el tope de 8 s (ADR-0762)
--
-- EL PROBLEMA PRIMERO. En producción (`pg_stat_statements`, 40 días hasta el 2026-12-22; hallazgo H9 del informe
-- `docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`), con la base todavía chica:
--   fn_rendimiento_persona_dias   2,0 s de media, 7,3 s la peor, 38 mil bloques por llamada
--   fn_rendimiento_serie          1,6 s de media, 7,9 s la peor, 19 mil bloques
--   fn_analisis_sede              1,8 s de media, 7,6 s la peor, 28 mil bloques
--   fn_plan_compra                2,4 s de media, 5,9 s la peor, 34 mil bloques
--   fn_demanda_sede               2,2 s de media, 5,5 s la peor, 16 mil bloques
-- Pocos bloques y mucho tiempo: no es leer, es la MISMA pregunta hecha una vez por fila.
--
-- LAS CUATRO CAUSAS (medidas con `auto_explain` en una copia de main con un año de datos; planes en el ADR):
--   A. CLAURE línea por línea. `fn_item_es_de_claure(línea, sede, hora)` es `security definer` con `set search_path`: no se pliega en
--      la consulta, y por dentro vuelve a planificar `fn_empresa_casa_id()` y `fn_dueno_de_la_linea()` en cada llamada. Las dos de
--      Rendimiento la preguntan por cada línea de la ventana y Análisis por cada línea de TODA la historia de la sede. Es lo que
--      ADR-0658 ya arregló en el plan del piso, el plan de compra y la demanda; estas tres quedaron afuera.
--   B. La familia apagada (ADR-0377), prenda por prenda. `fn_categoria_entra_a_motores(categoría)` se preguntaba una vez por
--      producto o por talla (24 mil veces en Análisis y en la demanda; 18 mil en el plan de campaña, 3 mil en cada una de sus seis
--      sumas) cuando las categorías son 44.
--   C. Lo mismo calculado varias veces. El plan de campaña le pedía a `fn_lineas_de_claure` las líneas de CLAURE hasta seis veces
--      (dos por ventana: lo vendido con prenda y lo anotado «sin registrar»), con ventanas que se contienen unas a otras. Y la
--      demanda juntaba sus tres listas de grupos con LEFT JOIN por `is not distinct from`, que Postgres solo sabe cruzar fila contra
--      fila: con 1.946 grupos, 3,8 millones de comparaciones.
--   D. El plan genérico desde la sexta llamada (solo el plan de campaña). PL/pgSQL planifica a la medida las cinco primeras
--      llamadas de una conexión y desde la sexta puede pasar a un plan genérico, que no conoce las fechas de las ventanas: cree que
--      cada ventana trae un puñado de ventas y cruza fila por fila. Ocho llamadas seguidas en una sesión: 243 mil bloques en las
--      cinco primeras y 1,03 millones desde la sexta. PostgREST abre en promedio una conexión cada 7 peticiones (el informe): no toda
--      llamada llega a ser la sexta, pero en las conexiones que viven más, sí. Cuántas son en producción no se midió.
--
-- LO QUE HACE (reemplazos anclados; nada más cambia: ni la puerta, ni lo que se devuelve, ni los ajustes de las funciones):
--   1. `fn_rendimiento_serie` y `fn_rendimiento_persona_dias`: `and not fn_item_es_de_claure(…)` pasa a
--      `and vi.id not in (select … fn_lineas_de_claure(<su ventana>, <su sede>))`, la misma regla escrita para muchas líneas
--      (ADR-0658; `pnpm pruebas:lineas-de-claure` exige que las dos marquen las mismas líneas).
--   2. `fn_analisis_sede`: lo mismo, para toda la historia de la sede; y la familia apagada se pregunta una vez por categoría
--      (un CTE `fuera_de_motores` que las dos consultas leen).
--   3. `fn_plan_compra`: las líneas de CLAURE se piden UNA vez (dos, si la campaña empieza antes de los últimos 90 días) y la
--      familia apagada una vez por categoría; las nueve subconsultas leen esas listas. Y planifica siempre a la medida
--      (`plan_cache_mode = force_custom_plan`, como ya hace `fn_frescura_sede`): cuesta planificar la consulta en cada llamada.
--   4. `fn_demanda_sede`: la familia apagada una vez por categoría, y los grupos se juntan apilando y agrupando por la llave.
--
-- LA REGLA DE ADR-0377 SE CONSERVA. Las cuatro siguen preguntando `retail.fn_categoria_entra_a_motores(categoria_id)`, la única
-- regla: ahora una vez por categoría. Una prenda sin categoría sigue entrando (la regla responde «sí» sin dato).
--
-- MEDIDO el 2026-12-23 (main de ese día con la identidad de ADR-0755 ya puesta y el año sintético de `scripts/carga/01_volumen.sql`:
-- 6 tiendas, 24 mil tallas por tienda, 131 mil ventas, 407 mil movimientos; en la tienda donde opera la aliada, con la sesión de un
-- líder; antes → después, medianas de tres rondas intercaladas de ocho llamadas seguidas en una conexión. Los bloques, de la segunda
-- llamada en adelante, no dependen de la carga de la máquina; los milisegundos sí):
--   fn_rendimiento_serie(tienda, el mes)               349 ms y 133 mil bloques → 45 ms y 42 mil bloques
--   fn_rendimiento_persona_dias(tienda, dos meses)   1.059 ms y 305 mil bloques → 104 ms y 89 mil bloques
--   fn_analisis_sede(tienda)                         2.842 ms y 559 mil bloques → 938 ms y 144 mil bloques
--   fn_plan_compra(), llamadas 1 a 5                   519 ms y 243 mil bloques → 333 ms y 124 mil bloques
--   fn_plan_compra(), desde la sexta llamada         1.481 ms y 1,03 millones de bloques → 377 ms y 124 mil bloques
--   fn_demanda_sede(tienda, 28 días)                 1.516 ms y 215 mil bloques → 1.319 ms y 95 mil bloques
--
-- IDÉNTICO. `node scripts/pruebas/analisis_bajo_el_tope.mjs` deshace estos reemplazos dentro de una transacción y compara la
-- salida de antes con la de ahora (md5 de la salida ordenada) en una escena con todos los bordes —CLAURE antes y después de su
-- arranque, dueño por la salida del libro, familia apagada, prenda sin categoría, anotadas, lo pedido que no había, cambios y
-- devoluciones—, como líder y como integrante, y con su control: con la regla rota a propósito, la salida CAMBIA.
--
-- CANDADO. Corre primero: el md5 del cuerpo vivo de cada función tiene que ser el de main o el de este archivo; si no, aborta
-- todo diciendo cuál. Cada reemplazo es anclado: si su texto no está exactamente las veces dichas, aborta.
--
-- CÓMO SE PEGA EN PRODUCCIÓN — UNA SOLA EJECUCIÓN. Cinco `create or replace` (por los reemplazos) y un `alter function … set`: sin
-- tablas, sin políticas, sin disparadores; no toma ninguna tabla de la tienda. El archivo entero, con sus comentarios: los reemplazos y
-- el candado miran el texto exacto. Idempotente: se puede pegar dos veces. Termina con «QUEDÓ BIEN». Se pega ANTES o DESPUÉS de publicar
-- la web: la web no cambia. No depende de 20261223030000 ni de 20261223002000.
-- PARA VOLVER ATRÁS: `node scripts/pruebas/analisis_bajo_el_tope.mjs --volver-atras` imprime el SQL que deja las siete funciones de las dos
-- migraciones como estaban (no toca ninguna base); se pega de una vez y comprueba sus md5.
-- SE ROMPE SI:
--   · `fn_item_es_de_claure` cambia su regla de sede o de fecha y nadie cambia `fn_lineas_de_claure` (lo ataja `pruebas:lineas-de-claure`);
--   · un motor nuevo lee muchas líneas de venta y vuelve a preguntar CLAURE línea por línea, o la familia prenda por prenda;
--   · alguien cambia una de las tres ventanas del plan de campaña sin mirar el comentario de `v_claure_90`: la lista compartida solo
--     vale mientras la ventana de 30 días esté dentro de la de 90 y las dos terminen en `now()`;
--   · CLAURE vende más de 100 mil líneas en 90 días: la lista del plan de campaña ya no cabe en la tabla de hash (medido con
--     `work_mem` de 2 MB) y Postgres la recorrería entera por cada venta. Las seis tiendas del volumen juntas venden 64 mil.
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- ============================== CANDADO (corre primero) ==============================
do $candado$
declare r record; v_md5 text;
begin
  for r in select * from (values
    ('retail.fn_rendimiento_serie(uuid, date, date)', 'fef474e297309d0bbb16f34d91c577e7', '273760480968e8db0274e354a06d4c40'),
    ('retail.fn_rendimiento_persona_dias(uuid, date, date)', 'd83d1f4d64f9e6924d4a30c98ac831e5', '36256314639b5559daf9407667d2f23a'),
    ('retail.fn_analisis_sede(uuid)', '4c1e0ccf380cb42acd9825ac39893fff', '7ebe1d63e39d76806cfe9b5d5af72e04'),
    ('retail.fn_plan_compra(uuid)', 'b43d6631b4b0ff469ddf371d498772d2', '68d7598e8119bcf3049634528757e6c0'),
    ('retail.fn_demanda_sede(uuid, integer)', '71c9731baa28d85f2341798fd2186955', '432dfde938b6affc27348315411cd548')
  ) as t(firma, md5_main, md5_nuevo) loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(r.firma));
    if v_md5 is null then
      raise exception 'Falta %: esta migración no la crea, solo la parcha.', r.firma;
    end if;
    if v_md5 not in (r.md5_main, r.md5_nuevo) then
      raise exception '% tiene otro cuerpo en esta base (md5 %): no es el de main ni el de este archivo. Regenera los reemplazos desde su definición real antes de pegar.', r.firma, v_md5;
    end if;
  end loop;
  if to_regprocedure('retail.fn_lineas_de_claure(timestamptz, timestamptz, uuid)') is null then
    raise exception 'Falta retail.fn_lineas_de_claure: pega antes 20261113201000 (ADR-0658).';
  end if;
  if to_regprocedure('retail.fn_categoria_entra_a_motores(uuid)') is null then
    raise exception 'Falta retail.fn_categoria_entra_a_motores: pega antes 20261010231000 (ADR-0377).';
  end if;
end
$candado$;

-- Reemplazo anclado: el texto viejo tiene que estar exactamente las veces dichas; si el nuevo ya está, no hace nada.
create or replace function pg_temp.reemplazar(p_firma text, p_viejo text, p_nuevo text, p_veces integer)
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

-- ============================== 1. Rendimiento: la serie de la tienda y lo de cada persona por día (causa A) ==============================
-- La ventana es la que ya filtra cada consulta: desde las 00:00 de Lima de p_desde hasta las 00:00 del día siguiente a p_hasta.
select pg_temp.reemplazar('retail.fn_rendimiento_serie(uuid, date, date)',
$v$           and not retail.fn_item_es_de_claure(vi.id, vt.ubicacion_id, vt.created_at)
         group by 1
      ) v on v.dia = d::date$v$,
$n$           -- ADR-0762 (como ADR-0658): la misma regla que `fn_item_es_de_claure`, preguntada de una pasada para la ventana y la sede.
           and vi.id not in (select l from retail.fn_lineas_de_claure((p_desde::timestamp at time zone 'America/Lima'), ((p_hasta + 1)::timestamp at time zone 'America/Lima'), p_ubicacion_id) l)
         group by 1
      ) v on v.dia = d::date$n$,
1);

select pg_temp.reemplazar('retail.fn_rendimiento_persona_dias(uuid, date, date)',
$v$         and not retail.fn_item_es_de_claure(vi.id, vt.ubicacion_id, vt.created_at)
       group by 1, 2$v$,
$n$         -- ADR-0762 (como ADR-0658): la misma regla que `fn_item_es_de_claure`, preguntada de una pasada para la ventana y la sede.
         and vi.id not in (select l from retail.fn_lineas_de_claure((p_desde::timestamp at time zone 'America/Lima'), ((p_hasta + 1)::timestamp at time zone 'America/Lima'), p_ubicacion_id) l)
       group by 1, 2$n$,
1);

-- ============================== 2. Análisis de la sede (causas A y B) ==============================
-- Tres pasos: la línea de CLAURE, el CTE con las categorías de una familia apagada, y las dos consultas que lo leen.
select pg_temp.reemplazar('retail.fn_analisis_sede(uuid)',
$v$        -- ADR-0560 (6d): lo vendido de CLAURE no es de CAYLA.
        and not retail.fn_item_es_de_claure(vi.id, v.ubicacion_id, v.created_at)$v$,
$n$        -- ADR-0560 (6d): lo vendido de CLAURE no es de CAYLA. ADR-0762 (como ADR-0658): la misma regla que `fn_item_es_de_claure`,
        -- preguntada de una pasada para toda la historia de esta sede (solo la sede donde opera una aliada busca el dueño de sus líneas).
        and vi.id not in (select l from retail.fn_lineas_de_claure('-infinity', 'infinity', p_ubicacion_id) l)$n$,
1);

select pg_temp.reemplazar('retail.fn_analisis_sede(uuid)',
$v$  return (
    with existencias as materialized ($v$,
$n$  return (
    with fuera_de_motores as materialized (
      -- ADR-0762 (rendimiento). La regla de ADR-0377, preguntada UNA vez por categoría y no una vez por prenda: aquí quedan las categorías
      -- de una familia apagada. Una prenda sin categoría entra, como siempre (la regla responde «sí» sin dato).
      select c.id from retail.categorias c where not retail.fn_categoria_entra_a_motores(c.id)
    ),
    existencias as materialized ($n$,
1);

select pg_temp.reemplazar('retail.fn_analisis_sede(uuid)',
$v$        and retail.fn_categoria_entra_a_motores(pr.categoria_id)
$v$,
$n$        and not exists (select 1 from fuera_de_motores fm where fm.id = pr.categoria_id)
$n$,
2);

-- ============================== 3. El plan de campaña (causas B, C y D) ==============================
-- Siete pasos: las cuatro listas (declaradas y calculadas una vez) y las nueve subconsultas que las leen. Y un ajuste.
select pg_temp.reemplazar('retail.fn_plan_compra(uuid)',
$v$  v_30_desde timestamptz := now() - interval '30 days';
begin$v$,
$n$  v_30_desde timestamptz := now() - interval '30 days';
  -- ADR-0762 (rendimiento). Lo que antes se preguntaba una vez por subconsulta (CLAURE, hasta seis veces) o una vez por prenda (la
  -- familia apagada), preguntado UNA vez y guardado:
  v_claure_90 uuid[];         -- las líneas de CLAURE de los últimos 90 días
  v_claure_30 uuid[];         -- las de los últimos 30 días
  v_claure_campana uuid[];    -- las de las fechas de la campaña
  v_fuera_de_motores uuid[];  -- las categorías de una familia apagada (ADR-0377)
begin$n$,
1);

select pg_temp.reemplazar('retail.fn_plan_compra(uuid)',
$v$  v_hasta_ts := ((v_plan.hasta + 1)::timestamp at time zone 'America/Lima');
$v$,
$n$  v_hasta_ts := ((v_plan.hasta + 1)::timestamp at time zone 'America/Lima');

  -- ADR-0762. `fn_lineas_de_claure(desde, hasta)` marca una línea si su venta cae en [desde, hasta), en una sede de CLAURE, desde el
  -- arranque de su cuenta, y su dueño es CLAURE. Por eso, para una venta que YA está dentro de la ventana que mira una consulta, da igual
  -- preguntar con esa ventana o con una más ancha que la contenga: la línea está en las dos listas o en ninguna.
  --   · La de 30 días está dentro de la de 90: usa la misma lista.
  --   · Si la campaña empieza dentro de los últimos 90 días, UNA lista hasta el fin de la campaña (o hasta ahora, lo que sea después)
  --     sirve a las tres. Si empieza antes, la campaña lleva su propia lista: una sola lista desde su inicio leería meses de más.
  if v_desde_ts >= v_curva_desde then
    v_claure_90 := array(select l from retail.fn_lineas_de_claure(v_curva_desde, greatest(now(), v_hasta_ts)) l);
    v_claure_campana := v_claure_90;
  else
    v_claure_90 := array(select l from retail.fn_lineas_de_claure(v_curva_desde, now()) l);
    v_claure_campana := array(select l from retail.fn_lineas_de_claure(v_desde_ts, v_hasta_ts) l);
  end if;
  v_claure_30 := v_claure_90;
  -- La regla de ADR-0377, preguntada una vez por categoría. Una prenda sin categoría entra, como siempre (la regla responde «sí» sin dato).
  v_fuera_de_motores := array(select c.id from retail.categorias c where not retail.fn_categoria_entra_a_motores(c.id));
$n$,
1);

select pg_temp.reemplazar('retail.fn_plan_compra(uuid)',
$v$and vi.id not in (select l from retail.fn_lineas_de_claure(v_curva_desde, now()) l)$v$,
$n$and vi.id not in (select unnest(v_claure_90))$n$,
2);

select pg_temp.reemplazar('retail.fn_plan_compra(uuid)',
$v$and vi.id not in (select l from retail.fn_lineas_de_claure(v_desde_ts, v_hasta_ts) l)$v$,
$n$and vi.id not in (select unnest(v_claure_campana))$n$,
2);

select pg_temp.reemplazar('retail.fn_plan_compra(uuid)',
$v$and vi.id not in (select l from retail.fn_lineas_de_claure(v_30_desde, now()) l)$v$,
$n$and vi.id not in (select unnest(v_claure_30))$n$,
2);

select pg_temp.reemplazar('retail.fn_plan_compra(uuid)',
$v$retail.fn_categoria_entra_a_motores(pr.categoria_id)$v$,
$n$(pr.categoria_id is null or pr.categoria_id <> all(v_fuera_de_motores))$n$,
6);

select pg_temp.reemplazar('retail.fn_plan_compra(uuid)',
$v$retail.fn_categoria_entra_a_motores(p.categoria_id)$v$,
$n$(p.categoria_id is null or p.categoria_id <> all(v_fuera_de_motores))$n$,
3);

-- 3b. El plan de campaña planifica SIEMPRE a la medida (causa D). Medido en la copia con un año de datos, ocho llamadas seguidas en
-- una misma sesión, ya con los reemplazos de arriba: 124 mil bloques en las cinco primeras y 972 mil desde la sexta (0,30 s y 0,45 s);
-- con este ajuste, las ocho leen 124 mil. No toca el cuerpo ni la respuesta.
alter function retail.fn_plan_compra(uuid) set plan_cache_mode = 'force_custom_plan';

-- ============================== 4. La demanda por sede (causas B y C) ==============================
-- Cuatro pasos: el CTE de la familia apagada, las tres consultas que lo leen, y los grupos apilados y agrupados.
select pg_temp.reemplazar('retail.fn_demanda_sede(uuid, integer)',
$v$  return (
    with existencias as materialized ($v$,
$n$  return (
    with fuera_de_motores as materialized (
      -- ADR-0762 (rendimiento). La regla de ADR-0377, preguntada UNA vez por categoría y no una vez por prenda: aquí quedan las categorías
      -- de una familia apagada. Una prenda sin categoría entra, como siempre (la regla responde «sí» sin dato).
      select c.id from retail.categorias c where not retail.fn_categoria_entra_a_motores(c.id)
    ),
    existencias as materialized ($n$,
1);

select pg_temp.reemplazar('retail.fn_demanda_sede(uuid, integer)',
$v$         and retail.fn_categoria_entra_a_motores(pr.categoria_id)
$v$,
$n$         and not exists (select 1 from fuera_de_motores fm where fm.id = pr.categoria_id)
$n$,
2);

select pg_temp.reemplazar('retail.fn_demanda_sede(uuid, integer)',
$v$         and retail.fn_categoria_entra_a_motores(p.categoria_id)
$v$,
$n$         and not exists (select 1 from fuera_de_motores fm where fm.id = p.categoria_id)
$n$,
1);

select pg_temp.reemplazar('retail.fn_demanda_sede(uuid, integer)',
$v$    grupos as (
      -- Todo grupo con ventas anotadas o con alguna prenda colgada. (Postgres no admite `is not distinct from` en un FULL JOIN:
      -- se junta la lista de llaves y se cuelgan las dos cifras con LEFT JOIN.)
      select k.categoria_id, k.talla_id, k.familia_color,
             coalesce(a.anotadas, 0) as anotadas,
             coalesce(pe.perdidas, 0) as perdidas,
             coalesce(g.dias_alguna_expuesta, 0) as dias_alguna_expuesta
        from (select categoria_id, talla_id, familia_color from anotadas
              union
              select categoria_id, talla_id, familia_color from perdidas
              union
              select categoria_id, talla_id, familia_color from grupo_dias) k
        left join perdidas pe
          on pe.categoria_id is not distinct from k.categoria_id
         and pe.talla_id is not distinct from k.talla_id
         and pe.familia_color is not distinct from k.familia_color
        left join anotadas a
          on a.categoria_id is not distinct from k.categoria_id
         and a.talla_id is not distinct from k.talla_id
         and a.familia_color is not distinct from k.familia_color
        left join grupo_dias g
          on g.categoria_id is not distinct from k.categoria_id
         and g.talla_id is not distinct from k.talla_id
         and g.familia_color is not distinct from k.familia_color
    )$v$,
$n$    grupos as (
      -- Todo grupo con ventas anotadas, con algo que se pidió y no había, o con alguna prenda colgada.
      -- ADR-0762 (rendimiento). Las tres listas traen una fila por grupo: se apilan y se agrupan por la llave. `group by` trata dos
      -- vacíos como iguales, igual que el `is not distinct from` de antes, pero lo resuelve con una tabla de hash. Antes eran tres
      -- LEFT JOIN por `is not distinct from`, que Postgres solo sabe cruzar fila contra fila: con 1.946 grupos, 3,8 millones de
      -- comparaciones (1,1 s medido).
      select k.categoria_id, k.talla_id, k.familia_color,
             coalesce(max(k.anotadas), 0) as anotadas,
             coalesce(max(k.perdidas), 0) as perdidas,
             coalesce(max(k.dias_alguna_expuesta), 0) as dias_alguna_expuesta
        from (select categoria_id, talla_id, familia_color, anotadas, null::integer as perdidas, null::integer as dias_alguna_expuesta from anotadas
              union all
              select categoria_id, talla_id, familia_color, null::integer, perdidas, null::integer from perdidas
              union all
              select categoria_id, talla_id, familia_color, null::integer, null::integer, dias_alguna_expuesta from grupo_dias) k
       group by k.categoria_id, k.talla_id, k.familia_color
    )$n$,
1);

-- ============================== COMPROBAR ==============================
do $comprobar$
declare r record; v_md5 text; v_def text; v_n integer;
begin
  for r in select * from (values
    -- firma · md5 nuevo · veces que queda `fn_lineas_de_claure(` · veces que queda `fn_categoria_entra_a_motores(`
    ('retail.fn_rendimiento_serie(uuid, date, date)', '273760480968e8db0274e354a06d4c40', 1, 0),
    ('retail.fn_rendimiento_persona_dias(uuid, date, date)', '36256314639b5559daf9407667d2f23a', 1, 0),
    ('retail.fn_analisis_sede(uuid)', '7ebe1d63e39d76806cfe9b5d5af72e04', 1, 1),
    ('retail.fn_plan_compra(uuid)', '68d7598e8119bcf3049634528757e6c0', 3, 2),
    ('retail.fn_demanda_sede(uuid, integer)', '432dfde938b6affc27348315411cd548', 2, 1)
  ) as t(firma, md5_nuevo, veces_claure, veces_familia) loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(r.firma));
    if v_md5 is distinct from r.md5_nuevo then
      raise exception '20261223031000: % no quedó como se esperaba (md5 %). No se cambió nada: pega el archivo entero, con sus comentarios.', r.firma, v_md5;
    end if;
    v_def := pg_get_functiondef(r.firma::regprocedure);
    -- Ninguna vuelve a preguntar CLAURE línea por línea…
    if position('fn_item_es_de_claure(' in v_def) > 0 then
      raise exception '20261223031000: % sigue preguntando CLAURE línea por línea.', r.firma;
    end if;
    v_n := (length(v_def) - length(replace(v_def, 'retail.fn_lineas_de_claure(', ''))) / length('retail.fn_lineas_de_claure(');
    if v_n <> r.veces_claure then
      raise exception '20261223031000: % debía preguntar CLAURE de una pasada % veces y lo hace %.', r.firma, r.veces_claure, v_n;
    end if;
    -- …ni la familia apagada prenda por prenda: la regla de ADR-0377 queda preguntada por categoría.
    v_n := (length(v_def) - length(replace(v_def, 'retail.fn_categoria_entra_a_motores(', ''))) / length('retail.fn_categoria_entra_a_motores(');
    if v_n <> r.veces_familia then
      raise exception '20261223031000: % debía preguntar la familia por categoría % veces y lo hace %.', r.firma, r.veces_familia, v_n;
    end if;
    if position('fn_categoria_entra_a_motores(pr.categoria_id)' in v_def) > 0 or position('fn_categoria_entra_a_motores(p.categoria_id)' in v_def) > 0 then
      raise exception '20261223031000: % sigue preguntando la familia prenda por prenda.', r.firma;
    end if;
  end loop;
  -- El plan de campaña planifica siempre a la medida (causa D).
  if not exists (select 1 from pg_proc p where p.oid = 'retail.fn_plan_compra(uuid)'::regprocedure
                    and 'plan_cache_mode=force_custom_plan' = any (p.proconfig)) then
    raise exception '20261223031000: fn_plan_compra no quedó planificando a la medida.';
  end if;
end
$comprobar$;

reset lock_timeout;

select '20261223031000 · QUEDÓ BIEN: Rendimiento, Análisis, el plan de campaña y la demanda preguntan CLAURE y la familia una vez, no por fila; el plan de campaña planifica a la medida' as resultado;
