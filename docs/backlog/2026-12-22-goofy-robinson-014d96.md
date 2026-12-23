## 💳 El depósito de la máquina lee todos los pagos, no los primeros 1.000 (2026-12-22) — sin migración; rama `claude/goofy-robinson-014d96`

- [x] La hoja «Registrar movimiento» y «Subir extracto» piden los pagos por páginas. Prueba: `lib/pagos-de-maquina.test.ts` (un servidor que corta
  en 1.000, como PostgREST).
- [ ] Probarlo en producción al publicarse: abrir el depósito de la máquina y ver que los días recientes muestran sus pagos.
- [ ] «Subir extracto» puede volver a proponer un depósito ya anotado desde la otra hoja: no usarlo para meses ya cuadrados hasta arreglarlo.
- [x] La hoja espera los cobros antes de registrar, y si no llegan lo avisa (rama `claude/deposito-sin-medias`, 2026-12-23).
- [x] La lectura de los pagos lee la tarifa una vez por comisión (rama `claude/deposito-sin-medias`; la migración se pega aparte).
