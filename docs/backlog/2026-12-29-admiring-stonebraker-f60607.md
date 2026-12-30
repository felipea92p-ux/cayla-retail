## Mis compras: la portada, la mesa y sus hojas (2026-12-29, ADR-0782) — con migración; rama `claude/admiring-stonebraker-f60607`

- [x] La portada, la lista con sus pestañas, la mesa, mandar a todas las tiendas en una hoja, el cierre, «Me dieron plata» y «Otro gasto».
- [x] Corregir una compra por bolsa, con su rastro, y las bolsas de un envío anulado que vuelven a «Falta mandar».
- [x] Probado en el navegador a 1440 y 375 px, claro y oscuro; `/chaos` con la semilla 782; las guías al día.
- [ ] **POR PEGAR en producción (espera el OK de Felipe):** `20261230022000_corregir_compra_por_bolsas.sql`, tres partes por separado. Después,
      refrescar el diccionario (`pnpm datos:generar:produccion` y `pnpm datos:comparar`).
- [ ] **Sin probar:** Safari y un iPhone de verdad, y una foto tomada con la cámara del teléfono.
- [ ] Tres cambios de `/formidable` que esperan a Felipe: los círculos de «Por mandar», «Usar el 0416» y la plata sin confirmar de rondas anteriores
      (`docs/formidable/compras-mis-compras.md`).
- [ ] `/compras/mi-plata/compra` (anotar prenda por prenda) sigue en pie y nada la enlaza: decidir si se borra.
