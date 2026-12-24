## 🧰 La guía de entorno local fija la versión de Supabase (2026-12-22) — solo documentación; rama `claude/upbeat-bardeen-b95azl`

- [x] `README.md`, `CONTRIBUTING.md` y `apps/web/.env.example` con `npx -y supabase@2.118.0`. Probado en un contenedor limpio: `start`, `status`,
  `pnpm dev`, `/api/salud` en `{"ok":true}` y entrada con `felipe@cayla.local`.
- [ ] Los mensajes de error de `scripts/` (`donde-estoy.mjs`, `datos/generar.mjs`, las suites de `scripts/pruebas/`) siguen diciendo `npx supabase start` sin
  versión. El README lo avisa. Arreglo de raíz posible: `supabase` 2.118.0 como dependencia de desarrollo de la raíz, así `npx supabase` usa siempre esa.
- [ ] **Sin probar:** montarlo en la computadora de Felipe.
