-- ============================================================================
-- 20261204205000_deshacer_una_tanda_devuelve_el_costo.sql — CAYLA V2 · ADR-0735
-- Deshacer una tanda de «Llevar al stock» devuelve el costo POR EL LIBRO, como deshacer el cierre de una orden del Taller
--
-- EL PROBLEMA PRIMERO. ADR-0067 promete que todo lo que mueve `variantes.costo` deja su fila en `costo_historial`: el costo de la prenda es la
-- caché de la última fila del libro, como `stock` lo es de `movimientos`. Una tanda de «Llevar al stock» con costo lo cumple (su fila nace en
-- `fn_recalcular_costo_variante`). Deshacerla no: `corregir_salida` devolvía el número con un `update` propio y sin fila. El costo volvía a lo de
-- antes y el libro seguía diciendo el promedio CON la tanda, así que `variantes.costo` y el libro contaban cosas distintas: «corregir la última
-- compra» y la pestaña «Costo» leían un promedio que ya no existía, y el Balance valuaba la salida de la corrección a un costo que no era el de
-- la prenda que salió. (Hallazgo de la auditoría del 2026-12-04, PR #2097: de los 8 caminos que escriben el costo, este era el único sin rastro.)
--
-- QUÉ CAMBIA
--   · `fn_revertir_costo_de_entrada` (nueva): la regla de «devolver el costo de una entrada» en UN solo lugar. Recibe la ENTRADA que se quiere
--     devolver (el movimiento que mueve el costo en el libro) y la salida que la sigue; decide y devuelve una palabra: `revertido`, `sin_fila`,
--     `mezclado` o `desalineado`. No habla con nadie: quien la llama pone las palabras.
--   · `fn_revertir_costo_del_cierre` (existente): conserva firma, permisos, pistas (`revertir_costo_mezclado`, `revertir_costo_desalineado`) y
--     frases, letra por letra. Solo cambia por dentro: busca el cierre de su orden y le pregunta a la puerta nueva.
--   · `fn_devolver_costo_de_tanda` (nueva): lo mismo para una tanda: busca la entrada de esa talla entre lo que la tanda recibió, le pregunta a la
--     puerta y, si se rechaza, lo dice con palabras de la tanda (las mismas dos pistas).
--   · `corregir_salida` (parche anclado): llama a la puerta de las tandas ANTES de sacar las prendas, en lugar de su `update` propio. Si el costo
--     ya se mezcló con otra compra o tanda, se rechaza y no queda nada escrito: quien deshace corrige primero la de arriba o usa «Ajustar stock».
--
-- CONTRATO (Liskov)
--   fn_revertir_costo_de_entrada(variante, cantidad, movimiento de la entrada, movimiento de la salida) → text
--   PROMETE: si esa entrada movió el costo, es lo último que lo movió y el costo sigue siendo el que dejó, escribe una fila `reversion` que
--            apunta a la entrada, deja `variantes.costo` como estaba antes de ella y devuelve `revertido`. Si nunca movió el costo (entró sin
--            costo) o ya se devolvió: no escribe nada y devuelve `sin_fila`. Si después entró otra compra u otro cierre: `mezclado`; si algo
--            movió el costo por fuera: `desalineado`. En esos dos no escribe nada.
--   ASUME:   que la llama quien va a sacar del stock esa misma entrada, ANTES de aplicar la salida (el stock todavía la incluye), con el
--            movimiento de salida ya escrito (la fila de reversión lo nombra), y que quien la llama ABORTA con `mezclado` o `desalineado`.
--   NO HACE: no decide si rechazar ni cómo decirlo; no devuelve nada que no esté en el libro.
--
--   fn_devolver_costo_de_tanda(tanda, variante, cantidad, movimiento de la salida) → void
--   PROMETE: si la tanda movió el costo de esa talla, lo devuelve por el libro, o aborta con `revertir_costo_mezclado` o
--            `revertir_costo_desalineado` sin escribir nada. Si la tanda no movió el costo (entró sin costo: llega con la factura), no hace nada.
--   ASUME:   que la llama `corregir_salida` dentro de su transacción, con la tanda y las variantes ya bloqueadas, con la salida escrita y
--            ANTES de aplicarla. Una tanda deshacible nunca está unida a una factura ni trae dañadas: tiene UNA fila recibida por talla.
--   NO HACE: no saca las prendas ni toca `despacho_salidas` ni `despacho_recibidos`.
--
-- PRODUCCIÓN. Solo funciones: sin tablas, políticas ni `drop trigger` (ADR-0195 no aplica). UNA parte, re-ejecutable: se pega entera. El parche
-- de `corregir_salida` lee su definición VIVA: si ya está aplicado lo salta; si el ancla no está o aparece más de una vez, aborta con el motivo
-- y no cambia nada (todo va en una transacción).
-- NO REPARA EL PASADO: una tanda que ya se deshizo antes de este pegado no tiene su fila de reversión, y una fila retroactiva caería después de
-- las que vinieron luego (el libro ordena por una identidad). Esas prendas se miden y se deciden aparte (ADR-0735, «El pasado»).
--
-- VERIFICACIÓN (solo lectura, tras pegar):
--   select to_regprocedure('retail.fn_devolver_costo_de_tanda(uuid,uuid,integer,uuid)') is not null as puerta_de_la_tanda,
--          position('fn_devolver_costo_de_tanda' in pg_get_functiondef('retail.corregir_salida(uuid,text,uuid)'::regprocedure)) > 0 as corregir_la_llama,
--          position('set costo' in pg_get_functiondef('retail.corregir_salida(uuid,text,uuid)'::regprocedure)) = 0 as sin_update_propio;   → t | t | t
--
-- CÓMO SE DESHACE: el bloque comentado al final de este archivo vuelve a poner el `update` de antes en `corregir_salida` con el mismo ayudante
-- (sin pisar parches ajenos); después se pueden borrar `fn_devolver_costo_de_tanda` y `fn_revertir_costo_de_entrada`. Las filas de reversión que ya
-- se escribieron se quedan: el libro es append-only y cada una cuadra con su costo.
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
comment on function retail.fn_revertir_costo_de_entrada(uuid, integer, uuid, uuid) is
  'ADR-0735: la regla de devolver el costo de una entrada, en un solo lugar. Devuelve revertido, sin_fila, mezclado o desalineado; no habla con nadie. La llaman el cierre de una orden y una tanda.';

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

create or replace function retail.fn_devolver_costo_de_tanda(p_salida_id uuid, p_variante_id uuid, p_cantidad integer, p_movimiento_id uuid)
returns void
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_recibidos uuid[];
  v_entrada uuid;
  v_codigo text;
begin
  -- El candado primero, como en el cierre: lo que se busca ya incluye lo que acaba de entrar a esta prenda.
  select coalesce(v.codigo, v.sku, 'esta prenda') into v_codigo from retail.variantes v where v.id = p_variante_id for no key update;
  v_recibidos := (select s.recibidos from retail.despacho_salidas s where s.id = p_salida_id);

  -- La entrada de esta talla que movió el costo en el libro y nadie ha devuelto. Una tanda que entró sin costo (llega con la factura) no
  -- tiene fila: no hay nada que devolver. La entrada del libro es el movimiento de la fila recibida: UNA por talla en una tanda deshacible.
  select ch.movimiento_id into v_entrada
    from retail.costo_historial ch
    join retail.despacho_recibidos r on r.movimiento_id = ch.movimiento_id and r.variante_id = ch.variante_id
   where ch.variante_id = p_variante_id
     and r.id = any (v_recibidos)
     and not exists (select 1 from retail.costo_historial x where x.revierte_movimiento_id = ch.movimiento_id)
   order by ch.orden desc
   limit 1;
  if v_entrada is null then
    return;
  end if;

  case retail.fn_revertir_costo_de_entrada(p_variante_id, p_cantidad, v_entrada, p_movimiento_id)
    when 'mezclado' then
      raise exception 'Después de esta tanda entró otra compra o se llevó otra tanda de %, y el costo de esa prenda ya se mezcló. Si fue otra tanda, corrige esa primero; si no, saca las prendas con «Ajustar stock».', v_codigo
        using hint = 'revertir_costo_mezclado';
    when 'desalineado' then
      raise exception 'El costo de % no es el que dejó esta tanda: no se devuelve para no pisarlo. Avisa al líder.', v_codigo
        using hint = 'revertir_costo_desalineado';
    else
      null; -- `revertido`; `sin_fila` no pasa: la fila se acaba de encontrar.
  end case;
end;
$$;

revoke all on function retail.fn_devolver_costo_de_tanda(uuid, uuid, integer, uuid) from public, anon, authenticated;
comment on function retail.fn_devolver_costo_de_tanda(uuid, uuid, integer, uuid) is
  'ADR-0735: al deshacer una tanda de Llevar al stock, devuelve el costo de una talla por el libro (fila reversion) o aborta si ya se mezcló. La llama corregir_salida antes de sacar las prendas.';

-- Ayudante de una sola migración (vive solo en esta sesión): reemplaza un texto de una función VIVA, sin pisar otros parches.
create or replace function pg_temp.reemplazar_anclado(p_firma text, p_viejo text, p_nuevo text)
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

-- Deshacer una tanda: el costo vuelve por el libro, antes de sacar las prendas (la fila de reversión cuenta el stock que todavía las incluye).
select pg_temp.reemplazar_anclado(
  'retail.corregir_salida(uuid,text,uuid)',
  $v$    perform retail.fn_aplicar_movimiento(v_mov);
    -- El costo vuelve a lo que era, si nadie lo cambió después.
    update retail.variantes vr set costo = (v_l ->> 'costo_antes')::numeric
     where vr.id = (v_l ->> 'variante_id')::uuid
       and vr.costo is not distinct from (v_l ->> 'costo_despues')::numeric
       and vr.costo is distinct from (v_l ->> 'costo_antes')::numeric;
$v$,
  $n$    -- El costo vuelve a lo que era POR EL LIBRO, antes de sacar las prendas (ADR-0735): si ya se mezcló con otra compra o tanda, se rechaza.
    perform retail.fn_devolver_costo_de_tanda(p_salida_id, (v_l ->> 'variante_id')::uuid, (v_l ->> 'cantidad')::integer, v_mov);
    perform retail.fn_aplicar_movimiento(v_mov);
$n$
);

reset lock_timeout;

-- ============================================================================
-- CÓMO SE DESHACE (no se ejecuta con el pegado). Para volver atrás se copia el bloque de abajo QUITANDO el «-- » con que empieza cada línea (los
-- espacios que sigan se quedan: el ancla los necesita tal cual) y se pega. Con eso `corregir_salida` vuelve a tener su `update` de antes; lo demás
-- puede quedarse (una función que nadie llama no hace nada). Y, para dejar todo como estaba, sin apuro y en este orden: pegar de nuevo
-- `20261105213000_revertir_cierre_restaura_el_costo.sql` (vuelve el cuerpo de antes de `fn_revertir_costo_del_cierre`) y borrar las dos funciones nuevas.
--
-- set lock_timeout = '3s';
-- create or replace function pg_temp.reemplazar_anclado(p_firma text, p_viejo text, p_nuevo text)
-- returns void
-- language plpgsql
-- as $f$
-- declare
--   v_def text;
--   v_n integer;
-- begin
--   v_def := pg_get_functiondef(p_firma::regprocedure);
--   if position(p_nuevo in v_def) > 0 then
--     return;
--   end if;
--   v_n := (length(v_def) - length(replace(v_def, p_viejo, ''))) / length(p_viejo);
--   if v_n <> 1 then
--     raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaba 1). Regenera el reemplazo desde su definición real.',
--       p_firma, v_n;
--   end if;
--   execute replace(v_def, p_viejo, p_nuevo);
-- end;
-- $f$;
-- select pg_temp.reemplazar_anclado(
--   'retail.corregir_salida(uuid,text,uuid)',
--   $v$    -- El costo vuelve a lo que era POR EL LIBRO, antes de sacar las prendas (ADR-0735): si ya se mezcló con otra compra o tanda, se rechaza.
--     perform retail.fn_devolver_costo_de_tanda(p_salida_id, (v_l ->> 'variante_id')::uuid, (v_l ->> 'cantidad')::integer, v_mov);
--     perform retail.fn_aplicar_movimiento(v_mov);
-- $v$,
--   $n$    perform retail.fn_aplicar_movimiento(v_mov);
--     -- El costo vuelve a lo que era, si nadie lo cambió después.
--     update retail.variantes vr set costo = (v_l ->> 'costo_antes')::numeric
--      where vr.id = (v_l ->> 'variante_id')::uuid
--        and vr.costo is not distinct from (v_l ->> 'costo_despues')::numeric
--        and vr.costo is distinct from (v_l ->> 'costo_antes')::numeric;
-- $n$
-- );
-- reset lock_timeout;
--
-- Último paso, ya sin quien las llame (NO antes de volver a pegar 20261105213000: hasta entonces `fn_revertir_costo_del_cierre` usa la segunda y
-- el «Deshacer» de un cierre del Taller se caería). Estas dos líneas se copian aparte, igual, sin el «-- »:
-- drop function retail.fn_devolver_costo_de_tanda(uuid, uuid, integer, uuid);
-- drop function retail.fn_revertir_costo_de_entrada(uuid, integer, uuid, uuid);
-- ============================================================================
