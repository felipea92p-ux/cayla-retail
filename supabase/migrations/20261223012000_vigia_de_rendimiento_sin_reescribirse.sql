-- ADR-0757, parte 3: el vigía de rendimiento deja de reescribirse (hallazgo H10 del informe del 2026-12-22).
--
-- EL PROBLEMA. `retail.fn_foto_rendimiento()` (ADR-0656) corre cada hora y, en 40 días de producción, lleva 936 llamadas, 691 MB de
-- registro de escritura y 4,3 MB de archivos temporales por llamada. Tres causas, una por pieza:
--   · La memoria de trabajo (`rendimiento_estado`, 1.153 filas) se borraba ENTERA y se volvía a insertar en cada foto: 982 mil
--     inserciones y otros tantos borrados, aunque de una hora a otra solo cambian las consultas que se usaron.
--   · La lectura de `pg_stat_statements` (5.000 consultas con su texto) no cabe en los 4 MB de memoria de trabajo de la sesión y se va a
--     un archivo temporal; y además se copiaba a una tabla temporal, que se crea y se borra del catálogo en cada llamada.
--   · La historia (`rendimiento_fotos`) crece unas 2.400 filas por día y nadie la recorta: 97 mil filas y 30 MB, ya la tabla más pesada
--     de la base, a ~0,75 MB por día.
--   Y un hueco: el servicio de tiempo real (`realtime.list_changes`) es el 13 % del tiempo de la base y no salía en el vigía, porque lo
--   corre un rol de Supabase y su consulta no nombra a `retail`.
--
-- LO QUE HACE (dos partes, que se pegan por separado y en orden; ninguna crea políticas):
--   PARTE 1 · las tablas: `rendimiento_corridas` gana `compactada_en`, y el candado del `rol` de `rendimiento_fotos` deja pasar al rol que
--             corre el tiempo real (solo para lo que se llama `realtime_…`). Son dos `alter` cortos sobre tablas que solo usa el vigía.
--   PARTE 2 · las funciones:
--     1. `fn_foto_rendimiento()` lee `pg_stat_statements` UNA vez y, en una sola sentencia, guarda la foto y pone al día la memoria EN EL
--        LUGAR: cambia las filas cuyas cifras cambiaron, agrega las nuevas y quita las que `pg_stat_statements` ya no tiene. Sin tabla
--        temporal, y con memoria de trabajo propia (32 MB) para que la lectura no vaya a disco. La memoria queda EXACTAMENTE igual que
--        con el algoritmo de antes (lo leído en esta foto): lo que cambia es cuánto se escribe para llegar ahí.
--     2. Mide también las funciones del esquema `realtime` que alguien llama de entrada (`realtime.list_changes`), con el nombre
--        `realtime_<función>` y el rol que la corre. Lo de siempre (una app que toca `retail`) se nombra igual que antes.
--     3. `fn_rendimiento_compactar(días)`: la RETENCIÓN. Deja el detalle por hora de los últimos 30 días y, de ahí para atrás, UNA FILA POR
--        DÍA por función o tabla y rol. La llama la foto de cada hora, de a 3 días por llamada como mucho.
--
-- LA RETENCIÓN BORRA TELEMETRÍA VIEJA, A PROPÓSITO. No es un dato del negocio: son mediciones de cuánto tardó cada función, que se
-- pueden perder sin que cambie una venta ni un stock (la regla «nunca borres datos» de CLAUDE.md habla de `movimientos` y de los
-- catálogos con historial). Lo que se pierde de un día de hace más de 30: EL DETALLE POR HORA. Lo que se conserva, exacto: las llamadas,
-- los milisegundos, las filas y los bloques del día (son sumas), el récord del día (`ms_max`, el mayor) y de cuándo a cuándo cubre. La
-- media del día sale de esas sumas. `fn_rendimiento_antes_despues` no cambia: lee las mismas columnas. Para un pegado de hace más de
-- 30 días, el día del pegado ya no se puede partir en «antes» y «después» (su fila cruza el momento del pegado y queda fuera de los dos
-- lados, como ya pasaba con la hora del pegado); para uno de los últimos 30 días, con su ventana dentro de esos 30 días, nada cambia.
-- La primera corrida compacta lo que haya de más de 30 días (en producción, al 2026-12-22, unos 9 días, del orden de 22 mil filas por
-- hora: el ADR trae la consulta para contarlo antes de pegar), 3 días por hora.
--
-- DECIDÍ:
--   · Marcar lo compactado en la CORRIDA (`rendimiento_corridas.compactada_en`) y no en cada fila: la corrida es una fila por hora, las
--     fotos son cien. Las filas del día cuelgan de la última corrida de ese día; las demás corridas se quedan (dicen que el vigía corrió).
--   · El día es el de Lima, por la hora en que se tomó la foto.
--   · Una consulta que ya existía cuando se tomó la foto anterior y que la memoria no conocía (como `realtime.list_changes` el día que
--     se pega esto) NO deja fila esa primera vez: solo entra a la memoria. Si la dejara, esa hora cargaría con todo lo que la consulta
--     acumuló desde que empezó a contar (40 días en una hora). Una consulta de verdad nueva (empezó a contar después de la foto
--     anterior) se sigue contando entera, como siempre.
--   · La compactación corre dentro de la foto y sin red: si fallara, falla la foto entera y lo dice el aviso de siempre (Sentry). La foto
--     siguiente cubre el tramo, así que no se pierde medición; un vigía que deja de compactar en silencio sería volver al problema.
-- DESCARTÉ:
--   · Borrar las fotos viejas sin resumir: se perdería la comparación de un pegado de hace dos meses.
--   · Particionar `rendimiento_fotos` por mes: con menos de cien mil filas no gana nada (ADR-0656 y el informe, sección 5).
--   · Guardar el texto o el `queryid` de `realtime.list_changes`: el vigía guarda solo nombres y números (ADR-0656), también aquí.
-- SE ROMPE SI: Supabase cambia el nombre del esquema `realtime` o deja de llamar a sus funciones de entrada (dejaría de salir, sin
--   error); o alguien lee `rendimiento_fotos` esperando una fila por hora en fechas de hace más de 30 días (encuentra una por día: lo
--   dice `rendimiento_corridas.compactada_en`).
--
-- PRODUCCIÓN. Dos partes, cada una con `lock_timeout` de 3 s; si dice «lock timeout», se repite ESA parte. Idempotentes. La PARTE 2
-- lleva candado md5 (ADR-0622): si `fn_foto_rendimiento` no tiene en la base el cuerpo de main (20261113233000) ni el de este archivo,
-- aborta sin cambiar nada. No depende de la web: la ruta del cron lee las mismas claves de la respuesta. Para deshacerla: volver a
-- pegar 20261113233000 y `drop function retail.fn_rendimiento_compactar(integer)` (lo ya compactado no vuelve a tener su detalle).

-- ===== PARTE 1 · las tablas =====
set lock_timeout = '3s';

alter table retail.rendimiento_corridas
  add column if not exists compactada_en timestamptz;
comment on column retail.rendimiento_corridas.compactada_en is
  'ADR-0757: cuándo se compactó el día de esta corrida. Vacío: sus fotos están por hora, como se tomaron. Con fecha: las fotos de ese día son una fila por función o tabla y rol, y cuelgan de la última corrida del día (las demás corridas del día ya no tienen fotos).';
create index if not exists rendimiento_corridas_por_compactar on retail.rendimiento_corridas (hecha_en) where compactada_en is null;
comment on column retail.rendimiento_corridas.consultas is
  'ADR-0656: consultas que el vigía midió en esa foto (las de una app que toca retail y, desde ADR-0757, las del servicio de tiempo real).';

-- El rol que corre el tiempo real es de Supabase (`supabase_admin` o el que sea): pasa, pero solo para lo que se llama `realtime_…`.
-- Lo demás sigue igual: ni `postgres` (el SQL Editor y las migraciones) ni los roles internos de Supabase.
alter table retail.rendimiento_fotos
  drop constraint if exists rendimiento_fotos_rol_check,
  add constraint rendimiento_fotos_rol_check check (nombre like 'realtime\_%' or (rol <> 'postgres' and rol !~ '^supabase_'));

reset lock_timeout;

-- ===== PARTE 2 · las funciones =====
set lock_timeout = '3s';

-- CANDADO (corre primero). `fn_foto_rendimiento` se reescribe entera desde su cuerpo de main: si en la base es otro, no se pisa.
do $candado$
declare
  v_md5 text := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('retail.fn_foto_rendimiento()'));
begin
  if v_md5 is null then
    raise exception 'retail.fn_foto_rendimiento() no existe en esta base: pega antes el vigía de rendimiento (20261113194000 y 20261113233000).';
  end if;
  if v_md5 not in ('0075576a589a47e0ce80188bc6214bed', 'cb0d8f772f92f652adf0de8534bb9ed8') then
    raise exception 'retail.fn_foto_rendimiento() tiene otro cuerpo en esta base (md5 %): no es el de main ni el de este archivo. Reescríbela desde su definición real antes de pegar.', v_md5;
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'retail' and table_name = 'rendimiento_corridas' and column_name = 'compactada_en') then
    raise exception 'Falta la PARTE 1 de esta migración (rendimiento_corridas.compactada_en): pégala antes.';
  end if;
end
$candado$;

-- ---------- La retención ----------
-- Compacta los días de hace más de 30 (hora de Lima) que todavía están por hora, del más viejo al más nuevo y `p_dias` por llamada
-- como mucho (la primera vez hay varios juntos, y la foto corre con el tope de 8 s de PostgREST). Por cada día: su fila por función o
-- tabla y rol queda colgada de la ÚLTIMA corrida del día (se cambia la que ya estaba, se agrega la que falta) y las fotos de las demás
-- corridas se borran. BORRA TELEMETRÍA VIEJA A PROPÓSITO (ver el encabezado): el detalle por hora de hace más de 30 días.
create or replace function retail.fn_rendimiento_compactar(p_dias integer default 3)
returns integer
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_rol text := nullif(auth.role(), '');
  v_corte date := (now() at time zone 'America/Lima')::date - 30;
  v_dia date;
  v_ultima bigint;
  v_n integer := 0;
begin
  if not (v_rol is not distinct from 'service_role' or (v_rol is null and session_user in ('postgres', 'supabase_admin'))) then
    raise exception 'La historia del vigía de rendimiento solo la compacta el trabajo programado.' using errcode = '42501';
  end if;
  for v_dia in
    select distinct (c.hecha_en at time zone 'America/Lima')::date
      from retail.rendimiento_corridas c
     where c.compactada_en is null
       and c.hecha_en < (v_corte::timestamp at time zone 'America/Lima')
     order by 1
     limit greatest(coalesce(p_dias, 3), 1)
  loop
    v_ultima := (select max(c.id) from retail.rendimiento_corridas c
                  where c.compactada_en is null and (c.hecha_en at time zone 'America/Lima')::date = v_dia);
    -- La fila del día, por función o tabla y rol: las sumas del día, el récord del día y de cuándo a cuándo cubre.
    insert into retail.rendimiento_fotos as d (corrida_id, desde, hasta, nombre, tipo, rol, llamadas, ms_total, ms_media, ms_max, filas,
                                               bloques_compartidos, bloques_disco)
    select v_ultima, min(f.desde), max(f.hasta), f.nombre, f.tipo, f.rol,
           sum(f.llamadas), sum(f.ms_total), round(sum(f.ms_total) / sum(f.llamadas), 3), max(f.ms_max), sum(f.filas),
           sum(f.bloques_compartidos), sum(f.bloques_disco)
      from retail.rendimiento_fotos f
      join retail.rendimiento_corridas c on c.id = f.corrida_id
     where c.compactada_en is null and (c.hecha_en at time zone 'America/Lima')::date = v_dia
     group by f.nombre, f.tipo, f.rol
    on conflict (corrida_id, nombre, tipo, rol) do update
      set desde = excluded.desde, hasta = excluded.hasta, llamadas = excluded.llamadas, ms_total = excluded.ms_total,
          ms_media = excluded.ms_media, ms_max = excluded.ms_max, filas = excluded.filas,
          bloques_compartidos = excluded.bloques_compartidos, bloques_disco = excluded.bloques_disco
    where (d.desde, d.hasta, d.llamadas, d.ms_total, d.ms_media, d.ms_max, d.filas, d.bloques_compartidos, d.bloques_disco)
          is distinct from
          (excluded.desde, excluded.hasta, excluded.llamadas, excluded.ms_total, excluded.ms_media, excluded.ms_max, excluded.filas,
           excluded.bloques_compartidos, excluded.bloques_disco);
    -- El detalle por hora de ese día (las fotos de sus otras corridas) se borra: ya está sumado en la fila del día.
    delete from retail.rendimiento_fotos f
     using retail.rendimiento_corridas c
     where c.id = f.corrida_id and c.id <> v_ultima
       and c.compactada_en is null and (c.hecha_en at time zone 'America/Lima')::date = v_dia;
    update retail.rendimiento_corridas c set compactada_en = now()
     where c.compactada_en is null and (c.hecha_en at time zone 'America/Lima')::date = v_dia;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
comment on function retail.fn_rendimiento_compactar(integer) is
  'ADR-0757: la retención del vigía de rendimiento. Deja por hora los últimos 30 días y, de ahí para atrás, una fila por día por función o tabla y rol (sumas exactas; se pierde el detalle por hora). Devuelve cuántos días compactó. Solo la llave de servicio o postgres sin sesión.';
revoke all on function retail.fn_rendimiento_compactar(integer) from public, anon, authenticated;
grant execute on function retail.fn_rendimiento_compactar(integer) to service_role;

-- ---------- Tomar la foto ----------
create or replace function retail.fn_foto_rendimiento()
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
set work_mem = '32MB'
as $$
declare
  v_rol text := nullif(auth.role(), '');
  v_ahora timestamptz := clock_timestamp();
  v_reinicio timestamptz;
  v_descartadas bigint;
  v_anterior_en timestamptz;
  v_anterior_reinicio timestamptz;
  v_de_cero boolean;
  v_desde timestamptz;
  v_corrida bigint;
  v_consultas integer;
  v_filas integer;
  v_memoria integer;
  v_compactados integer;
begin
  -- Solo el trabajo programado (llave de servicio) o el SQL Editor (postgres SIN sesión de nadie). `is not distinct from`: con un
  -- `=`, un rol nulo daría null y el candado quedaría abierto. Una cuenta con sesión (aunque sea Admin) no la toma: no es suya.
  if not (v_rol is not distinct from 'service_role' or (v_rol is null and session_user in ('postgres', 'supabase_admin'))) then
    raise exception 'La foto de rendimiento solo la toma el trabajo programado.' using errcode = '42501';
  end if;
  -- Un reintento del trabajo programado mientras la anterior sigue: la segunda vuelve sin hacer nada.
  if not pg_try_advisory_xact_lock(hashtext('retail.fn_foto_rendimiento')) then
    return jsonb_build_object('ok', false, 'motivo', 'ya_corriendo');
  end if;

  for v_reinicio, v_descartadas in select i.stats_reset, i.dealloc from extensions.pg_stat_statements_info() i loop
    exit;
  end loop;
  for v_anterior_en, v_anterior_reinicio in
    select c.hecha_en, c.reinicio from retail.rendimiento_corridas c order by c.id desc limit 1
  loop
    exit;
  end loop;

  -- Sin foto anterior, o con un reinicio en medio, lo que hay en pg_stat_statements es todo de después del reinicio: se cuenta
  -- entero, desde el reinicio. Nunca se resta contra una foto de antes del reinicio (daría negativos o, peor, números chicos falsos).
  v_de_cero := v_anterior_en is null or v_anterior_reinicio is distinct from v_reinicio;
  v_desde := case when v_de_cero then least(coalesce(v_reinicio, v_ahora), v_ahora) else least(v_anterior_en, v_ahora) end;

  -- UNA sentencia: lo de ahora se lee una sola vez de pg_stat_statements (`ahora`), y de esa misma lectura salen la corrida, las
  -- fotos (la resta contra la memoria de la foto anterior) y la memoria nueva. Todas las piezas ven la memoria como estaba ANTES de
  -- esta sentencia. `to_jsonb(s)` lee `stats_since` sin nombrarla: con un pg_stat_statements anterior a 1.11, la función igual corre.
  with ahora as materialized (
         select s.userid::text || ':' || s.queryid::text || ':' || s.toplevel::text as entrada,
                case when x.de_retail then coalesce(x.funcion, x.tabla) else 'realtime_' || lower(x.de_realtime) end as nombre,
                case when not x.de_retail or x.funcion is not null then 'funcion' else 'tabla' end as tipo,
                r.rolname::text as rol,
                s.calls as llamadas,
                s.total_exec_time as ms_total,
                s.max_exec_time as ms_max,
                s.rows as filas,
                s.shared_blks_hit + s.shared_blks_read as bloques_compartidos,
                s.shared_blks_read as bloques_disco,
                (to_jsonb(s) ->> 'stats_since')::timestamptz as cuenta_desde
           from extensions.pg_stat_statements s
           join pg_catalog.pg_roles r on r.oid = s.userid
          cross join lateral (
            select y.funcion, y.tabla, y.de_realtime,
                   -- Lo de siempre: una app (ni `postgres` ni un rol interno de Supabase) que llama una función o toca una tabla de retail.
                   (s.query ~ '\mretail"?\.' and r.rolname <> 'postgres' and r.rolname !~ '^supabase_'
                    and coalesce(y.funcion, y.tabla) is not null) as de_retail
              from (select (regexp_match(s.query, '\mretail"?\."?([a-z0-9_]+)"?\s*\(', 'i'))[1] as funcion,
                           (regexp_match(s.query, '\m(?:from|join|into|update)\s+"?retail"?\."?([a-z0-9_]+)"?', 'i'))[1] as tabla,
                           -- ADR-0757: una función del servicio de tiempo real llamada de entrada (`realtime.list_changes`), la corra quien la corra.
                           (regexp_match(s.query, '\mrealtime"?\."?([a-z0-9_]+)"?\s*\(', 'i'))[1] as de_realtime) y
          ) x
          where s.dbid = (select d.oid from pg_catalog.pg_database d where d.datname = pg_catalog.current_database())
            and s.toplevel
            and s.query ~* '^\s*(with|select|insert|update|delete|call)\M'
            and (x.de_retail or x.de_realtime is not null)),
       corrida as (
         insert into retail.rendimiento_corridas (hecha_en, desde, reinicio, arranco_de_cero, consultas, descartadas)
         select v_ahora, v_desde, v_reinicio, v_de_cero, (select count(*) from ahora), v_descartadas
         returning id),
       -- La resta, consulta por consulta. Una consulta cuenta ENTERA (no se resta) si: se arrancó de cero, no estaba en la foto
       -- anterior, empezó a contar de nuevo (`stats_since` distinto) o tiene menos llamadas que antes (se tiró y se volvió a crear sin
       -- `stats_since`). Y NO deja fila esta vez si ya existía cuando se tomó la foto anterior y la memoria no la conocía (el vigía
       -- empezó a medirla ahora): se sabe cuánto lleva, no cuánto hizo en este tramo.
       fotos as (
         insert into retail.rendimiento_fotos (corrida_id, desde, hasta, nombre, tipo, rol, llamadas, ms_total, ms_media, ms_max, filas,
                                               bloques_compartidos, bloques_disco)
         select (select c.id from corrida c), v_desde, v_ahora, d.nombre, d.tipo, d.rol,
                sum(d.llamadas),
                round(sum(d.ms_total)::numeric, 3),
                round((sum(d.ms_total) / sum(d.llamadas))::numeric, 3),
                round(max(d.record)::numeric, 3),
                sum(d.filas),
                sum(d.bloques_compartidos),
                sum(d.bloques_disco)
           from (
             select a.nombre, a.tipo, a.rol,
                    case when n.entera then a.llamadas else a.llamadas - e.llamadas end as llamadas,
                    case when n.entera then a.ms_total else greatest(a.ms_total - e.ms_total, 0) end as ms_total,
                    case when n.entera then a.filas else greatest(a.filas - e.filas, 0) end as filas,
                    case when n.entera then a.bloques_compartidos else greatest(a.bloques_compartidos - e.bloques_compartidos, 0) end
                      as bloques_compartidos,
                    case when n.entera then a.bloques_disco else greatest(a.bloques_disco - e.bloques_disco, 0) end as bloques_disco,
                    case when n.entera then a.ms_max when a.ms_max > e.ms_max then a.ms_max end as record
               from ahora a
               left join retail.rendimiento_estado e on e.entrada = a.entrada
              cross join lateral (
                select v_de_cero
                       or e.entrada is null
                       or a.cuenta_desde is distinct from e.cuenta_desde
                       or a.llamadas < e.llamadas as entera
              ) n
              where v_de_cero
                 or e.entrada is not null
                 or a.cuenta_desde is null
                 or a.cuenta_desde >= v_anterior_en
           ) d
          group by d.nombre, d.tipo, d.rol
         having sum(d.llamadas) > 0
         returning 1),
       -- La memoria nueva es exactamente lo leído en esta foto, como siempre; pero EN EL LUGAR: se cambia la fila cuyas cifras
       -- cambiaron, se agrega la consulta nueva y se quita la que pg_stat_statements ya no tiene (si vuelve, cuenta entera). Cada
       -- sentencia lleva su `where`: las sesiones de PostgREST cargan `safeupdate` (20261113233000).
       cambia as (
         update retail.rendimiento_estado e
            set nombre = a.nombre, tipo = a.tipo, rol = a.rol, llamadas = a.llamadas, ms_total = a.ms_total, ms_max = a.ms_max,
                filas = a.filas, bloques_compartidos = a.bloques_compartidos, bloques_disco = a.bloques_disco, cuenta_desde = a.cuenta_desde
           from ahora a
          where e.entrada = a.entrada
            and (e.nombre, e.tipo, e.rol, e.llamadas, e.ms_total, e.ms_max, e.filas, e.bloques_compartidos, e.bloques_disco, e.cuenta_desde)
                is distinct from
                (a.nombre, a.tipo, a.rol, a.llamadas, a.ms_total, a.ms_max, a.filas, a.bloques_compartidos, a.bloques_disco, a.cuenta_desde)
         returning 1),
       sale as (
         delete from retail.rendimiento_estado e
          where not exists (select 1 from ahora a where a.entrada = e.entrada)
         returning 1),
       entra as (
         insert into retail.rendimiento_estado (entrada, nombre, tipo, rol, llamadas, ms_total, ms_max, filas, bloques_compartidos,
                                                bloques_disco, cuenta_desde)
         select a.entrada, a.nombre, a.tipo, a.rol, a.llamadas, a.ms_total, a.ms_max, a.filas, a.bloques_compartidos, a.bloques_disco,
                a.cuenta_desde
           from ahora a
          where not exists (select 1 from retail.rendimiento_estado e where e.entrada = a.entrada)
         returning 1)
  select (select c.id from corrida c), (select count(*) from ahora), (select count(*) from fotos),
         (select count(*) from cambia) + (select count(*) from sale) + (select count(*) from entra)
    into v_corrida, v_consultas, v_filas, v_memoria;

  -- La retención: los días de hace más de 30 que sigan por hora pasan a una fila por día (de a 3 días por foto).
  v_compactados := retail.fn_rendimiento_compactar(3);

  return jsonb_build_object(
    'ok', true,
    'corrida_id', v_corrida,
    'desde', v_desde,
    'hasta', v_ahora,
    'arranco_de_cero', v_de_cero,
    'consultas', v_consultas,
    'filas', v_filas,
    'descartadas', v_descartadas,
    'memoria', v_memoria,
    'compactados', v_compactados
  );
end;
$$;

comment on function retail.fn_foto_rendimiento() is
  'ADR-0656: toma la foto horaria de pg_stat_statements (diferencias contra la anterior, por función o tabla de retail y por rol). Nunca reinicia nada. ADR-0757: pone al día su memoria en el lugar (solo lo que cambió), mide también realtime.list_changes y compacta lo de hace más de 30 días. Solo el trabajo programado (llave de servicio) o postgres sin sesión. Sin DELETE ni UPDATE sin WHERE: las sesiones de PostgREST cargan safeupdate.';
comment on table retail.rendimiento_estado is
  'ADR-0656: memoria de trabajo del vigía de rendimiento (los acumulados de la foto anterior, para restar). ADR-0757: cada foto la pone al día en el lugar (cambia, agrega o quita solo lo que cambió); la historia está en rendimiento_fotos.';
comment on table retail.rendimiento_fotos is
  'ADR-0656: lo que costó cada función o tabla de retail en cada tramo del vigía (diferencias contra la foto anterior, no acumulados). Solo nombres y números: nunca el texto de una consulta. ADR-0757: por hora los últimos 30 días; de ahí para atrás, una fila por día (rendimiento_corridas.compactada_en). Incluye realtime_<función>: lo que cuesta el servicio de tiempo real.';

revoke all on function retail.fn_foto_rendimiento() from public, anon, authenticated;
grant execute on function retail.fn_foto_rendimiento() to service_role;

-- ¿SE PEGÓ ENTERO? Esta es la ÚLTIMA instrucción del archivo. Si no ves «QUEDÓ BIEN», el texto se pegó cortado: es seguro volver a pegarlo.
select '20261223012000 · el vigía de rendimiento sin reescribirse' as migracion,
       case when position('ahora as materialized' in pg_get_functiondef('retail.fn_foto_rendimiento()'::regprocedure)) > 0
             and to_regprocedure('retail.fn_rendimiento_compactar(integer)') is not null
             and (select 'work_mem=32MB' = any (p.proconfig) from pg_proc p where p.oid = 'retail.fn_foto_rendimiento()'::regprocedure)
             and has_function_privilege('service_role', 'retail.fn_rendimiento_compactar(integer)', 'execute')
             and not has_function_privilege('authenticated', 'retail.fn_rendimiento_compactar(integer)', 'execute')
             and not has_function_privilege('authenticated', 'retail.fn_foto_rendimiento()', 'execute')
             and not has_function_privilege('anon', 'retail.fn_foto_rendimiento()', 'execute')
            then 'QUEDÓ BIEN' else 'REVISAR: la foto o la retención no quedaron como se esperaba' end as resultado;

reset lock_timeout;
