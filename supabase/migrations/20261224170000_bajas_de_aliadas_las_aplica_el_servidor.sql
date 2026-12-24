-- ============================================================================
-- 20261224170000 — El trabajo de cada madrugada puede aplicar las bajas de empresas aliadas (ADR-0683)
--
-- EL FALLO. `GET /api/empresas/bajas` (3:50 de Lima) llama a `retail.fn_aplicar_bajas_de_aliadas()` con la llave de servicio, y la base
-- respondía cada día `permission denied for function fn_aplicar_bajas_de_aliadas`: 20261121152000 se la quitó a todos (bien: ninguna
-- sesión de la app la llama) y no se la dio a `service_role`, el único que sí la usa. En `retail` una función nueva no nace con ese
-- permiso (0005 solo lo dejó por defecto para `authenticated`): hay que escribirlo. Una baja pedida no se habría aplicado nunca.
--
-- CONTRATO
--   PROMETE: `service_role` la ejecuta. `anon` y `authenticated` siguen sin poder.
--   NO HACE: no cambia la función, ni tablas, ni datos. Las bajas vencidas las aplica la corrida siguiente, con la regla de siempre.
--
-- Las otras funciones que llaman las rutas de `apps/web/lib/rutas-cron.ts` ya tenían el permiso (visto en producción el 2026-12-24).
-- CÓMO VERIFICAR. pnpm pruebas:empresas-aliadas (la corrida con la llave de servicio, y su control sin el permiso).
-- CÓMO SE PEGA. Entera, en cualquier orden respecto de la web. Se puede pegar dos veces. Antes, mira qué bajas vencidas aplicaría:
--   select nombre, baja_el from retail.empresas where activo and baja_el <= retail.fn_hoy_lima();
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

revoke all on function retail.fn_aplicar_bajas_de_aliadas() from public, anon, authenticated;
grant execute on function retail.fn_aplicar_bajas_de_aliadas() to service_role;

select 'QUEDÓ BIEN' as resultado;
