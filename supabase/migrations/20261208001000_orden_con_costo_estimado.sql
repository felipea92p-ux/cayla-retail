-- ============================================================================
-- 20261208001000_orden_con_costo_estimado.sql — CAYLA V2 (ADR-0734, actividad 5a-1, decisiones 45 a 48)
-- Una orden del Taller sin tela anotada entra al almacén con un costo estimado y queda «costo por completar»
--
-- EL PROBLEMA PRIMERO. El 7-dic la orden 6 del Taller (156 pantalones, cosidos desde el 17-nov) y la 7 (156 shorts) seguían fuera del almacén. Sin
-- la tela anotada su costo sale sin tela (S/ 0), el candado de la tela (ADR-0570) no las deja pasar, y la única salida era que un líder las dejara
-- pasar sin tela y firmara «el costo es correcto»: un costo casi cero que entra al promedio de la prenda en todas las sedes. Las prendas existen y el
-- Taller no puede trasladarlas ni venderlas.
--
-- QUÉ CAMBIA. Felipe eligió «El sistema lo estima» (2026-12-07):
--   1. `produccion_costo_estimado` (tabla nueva): cada vez que una orden entra con estimado queda una fila con la cifra, de dónde salió (el mismo
--      modelo, su categoría o todo el Taller), cuántas órdenes y prendas la respaldan, cuántas buenas entraron, quién y cuándo. Solo agrega, se
--      completa (5a-2) o se marca revertida; nunca se borra ni se cambia la cifra.
--   2. `fn_costo_estimado_produccion`: el costo por prenda de lo que ese Taller ya cosió, con su costo completo (decisión 46).
--   3. `fn_costo_estimado_de_la_orden` (lectura, para la hoja): si a la orden le falta la tela y cuánto saldría.
--   4. `cerrar_produccion_con_costo_estimado`: la recalcula, frena si cambió desde que se mostró, deja la fila y cierra la orden por la puerta de
--      siempre (`cerrar_produccion_con_motivo`), que con la fila viva usa el estimado como costo de la orden.
--   5. Tres reemplazos anclados: el candado de la tela deja pasar una orden con estimado vivo; `cerrar_produccion` toma el estimado como costo por
--      prenda antes de la regla del costo atípico; `revertir_produccion` marca el estimado revertido (la orden vuelve a pedir su tela).
--
-- CONTRATO (Liskov)
--   cerrar_produccion_con_costo_estimado(orden, buenas, costo visto, confirma atípico, motivo) → {id, costo, base, buenas}
--   PROMETE: si a la orden le falta la tela, es un lote que entra al stock, hay historia con qué estimar y el estimado es el que se mostró, la cierra
--            igual que `cerrar_produccion` pero al costo estimado, y deja la orden «costo por completar». Si algo de eso no se cumple, no escribe nada.
--   ASUME:   que quien llama opera Producción en ese Taller (lo exige) y eligió quién la guarda (el combo «Responsable»).
--   NO HACE: no anota la tela ni completa el costo (5a-2); no cambia la regla del costo atípico.
--
-- ESTADOS QUE NO PUEDEN EXISTIR (los cierra la base):
--   · un estimado de cero o negativo, sin respaldo (0 órdenes o 0 prendas) o de otra base que modelo, categoría o Taller;
--   · dos estimados vivos de la misma orden (índice único sobre los no revertidos);
--   · un estimado completado a medias o completado y revertido a la vez;
--   · cambiar la cifra, la base o quién lo estimó, borrar la fila, o deshacer un completado o una reversión.
--
-- LOS CANDADOS. La orden, `for update` (como `permitir_pasar_sin_tela` y `cerrar_produccion`): dos «Guardar» de la misma orden se turnan y el segundo
-- encuentra la orden cerrada. El costo de cada prenda, el de siempre (`fn_recalcular_costo_variante`).
--
-- PRODUCCIÓN. Sin pegar. Va después de la 3a (`20261204202000`, reemplaza texto de `cerrar_produccion` que la 3a dejó) y de la 3d. UNA parte,
-- re-ejecutable: una tabla nueva con RLS encendido y sin políticas (solo la leen funciones `security definer`), su disparador (`create or replace
-- trigger`), funciones y tres reemplazos anclados. Sin `alter` de tablas en uso, sin políticas y sin `drop trigger`. La llave a `producciones` toma un
-- candado corto sobre esa tabla: un avance de la orden espera ese momento. Lleva `lock_timeout = '3s'`: si dice «lock timeout», se repite. La web de
-- este PR puede ir antes o después: sin la migración, la hoja no encuentra la función y ofrece lo de antes.
-- VERIFICACIÓN (solo lectura, tras pegar):
--   select to_regclass('retail.produccion_costo_estimado') is not null as tabla,
--          position('produccion_costo_estimado' in pg_get_functiondef('retail.fn_produccion_exigir_tela(uuid)'::regprocedure)) > 0 as candado,
--          position('produccion_costo_estimado' in pg_get_functiondef('retail.cerrar_produccion(uuid,jsonb,numeric,numeric,numeric,boolean)'::regprocedure)) > 0 as cierre,
--          position('produccion_costo_estimado' in pg_get_functiondef('retail.revertir_produccion(uuid)'::regprocedure)) > 0 as reversion;   → t | t | t | t
-- CÓMO SE DESHACE: los tres reemplazos se devuelven con sus dos textos intercambiados; la tabla y las funciones nuevas pueden quedarse (nadie las
-- llama sin la web). Una orden que ya entró con estimado se queda así: su fila es su historia.
-- ============================================================================

set lock_timeout = '3s';

-- ---------- 1. El estimado de cada orden ----------
create table if not exists retail.produccion_costo_estimado (
  id                    uuid primary key default gen_random_uuid(),
  produccion_id         uuid not null references retail.producciones(id),
  costo_por_prenda      numeric(12,2) not null,
  base                  text not null,
  ordenes               integer not null,
  prendas               integer not null,
  buenas                integer not null,
  estimado_por          uuid not null references public.personas(id),
  estimado_en           timestamptz not null default clock_timestamp(),
  completado_en         timestamptz,
  completado_por        uuid references public.personas(id),
  costo_real_por_prenda numeric(12,2),
  diferencia            numeric(12,2),
  revertido_en          timestamptz,
  revertido_por         uuid references public.personas(id),
  constraint costo_estimado_positivo check (costo_por_prenda > 0),
  constraint costo_estimado_base check (base in ('modelo', 'categoria', 'taller')),
  constraint costo_estimado_con_respaldo check (ordenes > 0 and prendas > 0 and buenas > 0),
  constraint costo_estimado_completado_entero check (
    (completado_en is null) = (completado_por is null)
    and (completado_en is null) = (costo_real_por_prenda is null)
    and (completado_en is null) = (diferencia is null)),
  constraint costo_estimado_un_solo_final check (completado_en is null or revertido_en is null)
);
comment on table retail.produccion_costo_estimado is
  'ADR-0734 (5a): cada vez que una orden del Taller entró al almacén sin su tela anotada, con un costo estimado. Viva (sin completar ni revertir) = «costo por completar». Solo la leen y escriben funciones security definer.';

create unique index if not exists produccion_costo_estimado_uno_vivo
  on retail.produccion_costo_estimado (produccion_id) where revertido_en is null;

alter table retail.produccion_costo_estimado enable row level security;
revoke all on table retail.produccion_costo_estimado from public, anon, authenticated;

-- La fila es historia: la cifra y su respaldo no cambian, y lo que ya se completó o se revirtió no se deshace.
create or replace function retail.fn_produccion_costo_estimado_inmutable()
returns trigger
language plpgsql
set search_path = retail, public, extensions
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Un costo estimado no se borra: se completa o se revierte' using hint = 'costo_estimado_inmutable';
  end if;
  if (new.produccion_id, new.costo_por_prenda, new.base, new.ordenes, new.prendas, new.buenas, new.estimado_por, new.estimado_en)
     is distinct from (old.produccion_id, old.costo_por_prenda, old.base, old.ordenes, old.prendas, old.buenas, old.estimado_por, old.estimado_en) then
    raise exception 'La cifra de un costo estimado no se cambia' using hint = 'costo_estimado_inmutable';
  end if;
  if old.completado_en is not null
     and (new.completado_en, new.completado_por, new.costo_real_por_prenda, new.diferencia)
         is distinct from (old.completado_en, old.completado_por, old.costo_real_por_prenda, old.diferencia) then
    raise exception 'Un costo ya completado no se vuelve a completar' using hint = 'costo_estimado_inmutable';
  end if;
  if old.revertido_en is not null and (new.revertido_en, new.revertido_por) is distinct from (old.revertido_en, old.revertido_por) then
    raise exception 'Un costo estimado revertido se queda así' using hint = 'costo_estimado_inmutable';
  end if;
  return new;
end;
$$;
revoke all on function retail.fn_produccion_costo_estimado_inmutable() from public, anon, authenticated;

create or replace trigger produccion_costo_estimado_inmutable
  before update or delete on retail.produccion_costo_estimado
  for each row execute function retail.fn_produccion_costo_estimado_inmutable();

-- ---------- 2. Cuánto saldría y cuándo hace falta ----------
-- El costo por prenda de lo que ese Taller ya cosió con su costo completo (decisión 46): del mismo modelo; si no, de su categoría; si no, de todo el
-- Taller. Sin ninguna orden completa, no devuelve nada.
create or replace function retail.fn_costo_estimado_produccion(p_produccion_id uuid)
returns table (costo numeric, base text, ordenes integer, prendas integer)
language sql
stable
set search_path = retail, public, extensions
as $$
  with orden as (
    select p.id, p.producto_id, p.ubicacion_id, pr.categoria_id
      from retail.producciones p
      join retail.productos pr on pr.id = p.producto_id
     where p.id = p_produccion_id
  ),
  completas as (
    select p.producto_id, pr.categoria_id, p.cantidad_buenas, (p.costo_tela + p.costo_avios + p.costo_maquila) as total
      from retail.producciones p
      join retail.productos pr on pr.id = p.producto_id
      join orden o on o.ubicacion_id = p.ubicacion_id and o.id <> p.id
     where p.estado = 'terminada'
       and not p.es_muestra
       and coalesce(p.cantidad_buenas, 0) > 0
       and (p.costo_tela + p.costo_avios + p.costo_maquila) > 0
       and not exists (select 1 from retail.produccion_cambios c where c.produccion_id = p.id and c.accion = 'sin_tela')
       and not exists (select 1 from retail.produccion_costo_estimado e
                        where e.produccion_id = p.id and e.revertido_en is null and e.completado_en is null)
  ),
  niveles as (
    select 1 as n, 'modelo' as base, c.total, c.cantidad_buenas from completas c join orden o on c.producto_id = o.producto_id
    union all
    select 2, 'categoria', c.total, c.cantidad_buenas from completas c join orden o on o.categoria_id is not null and c.categoria_id = o.categoria_id
    union all
    select 3, 'taller', c.total, c.cantidad_buenas from completas c
  )
  select round(sum(nv.total) / sum(nv.cantidad_buenas), 2), nv.base, count(*)::integer, sum(nv.cantidad_buenas)::integer
    from niveles nv
   where nv.n = (select min(x.n) from niveles x)
   group by nv.n, nv.base
$$;
revoke all on function retail.fn_costo_estimado_produccion(uuid) from public, anon, authenticated;
comment on function retail.fn_costo_estimado_produccion(uuid) is
  'ADR-0734 (5a, decisión 46): costo por prenda de las órdenes cerradas del mismo Taller con su costo completo; del modelo, si no de la categoría, si no del Taller.';

-- A la orden le falta la tela: tiene una tela sin anotar o no declaró ninguna (sin contar complementos). Es lo que hoy frena el cierre (ADR-0570,
-- en la base) y la hoja (ADR-0600, en la pantalla).
create or replace function retail.fn_produccion_le_falta_la_tela(p_produccion_id uuid)
returns boolean
language sql
stable
set search_path = retail, public, extensions
as $$
  select cardinality(retail.fn_produccion_tela_sin_anotar(p_produccion_id)) > 0
      or not exists (select 1 from retail.produccion_insumos pi join retail.insumos i on i.id = pi.insumo_id
                      where pi.produccion_id = p_produccion_id and i.tipo = 'tela' and not coalesce(pi.es_complemento, false))
$$;
revoke all on function retail.fn_produccion_le_falta_la_tela(uuid) from public, anon, authenticated;

-- ---------- 3. Lo que lee la hoja ----------
create or replace function retail.fn_costo_estimado_de_la_orden(p_produccion_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_o record;
  v_e record;
begin
  for v_o in select p.id, p.ubicacion_id, p.estado, p.es_muestra, p.ingreso_al_stock from retail.producciones p where p.id = p_produccion_id loop
    perform retail.fn_produccion_exigir_operar(v_o.ubicacion_id);
    if v_o.estado <> 'en_proceso' or v_o.es_muestra or v_o.ingreso_al_stock <> 'movimiento' or not retail.fn_produccion_le_falta_la_tela(v_o.id) then
      return jsonb_build_object('hace_falta', false);
    end if;
    for v_e in select * from retail.fn_costo_estimado_produccion(v_o.id) loop
      return jsonb_build_object('hace_falta', true, 'costo', v_e.costo, 'base', v_e.base, 'ordenes', v_e.ordenes, 'prendas', v_e.prendas);
    end loop;
    return jsonb_build_object('hace_falta', true, 'costo', null);
  end loop;
  raise exception 'Esa orden no existe' using hint = 'orden_inexistente';
end;
$$;
revoke all on function retail.fn_costo_estimado_de_la_orden(uuid) from public, anon;
grant execute on function retail.fn_costo_estimado_de_la_orden(uuid) to authenticated;
comment on function retail.fn_costo_estimado_de_la_orden(uuid) is
  'ADR-0734 (5a): para la hoja «Guardar en el almacén». Si a la orden le falta la tela, cuánto saldría con el estimado y de dónde sale ({hace_falta, costo, base, ordenes, prendas}).';

-- ---------- 4. Guardar con el estimado ----------
create or replace function retail.cerrar_produccion_con_costo_estimado(
  p_produccion_id uuid, p_buenas jsonb, p_costo_visto numeric, p_confirma_costo_atipico boolean default false, p_motivo text default null)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_o      record;
  v_e      record;
  v_actor  uuid;
  v_buenas integer;
  v_id     uuid;
begin
  -- El candado de la orden primero: dos «Guardar» se turnan, y el segundo la encuentra cerrada.
  for v_o in select p.id, p.ubicacion_id, p.estado, p.es_muestra, p.ingreso_al_stock, p.numero from retail.producciones p where p.id = p_produccion_id for update loop
    exit;
  end loop;
  if not found then
    raise exception 'Esa orden no existe' using hint = 'orden_inexistente';
  end if;
  perform retail.fn_produccion_exigir_operar(v_o.ubicacion_id);
  if v_o.estado <> 'en_proceso' then
    raise exception 'Esta orden ya está cerrada' using hint = 'orden_cerrada';
  end if;
  if v_o.es_muestra or v_o.ingreso_al_stock <> 'movimiento' or not retail.fn_produccion_le_falta_la_tela(v_o.id) then
    raise exception 'Esta orden no necesita un costo estimado: guárdala con su costo' using hint = 'costo_estimado_no_hace_falta';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Elige quién la guarda' using errcode = '42501', hint = 'responsable_requerido';
  end if;

  for v_e in select * from retail.fn_costo_estimado_produccion(v_o.id) loop
    exit;
  end loop;
  if not found then
    raise exception 'El Taller todavía no cerró ninguna orden con su tela: no hay con qué estimar. Anota la tela de esta orden.'
      using hint = 'costo_estimado_sin_historia';
  end if;
  -- La cifra que vio quien guarda (decisión 45, como la 44): si cerró otra orden en el medio, no guarda y dice la nueva.
  if p_costo_visto is distinct from v_e.costo then
    -- «S/» y la cifra van unidos por un espacio que no se parte (chr(160)), como `soles()` en la web: en el teléfono la cifra no queda sola.
    raise exception 'El costo estimado cambió a % mientras mirabas. Revísalo y vuelve a guardar.', 'S/' || chr(160) || v_e.costo::text
      using hint = 'costo_estimado_cambio', detail = jsonb_build_object('costo', v_e.costo, 'base', v_e.base)::text;
  end if;

  v_buenas := (select coalesce(sum((l ->> 'cantidad')::integer), 0) from jsonb_array_elements(coalesce(p_buenas, '[]'::jsonb)) l);
  if v_buenas <= 0 then
    raise exception 'No salió ninguna prenda buena — si la corrida se perdió, anula la orden en vez de cerrarla';
  end if;

  -- La fila va ANTES del cierre: con ella viva, el candado de la tela deja pasar la orden y el cierre toma el estimado como su costo.
  insert into retail.produccion_costo_estimado (produccion_id, costo_por_prenda, base, ordenes, prendas, buenas, estimado_por)
    values (v_o.id, v_e.costo, v_e.base, v_e.ordenes, v_e.prendas, v_buenas, v_actor)
    returning id into v_id;
  perform retail.cerrar_produccion_con_motivo(v_o.id, p_buenas, null, null, null, coalesce(p_confirma_costo_atipico, false), p_motivo);
  if (select p.cantidad_buenas from retail.producciones p where p.id = v_o.id) is distinct from v_buenas then
    raise exception 'Las buenas que entraron no son las que se estimaron: no se guardó nada' using hint = 'costo_estimado_buenas';
  end if;

  begin
    perform retail.fn_actividad_anotar(
      'produccion', 'produccion_costo_estimado',
      'guardó la ' || retail.fn_produccion_numero_texto(v_o.numero) || ' con costo estimado: S/' || chr(160) || v_e.costo::text
        || ' por prenda (' || case v_e.base when 'modelo' then 'de este modelo' when 'categoria' then 'de su categoría' else 'de todo el Taller' end || ')',
      v_actor, retail.fn_actividad_terminal_ahora(), v_o.ubicacion_id, v_o.ubicacion_id,
      'produccion', v_o.id::text, now(),
      jsonb_build_object('produccion_id', v_o.id, 'numero', v_o.numero, 'costo_estimado_id', v_id, 'costo', v_e.costo, 'base', v_e.base),
      'vivo');
  exception when others then
    raise warning 'actividad: no se anotó el costo estimado de la orden % (%)', v_o.numero, sqlerrm;
  end;

  return jsonb_build_object('id', v_id, 'costo', v_e.costo, 'base', v_e.base, 'buenas', v_buenas);
end;
$$;
revoke all on function retail.cerrar_produccion_con_costo_estimado(uuid, jsonb, numeric, boolean, text) from public, anon;
grant execute on function retail.cerrar_produccion_con_costo_estimado(uuid, jsonb, numeric, boolean, text) to authenticated;
comment on function retail.cerrar_produccion_con_costo_estimado(uuid, jsonb, numeric, boolean, text) is
  'ADR-0734 (5a): cierra una orden sin tela anotada al costo estimado (fn_costo_estimado_produccion) y la deja «costo por completar». Frena si el estimado cambió desde que se mostró (costo_estimado_cambio).';

-- ---------- 5. Lo que ya existía ----------
create or replace function pg_temp.reemplazar_20261208001000(p_firma text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $f$
declare
  v_def text;
  v_n integer;
begin
  v_def := pg_get_functiondef(p_firma::regprocedure);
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

-- El candado de la tela (ADR-0570) deja pasar la orden que tiene su estimado vivo.
select pg_temp.reemplazar_20261208001000(
  'retail.fn_produccion_exigir_tela(uuid)',
  $v$  if cardinality(v_faltan) = 0 or exists (select 1 from retail.produccion_cambios c where c.produccion_id = p_produccion_id and c.accion = 'sin_tela') then$v$,
  $v$  -- 20261208001000 (ADR-0734, decisión 45): también pasa la orden que entra con su costo estimado (`cerrar_produccion_con_costo_estimado`).
  if cardinality(v_faltan) = 0 or exists (select 1 from retail.produccion_cambios c where c.produccion_id = p_produccion_id and c.accion = 'sin_tela')
     or exists (select 1 from retail.produccion_costo_estimado e where e.produccion_id = p_produccion_id and e.revertido_en is null and e.completado_en is null) then$v$
);

-- El cierre toma el estimado como costo por prenda, antes de la regla del costo atípico (que lo mide igual que a cualquier costo).
select pg_temp.reemplazar_20261208001000(
  'retail.cerrar_produccion(uuid,jsonb,numeric,numeric,numeric,boolean)',
  $v$  -- COSTO ATÍPICO. Antes de escribir un solo movimiento o costo: si el costo por prenda no pasa la regla para alguna de$v$,
  $v$  -- 20261208001000 (ADR-0734, decisión 45): la orden que entra con su costo estimado entra a ese costo, no al de sin tela.
  v_costo := coalesce((select e.costo_por_prenda from retail.produccion_costo_estimado e
                        where e.produccion_id = p_produccion_id and e.revertido_en is null and e.completado_en is null), v_costo);

  -- COSTO ATÍPICO. Antes de escribir un solo movimiento o costo: si el costo por prenda no pasa la regla para alguna de$v$
);

-- Revertir una orden estimada marca su estimado revertido: la orden vuelve a pedir su tela (decisión 48).
select pg_temp.reemplazar_20261208001000(
  'retail.revertir_produccion(uuid)',
  $v$  update produccion_lineas set cantidad_buenas = null where produccion_id = p_produccion_id;$v$,
  $v$  -- 20261208001000 (ADR-0734, decisión 48): el estimado de esta orden queda revertido; al volver a guardarla, pide su tela o un estimado nuevo.
  update retail.produccion_costo_estimado e set revertido_en = clock_timestamp(), revertido_por = v_persona
   where e.produccion_id = p_produccion_id and e.revertido_en is null;

  update produccion_lineas set cantidad_buenas = null where produccion_id = p_produccion_id;$v$
);

reset lock_timeout;
