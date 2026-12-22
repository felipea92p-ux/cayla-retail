## 🔁 Cambios: la diferencia con uno o varios medios (2026-12-22, ADR-0753) — con migración, POR PEGAR; rama `claude/wonderful-goodall-o5nzvc`

- [x] El combo pasó a las fichas de Vender y la diferencia se puede partir, en el cambio de una prenda y en la tanda. Base, pantalla, Caja, guía y pruebas.
- [ ] **POR PEGAR, con el OK de Felipe,** en este orden: `20261222231000_cambio_varios_medios_parte1_tabla.sql` (dos pegados: PARTE 1 y PARTE 2), `20261222232000_…_parte2_funciones.sql`
  y `20261222233000_…_parte3_vigia.sql`. Cada uno termina diciendo «QUEDÓ BIEN». Hasta entonces la web deja elegir un solo medio.
- [ ] Tras pegar: refrescar el diccionario (`docs/datos/generado/COMO-REFRESCAR.md`): tabla `cambio_pagos` y vista `cambios_por_medio`.
- [ ] Números sin reserva (la sesión de la nube no puede crear etiquetas): si otra rama reservó ADR-0753 o estas versiones, se renumera antes de fusionar.
- [ ] Devoluciones ▸ «¿Cómo se le devuelve?» (`components/devoluciones/Reembolso.tsx`) sigue con el combo y un solo medio.
- [ ] **De antes de esta rama (ADR-0747), sin arreglar:** una tanda de UN medio, tarjeta o QR, donde una prenda resta. Medido en local: neto S/ 25.10 y «Por depositar» espera S/ 100.00, porque
  `fn_pos_pagos_por_depositar` cuenta solo las filas que suben. Partida en dos medios no pasa: lo que resta se anota en el otro medio.
