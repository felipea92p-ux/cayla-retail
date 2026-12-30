## Movimiento de Comprobantes de proveedor (2026-12-29) — solo web, sin migración ni RPC; rama `claude/transitions-dev-analysis-bb7d13`

- [x] Seis piezas a los tiempos con nombre y dos excepciones con rebote y desenfoque (ADR-0136, act. 2026-12-29).
- [x] `<BarraAvance>` y la tarjeta de cifra que se alza, a los tiempos con nombre: pasaron con todo el ERP (ADR-0784).
- [x] Borrado lo que ninguna pantalla usaba (Felipe, 2026-12-29): `comprobantes-registro.css` entero; `BotonConfirmar`, sus chispas (`chispasDe`) y su
      CSS, que esperaban su decisión desde el 2026-10-06; y en la lista, `.cmp-filas` y la «fila apilada» (`.cmp-c-*`), que Órdenes ya no usa.
- [ ] Medir el desenfoque de las dos excepciones en el equipo de una sede y en Safari.
- [x] La excepción de Traslados que faltaba en la lista y las ideas de transitions.dev para `/movimiento`: anotadas con ADR-0784.
