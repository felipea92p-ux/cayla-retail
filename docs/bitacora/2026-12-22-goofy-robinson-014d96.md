## 2026-12-22 (El depósito de la máquina vuelve a dejar marcar pago por pago)
Qué hice: la hoja «Registrar movimiento» y «Subir extracto» leen `fn_pos_pagos_por_depositar` completa, por páginas (`lib/pagos-de-maquina.ts`).
Por qué así: PostgREST corta en 1.000 filas sin avisar; con la máquina que más cobra llegaban solo los pagos más viejos y ningún día reciente se abría.
Qué se rompería sin esto: un depósito que cubre solo parte de un día no se puede anotar; hay que marcar el día entero o dejarlo entero afuera.
