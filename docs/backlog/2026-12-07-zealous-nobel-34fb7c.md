## 🧾 Al deshacer una tanda, el costo descartado vuelve a entrar (2026-12-07) — rama `claude/zealous-nobel-34fb7c`

- [x] Confirmado en un Postgres desechable. Prueba en rojo: `scripts/pruebas/costo_descartado_al_deshacer.mjs` (todavía fuera de
  `package.json` y del CI; entra con la migración).
- [ ] **Decidir (negocio): al deshacer, ¿qué pasa con el costo guardado en el envío?** (1, recomendada) vuelve el de antes solo si el motivo
  es «Precio o costo»; (2) vuelve siempre; (3) se queda como hoy y la pantalla lo avisa.
- [ ] Después de decidir: migración que parcha `corregir_salida`. Sumar `costos_prendas` dentro de su `update` de `despacho_conteos`: la
  prueba de ADR-0735 rechaza una función que contenga el texto «set costo».
- [ ] Si se borra el costo: la hoja de «Llevar al stock» tiene que pedirlo al volver de corregir. En un envío sin guía hoy deja confirmar
  con la caja vacía.
- [ ] Sin verificar, aparte: una clave de costo por talla y color que haya dejado un cierre anterior (envío reabierto) ganaría sobre el
  costo escrito al llevar; y deshacer no revierte un cambio de precio de venta hecho en la misma hoja.
