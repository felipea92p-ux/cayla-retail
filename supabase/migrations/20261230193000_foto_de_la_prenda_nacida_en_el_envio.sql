-- ============================================================================
-- 20261230193000 — La foto de una prenda creada antes de contarla también se guarda (ADR-0781)
--
-- EL PROBLEMA. En la mesa de Recibir la prenda nueva se crea primero y se cuenta después. Su foto se guarda al crearla, y `anotar_fotos_al_recibir`
-- la acepta solo si el envío ya tiene contada alguna prenda de esa categoría. Con la primera blusa de una caja de faldas responde «Esa prenda no
-- es de este envío», y la prenda nace sin la foto que la persona acaba de tomar.
--
-- QUÉ CAMBIA. Una sola condición de `retail.anotar_fotos_al_recibir`: la prenda es del envío si su categoría está en él, como hoy, o si nació en él.
-- Eso ya lo anota `preparar_prenda_al_recibir`, en la misma transacción que la crea (`variantes_nacidas_al_recibir`, ADR-0393).
--
-- QUÉ NO CAMBIA. El módulo, el responsable, la sede, el envío abierto, de 1 a 20 fotos, que el archivo exista y que el color exista. Una prenda de otra
-- categoría que nació en otro envío, o en el catálogo, se sigue rechazando.
--
-- LA WEB VA PRIMERO O DESPUÉS: sin esto, la prenda se crea igual y un aviso dice que su foto no subió.
-- CÓMO VERIFICAR. pnpm pruebas:fotos-al-recibir (casos T5 y R4)
-- CÓMO SE PEGA. Entera. Se puede pegar dos veces: si ya está, no hace nada; si la función cambió desde el 2026-12-30 (producción y repo, idénticas
-- por su md5), aborta sin tocar nada. No toca tablas ni políticas.
-- ============================================================================
set lock_timeout = '3s';
set search_path = retail, public, extensions;

do $migracion$
declare
  v_def text := pg_get_functiondef('retail.anotar_fotos_al_recibir(uuid,uuid,jsonb)'::regprocedure);
  v_viejo constant text := $v$     and not exists (select 1 from retail.despacho_conteos k where k.despacho_id = p_despacho_id and k.categoria_id = v_categoria) then$v$;
  v_nuevo constant text := $v$     and not exists (select 1 from retail.despacho_conteos k where k.despacho_id = p_despacho_id and k.categoria_id = v_categoria)
     -- ADR-0781: o nació en este envío y todavía no se contó.
     and not exists (select 1 from retail.variantes_nacidas_al_recibir n join retail.variantes v on v.id = n.variante_id
                      where n.despacho_id = p_despacho_id and v.producto_id = p_producto_id) then$v$;
begin
  if position(v_nuevo in v_def) > 0 then
    return;
  end if;
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) <> length(v_viejo) then
    raise exception 'anotar_fotos_al_recibir cambió desde que se escribió esta migración: rehace el reemplazo desde su definición viva.';
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end;
$migracion$;

reset search_path;
reset lock_timeout;
