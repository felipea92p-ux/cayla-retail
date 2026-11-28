## 🧺 Compras por bolsa (2026-11-28, ADR-0721) — maqueta aprobada, sin construir; rama `claude/simplificar-compras-6b111f`

### Hecho

- [x] Diagnóstico en producción (solo lectura): registro tardío, recepciones sin aviso, uniones a mano y «Mandar a la tienda» pendiente.
- [x] Maqueta aprobada: `docs/maquetas/compras-por-bolsa-2026-11/` (celular de Compras y Recibir sobre capturas reales).
- [x] Dos rondas de prueba ciega con compradora y colaboradora simuladas; lo que trabó quedó corregido.

### Sin hacer (dicho sin adornos)

- [ ] **Paso 1, apunte y fardos:** «Apuntar una bolsa», reparto por tienda, pago Ahora/Después con lo pendiente, sticker sin repetir y
  «Mandar los fardos» (uno por tienda). La tienda ve las bolsas «Por salir». Necesita migración: espera el OK de Felipe para producción.
- [ ] **Paso 2, Recibir:** la fila del fardo, la franja de bolsas en el contador y lo contado ligado a su bolsa y su proveedor.
- [ ] **Paso 3, costo y cierre:** «Costo de una, según el ticket» con «Ver el ticket», y el cierre por bolsa con lo que falta a «Nos debe».
- [ ] **Decidir con `/rigor`** cómo se guarda la bolsa (reusar papel, envío y llegada, o tabla propia) antes de la primera migración.
- [ ] **Probar con personas reales:** una compradora en Gamarra y una colaboradora de TRU (ADR-0350, `/formidable`).
- [ ] **Arranque:** solo en TRU; stickers numerados comprados y pegándose antes de activar la franja; «Sin aviso» intacto.
- [ ] Visto de paso, en la pantalla de hoy: en el contador de un envío, «Contando» se monta encima de «Salió» en la barra de pasos.
