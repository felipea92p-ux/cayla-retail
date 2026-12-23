-- ============================================================================
-- 20261223002000 — «Quién eres» y «qué puedes» dejan de planificarse en cada llamada (ADR-0755; hallazgo H6 del informe de
-- rendimiento del 2026-12-22, docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md)
--
-- EL PROBLEMA. Postgres 17 no guarda el plan de una función `language sql`: la vuelve a analizar y a planificar en cada llamada, y a
-- las que ella llama, en cada ejecución. Las puertas de identidad y de permisos de retail eran todas así, y casi toda petición pasa
-- por alguna: 138 de las 141 políticas de `retail` llaman a una como `(select fn())`, y casi toda función empieza por
-- `fn_exigir_modulo` o `fn_es_lider`. Medido en producción el 2026-12-22: planificar «¿es líder?» cuesta 0,43 ms y ejecutarlo 0,08;
-- `fn_ve_modulo('vender')`, 4,2 ms por cada sitio que la llama; `fn_mi_sesion()`, 15,5 ms de media. El costo es planificar, no leer.
-- Además, las puertas se llamaban en cadena y cada eslabón volvía a buscar la misma ficha: dentro de UNA llamada a `fn_mi_sesion`
-- se llamaban 20 funciones, y «¿es una terminal?» se planificaba y se leía siete veces (contado con `track_functions`).
--
-- ANALOGÍA CAYLA. En cada tienda, para saber si la vendedora puede abrir la caja, la encargada llamaba a la oficina; y la oficina, en
-- cada llamada, volvía a buscar en qué estante está el archivador del personal antes de abrir la ficha. Ahora la oficina se aprende el
-- camino al archivador la primera vez del día (el plan guardado) y, en cada llamada, solo abre la ficha.
--
-- QUÉ HACE (sin cambiar ninguna respuesta).
--   1. Dos FICHAS nuevas, internas: `fn_sesion_persona()` (la persona de la cuenta y su colaborador de retail: si está activa, si es
--      líder, si es Admin, su rol) y `fn_sesion_terminal()` (la terminal activa de la cuenta, en una sede activa). Cada una es UNA
--      consulta sin parámetros en PL/pgSQL, así que su plan se guarda una vez por conexión y le sirve a todas las puertas. Son lo único
--      que busca la identidad por `auth.uid()`. Nadie de afuera las ejecuta.
--   2. Las puertas simples pasan a PL/pgSQL y deciden con la ficha: `fn_es_lider`, `fn_es_admin`, `fn_terminal_actual`,
--      `fn_mi_terminal`, `fn_mi_rol_id`, `fn_mi_persona_id`, `fn_tiene_acceso_retail`, `fn_ubicacion_actual_persona`,
--      `fn_puede_operar_ubicacion`, `fn_mi_pantalla_principal` y `fn_persona_actual_resumen`. `fn_ubicacion_de_partida` pasa a
--      PL/pgSQL con su misma consulta.
--   3. Las puertas compuestas pasan a PL/pgSQL con SU MISMA consulta de siempre, palabra por palabra: `fn_mis_modulos` y
--      `fn_mi_sesion`. Lo que cambia es que ahora su plan se guarda y lo que llaman por dentro también.
--   4. `fn_ve_modulo` lee «¿es líder?», «¿es Admin?» y el rol UNA vez, antes de mirar los módulos. Antes preguntaba el rol una vez por
--      cada fila de `rol_modulos` que miraba. Es la que ADR-0657 dejó pendiente «con su propia medición».
-- Cada una conserva su firma, lo que devuelve, `stable`, `security definer` (o no: `fn_puede_operar_ubicacion` sigue sin él), su
-- `search_path`, su dueño, sus permisos y su comentario: `create or replace` no toca dueño, permisos ni comentario, y lo demás va
-- escrito aquí igual que estaba. Las «reglas por fila» de ADR-0657 (`fn_modulos_de`) NO se tocan: son SQL sin ajustes para que
-- Postgres las meta en la consulta, y PL/pgSQL nunca se mete. `fn_exigir_modulo`, `fn_exigir_tickets_de_sede` y
-- `fn_actor_persona_id` ya eran PL/pgSQL: tampoco se tocan, y se abaratan solas porque lo que llaman ahora guarda su plan.
--
-- POR QUÉ ES LA MISMA RESPUESTA. Una cuenta apunta a lo más a una persona (`personas_auth_user_id_key`, de Dynamic), una persona tiene
-- a lo más un colaborador (`colaboradores_pkey`) y una cuenta es a lo más una terminal (`terminales_auth_user_id_key`): la ficha es
-- una fila o ninguna, y con ninguna las preguntas de sí o no responden `false` (nunca error, nunca vacío: principio 9). El candado de
-- abajo exige esas tres reglas antes de cambiar nada. Cada puerta se comparó con la de antes para 23 cuentas (las 17 de
-- `mi_sesion.mjs`: Admin, líder que no es Admin, líder sin sede, integrante, terminal de ventas, terminal administrativa, rol
-- personalizado, terminal desactivada, terminal de una sede cerrada, cuenta sin fila, sin sesión, persona cesada en Dynamic,
-- colaborador pendiente, rol archivado, rol «limitado como hoy», persona y terminal a la vez; y seis más: líder y terminal a la vez,
-- persona de Dynamic sin colaborador, líder cesado, líder pendiente, Admin de Dynamic que aquí no es líder, terminal de otra tienda)
-- y, `fn_ve_modulo`, con cada módulo, uno que no existe, uno vacío y null. También se comparó cuántas filas ve cada cuenta en cada
-- tabla de retail con política: `pnpm pruebas:identidad-plan-guardado`. Un plan guardado no guarda a quién le respondió: la cuenta
-- se lee de la petición en cada ejecución (`auth.uid()` es `stable`, no se congela en el plan), y la prueba cambia de cuenta en la
-- misma conexión, en un orden y en el inverso, para comprobarlo.
--
-- DECIDÍ: dos fichas y no una. Una sola consulta con persona y terminal haría que «¿es líder?», que solo mira a la persona, cargara
--   además el catálogo de `terminales` y `ubicaciones` en cada conexión nueva (PostgREST abre una cada ~7 peticiones): 905 bloques
--   contra 588, medido. Con dos, cada puerta carga lo que su camino necesita.
-- DECIDÍ: el rol de Dynamic se compara como texto (`p.rol::text = 'admin'`). Comparar dos valores de un tipo enumerado obliga a
--   Postgres a revisar todos los operadores «=» del catálogo: 207 bloques más en cada conexión nueva (777 contra 570, medido), que con
--   una ficha compartida pagarían todas las puertas. Como texto son 10.
-- DECIDÍ: las consultas con parámetro (`fn_ve_modulo(p_clave)`, `fn_ubicacion_de_partida(p_persona_id)`) se quedan con su parámetro.
--   PL/pgSQL las planifica a medida las 5 primeras veces de cada conexión y después guarda un plan general: sigue siendo menos que
--   antes, que planificaba siempre. La alternativa (traer todos los módulos del rol y buscar en la lista) lee más filas para siempre
--   y gana solo en esas 5 llamadas.
-- DESCARTÉ: escribir `fn_mi_sesion` como una sola consulta sobre las fichas. Es lo que ADR-0657 ya había descartado: copiaría en un
--   segundo lugar tres reglas (qué rol decide los permisos, cuándo una cuenta es una persona, a qué pantalla aterriza). Componerlas,
--   ahora que guardan su plan, ya la baja unas diez veces; leer las fichas dos veces en vez de nueve bajaría un 30 % más (medido). No
--   lo vale: es la puerta donde un error deja a alguien afuera.
-- DESCARTÉ: cambiar `plan_cache_mode`, guardar la sesión entre peticiones (espera a Felipe desde ADR-0657) y esperar a Postgres 18.
-- DESCARTÉ: pasar a PL/pgSQL `fn_capacidad_por_modulos` y la familia `fn_puede_*`: no estaban en el alcance y ya se abaratan solas.
-- SE ROMPE SI: alguien quita la regla «una cuenta, una persona» de `public.personas` o «una cuenta, una terminal» (la ficha tomaría
--   una fila cualquiera): el candado lo exige al pegar y `pnpm pruebas:identidad-plan-guardado`, en el CI. O si una migración vieja
--   que recrea una de estas funciones en SQL se vuelve a pegar encima: no da error, vuelve la lentitud; lo frena la misma prueba
--   (todas siguen siendo PL/pgSQL). O si una puerta nueva vuelve a buscar la identidad por su cuenta en vez de preguntarle a la ficha
--   (la acusan los inventarios de `actor_firma_las_operaciones.mjs` y `terminales_leen_stock_de_la_red.mjs`). O si Dynamic cambia el
--   TIPO de una columna que la ficha lee: las conexiones abiertas darían error hasta reconectar (antes no había plan guardado).
--
-- CÓMO SE PEGA EN PRODUCCIÓN (esperar el OK de Felipe). Pegar ESTE archivo tal cual en el SQL Editor, de una vez. Solo
-- `create or replace function`, permisos y comentarios: no toca tablas, políticas ni `drop trigger`, así que no toma auth/storage
-- (CLAUDE.md «Políticas y deadlocks»). `lock_timeout` 3 s. Idempotente: se puede pegar dos veces. El candado aborta todo, sin tocar
-- nada, si el cuerpo vivo de alguna de las quince funciones no es el de main ni el de este archivo, y dice cuál. La web no cambia:
-- puede publicarse antes o después.
-- PARA VOLVER ATRÁS: pegar `scripts/pruebas/_antes_20261223002000.sql` (las quince funciones como estaban; las dos fichas quedan sin
-- uso y no estorban).
-- CAÍDA EXTERNA. Nada llama a la red. Si falta la fila de `public.personas` (Dynamic), las preguntas responden `false` o vacío, sin
-- error, igual que antes; si la base no responde, la web ya manda a /sin-base (ADR-0450).
-- ============================================================================

set search_path = retail, public, extensions;

-- ============================== CANDADO (corre primero) ==============================
-- Cada función se reescribe ENTERA desde su cuerpo de main. Si en la base el cuerpo vivo es otro, pegar esto pisaría ese cambio:
-- aborta y dice cuál. Acepta el de main y el de este archivo (se puede pegar dos veces). `fn_mi_persona_id` está en producción sin
-- sus comentarios (misma lógica, otro md5, comprobado el 2026-12-22): acepta los dos. Además exige que cada una siga con los ajustes
-- que este archivo le vuelve a escribir (`security definer`, `stable`, su `search_path`), para no cambiarle a ninguna lo que no es
-- su cuerpo, y las tres reglas de «a lo más una fila» de las que depende la ficha.
do $candado$
declare
  r record;
  v record;
begin
  for r in select * from (values
    ('retail.fn_es_lider()',                 '0321a061f439e2787cd5ba9784c4494d', null,                               '653acb8626ead19e3f454cc7e16bca34', true),
    ('retail.fn_es_admin()',                 '193f1e74072c40a12ba9c26fea51c348', null,                               'dfe7f549f5a49d6dae0ff7722cd2df47', true),
    ('retail.fn_terminal_actual()',          '5fe4f6fa3000336f3373abfb64eb31e1', null,                               '5ebfe1d5ded491562dbffc45d432ebc5', true),
    ('retail.fn_mi_terminal()',              'f09a4aa92bb092776e9dac740748152b', null,                               '982701632ec741d285f91ada1f55a573', true),
    ('retail.fn_mi_rol_id()',                'ba19ffdd771c3719cb22cfed2eaa0152', null,                               '5be85e87be3f28f767daaa43fd64e43d', true),
    ('retail.fn_mi_persona_id()',            'eaef7bbcb5bae73eecd3fded64b2ee1c', '6b003c22c7dd0b97225e5a87242b420e', '689d4629a2c49f11d1f7480c14686b66', true),
    ('retail.fn_tiene_acceso_retail()',      '709e77234c9ec6f3877fef5b30f7bf49', null,                               '612fd7fa02cd0c54ac03eedb2f207b99', true),
    ('retail.fn_ubicacion_de_partida(uuid)', '0a599a272505b77f26eaf85fe84098ab', null,                               '5b1a9c1bb088db0248fce388deebdd0a', true),
    ('retail.fn_ubicacion_actual_persona()', 'a1ea6265064f4edb471751e277722c4d', null,                               '9ba4caddd4f4cfd25fc906d98614f297', true),
    ('retail.fn_puede_operar_ubicacion(uuid)', '1b50a7600311b5a63ff0edb3e76ef3ca', null,                             '0c973345fa9ff965e837ac674c20213b', false),
    ('retail.fn_mi_pantalla_principal()',    '8ee3fd3fe10055984ef733cfc0c14edf', null,                               '51eefd687bc4de40c3f6fba159be7392', true),
    ('retail.fn_persona_actual_resumen()',   'e42f8f902d8120dda31c87efd2fbb276', null,                               '67de423fc0ae4eb8668b575617cec1de', true),
    ('retail.fn_ve_modulo(text)',            '730ece2139a99089125545af50b9a8c9', null,                               'b4c47c4e2dc1fa69e2fe7b8cf0d18a8f', true),
    ('retail.fn_mis_modulos()',              'f9d928b2d2b946b4edffee654a5b91e6', null,                               '833a4018de1c7eaead0dd97715945e89', true),
    ('retail.fn_mi_sesion()',                '2b82530a3ca1ed86f15a85e6474b7174', null,                               'abb809373d9d21fde735f760dd01bd03', true)
  ) as t(firma, md5_main, md5_produccion, md5_nuevo, definer) loop
    if to_regprocedure(r.firma) is null then
      raise exception 'Falta %: esta migración no la crea, solo la reescribe.', r.firma;
    end if;
    for v in
      select md5(p.prosrc) as md5, p.prosecdef, p.provolatile, coalesce(array_to_string(p.proconfig, ';'), '') as ajustes
        from pg_proc p where p.oid = to_regprocedure(r.firma)
    loop
      if v.md5 not in (r.md5_main, coalesce(r.md5_produccion, r.md5_main), r.md5_nuevo) then
        raise exception '% tiene otro cuerpo en esta base (md5 %): no es el de main ni el de este archivo. Reescríbela desde su definición real antes de pegar.', r.firma, v.md5;
      end if;
      if v.prosecdef is distinct from r.definer or v.provolatile <> 's' or v.ajustes <> 'search_path=retail, public, extensions' then
        raise exception '% no tiene los ajustes que este archivo le vuelve a escribir (security definer %, volatilidad %, ajustes «%»): revísala antes de pegar.', r.firma, v.prosecdef, v.provolatile, v.ajustes;
      end if;
    end loop;
  end loop;

  if to_regprocedure('retail.fn_modulos_de(boolean,boolean,uuid)') is null then
    raise exception 'Falta retail.fn_modulos_de: pega antes 20261113195000.';
  end if;

  -- La ficha es una fila o ninguna porque estas tres reglas existen. Sin ellas, una puerta podría responder por la fila que no es.
  for r in select * from (values
    ('public.personas', 'auth_user_id'),
    ('retail.terminales', 'auth_user_id'),
    ('retail.colaboradores', 'persona_id')
  ) as t(tabla, columna) loop
    if not exists (
      select 1
        from pg_index i
        join pg_attribute a on a.attrelid = i.indrelid and a.attname = r.columna
       where i.indrelid = to_regclass(r.tabla) and i.indisunique and i.indisvalid and i.indpred is null and i.indexprs is null
         and i.indnkeyatts = 1 and i.indkey[0] = a.attnum
    ) then
      raise exception 'Falta la regla «a lo más una fila por %» en % (un índice único de esa sola columna): la ficha de identidad depende de ella. No se aplicó nada.', r.columna, r.tabla;
    end if;
  end loop;
end
$candado$;

set lock_timeout = '3s';

-- ============================== 1. Las dos fichas (nuevas, internas) ==============================
-- La persona de la cuenta. Una consulta, sin parámetros: PL/pgSQL guarda su plan desde la primera vez en la conexión.
-- `activa` es «persona activa en Dynamic y colaborador activo en retail»: lo que exigen todas las puertas menos dos
-- (`fn_mi_persona_id` y `fn_mi_pantalla_principal`, que miran a la persona aunque esté cesada o pendiente: por eso `persona_id` y
-- `rol_id` salen sin mirar el estado). Sin fila, las tres preguntas de sí o no son `false`.
-- El rol de Dynamic se compara COMO TEXTO (`p.rol::text = 'admin'`) a propósito. `p.rol` es un tipo enumerado, y comparar dos
-- enumerados obliga a Postgres a revisar todos los operadores «=» del catálogo: 207 bloques más en cada conexión nueva (medido), que
-- pagarían todas las puertas, también las que no preguntan por el Admin. Como texto son 10. La respuesta es la misma.
create or replace function retail.fn_sesion_persona(
  out persona_id uuid,
  out nombre text,
  out activa boolean,
  out es_lider boolean,
  out es_admin boolean,
  out rol_id uuid
)
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
begin
  select p.id,
         p.nombres || ' ' || p.apellidos,
         coalesce(p.estado = 'activo' and c.estado = 'activo', false),
         coalesce(p.estado = 'activo' and c.estado = 'activo' and c.rol = 'lider', false),
         coalesce(p.estado = 'activo' and c.estado = 'activo' and c.rol = 'lider' and p.rol::text = 'admin', false),
         c.rol_id
    into persona_id, nombre, activa, es_lider, es_admin, rol_id
    from public.personas p
    left join retail.colaboradores c on c.persona_id = p.id
   where p.auth_user_id = auth.uid();
  if not found then
    activa := false;
    es_lider := false;
    es_admin := false;
  end if;
end
$$;

comment on function retail.fn_sesion_persona() is
  '[ficha de identidad] La persona de la cuenta de la sesión y su colaborador de retail, en una lectura: su id y su rol (sin mirar estados), su nombre, si está activa (persona activa en Dynamic y colaborador activo aquí), si es líder y si es Admin (ADR-0178). Sin fila: nulos y false, nunca error. Es lo único que busca a la persona por auth.uid(): las puertas (fn_es_lider, fn_es_admin, fn_mi_rol_id, fn_mi_persona_id, fn_tiene_acceso_retail…) deciden con ella. PL/pgSQL y sin parámetros, para que su plan se guarde una vez por conexión. Interna: nadie de afuera la ejecuta. ADR-0755.';

revoke all on function retail.fn_sesion_persona() from public, anon, authenticated, service_role;

-- La terminal de la cuenta: activa y en una sede activa (ADR-0162). Trae además su rol y el nombre y el tipo de su sede, que antes
-- se volvían a buscar aparte.
create or replace function retail.fn_sesion_terminal(
  out terminal_id uuid,
  out ubicacion_id uuid,
  out tipo text,
  out nombre text,
  out rol_id uuid,
  out ubicacion_nombre text,
  out ubicacion_tipo text
)
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
begin
  select t.id, t.ubicacion_id, t.tipo, t.nombre, t.rol_id, u.nombre, u.tipo
    into terminal_id, ubicacion_id, tipo, nombre, rol_id, ubicacion_nombre, ubicacion_tipo
    from retail.terminales t
    join retail.ubicaciones u on u.id = t.ubicacion_id and u.activo
   where t.auth_user_id = auth.uid() and t.activo;
end
$$;

comment on function retail.fn_sesion_terminal() is
  '[ficha de identidad] La terminal de la cuenta de la sesión, si está activa y su sede también (ADR-0162): su id, su sede, su tipo, su nombre, su rol y el nombre y el tipo de la sede. Si la cuenta no es una terminal, todo nulo. Es lo único que busca la terminal por auth.uid(): fn_terminal_actual, fn_mi_terminal, fn_mi_rol_id, fn_mi_persona_id y fn_persona_actual_resumen deciden con ella (fn_tiene_acceso_retail y fn_ubicacion_actual_persona, a través de fn_terminal_actual). PL/pgSQL y sin parámetros, para que su plan se guarde una vez por conexión. Interna: nadie de afuera la ejecuta. ADR-0755.';

revoke all on function retail.fn_sesion_terminal() from public, anon, authenticated, service_role;

-- ============================== 2. Las puertas simples ==============================

create or replace function retail.fn_es_lider()
returns boolean
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
begin
  return (retail.fn_sesion_persona()).es_lider;
end
$$;

create or replace function retail.fn_es_admin()
returns boolean
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
begin
  return (retail.fn_sesion_persona()).es_admin;
end
$$;

create or replace function retail.fn_terminal_actual()
returns table(id uuid, ubicacion_id uuid, tipo text, nombre text)
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_t record;
begin
  v_t := retail.fn_sesion_terminal();
  if v_t.terminal_id is not null then
    id := v_t.terminal_id;
    ubicacion_id := v_t.ubicacion_id;
    tipo := v_t.tipo;
    nombre := v_t.nombre;
    return next;
  end if;
end
$$;

create or replace function retail.fn_mi_terminal()
returns text
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
begin
  return (retail.fn_sesion_terminal()).nombre;
end
$$;

-- El rol que decide los permisos: el de la terminal si la cuenta es una; si no, el de la persona activa.
create or replace function retail.fn_mi_rol_id()
returns uuid
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_rol uuid;
  v_p record;
begin
  v_rol := (retail.fn_sesion_terminal()).rol_id;
  if v_rol is not null then
    return v_rol;
  end if;
  v_p := retail.fn_sesion_persona();
  if v_p.activa then
    return v_p.rol_id;
  end if;
  return null;
end
$$;

create or replace function retail.fn_mi_persona_id()
returns uuid
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_persona uuid;
begin
  -- Sin sesión (`auth.uid()` NULL) o una cuenta que no es una persona: no hay fila.
  v_persona := (retail.fn_sesion_persona()).persona_id;
  if v_persona is null then
    return null;
  end if;
  -- Una terminal no es una persona: NULL, sin rechazar.
  if (retail.fn_sesion_terminal()).terminal_id is not null then
    return null;
  end if;
  return v_persona;
end
$$;

create or replace function retail.fn_tiene_acceso_retail()
returns boolean
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
begin
  if (retail.fn_sesion_persona()).activa then
    return true;
  end if;
  -- Una terminal (ADR-0162) es una cuenta de aparato: no tiene persona ni colaborador, pero es un actor de retail.
  return exists (select 1 from retail.fn_terminal_actual());
end
$$;

-- La sede de la que parte una persona (la asignada; si no tiene y es líder, la tienda de su sede de Dynamic). La misma consulta de
-- siempre: la llaman, además de las puertas de abajo, las lecturas de metas y de asistencia, con cualquier persona.
create or replace function retail.fn_ubicacion_de_partida(p_persona_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_ubicacion uuid;
begin
  select coalesce(
    c.ubicacion_asignada_id,
    case when c.rol = 'lider' then (
      select u.id from retail.ubicaciones u
       where u.sede_dynamic_id = p.sede_base_id
       order by (u.tipo = 'tienda') desc, u.created_at asc
       limit 1)
    end)
    into v_ubicacion
  from retail.colaboradores c
  join public.personas p on p.id = c.persona_id
  where c.persona_id = p_persona_id;
  return v_ubicacion;
end
$$;

-- La sede de la cuenta: la de la terminal si es una; si no, la sede de partida de la persona activa. Igual que
-- `fn_tiene_acceso_retail`, por la terminal le pregunta a la puerta `fn_terminal_actual()` y no directo a la ficha, a propósito: dos
-- migraciones anteriores (20261004110000 y 20261004213000) comprueban que estas dos puertas «conocen a la terminal» leyendo su
-- texto, y tienen que poder volver a pegarse.
create or replace function retail.fn_ubicacion_actual_persona()
returns uuid
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_ubicacion uuid;
  v_p record;
begin
  select t.ubicacion_id into v_ubicacion from retail.fn_terminal_actual() t limit 1;
  if v_ubicacion is not null then
    return v_ubicacion;
  end if;
  v_p := retail.fn_sesion_persona();
  if v_p.activa then
    return retail.fn_ubicacion_de_partida(v_p.persona_id);
  end if;
  return null;
end
$$;

-- Sin `security definer`, como estaba: corre con quien la llama y pregunta a dos puertas que sí lo llevan.
create or replace function retail.fn_puede_operar_ubicacion(p_ubicacion_id uuid)
returns boolean
language plpgsql
stable
set search_path = retail, public, extensions
as $$
begin
  return coalesce(retail.fn_es_lider() or p_ubicacion_id = retail.fn_ubicacion_actual_persona(), false);
end
$$;

-- A qué módulo aterriza la persona: el de su rol. Mira al colaborador aunque esté pendiente, como antes.
create or replace function retail.fn_mi_pantalla_principal()
returns text
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_persona uuid;
  v_pantalla text;
begin
  v_persona := retail.fn_mi_persona_id();
  if v_persona is null then
    return null;
  end if;
  select r.pantalla_principal
    into v_pantalla
    from retail.colaboradores c join retail.roles r on r.id = c.rol_id
   where c.persona_id = v_persona;
  return v_pantalla;
end
$$;

-- El nombre, si es líder y la sede de la cuenta, para el marco de la web. Una fila por la terminal y otra por la persona activa
-- (una cuenta que es las dos cosas da dos filas, y la web lo lee como «sin acceso», igual que antes). La sede de partida de la
-- persona se calcula UNA vez, aparte: escrita dentro del `join`, Postgres la evaluaba dos veces (una para armar la tabla de
-- búsqueda y otra para comparar).
create or replace function retail.fn_persona_actual_resumen()
returns table(nombre text, es_lider boolean, ubicacion_id uuid, ubicacion_nombre text, ubicacion_tipo text)
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
begin
  return query
  with persona as materialized (
    select f.nombre, f.es_lider, retail.fn_ubicacion_de_partida(f.persona_id) as partida_id
      from retail.fn_sesion_persona() f
     where f.activa
  )
  select t.nombre, false, t.ubicacion_id, t.ubicacion_nombre, t.ubicacion_tipo
  from retail.fn_sesion_terminal() t
  where t.terminal_id is not null
  union all
  select
    p.nombre,
    p.es_lider,
    case when u.id is null and p.es_lider
      then (select x.id from retail.ubicaciones x order by (x.tipo = 'tienda') desc, x.created_at asc limit 1)
      else u.id end,
    case when u.id is null and p.es_lider
      then (select x.nombre from retail.ubicaciones x order by (x.tipo = 'tienda') desc, x.created_at asc limit 1)
      else u.nombre end,
    case when u.id is null and p.es_lider
      then (select x.tipo from retail.ubicaciones x order by (x.tipo = 'tienda') desc, x.created_at asc limit 1)
      else u.tipo end
  from persona p
  left join retail.ubicaciones u on u.id = p.partida_id;
end
$$;

-- ============================== 3. «¿Ve el módulo?»: la identidad, una vez ==============================
-- La misma regla de siempre (ADR-0161/0253/0275), escrita en pasos: (es líder Y (no se le quitó O (es del Admin Y es Admin))) O lo
-- trae su rol. Antes `fn_mi_rol_id()` iba dentro de la consulta y se evaluaba una vez por fila de `rol_modulos`.
create or replace function retail.fn_ve_modulo(p_clave text)
returns boolean
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_yo record;
  v_rol uuid;
begin
  v_yo := retail.fn_sesion_persona();
  if v_yo.es_lider then
    if not exists (select 1 from retail.lider_modulos_ocultos o where o.modulo = p_clave) then
      return true;
    end if;
    if v_yo.es_admin and exists (select 1 from retail.modulos m where m.clave = p_clave and m.del_admin) then
      return true;
    end if;
  end if;
  v_rol := retail.fn_mi_rol_id();
  return exists (
    select 1 from retail.rol_modulos rm
    join retail.roles r on r.id = rm.rol_id and r.archivado_at is null and not r.fijo
    join retail.modulos m on m.clave = rm.modulo and m.delegable and not m.solo_lider
    where rm.rol_id = v_rol and rm.modulo = p_clave
  );
end
$$;

-- ============================== 4. Las puertas compuestas: su misma consulta, con el plan guardado ==============================

create or replace function retail.fn_mis_modulos()
returns table(clave text, completo boolean)
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
begin
  return query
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
end
$$;

create or replace function retail.fn_mi_sesion()
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_sobre jsonb;
begin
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
    into v_sobre
  from yo;
  return v_sobre;
end
$$;

-- ============================== 5. Comprobación ==============================
-- Lo que no puede haber cambiado: con qué ajustes corre cada puerta y quién la ejecuta. Y lo que tiene que cumplirse para que nadie
-- se quede afuera: una puerta `security definer` corre como su dueño, y ese dueño tiene que poder ejecutar las dos fichas (a las
-- que se les quitó el permiso de todos los demás). Si algo no cuadra, se deshace todo.
do $comprobar$
declare
  r record;
begin
  for r in
    select t.firma, t.definer, l.lanname, p.prosecdef, p.provolatile, coalesce(array_to_string(p.proconfig, ';'), '') as ajustes,
           pg_get_userbyid(p.proowner) as dueno,
           has_function_privilege(p.proowner, 'retail.fn_sesion_persona()', 'execute')
             and has_function_privilege(p.proowner, 'retail.fn_sesion_terminal()', 'execute') as dueno_ejecuta_las_fichas
      from (values
        ('retail.fn_sesion_persona()', true), ('retail.fn_sesion_terminal()', true),
        ('retail.fn_es_lider()', true), ('retail.fn_es_admin()', true), ('retail.fn_terminal_actual()', true),
        ('retail.fn_mi_terminal()', true), ('retail.fn_mi_rol_id()', true), ('retail.fn_mi_persona_id()', true),
        ('retail.fn_tiene_acceso_retail()', true), ('retail.fn_ubicacion_de_partida(uuid)', true),
        ('retail.fn_ubicacion_actual_persona()', true), ('retail.fn_puede_operar_ubicacion(uuid)', false),
        ('retail.fn_mi_pantalla_principal()', true), ('retail.fn_persona_actual_resumen()', true),
        ('retail.fn_ve_modulo(text)', true), ('retail.fn_mis_modulos()', true), ('retail.fn_mi_sesion()', true)
      ) as t(firma, definer)
      join pg_proc p on p.oid = to_regprocedure(t.firma)
      join pg_language l on l.oid = p.prolang
  loop
    if r.lanname <> 'plpgsql' or r.provolatile <> 's' or r.ajustes <> 'search_path=retail, public, extensions'
       or r.prosecdef is distinct from r.definer then
      raise exception '% no quedó como debía (lenguaje %, security definer %, volatilidad %, ajustes «%»).', r.firma, r.lanname, r.prosecdef, r.provolatile, r.ajustes;
    end if;
    if r.definer and not r.dueno_ejecuta_las_fichas then
      raise exception 'El dueño de % (%) no puede ejecutar las fichas de identidad: esa puerta daría error a todas las cuentas. No se aplicó nada.', r.firma, r.dueno;
    end if;
  end loop;
  if has_function_privilege('authenticated', 'retail.fn_sesion_persona()', 'execute')
     or has_function_privilege('anon', 'retail.fn_sesion_persona()', 'execute')
     or has_function_privilege('authenticated', 'retail.fn_sesion_terminal()', 'execute')
     or has_function_privilege('anon', 'retail.fn_sesion_terminal()', 'execute') then
    raise exception 'Las fichas de identidad no las ejecuta nadie de afuera: revisa los permisos.';
  end if;
  if not has_function_privilege('authenticated', 'retail.fn_es_lider()', 'execute')
     or not has_function_privilege('authenticated', 'retail.fn_mi_sesion()', 'execute')
     or not has_function_privilege('authenticated', 'retail.fn_tiene_acceso_retail()', 'execute')
     or has_function_privilege('anon', 'retail.fn_mi_sesion()', 'execute') then
    raise exception 'Los permisos de las puertas cambiaron: no debían.';
  end if;
end
$comprobar$;

reset lock_timeout;
