# Ventas sin registrar «Una a la vez» (rama claude/regularizar-prendas-sin-registrar-781fa6)

- [ ] **Pegar en producción `20261130165000_libro_de_la_prenda_elegida.sql`** (una función de lectura, una parte), con el sí de Felipe; después, `pnpm datos:generar:produccion` y `pnpm datos:comparar`.
- [ ] **Medir la cola a las 2 y 4 semanas de publicar** con `scripts/regularizar/salud-cola.sql` (línea base del 2026-11-30 en `docs/innovacion/2026-11-30-ventas-sin-registrar.md`): la meta es que «regularizadas por semana» deje de ser 0.
- [ ] **El precio oficial del día de la venta** (innovación ventas-sin-registrar#20, aceptada por Felipe): PR aparte; toca dinero y Finanzas.
- [ ] `CifraQueCuenta` de la franja de avance arranca en 0 aunque las animaciones estén apagadas (se vio «0 ventas por identificar» un instante en local).
