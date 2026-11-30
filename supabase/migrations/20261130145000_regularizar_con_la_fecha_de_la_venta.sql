-- ============================================================================
-- 20261130145000_regularizar_con_la_fecha_de_la_venta.sql — CAYLA V2 (Felipe 2026-11-30)
--
-- EL PROBLEMA PRIMERO. Felipe regularizó el lunes 30-nov tres prendas vendidas el domingo 29 y Movimientos las mostró como salidas
-- del lunes. `regularizar_prenda` (ADR-0179) escribía sus movimientos sin `created_at`, así que tomaban el `now()` de la tabla: la
-- hora en que alguien se sentó a regularizar, no la de la venta. En el diccionario, `movimientos.created_at` es «cuándo pasó el
-- hecho; es el orden del libro de movimientos», y el hecho (la prenda salió de la tienda) pasó al cobrar. Con la hora de regularizar,
-- el ritmo de ventas, el plan del piso, Movimientos y el libro por mes contaban la salida en otro día que la venta, y hasta en otro
-- mes que el costo (la línea `venta_items` sí vive en el mes de la venta).
--
-- LA DECISIÓN (Felipe 2026-11-30). La salida lleva el día y la hora de la venta (`prendas_por_regularizar.vendido_en`, que
-- `registrar_venta` llena al cobrar), y el detalle del movimiento dice además cuándo se regularizó (`regularizado_en`, que ya se
-- guardaba). Con «llegó nueva», la entrada va 1 ms antes que la salida: con la misma hora, el libro las ordenaría por su id (al azar)
-- y podría leer la salida antes que la entrada.
--
-- EL RESGUARDO (Felipe 2026-11-30). Con «ya estaba registrada», la salida solo va a la hora de la venta si el sistema tuvo esa prenda
-- en la sede en TODO momento desde la venta hasta ahora (`fn_ledger_puntos`, la misma reconstrucción de «quedan N en la sede»). Si
-- en algún momento tuvo 0 —la prenda se registró en el sistema DESPUÉS de venderse, o se agotó y volvió a llegar—, poner la salida en
-- el pasado dejaría ese tramo en −1 y Movimientos diría «quedan −1 en la sede»; entonces la salida queda con la hora de regularizar,
-- como antes, y el detalle dice cuándo se vendió. Con «llegó nueva» no hace falta: su entrada va justo antes.
--
-- POR QUÉ NO ROMPE UN MES CERRADO. Una venta de un mes cerrado no se puede regularizar: el disparador `venta_items_mes_abierto`
-- (20260925180000) frena el cambio de costo de su línea en la misma transacción. La salida con fecha de la venta nunca cae en un mes
-- cerrado.
--
-- LO QUE NO ARREGLA. Las salidas ya regularizadas conservan la hora en que se regularizaron: `movimientos` no se edita
-- (20260914165703). Su detalle en Movimientos dice las dos horas (la venta y la regularización), igual que las nuevas.
--
-- CONTRATO
--   PROMETE: la salida (y la entrada de «llegó nueva») que escriba `regularizar_prenda` lleva `created_at` = la hora de la venta
--            (la entrada, 1 ms antes), salvo el resguardo de arriba; la reconstrucción del stock de la sede nunca queda bajo 0 por
--            esta salida. Lo demás de la función no cambia. Pegarla dos veces no cambia nada.
--   ASUME:   que el texto vivo de `regularizar_prenda` trae los dos `insert into movimientos` de 20260923162300 tal cual (ningún
--            parche posterior los tocó: 20261004204000, 20261005120000 y 20261027164000 parchan otras líneas).
--   NO HACE: no toca movimientos ya escritos, ni `regularizar_prendas_sugeridas` (llama a esta), ni la cola de arranque.
--
-- CÓMO SE PEGA EN PRODUCCIÓN: una sola ejecución. Sin `alter`, sin políticas, sin `select … into` en un texto entre comillas. Si un
-- ancla no aparece exactamente una vez, aborta entero.
-- DOWN: volver a pegar los dos `insert` sin `created_at` con el mismo `reemplazar_anclado` al revés.
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

create or replace function pg_temp.reemplazar_anclado(p_firma text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $f$
declare
  v_def text;
  v_n integer;
begin
  v_def := pg_get_functiondef(p_firma::regprocedure);
  v_n := (length(v_def) - length(replace(v_def, p_viejo, ''))) / length(p_viejo);
  -- Ya aplicado = el ancla no está y el texto nuevo sí.
  if v_n = 0 and position(p_nuevo in v_def) > 0 then
    return;
  end if;
  if v_n <> 1 then
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaba 1). Regenera el reemplazo desde su definición real.',
      p_firma, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- La hora que lleva la salida (ver EL RESGUARDO).
select pg_temp.reemplazar_anclado(
  'retail.regularizar_prenda(uuid, uuid, text)',
  $v$  v_piso uuid;
  v_sub uuid;
$v$,
  $n$  v_piso uuid;
  v_cuando timestamptz;
  v_sub uuid;
$n$
);

-- La entrada de «llegó nueva»: 1 ms antes de la venta, para que el libro la lea antes que la salida.
select pg_temp.reemplazar_anclado(
  'retail.regularizar_prenda(uuid, uuid, text)',
  $v$    insert into movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, venta_item_id, usuario_id)
      values (p_variante_id, v_p.ubicacion_id, v_sub, 'entrada', 1, 'ingreso_regularizado', v_p.venta_item_id, v_persona)$v$,
  $n$    -- Con la hora de la venta, 1 ms antes de su salida (20261130145000): el libro lee primero que llegó.
    insert into movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, venta_item_id, usuario_id, created_at)
      values (p_variante_id, v_p.ubicacion_id, v_sub, 'entrada', 1, 'ingreso_regularizado', v_p.venta_item_id, v_persona,
              v_p.vendido_en - interval '1 millisecond')$n$
);

-- La salida: con la hora de la venta, no la de regularizar (con el resguardo).
select pg_temp.reemplazar_anclado(
  'retail.regularizar_prenda(uuid, uuid, text)',
  $v$  insert into movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, venta_item_id, usuario_id)
    values (p_variante_id, v_p.ubicacion_id, v_sub, 'salida', 1, 'venta', v_p.venta_item_id, v_persona)$v$,
  $n$  -- La prenda salió al cobrar: la salida lleva la hora de la venta (20261130145000), salvo que el sistema no la haya tenido en
  -- la sede en algún momento desde entonces: la reconstrucción del stock quedaría en −1 y va con la hora de regularizar. Cuándo se
  -- regularizó queda en `prendas_por_regularizar.regularizado_en`.
  v_cuando := case
    when p_forma = 'llego_nueva' then v_p.vendido_en
    when coalesce((select min(lp.nivel) from fn_ledger_puntos(v_p.ubicacion_id, v_p.vendido_en, array[p_variante_id]) lp
                    where lp.bucket = 'total'), 0) >= 1 then v_p.vendido_en
    else now()
  end;
  insert into movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, venta_item_id, usuario_id, created_at)
    values (p_variante_id, v_p.ubicacion_id, v_sub, 'salida', 1, 'venta', v_p.venta_item_id, v_persona, v_cuando)$n$
);

-- Comprobación: los dos `insert` llevan la hora de la venta.
do $$
declare
  v_def text := pg_get_functiondef('retail.regularizar_prenda(uuid, uuid, text)'::regprocedure);
begin
  if position('v_p.vendido_en - interval ''1 millisecond''' in v_def) = 0
     or position('v_p.venta_item_id, v_persona, v_cuando)' in v_def) = 0
     or position('fn_ledger_puntos(v_p.ubicacion_id, v_p.vendido_en, array[p_variante_id])' in v_def) = 0 then
    raise exception 'regularizar_prenda: los movimientos no quedaron con la hora de la venta';
  end if;
end;
$$;
