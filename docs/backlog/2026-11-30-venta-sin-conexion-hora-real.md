## 🕐 Venta y llegada sin conexión con su hora (2026-11-30, ADR-0725) — migración 20261130161000 **en producción desde el 2026-11-30**; rama `claude/venta-sin-conexion-hora-real`

### Hecho

- [x] `fn_hora_declarada`, `fn_hora_de_la_venta` y `fn_hora_de_la_llegada`; `registrar_venta` (9 reemplazos anclados) y `recibir_lote`
  (6) escriben la hora en que se hizo la operación. Anclas contadas en el cuerpo vivo de producción el 2026-11-30.
- [x] `ventas.hora_declarada`, `ventas.subida_en`, `lotes.subida_en` (nulas en línea).
- [x] `pnpm pruebas:hora-sin-conexion` (12 casos, en el CI) y `DESHACER_HORA_REAL` para las suites que deshacen los parches de la venta.

### Sin hacer (dicho sin adornos)

- [x] Pegada en producción el 2026-11-30 con el OK de Felipe; la comprobación del PR dio todo `true`.
- [ ] Refrescar el diccionario (`pnpm datos:generar:produccion` y `pnpm datos:comparar`) con el próximo volcado: las tres columnas
  todavía no están en `docs/datos/generado/`.
- [ ] **A los 30 días de pegado:** contar cuántas ventas y llegadas subieron desde la cola (`subida_en is not null`) y cuánto esperaron
  (`subida_en - created_at`); con eso decidir si vale la pena mostrar la marca en Ventas.
- [ ] `recibir_envio` (llegada contra factura) sigue con la hora de subida: pasa por `recibir_compras`, `cerrar_linea_compra` y las notas
  de crédito. Su propio paso.
- [ ] La lista de funciones de `fn_hora_declarada` para la llegada repite a mano las que encolan `recibir_lote` (`RPCS_RECIBIR`,
  `RPCS_PRODUCTOS`); no hay prueba que avise si se suma una nueva.
