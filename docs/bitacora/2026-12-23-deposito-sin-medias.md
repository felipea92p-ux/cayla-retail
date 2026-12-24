## 2026-12-23 (La hoja del depósito espera los cobros, y se leen más rápido)
Qué hice: en «Depósito de la máquina», «Registrar» espera a que lleguen días y pagos de la misma lectura, y si no llegan lo dice y, al reintentar, relee los dos sin perder lo marcado. El banco que propone es el de esa máquina, o ninguno. Migración 20261223194000 para leer los cobros más rápido.
Por qué así: con los días y sin los pagos, el depósito se guardaba por días enteros. La lentitud era que la comisión de cada cobro volvía a buscar la tarifa seis veces.
Qué se rompería sin esto: esos días no se pueden cuadrar pago por pago, el depósito podía quedar anotado en el banco equivocado, y la lectura de los cobros crece con cada venta hasta pasar el límite de 8 s de la base.
