-- ============================================================================
-- 20261207224000_recibir_costo_al_crear_la_prenda.sql — CAYLA V2 · ADR-0737
-- Recibir: el costo que se escribe al crear una prenda queda en el envío, no en el aparato. ESPERA EL OK DE FELIPE: toca dinero.
--
-- EL PROBLEMA PRIMERO. Al crear una prenda que llegó (la hoja «Crear la prenda», paso «Precio»), quien recibe escribe su costo junto al precio
-- (Felipe 2026-11-07: «el costo y el precio siempre deben salir juntos»). Ese costo no iba a la base: quedaba anotado en el navegador
-- (`localStorage`, `apps/web/lib/recepcion-cierre-borrador.ts`) hasta «Llevar al stock» o el cierre. Si el envío se seguía en otro aparato, si otra
-- persona lo cerraba o si se limpiaba el navegador, la prenda entraba al stock con el costo de su línea, o sin costo, y nadie lo notaba.
-- Felipe, 2026-12-07: «en el envío, en la base».
--
-- QUÉ CAMBIA
--   `anotar_costo_al_recibir(envío, línea o posición fuera de la guía, prenda, costo)` escribe el costo de ESA prenda en `costos_prendas` del conteo
--   de su línea: la misma llave que ya escriben «Llevar al stock» (`llevar_al_stock_ahora`), «Hacer ahora» y el cierre, y que los tres ya leen. No
--   mueve stock, no cambia lo contado ni su `version` (la que vigila «alguien cambió lo contado» mientras se lleva al stock) y no fija el costo de
--   nada: el costo se fija cuando la prenda entra al stock, con los candados de siempre (el costo dudoso se confirma ahí, ADR-0668).
--   Candados, los mismos de `llevar_al_stock_ahora`: el módulo Recibir, el envío abierto, quién recibe (`fn_actor_persona_id(true)`), la sede
--   (`fn_recepcion_exigir`), la línea del envío, el costo de S/ 0 a S/ 99 999.99 con dos decimales y, en lo de fuera de la guía de un envío sin
--   aviso, `fn_puede_poner_costo_al_recibir()`. Uno más: la prenda existe y es de la categoría de la línea.
--
-- LO QUE NO CAMBIA: contar, llevar al stock y cerrar. Las tres funciones que fijan el costo no se tocan.
--
-- DESCARTÉ
--   · Mandar el costo dentro de `preparar_prenda_al_recibir` (crear la prenda): habría que parchar la función grande del alta para algo que no es
--     del alta, y la prenda todavía no está en lo contado de la línea cuando se crea.
--   · Subir la `version` del conteo: «Llevar al stock», abierto en otra pestaña, respondería «alguien cambió lo contado» por un costo que no lo cambia.
--   · Guardar quién anotó el costo en el conteo: `contado_por` es de quien contó. Queda en la actividad del envío.
--
-- CÓMO SE PEGA EN PRODUCCIÓN (con el OK de Felipe). UNA parte, idempotente: una función nueva, sin tablas en uso, sin políticas ni `drop trigger`.
-- Después: `pnpm datos:generar:produccion` y `pnpm datos:comparar`.
-- ============================================================================

set lock_timeout = '3s';
set search_path = retail, public, extensions;

create or replace function retail.anotar_costo_al_recibir(
  p_despacho_id uuid,
  p_despacho_item_id uuid,
  p_extra_posicion integer,
  p_producto_id uuid,
  p_costo numeric
) returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actor uuid;
  v_despacho retail.despachos;
  v_k record;
  v_cp jsonb;
begin
  if retail.fn_ve_modulo('recibir') is not true then
    raise exception 'Anotar el costo necesita el módulo «Recibir mercadería» en tu rol' using errcode = '42501', hint = 'recibir_sin_modulo';
  end if;
  if p_producto_id is null or p_costo is null then
    raise exception 'Falta la prenda o su costo: recarga la pantalla' using hint = 'recepcion_costo';
  end if;
  if p_costo < 0 or p_costo > 99999.99 or p_costo <> round(p_costo, 2) then
    raise exception 'El costo va de S/ 0 a S/ 99 999.99, con hasta dos decimales' using hint = 'recepcion_costo';
  end if;
  -- Una línea es de la guía (`despacho_item_id`) o de fuera de ella (`extra_posicion`), nunca las dos ni ninguna.
  if (p_despacho_item_id is null) = (p_extra_posicion is null) then
    raise exception 'Esa línea no es de este envío: recarga la pantalla' using hint = 'recepcion_linea_ajena';
  end if;

  -- Candados en el orden de los demás (ADR-0190): primero el envío, después su conteo. Así espera a un cierre o a un «Llevar al stock» en curso.
  select d.* into v_despacho from retail.despachos d where d.id = p_despacho_id for update;
  if not found then
    raise exception 'Ese envío no existe' using hint = 'envio_no_existe';
  end if;
  if v_despacho.estado <> 'abierto' then
    raise exception 'Este envío ya no se está contando: recarga la pantalla' using hint = 'envio_no_abierto';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Elige quién hace esta operación' using errcode = '42501', hint = 'responsable_requerido';
  end if;
  perform retail.fn_recepcion_exigir(v_despacho.id, v_despacho.ubicacion_destino_id, v_actor);

  select k.id, k.despacho_item_id, k.costos_prendas, k.version, coalesce(di.categoria_id, k.categoria_id) as categoria_id
    into v_k
    from retail.despacho_conteos k
    left join retail.despacho_items di on di.id = k.despacho_item_id
   where k.despacho_id = p_despacho_id
     and (k.despacho_item_id = p_despacho_item_id or k.extra_posicion = p_extra_posicion)
     for update of k;
  if not found then
    raise exception 'Esa línea no es de este envío: recarga la pantalla' using hint = 'recepcion_linea_ajena';
  end if;
  -- La prenda se acaba de crear en esta línea: todavía no está en lo contado, así que se pide que sea de su categoría.
  if not exists (select 1 from retail.productos p where p.id = p_producto_id and p.categoria_id = v_k.categoria_id) then
    raise exception 'Esa prenda no es de esta línea: recarga la pantalla' using hint = 'recepcion_prenda_ajena';
  end if;
  if v_k.despacho_item_id is null
     and exists (select 1 from retail.despachos_sin_aviso s where s.despacho_id = p_despacho_id)
     and not retail.fn_puede_poner_costo_al_recibir() then
    raise exception 'Tu rol no ve el dinero de Compras: recibe sin costo, llega con la factura' using hint = 'recepcion_costo_sin_permiso';
  end if;

  v_cp := coalesce(v_k.costos_prendas, '{}'::jsonb) || jsonb_build_object(lower(p_producto_id::text), p_costo);
  update retail.despacho_conteos k set costos_prendas = v_cp where k.id = v_k.id;

  -- Quién lo anotó queda en la actividad del envío (sin el monto: la actividad la ven más personas que el dinero de Compras).
  begin
    perform retail.fn_actividad_anotar(
      'recibir', 'despacho_costo_anotado',
      'anotó el costo de ' || coalesce((select p.referencia from retail.productos p where p.id = p_producto_id), 'una prenda')
        || ' en ' || retail.fn_envio_numero_texto(v_despacho.numero),
      v_actor, retail.fn_actividad_terminal_ahora(), v_despacho.ubicacion_destino_id, null,
      'despachos', p_despacho_id::text, now(),
      jsonb_build_object('despacho_id', p_despacho_id, 'producto_id', p_producto_id),
      'vivo');
  exception when others then
    raise warning 'actividad: no se anotó el costo de una prenda del envío % (%)', p_despacho_id, sqlerrm;
  end;

  -- La versión no cambia: la pantalla la usa para saber hasta cuándo vale lo que anotó (si la línea se vuelve a guardar, lo trae la base).
  return jsonb_build_object('costos_prendas', v_cp, 'version', v_k.version);
end;
$$;

comment on function retail.anotar_costo_al_recibir(uuid, uuid, integer, uuid, numeric) is
  'ADR-0737: el costo que se escribe al crear una prenda en Recibir, guardado en costos_prendas del conteo de su línea. No mueve stock ni cambia lo contado: el costo se fija al llevar al stock o al cerrar.';

revoke all on function retail.anotar_costo_al_recibir(uuid, uuid, integer, uuid, numeric) from public, anon;
grant execute on function retail.anotar_costo_al_recibir(uuid, uuid, integer, uuid, numeric) to authenticated, service_role;

reset search_path;
reset lock_timeout;
