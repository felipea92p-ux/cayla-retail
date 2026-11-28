## 🏬 Apartar pregunta «¿Estás en …?» (2026-11-28, ADR-0720 act. b) — construido, función en producción; rama `claude/apartar-aviso-de-sede`

### Hecho

- [x] La pregunta en Apartar, con su candado al cobrar, el «Sí» recordado el día y «Cambiar a …» (PR #2068).
- [x] `fn_mi_sede_de_partida` (`20261128225000`) pegada en producción el 2026-11-28 a las 23:12 UTC, con el OK de Felipe. Su huella
      es la misma del repo, `authenticated` puede llamarla y `anon` no.

### Pendiente

- [ ] **El diccionario:** la foto de producción (`docs/datos/generado/retail_foto.json`) es de las 19:27 UTC del 2026-11-28, antes de
      la función. `pnpm datos:comparar` la marca «no está en la foto» hasta el próximo refresco (`generado/COMO-REFRESCAR.md`). En
      producción ya está.
- [ ] **`tema:auditar` y `guias:recorrer`** de `/vender/apartados`: piden la base local con una sesión. La pregunta solo usa piezas del
      sistema, y en el arnés se miró en claro y en oscuro.
- [ ] **Decide Felipe:** ¿la misma pregunta al ajustar el stock o al vender en otra tienda? APT-TRU-0007 empezó con un ajuste de
      «reposición» en Trujillo. Esta vez solo se pidió «al apartar».
