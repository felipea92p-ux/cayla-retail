## Controles que prueban lo que dicen (2026-12-30) — rama `claude/controles-que-prueban`, ADR-0251 y ADR-0381 (act.)

### Hecho
- [x] El aviso de SQL huérfano vuelve a arrancar, y ningún workflow puede usar `pull_request_target`.
- [x] Nueve pruebas que no corrían entran al CI; `cola-arranque-concurrencia` corregida (3 de 3).
- [x] `turbo` no repite `test` ni `typecheck` guardados.
- [x] `pnpm pruebas:llamadas-de-la-web`: 1 200 llamadas del ERP contra la base del PR, con dos controles.

### Falta
- [ ] Generar `packages/database/src/types.ts` desde la base (49 quejas medidas): conviene con pocos PR abiertos.
- [ ] El vigía diario no corre `asientos_cuadran` (necesita una sesión): en producción nadie comprueba solo que los asientos cuadren.
