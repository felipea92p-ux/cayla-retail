## 🗄️ Apartados sin estante numerado (2026-11-30, ADR-0726) — web + 1 migración; rama `claude/apartar-estantes-origen-7efa11`

- [x] Web: sin columna «Estante» en Pendientes, sin chip en Entregar ni en el detalle, sin la opción en Opciones.
- [x] Migración `20261130202000_separacion_sin_estante.sql`: apaga el disparador `separaciones_estante` (probada en local con rollback).
- [ ] Pegar la migración en producción (pide OK de Felipe). Mientras no se pegue, la base sigue poniendo el número, pero nadie lo ve.
- [ ] Después de pegarla: `pnpm datos:refrescar` / `datos:generar:produccion` para que el diccionario diga que el disparador está apagado.
