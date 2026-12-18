## 🚚 Dar de baja la guía, el auto o la moto sin datos, y la hoja y el papel sin espacio perdido (2026-12-17, ADR-0748 act. d) — rama `claude/guia-remision-baja-y-distribucion`

- [x] «Dar de baja» una guía aceptada (se anota; la baja se hace en SUNAT Operaciones en Línea) y «Emitir otra guía» con el número siguiente.
- [x] «Cómo viaja» en tres: empresa, auto o moto propio (sin placa ni conductor), camioneta o camión (placa y conductor lado a lado).
- [x] Tarjetas de 56 px, el nombre corto de la empresa, el pie en una fila, el papel con 20 mm de margen y la hoja A4 entera en pantalla.
- [x] `20261217224000` PEGADA en producción el 2026-12-17 con el OK de Felipe, en sus dos partes (`execute_sql`). Verificada: las 5 funciones y los 3 `check` con la misma huella que la base local (`reservar_guia_remision(15)` `94aa1df97c`, `registrar_baja_guia_remision` `f026b38810`), una sola reserva, anónimo sin permiso.
- [ ] Corregir T003-1 en producción: sale como T003-2; confirmar el QR de la constancia e imprimirla en la tienda (de la rama anterior).
- [ ] Refrescar la foto de producción de `docs/datos/` con las tablas de las guías (`pnpm datos:generar:produccion`): hoy no están en el diccionario.
- [ ] `tema:auditar` de la hoja, de la hoja de baja y de la pantalla de imprimir, en claro y en oscuro.
- [ ] `/chaos` de la hoja «Dar de baja» (la base ya la hace idempotente y frena otra sede: caso 17 de `guia_de_remision_traslados.mjs`).
