## 🔎 Auditoría de Taller, Inventario, Ventas y Compras y sus cinco primeros arreglos (2026-11-28, ADR-0719) — PR #2057 fusionado y las 5 migraciones pegadas en producción el mismo día

Informe completo: `docs/AUDITORIA-2026-11-28-taller-inventario-ventas-compras.md` (103 hallazgos: 6 altos, 49 medios y 48 bajos).

### Hecho

- [x] **N.º 1, anular una venta con la prenda dañada** (`20261128161000`): entra a la cuarentena y a Dañadas como en una devolución; la
  pérdida se cuenta al resolverla; una dañada de CLAURE deja el Diario de CAYLA en 0. Prueba nueva
  `pruebas:anular-venta-danada-a-cuarentena` (16/16, sumada al CI). Probado a 375 px en /devoluciones: la pantalla dice «La prenda quedó
  en Dañadas» y la base guarda la entrada `anulacion_venta` y la fila de Dañadas.
- [x] **N.º 2 y 45, la prenda de un APT y el vencimiento diario** (`20261128162000`): `liberar_apartado` rechaza con
  `apartado_de_separacion`; Existencias muestra «Liberar en Apartados», que abre el APT; el barrido aísla cada apartado y manda a Sentry
  los que no pudo vencer. `separaciones` 108/108. Probado a 375 px.
- [x] **N.º 3, lo pagado a un servicio tapaba la deuda con el otro** (`20261128163000`): Por pagar cuenta solo los papeles del servicio
  actual; cambiar de servicio se frena (`servicio_con_papel_anulable`) solo si el papel de antes se puede anular. `produccion-pagar-servicio`
  23/23.
- [x] **N.º 4, «Ajustar lo que queda» con decimales** (solo web): `redondearCantidad` en `lib/insumos-reglas.ts`, comparado contra
  `numeric` de Postgres en 3 001 casos. `produccion-regularizar-lotes` 17/17 con el caso A7.
- [x] **N.º 9, 10 y 31, compras** (`20261128164000` y `20261128165000`): `anular_compra` rechaza con `compra_con_mercaderia`; nace
  `fn_numero_comprobante_clave` (la regla de SIRE); candado por comprobante en compra rápida; índices únicos por la clave, en una migración
  que aborta y lista los repetidos. INV-14 mira también lo recibido antes. Gastos y Activos muestran su frase si el índice los frena.

### Pendiente

- [x] ~~**Pegar en producción, con el OK de Felipe**~~: pegadas el 2026-11-28 después de fusionar, en orden y con candado de huellas
  (24 de 24 iguales al CI). El diccionario se refrescó en el mismo cierre: ya están `fn_anulacion_a_danadas`,
  `fn_apartados_de_separaciones`, `fn_vencer_separaciones_resumen`, `fn_servicio_exigir_sin_papel_anulable`, `fn_numero_comprobante_clave`
  y los dos índices por la clave.
- [ ] **Ajeno a esta auditoría, visto al refrescar el diccionario:** `fn_quien_se_la_llevo` (`20261127150000`, ADR-0713, PR #2049) no está
  en producción (su gráfico cuenta por quien anotó, como antes), y `compra_bolsas` (ADR-0721) está en producción, vacía, sin migración en
  main: su rama tiene que llegar a main con esa migración tal cual se pegó.
- [ ] **Lo que ya pasó en producción no se arregla solo** (decide Felipe): anulaciones dañadas viejas sin movimiento (la prenda está en la
  tienda fuera del stock), APT ya trabados con su adelanto y comprobantes repetidos por ceros (si hay, la 165000 no se crea hasta
  resolverlos).
- [ ] **Saldo a favor con un servicio pagado sin trabajo** (N.º 3 con papel ya pagado, y N.º 13): hoy no se ve en ningún lado.
- [ ] **La prenda de un pedido entre tiendas** todavía se puede soltar desde Existencias (misma clase de puerta que el N.º 2, no pedida).
- [ ] Opcional: `ajustar_lote_usado` podría comparar `round(p_queda_que_vio, 3)` como defensa extra (migración reservada 20261128170000,
  sin usar).
- [ ] **Sin probar en el navegador:** el freno de «Cambiar quién» en una orden (N.º 3), «Ajustar lo que queda» (N.º 4) y Compras entera
  (el servidor de la auditoría se cayó a mitad). Sus pruebas de Postgres y Vitest sí están en verde.
- [ ] **Los otros 98 hallazgos del informe.** Los baratos que conviene sumar a la próxima tanda: N.º 19, 12, 43, 7 y 83.
