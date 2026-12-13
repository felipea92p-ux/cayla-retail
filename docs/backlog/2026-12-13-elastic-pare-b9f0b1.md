## 🔎 Diferencia de dinero «por explicar» (2026-12-13, ADR-0742) — rama `claude/elastic-pare-b9f0b1`

- [x] Migración `20261213183000`, prueba de Postgres (`pnpm pruebas:dinero-por-explicar`) y pantallas, probadas en local a 1440 y 375 px.
- [ ] **Pegar el SQL en producción** (una parte), antes de publicar la web. Falta el OK de Felipe.
- [ ] Con el SQL puesto, refrescar el diccionario de `docs/datos/generado/` (cuentas 1689 y 4698, `fn_por_explicar_del_dia`).
- [ ] Que la contadora vea las cuentas 1689 y 4698.
- [ ] Quien lleva la conciliación: anular y volver a anotar como «por explicar» los ajustes que se hicieron como aporte.
- [ ] «Registrar movimiento» aún no tiene guía de foco (deuda de antes, ADR-0284).
