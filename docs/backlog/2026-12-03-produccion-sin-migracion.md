## 🧾 Lo que producción tenía sin migración (2026-12-03) — rama `claude/produccion-sin-migracion`, ADR-0731

- [x] **Main al día en producción:** 20261113174000, 20261117141000 y 20261127150000 pegadas con el OK de Felipe (comprobado con la deriva).
- [x] **Al repo tal cual (`20261203210000`):** verificación de pagos web, `fn_analisis_pedido_en_camino`, `fn_ingresos_por_modelo` con el valor de
      lo que entró y `cerrar_produccion_con_motivo`. En producción ya está: pegarla no cambia nada. Las 8 piezas dan la misma huella que allá.
- [x] **`20261203211000` (retirar `tickets_abiertos`) pegada en producción** el 2026-12-03 con el OK de Felipe: la tabla, sus cinco
      funciones y el disparador de `ventas` ya no existen; los otros 12 disparadores de `ventas` y `tickets_compartidos` siguen.
- [x] **Volcado refrescado** el 2026-12-03 (2370 huellas iguales a producción, 372 relaciones, 2318 funciones): sin `tickets_abiertos`,
      con lo de 20261127150000, 20261130142000 y 20261130161000. `tickets_abiertos` sale del aviario; `pedido_web_prorrogas` (ADR-0724)
      entra con el pájaro de los pedidos web. Todo lo nuevo del volcado tiene su migración en el repo.
- [ ] **La verificación de pagos web no tiene flujo:** las columnas y los candados existen, pero ninguna función deja un Yape de la tienda «por
      verificar» ni lo aprueba. Si se construye, empieza por esas columnas; si se descarta, se retiran como los tickets.
- [x] **`20261203174000` de #2089** pegada en producción el 2026-12-03 (registrada como `claure_de_una_pasada_en_demanda_y_motor`).
