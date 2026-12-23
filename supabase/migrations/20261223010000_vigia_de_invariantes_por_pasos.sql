-- ADR-0757, parte 1: el vigía de invariantes termina siempre, y avisa si no (hallazgo H9 del informe del 2026-12-22).
--
-- EL PROBLEMA. `retail.fn_correr_invariantes()` (ADR-0632) es el control de cada madrugada que avisa si el inventario o la caja quedaron
-- en un estado imposible. Corre TODAS las invariantes en una sola llamada de PostgREST, y el rol con que PostgREST se conecta corta toda
-- sentencia a los 8 s. En 40 días de producción terminó 31 veces (5,75 s de media, 7,9 s la peor, 268 mil bloques) y unas 9 NO terminó:
-- la llamada se cortó, la transacción se deshizo entera y no quedó ni una fila. Lo único que lo decía era «El vigía no corre» en el
-- Observatorio, 26 horas después. Y crece con los datos: medido en una copia con un año de operación (131 mil ventas, 407 mil
-- movimientos, 144 mil filas de stock, 12 meses de fotos del diario), dos invariantes se llevan el 92 % del tiempo:
--   · INV-29 (la foto del diario contra el diario en vivo): 37,5 s y 1,46 millones de bloques. Arma el diario de TODOS los meses con
--     foto en una sola sentencia: un mes más cada mes.
--   · INV-23 (el stock por dueño): 11,2 s y 2,02 millones de bloques. Llama a `fn_reparto_de_la_fila` y a `fn_sede_con_dos_empresas`
--     una vez por cada fila de `stock` (144 mil veces).
--   Las otras 26 que se miran suman 4,2 s (2,4 s sin INV-10, que en esa copia trae 407 mil movimientos sin responsable; en producción, 9).
--
-- LO QUE HACE (una sola parte; nada de lo que ya existe cambia su firma ni su respuesta):
--   1. `invariantes_rondas`: UNA FILA POR RONDA del vigía: cuándo empezó, cuándo terminó, qué le tocaba mirar (`plan`) y qué no llegó a
--      mirar por tiempo (`sin_mirar`). Las rondas de antes se copian desde `invariantes_corridas` (todas terminaron: las que no, no
--      dejaron filas). `invariantes_corridas` gana `ms`: cuánto tardó cada invariante.
--   2. La ronda POR PASOS, para el trabajo programado: `fn_invariantes_abrir_ronda()` devuelve los pasos, `fn_correr_invariante(ronda,
--      invariante, parte)` mira UNA en su propia llamada (su propia transacción y su propio tope de tiempo) y
--      `fn_invariantes_cerrar_ronda(ronda, sin_mirar)` anota como «error» las que no se pudieron mirar y cierra. Una lenta ya no tumba a
--      las demás, y queda escrito cuál fue y cuánto tardó cada una.
--   3. Una invariante puede mirarse POR PARTES (`invariantes.partes_sql` y `parte_sql`): INV-29 se mira un mes por llamada
--      (`fn_foto_del_diario_distinta(mes)`), con la misma respuesta que entera. Su costo deja de depender de cuántos meses hay.
--   4. `fn_correr_invariantes()` (la de siempre: una sola llamada, para el SQL Editor y para la web que hoy está publicada) sigue igual
--      por fuera, anota su ronda y cuánto tardó cada invariante, y lleva su propio tope: `set statement_timeout = '60s'`.
--   5. `fn_invariantes_estado()` resume la última ronda CERRADA con las mismas claves de antes y suma `ultima_completa_en` (la última
--      ronda que miró todo), `sin_mirar` y `ronda`. La web vieja ignora las claves nuevas.
--   6. `fn_stock_dueno_descuadres()` (INV-23) se reescribe en una pasada: las mismas filas (md5 de la salida ordenada, con cada tipo de
--      descuadre sembrado) con 2,02 millones de bloques → 1.800.
--
-- DECIDÍ:
--   · Un paso por llamada y no un `set local statement_timeout` por invariante dentro de la función: Postgres arma el reloj al empezar
--     la sentencia de afuera y un cambio a media sentencia no lo mueve (lo dice ADR-0632 y sigue siendo cierto). El único tope de verdad
--     por invariante es que cada una sea su propia sentencia.
--   · Una invariante que no terminó se anota `error` (no un estado nuevo): es exactamente «no se pudo mirar», el Observatorio y Sentry
--     ya saben decirlo, y la web publicada no conoce otro valor. Cuáles fueron por tiempo lo dice `invariantes_rondas.sin_mirar`.
--   · El tope propio va en la definición de la función (`set statement_timeout`), porque PostgREST lo aplica a la transacción antes de
--     llamarla. Si esa versión de PostgREST no lo hiciera, cada paso tendría los 8 s del rol, que con INV-23 reescrita e INV-29 por
--     meses alcanzan. `fn_correr_invariante` anota en `invariantes_rondas.tope` el tope con que de verdad corrió (lo lee quien llama,
--     en el valor por defecto de `p_tope`): se comprueba con una consulta después de la primera madrugada.
--   · Una ronda por pasos vive 10 minutos: si la ruta se cae a la mitad, la ronda queda abierta como evidencia (sin `termino_en`) y no
--     traba a la del día siguiente.
--   · Un tope de 1.000 huellas por invariante (`fn_invariantes_tope`). El vigía sigue cada estado imposible uno por uno; con más de
--     mil ya no es una lista, y guardarla entera (406 mil huellas: unos 14 MB por madrugada y 406 mil filas conocidas) volvía
--     cuadrática cualquier comparación. Pasado el tope la invariante sale `error` con su conteo, sin huellas: avisa cada madrugada
--     hasta que se corrija la regla o el dato, o se apague. En producción la que más tiene es INV-10, con 9.
-- DESCARTÉ:
--   · Subir el tope del rol de PostgREST: alargaría el corte de TODAS las pantallas, no solo el de este trabajo.
--   · Mirar INV-29 solo algunos meses por noche: cambia cuándo se entera Felipe de una foto mala. Por partes mira todos, cada noche.
--   · Juntar INV-29 con la reconstrucción de las 4:00 (que arma el mismo diario media hora después): cambia el orden de los trabajos y
--     quién avisa. Queda escrito en el ADR como siguiente paso, no se hace aquí.
-- SE ROMPE SI: alguien pega una siembra vieja del vigía que no trae `partes_sql` (no pasa nada: las columnas de partes no las toca
--   ninguna siembra); alguien cambia la consulta de INV-29 sin cambiar `parte_sql` (lo ataja `pnpm pruebas:vigia-invariantes-ronda`,
--   que exige que por partes y entera den lo mismo); o el trabajo programado deja de llamar (la ronda no se abre: lo dice «El vigía no
--   corre» a las 26 h de la última ronda completa, y el aviso de cada hora de `/api/salud/rendimiento`).
--
-- PRODUCCIÓN. Una sola parte: no crea políticas ni toca disparadores, así que no toma las tablas de `auth`/`storage` (ADR-0195). Los
-- `alter table` son sobre `invariantes` e `invariantes_corridas`, que solo usan el vigía (3:30 de Lima) y el Observatorio del Admin
-- (lectura): agregan columnas sin valor por defecto (instantáneo) con `lock_timeout` de 3 s; si dice «lock timeout», se vuelve a pegar.
-- Idempotente: se puede pegar dos veces. Lleva candado md5 (ADR-0622): si `fn_correr_invariantes`, `fn_invariantes_estado` o
-- `fn_stock_dueno_descuadres` no tienen en la base el cuerpo de main ni el de este archivo, aborta sin cambiar nada y dice cuál.
-- Se pega ANTES de publicar la web nueva; la web publicada hoy sigue funcionando (llama a `fn_correr_invariantes`, que sigue ahí).
-- Para volver atrás rápido, sin borrar nada (ensayado el 2026-12-23): `alter table retail.invariantes_corridas drop constraint
-- invariantes_corridas_ronda_fkey` y volver a pegar `20261109152000` y `20261027222000` (sus tres funciones). Sin soltar la llave, la
-- función de antes falla al anotar su ronda. Después se puede pegar este archivo otra vez: copia las rondas que falten.
-- Para quitarla del todo: `drop table retail.invariantes_rondas cascade` (se lleva la llave foránea de `invariantes_corridas`), volver a pegar
-- `20261109152000` y `20261027222000` (sus tres funciones) y `drop function` de las siete nuevas (`fn_invariantes_tope`,
-- `fn_invariante_mirar`, `fn_invariante_anotar`, `fn_invariantes_abrir_ronda`, `fn_correr_invariante`, `fn_invariantes_cerrar_ronda` y
-- `fn_foto_del_diario_distinta`). Las columnas nuevas pueden quedarse: nada más las lee.

set lock_timeout = '3s';

-- ============================== CANDADO (corre primero) ==============================
-- Las tres funciones de abajo se reescriben ENTERAS desde su cuerpo de main. Si en la base el cuerpo vivo es otro (un parche en vivo, o
-- una migración de otra rama), pegar esto lo pisaría: el candado aborta todo y dice cuál. Acepta el cuerpo de main y el de este archivo.
do $candado$
declare
  r record;
  v_md5 text;
begin
  for r in select * from (values
    ('retail.fn_correr_invariantes()', 'f09ba1b4d3c8227db9961fabf5df73ce', '6ad5f6bf5841b3cd8f6ab3732c0a4cd1'),
    ('retail.fn_invariantes_estado()', '05852396c76bbcdf171b6ae5c32a074b', 'd2c46d4dbb98555180d693497cb5140f'),
    ('retail.fn_stock_dueno_descuadres()', '5dc41cd2443656d060c3bbeddccef941', '8feb6776a3c70020f213e4fa2f5d9d4d')
  ) as t(firma, md5_main, md5_nuevo) loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(r.firma));
    if v_md5 is null then
      raise exception '% no existe en esta base: pega antes el vigía de invariantes (20261109152000) y el stock por dueño (20261027222000).', r.firma;
    end if;
    if v_md5 not in (r.md5_main, r.md5_nuevo) then
      raise exception '% tiene otro cuerpo en esta base (md5 %): no es el de main ni el de este archivo. Reescríbela desde su definición real antes de pegar.', r.firma, v_md5;
    end if;
  end loop;
end
$candado$;

-- ============================== 1. Las rondas ==============================
create table if not exists retail.invariantes_rondas (
  -- El mismo id que llevan sus filas de `invariantes_corridas` (`corrida_id`).
  id uuid primary key,
  empezo_en timestamptz not null,
  -- Vacío: la ronda no se cerró (sigue en curso, o la ruta se cayó a la mitad). Una ronda por pasos vive 10 minutos.
  termino_en timestamptz,
  -- `de_una`: `fn_correr_invariantes()`, todo en una llamada. `por_pasos`: el trabajo programado, una invariante por llamada.
  modo text not null check (modo in ('de_una', 'por_pasos')),
  -- Lo que le tocaba mirar, en orden: [{"id": "INV-01"}, …, {"id": "INV-29", "partes": ["2026-10-01", "2026-11-01"]}].
  plan jsonb not null check (jsonb_typeof(plan) = 'array'),
  -- Lo ya mirado de una invariante por partes mientras le faltan partes: {"INV-29": {"2026-10-01": {"estado": …, "total": …, "ms": …}}}.
  avance jsonb not null default '{}'::jsonb check (jsonb_typeof(avance) = 'object'),
  -- Las invariantes que la ronda NO llegó a mirar por tiempo (se cortaron o no les llegó el turno). Vacío = ronda completa.
  sin_mirar text[] not null default '{}',
  -- El tope de tiempo (`statement_timeout`) con que corrieron sus pasos, visto desde quien llama: dice si PostgREST aplicó el de la función.
  tope text,
  constraint invariantes_rondas_termina_despues check (termino_en is null or termino_en >= empezo_en),
  -- Lo que no se miró se sabe recién al cerrar.
  constraint invariantes_rondas_sin_mirar_al_cerrar check (termino_en is not null or cardinality(sin_mirar) = 0)
);
comment on table retail.invariantes_rondas is
  'ADR-0757: una fila por ronda del vigía de invariantes: cuándo empezó y terminó, qué le tocaba mirar (plan) y qué no llegó a mirar por tiempo (sin_mirar). Una ronda es completa si terminó y sin_mirar está vacío. Las de antes de 20261223010000 se copiaron de invariantes_corridas y llevan el mismo instante en empezó y terminó (no se sabe cuánto duraron).';
create index if not exists invariantes_rondas_empezo_idx on retail.invariantes_rondas (empezo_en);
alter table retail.invariantes_rondas enable row level security;
revoke all on table retail.invariantes_rondas from public, anon, authenticated;

-- Las rondas de antes: cada `corrida_id` que dejó filas terminó (la que se cortaba se deshacía entera).
insert into retail.invariantes_rondas (id, empezo_en, termino_en, modo, plan)
select c.corrida_id, min(c.corrida_en), min(c.corrida_en), 'de_una',
       jsonb_agg(jsonb_build_object('id', c.invariante_id) order by c.invariante_id)
  from retail.invariantes_corridas c
 group by c.corrida_id
on conflict (id) do nothing;

-- Cuánto tardó cada invariante, y a qué ronda pertenece cada fila (ninguna fila sin su ronda).
alter table retail.invariantes_corridas
  add column if not exists ms integer,
  drop constraint if exists invariantes_corridas_ms_no_negativo,
  add constraint invariantes_corridas_ms_no_negativo check (ms is null or ms >= 0),
  drop constraint if exists invariantes_corridas_ronda_fkey,
  add constraint invariantes_corridas_ronda_fkey foreign key (corrida_id) references retail.invariantes_rondas (id);
comment on column retail.invariantes_corridas.ms is
  'ADR-0757: milisegundos que tardó en mirarse esa invariante en esa ronda (la suma de sus partes, si se mira por partes). Vacío en las rondas de antes de 20261223010000.';

-- Una invariante que crece con la historia se mira por partes: `partes_sql` lista las partes (una columna de texto) y `parte_sql` es la
-- misma consulta para UNA parte, que llega en `$2`. Las dos o ninguna. No las toca la siembra (`scripts/chaos/vigia-semilla.mjs`).
alter table retail.invariantes
  add column if not exists partes_sql text,
  add column if not exists parte_sql text,
  drop constraint if exists invariantes_partes_las_dos,
  add constraint invariantes_partes_las_dos check ((partes_sql is null) = (parte_sql is null) and (parte_sql is null or position('$2' in parte_sql) > 0));
comment on column retail.invariantes.partes_sql is
  'ADR-0757: si la invariante se mira por partes, la consulta que las lista (una columna de texto). El trabajo programado mira una parte por llamada. Vacío: se mira entera.';
comment on column retail.invariantes.parte_sql is
  'ADR-0757: la consulta de la invariante para UNA parte (llega en $2). Tiene que dar, sumando todas las partes, lo mismo que `sql`: lo exige pnpm pruebas:vigia-invariantes-ronda.';

-- ============================== 2. INV-23 en una pasada ==============================
-- ANTES: por cada fila de `stock` (144 mil con un año de datos) llamaba a `fn_reparto_de_la_fila` (dos lecturas por llave) y a
-- `fn_sede_con_dos_empresas`: 11,2 s y 2,02 millones de bloques. AHORA: `stock` y `stock_dueno` se leen una vez, se agrupan por prenda,
-- sede y sububicación (el `group by` junta los `null` como el `is not distinct from` de antes) y la pregunta por la sede se hace una vez
-- por sede con reparto, no por fila. La regla es la misma de `fn_reparto_de_la_fila`, escrita aquí: lo de la casa es lo que hay en `stock`
-- menos lo de los demás dueños, y ninguna parte puede ser negativa ni tener más apartado que cantidad. SI ESA REGLA CAMBIA, ESTA TAMBIÉN
-- (lo vigila `pnpm pruebas:vigia-invariantes-ronda`, que compara esta función con la de antes sobre cada tipo de descuadre).
create or replace function retail.fn_stock_dueno_descuadres()
returns table (variante_id uuid, ubicacion_id uuid, sububicacion_id uuid, motivo text)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  with fila as (
    select t.variante_id, t.ubicacion_id, t.sububicacion_id,
           coalesce(sum(t.cant), 0)::integer as cant, coalesce(sum(t.apart), 0)::integer as apart,
           coalesce(sum(t.de_otros), 0)::integer as de_otros, coalesce(sum(t.apart_de_otros), 0)::integer as apart_de_otros,
           bool_or(t.otro_pasa) as otro_pasa, bool_or(t.hay_reparto) as hay_reparto
      from (select s.variante_id, s.ubicacion_id, s.sububicacion_id, s.cantidad as cant, s.cantidad_apartada as apart,
                   null::integer as de_otros, null::integer as apart_de_otros, false as otro_pasa, false as hay_reparto
              from retail.stock s
            union all
            select d.variante_id, d.ubicacion_id, d.sububicacion_id, null, null, d.cantidad, d.cantidad_apartada,
                   d.cantidad < 0 or d.cantidad_apartada < 0 or d.cantidad_apartada > d.cantidad,
                   d.cantidad <> 0 or d.cantidad_apartada <> 0
              from retail.stock_dueno d) t
     group by t.variante_id, t.ubicacion_id, t.sububicacion_id),
  sedes as (
    select u.ubicacion_id, retail.fn_sede_con_dos_empresas(u.ubicacion_id) as dos
      from (select distinct d.ubicacion_id from retail.stock_dueno d where d.cantidad <> 0 or d.cantidad_apartada <> 0) u)
  select f.variante_id, f.ubicacion_id, f.sububicacion_id,
         case when x.pasa then 'lo de los dueños pasa del stock de la fila'
              else 'hay reparto por dueño en una sede donde no operan dos empresas' end
    from fila f
   cross join lateral (
     select f.otro_pasa
            or f.cant - f.de_otros < 0
            or f.apart - f.apart_de_otros < 0
            or f.apart - f.apart_de_otros > f.cant - f.de_otros as pasa) x
   where x.pasa
      or (f.hay_reparto and not (select s.dos from sedes s where s.ubicacion_id = f.ubicacion_id))
$$;
revoke all on function retail.fn_stock_dueno_descuadres() from public, anon, authenticated;
comment on function retail.fn_stock_dueno_descuadres() is
  'ADR-0542: filas de stock cuyo reparto por dueño no cuadra. Siempre cero filas; la usan las pruebas, /chaos y el vigía (INV-23). ADR-0757: en una pasada sobre stock y stock_dueno (la regla de fn_reparto_de_la_fila, escrita aquí).';

-- ============================== 3. INV-29, un mes por llamada ==============================
-- La misma comparación de `fn_fotos_del_diario_distintas()` (20261109184000), para UN mes: lo que la foto sirve contra el diario armado
-- en vivo. Devuelve la fila de ese mes si su foto está vigente y no coincide; nada si coincide o si la foto no está vigente.
create or replace function retail.fn_foto_del_diario_distinta(p_mes date)
returns table (mes date, guardada text, viva text)
language plpgsql
volatile
security definer
set search_path = retail, public, extensions
as $$
declare
  v_rol text := nullif(auth.role(), '');
  v_antes text := current_setting('request.jwt.claim.role', true);
begin
  if not (v_rol is not distinct from 'service_role' or (v_rol is null and session_user in ('postgres', 'supabase_admin'))) then
    raise exception 'La revisión de las fotos del diario es del vigía.' using errcode = '42501';
  end if;
  perform set_config('request.jwt.claim.role', 'service_role', true);
  return query
  select c.mes, c.guardada, c.viva
    from (select f.mes,
                 (select encode(sha256(convert_to(coalesce(string_agg(x.t, E'\n' order by x.t), ''), 'UTF8')), 'hex')
            from (select retail.fn_diario_linea_texto(a.fecha, a.ubicacion_id, a.asiento, a.regla, a.cuenta, a.debe, a.haber,
                                                      a.origen_tabla, a.origen_id, a.glosa) t
                    from retail.diario_foto_lineas a where a.mes = f.mes) x) guardada,
                 (select encode(sha256(convert_to(coalesce(string_agg(x.t, E'\n' order by x.t), ''), 'UTF8')), 'hex')
            from (select retail.fn_diario_linea_texto(a.fecha, a.ubicacion_id, a.asiento, a.regla, a.cuenta, a.debe, a.haber,
                                                      a.origen_tabla, a.origen_id, a.glosa) t
                    from retail.fn_asientos(f.mes, (f.mes + interval '1 month - 1 day')::date, null) a) x) viva
            from retail.diario_fotos f
           where f.mes = date_trunc('month', p_mes)::date
             and retail.fn_foto_diario_vale(f.mes)) c
   where c.guardada is distinct from c.viva;
  perform set_config('request.jwt.claim.role', coalesce(v_antes, ''), true);
end;
$$;
comment on function retail.fn_foto_del_diario_distinta(date) is
  'ADR-0757: fn_fotos_del_diario_distintas para UN mes (la parte de INV-29 que el vigía mira en cada llamada). Solo la llave de servicio o postgres sin sesión.';
revoke all on function retail.fn_foto_del_diario_distinta(date) from public, anon, authenticated;
grant execute on function retail.fn_foto_del_diario_distinta(date) to service_role;

update retail.invariantes
   set partes_sql = $inv$select f.mes::text from retail.diario_fotos f where retail.fn_foto_diario_vale(f.mes)$inv$,
       parte_sql = $inv$select mes, guardada, viva from retail.fn_foto_del_diario_distinta($2::date)$inv$
 where id = 'INV-29'
   and (partes_sql, parte_sql) is distinct from
       ($inv$select f.mes::text from retail.diario_fotos f where retail.fn_foto_diario_vale(f.mes)$inv$,
        $inv$select mes, guardada, viva from retail.fn_foto_del_diario_distinta($2::date)$inv$);

-- ============================== 4. Las dos piezas de mirar una invariante ==============================
-- EL TOPE. El vigía sigue cada estado imposible por su huella, uno por uno: sirve para decenas, no para cientos de miles. Sin tope,
-- una invariante con 406 mil filas que violan (pasó en la copia con un año de datos: los movimientos sintéticos no tienen responsable)
-- guardaba cada madrugada un arreglo de unos 14 MB en `invariantes_corridas` y 406 mil filas en `invariantes_conocidas`, y cualquier
-- comparación entre dos rondas se volvía cuadrática. Con más de 1.000 huellas distintas la invariante sale `error`, diciendo cuántas
-- filas la violan: ya no es una lista que mirar, es una regla o un dato que corregir (como INV-03 antes de su primera corrida, ADR-0632).
create or replace function retail.fn_invariantes_tope()
returns integer
language sql
immutable
as $$ select 1000 $$;
comment on function retail.fn_invariantes_tope() is
  'ADR-0757: cuántas huellas distintas sigue el vigía por invariante como mucho (1.000). Con más, la invariante sale error con su conteo: no se guardan ni se comparan una por una.';
revoke all on function retail.fn_invariantes_tope() from public, anon, authenticated;

-- MIRAR: corre la consulta de una invariante (o de una de sus partes) con el envoltorio de siempre: cuántas filas violan y la huella de
-- cada una (md5 de las columnas de su clave; nunca la fila entera: sus cifras cambian de un día a otro). Las huellas salen ordenadas y
-- sin repetir, como siempre, y nunca más que el tope. Un error de la consulta sale `error` con su motivo, nunca `limpia`. `others` no
-- atrapa una cancelación: si el tope de tiempo corta, se corta la llamada entera.
create or replace function retail.fn_invariante_mirar(
  p_sql text, p_clave text[], p_parte text default null,
  out estado text, out total integer, out huellas text[], out mensaje text)
language plpgsql
set search_path = retail, public, extensions
as $$
declare
  v_completa boolean;
  v_tope integer := retail.fn_invariantes_tope();
begin
  begin
    -- Las huellas se piden de a una más que el tope: si llegan todas, la invariante se pasó, y no hace falta contarlas ni cargarlas.
    execute format(
      'with z as materialized (
         select md5((select jsonb_object_agg(k, j -> k) from unnest($1::text[]) k)::text) as h, j ?& $1 as completa
           from (select to_jsonb(x) as j from (%s) x) y)
       select (select count(*)::integer from z),
              (select coalesce(bool_and(completa), true) from z),
              coalesce((select array_agg(d.h) from (select distinct h from z order by h limit $3) d), ''{}''::text[])',
      p_sql)
      using p_clave, p_parte, v_tope + 1
      into total, v_completa, huellas;
    if not v_completa then
      raise exception 'La clave (%) nombra una columna que la consulta no devuelve.', array_to_string(p_clave, ', ');
    end if;
    if cardinality(huellas) > v_tope then
      raise exception 'Viola % filas, con más de % huellas distintas: el vigía no las sigue una por una. Corrige la regla o los datos, o apágala (retail.invariantes.activa).',
        total, v_tope;
    end if;
    estado := case when total = 0 then 'limpia' else 'viola' end;
    mensaje := null;
  exception when others then
    estado := 'error';
    total := 0;
    huellas := '{}';
    mensaje := left(sqlerrm, 300);
  end;
end $$;
comment on function retail.fn_invariante_mirar(text, text[], text) is
  'ADR-0757: pieza interna del vigía: corre la consulta de una invariante (o de una parte, en $2) y devuelve estado, total, huellas (hasta fn_invariantes_tope) y mensaje. Nadie de afuera la ejecuta.';
revoke all on function retail.fn_invariante_mirar(text, text[], text) from public, anon, authenticated, service_role;

-- ANOTAR: compara lo encontrado con lo que ya se sabía (la línea base y lo aceptado), retira lo conocido que ya no aparece y guarda
-- la fila de la invariante en su ronda. Es la misma cuenta que hacía `fn_correr_invariantes` dentro de su bucle (20261109152000).
create or replace function retail.fn_invariante_anotar(
  p_ronda uuid, p_en timestamptz, p_invariante text, p_estado text, p_total integer, p_huellas text[], p_mensaje text, p_ms integer)
returns integer
language plpgsql
set search_path = retail, public, extensions
as $$
declare
  v_base timestamptz;
  v_nuevas integer := 0;
begin
  if p_estado in ('limpia', 'viola') then
    v_base := (select i.linea_base_en from retail.invariantes i where i.id = p_invariante);
    if v_base is null then
      -- Primera vez que se mira (o cambió su consulta o su clave): lo que hay hoy ya estaba. Es la línea base, no algo nuevo.
      update retail.invariantes_conocidas set resuelta_en = greatest(p_en, desde) where invariante_id = p_invariante and resuelta_en is null;
      insert into retail.invariantes_conocidas (invariante_id, huella, motivo, desde)
      select p_invariante, h, 'heredada', p_en from unnest(p_huellas) h;
      update retail.invariantes set linea_base_en = p_en where id = p_invariante;
    else
      -- Lo conocido que ya no aparece se retira: si vuelve a romperse, cuenta otra vez como nuevo. `greatest`: algo aceptado mientras la
      -- ronda corría nació después de `p_en`, y no puede retirarse antes de nacer. La resta se hace como conjunto (`except` y un cruce
      -- por la huella), nunca comparando cada conocida contra el arreglo entero (`huella <> all (…)`), que es cuadrático.
      update retail.invariantes_conocidas k set resuelta_en = greatest(p_en, k.desde)
        from (select c.huella from retail.invariantes_conocidas c
               where c.invariante_id = p_invariante and c.resuelta_en is null
              except
              select unnest(p_huellas)) r
       where k.invariante_id = p_invariante and k.resuelta_en is null and k.huella = r.huella;
      v_nuevas := (select count(*)
                     from (select unnest(p_huellas)
                           except
                           select k.huella from retail.invariantes_conocidas k
                            where k.invariante_id = p_invariante and k.resuelta_en is null) n);
    end if;
  end if;
  insert into retail.invariantes_corridas (corrida_id, corrida_en, invariante_id, estado, total, nuevas, huellas, mensaje, ms)
  values (p_ronda, p_en, p_invariante, p_estado, p_total, v_nuevas, p_huellas, p_mensaje, p_ms);
  return v_nuevas;
end $$;
comment on function retail.fn_invariante_anotar(uuid, timestamptz, text, text, integer, text[], text, integer) is
  'ADR-0757: pieza interna del vigía: cuenta lo nuevo contra lo conocido, retira lo que ya no aparece y guarda la fila de la invariante en su ronda. Nadie de afuera la ejecuta.';
revoke all on function retail.fn_invariante_anotar(uuid, timestamptz, text, text, integer, text[], text, integer)
  from public, anon, authenticated, service_role;

-- ============================== 5. La ronda de una sola llamada (la de siempre) ==============================
-- Misma puerta, mismo candado y misma respuesta que 20261109152000. Lo nuevo: anota su ronda, cuánto tardó cada invariante y no corre si
-- hay una ronda por pasos en curso. Con su propio tope de tiempo (PostgREST lo aplica antes de llamarla; en el SQL Editor manda el suyo).
create or replace function retail.fn_correr_invariantes()
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
set statement_timeout = '60s'
as $$
declare
  v_rol text := nullif(auth.role(), '');
  v_ronda uuid := gen_random_uuid();
  v_en timestamptz := clock_timestamp();
  v_t0 timestamptz;
  v record;
  v_estado text;
  v_total integer;
  v_huellas text[];
  v_mensaje text;
begin
  -- Solo el trabajo programado (llave de servicio) o el SQL Editor (postgres SIN sesión de nadie). `is not distinct from`: con un
  -- `=`, un rol nulo daría null y el candado quedaría abierto. Una cuenta con sesión (aunque sea Admin) no la corre: no es suya.
  if not (v_rol is not distinct from 'service_role' or (v_rol is null and session_user in ('postgres', 'supabase_admin'))) then
    raise exception 'El vigía de invariantes solo lo corre el trabajo programado.' using errcode = '42501';
  end if;
  -- Un reintento del trabajo programado mientras la anterior sigue: la segunda vuelve sin hacer nada. Tampoco corre encima de una
  -- ronda por pasos que sigue abierta (el mismo candado lo toma `fn_invariantes_abrir_ronda`).
  if not pg_try_advisory_xact_lock(hashtext('retail.fn_correr_invariantes'))
     or exists (select 1 from retail.invariantes_rondas x where x.termino_en is null and x.empezo_en > v_en - interval '10 minutes') then
    return jsonb_build_object('ok', false, 'motivo', 'ya_corriendo');
  end if;

  insert into retail.invariantes_rondas (id, empezo_en, modo, plan)
  values (v_ronda, v_en, 'de_una',
          (select coalesce(jsonb_agg(jsonb_build_object('id', i.id) order by i.id), '[]'::jsonb) from retail.invariantes i));

  for v in select * from retail.invariantes order by id loop
    v_t0 := clock_timestamp();
    v_total := 0;
    v_huellas := '{}';
    if not v.activa then
      v_estado := 'omitida';
      v_mensaje := 'Apagada (retail.invariantes.activa = false).';
    elsif v.requiere_sesion then
      v_estado := 'omitida';
      v_mensaje := 'Necesita una sesión con permisos que el trabajo programado no tiene; la mira /chaos como líder.';
    else
      select m.estado, m.total, m.huellas, m.mensaje into v_estado, v_total, v_huellas, v_mensaje
        from retail.fn_invariante_mirar(v.sql, v.clave) m;
    end if;
    perform retail.fn_invariante_anotar(v_ronda, v_en, v.id, v_estado, v_total, v_huellas, v_mensaje,
                                        round(extract(epoch from clock_timestamp() - v_t0) * 1000)::integer);
  end loop;

  update retail.invariantes_rondas set termino_en = clock_timestamp() where id = v_ronda;
  return retail.fn_invariantes_estado();
end $$;
comment on function retail.fn_correr_invariantes() is
  'ADR-0632: corre las invariantes activas en una sola llamada, guarda la corrida y devuelve el resumen (fn_invariantes_estado). ADR-0757: anota su ronda y cuánto tardó cada una, con tope propio de 60 s. Solo la llave de servicio o postgres sin sesión.';

-- ============================== 6. La ronda por pasos (el trabajo programado) ==============================
-- ABRIR: anota la ronda y devuelve sus pasos, uno por invariante (o uno por parte, si se mira por partes). Si otra ronda sigue en
-- curso, vuelve sin hacer nada (`ya_corriendo`), como siempre.
create or replace function retail.fn_invariantes_abrir_ronda()
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_rol text := nullif(auth.role(), '');
  v_ronda uuid := gen_random_uuid();
  v_en timestamptz := clock_timestamp();
  v record;
  v_partes text[];
  v_plan jsonb := '[]'::jsonb;
  v_pasos jsonb := '[]'::jsonb;
begin
  if not (v_rol is not distinct from 'service_role' or (v_rol is null and session_user in ('postgres', 'supabase_admin'))) then
    raise exception 'El vigía de invariantes solo lo corre el trabajo programado.' using errcode = '42501';
  end if;
  if not pg_try_advisory_xact_lock(hashtext('retail.fn_correr_invariantes'))
     or exists (select 1 from retail.invariantes_rondas x where x.termino_en is null and x.empezo_en > v_en - interval '10 minutes') then
    return jsonb_build_object('ok', false, 'motivo', 'ya_corriendo');
  end if;

  for v in select * from retail.invariantes order by id loop
    v_partes := null;
    if v.partes_sql is not null and v.activa and not v.requiere_sesion then
      begin
        execute format('select array_agg(p order by p) from (%s) t(p)', v.partes_sql) into v_partes;
      exception when others then
        -- No se pudo armar la lista de partes: se mira entera, nunca se salta.
        v_partes := null;
      end;
    end if;
    if v_partes is null then
      -- Entera (también si la lista de partes salió vacía: no hay nada que partir).
      v_plan := v_plan || jsonb_build_object('id', v.id);
      v_pasos := v_pasos || jsonb_build_object('id', v.id);
    else
      v_plan := v_plan || jsonb_build_object('id', v.id, 'partes', to_jsonb(v_partes));
      v_pasos := v_pasos || (select jsonb_agg(jsonb_build_object('id', v.id, 'parte', p) order by p) from unnest(v_partes) p);
    end if;
  end loop;

  insert into retail.invariantes_rondas (id, empezo_en, modo, plan) values (v_ronda, v_en, 'por_pasos', v_plan);
  return jsonb_build_object('ok', true, 'ronda', v_ronda, 'empezo_en', v_en, 'pasos', v_pasos);
end $$;
comment on function retail.fn_invariantes_abrir_ronda() is
  'ADR-0757: abre una ronda por pasos del vigía y devuelve sus pasos ({id} o {id, parte}). ya_corriendo si otra ronda sigue en curso. Solo la llave de servicio o postgres sin sesión.';

-- UN PASO: mira UNA invariante (o una de sus partes) de una ronda abierta y la anota. Cada llamada es su propia transacción: si el tope
-- de tiempo la corta, se pierde solo este paso, y quien llama lo dice al cerrar. `p_tope` no lo manda nadie: su valor por defecto se
-- calcula ANTES de entrar a la función, así que es el tope con que de verdad corre la llamada (60s si PostgREST aplicó el de la
-- función; el del rol si no).
create or replace function retail.fn_correr_invariante(
  p_ronda uuid,
  p_invariante text,
  p_parte text default null,
  p_tope text default current_setting('statement_timeout', true))
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
set statement_timeout = '60s'
as $$
declare
  v_rol text := nullif(auth.role(), '');
  v_t0 timestamptz := clock_timestamp();
  v_ronda retail.invariantes_rondas%rowtype;
  v_inv retail.invariantes%rowtype;
  v_paso jsonb;
  v_avance jsonb;
  v_ms integer;
  v_ms_total integer;
  v_nuevas integer;
  v_estado text;
  v_total integer := 0;
  v_huellas text[] := '{}';
  v_mensaje text;
begin
  if not (v_rol is not distinct from 'service_role' or (v_rol is null and session_user in ('postgres', 'supabase_admin'))) then
    raise exception 'El vigía de invariantes solo lo corre el trabajo programado.' using errcode = '42501';
  end if;
  -- `for update`: dos pasos de la misma ronda nunca corren a la vez.
  select * into v_ronda from retail.invariantes_rondas x where x.id = p_ronda for update;
  if not found or v_ronda.modo <> 'por_pasos' then
    raise exception 'Esa ronda del vigía no existe o no es por pasos.' using errcode = 'P0001';
  end if;
  if v_ronda.termino_en is not null or v_ronda.empezo_en < v_t0 - interval '10 minutes' then
    raise exception 'Esa ronda del vigía ya se cerró o venció (una ronda vive 10 minutos).' using errcode = 'P0001';
  end if;
  v_paso := (select e from jsonb_array_elements(v_ronda.plan) e where e ->> 'id' = p_invariante limit 1);
  select * into v_inv from retail.invariantes i where i.id = p_invariante;
  if v_paso is null or v_inv.id is null then
    raise exception 'La invariante % no es de esta ronda.', coalesce(p_invariante, '(vacía)') using errcode = 'P0001';
  end if;
  if (v_paso ? 'partes') <> (p_parte is not null) or (p_parte is not null and not (v_paso -> 'partes') ? p_parte) then
    raise exception 'La invariante % % en esta ronda.', p_invariante,
      case when v_paso ? 'partes' then 'se mira por partes y falta decir cuál (o esa parte no es suya)' else 'se mira entera, no por partes' end
      using errcode = 'P0001';
  end if;
  -- Un paso repetido (un reintento de quien llama) no se mira dos veces.
  if exists (select 1 from retail.invariantes_corridas c where c.corrida_id = p_ronda and c.invariante_id = p_invariante)
     or (p_parte is not null and (v_ronda.avance -> p_invariante) ? p_parte) then
    return jsonb_build_object('ok', true, 'id', p_invariante, 'parte', p_parte, 'ya_estaba', true);
  end if;
  if v_ronda.tope is distinct from p_tope then
    update retail.invariantes_rondas set tope = p_tope where id = p_ronda;
  end if;

  if not v_inv.activa then
    v_estado := 'omitida';
    v_mensaje := 'Apagada (retail.invariantes.activa = false).';
  elsif v_inv.requiere_sesion then
    v_estado := 'omitida';
    v_mensaje := 'Necesita una sesión con permisos que el trabajo programado no tiene; la mira /chaos como líder.';
  elsif p_parte is null then
    select m.estado, m.total, m.huellas, m.mensaje into v_estado, v_total, v_huellas, v_mensaje
      from retail.fn_invariante_mirar(v_inv.sql, v_inv.clave) m;
  else
    -- Una parte: se guarda en el avance de la ronda. Recién con la última se junta todo y se anota la invariante.
    select m.estado, m.total, m.huellas, m.mensaje into v_estado, v_total, v_huellas, v_mensaje
      from retail.fn_invariante_mirar(v_inv.parte_sql, v_inv.clave, p_parte) m;
    v_ms := round(extract(epoch from clock_timestamp() - v_t0) * 1000)::integer;
    update retail.invariantes_rondas x
       set avance = jsonb_set(x.avance, array[p_invariante],
                              coalesce(x.avance -> p_invariante, '{}'::jsonb)
                              || jsonb_build_object(p_parte, jsonb_build_object('estado', v_estado, 'total', v_total,
                                                                               'huellas', to_jsonb(v_huellas), 'mensaje', v_mensaje,
                                                                               'ms', v_ms)))
     where x.id = p_ronda
    returning x.avance -> p_invariante into v_avance;
    if (select count(*) from jsonb_object_keys(v_avance)) < jsonb_array_length(v_paso -> 'partes') then
      return jsonb_build_object('ok', true, 'id', p_invariante, 'parte', p_parte, 'ms', v_ms, 'sigue', true);
    end if;
    -- Todas las partes miradas. Una sola con error deja la invariante en `error` (no se pudo mirar entera); si no, la suma de las
    -- partes: las filas que violan y la unión de sus huellas.
    v_mensaje := (select left('Parte ' || p.key || ': ' || coalesce(p.value ->> 'mensaje', 'sin mensaje'), 300)
                    from jsonb_each(v_avance) p where p.value ->> 'estado' = 'error' order by p.key limit 1);
    v_ms_total := (select sum((p.value ->> 'ms')::integer)::integer from jsonb_each(v_avance) p);
    if v_mensaje is not null then
      v_estado := 'error';
      v_total := 0;
      v_huellas := '{}';
    else
      v_total := (select sum((p.value ->> 'total')::integer)::integer from jsonb_each(v_avance) p);
      v_huellas := (select coalesce(array_agg(distinct h), '{}'::text[])
                      from jsonb_each(v_avance) p, jsonb_array_elements_text(p.value -> 'huellas') h);
      v_estado := case when v_total = 0 then 'limpia' else 'viola' end;
      -- El tope vale para la invariante entera, no solo para cada parte.
      if cardinality(v_huellas) > retail.fn_invariantes_tope() then
        v_estado := 'error';
        v_mensaje := format('Viola %s filas, con más de %s huellas distintas: el vigía no las sigue una por una. Corrige la regla o los datos, o apágala (retail.invariantes.activa).',
                            v_total, retail.fn_invariantes_tope());
        v_total := 0;
        v_huellas := '{}';
      end if;
    end if;
    v_nuevas := retail.fn_invariante_anotar(p_ronda, v_ronda.empezo_en, p_invariante, v_estado, v_total, v_huellas, v_mensaje, v_ms_total);
    return jsonb_build_object('ok', true, 'id', p_invariante, 'parte', p_parte, 'estado', v_estado, 'total', v_total,
                              'nuevas', v_nuevas, 'ms', v_ms, 'ms_total', v_ms_total, 'partes', jsonb_array_length(v_paso -> 'partes'));
  end if;

  v_ms := round(extract(epoch from clock_timestamp() - v_t0) * 1000)::integer;
  v_nuevas := retail.fn_invariante_anotar(p_ronda, v_ronda.empezo_en, p_invariante, v_estado, v_total, v_huellas, v_mensaje, v_ms);
  return jsonb_build_object('ok', true, 'id', p_invariante, 'estado', v_estado, 'total', v_total, 'nuevas', v_nuevas, 'ms', v_ms);
end $$;
comment on function retail.fn_correr_invariante(uuid, text, text, text) is
  'ADR-0757: mira UNA invariante (o una de sus partes) de una ronda por pasos abierta y la anota, con tope propio de 60 s. p_tope no se manda: anota el tope con que corrió la llamada. Solo la llave de servicio o postgres sin sesión.';

-- CERRAR: lo que la ronda no llegó a mirar queda escrito como `error` (nunca `limpia`), con el motivo que da quien llamó, y la ronda
-- se cierra. `p_sin_mirar`: [{"id": "INV-23", "motivo": "se cortó por tiempo (57014)", "ms": 60012}]; lo que no esté en esa lista y
-- tampoco tenga fila se anota «no corrió». Una apagada o una que necesita sesión no es «sin mirar»: sale `omitida`, como siempre.
-- Cerrar dos veces es inofensivo. Devuelve el resumen (`fn_invariantes_estado`).
create or replace function retail.fn_invariantes_cerrar_ronda(p_ronda uuid, p_sin_mirar jsonb default '[]'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_rol text := nullif(auth.role(), '');
  v_ronda retail.invariantes_rondas%rowtype;
  v_inv retail.invariantes%rowtype;
  v_paso jsonb;
  v_dicho jsonb;
  v_id text;
  v_mensaje text;
  v_sin text[] := '{}';
begin
  if not (v_rol is not distinct from 'service_role' or (v_rol is null and session_user in ('postgres', 'supabase_admin'))) then
    raise exception 'El vigía de invariantes solo lo corre el trabajo programado.' using errcode = '42501';
  end if;
  select * into v_ronda from retail.invariantes_rondas x where x.id = p_ronda for update;
  if not found or v_ronda.modo <> 'por_pasos' then
    raise exception 'Esa ronda del vigía no existe o no es por pasos.' using errcode = 'P0001';
  end if;
  if v_ronda.termino_en is null then
    for v_paso in select e from jsonb_array_elements(v_ronda.plan) e loop
      v_id := v_paso ->> 'id';
      continue when exists (select 1 from retail.invariantes_corridas c where c.corrida_id = p_ronda and c.invariante_id = v_id);
      select * into v_inv from retail.invariantes i where i.id = v_id;
      continue when v_inv.id is null;
      if not v_inv.activa then
        perform retail.fn_invariante_anotar(p_ronda, v_ronda.empezo_en, v_id, 'omitida', 0, '{}'::text[],
                                            'Apagada (retail.invariantes.activa = false).', 0);
        continue;
      elsif v_inv.requiere_sesion then
        perform retail.fn_invariante_anotar(p_ronda, v_ronda.empezo_en, v_id, 'omitida', 0, '{}'::text[],
          'Necesita una sesión con permisos que el trabajo programado no tiene; la mira /chaos como líder.', 0);
        continue;
      end if;
      v_dicho := (select e from jsonb_array_elements(case when jsonb_typeof(p_sin_mirar) = 'array' then p_sin_mirar else '[]'::jsonb end) e
                   where e ->> 'id' = v_id limit 1);
      v_mensaje := case when nullif(btrim(v_dicho ->> 'motivo'), '') is not null then 'No terminó: ' || btrim(v_dicho ->> 'motivo')
                        else 'No corrió: la ronda se cerró antes de mirarla' end
                   || case when v_paso ? 'partes'
                           then format(' (se miraron %s de %s partes)',
                                       (select count(*) from jsonb_object_keys(coalesce(v_ronda.avance -> v_id, '{}'::jsonb))),
                                       jsonb_array_length(v_paso -> 'partes'))
                           else '' end
                   || '.';
      perform retail.fn_invariante_anotar(
        p_ronda, v_ronda.empezo_en, v_id, 'error', 0, '{}'::text[], left(v_mensaje, 300),
        case when (v_dicho ->> 'ms') ~ '^[0-9]{1,9}$' then (v_dicho ->> 'ms')::integer end);
      v_sin := v_sin || v_id;
    end loop;
    update retail.invariantes_rondas set termino_en = clock_timestamp(), sin_mirar = v_sin where id = p_ronda;
  end if;
  return retail.fn_invariantes_estado();
end $$;
comment on function retail.fn_invariantes_cerrar_ronda(uuid, jsonb) is
  'ADR-0757: cierra una ronda por pasos: anota como error (con su motivo) lo que no se llegó a mirar, lo deja en sin_mirar y devuelve el resumen. Solo la llave de servicio o postgres sin sesión.';

-- ============================== 7. El resumen de la última ronda ==============================
-- Las mismas claves de 20261109152000 (la web publicada las lee tal cual), ahora de la última ronda CERRADA: una ronda por pasos a
-- medias no se muestra como si hubiera mirado poco. Suma `ultima_completa_en` (la última ronda que miró todo: de ahí sale «el vigía no
-- corre»), `sin_mirar` (cuántas no llegó a mirar esta ronda) y `ronda` (cuándo empezó y terminó, y con qué tope).
create or replace function retail.fn_invariantes_estado()
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_rol text := nullif(auth.role(), '');
  v_ronda retail.invariantes_rondas%rowtype;
  v_completa timestamptz;
  v_resumen jsonb;
begin
  if not (v_rol is not distinct from 'service_role'
          or (v_rol is null and session_user in ('postgres', 'supabase_admin'))
          or retail.fn_es_admin() is true) then
    raise exception 'El estado del vigía de invariantes lo ve el Admin.' using errcode = '42501';
  end if;
  -- La última ronda cerrada; `termino_en` e `id` desempatan dos rondas en el mismo instante.
  select * into v_ronda
    from retail.invariantes_rondas x
   where x.termino_en is not null
   order by x.empezo_en desc, x.termino_en desc, x.id desc
   limit 1;
  if not found then
    return jsonb_build_object('ultima_corrida_en', null);
  end if;
  v_completa := (select x.empezo_en from retail.invariantes_rondas x
                  where x.termino_en is not null and cardinality(x.sin_mirar) = 0
                  order by x.empezo_en desc limit 1);
  select jsonb_build_object(
           'ultima_corrida_en', v_ronda.empezo_en,
           'invariantes', count(*),
           'limpias', count(*) filter (where c.estado = 'limpia'),
           'violadas', count(*) filter (where c.estado = 'viola'),
           'nuevas_graves', coalesce(sum(c.nuevas) filter (where i.gravedad = 1), 0),
           'nuevas_leves', coalesce(sum(c.nuevas) filter (where i.gravedad = 2), 0),
           'conocidas', coalesce(sum(cardinality(c.huellas) - c.nuevas), 0),
           'errores', count(*) filter (where c.estado = 'error'),
           'omitidas', count(*) filter (where c.estado = 'omitida'),
           'detalle', coalesce(
             jsonb_agg(jsonb_build_object('id', i.id, 'nombre', i.nombre, 'gravedad', i.gravedad, 'estado', c.estado,
                                          'total', c.total, 'nuevas', c.nuevas, 'mensaje', c.mensaje, 'ms', c.ms)
                       order by i.gravedad, i.id) filter (where c.estado in ('viola', 'error')),
             '[]'::jsonb))
    into v_resumen
    from retail.invariantes_corridas c
    join retail.invariantes i on i.id = c.invariante_id
   where c.corrida_id = v_ronda.id;
  return v_resumen || jsonb_build_object(
    'ultima_completa_en', v_completa,
    'sin_mirar', cardinality(v_ronda.sin_mirar),
    'ronda', jsonb_build_object('empezo_en', v_ronda.empezo_en, 'termino_en', v_ronda.termino_en, 'modo', v_ronda.modo,
                                'tope', v_ronda.tope,
                                'ms', round(extract(epoch from v_ronda.termino_en - v_ronda.empezo_en) * 1000)));
end $$;
comment on function retail.fn_invariantes_estado() is
  'ADR-0632: resumen de la última ronda cerrada del vigía (nuevas graves y leves, conocidas, errores, omitidas y el detalle de lo que viola o falló). ADR-0757: suma ultima_completa_en, sin_mirar y ronda. Admin, llave de servicio o postgres.';

-- ============================== 8. Permisos (como sus vecinas) ==============================
revoke all on function retail.fn_correr_invariantes() from public, anon, authenticated;
grant execute on function retail.fn_correr_invariantes() to service_role;
revoke all on function retail.fn_invariantes_abrir_ronda() from public, anon, authenticated;
grant execute on function retail.fn_invariantes_abrir_ronda() to service_role;
revoke all on function retail.fn_correr_invariante(uuid, text, text, text) from public, anon, authenticated;
grant execute on function retail.fn_correr_invariante(uuid, text, text, text) to service_role;
revoke all on function retail.fn_invariantes_cerrar_ronda(uuid, jsonb) from public, anon, authenticated;
grant execute on function retail.fn_invariantes_cerrar_ronda(uuid, jsonb) to service_role;
revoke all on function retail.fn_invariantes_estado() from public, anon;
grant execute on function retail.fn_invariantes_estado() to authenticated, service_role;

-- ¿SE PEGÓ ENTERO? Esta es la ÚLTIMA instrucción del archivo. Si no ves «QUEDÓ BIEN», el texto se pegó cortado: es seguro volver a pegarlo.
select '20261223010000 · el vigía de invariantes por pasos' as migracion,
       case when to_regclass('retail.invariantes_rondas') is not null
             and to_regprocedure('retail.fn_correr_invariante(uuid,text,text,text)') is not null
             and to_regprocedure('retail.fn_invariantes_cerrar_ronda(uuid,jsonb)') is not null
             and (select count(*) from retail.invariantes_corridas c
                   where not exists (select 1 from retail.invariantes_rondas r where r.id = c.corrida_id)) = 0
             and exists (select 1 from retail.invariantes i where i.id = 'INV-29' and i.parte_sql is not null)
             and (select 'statement_timeout=60s' = any (p.proconfig) from pg_proc p where p.oid = 'retail.fn_correr_invariantes()'::regprocedure)
             and has_function_privilege('service_role', 'retail.fn_correr_invariante(uuid,text,text,text)', 'execute')
             and not has_function_privilege('authenticated', 'retail.fn_correr_invariante(uuid,text,text,text)', 'execute')
             and not has_function_privilege('anon', 'retail.fn_invariantes_abrir_ronda()', 'execute')
             and not has_function_privilege('service_role', 'retail.fn_invariante_mirar(text,text[],text)', 'execute')
            then 'QUEDÓ BIEN' else 'REVISAR: falta una pieza o algo quedó a la vista de quien no debe' end as resultado;

reset lock_timeout;
