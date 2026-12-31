-- ============================================================================
-- 20261230230000 — Las lecturas pesadas hacen fila (ADR-0786, etapa 1 «El cinturón»)
--
-- EL PROBLEMA PRIMERO. El 2026-12-30 la base de producción (2 núcleos, ~4 GB, 40 conexiones para la API) dejó de responder 11 minutos. Nueve
-- aperturas de pantallas de Finanzas lanzaron más de 150 lecturas pesadas a la vez. Cada una rearma el libro diario (`fn_asientos`, ~1 s de
-- procesador el mes en curso) o el libro del dinero (`fn_dinero_libro`), y nada les ponía fila: con dos núcleos, 150 lecturas de 1 s no terminan
-- nunca, ocupan todas las conexiones, y la caja que quiere cobrar se queda esperando una. Una pantalla de reportes tumbó la venta.
--
-- LA DECISIÓN. Un cupo en la base: de las lecturas pesadas corren `a_la_vez` (2, una por núcleo); hasta `en_fila` más (4) esperan su turno en
-- orden de llegada, como mucho `espera_ms` (4 s); y a la que no cabe se le contesta al instante «ocupado, reintenta» (HTTP 429), sin gastar un
-- núcleo en ella. Cada cuenta ocupa como mucho `por_cuenta` lugares (2): una persona con seis pestañas no deja afuera al resto.
-- No acelera nada (eso es la etapa 2): pone la fila que faltaba.
--
-- CONTRATO (Liskov)
--   PROMETE: `fn_cupo_de_lectura_pesada()` vuelve cuando esta transacción tiene su lugar (o cuando no le toca hacer fila), o rechaza con
--            `PT429` («Las lecturas pesadas están ocupadas»; el detalle dice por qué: `pausa`, `cuenta`, `fila` o `espera`). PostgREST convierte
--            `PTxyz` en el estado HTTP `xyz`: la web recibe un 429 con `"code":"PT429"`. El lugar se suelta solo al terminar la transacción,
--            bien o mal. Una transacción toma UN lugar aunque llame diez veces.
--   NO HACEN FILA: las escrituras (cobrar, cerrar un periodo: la transacción no es de solo lectura), la llave de servicio, los trabajos de
--            fondo y el editor SQL (no entran como `authenticated`), y la lectura de la foto de un mes terminado (no pasa por `fn_asientos`).
--   ASUME:   que quien la llama ya comprobó el permiso (así quien no puede ver no ocupa lugar) y que la API corre las funciones STABLE en una
--            transacción de solo lectura (PostgREST lo hace con `POST /rpc/…` y con `GET`).
--   NO HACE: no decide qué es pesado (eso lo dice dónde se la llama: ver «DÓNDE SE PIDE TURNO», abajo) ni reintenta (lo hace la web).
--   NO PROMETE: (1) orden de llegada ENTRE turnos. La que espera, espera UN turno fijo (el que le toca por su lugar de admisión): si se libera el
--            otro, no lo usa, y lo toma la siguiente que llegue. Con candados de transacción no se puede esperar «el primero que se libere».
--            (2) el 429 si quien llama ATRAPA el error. Una función que envuelve en `when others` un camino que pide turno se quedaría con el
--            rechazo adentro (la web recibiría una respuesta normal con la falla escondida, y cada parte pesada volvería a hacer fila por su
--            cuenta hasta morir por el corte de 8 s). Por eso esa función pide su turno UNA vez AL ENTRAR, fuera de todo `when others`: hoy es
--            `fn_resumen_finanzas_partes` (15 bloques, uno por parte). La prueba trae un vigía que falla si aparece otra.
--
-- DÓNDE SE PIDE TURNO (la regla: pide turno toda lectura que arma el diario o el libro del dinero —por sus dos bases— y toda lectura que sola
--   pase de ~300 ms con el volumen de producción; la lista de las segundas crece en la etapa 3). Siempre después del permiso y antes de leer:
--   1. `fn_asientos`                 la base del diario: por ella pasa todo lo que arma el diario en vivo (Diario, Estado de resultados, Balance…).
--   2. `fn_dinero_libro_armar`       la base del libro del dinero, solo cuando de verdad lo arma (Flujo de caja, Movimientos, la comprobación…).
--   3. `fn_resumen_finanzas_partes`  al entrar, porque atrapa los errores de cada parte (ver arriba).
--   4. `fn_costo_estimado_resumen`   pesa sola: recorre las ventas del rango, línea por línea. No pasa por ninguna de las dos bases.
--   5. `fn_finanzas_confianza`       pesa sola: el medidor de confianza son siete lecturas. Tampoco pasa por las bases.
--
-- NACE APAGADO (`activo = false`). Pegar esto no cambia ninguna respuesta ni toma un candado: apagada, la función lee una fila y vuelve.
--   Encender:  update retail.cupo_de_lecturas set activo = true  where clave = 'pesadas';
--   Apagar:    update retail.cupo_de_lecturas set activo = false where clave = 'pesadas';
--   Pausa (rechaza TODA lectura pesada, para sacar a la base de un apuro):  update retail.cupo_de_lecturas set a_la_vez = 0 where clave = 'pesadas';
--   Rige desde la siguiente lectura: no hay nada que reiniciar.
--
-- DECIDÍ candados de aviso de TRANSACCIÓN (`pg_try_advisory_xact_lock`), nunca de sesión: la API reparte las conexiones entre pedidos, y un
--   candado de sesión se quedaría pegado a la conexión cuando el pedido ya se fue. Con la forma de dos enteros (720101 turno, 720102 admisión,
--   720110 + n el lugar n de la cuenta): no chocan con los `hashtextextended(...)` de una sola llave que ya usa el resto del repo.
-- DECIDÍ que la función sea `security definer` y sin permiso para la API: lee su fila aunque quien la llame no sea el dueño (con las reglas de
--   fila encendidas y sin políticas, a otro le saldría «no hay fila» y el cupo quedaría apagado sin avisar). Solo la llaman otras funciones:
--   cuatro de las cinco son `security definer`, y `fn_dinero_libro_armar` solo la pueden ejecutar funciones del dueño. No abre ninguna puerta nueva.
-- DECIDÍ parchar con reemplazo anclado y candado md5: `fn_asientos` son 38 799 caracteres y cambia una línea. El candado comprueba antes que
--   cada cuerpo es el de producción y, al final, que el nuevo es, byte por byte, el que se probó.
-- DECIDÍ que el Resumen pida su turno al entrar SIEMPRE, sin mirar qué partes le piden: los tres grupos que pide la página traen alguna parte
--   pesada, y una lista de «partes pesadas» escrita adentro se desfasaría el día que una parte cambie.
-- NO parché `fn_flujo_caja_proyeccion_de` ni `fn_ventas_del_taller`, que también atrapan `when others`: la primera arma el libro (y pide su turno)
--   ANTES de su bloque, que solo envuelve los impuestos del mes y no llega a ningún punto donde se pida turno; la segunda lee una pieza del
--   diario (`fn_asientos_venta_interna`) sin pasar por `fn_asientos`, y su bloque solo envuelve la vista puente de la planilla: no pide turno.
-- DECIDÍ límites en la fila de configuración (un `check` por columna): `espera_ms = 0` en Postgres es «espera para siempre», lo contrario de lo
--   que promete; `por_cuenta = 0` rechazaría a todos diciendo «cuenta» (la pausa es `a_la_vez = 0`); y un número negativo no significa nada.
-- DESCARTÉ limitar por rol (`alter role … connection limit`) o por `statement_timeout`: cortan a todos por igual, también a la caja.
-- DESCARTÉ una tabla de turnos con filas: habría que limpiarla cuando una lectura muere a medias. El candado de transacción se suelta solo.
-- SE ROMPE SI alguien llama a `fn_cupo_de_lectura_pesada()` ANTES de comprobar el permiso (una cuenta sin acceso ocuparía lugares); si una función
--   nueva envuelve en un `exception when others` un camino que pide turno y no lo pide ella al entrar (se traga el rechazo: la web no ve el
--   429; el vigía de la prueba la nombra); o si `espera_ms` se acerca al corte de 8 s de la API (la lectura moriría por tiempo, `57014`, y no
--   por `PT429`).
--
-- CÓMO VERIFICAR. pnpm pruebas:cupo-de-lecturas-pesadas (varias sesiones a la vez; trae su control: con el cuerpo anterior de `fn_asientos` la
--   tercera lectura no se rechaza; y su vigía: los puntos donde se pide turno son los que la prueba cubre, y ninguna función que atrapa
--   `when others` llega a uno sin pedirlo ella al entrar).
-- CÓMO SE PEGA. Una sola parte, que se puede pegar dos veces. Crea una tabla nueva (sin políticas: solo la lee la función), suma una fila a
--   `diario_fuentes_exentas` y crea o reemplaza funciones: ningún `alter` ni política sobre una tabla en uso. La web no depende de esto: antes o
--   después de publicar. Queda apagado hasta que alguien lo enciende.
-- VOLVER ATRÁS. Apagarlo basta (`activo = false`). Para dejar las cinco funciones con su texto de antes:
--   `node scripts/pruebas/_deshacer_20261230230000.mjs --imprimir` escribe el SQL. La tabla y la función del cupo se quedan: apagadas no hacen nada.
-- ============================================================================

-- ===== PARTE 1 · El cupo: su fila, su función y las lecturas que hacen fila =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- 1. El candado (ADR-0622): solo se toca una función que sigue siendo la de producción o que ya es la de esta migración.
do $candado$
declare
  v record;
  v_md5 text;
begin
  for v in
    select * from (values
      ('retail.fn_asientos(date,date,uuid)', '040f1b9b0a982f64c9c6327659d1830c', '51dc505afd25f1a2daa4761d2e7b050f'),
      ('retail.fn_dinero_libro_armar(date,retail.dinero_libro_armado)', 'aeee0135975fa160bcab7313bb242104', 'cca1fb86498cff22c603281bc03febe5'),
      ('retail.fn_resumen_finanzas_partes(uuid,boolean,text[])', '579b334e0f54a168004ac6039dda5240', '4efc4a983d8abbe9bfe45a474a961bc9'),
      ('retail.fn_costo_estimado_resumen(date,date,uuid)', '51fb585384dc8855d4c7c6195d976a15', 'c1522acaf19d923597936f6c52443846'),
      ('retail.fn_finanzas_confianza(date,uuid)', 'eb7d36c90462eba8f018d9d575e11275', '8457b5028cafd01dd586b5f806c575de')
    ) as t(firma, de_main, nueva)
  loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(v.firma));
    if v_md5 is null then
      raise exception '20261230230000: falta % (¿se pegaron las migraciones anteriores?). No se cambió nada.', v.firma;
    end if;
    if v_md5 not in (v.de_main, v.nueva) then
      raise exception '20261230230000: % cambió (md5 %; se esperaba % de main). Mira qué cambió antes de pegar. No se cambió nada.', v.firma, v_md5, v.de_main;
    end if;
  end loop;
  if to_regclass('retail.diario_fuentes_exentas') is null then
    raise exception '20261230230000: falta retail.diario_fuentes_exentas (ADR-0633, 20261109183000). No se cambió nada.';
  end if;
end
$candado$;

-- 2. La fila de configuración. Una sola (`clave = 'pesadas'`), y nace apagada.
create table if not exists retail.cupo_de_lecturas (
  clave text primary key,
  activo boolean not null default false,
  a_la_vez integer not null default 2,
  en_fila integer not null default 4,
  por_cuenta integer not null default 2,
  espera_ms integer not null default 4000,
  constraint cupo_de_lecturas_una_fila check (clave = 'pesadas'),
  constraint cupo_de_lecturas_a_la_vez_valido check (a_la_vez between 0 and 32),
  constraint cupo_de_lecturas_en_fila_valido check (en_fila between 0 and 128),
  constraint cupo_de_lecturas_por_cuenta_valido check (por_cuenta between 1 and 32),
  constraint cupo_de_lecturas_espera_ms_valido check (espera_ms between 1 and 60000)
);
-- Solo la lee `fn_cupo_de_lectura_pesada` (security definer): reglas de fila encendidas y ninguna política (ADR-0195).
alter table retail.cupo_de_lecturas enable row level security;
revoke all on retail.cupo_de_lecturas from public, anon, authenticated;
insert into retail.cupo_de_lecturas (clave) values ('pesadas') on conflict (clave) do nothing;

-- El diario ahora lee esta tabla (`fn_asientos` llama al cupo), y toda tabla que el diario lee tiene que vencer su foto o estar exenta con su
-- motivo (ADR-0633; lo exige `pnpm pruebas:foto-diario`). Esta no cambia ninguna cifra: como un permiso, decide si la lectura pasa, no qué trae.
insert into retail.diario_fuentes_exentas (tabla, clase, motivo) values
  ('retail.cupo_de_lecturas', 'permisos', 'Decide si una lectura pesada corre ahora, espera su turno o se rechaza (fn_cupo_de_lectura_pesada), no qué cifras hay: la foto guarda todo y el cupo se aplica al leer.')
on conflict (tabla) do update set clase = excluded.clase, motivo = excluded.motivo;

comment on table retail.cupo_de_lecturas is
  'ADR-0786: el cupo de las lecturas pesadas de Finanzas (rearmar el libro diario o el libro del dinero). Una sola fila. Nace apagado; se enciende con un update.';
comment on column retail.cupo_de_lecturas.activo is 'Si el cupo rige. Apagado, ninguna lectura hace fila ni toma un candado.';
comment on column retail.cupo_de_lecturas.a_la_vez is 'Cuántas lecturas pesadas corren a la vez (una por núcleo de la base). 0 = en pausa: se rechaza toda lectura pesada.';
comment on column retail.cupo_de_lecturas.en_fila is 'Cuántas más pueden esperar su turno. La que no cabe se rechaza al instante.';
comment on column retail.cupo_de_lecturas.por_cuenta is 'Cuántos lugares (corriendo o en fila) ocupa como mucho una misma cuenta.';
comment on column retail.cupo_de_lecturas.espera_ms is
  'Cuánto espera una lectura en la fila antes de rechazarse, en milisegundos. Tiene que quedar bien por debajo del corte de la API (8 s): la espera más la lectura.';

-- 3. La función. Los pasos van en este orden a propósito: lo que no cuesta nada primero, y nada se toma antes de saber que hace falta.
create or replace function retail.fn_cupo_de_lectura_pesada()
returns void
language plpgsql
volatile
security definer
set search_path = retail, public, extensions
as $$
declare
  c_mensaje constant text := 'Las lecturas pesadas están ocupadas';
  c_pista constant text := 'Reintenta en unos segundos';
  v_activo boolean;
  v_a_la_vez integer;
  v_en_fila integer;
  v_por_cuenta integer;
  v_espera_ms integer;
  v_cuenta integer;
  v_lugar integer;
  v_admision integer;
  v_espera_de_antes text;
  i integer;
begin
  -- 1. Una transacción toma un solo lugar: el Balance arma el diario y el libro del dinero, y es UNA lectura. La marca vive lo que la transacción.
  if current_setting('retail.cupo_tomado', true) = '1' then
    return;
  end if;

  -- 2. Apagado (o sin fila): no rige. No toma nada.
  for v_activo, v_a_la_vez, v_en_fila, v_por_cuenta, v_espera_ms in
    select c.activo, c.a_la_vez, c.en_fila, c.por_cuenta, c.espera_ms from retail.cupo_de_lecturas c where c.clave = 'pesadas'
  loop
    exit;
  end loop;
  if v_activo is not true then
    return;
  end if;

  -- 3. Solo las lecturas hacen fila. Cobrar, cerrar un periodo o un trabajo de fondo van en una transacción que escribe: nunca esperan aquí.
  if current_setting('transaction_read_only') <> 'on' then
    return;
  end if;

  -- 4. Solo las cuentas que entran por la API. La llave de servicio, un cron y el editor SQL no entran como `authenticated`.
  if auth.role() is distinct from 'authenticated' then
    return;
  end if;

  -- 5. En pausa: nadie pasa.
  if v_a_la_vez = 0 then
    raise exception using errcode = 'PT429', message = c_mensaje, detail = 'pausa', hint = c_pista;
  end if;

  -- 6. Un lugar de los de su cuenta. Sin cuenta (no debería pasar: ya se comprobó el permiso), todas comparten los mismos lugares.
  v_cuenta := hashtext(coalesce(auth.uid()::text, ''));
  for i in 1 .. v_por_cuenta loop
    if pg_try_advisory_xact_lock(720110 + i, v_cuenta) then
      v_lugar := i;
      exit;
    end if;
  end loop;
  if v_lugar is null then
    raise exception using errcode = 'PT429', message = c_mensaje, detail = 'cuenta', hint = c_pista;
  end if;

  -- 7. Admisión: caben las que corren más las que esperan. La que no cabe se va ya, sin esperar ni gastar procesador.
  for i in 1 .. v_a_la_vez + v_en_fila loop
    if pg_try_advisory_xact_lock(720102, i) then
      v_admision := i;
      exit;
    end if;
  end loop;
  if v_admision is null then
    raise exception using errcode = 'PT429', message = c_mensaje, detail = 'fila', hint = c_pista;
  end if;

  -- 8. Si hay un turno libre, corre ya.
  for i in 1 .. v_a_la_vez loop
    if pg_try_advisory_xact_lock(720101, i) then
      perform set_config('retail.cupo_tomado', '1', true);
      return;
    end if;
  end loop;

  -- 9. Si no, espera en fila el turno que le toca por su lugar de admisión. Postgres despierta a las que esperan un mismo candado en orden de
  --    llegada. `lock_timeout` se lee en cada espera, así que rige aquí mismo; al salir vuelve a valer lo que valía.
  v_espera_de_antes := current_setting('lock_timeout');
  begin
    perform set_config('lock_timeout', v_espera_ms || 'ms', true);
    perform pg_advisory_xact_lock(720101, ((v_admision - 1) % v_a_la_vez) + 1);
  exception when lock_not_available then
    raise exception using errcode = 'PT429', message = c_mensaje, detail = 'espera', hint = c_pista;
  end;
  perform set_config('lock_timeout', v_espera_de_antes, true);
  perform set_config('retail.cupo_tomado', '1', true);
end
$$;

comment on function retail.fn_cupo_de_lectura_pesada() is
  'USO INTERNO (ADR-0786). La fila de las lecturas pesadas: vuelve cuando la transacción tiene su lugar o no le toca hacer fila; si no cabe, rechaza con PT429 (HTTP 429). Se llama después de comprobar el permiso y antes del primer trabajo.';

-- Solo la usan otras funciones (ADR-0770): ninguna cuenta la llama por la API.
revoke all on function retail.fn_cupo_de_lectura_pesada() from public, anon, authenticated;

-- 4. El ayudante: toma el cuerpo de una función viva y le hace los cambios anclados (cada texto viejo tiene que estar UNA vez). Si el cuerpo ya
--    trae el texto nuevo, es la de esta migración (el candado de arriba lo comprobó) y no hace nada.
create or replace function pg_temp.cupo_cambiar(p_firma text, p_cambios text[])
returns void
language plpgsql
as $f$
declare
  v_viejo text;
  v_cuerpo text;
  v_n integer;
  i integer;
begin
  v_viejo := (select p.prosrc from pg_proc p where p.oid = to_regprocedure(p_firma));
  if v_viejo is null or position(p_cambios[2] in v_viejo) > 0 then
    return;
  end if;
  v_cuerpo := v_viejo;
  for i in 1 .. cardinality(p_cambios) by 2 loop
    v_n := (length(v_cuerpo) - length(replace(v_cuerpo, p_cambios[i], ''))) / length(p_cambios[i]);
    if v_n <> 1 then
      raise exception '20261230230000: en % se esperaba una vez «%» y está % veces. No se cambió nada.', p_firma, p_cambios[i], v_n;
    end if;
    v_cuerpo := replace(v_cuerpo, p_cambios[i], p_cambios[i + 1]);
  end loop;
  execute replace(pg_get_functiondef(to_regprocedure(p_firma)), v_viejo, v_cuerpo);
end
$f$;

-- ---------------------------------------------------------------------------------------------------------------------------------------------
-- LA REGLA QUE QUEDA. Pide turno toda lectura que arma el diario o el libro del dinero (por sus dos bases) y toda lectura que sola pase de
-- ~300 ms con el volumen de producción; la lista de las segundas crece en la etapa 3. La llamada va siempre después de la comprobación de
-- permiso y antes del primer trabajo. Una lectura nueva que pida turno entra también a `pnpm pruebas:cupo-de-lecturas-pesadas`.
-- ---------------------------------------------------------------------------------------------------------------------------------------------

-- 5. El libro diario. La llamada va DESPUÉS del permiso (quien no puede ver los números no ocupa lugar) y del rango que no trae nada, y ANTES
--    del primer trabajo. Así hace fila toda lectura que arma el diario en vivo; la que lee la foto de un mes terminado no pasa por aquí.
select pg_temp.cupo_cambiar('retail.fn_asientos(date,date,uuid)',
  array[
    $v$  -- Límites en instantes reales (no fechas): el índice por fecha sirve, y la frontera es la medianoche DE LIMA.$v$,
    $n$  -- 20261230230000 (ADR-0786): de aquí en adelante se arma el diario en vivo, que es lo caro. Esta lectura hace fila con las demás lecturas
  -- pesadas: el permiso ya se comprobó (quien no puede ver no ocupa lugar) y todavía no se leyó nada.
  perform retail.fn_cupo_de_lectura_pesada();
  -- Límites en instantes reales (no fechas): el índice por fecha sirve, y la frontera es la medianoche DE LIMA.$n$
  ]);

-- 6. El libro del dinero. Solo donde de verdad se arma: si el que le llega ya alcanza, lo devuelve antes y no ocupa lugar.
select pg_temp.cupo_cambiar('retail.fn_dinero_libro_armar(date,retail.dinero_libro_armado)',
  array[
    $v$  return row(p_hasta, array(select row(l.cuenta_id, l.fecha, l.monto, l.clave, l.origen)::retail.fila_dinero_libro$v$,
    $n$  -- 20261230230000 (ADR-0786): aquí sí se arma el libro (toda la plata desde el arranque), que es lo caro: esta lectura hace fila con las
  -- demás lecturas pesadas. Quien llama ya comprobó el permiso.
  perform retail.fn_cupo_de_lectura_pesada();
  return row(p_hasta, array(select row(l.cuenta_id, l.fecha, l.monto, l.clave, l.origen)::retail.fila_dinero_libro$n$
  ]);

-- 7. El Resumen de Finanzas. Cada una de sus partes va en su `exception when others` (una parte que falla no tumba a las demás). Si el turno se
--    pidiera adentro, el rechazo se quedaría en esa parte como «falla»: la web no vería el 429 y la parte siguiente volvería a esperar. Lo pide
--    UNA vez al entrar, después de sus permisos y antes de la primera parte: el rechazo sale tal cual, y con el turno tomado las partes no piden más.
select pg_temp.cupo_cambiar('retail.fn_resumen_finanzas_partes(uuid,boolean,text[])',
  array[
    $v$  v_todas := v_ubic is null and not v_empresa;$v$,
    $n$  v_todas := v_ubic is null and not v_empresa;

  -- 20261230230000 (ADR-0786): el Resumen pide su turno UNA vez, aquí: el permiso ya se comprobó y todavía no se leyó nada. Cada parte de abajo
  -- atrapa sus propios errores; si el turno se pidiera adentro (lo piden el diario y el libro del dinero), el rechazo se quedaría en esa parte
  -- como «falla» y cada parte pesada volvería a esperar por su cuenta. Con el turno tomado aquí, las de adentro ya no piden ni esperan.
  perform retail.fn_cupo_de_lectura_pesada();$n$
  ]);

-- 8. Cuánto del costo es estimado. Pesa sola (recorre las ventas del rango, línea por línea, y pregunta de quién es cada una) y no pasa por el
--    diario ni por el libro del dinero: sin esto no hacía fila. El Resumen de Finanzas la pide varias veces por apertura.
select pg_temp.cupo_cambiar('retail.fn_costo_estimado_resumen(date,date,uuid)',
  array[
    $v$  v_ini := (v_desde::timestamp at time zone 'America/Lima');$v$,
    $n$  -- 20261230230000 (ADR-0786): esta lectura pesa sola (recorre las ventas del rango, línea por línea) y no pasa por el diario ni por el libro
  -- del dinero: pide su turno aquí, con el permiso ya comprobado y antes de leer.
  perform retail.fn_cupo_de_lectura_pesada();
  v_ini := (v_desde::timestamp at time zone 'America/Lima');$n$
  ]);

-- 9. El medidor de confianza de Finanzas. Siete lecturas en una (la primera es la de arriba); tampoco pasa por las dos bases.
select pg_temp.cupo_cambiar('retail.fn_finanzas_confianza(date,uuid)',
  array[
    $v$  v_fin_mes := (v_mes + interval '1 month' - interval '1 day')::date;$v$,
    $n$  -- 20261230230000 (ADR-0786): el medidor de confianza pesa solo (siete lecturas: lo vendido línea por línea, los fijos, lo recibido sin
  -- factura…) y no pasa por el diario ni por el libro del dinero: pide su turno aquí, con el permiso ya comprobado y antes de leer.
  perform retail.fn_cupo_de_lectura_pesada();
  v_fin_mes := (v_mes + interval '1 month' - interval '1 day')::date;$n$
  ]);

-- 10. Que haya quedado lo que se probó, byte por byte: si algo no calza, se deshace todo.
do $final$
declare
  v record;
begin
  for v in
    select * from (values
      ('retail.fn_asientos(date,date,uuid)', '51dc505afd25f1a2daa4761d2e7b050f'),
      ('retail.fn_dinero_libro_armar(date,retail.dinero_libro_armado)', 'cca1fb86498cff22c603281bc03febe5'),
      ('retail.fn_resumen_finanzas_partes(uuid,boolean,text[])', '4efc4a983d8abbe9bfe45a474a961bc9'),
      ('retail.fn_costo_estimado_resumen(date,date,uuid)', 'c1522acaf19d923597936f6c52443846'),
      ('retail.fn_finanzas_confianza(date,uuid)', '8457b5028cafd01dd586b5f806c575de')
    ) as t(firma, nueva)
  loop
    if (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(v.firma)) is distinct from v.nueva then
      raise exception '20261230230000: % no quedó como la que se probó. No se cambió nada.', v.firma;
    end if;
  end loop;
  if (select c.activo from retail.cupo_de_lecturas c where c.clave = 'pesadas') is null then
    raise exception '20261230230000: falta la fila del cupo. No se cambió nada.';
  end if;
end
$final$;
reset lock_timeout;
select '20261230230000 · QUEDÓ BIEN: las lecturas pesadas tienen su fila, y está ' ||
       case when (select c.activo from retail.cupo_de_lecturas c where c.clave = 'pesadas') then 'ENCENDIDA' else 'apagada (se enciende con un update)' end as resultado;
