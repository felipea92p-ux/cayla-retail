## Regularizar con la hora de la venta (2026-11-30)
- [ ] **Pegar en producción** `supabase/migrations/20261130145000_regularizar_con_la_fecha_de_la_venta.sql`, con el OK de Felipe: una sola
  ejecución, sin `alter` ni políticas. Después, `pnpm datos:generar:produccion` no cambia tablas (solo el texto de una función).
- [ ] **Verificar en producción:** la próxima regularización de una venta de un día anterior sale en Movimientos en el día de la venta,
  y su detalle dice «Se regularizó …».
- [ ] Las salidas regularizadas antes del pegado (las 3 del 30-nov incluidas) quedan con la hora de regularizar: `movimientos` no se
  edita. Su detalle dice cuándo se vendieron y cuándo se regularizaron (eso es solo web).
