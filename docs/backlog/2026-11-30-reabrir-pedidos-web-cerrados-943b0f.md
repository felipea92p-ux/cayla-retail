## ⏳ Pedidos web: dar más tiempo y volver a abrir (2026-11-30, ADR-0724) — migración `20261130142000` EN PRODUCCIÓN (2026-11-30); rama `claude/reabrir-pedidos-web-cerrados-943b0f`

- [x] Base: `prorroga` + `prorroga_estado` en `pedidos_web`, `pedido_web_prorrogas` (constancia que no se borra), `aplazar_pedido_web` y
      `reabrir_pedido_web`, y los 12 relojes sumando el extra. `pnpm pruebas:pedidos-web-mas-tiempo` 15/15 y el motor 45/45 con la
      migración puesta (más ERP, cobrar, entregar, anular, bolsa, avisos y puntos del club en verde).
- [x] Web: «Dar más tiempo» en la ruta del pedido y su paso en la hoja, «Volver a abrir» en un vencido, la historia del tiempo extra y el
      aviso con «Avisarle» por WhatsApp. La lista y el detalle leen `pagar_hasta` y `recoger_hasta` de la base. `lib/pedidos-web-mas-tiempo-reglas.ts`
      con su prueba (13); suite de la web 169.393 en verde. Guía interactiva y huella al día.
- [x] Visto en el navegador con un pedido inventado (sin base): escritorio 1280/1440 en claro y 375 px en oscuro.
- [x] `/milimetro auditar /tienda-web/pedidos` (2026-11-30): 0 graves, 1 media corregida (el error de la hoja, sobre los botones), 1 leve. Informe en `docs/milimetro/auditorias/2026-11-30-pedidos-web-mas-tiempo.md`.
- [x] **Pegada `20261130142000` en producción** (2026-11-30, conector de Supabase, OK de Felipe): `verificar-20261130142000.sql` con las 11 filas
      en `ok`, y la lista de los 26 pedidos reales responde igual que antes.
- [ ] **Sin probar de punta a punta con un pedido real** (cuando se publique el ERP): dar
      un día más a un pedido por confirmar y reabrir uno vencido, y mirar «Mis pedidos» del cliente en la tienda online.
- [ ] **Decisión de Felipe:** ¿7 días es el tope para reabrir un vencido? (`fn_pedido_web_por_que_no_reabrir`, una línea).
- [ ] `guias:recorrer` de `tienda-web.pedidos` cuando la base local tenga un pedido web (hoy declara `sinDatos`).
