## 🤝 Las bajas de empresas aliadas se aplican solas (2026-12-24, ADR-0683) — migración `20261224170000`; rama `claude/eager-hellman-126bd4`

- [x] Causa: `20261121152000` le quitó `fn_aplicar_bajas_de_aliadas` a todos y no se la dio a `service_role`, que es quien la llama desde `/api/empresas/bajas`.
- [x] Migración con el permiso, solo para `service_role`; dos casos y un control en `pnpm pruebas:empresas-aliadas`.
- [x] Las demás funciones que llaman las rutas de `lib/rutas-cron.ts` ya tenían el permiso en producción.
- [ ] **Espera a Felipe:** pegar `20261224170000` en producción (el 2026-12-24 no había ninguna baja pedida).
- [ ] Después de pegarla: mirar que la corrida de las 3:50 responda sin error.
