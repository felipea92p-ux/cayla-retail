## 📒 El libro del dinero se arma una vez por lectura (2026-12-23, ADR-0769) — una migración, sin web; rama `claude/optimistic-saha-d6c63b`

- [x] «Movimientos» (seis días) arma el libro 1 vez y no 13; el Flujo entre dos fechas, 1 y no 4; la proyección, 1 y no 3; lo rápido del Resumen, 1 y no 5.
- [x] Mismas firmas, permisos y respuestas: `pnpm pruebas:libro-una-vez` compara antes y después por md5 y se pone en rojo si se rompe una regla a propósito.
- [x] El corte por fecha, en que descansa todo, comprobado con los datos reales sin escribir nada: 8 fechas, 0 distintas.
- [x] `20261223214000_libro_del_dinero_una_vez.sql` pegada en producción el 2026-12-23. Los períodos cerrados dieron lo mismo antes y después.
- [x] Medido allá, con la base en caliente: «Movimientos» de seis días, de 0,78 s a 0,29 s; el Flujo del mes, de 0,27 s a 0,14 s.
- [ ] Con unos días de uso: mirar la media de `fn_flujo_caja_real_dias` en `pg_stat_statements` (antes, 4,2 s de media y 7,8 s la peor).
- [ ] El diccionario se refresca una sola vez, con el PR 2180: trae en la misma foto lo que cambió esta migración.
- [ ] **Sin hacer:** lo rápido del Resumen ya no repite el libro, pero solo lee 13 % menos: lo pesado es la proyección, que busca de quién es cada
      línea vendida (`fn_dueno_de_la_linea`, una consulta por línea).
- [ ] **Sin hacer:** la conciliación contable (`fn_conciliacion_contable`) también arma el libro más de una vez.
