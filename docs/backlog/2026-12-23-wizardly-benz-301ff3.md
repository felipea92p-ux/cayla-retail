## 🏦 «Subir extracto» no vuelve a contar lo ya depositado (2026-12-23, ADR-0629) — solo web, sin migración; rama `claude/wizardly-benz-301ff3`

- [x] Izipay: las líneas del banco usadas por un depósito anotado no se ofrecen a otro cobro; lo que no calza queda en duda y se dice.
- [x] Vendemás: sin botón cuando lo que falta pasa de la comisión normal.
- [x] Segundo depósito de la misma fecha en la misma hoja abierta: se guarda (la marca es de lo que se manda).
- [x] Los depósitos anotados se leen filtrados y por páginas (pasadas las 1.000 filas del libro de dinero se perdían).
- [x] Probado con datos inventados: pruebas, y en el navegador en claro, oscuro y 375 px; lectura fallida, error al guardar y doble clic.
- [x] ~~**Espera a Felipe:**~~ aprobado y hecho en `docs/backlog/2026-12-23-izipay-lote-de-tarjeta.md`. Lo que decía: en un extracto real, un lote «PAGO IZIPAY» con un código común junta la tarjeta de todas las tiendas y los lotes con
      código de una tienda son QR en lote. La hoja supone un lote de tarjeta por tienda, así que hoy no ofrece ninguno. Cambiar la regla es suyo.
- [ ] **Sin hacer:** `/chaos` completo contra la base local (no cambió ninguna función de la base).
- [ ] Guardar en cada depósito qué líneas del extracto usó, para no tener que deducirlas.
- [ ] Menor: si la tabla se pega del más antiguo al más nuevo, la hoja avisa en falso que faltan movimientos (ya pasaba antes).
