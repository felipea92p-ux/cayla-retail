## 🧾 El reparto por proveedor desempata la primera compra por orden de llegada (2026-12-05) — migración `20261205150000`, PEGADA el 2026-12-05; rama `claude/reparto-desempata-por-orden`

`retail.fn_proveedor_reparto_de(uuid, timestamptz)` (ADR-0521 act. c, ADR-0622) es lo que Compras ▸ Proveedores sabe de cada proveedor.
Dentro arma `costo_inicial`: por talla, el `costo_anterior` de la primera fila de `costo_historial`, el costo que tenía antes de su primera
compra. Con él valúa la carga inicial (la fila «carga») y, si no hay otro dato, una recepción. Elegía esa fila por `created_at` y desempataba
por `id`, un uuid al azar; si la primera compra trae dos líneas de la talla, las dos filas empatan y el costo podía salir del medio de la compra.

- [x] **La función.** `order by ch.variante_id, ch.created_at, ch.id` → `order by ch.variante_id, ch.orden`
  (`20261107202000_rendimiento_reparto_por_proveedor.sql:94-99`). Un reemplazo anclado (ADR-0377) de esa sola línea sobre la definición viva:
  no pisa nada más, se niega si el ancla no aparece exactamente una vez y, pegado otra vez, no hace nada. Misma firma, misma seguridad
  (security definer; ni `authenticated` ni `anon` la ejecutan). DECIDÍ / DESCARTÉ / SE ROMPE SI, en el encabezado de la migración: la regla
  es la de `20261205143000` y ADR-0734 (decisión 8), `orden` solo, porque desempatar la hora por `orden` no arregla dos compras que se cruzan.
- [x] **La prueba** `pnpm pruebas:proveedor-reparto-desempate` (en `PRUEBAS`, junto a `pruebas:proveedor-reparto`): una talla a 15 cuya
  primera compra trae 10 a 20 y 10 a 30 en UNA transacción, escrita por `fn_recalcular_costo_variante`; el mismo empate con la segunda fila
  en el uuid menor; dos compras que se cruzan; una talla sin libro; el reparto de un proveedor y el de todos; seguridad; pegar dos veces;
  el ancla ausente. Con la función de antes: 5 rojos (la carga de 20 prendas vale 400 donde debe valer 300); con la nueva: 12 de 12.
- [x] **El otro lector del libro en la misma función no empata:** el costo de una recepción (`… where h.movimiento_id = m.id order by
  h.created_at limit 1`, línea 118) filtra por `movimiento_id`, que es único en `costo_historial` (`costo_historial_movimiento_id_key`).
  Hay como mucho una fila; el `order by` no decide nada.
- [x] **Cuánto mueve en producción** (solo lectura, 2026-12-05): cuerpo vivo con md5 `4c2f1fed6dc6bd74f4655d8b3bbeb353`, igual al de main
  (sin parches vivos), y el ancla aparece una vez. De 1,380 filas y 1,045 tallas con libro, en 0 la primera fila por hora es otra que la
  primera que llegó, y 0 empatan en su primera hora: **no cambia ninguna cifra del reparto.** Cambia lo que venga.
- [x] **Ensayado en una base privada** con todas las migraciones y el seed: antes del arreglo, md5 `4c2f1fed…`; después, `a4499b15e38c6fdef99df8eafffc1d88`,
  igual pegándola dos veces; la verificación del encabezado da `t`. `pruebas:proveedor-reparto`, `pruebas:proveedor-prendas-origen` y
  `pruebas:proveedores-ventas-diarias`, en verde antes y después (ver el pendiente de abajo: no corren esta función).
- [x] **PEGADA en producción el 2026-12-05** (Claude, por el conector de Supabase, con la orden de Felipe): una parte. Antes, md5
  `4c2f1fed…` y el ancla una sola vez. Un ensayo en un solo lote que terminó en excepción (no dejó nada) comparó el reparto completo antes y
  después: 14,614 filas, 0 diferencias y la carga inicial igual (S/ 128,909.33). Después: md5 `a4499b15e38c6fdef99df8eafffc1d88`,
  verificación `t`, sigue security definer y ni `authenticated` ni `anon` la ejecutan; `fn_proveedor_reparto()` responde con las mismas
  14,614 filas. Casilla «SQL pegado en producción» marcada en #2105.
- [ ] **Las tres pruebas del reparto no prueban el reparto que corre (hallazgo, 2026-12-05):** `proveedor_reparto.mjs`,
  `proveedor_prendas_origen.mjs` y `proveedores_ventas_diarias.mjs` pegan `20261026194000` al empezar su transacción, y eso devuelve
  `fn_proveedor_reparto()` y las tres lecturas de proveedor a su versión del 26 de octubre, anterior a ADR-0622. Ninguna llama a
  `fn_proveedor_reparto_de`, el motor que usa producción desde el 2026-11-07. Lo que prometen (en toda la base, lo vendido y el stock de los
  proveedores de una variante suman lo real) no está vigilado sobre la versión viva. Arreglo: que corran contra la función que deja la base
  (sin repegar la vieja) o que repeguen `20261107202000` y lo que vino después.
- [ ] **Resumen tiene el mismo empate (hallazgo, 2026-12-05; consultado en vivo):** `fn_resumen_variantes` y `fn_resumen_comparacion`
  arman `costo_hist` con `ultimo` = el `costo_resultante` por `created_at desc, id desc` y `cadena_rota` = `lag(…) over (… order by
  created_at, id)` (la regla nació en `20260924030000_ledger_fuente_unica.sql:409-410`). Con dos líneas de la misma talla en una compra y los
  uuid al revés, `ultimo` sale 20 en vez de 25 y la cadena parece rota. La talla se marca **«alterado»** (alguien movió el costo por fuera)
  cuando su costo es oficial. Arreglo: `orden` en los dos. De paso, revisar `fn_costo_de_la_prenda`, que agrupa el libro por `created_at`
  (toma la hora compartida como «una compra»): ahí el empate es a propósito, pero dos compras que se cruzan se ordenan por hora.
