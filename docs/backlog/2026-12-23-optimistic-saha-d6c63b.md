## 📒 El libro del dinero se arma una vez por lectura (2026-12-23, ADR-0769) — una migración, sin web; rama `claude/optimistic-saha-d6c63b`

- [x] «Movimientos» (seis días) arma el libro 1 vez y no 13; el Flujo entre dos fechas, 1 y no 4; la proyección, 1 y no 3; lo rápido del Resumen, 1 y no 5.
- [x] Mismas firmas, permisos y respuestas: `pnpm pruebas:libro-una-vez` compara antes y después por md5 y se pone en rojo si se rompe una regla a propósito.
- [x] El corte por fecha, en que descansa todo, comprobado con los datos reales sin escribir nada: 8 fechas, 0 distintas.
- [ ] **POR PEGAR (Felipe), antes de fusionar:** `20261223214000_libro_del_dinero_una_vez.sql`, una sola parte. Se detiene sola si una función no es la de `main`.
- [ ] Después de pegar: medir `fn_flujo_caja_real_dias` en producción (`pg_stat_statements`; antes, 4,2 s de media y 7,8 s la peor) y refrescar el diccionario
      (`pnpm datos:generar:produccion`, `pnpm datos:comparar`).
- [ ] **Sin hacer:** lo rápido del Resumen ya no repite el libro, pero solo lee 13 % menos: lo pesado es la proyección, que busca de quién es cada
      línea vendida (`fn_dueno_de_la_linea`, una consulta por línea).
- [ ] **Sin hacer:** la conciliación contable (`fn_conciliacion_contable`) también arma el libro más de una vez.
