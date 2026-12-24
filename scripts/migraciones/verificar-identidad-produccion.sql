-- ============================================================================
-- La huella de identidad de TODAS las cuentas: la red para pegar 20261223002000 (ADR-0755) en producción.
--
-- PARA QUÉ. Esa migración reescribe las quince puertas de identidad y de permisos («¿es líder?», «¿ve el módulo?», «quién
-- eres»…). En la copia local dan las mismas respuestas (`pnpm pruebas:identidad-plan-guardado`), pero las cuentas de verdad están
-- en producción. Esta consulta le pregunta a las puertas por CADA cuenta de producción y devuelve una fila por cuenta con su md5.
--
-- CÓMO SE USA (solo lectura: no escribe nada).
--   1. ANTES de pegar la migración: correr este archivo y guardar el resultado.
--   2. Pegar la migración.
--   3. DESPUÉS: correrlo otra vez. Tiene que salir IGUAL, fila por fila.
--   Si una fila cambia: pegar `scripts/pruebas/_antes_20261223002000.sql` (vuelve atrás; se comprueba con este mismo archivo) y
--   mirar esa cuenta. La última fila («todas») resume las demás: si esa es igual, todas lo son.
--
-- QUÉ MIRA. Para cada cuenta que puede tener sesión (toda persona y toda terminal con `auth_user_id`) y para «sin sesión»: lo que
-- responden `fn_es_lider`, `fn_es_admin`, `fn_mi_rol_id`, `fn_mi_persona_id`, `fn_mi_terminal`, `fn_mi_pantalla_principal`,
-- `fn_tiene_acceso_retail`, `fn_ubicacion_actual_persona`, `fn_terminal_actual`, `fn_persona_actual_resumen`, `fn_mis_modulos`,
-- `fn_mi_sesion`, `fn_ve_modulo` con cada módulo (más uno que no existe y null) y `fn_puede_operar_ubicacion` con cada sede (más
-- null). Y, en la fila «sedes de partida», `fn_ubicacion_de_partida` de cada persona. Los módulos se comparan ordenados: la web los
-- lee como conjunto.
--
-- CÓMO. La sesión de cada cuenta se simula con `set_config(…, true)`, que dura solo esta transacción (de solo lectura, y se
-- deshace). Las puertas son `security definer`: responden lo mismo las llame quien las llame.
--
-- POR QUÉ ESTÁ ESCRITA ASÍ. Cambiar de cuenta DENTRO de una sentencia rompe lo que Postgres da por hecho de una función `stable`
-- (que en una sentencia responde siempre igual), y si puede se guarda la primera respuesta y la repite: una subconsulta que no
-- depende de la fila se calcula una vez, y una función en el `from` no se vuelve a llamar. Por eso cada pregunta va atada a la
-- cuenta (`where s.otra is not null`), las que devuelven filas van en el `select` y no en el `from`, y la sesión se calcula en una
-- subconsulta cerrada (`offset 0`) para que sus módulos no se ordenen aparte. Probado en la copia local contra la misma pregunta
-- hecha cuenta por cuenta, cada una en su sentencia: mismas huellas (sin el `offset 0`, la lista de módulos de la sesión salía
-- repetida de la primera cuenta: así se encontró). La columna `distintas` es el control a la vista: si diera 1 con muchas cuentas,
-- la consulta estaría repitiendo la primera respuesta.
-- Con las funciones de antes tarda más, porque cada llamada se planifica: a 4 ms por `fn_ve_modulo` (lo medido en producción),
-- del orden de medio minuto por cada cien cuentas. Con las nuevas, unos segundos.
-- ============================================================================

begin transaction read only;

with cuentas as (
  select p.auth_user_id as cuenta from public.personas p where p.auth_user_id is not null
  union
  select t.auth_user_id from retail.terminales t where t.auth_user_id is not null
  union all
  select null::uuid
), respuestas as (
  select c.cuenta, r.huella
    from cuentas c
   cross join lateral (
     select set_config('request.jwt.claim.sub', coalesce(c.cuenta::text, ''), true) as una,
            set_config('request.jwt.claims',
                       case when c.cuenta is null then '' else json_build_object('sub', c.cuenta, 'role', 'authenticated')::text end,
                       true) as otra
   ) s
   cross join lateral (
     select md5(
       -- >>> las preguntas
       jsonb_build_object(
         'es_lider', retail.fn_es_lider(),
         'es_admin', retail.fn_es_admin(),
         'rol', retail.fn_mi_rol_id(),
         'persona', retail.fn_mi_persona_id(),
         'terminal', retail.fn_mi_terminal(),
         'pantalla', retail.fn_mi_pantalla_principal(),
         'acceso', retail.fn_tiene_acceso_retail(),
         'sede', retail.fn_ubicacion_actual_persona(),
         'terminal_actual', (select coalesce(jsonb_agg(q.x), '[]'::jsonb)
                               from (select to_jsonb(retail.fn_terminal_actual()) as x where s.otra is not null) q),
         'resumen', (select coalesce(jsonb_agg(q.x), '[]'::jsonb)
                       from (select to_jsonb(retail.fn_persona_actual_resumen()) as x where s.otra is not null) q),
         'modulos', (select coalesce(jsonb_agg(q.x order by q.x ->> 'clave', q.x ->> 'completo'), '[]'::jsonb)
                       from (select to_jsonb(retail.fn_mis_modulos()) as x where s.otra is not null) q),
         'sesion', (select y.z || jsonb_build_object('modulos',
                             (select coalesce(jsonb_agg(e order by e ->> 'clave', e ->> 'completo'), '[]'::jsonb)
                                from jsonb_array_elements(y.z -> 'modulos') e))
                      from (select retail.fn_mi_sesion() as z where s.otra is not null offset 0) y),
         've_modulo', (select jsonb_object_agg(coalesce(k.clave, '(null)'), retail.fn_ve_modulo(k.clave))
                         from (select m.clave from retail.modulos m
                               union all select 'modulo_que_no_existe' union all select null) k
                        where s.otra is not null),
         'opera', (select jsonb_object_agg(coalesce(u.id::text, '(null)'), retail.fn_puede_operar_ubicacion(u.id))
                     from (select b.id from retail.ubicaciones b union all select null) u
                    where s.otra is not null)
       )
       -- <<< las preguntas
       ::text) as huella
      where s.una is not null and s.otra is not null
     offset 0
   ) r
)
select coalesce(r.cuenta::text, 'sin sesión') as cuenta, r.huella, null::bigint as cuentas, null::bigint as distintas
  from respuestas r
union all
select 'todas', md5(string_agg(coalesce(r.cuenta::text, 'sin sesión') || '=' || r.huella, ',' order by r.cuenta nulls first)),
       count(*), count(distinct r.huella)
  from respuestas r
union all
select 'sedes de partida',
       md5(coalesce(string_agg(p.id::text || '=' || coalesce(retail.fn_ubicacion_de_partida(p.id)::text, '-'), ',' order by p.id), '')),
       count(*), null
  from public.personas p
 order by 1;

rollback;
