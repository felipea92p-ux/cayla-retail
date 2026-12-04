-- ============================================================================
-- 20261204205000_deshacer_una_tanda_devuelve_el_costo.sql — CAYLA V2 · ADR-0735
-- PASO 1 de 2 (refactor, no cambia lo que hace nadie): la regla de «devolver el costo de una entrada» pasa a UNA sola puerta
--
-- EL PROBLEMA PRIMERO. Devolver el costo que movió una entrada tiene reglas: se devuelve solo si esa entrada es lo último que lo movió,
-- solo si el costo sigue siendo el que ella dejó, y se anota como una fila `reversion` en el libro del costo (ADR-0614). Hoy esas reglas
-- viven dentro de `fn_revertir_costo_del_cierre`, escritas para el cierre de una orden del Taller. Deshacer una tanda de «Llevar al
-- stock» necesita las mismas reglas y no puede pedírselas a una función que busca «el cierre de esta orden».
--
-- QUÉ CAMBIA (nada de lo que se ve)
--   · `fn_revertir_costo_de_entrada` (nueva): recibe la ENTRADA que se quiere devolver (el movimiento que mueve el costo en el libro) y
--     la salida que la sigue. Decide y devuelve una palabra: `revertido`, `sin_fila`, `mezclado` o `desalineado`. No habla con nadie:
--     quien la llama pone las palabras.
--   · `fn_revertir_costo_del_cierre` (existente): conserva firma, permisos, pistas (`revertir_costo_mezclado`, `revertir_costo_desalineado`)
--     y frases, letra por letra. Solo cambia por dentro: busca el cierre de su orden y le pregunta a la puerta nueva.
--
-- CONTRATO (Liskov)
--   fn_revertir_costo_de_entrada(variante, cantidad, movimiento de la entrada, movimiento de la salida) → text
--   PROMETE: si esa entrada movió el costo, es lo último que lo movió y el costo sigue siendo el que dejó, escribe una fila `reversion`
--            que apunta a la entrada, deja `variantes.costo` como estaba antes de ella y devuelve `revertido`. Si nunca movió el costo
--            (entró sin costo) o ya se devolvió: no escribe nada y devuelve `sin_fila`. Si después entró otra compra u otro cierre:
--            `mezclado`; si algo movió el costo por fuera: `desalineado`. En esos dos no escribe nada.
--   ASUME:   que la llama quien va a sacar del stock esa misma entrada, ANTES de aplicar la salida (el stock todavía la incluye), con el
--            movimiento de salida ya escrito (la fila de reversión lo nombra), y que quien la llama ABORTA con `mezclado` o `desalineado`.
--   NO HACE: no decide si rechazar ni cómo decirlo; no devuelve nada que no esté en el libro.
--
-- PRODUCCIÓN. Solo funciones: sin tablas, políticas ni `drop trigger` (ADR-0195 no aplica). Una sola parte, re-ejecutable.
--
-- VERIFICACIÓN (solo lectura):
--   select to_regprocedure('retail.fn_revertir_costo_de_entrada(uuid,integer,uuid,uuid)') is not null,
--          position('fn_revertir_costo_de_entrada' in pg_get_functiondef('retail.fn_revertir_costo_del_cierre(uuid,integer,uuid,uuid)'::regprocedure)) > 0;  → t | t
-- CÓMO SE DESHACE: volver a pegar `fn_revertir_costo_del_cierre` de 20261105213000 y `drop function retail.fn_revertir_costo_de_entrada(uuid, integer, uuid, uuid)`.
-- ============================================================================

set lock_timeout = '3s';

create or replace function retail.fn_revertir_costo_de_entrada(p_variante_id uuid, p_cantidad integer, p_entrada_movimiento_id uuid, p_movimiento_id uuid)
returns text
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_entrada retail.costo_historial%rowtype;
  v_costo numeric;
  v_stock integer;
begin
  -- El mismo candado de `fn_recalcular_costo_variante`: una compra o un cierre de esta prenda se turna con esta reversión.
  select v.costo into v_costo from retail.variantes v where v.id = p_variante_id for no key update;

  select ch.* into v_entrada
    from retail.costo_historial ch
   where ch.variante_id = p_variante_id
     and ch.movimiento_id = p_entrada_movimiento_id
     and ch.origen <> 'reversion'
     and not exists (select 1 from retail.costo_historial r where r.revierte_movimiento_id = ch.movimiento_id);
  if not found then
    return 'sin_fila'; -- Esa entrada no movió el costo (entró sin costo) o ya se devolvió: no hay nada que devolver.
  end if;

  -- Lo que entró después de esa entrada y nadie deshizo. Un par entrada + reversión (la entrada ya devuelta y su reversión) no cuenta.
  if exists (
    select 1 from retail.costo_historial d
     where d.variante_id = p_variante_id
       and d.orden > v_entrada.orden
       and d.origen <> 'reversion'
       and not exists (select 1 from retail.costo_historial r where r.revierte_movimiento_id = d.movimiento_id)
  ) then
    return 'mezclado';
  end if;

  if v_costo is distinct from v_entrada.costo_resultante then
    return 'desalineado';
  end if;

  v_stock := (select coalesce(sum(s.cantidad), 0)::integer from retail.stock s where s.variante_id = p_variante_id);

  insert into retail.costo_historial (
    variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, usuario_id, revierte_movimiento_id
  ) values (
    p_variante_id, v_stock, v_costo, p_cantidad, v_entrada.costo_unitario_nuevo, v_entrada.costo_anterior, 'reversion', p_movimiento_id,
    retail.fn_actor_persona_id(true), v_entrada.movimiento_id
  );

  update retail.variantes set costo = v_entrada.costo_anterior where id = p_variante_id;
  return 'revertido';
end;
$$;

revoke all on function retail.fn_revertir_costo_de_entrada(uuid, integer, uuid, uuid) from public, anon, authenticated;

create or replace function retail.fn_revertir_costo_del_cierre(p_variante_id uuid, p_cantidad integer, p_produccion_id uuid, p_movimiento_id uuid)
returns void
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_entrada uuid;
  v_codigo text;
begin
  -- El candado primero, como antes: lo que se busca ya incluye lo que acaba de entrar a esta prenda.
  select coalesce(v.codigo, v.sku, 'esta prenda') into v_codigo from retail.variantes v where v.id = p_variante_id for no key update;

  select ch.movimiento_id into v_entrada
    from retail.costo_historial ch
    join retail.movimientos m on m.id = ch.movimiento_id
   where ch.variante_id = p_variante_id
     and ch.origen = 'produccion'
     and m.produccion_id = p_produccion_id
     and not exists (select 1 from retail.costo_historial r where r.revierte_movimiento_id = ch.movimiento_id)
   order by ch.orden desc
   limit 1;
  if v_entrada is null then
    return; -- Ese cierre no movió el costo: no hay nada que devolver.
  end if;

  case retail.fn_revertir_costo_de_entrada(p_variante_id, p_cantidad, v_entrada, p_movimiento_id)
    when 'mezclado' then
      raise exception 'Después de este cierre entró otra compra o se cerró otra orden de %, y su costo ya está mezclado. Si fue otra orden, revierte esa primero.', v_codigo
        using hint = 'revertir_costo_mezclado';
    when 'desalineado' then
      raise exception 'El costo de % no es el que dejó este cierre: no se revierte para no pisarlo. Avisa al líder.', v_codigo
        using hint = 'revertir_costo_desalineado';
    else
      null; -- `revertido`; `sin_fila` no pasa: la fila se acaba de encontrar.
  end case;
end;
$$;

revoke all on function retail.fn_revertir_costo_del_cierre(uuid, integer, uuid, uuid) from public, anon, authenticated;

reset lock_timeout;
