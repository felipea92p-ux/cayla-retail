-- ============================================================================
-- 20261230045000 — El precio nuevo de lo que se lleva al stock vale aunque falte repartir lo demás (ADR-0781)
--
-- EL PROBLEMA. Se contaron 12 y ya se sabe la talla y el color de 3. Esas 3 se pueden llevar al stock (`llevar_al_stock_ahora` acepta una parte),
-- pero si además cambian de precio no sale nada: `cambiar_precios_en_recepcion` busca cada combinación en lo repartido, y el reparto se guarda
-- recién cuando suma lo contado. Responde «Esa combinación no está contada en este envío» a quien la tiene en la mano. Lo mismo pasa con lo que
-- queda de una prenda después de llevar una parte: la base suelta su reparto (`variantes` en null).
--
-- QUÉ CAMBIA. Una sola condición de `retail.cambiar_precios_en_recepcion`: la combinación vale si está repartida con más de 0, como hoy, o si esa
-- prenda tiene unidades contadas que nadie ha repartido todavía.
--
-- QUÉ NO CAMBIA. El envío abierto, el módulo, el responsable, la sede, que la combinación sea de ESA prenda y esté activa, el obsequio, el tope, el
-- costo y el todo o nada. No abre una puerta nueva: `cambiar_precio_en_recepcion` ya deja cambiar la prenda entera desde un envío que la contó.
-- Con todo repartido, una combinación que no se contó se sigue rechazando.
--
-- LA WEB VA PRIMERO O DESPUÉS: sin esto, llevar una parte con precio nuevo responde lo de siempre y no sale nada.
-- CÓMO VERIFICAR. pnpm pruebas:recepcion-combinaciones (casos Q8 y M1)
-- CÓMO SE PEGA. Entera. Se puede pegar dos veces: si ya está, no hace nada; si la función cambió desde el 2026-12-29 (producción y repo, idénticas
-- por su md5), aborta sin tocar nada. No toca tablas ni políticas.
-- ============================================================================
set lock_timeout = '3s';
set search_path = retail, public, extensions;

do $migracion$
declare
  v_def text := pg_get_functiondef('retail.cambiar_precios_en_recepcion(uuid,uuid,jsonb,text)'::regprocedure);
  v_viejo constant text := $v$         and lower(vv ->> 'variante_id') = v_id::text and coalesce((vv ->> 'cantidad')::integer, 0) > 0
    ) then$v$;
  v_nuevo constant text := $v$         and lower(vv ->> 'variante_id') = v_id::text and coalesce((vv ->> 'cantidad')::integer, 0) > 0
    ) and not exists (
      -- ADR-0781: lo contado que nadie ha repartido todavía puede ser de cualquiera de sus combinaciones.
      select 1
        from retail.despacho_conteos k, jsonb_array_elements(k.separado -> 'prendas') p
       where k.despacho_id = v_despacho.id and p ->> 'producto_id' = p_producto_id::text
         and jsonb_typeof(p -> 'variantes') is distinct from 'array' and coalesce((p ->> 'cantidad')::integer, 0) > 0
    ) then$v$;
begin
  if position(v_nuevo in v_def) > 0 then
    return;
  end if;
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) <> length(v_viejo) then
    raise exception 'cambiar_precios_en_recepcion cambió desde que se escribió esta migración: rehace el reemplazo desde su definición viva.';
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end;
$migracion$;

reset search_path;
reset lock_timeout;
