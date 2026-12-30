## Movimiento de Comprobantes de proveedor (2026-12-29) — solo web, sin migración ni RPC; rama `claude/transitions-dev-analysis-bb7d13`

- [x] Seis piezas a los tiempos con nombre y dos excepciones con rebote y desenfoque (ADR-0136, act. 2026-12-29).
- [ ] **Decide Felipe:** pasar `<BarraAvance>` (760 ms y 180 de espera) y la tarjeta de cifra que se alza (260 y 900 ms) a los tiempos con nombre. Las
      comparten muchas pantallas, así que no se tocaron.
- [x] Borrado lo que ninguna pantalla usaba (Felipe, 2026-12-29): `comprobantes-registro.css` entero; `BotonConfirmar`, sus chispas (`chispasDe`) y su
      CSS, que esperaban su decisión desde el 2026-10-06; y en la lista, `.cmp-filas` y la «fila apilada» (`.cmp-c-*`), que Órdenes ya no usa.
- [ ] Medir el desenfoque de las dos excepciones en el equipo de una sede y en Safari.
- [ ] `traslados-pases.css` es una excepción aprobada (ADR-0355) que falta en `.claude/rules/movimiento-excepciones.md`.
- [ ] Ideas de transitions.dev que valen para `/movimiento` y no están: foco que nunca se anima, nada entra animado al filtrar o paginar, globos que
      esperan al abrir y no al cerrar, reordenar con animación solo hasta unas 50 filas, y Enter o Espacio con la misma respuesta que el mouse.
