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
- [x] **`20261230194000` pegada en producción** el 2026-12-30 a las 15:04, en sus dos partes (registradas como `20261230200446` y `20261230200454`). La
  función quedó con la misma huella que el repo.
- [ ] Refrescar la foto del diccionario (`docs/datos/generado/COMO-REFRESCAR.md`): entran `descartar_venta_guardada` y `movimientos_automaticos` (#2203).
- [ ] Finanzas ▸ Balance pide nueve cálculos pesados a la vez. Abierto dos veces seguidas, uno de cada dos se corta a los 8 s y la tienda en línea
  lo siente. Volver a medir con el #2204 publicado.
- [ ] Generar `packages/database/src/types.ts` desde la base (49 quejas medidas): conviene con pocos PR abiertos.
- [ ] El vigía diario no corre `asientos_cuadran` (necesita una sesión): en producción nadie comprueba solo que los asientos cuadren.
