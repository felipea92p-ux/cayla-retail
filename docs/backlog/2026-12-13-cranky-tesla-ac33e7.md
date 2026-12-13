## 🔒 El candado `pg_temp` ve la llamada ambigua (2026-12-13) — solo scripts, sin migración; rama `claude/cranky-tesla-ac33e7`

- [x] `scripts/migraciones/pg-temp-sin-choque.mjs`: marca dos firmas del mismo nombre que una llamada no distingue por un
  DEFAULT (`42725`), incluido un `create or replace` que le agrega el DEFAULT a una firma viva. Cada par se dice una vez.
- [x] Comprobado en un Postgres 17 desechable; 21 pruebas (las 7 nuevas fallan contra el código anterior); limpio sobre las
  1324 migraciones de `main` y rojo con un ejemplo sintético.
- [ ] **Sigue sin verlo:** un `create or replace` que QUITA un DEFAULT (`42P13 cannot remove parameter defaults`), probado en
  el mismo Postgres. El CI de un PR tampoco arma la carpeta entera en una sola sesión, que es la prueba que cubre todos.
