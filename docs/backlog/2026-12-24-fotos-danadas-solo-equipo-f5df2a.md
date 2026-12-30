## 📷 Subir la foto de una dañada pide el mismo permiso que registrarla (2026-12-24, ADR-0775) — migración `20261224192000`; rama `claude/fotos-danadas-solo-equipo-f5df2a`

- [x] La política pregunta lo mismo que `registrar_foto_danada`. Probado con el código de la pantalla contra Storage local: líder, integrante de la
      sede, terminal, integrante de otra sede, cuenta de Dynamic y sin sesión; y en la base, con once rutas que no son de ninguna dañada.
- [x] `pnpm pruebas:puerta-de-cada-funcion` vigila las subidas de los diez buckets de Retail. Sale roja si se quita la pregunta a propósito.
- [x] `EN_CAMINO` de esa prueba, vacía: `campanas_firma` es pública con su motivo y `fn_historial_prenda` ya tiene su puerta.
- [x] `20261224192000` pegada en producción el 2026-12-24 (allá, `20261224195114`), con el OK de Felipe. Nada más cambió, y con 48 cuentas sube quien
      puede registrar y nadie más.
- [x] La «Deriva diaria» (ADR-0251) compara también las políticas de archivos de Retail: `20261224200000` (`docs/backlog/2026-12-24-happy-kare-ab0fe5.md`).
- [ ] Menor: las otras cuatro subidas de `20261015222000` piden «es del equipo». Si se quiere que pidan el módulo y la sede de su pantalla, es este
      mismo patrón.
