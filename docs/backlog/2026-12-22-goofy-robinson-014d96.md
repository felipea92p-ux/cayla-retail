## 💳 El depósito de la máquina lee todos los pagos, no los primeros 1.000 (2026-12-22) — sin migración; rama `claude/goofy-robinson-014d96`

- [x] La hoja «Registrar movimiento» y «Subir extracto» piden los pagos por páginas. Prueba: `lib/pagos-de-maquina.test.ts` (un servidor que corta
  en 1.000, como PostgREST).
- [ ] Probarlo en producción al publicarse: abrir el depósito de la máquina y ver que los días recientes muestran sus pagos.
- [ ] «Subir extracto» puede volver a proponer un depósito ya anotado desde la otra hoja: no usarlo para meses ya cuadrados hasta arreglarlo.
- [ ] La hoja deja registrar antes de que lleguen los pagos, y si no llegan no lo avisa: esos días quedan anotados enteros. Esperar y decirlo.
- [ ] La lectura de los pagos está cerca del límite de 8 s de la base y crece con las ventas: acelerar `fn_pos_pagos_por_depositar` (migración),
  que también usa el registro del depósito.
