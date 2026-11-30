## Regularizar con la hora de la venta (2026-11-30)
- [x] ~~Pegar en producción~~ `20261130145000`: pegada el 2026-11-30 con el OK de Felipe, por el conector de Supabase. La función queda
  idéntica a la local (`md5 e2d7a2bef0ddd3bd23e90a33ee7ba7ee`). Solo cambia el texto de una función, sin tablas nuevas para el diccionario.
- [ ] **Verificar en producción:** la próxima regularización de una venta de un día anterior sale en Movimientos en el día de la venta,
  y su detalle dice «Se regularizó …».
- [ ] Las salidas regularizadas antes del pegado (las 3 del 30-nov incluidas) quedan con la hora de regularizar: `movimientos` no se
  edita. Su detalle dice cuándo se vendieron y cuándo se regularizaron (eso es solo web).
