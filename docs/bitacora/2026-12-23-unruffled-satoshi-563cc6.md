## 2026-12-23 (La lectura de los pagos por depositar, cuatro a cinco veces más rápida)
Qué hice: la consulta de «Depósito de la máquina» pasa de 1.7–2.2 s a menos de medio segundo con Izipay (medido en producción), sin cambiar una sola fila. Migración `20261223210000`, pegada en producción el 23/12 y comprobada.
Por qué así: crece con cada venta y la base corta a los 8 s; quedaban dos cuentas que se repetían por cada pago (la comisión, que volvía a planear la tarifa, y la suma de los días sin detalle).
Qué se rompería sin esto: dentro de unos meses la hoja volvería a quedarse sin los pagos uno por uno, y solo se podría depositar por días.
