-- ============================================================================
-- 20261224200000_huellas_catalogo_mira_las_politicas_de_archivos.sql — CAYLA V2 · Deriva diaria de producción contra main (ADR-0251)
-- La revisión diaria mira también las políticas de archivos de Retail. UNA función, sola.
--
-- EL PROBLEMA PRIMERO. Quién sube y quién ve un archivo de Retail (la foto de una dañada, el adjunto de una compra) no lo decide una función ni
-- una tabla de `retail`: lo decide una política de `storage.objects`. Cada mañana GitHub le pide a producción `retail.huellas_catalogo` y la
-- compara con `main`, y esa función solo miraba el schema `retail`. Si alguien cambiaba una de esas políticas en el panel, la revisión decía
-- «igual». Y «SQL pegado» dijo de 20261224192000 (ADR-0775), que cambia justo una: «solo cambia datos: el catálogo no lo muestra, vale lo que
-- dice la casilla».
--
-- QUÉ HACE. `retail.huellas_catalogo` devuelve además una línea por cada política de `storage.objects` que es de Retail: la que se llama
-- `retail_…`, la que nombra un bucket `retail-…` y la que no nombra ningún bucket, porque esa vale para todos, también los de Retail. Las de
-- Dynamic nombran el suyo y siguen afuera. La clave es `politica<TAB>storage.objects.<nombre>`.
--
-- QUÉ NO CAMBIA. Las demás líneas, la llave (`retail.huellas_llave`) y quién la llama: solo la llave pública de la web, y sin la llave de las
-- huellas no devuelve nada. Sigue sin leer ningún dato de ninguna tabla.
--
-- QUÉ ASUME. Que el cuerpo es la consulta de `scripts/migraciones/deriva.sql` al pie de la letra: lo exigen scripts/migraciones/deriva.test.mjs
-- (el texto) y scripts/pruebas/huellas_catalogo.mjs (la salida).
--
-- CÓMO Y CUÁNDO SE PEGA EN PRODUCCIÓN. Justo antes de fusionar su PR, con las tiendas cerradas:
--   1. El CI del PR en verde, menos «SQL pegado», que espera la casilla.
--   2. Pegar este archivo entero, con sus comentarios, en el SQL Editor. No toca tablas ni políticas (ADR-0195). Se puede pegar dos veces.
--   3. Correr la verificación de abajo.
--   4. Marcar «SQL pegado en producción» en el PR y fusionar enseguida.
-- Entre el 2 y el 4 producción ya da las líneas nuevas y `main` todavía no: si la revisión diaria corre justo ahí, sale en rojo sin que haya una
-- diferencia de verdad, y la corrida siguiente lo cierra. Al revés es peor: fusionar sin pegar deja la revisión en rojo todos los días, y «SQL
-- pegado» frenaría a otro PR que cambie una política de archivos aunque su SQL ya esté en producción.
--
-- VERIFICACIÓN (solo lectura). `cuerpo` sale verdadero y `permisos` queda igual que antes, {postgres=X/postgres,anon=X/postgres}:
--   select md5(prosrc) = '04f8306604bf5eef1a666ae7cc6631d6' as cuerpo, proacl::text as permisos
--     from pg_proc where oid = 'retail.huellas_catalogo(text)'::regprocedure;
-- Y ya fusionado, Actions ▸ «Deriva diaria» ▸ Run workflow debe salir en verde.
--
-- VUELTA ATRÁS. Pegar otra vez 20260928210000 entera: devuelve la función de antes y no cambia la llave. Y revertir el PR el mismo día: con el
-- `deriva.sql` nuevo en `main` y la función de antes en producción, la revisión queda en rojo.
-- ============================================================================

set lock_timeout = '3s';

-- 1. Candado: la función viva es la de main o la de este archivo. Si alguien la cambió en producción, no se pisa.
do $candado$
declare
  v_md5 text := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('retail.huellas_catalogo(text)'));
begin
  if v_md5 is null then
    raise exception '20261224200000: falta retail.huellas_catalogo: pega antes 20260928210000. No se cambió nada.';
  end if;
  if v_md5 not in ('fe871982c0c0cef428d56b41942d7807', '04f8306604bf5eef1a666ae7cc6631d6') then
    raise exception '20261224200000: retail.huellas_catalogo cambió (md5 %): no es la de main ni la de este archivo. Mira qué cambió antes de pegar. No se cambió nada.', v_md5;
  end if;
end
$candado$;

-- 2. La función. Cambia solo la rama «politica».
create or replace function retail.huellas_catalogo(p_llave text)
returns text
language plpgsql
stable
security definer
set search_path = pg_catalog, extensions
as $$
declare
  v_huellas text;
begin
  if p_llave is null or not exists (
    select 1 from retail.huellas_llave k where k.llave_sha256 = encode(extensions.digest(p_llave, 'sha256'), 'hex')
  ) then
    raise exception using errcode = '42501', message = 'Llave de huellas inválida.', hint = 'huellas_llave';
  end if;
  -- Desde aquí, la consulta de scripts/migraciones/deriva.sql al pie de la letra (lo vigilan sus pruebas).
  select string_agg(g || E'\t' || k || E'\t' || left(md5(linea), 12), E'\n' order by g, k) into v_huellas
  from (
    select 'fn' g, p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' k,
      p.prokind::text || '/' || lg.lanname || '/' || case when p.prosecdef then 'SD' else 'inv' end || '/' || p.provolatile::text
        || '|' || coalesce(array_to_string(p.proconfig, ';'), '-') || '|' || pg_get_function_result(p.oid)
        || '|' || md5(regexp_replace(regexp_replace(p.prosrc, $re$('(?:[^']|'')*')|--[^$re$ || chr(10) || $re$]*|/\*(?:[^*]|\*+[^*/])*\*+/$re$, '\1', 'g'), '\s+', '', 'g'))
        || '|' || coalesce((select string_agg(x, '' order by x) from (
             select case when a.grantee = 0 and has_schema_privilege('public', 'retail', 'USAGE') then 'P'
                         when r.rolname = 'anon' then 'a' when r.rolname = 'authenticated' then 'u' when r.rolname = 'service_role' then 's' end x
             from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a left join pg_roles r on r.oid = a.grantee
             where a.privilege_type = 'EXECUTE') z where x is not null), '-') linea
    from pg_proc p join pg_language lg on lg.oid = p.prolang
    where p.pronamespace = 'retail'::regnamespace
    union all
    select 'politica', case when schemaname = 'storage' then 'storage.' else '' end || tablename || '.' || policyname,
      cmd || '|' || permissive || '|' || array_to_string(array(select x from unnest(roles) x order by 1), ',')
        || '|' || coalesce(regexp_replace(qual, '\s+', ' ', 'g'), '-') || '|' || coalesce(regexp_replace(with_check, '\s+', ' ', 'g'), '-')
    from pg_policies
    where schemaname = 'retail' or (schemaname = 'storage' and tablename = 'objects'
      and (policyname like 'retail\_%' or concat(qual, with_check) like '%retail-%' or concat(qual, with_check) not like '%bucket_id%'))
    union all
    select 'disparador', c.relname || '.' || t.tgname,
      t.tgenabled::text || '|' || regexp_replace(pg_get_triggerdef(t.oid), '\s+', ' ', 'g')
    from pg_trigger t join pg_class c on c.oid = t.tgrelid
    where c.relnamespace = 'retail'::regnamespace and not t.tgisinternal
    union all
    select 'permiso', c.relname || '.' || coalesce(r.rolname, 'PUBLIC'),
      string_agg(a.privilege_type || case when a.is_grantable then '*' else '' end, ',' order by a.privilege_type)
    from pg_class c cross join lateral aclexplode(coalesce(c.relacl, acldefault(case when c.relkind = 'S' then 's' else 'r' end::"char", c.relowner))) a
    left join pg_roles r on r.oid = a.grantee
    where c.relnamespace = 'retail'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
      and (a.grantee = 0 or r.rolname in ('anon', 'authenticated', 'service_role'))
    group by 1, 2
    union all
    select 'rls', c.relname, c.relkind::text || '|' || c.relrowsecurity::text || '|' || c.relforcerowsecurity::text
    from pg_class c where c.relnamespace = 'retail'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
    union all
    select 'permiso_columna', c.relname || '.' || at.attname || '.' || coalesce(r.rolname, 'PUBLIC'), string_agg(x.privilege_type, ',' order by x.privilege_type)
    from pg_attribute at join pg_class c on c.oid = at.attrelid cross join lateral aclexplode(at.attacl) x left join pg_roles r on r.oid = x.grantee
    where c.relnamespace = 'retail'::regnamespace and at.attacl is not null and not at.attisdropped
      and (x.grantee = 0 or r.rolname in ('anon', 'authenticated', 'service_role'))
    group by 1, 2
    union all
    select 'schema', 'retail.' || coalesce(r.rolname, 'PUBLIC'), string_agg(x.privilege_type, ',' order by x.privilege_type)
    from pg_namespace n cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) x left join pg_roles r on r.oid = x.grantee
    where n.nspname = 'retail' and (x.grantee = 0 or r.rolname in ('anon', 'authenticated', 'service_role'))
    group by 1, 2
    union all
    select 'columna', c.relname || '.' || at.attname,
      format_type(at.atttypid, at.atttypmod) || '|' || at.attnotnull::text || '|' || coalesce(pg_get_expr(d.adbin, d.adrelid), '')
        || '|' || at.attgenerated::text || '|' || at.attidentity::text
    from pg_class c join pg_attribute at on at.attrelid = c.oid and at.attnum > 0 and not at.attisdropped
    left join pg_attrdef d on d.adrelid = c.oid and d.adnum = at.attnum
    where c.relnamespace = 'retail'::regnamespace and c.relkind in ('r', 'v', 'm', 'p')
    union all
    select 'candado', c.relname || '.' || co.conname, co.contype::text || '|' || regexp_replace(pg_get_constraintdef(co.oid), '\s+', ' ', 'g')
    from pg_constraint co join pg_class c on c.oid = co.conrelid
    where c.relnamespace = 'retail'::regnamespace
    union all
    select 'indice', c.relname, regexp_replace(regexp_replace(pg_get_indexdef(c.oid), '\m(extensions|public)\.', '', 'g'), '\s+', ' ', 'g')
    from pg_class c where c.relnamespace = 'retail'::regnamespace and c.relkind = 'i'
    union all
    select 'vista', c.relname, md5(regexp_replace(pg_get_viewdef(c.oid), '\s+', ' ', 'g'))
    from pg_class c where c.relnamespace = 'retail'::regnamespace and c.relkind in ('v', 'm')
  ) h;
  return v_huellas;
end;
$$;
comment on function retail.huellas_catalogo(text) is
  'Huellas md5 del catálogo de retail y de sus políticas de archivos (la consulta de scripts/migraciones/deriva.sql), sin datos de '
  'tablas, solo con la llave de retail.huellas_llave. La llama GitHub cada mañana con la llave pública (ADR-0251).';

-- 3. Comprobación: si algo no quedó como se probó, no se aplica nada.
do $comprobar$
declare
  v_md5 text := (select md5(p.prosrc) from pg_proc p where p.oid = 'retail.huellas_catalogo(text)'::regprocedure);
begin
  if v_md5 is distinct from '04f8306604bf5eef1a666ae7cc6631d6' then
    raise exception '20261224200000: retail.huellas_catalogo no quedó como la que se probó (md5 %). Pega el archivo entero, con sus comentarios. No se cambió nada.', v_md5;
  end if;
  if not has_function_privilege('anon', 'retail.huellas_catalogo(text)', 'execute')
     or has_function_privilege('authenticated', 'retail.huellas_catalogo(text)', 'execute') then
    raise exception '20261224200000: cambió quién puede llamar a retail.huellas_catalogo. No se cambió nada.';
  end if;
end
$comprobar$;

reset lock_timeout;
