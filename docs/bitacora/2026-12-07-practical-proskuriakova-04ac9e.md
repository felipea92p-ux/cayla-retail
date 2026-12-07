## 2026-12-07 (El CI de todo el repo vuelve a verde: dos pruebas del plan de compra dependían del día en que corrían)

Qué hice: `pruebas:plan-compra` (L1 y L2) y `pruebas:motores-familias-apagadas` (M2) se pusieron en rojo en `main` y en todos los PR
abiertos sin que nadie tocara su código: el mismo commit que pasó verde el 5-dic salió rojo el 7-dic. Las dos leían el plan sembrado
«Diciembre 2026» (1 al 31 de diciembre) con una venta de fecha fija, el 5-dic, y otras de «hace 10 días» y «hace 5 días». Desde el 5-dic al
mediodía, la venta «de la campaña» caía también en «vendido en 30 días» y en la curva de 90 días (7 en vez de 3), y desde el 6-dic la
anotada de hace 5 días caía en la campaña (5 en vez de 4). Ahora, solo dentro de la transacción de cada caso, la campaña se corre a «hace
150 a 121 días» y su venta queda hace 135 días: las tres ventanas no se cruzan nunca, sea el día que sea.

Por qué así: el plan cuenta en tres ventanas (la campaña, por sus fechas; los 30 y los 90 días, desde `now()`), y la prueba quiere que cada
venta caiga en una sola. Con fechas fijas para la campaña y relativas para lo demás, eso solo valía hasta que el calendario llegaba a
diciembre: era una bomba con fecha. No se tocó `fn_plan_compra`: cuenta bien, la que medía mal era la prueba.

Felipe se lleva: cuando una prueba se pone roja sin que nadie la toque, y el mismo commit pasó verde otro día, mira primero si mezcla una
fecha fija («5 de diciembre») con una relativa («hace 10 días»). Se comprobó con un reloj adelantado en una base privada: las versiones
viejas salen rojas y las nuevas verdes en cada fecha barrida (detalle en el backlog de la rama).
