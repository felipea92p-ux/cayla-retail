-- ============================================================================
-- 20261217015000_envios_abiertos_de_las_prendas.sql — CAYLA V2
-- «Ajustar stock» avisa cuando la prenda entró por un envío de Recibir que sigue abierto.
--
-- EL PROBLEMA PRIMERO. 2026-12-16, ENV-000049, Tienda TRU: se sacaron con «Ajustar stock» 13 prendas que habían entrado desde una línea
-- del envío y se volvieron a recibir en otra. El ajuste cambia `stock` pero el envío no se entera: siguió contando esas unidades como
-- recibidas (31 vestidos en vez de 18, y 26 etiquetas por imprimir).
--
-- QUÉ HACE
--   `fn_envios_abiertos_de_las_prendas(sede, prendas)`: de las prendas que se van a restar, cuáles entraron por una tanda vigente
--   («Llevar al stock», 20261104005000) de un envío abierto de esa sede, y si Recibir todavía la puede deshacer. Solo lee.
--
-- QUÉ NO HACE
--   No frena el ajuste: es un aviso (Felipe: «no un candado»). No toca stock, envío ni tandas.
--
-- CONTRATO
--   PROMETE: responde {abre_recibir, envios: [{variante_id, despacho_id, envio, se_deshace}]}, una fila por prenda y envío, solo de
--            las tandas vigentes (`corregida_en is null`) de envíos `abierto` con destino en esa sede. `se_deshace` repite lo que frena
--            a `corregir_salida`: sin factura ni dañadas, y lo de la tanda sigue libre en el almacén.
--   ASUME:   quien llama opera la sede (el mismo candado de `ajustar_inventario`); si no, 42501.
--   NO HACE: no mira lo que entró al cerrar un envío que luego se reabrió (eso no lo deshace Recibir).
--
-- DESCARTÉ
--   · Llamar a `fn_salidas_del_envio` envío por envío: pide el módulo Recibir (quien ajusta puede no tenerlo) y son 13 envíos abiertos.
--   · Frenar el ajuste en `ajustar_inventario`: Recibir no puede deshacer lo que ya bajó al piso (la mayoría de las tandas), y la
--     colaboradora quedaría sin salida.
--
-- CÓMO SE PEGA EN PRODUCCIÓN (con el OK de Felipe). Una función nueva, sin tablas, políticas ni disparadores: una sola parte,
-- idempotente. La web sin esta función no muestra el aviso y «Ajustar» funciona igual.
-- ============================================================================

set lock_timeout = '3s';

create or replace function retail.fn_envios_abiertos_de_las_prendas(p_ubicacion_id uuid, p_variante_ids uuid[])
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_sub uuid;
begin
  if retail.fn_puede_operar_ubicacion(p_ubicacion_id) is not true then
    raise exception 'No tienes permiso para ver los envíos de esa tienda' using errcode = '42501', hint = 'ajuste_sin_tienda';
  end if;
  -- Donde entra lo de «Llevar al stock» y de donde `corregir_salida` lo saca.
  v_sub := retail.fn_sububicacion_por_defecto(p_ubicacion_id, 'entrada');

  return jsonb_build_object(
    'abre_recibir', retail.fn_ve_modulo('recibir') is true,
    'envios', coalesce((
      with tandas as (
        select d.id as despacho_id, d.numero, s.lineas,
               not exists (select 1 from retail.despacho_recibidos r
                            where r.id = any (s.recibidos) and (r.compra_item_id is not null or r.danadas > 0))
               and not exists (select 1
                                 from jsonb_array_elements(s.lineas) q
                                 left join retail.stock k on k.variante_id = (q ->> 'variante_id')::uuid
                                                         and k.ubicacion_id = p_ubicacion_id
                                                         and k.sububicacion_id is not distinct from v_sub
                                where coalesce(k.cantidad, 0) - coalesce(k.cantidad_apartada, 0) < (q ->> 'cantidad')::integer) as se_deshace
          from retail.despachos d
          join retail.despacho_salidas s on s.despacho_id = d.id and s.corregida_en is null
         where d.estado = 'abierto'
           and d.ubicacion_destino_id = p_ubicacion_id
           and exists (select 1 from jsonb_array_elements(s.lineas) x where (x ->> 'variante_id')::uuid = any (p_variante_ids))
      ), por_prenda as (
        select (l ->> 'variante_id')::uuid as variante_id, t.despacho_id, t.numero, bool_or(t.se_deshace) as se_deshace
          from tandas t
          cross join lateral jsonb_array_elements(t.lineas) l
         where (l ->> 'variante_id')::uuid = any (p_variante_ids)
         group by 1, 2, 3
      )
      select jsonb_agg(jsonb_build_object('variante_id', p.variante_id, 'despacho_id', p.despacho_id,
                                          'envio', retail.fn_envio_numero_texto(p.numero), 'se_deshace', p.se_deshace)
                       order by p.numero, p.variante_id)
        from por_prenda p), '[]'::jsonb));
end;
$$;

comment on function retail.fn_envios_abiertos_de_las_prendas(uuid, uuid[]) is
  'Para «Ajustar stock»: de estas prendas de esta sede, cuáles entraron por una tanda vigente de un envío abierto (y si Recibir aún la deshace). Solo lee; no frena nada.';
revoke all on function retail.fn_envios_abiertos_de_las_prendas(uuid, uuid[]) from public, anon;
grant execute on function retail.fn_envios_abiertos_de_las_prendas(uuid, uuid[]) to authenticated, service_role;

reset lock_timeout;
