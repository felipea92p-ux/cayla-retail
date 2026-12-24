## ⏱️ Balance y Resumen por debajo del corte de 8 s (2026-12-24, ADR-0774) — rama `claude/eloquent-hugle-be78b4`

- [x] El diario del mes en curso se arma una vez en Balance y en la lectura del mes del Resumen, y armarlo cuesta menos
      (`20261224171000_el_diario_del_mes_una_vez.sql`). Mismas cifras: `pnpm pruebas:diario-del-mes-una-vez`.
- [x] El cuadre con Ventas y el costo estimado del Resumen, con menos trabajo repetido (misma migración).
- [x] La web no vuelve a pedir el balance ni el estado de resultados cuando la lectura del mes se cayó (`fallaDelGrupo`).
- [x] **`20261224171000` pegada en producción el 2026-12-24 a las 13:52**, en sus tres partes, porque Felipe lo pidió en ese momento (con cajas
      abiertas; ningún error). Balance, estado de resultados, cuadre y costo estimado al 23 de diciembre: idénticos antes y después.
- [ ] Al día siguiente de pegarla, mirar en los logs si alguna lectura de Finanzas pasó de 4 s al abrirse varias a la vez.
- [ ] Refrescar el diccionario de datos en el siguiente volcado (dos tipos y dos funciones internas nuevas, dos índices).
- [x] **La comprobación de Balance (`fn_conciliacion_contable`) no termina en 8 s en producción**, ni pidiéndola sola (medido el 2026-12-24, solo
      lectura): la página dice que no se pudo leer y no se sabe si cuadra. Pregunta el dueño y el costo de cada movimiento, uno por uno
      (`fn_bal_stock_lineas`, `fn_bal_causas_mercaderia`). La página la pide dos veces: hoy y al cierre del mes anterior.
      **Resuelto en ADR-0777** (`20261224194000`, por pegar; ver `2026-12-24-comprobacion-de-balance-a-tiempo-71dbb8.md`).
- [x] La página de Balance arma el diario del mes en cuatro consultas (`fn_balance_general`, `fn_balance_por_tienda`, `fn_estado_resultados`,
      `fn_ajuste_costo_estimado_por_sede`). Las dos últimas ya no se piden (ADR-0777); juntar las que quedan en una lectura por partes, como la del
      Resumen (ADR-0661), sigue en el backlog de esa rama, con lo que ahorra.
