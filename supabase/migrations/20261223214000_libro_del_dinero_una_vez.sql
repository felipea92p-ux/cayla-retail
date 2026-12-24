-- ============================================================================
-- 20261223214000 — El libro del dinero se arma UNA vez por lectura (ADR-0769)
--
-- EL PROBLEMA PRIMERO. «Movimientos» de Finanzas pide seis días y `fn_flujo_caja_real_dias` arma `fn_dinero_libro` —toda la plata que entró y
-- salió desde el arranque— TRECE veces: siete para los saldos de cada fecha y seis para las líneas de cada día. En producción son 4,2 s de media
-- y 7,8 s en el peor caso, contra el corte de 8 s de la API. Lo rápido del Resumen (`fn_resumen_finanzas_partes`) lo arma cinco veces: una en
-- «cuentas», tres dentro de la proyección de caja y una en «sin cuenta». Y el Flujo entre dos fechas, cuatro (cinco si alguna cuenta arranca
-- después de la primera). Es el mismo libro cada vez.
--
-- LO QUE LO HACE POSIBLE. Todas las fuentes de `fn_dinero_libro(hasta)` se cortan por la fecha de su propio renglón, y los cobros se agrupan
-- también por fecha. Por eso el libro hasta el lunes es el libro hasta el viernes sin los renglones de martes a viernes: basta armar el más largo.
--
-- LO QUE CAMBIA (ninguna respuesta cambia: es la misma cuenta, leída de un libro que ya está armado).
--   1. Dos tipos: `fila_dinero_libro` (los cinco datos que leen estas funciones) y `dinero_libro_armado` (esos renglones Y hasta qué día llegan:
--      van juntos para que nadie pueda decir que un libro llega más lejos de lo que llega).
--   2. Dos funciones internas. `fn_dinero_libro_armar(hasta, libro)` arma el libro, o devuelve el que le dan si ya alcanza. `fn_dinero_libro_al(hasta,
--      libro)` es la única puerta para leerlo: da los renglones hasta ese día, del libro recibido si alcanza y, si no, de `fn_dinero_libro`.
--   3. Cinco funciones ganan una versión `_de` que recibe el libro (los saldos, las líneas, lo de antes del arranque, lo que no tiene cuenta y la
--      proyección) y la del Flujo, que ya la tenía, recibe un dato más. Es SU MISMO CUERPO, con la línea que lo leía apuntando a la puerta; la
--      de siempre queda como envoltorio, con la misma firma, los mismos permisos y la misma respuesta.
--   4. `fn_flujo_saldos_al` da «disponible» y «por volver» de una fecha. Esa suma estaba escrita en dos lugares (ADR-0661); ahora, en uno.
--   5. Lo arman, una vez cada una: `fn_flujo_caja_real_dias` (hasta el último día pedido), `fn_flujo_caja_real_de`, la proyección de caja y
--      `fn_resumen_finanzas_partes` (hasta hoy).
--
-- DECIDÍ mudar los cuerpos con reemplazos anclados y no pegarlos enteros: en siete funciones son 963 líneas que no cambian y 15 que sí; así se
--   leen las 15. El candado comprueba antes que cada cuerpo es el de `main` y después que el nuevo es, byte por byte, el que se probó.
-- DESCARTÉ una lectura de `fn_flujo_lineas` para todos los días a la vez: una caja que cierra un día y cuyo traslado lleva la fecha del siguiente
--   (cierre pasada la medianoche) dice «depósito sin cuenta» mirada sola y «entre cuentas» mirada con el otro día. Cambiaría lo que ve Finanzas.
-- DESCARTÉ guardar el libro por día en una tabla (un dato derivado más que mantener al día) y pasarlo por una tabla temporal o una variable de
--   sesión (un estado escondido que una lectura puede encontrar viejo).
-- SE ROMPE SI alguien suma a `fn_dinero_libro` una fuente que no se corte por la fecha de su renglón, o que mire `p_hasta` para decidir otra cosa:
--   el libro largo cortado dejaría de ser el corto. `pnpm pruebas:libro-una-vez` lo compara fecha por fecha y sale en rojo.
--
-- CÓMO SE PEGA. Una sola parte. Solo crea dos tipos y crea o reemplaza funciones; quita una interna que se reemplaza por otra con un dato más
-- (`fn_flujo_caja_real_de` de cinco datos). Sin políticas, sin `alter`, sin disparadores: no toma ninguna tabla. Se puede pegar dos veces. La web
-- no depende de esto: se puede pegar antes o después de publicar. Una lectura de Movimientos a medias en ese instante puede fallar una vez.
--
-- VOLVER ATRÁS. `node scripts/pruebas/_deshacer_20261223214000.mjs --imprimir` escribe el SQL que devuelve las once funciones a su texto de antes
-- (lo arma leyendo este archivo, y comprueba el md5 de cada una).
-- ============================================================================

set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- 1. El candado (ADR-0622): solo se toca una función que sigue siendo la de `main` o que ya es la de esta migración. `fn_dinero_libro` no se toca,
--    pero va en la lista: que su libro se pueda cortar por fecha se comprobó leyendo ESE texto.
do $candado$
declare
  v record;
  v_md5 text;
begin
  for v in
    select * from (values
      ('retail.fn_dinero_libro(date)', '4795034ab8c8bf18afaecb5b06a38bf2', '4795034ab8c8bf18afaecb5b06a38bf2'),
      ('retail.fn_cuentas_dinero_saldos(date,uuid)', 'd5551d1d25ca18eec12e84204cebd60f', '080a7db0da6befe001782a903cd90fb2'),
      ('retail.fn_flujo_disponible(date)', 'd80c7509c30b22e6860c44ce87a4b8a9', '19d4de5f19ff9fd7dc567dd57715b52c'),
      ('retail.fn_flujo_por_volver(date)', '41220f1406c025a977de059bf8a02354', 'cdf603ce408818f0a85179efa548126b'),
      ('retail.fn_flujo_lineas(date,date)', '917c481ad3cd60cbf4330b8a867e760a', '2ab4ff8f247b979caf5934b4e9756ca1'),
      ('retail.fn_flujo_antes_del_arranque(date,date)', '21c97d093337cf1263fcaa20480bce2d', 'a96f2e185cd49fbbe61ec7d25ff99e24'),
      ('retail.fn_dinero_sin_cuenta(date,date)', '63555da9cfa0dfbd4f6c470d4e09493b', '3ff4b331b7dd9932628e34caf954bed4'),
      ('retail.fn_flujo_caja_proyeccion(integer)', '7d7341dee052f466b3df9743fecf47c6', '7fd48a851796e6d6005afcdd337712b1'),
      ('retail.fn_flujo_caja_real(date,date)', 'a712aedbe4765509eefc64a087534e32', '454d33199ce477f77b562448634c586f'),
      ('retail.fn_flujo_caja_real_dias(date[])', 'bb2bde4d9566dac1e09a4ce6fc1e3c78', 'bdcff24e13aebe648f9d5d20d7675a79'),
      ('retail.fn_resumen_finanzas_partes(uuid,boolean,text[])', '861131fe7b72e780ae3843957046bf55', 'c6e3a31fa064a28e7acc5571091cdff4')
    ) as t(firma, de_main, nueva)
  loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(v.firma));
    if v_md5 is null then
      raise exception '20261223214000: falta % (¿se pegaron las migraciones anteriores?). No se cambió nada.', v.firma;
    end if;
    if v_md5 not in (v.de_main, v.nueva) then
      raise exception '20261223214000: % cambió (md5 %; se esperaba % de main). Mira qué cambió antes de pegar. No se cambió nada.', v.firma, v_md5, v.de_main;
    end if;
  end loop;
  -- El cuerpo del Flujo: la función interna de cinco datos (la de main) o la de seis (la de aquí).
  v_md5 := coalesce((select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('retail.fn_flujo_caja_real_de(date,date,numeric,numeric,numeric)')),
                    (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('retail.fn_flujo_caja_real_de(date,date,numeric,numeric,numeric,retail.dinero_libro_armado)')));
  if v_md5 is null or v_md5 not in ('db63bbd2029a37946d33fe36cff50b28', '465ec95d630e88a8534b0e316ee4688e') then
    raise exception '20261223214000: fn_flujo_caja_real_de cambió o falta (md5 %). Mira qué cambió antes de pegar. No se cambió nada.', v_md5;
  end if;
end
$candado$;

-- 2. Los dos tipos.
do $tipos$
begin
  if to_regtype('retail.fila_dinero_libro') is null then
    create type retail.fila_dinero_libro as (cuenta_id uuid, fecha date, monto numeric, clave text, origen text);
  end if;
  if to_regtype('retail.dinero_libro_armado') is null then
    create type retail.dinero_libro_armado as (hasta date, filas retail.fila_dinero_libro[]);
  end if;
end
$tipos$;
comment on type retail.fila_dinero_libro is 'ADR-0769: un renglón de fn_dinero_libro con los cinco datos que leen los saldos, el flujo y lo que no tiene cuenta.';
comment on type retail.dinero_libro_armado is 'ADR-0769: el libro del dinero ya armado y hasta qué día llega. Lo hace fn_dinero_libro_armar y se lee con fn_dinero_libro_al.';

-- 3. Armarlo una vez y leerlo por su puerta.
create or replace function retail.fn_dinero_libro_armar(p_hasta date, p_libro retail.dinero_libro_armado)
returns retail.dinero_libro_armado
language plpgsql
stable
set search_path = retail, public, extensions
as $$
begin
  -- El que ya está armado sirve si llega hasta ese día o más allá: quien lo lea se queda con los renglones hasta su fecha.
  if (p_libro).hasta >= p_hasta and (p_libro).filas is not null then
    return p_libro;
  end if;
  return row(p_hasta, array(select row(l.cuenta_id, l.fecha, l.monto, l.clave, l.origen)::retail.fila_dinero_libro
                              from retail.fn_dinero_libro(p_hasta) l))::retail.dinero_libro_armado;
end
$$;
comment on function retail.fn_dinero_libro_armar(date, retail.dinero_libro_armado) is
  'USO INTERNO (ADR-0769). El libro del dinero armado hasta p_hasta; si p_libro ya llega hasta ahí, devuelve ese y no lo vuelve a armar.';

create or replace function retail.fn_dinero_libro_al(p_hasta date, p_libro retail.dinero_libro_armado)
returns setof retail.fila_dinero_libro
language plpgsql
stable
set search_path = retail, public, extensions
as $$
begin
  if (p_libro).hasta >= p_hasta and (p_libro).filas is not null then
    return query select l.cuenta_id, l.fecha, l.monto, l.clave, l.origen from unnest((p_libro).filas) l where l.fecha <= p_hasta;
  else
    return query select l.cuenta_id, l.fecha, l.monto, l.clave, l.origen from retail.fn_dinero_libro(p_hasta) l;
  end if;
end
$$;
comment on function retail.fn_dinero_libro_al(date, retail.dinero_libro_armado) is
  'USO INTERNO (ADR-0769). La única puerta para leer un libro ya armado: sus renglones hasta p_hasta. Si no le dan uno que alcance, lee fn_dinero_libro. '
  'Vale porque cada fuente del libro se corta por la fecha de su propio renglón (lo vigila pnpm pruebas:libro-una-vez).';

-- 4. El ayudante que muda un cuerpo: toma el de una función viva, le hace los cambios anclados (cada texto tiene que estar UNA vez) y lo crea con la
--    cabecera que se le da. Si la función ya no trae el primer texto, es la nueva (el candado de arriba lo comprobó) y no hace nada.
create or replace function pg_temp.libro_una_vez_mudar(p_de text, p_cabecera text, p_cambios text[])
returns void
language plpgsql
as $f$
declare
  v_cuerpo text;
  v_n integer;
  i integer;
begin
  v_cuerpo := (select p.prosrc from pg_proc p where p.oid = to_regprocedure(p_de));
  if v_cuerpo is null or position(p_cambios[1] in v_cuerpo) = 0 then
    return;
  end if;
  for i in 1 .. cardinality(p_cambios) by 2 loop
    v_n := (length(v_cuerpo) - length(replace(v_cuerpo, p_cambios[i], ''))) / length(p_cambios[i]);
    if v_n <> 1 then
      raise exception '20261223214000: en % se esperaba una vez «%» y está % veces. No se cambió nada.', p_de, p_cambios[i], v_n;
    end if;
    v_cuerpo := replace(v_cuerpo, p_cambios[i], p_cambios[i + 1]);
  end loop;
  execute p_cabecera || ' as ' || quote_literal(v_cuerpo);
end
$f$;

-- 5. Los saldos de las cuentas.
select pg_temp.libro_una_vez_mudar('retail.fn_cuentas_dinero_saldos(date,uuid)',
  $cabecera$create or replace function retail.fn_cuentas_dinero_saldos_de(p_corte date, p_ubicacion_id uuid, p_libro retail.dinero_libro_armado)
returns table(id uuid, nombre text, tipo text, cuenta_contable text, ubicacion_id uuid, ubicacion_nombre text, numero text, saldo numeric, archivada boolean, solo_destino boolean, caja_id uuid, caja_abierta boolean, saldo_desde date, ultima_conciliacion date, ultimo_abono date, orden integer)
language plpgsql stable set search_path = retail, public, extensions$cabecera$,
  array[
    $v$from retail.fn_dinero_libro(v_corte) l where l.cuenta_id is not null$v$,
    $n$from retail.fn_dinero_libro_al(v_corte, p_libro) l where l.cuenta_id is not null$n$
  ]);
create or replace function retail.fn_cuentas_dinero_saldos(p_corte date default null, p_ubicacion_id uuid default null)
returns table(id uuid, nombre text, tipo text, cuenta_contable text, ubicacion_id uuid, ubicacion_nombre text, numero text, saldo numeric, archivada boolean, solo_destino boolean, caja_id uuid, caja_abierta boolean, saldo_desde date, ultima_conciliacion date, ultimo_abono date, orden integer)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select * from retail.fn_cuentas_dinero_saldos_de(p_corte, p_ubicacion_id, null)
$$;

-- 6. Lo disponible y lo que las compradoras tienen por gastar, de los mismos saldos. Las dos sumas viven aquí y en ningún otro lado.
create or replace function retail.fn_flujo_saldos_al(p_corte date, p_libro retail.dinero_libro_armado)
returns table(disponible numeric, por_volver numeric)
language sql
stable
set search_path = retail, public, extensions
as $$
  -- Disponible: todas las cuentas menos la tarjeta de crédito, que es lo que se debe y no plata.
  -- Por volver (ADR-0621): lo que muestra Cuentas y dinero en cada fondo, sin lo que ya se gastó. Si alguien gastó de más (CAYLA le debe), no hay
  -- nada por volver de ella: la deuda ya baja el disponible y no se suma de vuelta.
  select coalesce(sum(s.saldo) filter (where s.tipo <> 'tarjeta_credito'), 0),
         coalesce(sum(greatest(s.saldo, 0)) filter (where s.tipo = 'fondo' and not s.archivada and s.saldo is not null), 0)
    from retail.fn_cuentas_dinero_saldos_de(p_corte, null, p_libro) s;
$$;
comment on function retail.fn_flujo_saldos_al(date, retail.dinero_libro_armado) is
  'USO INTERNO (ADR-0769). La plata disponible de CAYLA y lo que las compradoras tienen por gastar, al corte, de los mismos saldos. '
  'fn_flujo_disponible y fn_flujo_por_volver leen de aquí.';
create or replace function retail.fn_flujo_disponible(p_corte date)
returns numeric
language sql
stable
set search_path = retail, public, extensions
as $$
  select a.disponible from retail.fn_flujo_saldos_al(p_corte, null) a
$$;
create or replace function retail.fn_flujo_por_volver(p_corte date)
returns numeric
language sql
stable
set search_path = retail, public, extensions
as $$
  select a.por_volver from retail.fn_flujo_saldos_al(p_corte, null) a
$$;

-- 7. Las líneas del flujo entre dos días.
select pg_temp.libro_una_vez_mudar('retail.fn_flujo_lineas(date,date)',
  $cabecera$create or replace function retail.fn_flujo_lineas_de(p_desde date, p_hasta date, p_libro retail.dinero_libro_armado)
returns table(fecha date, categoria text, monto numeric, con_cuenta boolean)
language sql stable set search_path = retail, public, extensions$cabecera$,
  array[
    $v$from retail.fn_dinero_libro(p_hasta) d$v$,
    $n$from retail.fn_dinero_libro_al(p_hasta, p_libro) d$n$
  ]);
create or replace function retail.fn_flujo_lineas(p_desde date, p_hasta date)
returns table(fecha date, categoria text, monto numeric, con_cuenta boolean)
language sql
stable
set search_path = retail, public, extensions
as $$
  select * from retail.fn_flujo_lineas_de(p_desde, p_hasta, null)
$$;

-- 8. Lo que el libro registró en una cuenta antes de su arranque.
select pg_temp.libro_una_vez_mudar('retail.fn_flujo_antes_del_arranque(date,date)',
  $cabecera$create or replace function retail.fn_flujo_antes_del_arranque_de(p_desde date, p_hasta date, p_libro retail.dinero_libro_armado)
returns jsonb
language sql stable set search_path = retail, public, extensions$cabecera$,
  array[
    $v$from retail.fn_dinero_libro(p_hasta) l$v$,
    $n$from retail.fn_dinero_libro_al(p_hasta, p_libro) l$n$
  ]);
create or replace function retail.fn_flujo_antes_del_arranque(p_desde date, p_hasta date)
returns jsonb
language sql
stable
set search_path = retail, public, extensions
as $$
  select retail.fn_flujo_antes_del_arranque_de(p_desde, p_hasta, null)
$$;

-- 9. Lo que movió plata sin decir de qué cuenta.
select pg_temp.libro_una_vez_mudar('retail.fn_dinero_sin_cuenta(date,date)',
  $cabecera$create or replace function retail.fn_dinero_sin_cuenta_de(p_desde date, p_hasta date, p_libro retail.dinero_libro_armado)
returns table(origen text, n integer, monto numeric)
language plpgsql stable set search_path = retail, public, extensions$cabecera$,
  array[
    $v$from retail.fn_dinero_libro(v_hasta) l$v$,
    $n$from retail.fn_dinero_libro_al(v_hasta, p_libro) l$n$
  ]);
create or replace function retail.fn_dinero_sin_cuenta(p_desde date default null, p_hasta date default null)
returns table(origen text, n integer, monto numeric)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select * from retail.fn_dinero_sin_cuenta_de(p_desde, p_hasta, null)
$$;

-- 10. La proyección de caja: tres libros (dos de saldos y uno de líneas), ahora uno.
select pg_temp.libro_una_vez_mudar('retail.fn_flujo_caja_proyeccion(integer)',
  $cabecera$create or replace function retail.fn_flujo_caja_proyeccion_de(p_semanas integer, p_libro retail.dinero_libro_armado)
returns jsonb
language plpgsql stable set search_path = retail, public, extensions$cabecera$,
  array[
    $v$  v_por_volver := retail.fn_flujo_por_volver(v_hoy);
  v_saldo := retail.fn_flujo_disponible(v_hoy) - v_claudia - v_por_volver;$v$,
    $n$  -- 20261223214000: los dos saldos y las líneas de 30 días salen del mismo libro, armado una vez.
  v_libro := retail.fn_dinero_libro_armar(v_hoy, p_libro);
  for v_saldo, v_por_volver in select a.disponible, a.por_volver from retail.fn_flujo_saldos_al(v_hoy, v_libro) a loop
    exit;
  end loop;
  v_saldo := v_saldo - v_claudia - v_por_volver;$n$,
    $v$  v_por_volver numeric := 0;$v$,
    $n$  v_por_volver numeric := 0;
  v_libro retail.dinero_libro_armado;$n$,
    $v$from retail.fn_flujo_lineas(v_hoy - 29, v_hoy) l;$v$,
    $n$from retail.fn_flujo_lineas_de(v_hoy - 29, v_hoy, v_libro) l;$n$
  ]);
create or replace function retail.fn_flujo_caja_proyeccion(p_semanas integer default 6)
returns jsonb
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select retail.fn_flujo_caja_proyeccion_de(p_semanas, null)
$$;

-- 11. El Flujo entre dos días. Su cuerpo ya vivía en `fn_flujo_caja_real_de` (20261114010000), que recibía los saldos; ahora recibe también el libro.
--     La de cinco datos se quita: nadie más la llama, y dejar las dos sería tener el cuerpo dos veces.
select pg_temp.libro_una_vez_mudar('retail.fn_flujo_caja_real_de(date,date,numeric,numeric,numeric)',
  $cabecera$create or replace function retail.fn_flujo_caja_real_de(p_desde date, p_hasta date, p_inicial numeric, p_final numeric, p_por_volver numeric, p_libro retail.dinero_libro_armado)
returns jsonb
language plpgsql stable set search_path = retail, public, extensions$cabecera$,
  array[
    $v$  v_inicial := coalesce(p_inicial, retail.fn_flujo_disponible(p_desde - 1));
  v_final := coalesce(p_final, retail.fn_flujo_disponible(v_hasta));$v$,
    $n$  -- 20261223214000: el libro, una vez: el que le dan si alcanza o el suyo. De ahí salen los saldos, las líneas y lo de antes del arranque.
  v_libro := retail.fn_dinero_libro_armar(v_hasta, p_libro);
  v_inicial := coalesce(p_inicial, (select a.disponible from retail.fn_flujo_saldos_al(p_desde - 1, v_libro) a));
  v_final := coalesce(p_final, (select a.disponible from retail.fn_flujo_saldos_al(v_hasta, v_libro) a));$n$,
    $v$  v_final numeric;
  v_out jsonb;$v$,
    $n$  v_final numeric;
  v_libro retail.dinero_libro_armado;
  v_out jsonb;$n$,
    $v$from retail.fn_flujo_lineas(p_desde, v_hasta) l$v$,
    $n$from retail.fn_flujo_lineas_de(p_desde, v_hasta, v_libro) l$n$,
    $v$coalesce(p_por_volver, retail.fn_flujo_por_volver(v_hasta))$v$,
    $n$coalesce(p_por_volver, (select a.por_volver from retail.fn_flujo_saldos_al(v_hasta, v_libro) a))$n$,
    $v$retail.fn_flujo_antes_del_arranque(p_desde, v_hasta)$v$,
    $n$retail.fn_flujo_antes_del_arranque_de(p_desde, v_hasta, v_libro)$n$
  ]);
create or replace function retail.fn_flujo_caja_real(p_desde date, p_hasta date default null)
returns jsonb
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select retail.fn_flujo_caja_real_de(p_desde, p_hasta, null, null, null, null)
$$;

-- 12. Varios días de una vez («Movimientos»): el libro hasta el último día pedido, y de él los saldos de cada fecha y las líneas de cada día.
create or replace function retail.fn_flujo_caja_real_dias(p_dias date[])
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_libro retail.dinero_libro_armado;
begin
  perform retail.fn_exigir_estados_financieros_de_todo();
  if p_dias is null or cardinality(p_dias) = 0 or cardinality(p_dias) > 31 or array_position(p_dias, null) is not null then
    raise exception 'Los días del flujo no son válidos: de 1 a 31, sin vacíos.' using errcode = 'P0001';
  end if;
  v_libro := retail.fn_dinero_libro_armar((select max(d) from unnest(p_dias) d), null);
  -- Los saldos, UNA vez por fecha (el día anterior a cada día y el día mismo), y cada día con `fn_flujo_caja_real_de`: el mismo cuerpo de
  -- `fn_flujo_caja_real`, con sus validaciones. Cada día se arma por separado y no en un solo rango: una caja que cierra pasada la medianoche
  -- se lee distinto si se mira con el día siguiente (ADR-0769).
  return (
    with
    dias as (select distinct d from unnest(p_dias) d),
    fechas as (select distinct x.f from dias, lateral (values (dias.d - 1), (dias.d)) x(f)),
    por_fecha as materialized (
      select f.f, s.disponible, s.por_volver from fechas f cross join lateral retail.fn_flujo_saldos_al(f.f, v_libro) s
    )
    select jsonb_object_agg(d.d::text, retail.fn_flujo_caja_real_de(d.d, d.d, antes.disponible, ese.disponible, ese.por_volver, v_libro))
      from dias d
      join por_fecha antes on antes.f = d.d - 1
      join por_fecha ese on ese.f = d.d
  );
end
$$;
drop function if exists retail.fn_flujo_caja_real_de(date, date, numeric, numeric, numeric);

-- 13. El Resumen: las tres partes que leen el libro usan el mismo. Se arma en la primera que lo necesita y DENTRO de su bloque, así una falla al
--     armarlo sigue siendo la falla de esa parte. Mirando una sola tienda solo «cuentas» lo lee, y ahí lo arma ella después de ver el permiso.
select pg_temp.libro_una_vez_mudar('retail.fn_resumen_finanzas_partes(uuid,boolean,text[])',
  $cabecera$create or replace function retail.fn_resumen_finanzas_partes(p_ubicacion_id uuid default null, p_solo_empresa boolean default false, p_partes text[] default null)
returns jsonb
language plpgsql stable security definer set search_path = retail, public, extensions$cabecera$,
  array[
    $v$from retail.fn_cuentas_dinero_saldos(v_hoy, v_ubic) c$v$,
    $n$from retail.fn_cuentas_dinero_saldos_de(v_hoy, v_ubic, v_libro) c$n$,
    $v$  v_er retail.fila_estado_resultados[];$v$,
    $n$  v_er retail.fila_estado_resultados[];
  -- 20261223214000: el libro del dinero hasta hoy, armado UNA vez en esta lectura; lo usan «cuentas», «flujo» y «sin_cuenta».
  v_libro retail.dinero_libro_armado;$n$,
    $v$  if v_todo or 'cuentas' = any (p_partes) then
    v_t0 := clock_timestamp();
    begin$v$,
    $n$  if v_todo or 'cuentas' = any (p_partes) then
    v_t0 := clock_timestamp();
    begin
      if v_todas or v_empresa then
        v_libro := retail.fn_dinero_libro_armar(v_hoy, v_libro);
      end if;$n$,
    $v$        v_sec := retail.fn_flujo_caja_proyeccion(6);$v$,
    $n$        v_libro := retail.fn_dinero_libro_armar(v_hoy, v_libro);
        v_sec := retail.fn_flujo_caja_proyeccion_de(6, v_libro);$n$,
    $v$  if v_todo or 'sin_cuenta' = any (p_partes) then
    v_t0 := clock_timestamp();
    if v_todas or v_empresa then
      begin$v$,
    $n$  if v_todo or 'sin_cuenta' = any (p_partes) then
    v_t0 := clock_timestamp();
    if v_todas or v_empresa then
      begin
        v_libro := retail.fn_dinero_libro_armar(v_hoy, v_libro);$n$,
    $v$from retail.fn_dinero_sin_cuenta(v_mes, v_hoy) s;$v$,
    $n$from retail.fn_dinero_sin_cuenta_de(v_mes, v_hoy, v_libro) s;$n$
  ]);

-- 14. Lo interno, cerrado: quien pudiera llamar a una `_de` le pasaría un libro inventado. (En `retail`, una función nueva nace abierta a
--     `authenticated`: por eso se cierra una por una.)
revoke all on function retail.fn_dinero_libro_armar(date, retail.dinero_libro_armado) from public, anon, authenticated;
revoke all on function retail.fn_dinero_libro_al(date, retail.dinero_libro_armado) from public, anon, authenticated;
revoke all on function retail.fn_cuentas_dinero_saldos_de(date, uuid, retail.dinero_libro_armado) from public, anon, authenticated;
revoke all on function retail.fn_flujo_saldos_al(date, retail.dinero_libro_armado) from public, anon, authenticated;
revoke all on function retail.fn_flujo_lineas_de(date, date, retail.dinero_libro_armado) from public, anon, authenticated;
revoke all on function retail.fn_flujo_antes_del_arranque_de(date, date, retail.dinero_libro_armado) from public, anon, authenticated;
revoke all on function retail.fn_dinero_sin_cuenta_de(date, date, retail.dinero_libro_armado) from public, anon, authenticated;
revoke all on function retail.fn_flujo_caja_proyeccion_de(integer, retail.dinero_libro_armado) from public, anon, authenticated;
revoke all on function retail.fn_flujo_caja_real_de(date, date, numeric, numeric, numeric, retail.dinero_libro_armado) from public, anon, authenticated;
comment on function retail.fn_cuentas_dinero_saldos_de(date, uuid, retail.dinero_libro_armado) is
  'USO INTERNO (ADR-0769). El cuerpo de fn_cuentas_dinero_saldos, que lee el libro ya armado que le den. Con p_libro nulo, arma el suyo.';
comment on function retail.fn_flujo_lineas_de(date, date, retail.dinero_libro_armado) is
  'USO INTERNO (ADR-0769). El cuerpo de fn_flujo_lineas, que lee el libro ya armado que le den. Con p_libro nulo, arma el suyo.';
comment on function retail.fn_flujo_antes_del_arranque_de(date, date, retail.dinero_libro_armado) is
  'USO INTERNO (ADR-0769). El cuerpo de fn_flujo_antes_del_arranque, que lee el libro ya armado que le den. Con p_libro nulo, arma el suyo.';
comment on function retail.fn_dinero_sin_cuenta_de(date, date, retail.dinero_libro_armado) is
  'USO INTERNO (ADR-0769). El cuerpo de fn_dinero_sin_cuenta, que lee el libro ya armado que le den. Con p_libro nulo, arma el suyo.';
comment on function retail.fn_flujo_caja_proyeccion_de(integer, retail.dinero_libro_armado) is
  'USO INTERNO (ADR-0769). El cuerpo de fn_flujo_caja_proyeccion: arma el libro una vez, o usa el que le den si llega hasta hoy.';
comment on function retail.fn_flujo_caja_real_de(date, date, numeric, numeric, numeric, retail.dinero_libro_armado) is
  'USO INTERNO (ADR-0769). El cuerpo de fn_flujo_caja_real: usa los saldos y el libro que le den, y arma lo que falte (el libro, una vez).';

-- 15. Comprobación: cada cuerpo es el que se probó y cada permiso, el que era (o no se aplicó nada: todo va en una transacción).
do $comprobar$
declare
  v record;
  v_md5 text;
begin
  for v in
    select * from (values
      ('retail.fn_dinero_libro_armar(date,retail.dinero_libro_armado)', 'aeee0135975fa160bcab7313bb242104', false),
      ('retail.fn_dinero_libro_al(date,retail.dinero_libro_armado)', 'b422c0329a80c24ca8bf05b1d90e25d2', false),
      ('retail.fn_cuentas_dinero_saldos_de(date,uuid,retail.dinero_libro_armado)', '062095d86a14d62367ec9b471a0d15cd', false),
      ('retail.fn_flujo_saldos_al(date,retail.dinero_libro_armado)', '8c268db6fb279eb2fe34b40fe6ab50c6', false),
      ('retail.fn_flujo_lineas_de(date,date,retail.dinero_libro_armado)', 'ff2199edbb1c787c7c1ae7b7bdd54f66', false),
      ('retail.fn_flujo_antes_del_arranque_de(date,date,retail.dinero_libro_armado)', '1545deef9fb41fbc428d2e7bd46586bf', false),
      ('retail.fn_dinero_sin_cuenta_de(date,date,retail.dinero_libro_armado)', '5d47090d7342935c14d789437f702a81', false),
      ('retail.fn_flujo_caja_proyeccion_de(integer,retail.dinero_libro_armado)', '962b96fb320200a472a18d5363258541', false),
      ('retail.fn_flujo_caja_real_de(date,date,numeric,numeric,numeric,retail.dinero_libro_armado)', '465ec95d630e88a8534b0e316ee4688e', false),
      ('retail.fn_flujo_disponible(date)', '19d4de5f19ff9fd7dc567dd57715b52c', false),
      ('retail.fn_flujo_por_volver(date)', 'cdf603ce408818f0a85179efa548126b', false),
      ('retail.fn_flujo_lineas(date,date)', '2ab4ff8f247b979caf5934b4e9756ca1', false),
      ('retail.fn_flujo_antes_del_arranque(date,date)', 'a96f2e185cd49fbbe61ec7d25ff99e24', false),
      ('retail.fn_cuentas_dinero_saldos(date,uuid)', '080a7db0da6befe001782a903cd90fb2', true),
      ('retail.fn_dinero_sin_cuenta(date,date)', '3ff4b331b7dd9932628e34caf954bed4', true),
      ('retail.fn_flujo_caja_proyeccion(integer)', '7fd48a851796e6d6005afcdd337712b1', true),
      ('retail.fn_flujo_caja_real(date,date)', '454d33199ce477f77b562448634c586f', true),
      ('retail.fn_flujo_caja_real_dias(date[])', 'bdcff24e13aebe648f9d5d20d7675a79', true),
      ('retail.fn_resumen_finanzas_partes(uuid,boolean,text[])', 'c6e3a31fa064a28e7acc5571091cdff4', true)
    ) as t(firma, nueva, con_sesion)
  loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(v.firma));
    if v_md5 is distinct from v.nueva then
      raise exception '20261223214000: % no quedó con el cuerpo de esta migración (md5 %).', v.firma, v_md5;
    end if;
    if has_function_privilege('authenticated', v.firma, 'execute') <> v.con_sesion or has_function_privilege('anon', v.firma, 'execute') then
      raise exception '20261223214000: el permiso de % no quedó como estaba.', v.firma;
    end if;
  end loop;
  if to_regprocedure('retail.fn_flujo_caja_real_de(date,date,numeric,numeric,numeric)') is not null then
    raise exception '20261223214000: quedó viva la fn_flujo_caja_real_de de cinco datos.';
  end if;
end
$comprobar$;

reset lock_timeout;
select '20261223214000 · QUEDÓ BIEN: el libro del dinero se arma una sola vez en Movimientos, en el Flujo, en la proyección y en el Resumen' as resultado;
