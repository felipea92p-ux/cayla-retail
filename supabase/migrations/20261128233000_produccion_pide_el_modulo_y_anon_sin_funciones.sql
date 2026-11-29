-- ============================================================================
-- 20261128233000_produccion_pide_el_modulo_y_anon_sin_funciones.sql — CAYLA V2 (ADR-0722)
-- Auditoría 2026-11-28, hallazgos N.º 21, 22 y 33: los permisos de Producción y de quien no inició sesión.
--
-- EL PROBLEMA PRIMERO. Tres huecos de permisos, los tres por la API (ninguna pantalla los muestra):
--   N.º 21. `abrir_produccion` y `abrir_produccion_con_modelo_nuevo`, las dos funciones viejas de abrir una orden, tenían
--           EXECUTE para `authenticated` y solo preguntaban la sede, no el módulo Producción. Una cuenta del Taller sin el
--           módulo abría una orden SIN FASES y la cerraba con el doble del plan: el stock subía sin que se fabricara nada.
--           La web ya abre solo por `abrir_orden_produccion`, que sí pide el módulo y llama a las dos como dueña.
--   N.º 22. `cerrar_produccion`, `anular_produccion`, `revertir_produccion`, `set_etapa_produccion`,
--           `registrar_consumo_insumo`, `devolver_insumo_de_produccion` y `recibir_insumo` solo preguntaban la sede. Sin el
--           módulo, `fn_fases_de_orden` devuelve NULL (solo lee quien ve Producción) y los candados que la usan —prendas
--           afuera, tela cortada— no veían nada: se cerraba con prendas en Costura o se anulaba con prendas afuera.
--   N.º 33. En una base armada desde el repo, 144 funciones de `retail` (71 security definer, entre ellas las que guardan
--           en Caja, Compras, Inventario y Producción) se podían ejecutar SIN SESIÓN, con la llave pública (`anon`), porque
--           Postgres le da EXECUTE a PUBLIC a toda función nueva. Producción ya no lo hace: alguien quitó a mano ese
--           permiso de fábrica (`alter default privileges … revoke execute on functions from public`, sin migración) y ahí
--           solo quedan 5 funciones para `anon`, todas a propósito (medido en vivo el 2026-11-28). El repo no lo decía: una
--           base nueva, la del CI o la de un banco de pruebas, nacía abierta, y las pruebas daban por bueno lo abierto.
--
-- QUÉ HACE (una parte; sin tablas, sin políticas, sin `drop trigger`):
--   1. Las dos funciones viejas de abrir (N.º 21) ya no se llaman desde afuera: sin EXECUTE para PUBLIC, `anon` ni
--      `authenticated`. Las envolturas security definer (`abrir_orden_produccion`, y `abrir_produccion_con_modelo_nuevo`
--      que llama a `abrir_produccion`) las siguen llamando como dueñas.
--   2. Las siete funciones del N.º 22 llaman a `fn_produccion_exigir_operar` (módulo Producción + sede), la misma pregunta
--      que ya hace `abrir_orden_produccion`, justo antes de su chequeo de sede (que queda igual). Con el módulo pedido,
--      `fn_fases_de_orden` ya ve la orden y los candados vuelven a ver las fases: no hace falta otra función de fases.
--      Son reemplazos anclados sobre la definición viva: se detienen sin tocar nada si el texto cambió.
--   3. N.º 33, como en producción: a toda función de `retail` que `anon` puede ejecutar, salvo las 5 públicas a
--      propósito, se le quita EXECUTE a PUBLIC y a `anon`. Antes, a `authenticated` y `service_role` se les da por nombre
--      si hoy lo tenían: nadie con sesión pierde nada. En producción no encuentra ninguna función: es la foto de
--      producción escrita en el repo. Las funciones NUEVAS siguen la convención de siempre (`revoke … from public, anon`
--      en su migración, como ya lo hacen 29 de las últimas 31 que crean funciones); la vigila
--      `pruebas:candado-produccion-y-anon`, que pone el CI en rojo si aparece una sexta para `anon`.
--
-- LAS 5 QUE SIGUEN PÚBLICAS (las mismas que producción, 2026-11-28): `fn_club_pagina` (la página del Club por sede),
-- `fn_club_puntos_vigentes` y `fn_club_textos_legales` (lo que lee la página antes de iniciar sesión), `fn_salud` (la
-- consulta de `/api/salud`, ADR-0450) y `huellas_catalogo` (el check «SQL pegado», con su llave).
--
-- DECIDÍ: (a) quitar a PUBLIC y a `anon` a la vez: quitar solo a `anon` no basta, porque `anon` lo hereda de PUBLIC;
-- (b) volver a dar por nombre a `authenticated` y `service_role` lo que hoy tienen por PUBLIC, para que el cambio solo
-- cierre la puerta sin sesión y no apague por sorpresa una pantalla; (c) dejar el chequeo de sede viejo en cada función:
-- el nuevo lo repite, pero quitarlo cambiaría el texto del rechazo que ya conocen las pruebas.
-- DESCARTÉ: (a) copiar el permiso de fábrica de producción (`alter default privileges for role postgres revoke execute
-- on functions from public`): es global, alcanza también a las funciones `pg_temp.*` que 179 pruebas crean y llaman como
-- `authenticated`, y empezaban a fallar con «permission denied»; producción ya lo tiene y aquí no se toca;
-- (a2) que `cerrar_produccion` rechace las órdenes sin fases (lo pide el N.º 21): las órdenes de antes de las
-- fases existen y se cierran así; con las dos funciones viejas cerradas, ya no nace ninguna orden nueva sin fases;
-- (b) una función interna de fases sin chequeo de lectura (lo sugiere el N.º 22): con el módulo pedido no hace falta.
-- SE ROMPE SI: alguien vuelve a escribir una de las siete funciones entera desde una definición vieja (vuelve el hueco;
-- lo ve `pruebas:candado-produccion-y-anon`), o si una pantalla nueva sin sesión necesita una función de `retail`:
-- tendrá que darle EXECUTE a `anon` por nombre, en su migración, y sumarla a la lista de la prueba.
--
-- CÓMO SE PEGA EN PRODUCCIÓN (solo con el OK de Felipe): este archivo entero, una sola vez, en el SQL Editor. Es
-- idempotente: lo ya aplicado se salta. Ya lleva `retail.` y el search_path.
-- ============================================================================

set lock_timeout = '3s';
set search_path = retail, public, extensions;

-- ---------- 1. N.º 21: las dos funciones viejas de abrir, solo por dentro ----------
revoke execute on function retail.abrir_produccion(uuid, uuid, jsonb, numeric, numeric, numeric, boolean, date, text, uuid)
  from public, anon, authenticated;
revoke execute on function retail.abrir_produccion_con_modelo_nuevo(uuid, text, uuid, jsonb, numeric, numeric, numeric, numeric, boolean, date, text, boolean, uuid)
  from public, anon, authenticated;

-- ---------- Herramienta: reemplazo anclado (el formato de 20261128161000, con nombre propio) ----------
create or replace function pg_temp.reemplazar_anclado_20261128233000(p_firma text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $f$
declare
  v_def text;
  v_n integer;
begin
  v_def := pg_get_functiondef(p_firma::regprocedure);
  -- Ya aplicado: el texto nuevo está. Se mira primero porque, una vez aplicado, el ancla vieja sigue adentro del nuevo.
  if position(p_nuevo in v_def) > 0 then
    return;
  end if;
  v_n := (length(v_def) - length(replace(v_def, p_viejo, ''))) / length(p_viejo);
  if v_n <> 1 then
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaba 1). Regenera el reemplazo desde su definición real.',
      p_firma, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- ---------- 2. N.º 22: las siete funciones piden el módulo Producción ----------
select pg_temp.reemplazar_anclado_20261128233000(
  'retail.cerrar_produccion(uuid, jsonb, numeric, numeric, numeric, boolean)',
  $v$  if not fn_puede_operar_ubicacion(v_orden.ubicacion_id) then$v$,
  $n$  -- 20261128233000 (auditoría N.º 22): sin el módulo, fn_fases_de_orden no ve la orden y los candados de fases tampoco.
  perform retail.fn_produccion_exigir_operar(v_orden.ubicacion_id);
  if not fn_puede_operar_ubicacion(v_orden.ubicacion_id) then$n$
);

select pg_temp.reemplazar_anclado_20261128233000(
  'retail.anular_produccion(uuid, text)',
  $v$  if not fn_puede_operar_ubicacion(v_orden.ubicacion_id) then$v$,
  $n$  -- 20261128233000 (auditoría N.º 22): sin el módulo, fn_fases_de_orden no ve la orden y los candados de fases tampoco.
  perform retail.fn_produccion_exigir_operar(v_orden.ubicacion_id);
  if not fn_puede_operar_ubicacion(v_orden.ubicacion_id) then$n$
);

select pg_temp.reemplazar_anclado_20261128233000(
  'retail.revertir_produccion(uuid)',
  $v$  if not fn_puede_operar_ubicacion(v_orden.ubicacion_id) then$v$,
  $n$  -- 20261128233000 (auditoría N.º 22): revertir saca stock del Taller; lo hace quien tiene el módulo Producción.
  perform retail.fn_produccion_exigir_operar(v_orden.ubicacion_id);
  if not fn_puede_operar_ubicacion(v_orden.ubicacion_id) then$n$
);

select pg_temp.reemplazar_anclado_20261128233000(
  'retail.set_etapa_produccion(uuid, text, text)',
  $v$  if not fn_puede_operar_ubicacion(v_orden.ubicacion_id) then$v$,
  $n$  -- 20261128233000 (auditoría N.º 22): marcar una etapa es operar la orden; lo hace quien tiene el módulo Producción.
  perform retail.fn_produccion_exigir_operar(v_orden.ubicacion_id);
  if not fn_puede_operar_ubicacion(v_orden.ubicacion_id) then$n$
);

select pg_temp.reemplazar_anclado_20261128233000(
  'retail.registrar_consumo_insumo(uuid, uuid, numeric, text)',
  $v$  if not fn_puede_operar_ubicacion(v_ubicacion_id) then$v$,
  $n$  -- 20261128233000 (auditoría N.º 22): la tela de una orden la anota quien tiene el módulo Producción.
  perform retail.fn_produccion_exigir_operar(v_ubicacion_id);
  if not fn_puede_operar_ubicacion(v_ubicacion_id) then$n$
);

select pg_temp.reemplazar_anclado_20261128233000(
  'retail.devolver_insumo_de_produccion(uuid, uuid, numeric, text)',
  $v$  if not fn_puede_operar_ubicacion(v_ubicacion_id) then$v$,
  $n$  -- 20261128233000 (auditoría N.º 22): la tela que vuelve de una orden la anota quien tiene el módulo Producción.
  perform retail.fn_produccion_exigir_operar(v_ubicacion_id);
  if not fn_puede_operar_ubicacion(v_ubicacion_id) then$n$
);

select pg_temp.reemplazar_anclado_20261128233000(
  'retail.recibir_insumo(uuid, uuid, numeric, numeric, text, uuid, text, text, text, uuid)',
  $v$  if not fn_puede_operar_ubicacion(p_ubicacion_id) then$v$,
  $n$  -- 20261128233000 (auditoría N.º 22): los insumos del Taller (Producción ▸ Insumos) los recibe quien tiene el módulo.
  perform retail.fn_produccion_exigir_operar(p_ubicacion_id);
  if not fn_puede_operar_ubicacion(p_ubicacion_id) then$n$
);

drop function pg_temp.reemplazar_anclado_20261128233000(text, text, text);

-- ---------- 3. N.º 33: sin sesión, solo las 5 funciones públicas a propósito ----------
-- Quien tiene sesión conserva lo que tenía; solo se cierra la puerta sin sesión.
do $d$
declare
  v_f record;
begin
  for v_f in
    select format('retail.%I(%s)', p.proname, pg_get_function_identity_arguments(p.oid)) as firma,
           has_function_privilege('authenticated', p.oid, 'execute') as autenticado,
           has_function_privilege('service_role', p.oid, 'execute') as servicio
      from pg_proc p
     where p.pronamespace = 'retail'::regnamespace
       and has_function_privilege('anon', p.oid, 'execute')
       and p.proname not in ('fn_club_pagina', 'fn_club_puntos_vigentes', 'fn_club_textos_legales', 'fn_salud', 'huellas_catalogo')
     order by 1
  loop
    if v_f.autenticado then
      execute format('grant execute on routine %s to authenticated', v_f.firma);
    end if;
    if v_f.servicio then
      execute format('grant execute on routine %s to service_role', v_f.firma);
    end if;
    execute format('revoke execute on routine %s from public, anon', v_f.firma);
  end loop;
end
$d$;

-- ---------- Comprobación: si algo no quedó, no se aplica nada ----------
do $c$
declare
  v_abiertas text;
begin
  select string_agg(p.proname, ', ' order by p.proname) into v_abiertas
    from pg_proc p
   where p.pronamespace = 'retail'::regnamespace
     and has_function_privilege('anon', p.oid, 'execute')
     and p.proname not in ('fn_club_pagina', 'fn_club_puntos_vigentes', 'fn_club_textos_legales', 'fn_salud', 'huellas_catalogo');
  if v_abiertas is not null then
    raise exception 'Quedaron funciones de retail para anon: %', v_abiertas;
  end if;
  if has_function_privilege('authenticated', 'retail.abrir_produccion(uuid, uuid, jsonb, numeric, numeric, numeric, boolean, date, text, uuid)'::regprocedure, 'execute')
     or has_function_privilege('authenticated', 'retail.abrir_produccion_con_modelo_nuevo(uuid, text, uuid, jsonb, numeric, numeric, numeric, numeric, boolean, date, text, boolean, uuid)'::regprocedure, 'execute') then
    raise exception 'abrir_produccion / abrir_produccion_con_modelo_nuevo siguen abiertas para authenticated';
  end if;
  if position('fn_produccion_exigir_operar' in pg_get_functiondef('retail.cerrar_produccion(uuid, jsonb, numeric, numeric, numeric, boolean)'::regprocedure)) = 0
     or position('fn_produccion_exigir_operar' in pg_get_functiondef('retail.anular_produccion(uuid, text)'::regprocedure)) = 0
     or position('fn_produccion_exigir_operar' in pg_get_functiondef('retail.revertir_produccion(uuid)'::regprocedure)) = 0
     or position('fn_produccion_exigir_operar' in pg_get_functiondef('retail.set_etapa_produccion(uuid, text, text)'::regprocedure)) = 0
     or position('fn_produccion_exigir_operar' in pg_get_functiondef('retail.registrar_consumo_insumo(uuid, uuid, numeric, text)'::regprocedure)) = 0
     or position('fn_produccion_exigir_operar' in pg_get_functiondef('retail.devolver_insumo_de_produccion(uuid, uuid, numeric, text)'::regprocedure)) = 0
     or position('fn_produccion_exigir_operar' in pg_get_functiondef('retail.recibir_insumo(uuid, uuid, numeric, numeric, text, uuid, text, text, text, uuid)'::regprocedure)) = 0 then
    raise exception 'Una de las siete funciones de Producción no quedó pidiendo el módulo';
  end if;
end
$c$;
