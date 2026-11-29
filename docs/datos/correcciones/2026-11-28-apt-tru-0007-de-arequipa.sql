-- Corrección de DATOS (no de esquema) — 2026-11-28, apartado APT-TRU-0007 (una placa, pagada entera por Yape al apartar).
-- YA APLICADO en producción el 2026-11-28 por MCP, con el OK de Felipe: la clienta pagó una sola vez, el Yape del adelanto.
--
-- Qué pasó: el 28/10 una líder de Arequipa registró el apartado con la sede de Trujillo elegida en la cabecera. Como la placa no
-- estaba en Trujillo, primero le sumó una unidad allá con un ajuste («reposición»). El 29/10 la clienta recogió la placa en
-- Arequipa. Ahí el apartado no aparecía, porque estaba en Trujillo, y se registró una venta suelta (boleta B004-429, aceptada por
-- SUNAT) con el mismo Yape como cobro. El 2/11 se liberó el apartado como «error al apartar» y se quitó la unidad de más en
-- Trujillo. El stock quedó bien, pero el apartado quedó «Por devolver» y el libro de dinero contaba ese Yape dos veces en BCP
-- Empresa: una por el adelanto y otra por la venta.
--
-- Qué cambia (lo mismo que habría hecho `entregar_separacion` si el apartado hubiera estado en Arequipa):
--   · el apartado pasa a Arequipa (su sede y la caja de AQP de ese día) y queda «entregado» con la venta del 29/10, así que ya
--     no hay nada por devolver;
--   · el cobro de esa venta pasa de «Yape» a «anticipo»: el Yape real es el del adelanto (28/10), que no cambia;
--   · la venta dice «Entrega del apartado APT-TRU-0007».
-- Lo que NO cambia: el stock y sus movimientos (ya cuadraban), la boleta B004-429, el código APT-TRU-0007 y el apartado de
-- Existencias de Trujillo, que se queda liberado porque eso es lo que pasó allá.
--
-- Cómo se probó antes de aplicarlo: el mismo bloque, con la verificación de abajo y un `raise exception` al final que devuelve el
-- resultado en el mensaje. El error deshace todo, así que el ensayo no guardó nada. Además, `set constraints all immediate`
-- adelanta el candado diferido «anticipo solo de un apartado» (`venta_pagos_anticipo_solo_de_apartado`), que si no se revisa
-- recién al confirmar.
--
-- Es un solo bloque: si algo no está como se espera, no se aplica nada. Pegarlo dos veces falla sin cambiar nada (el apartado
-- ya no está liberado).
do $$
declare
  v_sep   uuid := '3dcac681-94bd-400c-b247-b08c9a9df915';  -- APT-TRU-0007
  v_venta uuid := 'b8353d33-b391-4d1e-a41e-4c3c5b35152b';  -- la venta del 29/10 en Tienda AQP (boleta B004-429)
  v_pago  uuid := '6f54c35a-e504-471d-a111-3c9ec489739d';  -- su cobro: el Yape, en BCP Empresa
  v_tru   uuid := '0cb726d8-758f-4483-9134-796c66e97a78';  -- Tienda TRU
  v_caja  uuid := '5548ad9d-abcc-4fde-848c-25038e9e83b2';  -- la caja de AQP abierta el 28/10, de 14:10 a 22:01
  v_aqp   uuid;
  v_vendida timestamptz;
  v_vendio uuid;
  n int;
begin
  set local lock_timeout = '3s';
  select ubicacion_id, created_at, usuario_id into v_aqp, v_vendida, v_vendio
    from retail.ventas where id = v_venta and estado = 'completada' and not es_prueba;
  if v_aqp is null then raise exception 'La venta del 29/10 no está completada'; end if;
  if (select ubicacion_id from retail.cajas where id = v_caja) is distinct from v_aqp then
    raise exception 'La caja del 28/10 no es de la sede de la venta';
  end if;

  -- 1. El apartado: de Trujillo a Arequipa, y entregado con la venta del 29/10.
  update retail.separaciones
     set ubicacion_id = v_aqp, caja_id = v_caja,
         estado = 'entregada', venta_id = v_venta, entregada_en = v_vendida, entregada_por = v_vendio,
         liberada_en = null, liberada_por = null, liberada_motivo = null
   where id = v_sep and codigo = 'APT-TRU-0007' and estado = 'liberada' and ubicacion_id = v_tru
     and venta_id is null and devuelta_en is null and adelanto = 13.90 and total = 13.90;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'El apartado no está como se esperaba (liberado en TRU y sin devolver)'; end if;

  -- 2. El cobro de la venta: el Yape era el adelanto del 28/10, así que aquí va «anticipo», como en toda entrega.
  --    La cuenta de un cobro solo cambia por esta puerta (ADR-0429), y la puerta se vuelve a cerrar enseguida.
  perform set_config('retail.resellar_cobros', 'si', true);
  update retail.venta_pagos set metodo = 'anticipo', cuenta_dinero_id = null
   where id = v_pago and venta_id = v_venta and metodo = 'yape' and monto = 13.90;
  get diagnostics n = row_count;
  perform set_config('retail.resellar_cobros', '', true);
  if n <> 1 then raise exception 'El cobro de la venta ya no es el Yape de S/ 13.90'; end if;
  if (select count(*) from retail.venta_pagos where venta_id = v_venta) <> 1 then
    raise exception 'La venta tiene más de un cobro';
  end if;

  -- 3. La venta dice de qué apartado es, como cuando se entrega desde Apartados.
  update retail.ventas set nota = 'Entrega del apartado APT-TRU-0007' where id = v_venta and nota is null;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'La venta ya tenía una nota'; end if;
end $$;

-- Verificación (solo lectura). Dio, el 2026-11-28 después de aplicarlo:
--   · el apartado: «entregada» en Tienda AQP, con la venta del 29/10 y una caja de su sede;
--   · la venta: un solo cobro, «anticipo» sin cuenta, que cuadra con sus líneas (INV-02 de /chaos);
--   · la boleta B004-429 y el stock de la placa, iguales que antes;
--   · nada «Por devolver», y en el libro de dinero los Yapes de BCP Empresa de esos dos días bajaron justo lo de la placa.
-- select s.codigo, s.estado, u.nombre as sede, s.venta_id, s.entregada_en at time zone 'America/Lima' as entregada
--   from retail.separaciones s join retail.ubicaciones u on u.id = s.ubicacion_id where s.codigo = 'APT-TRU-0007';
-- select metodo, monto, cuenta_dinero_id from retail.venta_pagos where venta_id = 'b8353d33-b391-4d1e-a41e-4c3c5b35152b';
-- select fecha, detalle, monto from retail.fn_dinero_libro(retail.fn_hoy_lima())
--  where cuenta_id = '2d6fd0a6-fb07-4fb9-ab22-9486072dfe12' and fecha between date '2026-10-28' and date '2026-10-29'
--    and detalle like 'Cobros con Yape%' order by fecha, detalle;
