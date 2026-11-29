## 🧪 Pruebas de navegador de los caminos del dinero (2026-11-29, ADR-0723) — check informativo en el CI, sin migración; rama `claude/pruebas-dinero-ci-8d690e`

### Hecho

- [x] Cinco pruebas en `apps/web/e2e/`: vender en efectivo con boleta, vender a 375 px con Yape y efectivo, devolver con nota de
  crédito, trasladar del Taller a Trujillo y cerrar la caja. Cada una mira la base y las 30 invariantes de `/chaos` antes y después.
- [x] Comprobantes al Lucode falso del ADR-0378 (nada llega a SUNAT): cada boleta y nota de crédito tiene que salir una sola vez.
- [x] Candados: solo localhost, nunca la base local compartida fuera del CI; capturas y trazas solo si falla.
- [x] Job «Caminos del dinero (navegador)» en `ci.yml`, fuera del ruleset, solo en PR y solo si `scripts/ci/caminos-del-dinero.mjs`
  ve tocado algo que usan Vender, Caja, Devoluciones o Traslados (79 de los últimos 100 PR).
- [x] Contador de rojos: `node scripts/ci/rojos-caminos-dinero.mjs --desde <fecha>`.

### Sin hacer (dicho sin adornos)

- [ ] **A los 14 días de fusionado:** correr el contador, clasificar cada rojo (falso o real) en la tabla del ADR-0723 y que Felipe
  decida si pasa a obligatorio (propuesta: al menos 10 corridas y como máximo 1 rojo falso). Si sí: sumarlo a `main-protegida` y
  abrir su `if:` a `merge_group`.
- [ ] **Decisión de Felipe:** la frase «Sale a SUNAT con la siguiente venta o al abrir Comprobantes» al aprobar una devolución promete
  más de lo que hace: el barrido de la cola solo toma un comprobante pendiente con más de 2 minutos de creado.
- [ ] **Decisión de Felipe:** el seed le da a Trujillo la misma serie B001 que a Lima (su primera boleta choca) y no trae serie de nota
  de crédito. Las pruebas lo rodean; arreglar el seed afecta a todas las bases locales.
- [ ] **Sin cubrir todavía:** cambios, apartados, factura con RUC, tarjeta, nota de venta y lo que se cobra desde una terminal de
  ventas (las pruebas entran como Admin, que firma sin la lista de turno de Dynamic).
