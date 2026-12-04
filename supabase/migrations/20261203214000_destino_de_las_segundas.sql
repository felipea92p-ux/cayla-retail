-- ============================================================================
-- 20261203214000_destino_de_las_segundas.sql — CAYLA V2 (ADR-0732, decisión 5; Felipe 2026-12-03)
--
-- EL PROBLEMA PRIMERO.
--   Una «segunda» es una prenda con una falla que ya no tiene arreglo. Sale de dos lugares: las fallas que anota el Taller
--   (`produccion_fallas`, destino `segunda`) y las vueltas de un servicio (`produccion_vuelta_lineas.segundas`). Por ADR-0400 d.4 no entra al
--   stock y su costo lo pagan las buenas: eso no cambia aquí. Pero al anotarla, la prenda «desaparece»: sigue físicamente en el Taller y nadie
--   anota si se remató, se vendió por kilo, se donó o se destruyó. Felipe (2026-12-03): la segunda sin arreglo lleva su destino anotado y sigue
--   fuera del stock. Lo anota quien opera la orden (el módulo Producción y ese Taller, no solo el líder), con la orden en proceso o ya cerrada;
--   nunca en una anulada. No frena el cierre: lo que no tiene destino queda «por decidir».
--
-- QUÉ HACE.
--   1. `produccion_segundas_destinos` (tabla nueva, de solo agregar): una fila por anotación, con la orden, el destino (remate, kilo, donacion o
--      destruccion), cuántas, una nota y quién la hizo. Un Deshacer es otra fila con la cantidad en negativo y `deshace_id` apuntando a la que
--      deshace, una sola vez (`unique`), como `produccion_fallas` (ADR-0570). Donación y destrucción piden nota (para quién; el acta o quién la
--      vio), y el CHECK lo exige también en la fila del Deshacer, que copia la nota. RLS encendido SIN políticas y sin permisos para `anon` ni
--      `authenticated`: solo la tocan funciones security definer. No se edita ni se borra (el disparador de todo lo anotado en una orden).
--   2. `fn_segundas_cuenta(orden)` (interna, sin permiso para la cuenta): las segundas del Taller y de las vueltas, netas, y lo ya anotado.
--   3. `fn_segundas_de_orden(orden)`: lo que lee la pantalla. Cuántas segundas hay (del Taller y de la maquila), cuántas tiene cada destino,
--      cuántas quedan por decidir y la lista de anotaciones vivas (para poder deshacerlas). La lee quien lee la orden (`fn_produccion_puede_leer`,
--      el mismo candado de `fn_orden_produccion`).
--   4. `anotar_destino_de_segundas(...)`: anota un destino. Permisos como toda función que opera una orden (`fn_produccion_exigir_operar` +
--      responsable), orden no anulada, cantidad entera mayor que cero y hasta lo que queda por decidir, bajo el candado por orden que usan las
--      vecinas. Lleva token de reintento (`fn_produccion_envio_repetido`): un corte de red no anota dos veces. Devuelve lo mismo que la lectura.
--   5. `deshacer_destino_de_segundas(id)`: la fila contraria, una sola vez, con los mismos permisos.
--
-- CÓMO SE CUENTA.
--   segundas del Taller  = suma de `produccion_fallas.cantidad` con destino `segunda` en las fases de la orden. Un Deshacer de falla es una fila
--                          negativa, así que resta solo.
--   segundas de la maquila = suma de `produccion_vuelta_lineas.segundas` de las vueltas de la orden que NO están anuladas (una vuelta anulada es
--                          otra fila de `produccion_vueltas` con `anula_id` que la apunta; la anulación misma no cuenta). Da lo mismo que sumar
--                          todo con la anulación en negativo, pero se lee como lo que es.
--   anotadas             = suma de `produccion_segundas_destinos.cantidad` de la orden (los Deshacer restan solos).
--   por decidir          = segundas − anotadas, nunca menos de 0. Si alguien deshace una falla o anula una vuelta DESPUÉS de anotar su destino,
--                          lo anotado puede quedar por encima de las segundas: la lectura lo dice en `de_mas` y no deja anotar más. Esas
--                          funciones no se tocan aquí (ver «SE ROMPE SI»).
--   Ejemplo: 3 segundas del Taller (5 anotadas y 2 deshechas) + 4 de una vuelta (y 6 de otra vuelta que se anuló) = 7. Con 2 a remate y 1 a
--   donación, quedan 4 por decidir.
--
-- CONTRATO
--   PROMETE: lo anotado nunca supera las segundas que había al anotar (candado por orden); toda fila positiva tiene destino válido, cantidad > 0
--            y, si es donación o destrucción, su nota; un Deshacer existe una sola vez y nunca se deshace; nada se edita ni se borra; la segunda
--            sigue fuera del stock (esta migración no escribe en `movimientos` ni en `stock`).
--   ASUME:   `fn_produccion_exigir_operar`, `fn_produccion_puede_leer`, `fn_actor_persona_id(true)`, `fn_produccion_envio_repetido`,
--            `fn_actividad_anotar`, `fn_actividad_cuantas`, `fn_produccion_numero_texto` y `fn_produccion_anotado_inmutable` con su firma de hoy;
--            que deshacer una falla y anular una vuelta toman el mismo candado `produccion:<id>` (hoy lo hacen).
--   NO HACE: no cambia cómo se anota una falla ni una vuelta, ni el cierre, ni el costo (la segunda la siguen pagando las buenas), ni Finanzas:
--            si un remate o un kilo trae plata, esa plata no entra por aquí (ver dudas en ADR-0732).
--
-- DECIDÍ: (a) la nota obligatoria de donación y destrucción vive también en un CHECK, no solo en la función: «cero estados inconsistentes».
--   (b) Se anota por orden, no por talla y color: el destino de una segunda es del lote que sale del Taller (un saco de remate no se separa por
--   talla) y la pantalla no pide una matriz para algo que se decide de una vez. (c) Una orden cerrada también recibe destinos: las segundas se
--   deciden días después de pasar al stock. (d) Token de reintento como «Terminé»: la hoja vive en el celular del Taller.
-- DESCARTÉ: columnas en `produccion_fallas` o en `produccion_vuelta_lineas` (tablas en uso y de solo agregar; la segunda de una vuelta no es una
--   fila de fallas); que la segunda entre al stock a costo cero (toca catálogo, stock y Vender: ADR-0732 lo deja para otro ADR); frenar el cierre
--   por segundas sin destino (Felipe: no frena).
-- SE ROMPE SI: alguien deshace una falla o anula una vuelta cuyo destino ya se anotó: las anotaciones quedan por encima de las segundas hasta
--   que se deshaga una. La lectura lo muestra (`de_mas`) y no deja anotar más, pero no se corrige solo.
--
-- PRODUCCIÓN. Aplicada el 2026-12-04 (por partes, con el OK de Felipe). Tres PARTES que se pegan por separado, en orden, cada una re-ejecutable y con `lock_timeout = 3s`. Sin
-- políticas y sin `drop trigger`. Ningún texto entre comillas lleva una lectura con asignación a una variable.
-- Prueba: `node scripts/pruebas/produccion_destino_de_segundas.mjs` (todo con ROLLBACK).
-- ============================================================================

-- ===== PARTE 1 · la tabla de destinos (sola) =====
set lock_timeout = '3s';

create table if not exists retail.produccion_segundas_destinos (
  id uuid primary key default gen_random_uuid(),
  produccion_id uuid not null references retail.producciones (id),
  destino text not null,
  cantidad integer not null,
  nota text,
  deshace_id uuid references retail.produccion_segundas_destinos (id),
  hecho_por uuid not null references public.personas (id),
  created_at timestamptz not null default now(),
  constraint produccion_segundas_destinos_destino check (destino in ('remate', 'kilo', 'donacion', 'destruccion')),
  constraint produccion_segundas_destinos_cantidad check (cantidad <> 0),
  -- Una anotación es positiva; su Deshacer, negativo y apuntando a ella. Una sola vez cada una.
  constraint produccion_segundas_destinos_signo check ((deshace_id is null) = (cantidad > 0)),
  constraint produccion_segundas_destinos_un_deshacer unique (deshace_id),
  constraint produccion_segundas_destinos_nota check (nota is null or (btrim(nota) <> '' and length(nota) <= 200)),
  -- Donación y destrucción dicen para quién o el acta (el Deshacer copia la nota, así que también la cumple).
  constraint produccion_segundas_destinos_nota_pedida check (destino in ('remate', 'kilo') or nota is not null)
);

create index if not exists produccion_segundas_destinos_por_orden on retail.produccion_segundas_destinos (produccion_id);

comment on table retail.produccion_segundas_destinos is
  'ADR-0732 decisión 5 (2026-12-03): a dónde van las segundas sin arreglo de una orden (remate, kilo, donacion, destruccion). Siguen fuera del stock. De solo agregar: un Deshacer es una fila negativa con deshace_id, una sola vez. Solo la escriben anotar_destino_de_segundas y deshacer_destino_de_segundas.';
comment on column retail.produccion_segundas_destinos.nota is
  'Para quién se donan, el acta o quién vio la destrucción (obligatoria en esos dos), o lo que se quiera contar del remate o del kilo.';

-- Solo la tocan funciones security definer: RLS encendido y sin políticas (los permisos se quitan en la PARTE 3).
alter table retail.produccion_segundas_destinos enable row level security;

-- Lo anotado en una orden no se edita ni se borra (el mismo disparador de `produccion_fallas`). `create or replace`, nunca `drop trigger`.
create or replace trigger produccion_segundas_destinos_inmutable
  before update or delete on retail.produccion_segundas_destinos
  for each row execute function retail.fn_produccion_anotado_inmutable();

reset lock_timeout;

-- ===== PARTE 2 · las funciones =====
set lock_timeout = '3s';

-- 1. La cuenta (interna): segundas del Taller, de las vueltas no anuladas y lo ya anotado, netas. Sin candado de permisos: solo la llaman las
--    funciones de abajo, que ya pidieron el suyo.
create or replace function retail.fn_segundas_cuenta(p_produccion_id uuid)
returns table (del_taller integer, de_la_maquila integer, anotadas integer)
language sql
stable
set search_path = retail, public, extensions
as $$
  select
    coalesce((select sum(fa.cantidad)
                from retail.produccion_fallas fa
                join retail.produccion_fases f on f.id = fa.fase_id
               where f.produccion_id = p_produccion_id and fa.destino = 'segunda'), 0)::integer,
    coalesce((select sum(vl.segundas)
                from retail.produccion_vueltas vu
                join retail.produccion_vuelta_lineas vl on vl.vuelta_id = vu.id
                join retail.produccion_fases f on f.id = vu.fase_id
               where f.produccion_id = p_produccion_id
                 and vu.anula_id is null
                 and not exists (select 1 from retail.produccion_vueltas a where a.anula_id = vu.id)), 0)::integer,
    coalesce((select sum(d.cantidad) from retail.produccion_segundas_destinos d where d.produccion_id = p_produccion_id), 0)::integer
$$;

-- 2. Lo que lee la pantalla. null si la orden no existe o quien pregunta no la lee (el candado de `fn_orden_produccion`).
create or replace function retail.fn_segundas_de_orden(p_produccion_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_o record;
  v_c record;
  v_total integer;
  v_por_destino jsonb;
  v_anotaciones jsonb;
begin
  select p.id, p.ubicacion_id, p.estado into v_o from retail.producciones p where p.id = p_produccion_id;
  if v_o.id is null or not retail.fn_produccion_puede_leer(v_o.ubicacion_id) then
    return null;
  end if;
  select * into v_c from retail.fn_segundas_cuenta(p_produccion_id);
  v_total := v_c.del_taller + v_c.de_la_maquila;

  -- Cuántas tiene cada destino, netas de lo deshecho. Todas las claves, aunque sea 0.
  select jsonb_build_object(
      'remate', coalesce(sum(d.cantidad) filter (where d.destino = 'remate'), 0),
      'kilo', coalesce(sum(d.cantidad) filter (where d.destino = 'kilo'), 0),
      'donacion', coalesce(sum(d.cantidad) filter (where d.destino = 'donacion'), 0),
      'destruccion', coalesce(sum(d.cantidad) filter (where d.destino = 'destruccion'), 0))
    into v_por_destino
    from retail.produccion_segundas_destinos d
   where d.produccion_id = p_produccion_id;

  -- Las anotaciones vivas (positivas y sin Deshacer), la más reciente primero: cada una trae su «Deshacer».
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', d.id, 'destino', d.destino, 'cantidad', d.cantidad, 'nota', d.nota,
      'hecho_por', d.hecho_por, 'hecho_por_nombre', nullif(concat_ws(' ', pe.nombres, pe.apellidos), ''), 'created_at', d.created_at)
      order by d.created_at desc, d.id), '[]'::jsonb)
    into v_anotaciones
    from retail.produccion_segundas_destinos d
    left join public.personas pe on pe.id = d.hecho_por
   where d.produccion_id = p_produccion_id
     and d.deshace_id is null
     and not exists (select 1 from retail.produccion_segundas_destinos x where x.deshace_id = d.id);

  return jsonb_build_object(
    'produccion_id', p_produccion_id,
    'estado', v_o.estado,
    'total', v_total,
    'del_taller', v_c.del_taller,
    'de_la_maquila', v_c.de_la_maquila,
    'por_destino', v_por_destino,
    'anotadas', v_c.anotadas,
    'por_decidir', greatest(v_total - v_c.anotadas, 0),
    'de_mas', greatest(v_c.anotadas - v_total, 0),
    -- Lo mismo que pide `anotar_destino_de_segundas` (sin el responsable, que es de cada envío): la pantalla no ofrece lo que la base rechaza.
    'puede_anotar', v_o.estado <> 'anulada' and retail.fn_ve_modulo('produccion') is true and retail.fn_puede_operar_ubicacion(v_o.ubicacion_id),
    'anotaciones', v_anotaciones);
end;
$$;

-- 3. Anotar un destino. Devuelve la lectura de arriba con `repetido` (un reintento con el mismo token) y, si se anotó, el `id` nuevo.
create or replace function retail.anotar_destino_de_segundas(
  p_produccion_id uuid,
  p_destino text,
  p_cantidad integer,
  p_nota text default null,
  p_token uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_o record;
  v_actor uuid;
  v_estado text;
  v_destino text;
  v_nota text;
  v_c record;
  v_por_decidir integer;
  v_id uuid;
begin
  select p.id, p.ubicacion_id, p.numero into v_o from retail.producciones p where p.id = p_produccion_id;
  if v_o.id is null then
    raise exception 'Esa orden no existe' using hint = 'orden_inexistente';
  end if;
  -- Permisos primero (también para un reintento: un token no abre la puerta a quien no puede operar la orden).
  perform retail.fn_produccion_exigir_operar(v_o.ubicacion_id);
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Elige quién anota el destino' using errcode = '42501', hint = 'responsable_requerido';
  end if;

  -- El candado por orden (ADR-0190): dos anotaciones a la vez, o un Deshacer de falla o una vuelta anulada al mismo tiempo, se forman en fila
  -- y la segunda ve el saldo real. La fila de la orden se lee con `for share`: una anulación que corre a la vez espera o ya se ve.
  perform pg_advisory_xact_lock(hashtextextended('produccion:' || p_produccion_id::text, 0));
  v_estado := (select p.estado from retail.producciones p where p.id = p_produccion_id for share);
  if v_estado = 'anulada' then
    raise exception 'La orden está anulada: sus segundas no llevan destino' using hint = 'orden_anulada';
  end if;

  if retail.fn_produccion_envio_repetido('anotar_destino_de_segundas', p_token, md5(row(p_produccion_id, p_destino, p_cantidad, p_nota)::text)) then
    return retail.fn_segundas_de_orden(p_produccion_id) || jsonb_build_object('repetido', true);
  end if;

  v_destino := lower(btrim(coalesce(p_destino, '')));
  if v_destino not in ('remate', 'kilo', 'donacion', 'destruccion') then
    raise exception 'Elige el destino: remate, por kilo, donación o destrucción' using hint = 'destino_invalido';
  end if;
  if p_cantidad is null or p_cantidad <= 0 then
    raise exception 'Di cuántas segundas van a ese destino' using hint = 'destino_cantidad_invalida';
  end if;
  v_nota := nullif(btrim(coalesce(p_nota, '')), '');
  if v_nota is not null and length(v_nota) > 200 then
    raise exception 'La nota es muy larga: hasta 200 letras' using hint = 'destino_nota_larga';
  end if;
  if v_nota is null and v_destino = 'donacion' then
    raise exception 'Di a quién se donan' using hint = 'destino_sin_nota';
  end if;
  if v_nota is null and v_destino = 'destruccion' then
    raise exception 'Di el acta o quién vio la destrucción' using hint = 'destino_sin_nota';
  end if;

  select * into v_c from retail.fn_segundas_cuenta(p_produccion_id);
  v_por_decidir := v_c.del_taller + v_c.de_la_maquila - v_c.anotadas;
  if v_por_decidir <= 0 then
    raise exception 'Esta orden no tiene segundas por decidir' using hint = 'destino_excede';
  end if;
  if p_cantidad > v_por_decidir then
    raise exception 'Quedan % por decidir: no se pueden anotar %', v_por_decidir, p_cantidad using hint = 'destino_excede';
  end if;

  insert into retail.produccion_segundas_destinos (produccion_id, destino, cantidad, nota, hecho_por, created_at)
    values (p_produccion_id, v_destino, p_cantidad, v_nota, v_actor, clock_timestamp())
    returning id into v_id;

  -- Actividad (ADR-0207): sin montos. Si falla, lo anotado igual queda.
  begin
    perform retail.fn_actividad_anotar(
      'produccion', 'produccion_segundas_destino',
      'anotó ' || retail.fn_actividad_cuantas(p_cantidad, 'segunda', 'segundas') || ' para '
        || case v_destino when 'remate' then 'remate' when 'kilo' then 'venta por kilo' when 'donacion' then 'donación' else 'destrucción' end
        || ' de la ' || retail.fn_produccion_numero_texto(v_o.numero),
      v_actor, retail.fn_actividad_terminal_ahora(), v_o.ubicacion_id, v_o.ubicacion_id,
      'produccion', p_produccion_id::text, now(),
      jsonb_build_object('produccion_id', p_produccion_id, 'numero', v_o.numero, 'destino_id', v_id, 'destino', v_destino,
                         'cantidad', p_cantidad, 'nota', v_nota),
      'vivo');
  exception when others then
    raise warning 'actividad: no se anotó el destino de las segundas de la orden % (%)', v_o.numero, sqlerrm;
  end;

  return retail.fn_segundas_de_orden(p_produccion_id) || jsonb_build_object('repetido', false, 'id', v_id);
end;
$$;

-- 4. Deshacer una anotación: la fila contraria (misma orden, destino y nota; cantidad en negativo), una sola vez. Devuelve la lectura.
create or replace function retail.deshacer_destino_de_segundas(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_d record;
  v_o record;
  v_actor uuid;
  v_estado text;
begin
  select d.id, d.produccion_id, d.destino, d.cantidad, d.nota into v_d from retail.produccion_segundas_destinos d where d.id = p_id;
  if v_d.id is null then
    raise exception 'Esa anotación no existe' using hint = 'destino_inexistente';
  end if;
  if v_d.cantidad < 0 then
    raise exception 'Un Deshacer no se deshace: anota el destino otra vez' using hint = 'deshacer_origen';
  end if;
  select p.id, p.ubicacion_id, p.numero into v_o from retail.producciones p where p.id = v_d.produccion_id;
  perform retail.fn_produccion_exigir_operar(v_o.ubicacion_id);
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Elige quién deshace el destino' using errcode = '42501', hint = 'responsable_requerido';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('produccion:' || v_d.produccion_id::text, 0));
  v_estado := (select p.estado from retail.producciones p where p.id = v_d.produccion_id for share);
  if v_estado = 'anulada' then
    raise exception 'La orden está anulada: sus segundas no llevan destino' using hint = 'orden_anulada';
  end if;
  if exists (select 1 from retail.produccion_segundas_destinos x where x.deshace_id = p_id) then
    raise exception 'Esa anotación ya se deshizo' using hint = 'deshacer_ya_hecho';
  end if;

  insert into retail.produccion_segundas_destinos (produccion_id, destino, cantidad, nota, deshace_id, hecho_por, created_at)
    values (v_d.produccion_id, v_d.destino, -v_d.cantidad, v_d.nota, p_id, v_actor, clock_timestamp());

  begin
    perform retail.fn_actividad_anotar(
      'produccion', 'produccion_segundas_destino_deshecho',
      'deshizo ' || retail.fn_actividad_cuantas(v_d.cantidad, 'segunda', 'segundas') || ' para '
        || case v_d.destino when 'remate' then 'remate' when 'kilo' then 'venta por kilo' when 'donacion' then 'donación' else 'destrucción' end
        || ' de la ' || retail.fn_produccion_numero_texto(v_o.numero),
      v_actor, retail.fn_actividad_terminal_ahora(), v_o.ubicacion_id, v_o.ubicacion_id,
      'produccion', v_d.produccion_id::text, now(),
      jsonb_build_object('produccion_id', v_d.produccion_id, 'numero', v_o.numero, 'destino_id', p_id, 'destino', v_d.destino,
                         'cantidad', v_d.cantidad),
      'vivo');
  exception when others then
    raise warning 'actividad: no se anotó el deshacer del destino de las segundas de la orden % (%)', v_o.numero, sqlerrm;
  end;

  return retail.fn_segundas_de_orden(v_d.produccion_id);
end;
$$;

comment on function retail.fn_segundas_de_orden(uuid) is
  'ADR-0732 decisión 5: las segundas de una orden (Taller + vueltas no anuladas, netas), cuántas tiene cada destino, cuántas quedan por decidir y las anotaciones vivas. null si no se lee la orden.';
comment on function retail.anotar_destino_de_segundas(uuid, text, integer, text, uuid) is
  'ADR-0732 decisión 5: anota a dónde van N segundas de la orden (remate, kilo, donacion, destruccion). Hasta lo que queda por decidir; donación y destrucción piden nota; token de reintento.';
comment on function retail.deshacer_destino_de_segundas(uuid) is
  'ADR-0732 decisión 5: deshace una anotación de destino con su fila contraria, una sola vez.';

reset lock_timeout;

-- ===== PARTE 3 · los permisos =====
set lock_timeout = '3s';

-- La tabla: solo por funciones security definer.
revoke all on table retail.produccion_segundas_destinos from public, anon, authenticated;

-- La cuenta interna: nadie la llama directo (las de abajo corren como su dueño).
revoke all on function retail.fn_segundas_cuenta(uuid) from public, anon, authenticated;

-- Las funciones de la pantalla: nunca sin sesión (en producción PUBLIC no recibe EXECUTE; en una base nueva sí, por eso se quita), y sí para la cuenta.
revoke all on function retail.fn_segundas_de_orden(uuid) from public, anon;
grant execute on function retail.fn_segundas_de_orden(uuid) to authenticated;
revoke all on function retail.anotar_destino_de_segundas(uuid, text, integer, text, uuid) from public, anon;
grant execute on function retail.anotar_destino_de_segundas(uuid, text, integer, text, uuid) to authenticated;
revoke all on function retail.deshacer_destino_de_segundas(uuid) from public, anon;
grant execute on function retail.deshacer_destino_de_segundas(uuid) to authenticated;

reset lock_timeout;
