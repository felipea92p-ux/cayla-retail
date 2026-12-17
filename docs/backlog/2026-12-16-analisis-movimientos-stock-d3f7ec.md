## 2026-12-16 · Recibir: una prenda contada se queda en su línea (ADR-0749)

- [ ] Aplicar `supabase/migrations/20261217004000_prenda_sigue_en_su_linea_de_recibir.sql` en producción (con el OK de Felipe) y
      refrescar el diccionario (`pnpm datos:generar:produccion`).
- [ ] «Ajustar stock» sobre una prenda que acaba de entrar por un envío abierto no avisa que se corrige en Recibir (así quedó la
      Vestido Diva contada dos veces en ENV-000049). Decide Felipe si se avisa ahí.
