## 💳 El lote de tarjeta de Izipay junta todas las tiendas (2026-12-23, ADR-0629) — solo web, sin migración; rama `claude/izipay-lote-de-tarjeta`

- [x] El abono grande del día se compara con la tarjeta de todas las tiendas (lunes: viernes a domingo), con la comisión de la tarifa ± 1 punto.
- [x] Los abonos chicos de una sola tienda siguen calzando al céntimo, también cuando son solo QR.
- [x] Si no calza: sin botón, con cuánto hay anotado, cuánto llegó y si sobra o falta.
- [x] Probado con datos inventados (pruebas y navegador en claro, oscuro y 375 px).
- [ ] **De las ventas, no del código:** en varios días de diciembre el banco recibió más de lo que el ERP tiene anotado con tarjeta: revisar ventas
      con tarjeta anotadas como otro medio o sin anotar.
- [ ] **Sin hacer:** `/chaos` completo contra la base local (no cambió ninguna función de la base).
