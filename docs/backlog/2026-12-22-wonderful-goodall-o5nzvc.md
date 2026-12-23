## 🔁 Cambios: la diferencia con uno o varios medios (2026-12-22, ADR-0753) — SQL en producción, falta fusionar; rama `claude/wonderful-goodall-o5nzvc`

- [x] El combo pasó a las fichas de Vender y la diferencia se puede partir, en el cambio de una prenda y en la tanda. Base, pantalla, Caja, guía y pruebas.
- [x] **Producción:** `20261222231000` (dos pegados), `20261222232000` y `20261222233000` (solo INV-32: las otras 31 reglas ya eran iguales), el 2026-12-22 por Claude con el OK de Felipe. Las 17
  funciones con su huella esperada y el esperado de las 210 cajas cerradas sin moverse. Detalle en el ADR.
- [ ] **Fusionar el PR #2173** para que la tienda lo vea: hasta entonces la web sigue con el combo de un medio.
- [ ] **Refrescar el diccionario** con `pnpm datos:refrescar` (`docs/datos/generado/COMO-REFRESCAR.md`): le faltan la tabla `cambio_pagos` y la vista `cambios_por_medio`. La foto es del 2026-12-10,
  así que traerá también lo de otras ramas. Su consulta se pega a mano en el SQL Editor: no se hizo en esta sesión.
- [ ] Números sin reserva (la sesión de la nube no puede crear etiquetas): si otra rama reservó ADR-0753 o estas versiones, se renumera antes de fusionar.
- [ ] Devoluciones ▸ «¿Cómo se le devuelve?» (`components/devoluciones/Reembolso.tsx`) sigue con el combo y un solo medio.
- [ ] **De antes de esta rama (ADR-0747), sin arreglar:** una tanda de UN medio, tarjeta o QR, donde una prenda resta. Medido en local: neto S/ 25.10 y «Por depositar» espera S/ 100.00, porque
  `fn_pos_pagos_por_depositar` cuenta solo las filas que suben. Partida en dos medios no pasa: lo que resta se anota en el otro medio.
