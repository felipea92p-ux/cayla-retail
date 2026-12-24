-- ============================================================================
-- Las quince puertas de identidad y de permisos TAL COMO ESTABAN antes de 20261223002000 (ADR-0755), con el cuerpo de main letra por
-- letra (el md5 de cada una es el que el candado de esa migración llama «de main»).
--
-- PARA QUÉ SIRVE.
--   · Volver atrás en producción: pegar este archivo tal cual en el SQL Editor devuelve las quince a SQL. Las dos fichas
--     (`fn_sesion_persona`, `fn_sesion_terminal`) quedan sin uso y no estorban.
--   · La prueba `identidad_plan_guardado.mjs` lo pega dentro de su transacción para preguntarle lo mismo a las de antes y a las de
--     ahora (el oráculo), y `_deshacer_20261223002000.mjs` se lo presta a las pruebas que vuelven a pegar una migración vieja cuyo
--     candado espera el cuerpo de antes.
--
-- No es una migración (no vive en supabase/migrations): nada lo aplica solo. Sale de `pg_get_functiondef` sobre una base con main
-- del 2026-12-22; `create or replace` no toca dueño, permisos ni comentarios.
-- ============================================================================

set lock_timeout = '3s';

CREATE OR REPLACE FUNCTION retail.fn_es_lider()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
  select exists (
    select 1 from public.personas p
    join retail.colaboradores c on c.persona_id = p.id
    where p.auth_user_id = auth.uid() and p.estado = 'activo' and c.rol = 'lider' and c.estado = 'activo'
  );
$function$
;

CREATE OR REPLACE FUNCTION retail.fn_es_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
  select exists (
    select 1 from public.personas p
    join retail.colaboradores c on c.persona_id = p.id
    where p.auth_user_id = auth.uid() and p.estado = 'activo' and p.rol = 'admin' and c.rol = 'lider' and c.estado = 'activo'
  );
$function$
;

CREATE OR REPLACE FUNCTION retail.fn_terminal_actual()
 RETURNS TABLE(id uuid, ubicacion_id uuid, tipo text, nombre text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
  select t.id, t.ubicacion_id, t.tipo, t.nombre
  from retail.terminales t
  join retail.ubicaciones u on u.id = t.ubicacion_id and u.activo
  where t.auth_user_id = auth.uid() and t.activo;
$function$
;

CREATE OR REPLACE FUNCTION retail.fn_mi_terminal()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
  select t.nombre from retail.fn_terminal_actual() t limit 1;
$function$
;

CREATE OR REPLACE FUNCTION retail.fn_mi_rol_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
  select coalesce(
    (select t.rol_id from retail.terminales t join retail.fn_terminal_actual() a on a.id = t.id limit 1),
    (select c.rol_id from public.personas p join retail.colaboradores c on c.persona_id = p.id
      where p.auth_user_id = auth.uid() and p.estado = 'activo' and c.estado = 'activo' limit 1)
  );
$function$
;

CREATE OR REPLACE FUNCTION retail.fn_mi_persona_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
  -- Una terminal no es una persona: NULL, sin rechazar. Sin sesión (`auth.uid()` NULL) tampoco hay fila.
  select p.id
    from public.personas p
   where p.auth_user_id = auth.uid()
     and not exists (select 1 from retail.fn_terminal_actual());
$function$
;

CREATE OR REPLACE FUNCTION retail.fn_tiene_acceso_retail()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
  select exists (
    select 1 from public.personas p
    join retail.colaboradores c on c.persona_id = p.id
    where p.auth_user_id = auth.uid() and p.estado = 'activo' and c.estado = 'activo'
  )
  -- Una terminal (ADR-0162) es una cuenta de aparato: no tiene persona ni colaborador, pero es un actor de retail.
  or exists (select 1 from retail.fn_terminal_actual());
$function$
;

CREATE OR REPLACE FUNCTION retail.fn_ubicacion_de_partida(p_persona_id uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
  select coalesce(
    c.ubicacion_asignada_id,
    case when c.rol = 'lider' then (
      select u.id from retail.ubicaciones u
       where u.sede_dynamic_id = p.sede_base_id
       order by (u.tipo = 'tienda') desc, u.created_at asc
       limit 1)
    end)
  from retail.colaboradores c
  join public.personas p on p.id = c.persona_id
  where c.persona_id = p_persona_id;
$function$
;

CREATE OR REPLACE FUNCTION retail.fn_ubicacion_actual_persona()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
  select coalesce(
    (select t.ubicacion_id from retail.fn_terminal_actual() t limit 1),
    (select retail.fn_ubicacion_de_partida(p.id)
       from public.personas p
       join retail.colaboradores c on c.persona_id = p.id
      where p.auth_user_id = auth.uid() and p.estado = 'activo' and c.estado = 'activo'
      limit 1)
  );
$function$
;

CREATE OR REPLACE FUNCTION retail.fn_puede_operar_ubicacion(p_ubicacion_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
  select coalesce(fn_es_lider() or p_ubicacion_id = fn_ubicacion_actual_persona(), false);
$function$
;

CREATE OR REPLACE FUNCTION retail.fn_mi_pantalla_principal()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
  select r.pantalla_principal
    from retail.colaboradores c join retail.roles r on r.id = c.rol_id
   where c.persona_id = retail.fn_mi_persona_id();
$function$
;

CREATE OR REPLACE FUNCTION retail.fn_persona_actual_resumen()
 RETURNS TABLE(nombre text, es_lider boolean, ubicacion_id uuid, ubicacion_nombre text, ubicacion_tipo text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
  select t.nombre, false, u.id, u.nombre, u.tipo
  from retail.fn_terminal_actual() t
  join ubicaciones u on u.id = t.ubicacion_id
  union all
  select
    p.nombres || ' ' || p.apellidos,
    c.rol = 'lider',
    case when u.id is null and c.rol = 'lider'
      then (select id from ubicaciones order by (tipo = 'tienda') desc, created_at asc limit 1)
      else u.id end,
    case when u.id is null and c.rol = 'lider'
      then (select nombre from ubicaciones order by (tipo = 'tienda') desc, created_at asc limit 1)
      else u.nombre end,
    case when u.id is null and c.rol = 'lider'
      then (select tipo from ubicaciones order by (tipo = 'tienda') desc, created_at asc limit 1)
      else u.tipo end
  from public.personas p
  join retail.colaboradores c on c.persona_id = p.id and c.estado = 'activo'
  left join ubicaciones u on u.id = retail.fn_ubicacion_de_partida(p.id)
  where p.auth_user_id = auth.uid() and p.estado = 'activo';
$function$
;

CREATE OR REPLACE FUNCTION retail.fn_ve_modulo(p_clave text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
  select (retail.fn_es_lider()
          and (not exists (select 1 from retail.lider_modulos_ocultos o where o.modulo = p_clave)
               or (exists (select 1 from retail.modulos m where m.clave = p_clave and m.del_admin) and retail.fn_es_admin())))
      or exists (
    select 1 from retail.rol_modulos rm
    join retail.roles r on r.id = rm.rol_id and r.archivado_at is null and not r.fijo
    join retail.modulos m on m.clave = rm.modulo and m.delegable and not m.solo_lider
    where rm.rol_id = retail.fn_mi_rol_id() and rm.modulo = p_clave
  );
$function$
;

CREATE OR REPLACE FUNCTION retail.fn_mis_modulos()
 RETURNS TABLE(clave text, completo boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
  with lider as materialized (
    select retail.fn_es_lider() as es_lider
  ), yo as materialized (
    select l.es_lider,
           case when l.es_lider then retail.fn_es_admin() else false end as es_admin,
           case when l.es_lider then null::uuid else retail.fn_mi_rol_id() end as rol_id
      from lider l
  )
  select m.clave, m.completo
    from yo
    cross join lateral retail.fn_modulos_de(yo.es_lider, yo.es_admin, yo.rol_id) m;
$function$
;

CREATE OR REPLACE FUNCTION retail.fn_mi_sesion()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
  with lider as materialized (
    select retail.fn_es_lider() as es_lider
  ), yo as materialized (
    select l.es_lider,
           case when l.es_lider then retail.fn_es_admin() else false end as es_admin,
           case when l.es_lider then null::uuid else retail.fn_mi_rol_id() end as rol_id
      from lider l
  )
  select jsonb_build_object(
    'resumen', coalesce((select jsonb_agg(to_jsonb(r)) from retail.fn_persona_actual_resumen() r), '[]'::jsonb),
    'terminal', retail.fn_mi_terminal(),
    'modulos', coalesce((select jsonb_agg(jsonb_build_object('clave', m.clave, 'completo', m.completo))
                           from retail.fn_modulos_de(yo.es_lider, yo.es_admin, yo.rol_id) m), '[]'::jsonb),
    'persona_id', retail.fn_mi_persona_id(),
    'es_admin', yo.es_admin,
    'pantalla_principal', retail.fn_mi_pantalla_principal()
  )
  from yo;
$function$
;


reset lock_timeout;
