## 🧾 Al deshacer una tanda, el costo descartado ya no vuelve a entrar (2026-12-07) — rama `claude/zealous-nobel-34fb7c`

- [x] Confirmado en un Postgres desechable y decidido el negocio: vuelve el costo de antes **solo** si el motivo fue «Precio o costo».
- [x] Migración `20261207204000` + `pnpm pruebas:costo-descartado-al-deshacer` (en el CI). ADR-0735, actualización 2026-12-07.
- [x] La hoja, al volver de «Precio o costo», dice con cuánto habían entrado, lo ofrece y la guía pide el costo sin exigirlo.
- [ ] **No está en producción.** Se pega antes de fusionar: `20261207204000` y después `20261207215000`.
- [ ] Después de pegar: refrescar el diccionario (columna `despacho_conteos.costos_reemplazados`), `pnpm datos:generar:produccion`.
- [x] Un costo por talla que dejó un cierre anterior (envío reabierto) ya no le gana al que se escribe al llevar: `20261207215000`,
  decidido «lo que escribes manda» (ADR-0735, actualización 2026-12-07 b).
- [ ] **Tampoco está en producción.** Se pega después de `20261207204000`.
- [ ] La hoja no muestra que una talla tiene costo propio: si no se escribe nada, entra con el suyo aunque la caja diga otro.
- [ ] Sin verificar, aparte: deshacer no revierte un cambio de precio de venta hecho en la misma hoja.
