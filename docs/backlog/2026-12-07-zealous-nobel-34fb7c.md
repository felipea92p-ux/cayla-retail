## 🧾 Al deshacer una tanda, el costo descartado ya no vuelve a entrar (2026-12-07) — rama `claude/zealous-nobel-34fb7c`

- [x] Confirmado en un Postgres desechable y decidido el negocio: vuelve el costo de antes **solo** si el motivo fue «Precio o costo».
- [x] Migración `20261207204000` + `pnpm pruebas:costo-descartado-al-deshacer` (en el CI). ADR-0735, actualización 2026-12-07.
- [x] La hoja, al volver de «Precio o costo», dice con cuánto habían entrado, lo ofrece y la guía pide el costo sin exigirlo.
- [ ] **No está en producción.** Orden: publicar la pantalla y después pegar `20261207204000`.
- [ ] Después de pegar: refrescar el diccionario (columna `despacho_conteos.costos_reemplazados`), `pnpm datos:generar:produccion`.
- [ ] Sin verificar, aparte: un costo por talla y color que haya dejado un cierre anterior (envío reabierto) ganaría sobre el costo escrito al
  llevar; y deshacer no revierte un cambio de precio de venta hecho en la misma hoja.
