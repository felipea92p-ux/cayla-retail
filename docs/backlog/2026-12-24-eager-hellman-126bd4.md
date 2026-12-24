## 🤝 Las bajas de empresas aliadas se aplican solas (2026-12-24, ADR-0683) — migración `20261224170000`; rama `claude/eager-hellman-126bd4`

- [x] Causa: `20261121152000` le quitó `fn_aplicar_bajas_de_aliadas` a todos y no se la dio a `service_role`, que es quien la llama desde `/api/empresas/bajas`.
- [x] Migración con el permiso, solo para `service_role`; dos casos y un control en `pnpm pruebas:empresas-aliadas`.
- [x] Las demás funciones que llaman las rutas de `lib/rutas-cron.ts` ya tenían el permiso en producción.
- [x] `20261224170000` pegada en producción el 2026-12-24 a mediodía, con el OK de Felipe (no había ninguna baja pedida): `service_role` puede, `anon` y `authenticated` no.
- [ ] Mirar que la corrida de las 3:50 del 2026-12-25 responda sin error.
