## Controles que prueban lo que dicen (2026-12-30) — rama `claude/controles-que-prueban`, ADR-0251 y ADR-0381 (act.)

### Hecho
- [x] El aviso de SQL huérfano vuelve a arrancar, y ningún workflow puede usar `pull_request_target`.
- [x] Nueve pruebas que no corrían entran al CI; `cola-arranque-concurrencia` corregida (3 de 3).
- [x] `turbo` no repite `test` ni `typecheck` guardados.
- [x] `pnpm pruebas:llamadas-de-la-web`: 1 200 llamadas del ERP contra la base del PR, con dos controles.

- [x] «Descartar» una venta sin conexión deja registro en Actividad, y tres permisos de más cerrados (`20261230194000`, `pnpm pruebas:venta-descartada`).
- [x] Lentitud, medida en producción del 26 al 30 de diciembre: lo de Finanzas que tardaba 2 a 4 s ya estaba resuelto (ADR-0761, 0774). Productos tarda
  0,43 a 0,57 s: la lista sola, 0,1; los conteos de los filtros, 0,4, repartidos en muchos pasos chicos. Una versión equivalente (igual en 150
  combinaciones) ahorraba 13 %. No se cambió: no paga tocar dos funciones que se copian. El JIT ya está apagado.

### Falta
- [ ] **POR PEGAR `20261230194000`** (2 partes, tiendas cerradas), antes de publicar la web de esta rama.
- [ ] Generar `packages/database/src/types.ts` desde la base (49 quejas medidas): conviene con pocos PR abiertos.
- [ ] El vigía diario no corre `asientos_cuadran` (necesita una sesión): en producción nadie comprueba solo que los asientos cuadren.
