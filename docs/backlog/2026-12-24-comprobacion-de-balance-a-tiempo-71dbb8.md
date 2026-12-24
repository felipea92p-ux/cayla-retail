## ⚖️ La comprobación del Balance por debajo del corte de 8 s (2026-12-24, ADR-0777) — rama `claude/comprobacion-de-balance-a-tiempo-71dbb8`

- [x] `fn_conciliacion_contable` y las seis funciones que usa preguntan por conjunto y arman el libro del dinero una vez
      (`20261224194000_la_comprobacion_del_balance_a_tiempo.sql`). Mismas cifras: `pnpm pruebas:comprobacion-de-balance-a-tiempo`.
- [x] La página pide primero la comprobación de hoy y después los cierres con los que compara; ya no pide el estado de resultados del mes para el aviso de
      los sueldos ni para saber si la cuenta ve la planilla.
- [ ] **POR PEGAR `20261224194000` en producción** (al 2026-12-24 no está), con las tiendas cerradas y el OK de Felipe. El orden: `verificar-20261224194000-cifras.sql`,
      la migración, `verificar-20261224194000.sql` y otra vez la de cifras, que tiene que dar lo mismo. La web funciona antes y después.
- [ ] Al día siguiente de pegarla, abrir Balance y mirar en los registros cuánto tardó `fn_conciliacion_contable` (lo calculado: 1,3 a 1,5 s sola).
- [ ] Refrescar el diccionario de datos en el siguiente volcado (tres funciones internas nuevas, ninguna tabla).
- [ ] **Balance todavía arma el diario del mes en tres consultas**: la comprobación, `fn_balance_general` y `fn_balance_por_tienda`. Una lectura por partes, como
      la del Resumen (ADR-0661), lo dejaría en una. Medido en local: 304 + 167 + 211 = 682 ms de procesador; juntas serían unos 380. Llevado a producción, cerca
      de 1,2 s menos por apertura. Pide partir la comprobación y el Balance general en su `…_de` con el diario ya armado, una función que devuelva las tres, y
      que la web sepa leer las sueltas si esa falla. Es lo que más ayudaría con dos Resúmenes a la vez, donde todavía puede cortarse (no está probado).
- [ ] **Decisión de Felipe:** 14 recepciones tienen dos líneas de factura, 11 de ellas con costos distintos. Para explicar una diferencia de mercadería, la
      comprobación toma una de las dos sin orden (`ci_papel`, en `fn_bal_causas_mercaderia`). No mueve el Balance ni dice si cuadra, y hoy no cambia nada; en un
      corte anterior a esas facturas, el monto de esa explicación saldría al costo de una sola línea. Estaba así antes de ADR-0777 y no se tocó.
