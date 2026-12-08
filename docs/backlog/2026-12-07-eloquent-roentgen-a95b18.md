## 🧪 Chaos: INV-03 salía «ciega» en la autoprueba (2026-12-07): solo `scripts/chaos/`, sin migración; rama `claude/eloquent-roentgen-a95b18`

Visto al atacar Recibir ▸ «Llegó sin aviso» con `/chaos`: `node scripts/chaos/invariantes.mjs --autoprueba --solo INV-03` daba «✗ CIEGA».

- [x] **Causa, confirmada en la base local** (solo lectura): `corrompe` tomaba `select ctid from retail.venta_items limit 1`. Esa línea
  era de una venta completada y no caía en ninguna excepción, pero ya estaba descuadrada (vendió 1, con 2 salidas). Al sumarle 1, la
  corrupción la cuadraba (2 = 2): la violación de antes desaparecía y no aparecía ninguna nueva.
- [x] **Arreglo:** `corrompe` elige una línea vigilada que hoy cuadra: de una venta completada, que no es pieza de liquidación y cuyas
  salidas suman su cantidad. Como `cantidad > 0`, esa línea tiene salidas, y las excepciones del pedido web y de la prenda por
  regularizar (solo valen sin salida) no la tapan. Sin una línea así, la corrupción no toca nada y la autoprueba dice «sin datos»
  (probado con un filtro imposible). El `sql` de la invariante no cambió.
- [x] **Verificado contra la base local:** `--solo INV-03` da «✓ detecta». La autoprueba completa da 19 de 30 vivas, 11 sin poder
  probarse y 0 ciegas. El modo normal da el mismo `--json` que la versión de main. `invariantes.test.mjs`: 19 en verde.
- [ ] **La línea rota de la base local** (una línea de una venta del 2026-11-04; su id, en las notas de la sesión, no en el repo): una fila de `prendas_por_regularizar` marcada
  «PRUEBA LOCAL rediseño» se colgó el 2026-11-29 de esa línea, que ya tenía su salida. Al regularizarla el 2026-11-30 («ya registrada»,
  otra prenda), salió una segunda unidad con el mismo `venta_item_id`. Parece armada a mano, pero hay que ver si `regularizar` deja que
  una línea que ya descontó vuelva a descontar. Es stock: lo decide Felipe.
