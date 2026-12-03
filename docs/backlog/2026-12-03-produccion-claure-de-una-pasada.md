## ⚡ Producción ▸ Resumen: CLAURE de una pasada en la demanda y el motor (2026-12-03, ADR-0658 act.) — migración `20261203174000` EN PRODUCCIÓN desde el 2026-12-03; rama `claude/produccion-claure-de-una-pasada`

- [x] Medido en producción (copias `pg_temp`, todo deshecho): los ajustes `security definer`/`search_path` de `fn_item_es_de_claure` no cuestan por
      llamada (650 vs 620 ms sobre 4.363 líneas); lo que cuesta es preguntarla línea por línea.
- [x] `20261203174000`: `fn_demanda_sede` (2 lugares) y `fn_motor_demanda_preparacion` (1) preguntan con `fn_lineas_de_claure`. Candado md5, reemplazos
      anclados, idempotente. Motor de la red 964 → 256 ms; demanda TRU 1.002 → 448 ms; salida idéntica.
- [x] `pnpm pruebas:lineas-de-claure` casos 5a–5d; las cuatro suites que deshacen 6d y el canal deshacen antes esta.
- [x] `20261203174000` pegada en producción el 2026-12-03 con el OK de Felipe (MCP `apply_migration`, allá `20261203205534`): las dos funciones
      con el md5 de este archivo. Las reales, como líder: motor de la red 311 ms, TRU 206, AQP 92, LIM 21; demanda TRU 455, AQP 312, LIM 113.
- [ ] Un día después: `pg_stat_statements` de las dos funciones contra 2.182 ms y 1.344–2.489 ms.
- [ ] La lista de órdenes del Taller (`fn_ordenes_produccion_lista`, 826 ms de media con 7 órdenes): el tiempo está en `fn_orden_produccion`
      (~50 ms por orden: el detalle por fase y talla, ~180 ms de 377, y la línea de tiempo con «¿se puede deshacer?» por avance, ~150 ms).
      Quitar ajustes no lo cambia; pide reescribir ese detalle de una pasada (también lo usa la página de la orden).
- [ ] Otras 30 funciones siguen preguntando `fn_item_es_de_claure` línea por línea; las más pesadas: `fn_rendimiento_persona_dias` (2.047 ms),
      `fn_metas_equipo` (1.920 ms), `fn_analisis_sede` (1.654 ms), `fn_rendimiento_serie` (1.422 ms), `fn_costo_estimado_resumen` (749 ms),
      `fn_observatorio_tienda` (541 ms). Mismo arreglo.
- [ ] `piso_plan_lectura` U2 falla en la base local compartida sin este cambio (le faltan migraciones recientes de main): revisar al ponerla al día.
