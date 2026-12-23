## 🏦 Depósito de la máquina: no guardar a medias y leer más rápido (2026-12-23) — migración 20261223194000; rama `claude/deposito-sin-medias`

- [x] La hoja no deja registrar hasta tener los días y los pagos de la misma lectura; si falla, avisa y al reintentar relee los dos conservando lo marcado. Prueba: `lib/deposito-pago-por-pago.test.ts`.
- [x] `fn_pos_comision_pago` lee la tarifa una vez por comisión, sin cambiar lo que devuelve. Prueba: `pnpm pruebas:pos-pagos`.
- [x] «A» propone solo el banco guardado de esa máquina (o el que se eligió para ella en la hoja): ya no el primer banco ni el de otro movimiento, y la respuesta que llega tarde no pisa lo elegido. Probado en local, igual que la falla y el reintento de días y de pagos, con un depósito registrado al final.
- [x] De antes, por días (días sin detalle de pagos): la base suma lo cobrado al guardar, así que un cobro que entra entre abrir y guardar sube la comisión sin que la hoja lo muestre (`registrar_abono_pos`). Arreglado en `claude/deposito-sin-medias-guardado` (migración 20261223213000).
- [x] De antes: si un envío se queda sin respuesta y en la misma hoja se cambia de máquina, «Registrar» devuelve el depósito anterior y no guarda el nuevo (mismo `p_token`; la base no compara el contenido). Arreglado en `claude/deposito-sin-medias-guardado` (migración 20261223213000).
- [ ] De antes, menor: la casilla de «comisión rara» sigue marcada al cambiar de máquina si la cifra coincide; los días y los pagos son dos lecturas seguidas, no una sola foto.
- [x] Migración 20261223194000 pegada en producción el 2026-12-23 con el OK de Felipe: las comisiones salen iguales antes y después (huella de todas las combinaciones probadas) y se calculan unas cinco veces más rápido.
- [ ] La comisión estimada de Pendientes y Claure usa la misma forma de pedir la tarifa (`fn_pos_comision_estimada`, `fn_pos_comision_lote`): arreglar en otro cambio.
- [ ] `pnpm pruebas:redondeo-efectivo` falla en una comprobación ajena a este cambio: `fn_cobros_de_caja_base` sigue en su lista de revisadas y ya no lee pagos.
