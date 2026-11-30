## 2026-11-30 (Regularizar: la salida lleva la hora de la venta)
Qué hice: `regularizar_prenda` escribe su salida con la hora de la venta (`vendido_en`); con «llegó nueva», la entrada va 1 ms antes. El
detalle de Movimientos suma «Se regularizó hoy, a las 09:47» en «Qué pasó» (migración `20261130145000`, ADR-0179 act. 2026-11-30).
Por qué así: `movimientos.created_at` es cuándo pasó el hecho, y la prenda salió al cobrar. Con la hora de regularizar, una venta del
domingo se veía como salida del lunes, y la salida podía quedar en otro mes que el costo de su línea. Un mes cerrado no se toca: su
venta ya no se puede regularizar.
Felipe se lleva: verificado en local. `prendas_por_regularizar` 17/17 (2 casos nuevos), `piso_plan_lectura` 62/62 (U2 ajustado),
cola de arranque 59/59, corrección 12/12, Frescura 183 y 260, y vitest de Movimientos 192/192. En el navegador, una venta de ayer a
las 18:40 regularizada hoy sale en «Ayer, 18:40» con su paso «Se regularizó hoy, a las 09:47». Las 3 del 30-nov conservan la hora de
regularizar, porque los movimientos no se editan, pero su detalle dice «Se vendió …» y «Se regularizó …».
