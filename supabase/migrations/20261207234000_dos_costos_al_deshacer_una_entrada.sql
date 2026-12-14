-- ============================================================================
-- 20261207234000_dos_costos_al_deshacer_una_entrada.sql — CAYLA V2 (ADR-0734, integración con ADR-0735)
-- Deshacer una entrada (el cierre de una orden o una tanda de «Llevar al stock») devuelve el costo de la sede donde entró
--
-- EL PROBLEMA PRIMERO. Dos ramas cambiaron a la vez cómo se devuelve un costo:
--   · ADR-0734 (3a, `20261204202000`) separó dos costos: lo que está en el Taller vale lo que le costaron sus órdenes (`costo_taller_historial`)
--     y lo que está en una tienda, su costo de tienda (`variantes.costo`). Reescribió `fn_revertir_costo_del_cierre` para devolver el del Taller.
--   · ADR-0735 (`20261204205000`, ya en producción) movió la regla de «devolver el costo de una entrada» a una sola puerta,
--     `fn_revertir_costo_de_entrada`, que usan el cierre y deshacer una tanda, y dejó `fn_revertir_costo_del_cierre` como su delegado.
--   Juntas no cuadran. En producción la 3a se pega DESPUÉS de ADR-0735 y pisaría el delegado con su versión, que escribe el costo por su cuenta (el
--   candado `costo-solo-por-sus-puertas` la rechaza). En local y en el CI, que siguen el orden de los nombres, ADR-0735 corre después de la 3a y
--   deja la puerta con un solo costo: deshacer un cierre devolvería el costo de tienda y el del Taller quedaría con el de la orden deshecha.
--
-- QUÉ CAMBIA. La regla de los dos costos pasa a la puerta de ADR-0735, y la 3a deja de reescribir el cierre:
--   · `fn_revertir_costo_de_entrada` (reescrita): mismas cuatro respuestas (`revertido`, `sin_fila`, `mezclado`, `desalineado`) y mismo contrato,
--     con tres caminos según dónde entró la prenda:
--       1. La entrada tiene su fila en `costo_taller_historial` (entró a un Taller con los dos costos): vuelve el costo de ESE Taller, mirando
--          solo lo que entró después a ese Taller. El de tienda sigue la regla de la entrada: si fuera de los talleres no queda ninguna prenda,
--          sigue al del Taller; si no, se queda.
--       2. Entró a una tienda: vuelve el costo de tienda, como hasta hoy. El stock previo de su fila es el de fuera de los talleres, el que vale a
--          ese costo (así el balance solo ve el redondeo). Un Taller con esa prenda y sin costo propio lo abre `trg_costo_taller_se_separa`
--          con el costo de antes: lo que pasa en una tienda no mueve lo que vale el Taller.
--       3. Entró a un Taller ANTES de los dos costos (no tiene fila del Taller): entonces el costo era uno solo y vuelve para todos, como lo hacía
--          la 3a con un cierre de antes: cada Taller con stock o con costo propio se abre en el de antes de la entrada.
--   · `fn_revertir_costo_del_cierre`: el delegado de ADR-0735, con su firma, sus permisos y sus pistas. Solo cambia su frase de «mezclado»: con
--     dos costos, un traslado que cruza también mezcla el costo (una falla que una tienda devuelve al Taller, por ejemplo).
--   · `fn_devolver_costo_de_tanda` no cambia: le pregunta a la misma puerta, así que deshacer una tanda que entró al Taller ya devuelve el costo
--     del Taller.
--
-- CONTRATO (Liskov), el mismo de ADR-0735:
--   fn_revertir_costo_de_entrada(variante, cantidad, movimiento de la entrada, movimiento de la salida) → text
--   PROMETE: si esa entrada movió el costo de la sede donde entró, es lo último que lo movió allí y ese costo sigue siendo el que dejó, escribe su
--            fila `reversion` (en el libro del Taller y en `costo_historial`, o solo en `costo_historial`), deja el costo de esa sede como estaba
--            antes de ella y devuelve `revertido`. Si nunca movió el costo o ya se devolvió: `sin_fila`. Si después entró otra cosa a esa sede:
--            `mezclado`; si algo movió ese costo por fuera: `desalineado`. En esos tres no escribe nada.
--   ASUME:   que la llama quien va a sacar del stock esa misma entrada, ANTES de aplicar la salida, con el movimiento de salida ya escrito, y
--            que quien la llama ABORTA con `mezclado` o `desalineado`.
--   NO HACE: no decide si rechazar ni cómo decirlo.
--
-- LOS CANDADOS. El de siempre: `variantes … for no key update` (ADR-0188), el mismo de `fn_recalcular_costo_variante`, que protege el costo de
-- tienda y el de cada Taller de la prenda. Una compra, un cierre o un traslado de la misma prenda se turnan con esta reversión.
--
-- PRODUCCIÓN. Sin pegar. Va DESPUÉS de `20261204205000` (ADR-0735, ya pegada) y de `20261204202000` (la 3a): usa `costo_taller_historial`,
-- `fn_costo_taller` y `fn_taller_de_la_sede`. Se puede pegar enseguida de la 3a, en la misma ventana: entre las dos, deshacer un cierre devolvería
-- un solo costo. UNA parte, re-ejecutable: solo funciones, sin tablas, políticas ni `drop trigger` (ADR-0195 no aplica). La web no cambia.
--
-- VERIFICACIÓN (solo lectura, tras pegar):
--   select position('costo_taller_historial' in pg_get_functiondef('retail.fn_revertir_costo_de_entrada(uuid,integer,uuid,uuid)'::regprocedure)) > 0 as dos_costos,
--          position('fn_revertir_costo_de_entrada' in pg_get_functiondef('retail.fn_revertir_costo_del_cierre(uuid,integer,uuid,uuid)'::regprocedure)) > 0 as delega,
--          position('set costo' in pg_get_functiondef('retail.fn_revertir_costo_del_cierre(uuid,integer,uuid,uuid)'::regprocedure)) = 0 as sin_update_propio;   → t | t | t
--
-- CÓMO SE DESHACE: volver a pegar `20261204205000_deshacer_una_tanda_devuelve_el_costo.sql` entera (vuelven las dos funciones con un solo costo;
-- su parche de `corregir_salida` se salta solo porque ya está). Las filas de reversión que ya se escribieron se quedan: el libro solo agrega filas.
-- ============================================================================

set lock_timeout = '3s';

create or replace function retail.fn_revertir_costo_de_entrada(p_variante_id uuid, p_cantidad integer, p_entrada_movimiento_id uuid, p_movimiento_id uuid)
returns text
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_entrada      retail.costo_historial%rowtype;
  v_fila_taller  retail.costo_taller_historial%rowtype;
  v_costo        numeric;
  v_costo_taller numeric;
  v_stock        integer;
  v_stock_fuera  integer;
  v_tienda_queda numeric;
  v_persona      uuid;
begin
  -- El mismo candado de `fn_recalcular_costo_variante`: una compra, un cierre o un traslado de esta prenda se turna con esta reversión.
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

  -- Quién devuelve: una sola vez por operación (las filas que se escriben firman igual).
  v_persona := retail.fn_actor_persona_id(true);
  select h.* into v_fila_taller
    from retail.costo_taller_historial h
   where h.variante_id = p_variante_id and h.movimiento_id = v_entrada.movimiento_id;

  if found then
    -- 1. Entró a un Taller con los dos costos: vuelve el costo de ESE Taller. Lo que entró después a otra sede no lo mezcla.
    if exists (
      select 1 from retail.costo_taller_historial d
       where d.variante_id = p_variante_id
         and d.ubicacion_id = v_fila_taller.ubicacion_id
         and d.orden > v_fila_taller.orden
         and d.origen not in ('reversion', 'apertura')
         and not exists (select 1 from retail.costo_taller_historial r where r.revierte_movimiento_id = d.movimiento_id)
    ) then
      return 'mezclado';
    end if;
    v_costo_taller := retail.fn_costo_taller(p_variante_id, v_fila_taller.ubicacion_id);
    if v_costo_taller is distinct from v_fila_taller.costo_resultante then
      return 'desalineado';
    end if;
    v_stock := (select coalesce(sum(s.cantidad), 0)::integer from retail.stock s
                 where s.variante_id = p_variante_id and s.ubicacion_id = v_fila_taller.ubicacion_id);
    insert into retail.costo_taller_historial (
      variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id,
      usuario_id, revierte_movimiento_id
    ) values (
      p_variante_id, v_fila_taller.ubicacion_id, v_stock, v_costo_taller, p_cantidad, v_fila_taller.costo_unitario_nuevo,
      v_fila_taller.costo_anterior, 'reversion', p_movimiento_id, v_persona, v_entrada.movimiento_id
    );

    -- El costo de tienda sigue la misma regla de la entrada: si fuera de los talleres no hay ninguna, sigue al del Taller; si no, se queda.
    -- Su fila marca la entrada como devuelta (la leen el precio del Taller, la historia de la prenda y la propia puerta).
    v_stock_fuera := (select coalesce(sum(s.cantidad), 0)::integer from retail.stock s
                       where s.variante_id = p_variante_id and retail.fn_taller_de_la_sede(s.ubicacion_id) is null);
    v_tienda_queda := case when v_stock_fuera = 0 then v_fila_taller.costo_anterior else v_costo end;
    insert into retail.costo_historial (
      variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, usuario_id, revierte_movimiento_id
    ) values (
      p_variante_id, v_stock, v_costo, p_cantidad, v_entrada.costo_unitario_nuevo, v_tienda_queda, 'reversion', p_movimiento_id,
      v_persona, v_entrada.movimiento_id
    );
    update retail.variantes set costo = v_tienda_queda where id = p_variante_id and costo is distinct from v_tienda_queda;
    return 'revertido';
  end if;

  -- Sin fila del Taller, la entrada movió el costo de tienda: lo que entró después y nadie deshizo la mezcla. Un par entrada + reversión no cuenta.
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

  if retail.fn_taller_de_la_sede((select m.ubicacion_id from retail.movimientos m where m.id = v_entrada.movimiento_id)) is null then
    -- 2. Entró a una tienda: vale lo que hay fuera de los talleres, que es lo que este costo valoriza.
    v_stock := (select coalesce(sum(s.cantidad), 0)::integer from retail.stock s
                 where s.variante_id = p_variante_id and retail.fn_taller_de_la_sede(s.ubicacion_id) is null);
    insert into retail.costo_historial (
      variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, usuario_id, revierte_movimiento_id
    ) values (
      p_variante_id, v_stock, v_costo, p_cantidad, v_entrada.costo_unitario_nuevo, v_entrada.costo_anterior, 'reversion', p_movimiento_id,
      v_persona, v_entrada.movimiento_id
    );
  else
    -- 3. Entró a un Taller antes de los dos costos: entonces el costo era uno solo y vuelve para todos, con TODO el stock...
    v_stock := (select coalesce(sum(s.cantidad), 0)::integer from retail.stock s where s.variante_id = p_variante_id);
    insert into retail.costo_historial (
      variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, usuario_id, revierte_movimiento_id
    ) values (
      p_variante_id, v_stock, v_costo, p_cantidad, v_entrada.costo_unitario_nuevo, v_entrada.costo_anterior, 'reversion', p_movimiento_id,
      v_persona, v_entrada.movimiento_id
    );
    -- ...y el costo del Taller vuelve con él. En cada Taller donde la prenda tiene stock (o ya tiene su costo del Taller) el costo se abre de nuevo
    -- en el de antes de la entrada, con una apertura, que no suma ni resta nada al balance (una «reversión» aquí lo contaría dos veces). Va ANTES
    -- de devolver el costo de tienda: si no, `trg_costo_taller_se_separa` congelaría en el Taller el costo de la entrada que se deshace.
    insert into retail.costo_taller_historial (
      variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen
    )
    select p_variante_id, u.id,
           (select coalesce(sum(s.cantidad), 0)::integer from retail.stock s where s.variante_id = p_variante_id and s.ubicacion_id = u.id),
           v_entrada.costo_anterior, 0, v_entrada.costo_anterior, v_entrada.costo_anterior, 'apertura'
      from retail.ubicaciones u
     where u.tipo = 'taller'
       and (exists (select 1 from retail.stock s where s.variante_id = p_variante_id and s.ubicacion_id = u.id and s.cantidad > 0)
            or exists (select 1 from retail.costo_taller_historial h where h.variante_id = p_variante_id and h.ubicacion_id = u.id));
  end if;

  update retail.variantes set costo = v_entrada.costo_anterior where id = p_variante_id;
  return 'revertido';
end;
$$;

revoke all on function retail.fn_revertir_costo_de_entrada(uuid, integer, uuid, uuid) from public, anon, authenticated;
comment on function retail.fn_revertir_costo_de_entrada(uuid, integer, uuid, uuid) is
  'ADR-0735 + ADR-0734: la regla de devolver el costo de una entrada, en un solo lugar y al costo de la sede donde entró: el del Taller si entró a un Taller con los dos costos; el de tienda si entró a una tienda; el único de entonces si entró a un Taller antes de los dos costos. Devuelve revertido, sin_fila, mezclado o desalineado; no habla con nadie. La llaman el cierre de una orden y una tanda.';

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
      raise exception 'Después de este cierre entró otra compra, otra orden o un traslado de %, y su costo ya está mezclado. Si fue otra orden, revierte esa primero.', v_codigo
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
comment on function retail.fn_revertir_costo_del_cierre(uuid, integer, uuid, uuid) is
  'ADR-0735 + ADR-0734: revertir un cierre busca su entrada y le pregunta a fn_revertir_costo_de_entrada, que devuelve el costo del Taller (o el único de entonces, si el cierre es de antes de los dos costos). Conserva firma, permisos y pistas.';

reset lock_timeout;
