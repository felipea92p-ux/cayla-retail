## 🏷️ Prendas en consignación de BHKM (2026-12-21) — análisis, nada construido; rama `claude/cayla-consignment-labeling-36db4c`

Análisis y decisiones de negocio de Felipe en `docs/investigacion/2026-12-21-prendas-en-consignacion-bhkm.md`.

- [x] Decisiones de Felipe: 100 % al dueño, CAYLA pone el IGV (confirmado con el número), descuento lo asume el dueño, saldo acumulado que se paga al venir, etiqueta «BHKM» con categoría, talla, color y precio, devoluciones y cambios como cualquier prenda, pérdida a precio de etiqueta y nada suma a las cifras de CAYLA.
- [ ] OK de Felipe al camino A («Prenda BHKM»: una fila por prenda física, fuera del catálogo y del stock).
- [ ] Contador: qué papel respalda el pago a BHKM, si el IGV asumido es gasto (64x) y si la deuda va a la 46 o a la 47 (antes del paso 2).
- [ ] Paso 1: etiquetar e imprimir (tablas, `etiquetar_prendas_consignadas`, Recibir ▸ BHKM, el papel con «BHKM»).
- [ ] Paso 2: vender y la plata, juntos (parche de `registrar_venta`, `fn_asientos_consignacion`, `fn_item_no_es_de_cayla` en 31 funciones). Antes de la primera venta de BHKM y antes de cerrar el mes.
- [ ] Paso 3: devoluciones, cambios y anulaciones.
- [ ] Paso 4: pagar (efectivo del cajón o transferencia), liquidación, devolver al dueño y marcar perdida.
- [ ] Paso 5: el conteo y el cuadre de piso reconocen un código BHKM.
- [ ] Coordinar con el PR #2164 (estación de etiquetas y ayudante de Windows) si sigue abierto al tocar `components/impresion`.
