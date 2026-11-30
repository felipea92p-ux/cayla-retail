# Ventas sin registrar «Una a la vez» (rama claude/regularizar-prendas-sin-registrar-781fa6)

- [ ] **Pegar en producción `20261130165000_libro_de_la_prenda_elegida.sql`** (una función de lectura, una parte), con el sí de Felipe; después, `pnpm datos:generar:produccion` y `pnpm datos:comparar`.
- [ ] **Medir la cola a las 2 y 4 semanas de publicar** con `scripts/regularizar/salud-cola.sql` (línea base del 2026-11-30 en `docs/innovacion/2026-11-30-ventas-sin-registrar.md`): la meta es que «regularizadas por semana» deje de ser 0.
- [ ] **El precio oficial del día de la venta** (innovación ventas-sin-registrar#20, aceptada por Felipe): PR aparte; toca dinero y Finanzas.
- [ ] `CifraQueCuenta` de la franja de avance arranca en 0 aunque las animaciones estén apagadas (se vio «0 ventas por identificar» un instante en local).
- [ ] **Resto de prueba en la base LOCAL compartida (no en producción):** la fila «PRUEBA LOCAL rediseño» regularizada colgaba de una línea de venta normal (`venta_items` 160724ed…), no de la centinela, y su salida (`movimientos` 53a67b96…) hace que `pnpm chaos:invariantes` marque INV-03 en local. El historial es inmutable: se deja así, o se compensa con un movimiento de corrección si alguien necesita la invariante en verde.
- [ ] `/formidable` completo (con la recorrida ciega) sobre «Una a la vez»: no se corrió en esta rama.
