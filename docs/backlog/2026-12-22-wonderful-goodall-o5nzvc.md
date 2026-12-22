## 🔁 Cambios: el medio de la diferencia, como en Vender (2026-12-22) — solo web, sin migración; rama `claude/wonderful-goodall-o5nzvc`

- [x] El combo pasó a las fichas de la hoja de cobro, en el cambio de una prenda y en la tanda. Probado en local a 1440 y 375 px y en oscuro: un
  cambio con S/ 75.00 de diferencia por Yape quedó con `metodo_pago_diferencia = 'yape'` y su boleta nueva.
- [ ] **Espera a Felipe: partir la diferencia entre dos medios** (parte en efectivo, parte en Yape). Hoy `retail.cambios` guarda UN medio
  (`metodo_pago_diferencia`) y UNA cuenta (`cuenta_dinero_id`). Haría falta una tabla de pagos del cambio, como `venta_pagos`, y que la lean:
  `fn_calcular_esperado_caja`, `fn_cobros_de_caja_base`, `fn_dinero_libro`, `fn_flujo_lineas`, `fn_asientos`, `fn_pos_pagos_por_depositar`,
  `fn_resellar_cobros_a_maquinas`, `fn_aliada_cambios`, `fn_aliada_filas`, `fn_claure_filas`, `fn_claure_fuera` y `fn_actividad_cambio`; más las tres
  que registran un cambio, el sello de la cuenta (`fn_cambios_sellar`), el candado del cajón (`cambios_efectivo_no_negativo`) y, en la web,
  `app/actions/caja.ts` y `lib/caja-tablero.ts`. Toca plata y varios módulos: se decide antes de construir.
- [ ] Devoluciones ▸ «¿Cómo se le devuelve?» (`components/devoluciones/Reembolso.tsx`) sigue con el combo.
