-- ADR-0757, parte 2: la foto del diario escribe solo lo que cambió (hallazgo H10 del informe del 2026-12-22).
--
-- EL PROBLEMA. `tomar_foto_diario(mes)` (ADR-0633) rehace la foto de un mes BORRANDO todas sus líneas y volviéndolas a insertar, aunque
-- el diario de ese mes no haya cambiado en nada. La llama `rehacer_fotos_diario` cada 5 minutos para los meses con una marca de
-- vencimiento, y cada madrugada (4:00 de Lima) para TODOS, cambie algo o no. En 40 días de producción: 11.626 llamadas, 1,6 GB de
-- registro de escritura (WAL), y una tabla de 22 mil líneas con 4,9 millones de inserciones y otros tantos borrados. Ese volumen es el
-- que Realtime decodifica, el que se archiva para los respaldos y el que el autovacuum tiene que limpiar. Medido en una copia con un año
-- de operación (12 meses, 617 mil líneas): la vuelta de la madrugada borra 617 mil líneas e inserta 617 mil (1,86 millones de registros,
-- 262 MB) aunque no haya cambiado nada, y una sola venta del mes pasado reescribe su mes entero (54 mil y 54 mil, 25,6 MB).
--
-- LO QUE HACE (una sola parte; ninguna tabla cambia, ninguna lectora se toca):
--   1. `tomar_foto_diario(mes)` arma el diario del mes UNA vez, lo compara con lo guardado y escribe solo la diferencia: agrega las
--      líneas nuevas, cambia en su lugar las que son la misma línea con otro monto o glosa, y quita las que ya no van. Si no hay
--      diferencia, no escribe nada: ni una línea, ni la fila de `diario_fotos`.
--   2. `rehacer_fotos_diario(todas)`: el mismo protocolo de 20261109184000 (candado para una sola vuelta a la vez, la marca más alta
--      anotada al empezar, se borran solo las marcas que vio). Su respuesta suma cuántos meses cambiaron y cuántas líneas escribió.
--
-- DECIDÍ:
--   · Comparar por el TEXTO de la fila entera (`row(…)::text`) y no con `except`: `10.5` y `10.50` son iguales para Postgres pero no son
--     el mismo texto, y la foto tiene que quedar idéntica, carácter por carácter, a la que deja el algoritmo de antes (que guarda lo que
--     `fn_asientos` devuelve, con su escala). Las líneas repetidas se cuentan (una línea que aparece dos veces en el diario queda dos
--     veces en la foto).
--   · «La misma línea» para cambiarla en su lugar es la que comparte fecha, sede, asiento, regla, cuenta y origen: lo que cambia es el
--     debe, el haber o la glosa. Así un cambio no toca la columna del índice (`mes, fecha`).
--   · Una comprobación al final de cada mes, barata y sin ordenar: la cuenta y la suma de las huellas de las filas guardadas tienen que
--     ser las del diario recién armado. Si no lo son, la función ABORTA sin guardar nada (la foto queda como estaba; si tenía una marca,
--     sigue vencida y `fn_diario` arma ese mes en vivo, como siempre). Es dinero: una foto mal comparada no se guarda.
--   · La huella de `diario_fotos` (la de `fn_diario_linea_texto`, ordenada) se vuelve a calcular solo cuando algo cambió: nadie la lee
--     para decidir nada, y calcularla cuesta ordenar todas las líneas del mes.
--   · `tomar_foto_diario` toma un candado por mes (espera, no rebota): hoy dos tomas del mismo mes a la vez (el cron y alguien que la
--     llama a mano con la llave de servicio) podían dejar las líneas duplicadas; así la segunda espera a la primera y no encuentra nada
--     que cambiar.
--   · `diario_fotos.tomada_en` pasa a decir cuándo se ESCRIBIÓ la foto por última vez. No lo lee ninguna función ni pantalla.
--   · 32 MB de memoria de trabajo propia (en la definición de la función): un mes se compara sin archivos temporales. Con los 4 MB de
--     la sesión, la vuelta de 12 meses escribía 1,5 GB de temporales (medido); con 32 MB, ninguno.
-- DESCARTÉ:
--   · Una tabla temporal para el diario recién armado: crearla y borrarla escribe en el catálogo en cada llamada (una corrida donde nada
--     cambió seguiría escribiendo). Todo va en UNA sentencia con CTE: `fn_asientos` se llama una vez.
--   · No recalcular la madrugada si no hay marcas: la vuelta de las 4:00 existe justamente para lo que ninguna marca ve (una regla del
--     diario que depende del día, una tabla que se escapó de la vigilancia). Se sigue armando todo; lo que cambia es que ya no escribe.
--   · `merge … when not matched by source`: necesita una llave para emparejar, y esta tabla no la tiene (ni se le agrega: no se rediseña).
-- SE ROMPE SI: alguien escribe en `diario_foto_lineas` mientras se compara (solo la escriben estas dos funciones, con sus candados); o
--   `fn_asientos` devuelve una columna más (la foto y esta comparación nombran sus diez columnas: habría que sumarla en las dos).
--
-- PRODUCCIÓN. Una sola parte: dos `create or replace function` y un comentario. Sin tablas, sin políticas, sin disparadores. Idempotente.
-- Lleva candado md5 (ADR-0622): si alguna de las dos funciones no tiene en la base el cuerpo de main ni el de este archivo, aborta sin
-- cambiar nada y dice cuál. No depende de la web: las rutas del cron llaman a `rehacer_fotos_diario` igual que antes y leen las mismas
-- claves de su respuesta. Para deshacerla: volver a pegar las dos funciones de 20261109180000 y 20261109184000.

set lock_timeout = '3s';

-- ============================== CANDADO (corre primero) ==============================
do $candado$
declare
  r record;
  v_md5 text;
begin
  for r in select * from (values
    ('retail.tomar_foto_diario(date)', '3032482e8c1da3ebd015208f112c8e9e', '61c3ff7b118b905603ad5e69ab6828dc'),
    ('retail.rehacer_fotos_diario(boolean)', '5ccf4f82f634776f406f866cacd18129', '8ac094a448b9258375229bba187fe079')
  ) as t(firma, md5_main, md5_nuevo) loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(r.firma));
    if v_md5 is null then
      raise exception '% no existe en esta base: pega antes la foto del diario (20261109180000 a 20261109184000).', r.firma;
    end if;
    if v_md5 not in (r.md5_main, r.md5_nuevo) then
      raise exception '% tiene otro cuerpo en esta base (md5 %): no es el de main ni el de este archivo. Reescríbela desde su definición real antes de pegar.', r.firma, v_md5;
    end if;
  end loop;
end
$candado$;

-- ============================== 1. Tomar la foto de un mes: solo la diferencia ==============================
create or replace function retail.tomar_foto_diario(p_mes date)
returns jsonb
language plpgsql
volatile
security definer
set search_path = retail, public, extensions
set work_mem = '32MB'
as $$
declare
  v_mes date := date_trunc('month', p_mes)::date;
  v_fin date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_n integer;
  v_suma numeric;
  v_agregadas integer;
  v_cambiadas integer;
  v_quitadas integer;
  v_guardadas integer;
  v_suma_guardada numeric;
  v_foto retail.diario_fotos%rowtype;
  v_huella text;
  v_planilla text;
  v_escribio boolean := false;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'La foto del diario la toma solo el trabajo programado.' using errcode = '42501';
  end if;
  if p_mes is null or v_mes >= date_trunc('month', retail.fn_hoy_lima())::date then
    raise exception 'El mes % todavía no termina: no se le toma foto.', coalesce(to_char(v_mes, 'YYYY-MM'), '(vacío)') using errcode = 'P0001';
  end if;
  -- Una sola toma del mismo mes a la vez: la segunda espera a la primera y, al comparar, ya no encuentra nada que cambiar.
  perform pg_advisory_xact_lock(hashtext('retail.tomar_foto_diario'),
                                (extract(year from v_mes)::integer * 12 + extract(month from v_mes)::integer));

  -- El diario del mes, armado UNA vez (`vivo`), contra lo guardado (`g`), en una sola sentencia. `k` es el texto de la fila entera (lo
  -- que la hace idéntica, con su escala). `rk` cuenta las copias de una línea idéntica: una línea que el diario trae dos veces se
  -- guarda dos veces. Con 32 MB de memoria de trabajo propia, un mes de producción (unas 7 mil líneas) se compara sin ir a disco.
  with vivo as materialized (
         select a.fecha, a.ubicacion_id, a.asiento, a.regla, a.cuenta, a.debe, a.haber, a.origen_tabla, a.origen_id, a.glosa
           from retail.fn_asientos(v_mes, v_fin, null) a),
       n as (
         select x.*, row_number() over (partition by x.k) as rk
           from (select a.*,
                        row(a.fecha, a.ubicacion_id, a.asiento, a.regla, a.cuenta, a.debe, a.haber, a.origen_tabla, a.origen_id, a.glosa)::text as k
                   from vivo a) x),
       g as (
         select x.fila, x.k, row_number() over (partition by x.k order by x.fila) as rk
           from (select l.ctid as fila,
                        row(l.fecha, l.ubicacion_id, l.asiento, l.regla, l.cuenta, l.debe, l.haber, l.origen_tabla, l.origen_id, l.glosa)::text as k
                   from retail.diario_foto_lineas l
                  where l.mes = v_mes) x),
       -- Lo que ya está guardado tal cual no se toca. De lo demás (lo que falta guardar y lo que sobra, que son pocas líneas) se saca
       -- `quien`: lo que hace de dos líneas «la misma» aunque cambie su monto o su glosa (fecha, sede, asiento, regla, cuenta y origen).
       falta as (
         select y.*, row_number() over (partition by y.quien order by y.k, y.rk) as rq
           from (select n.*, row(n.fecha, n.ubicacion_id, n.asiento, n.regla, n.cuenta, n.origen_tabla, n.origen_id)::text as quien
                   from n where not exists (select 1 from g where g.k = n.k and g.rk = n.rk)) y),
       sobra as (
         select y.fila, y.quien, row_number() over (partition by y.quien order by y.k, y.rk) as rq
           from (select g.fila, g.k, g.rk,
                        (select row(l.fecha, l.ubicacion_id, l.asiento, l.regla, l.cuenta, l.origen_tabla, l.origen_id)::text
                           from retail.diario_foto_lineas l where l.ctid = g.fila and l.mes = v_mes) as quien
                   from g where not exists (select 1 from n where n.k = g.k and n.rk = g.rk)) y),
       -- Cada línea que sobra con una que falta de «la misma línea» es un cambio; las que quedan sueltas se quitan o se agregan.
       pares as materialized (
         select s.fila, (f.k is not null) as hay_nueva,
                f.fecha, f.ubicacion_id, f.asiento, f.regla, f.cuenta, f.debe, f.haber, f.origen_tabla, f.origen_id, f.glosa
           from sobra s
           full join falta f on f.quien = s.quien and f.rq = s.rq),
       cambia as (
         update retail.diario_foto_lineas l
            set debe = p.debe, haber = p.haber, glosa = p.glosa
           from pares p
          where p.fila is not null and p.hay_nueva and l.ctid = p.fila and l.mes = v_mes
         returning 1),
       quita as (
         delete from retail.diario_foto_lineas l
          using pares p
          where p.fila is not null and not p.hay_nueva and l.ctid = p.fila and l.mes = v_mes
         returning 1),
       agrega as (
         insert into retail.diario_foto_lineas (mes, fecha, ubicacion_id, asiento, regla, cuenta, debe, haber, origen_tabla, origen_id, glosa)
         select v_mes, p.fecha, p.ubicacion_id, p.asiento, p.regla, p.cuenta, p.debe, p.haber, p.origen_tabla, p.origen_id, p.glosa
           from pares p
          where p.fila is null
         returning 1)
  select (select count(*) from n), (select coalesce(sum(hashtextextended(n.k, 0)::numeric), 0) from n),
         (select count(*) from agrega), (select count(*) from cambia), (select count(*) from quita)
    into v_n, v_suma, v_agregadas, v_cambiadas, v_quitadas;

  -- LA COMPROBACIÓN. Lo guardado tiene que ser el diario recién armado: la misma cantidad de líneas y la misma suma de huellas (sin
  -- ordenar: es una pasada por las líneas del mes). Si no, no se guarda nada: la transacción se deshace y la foto queda como estaba.
  select count(*), coalesce(sum(hashtextextended(
           row(l.fecha, l.ubicacion_id, l.asiento, l.regla, l.cuenta, l.debe, l.haber, l.origen_tabla, l.origen_id, l.glosa)::text, 0)::numeric), 0)
    into v_guardadas, v_suma_guardada
    from retail.diario_foto_lineas l
   where l.mes = v_mes;
  if v_guardadas <> v_n or v_suma_guardada <> v_suma then
    raise exception 'La foto del diario de % no quedó igual al diario armado en vivo (% líneas guardadas, % en vivo): no se guarda nada.',
      to_char(v_mes, 'YYYY-MM'), v_guardadas, v_n using errcode = 'P0001', hint = 'foto_distinta';
  end if;

  select * into v_foto from retail.diario_fotos f where f.mes = v_mes;
  v_planilla := retail.fn_huella_planilla_mes(v_mes);
  if v_foto.mes is null or v_agregadas + v_cambiadas + v_quitadas > 0 or v_foto.lineas <> v_n then
    -- Cambió algo (o es la primera foto del mes): la huella se vuelve a calcular de lo guardado, como siempre.
    v_huella := (select encode(sha256(convert_to(coalesce(string_agg(t, E'\n' order by t), ''), 'UTF8')), 'hex')
                   from (select retail.fn_diario_linea_texto(l.fecha, l.ubicacion_id, l.asiento, l.regla, l.cuenta, l.debe, l.haber,
                                                            l.origen_tabla, l.origen_id, l.glosa) t
                           from retail.diario_foto_lineas l where l.mes = v_mes) x);
    v_escribio := true;
  else
    v_huella := v_foto.huella;
    -- Nada cambió en las líneas: la fila de la foto solo se toca si cambió lo que Dynamic dice de la planilla de ese mes.
    v_escribio := v_foto.huella_planilla is distinct from v_planilla;
  end if;
  if v_escribio then
    insert into retail.diario_fotos (mes, tomada_en, lineas, huella, huella_planilla)
    values (v_mes, now(), v_n, v_huella, v_planilla)
    on conflict (mes) do update set tomada_en = excluded.tomada_en, lineas = excluded.lineas, huella = excluded.huella,
                                    huella_planilla = excluded.huella_planilla;
  end if;
  return jsonb_build_object('mes', to_char(v_mes, 'YYYY-MM'), 'lineas', v_n, 'huella', v_huella,
                            'agregadas', v_agregadas, 'cambiadas', v_cambiadas, 'quitadas', v_quitadas, 'escribio', v_escribio);
end;
$$;
comment on function retail.tomar_foto_diario(date) is
  'ADR-0633: toma (o rehace) la foto del diario de un mes que ya terminó, con todas las unidades y la planilla. ADR-0757: compara con lo guardado y escribe solo la diferencia; sin diferencia no escribe nada. Solo la llave de servicio.';
revoke all on function retail.tomar_foto_diario(date) from public, anon, authenticated;
grant execute on function retail.tomar_foto_diario(date) to service_role;

comment on column retail.diario_fotos.tomada_en is
  'ADR-0757: cuándo se ESCRIBIÓ la foto por última vez (la última vez que el diario de ese mes cambió, o que cambió la planilla de Dynamic). Una vuelta que la encuentra igual no la toca.';

-- ============================== 2. Rehacer las fotos: el mismo protocolo, y dice cuánto escribió ==============================
create or replace function retail.rehacer_fotos_diario(p_todas boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = retail, public, extensions
as $$
declare
  v_rol text := nullif(auth.role(), '');
  v_antes text := current_setting('request.jwt.claim.role', true);
  v_t0 timestamptz := clock_timestamp();
  v_ultimo date := (date_trunc('month', retail.fn_hoy_lima()) - interval '1 month')::date;
  v_ini date;
  v_marca bigint;
  v_min date;
  v_mes date;
  v_foto jsonb;
  v_n integer := 0;
  v_cambiaron integer := 0;
  v_lineas integer := 0;
begin
  if not (v_rol is not distinct from 'service_role' or (v_rol is null and session_user in ('postgres', 'supabase_admin'))) then
    raise exception 'Las fotos del diario las rehace solo el trabajo programado.' using errcode = '42501';
  end if;
  if not pg_try_advisory_xact_lock(hashtext('retail.rehacer_fotos_diario')) then
    return jsonb_build_object('ocupado', true);
  end if;
  -- Desde el mes en que Finanzas empieza a contar (o la primera venta).
  v_ini := date_trunc('month', coalesce(retail.fn_finanzas_desde(),
                                          (select min((v.created_at at time zone 'America/Lima')::date) from retail.ventas v),
                                          retail.fn_hoy_lima()))::date;
  v_marca := (select max(m.id) from retail.diario_vencido_marcas m);
  v_min := (select min(m.fecha) from retail.diario_vencido_marcas m where m.id <= v_marca);
  -- `tomar_foto_diario` es solo de la llave de servicio: un administrador que corre esto a mano la toma prestada mientras dura la vuelta.
  perform set_config('request.jwt.claim.role', 'service_role', true);
  for v_mes in select g::date from generate_series(v_ini, v_ultimo, interval '1 month') g loop
    if p_todas
       or (v_min is not null and v_mes >= date_trunc('month', v_min)::date)
       or not exists (select 1 from retail.diario_fotos f where f.mes = v_mes and f.huella_planilla = retail.fn_huella_planilla_mes(v_mes)) then
      v_foto := retail.tomar_foto_diario(v_mes);
      v_n := v_n + 1;
      if (v_foto ->> 'escribio')::boolean then
        v_cambiaron := v_cambiaron + 1;
      end if;
      v_lineas := v_lineas + (v_foto ->> 'agregadas')::integer + (v_foto ->> 'cambiadas')::integer + (v_foto ->> 'quitadas')::integer;
    end if;
  end loop;
  perform set_config('request.jwt.claim.role', coalesce(v_antes, ''), true);
  -- Solo las marcas que esta vuelta ya cubrió: una que llegó mientras rehacía (id mayor) queda para la próxima.
  delete from retail.diario_vencido_marcas m where m.id <= coalesce(v_marca, 0);
  -- `rehechas`: los meses que se volvieron a armar y comparar (como siempre). `cambiaron` y `lineas_escritas`: lo que de verdad se escribió.
  return jsonb_build_object('rehechas', v_n, 'desde', v_ini, 'hasta', v_ultimo, 'todas', p_todas,
                            'cambiaron', v_cambiaron, 'lineas_escritas', v_lineas,
                            'ms', round(extract(epoch from clock_timestamp() - v_t0) * 1000));
end;
$$;
comment on function retail.rehacer_fotos_diario(boolean) is
  'ADR-0633: rehace las fotos del diario vencidas o que faltan (todas = las de todos los meses). ADR-0757: cada foto escribe solo lo que cambió; la respuesta dice cuántos meses cambiaron y cuántas líneas escribió. La llama Vercel Cron con la llave de servicio.';
revoke all on function retail.rehacer_fotos_diario(boolean) from public, anon, authenticated;
grant execute on function retail.rehacer_fotos_diario(boolean) to service_role;

-- ¿SE PEGÓ ENTERO? Esta es la ÚLTIMA instrucción del archivo. Si no ves «QUEDÓ BIEN», el texto se pegó cortado: es seguro volver a pegarlo.
select '20261223011000 · la foto del diario escribe solo lo que cambió' as migracion,
       case when position('pares as materialized' in pg_get_functiondef('retail.tomar_foto_diario(date)'::regprocedure)) > 0
             and position('lineas_escritas' in pg_get_functiondef('retail.rehacer_fotos_diario(boolean)'::regprocedure)) > 0
             and has_function_privilege('service_role', 'retail.tomar_foto_diario(date)', 'execute')
             and not has_function_privilege('authenticated', 'retail.tomar_foto_diario(date)', 'execute')
             and not has_function_privilege('anon', 'retail.rehacer_fotos_diario(boolean)', 'execute')
             and not has_function_privilege('authenticated', 'retail.rehacer_fotos_diario(boolean)', 'execute')
            then 'QUEDÓ BIEN' else 'REVISAR: alguna de las dos funciones no quedó como se esperaba' end as resultado;

reset lock_timeout;
