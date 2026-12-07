## 2026-12-07 (Las pruebas que se iban a poner rojas solas con el calendario: seis arregladas antes de su fecha, un candado para las nuevas y tres escenas de 2030 anotadas)

Qué hice: después del rojo de todo el repo del 7-dic (#2112), corrí todas las pruebas de Postgres del CI con el reloj de la base
adelantado, cada fecha en una base privada nacida ese día como la del CI y con la hora real de control: diciembre y el Año Nuevo, seis
fechas de 2027 y, con las suites que tienen una fecha fija, el horizonte hasta 2031, mes por mes donde viven sus escenas. Tres iban a
bloquear todos los PR este mes: `plan-compra-descuento` el 16-dic a la medianoche, `frescura-lectura` el 21-dic a las 15:50 (cuando
empieza el verano del calendario sembrado) e `impuestos` el 1-ene-2027. Tres más, lejos: `temporadas` el 1-ene-2028,
`compras-candados-y-token` el 1-ene-2030 y el volumen de `estado-resultados` en 2031. Las seis se arreglaron en la prueba, con lo de
«hoy» contado dentro de la transacción del caso, y se comprobaron justo antes y justo después de su fecha. Un candado nuevo del CI
(`scripts/ci/fechas-fijas.mjs`) pone en rojo una suite nueva que mezcle una fecha fija con el reloj; las 61 que todavía mezclan quedan en
su lista con su número exacto. Quedan anotadas tres escenas «en el futuro» que caen mientras el calendario pasa por su mes (agosto a
octubre de 2030 y marzo de 2031).

Por qué así: una prueba que mezcla «el 15 de diciembre de 2026» con «hoy» pasa hasta el día en que el calendario cruza esa fecha, y con
`main` estricta ese día se cae el CI de todo el equipo. Las funciones de la base contaban bien en los seis casos (una oferta no puede
empezar antes de hoy, el año sale de hoy, la estación de una llegada es la más cercana, una factura no se emite en el futuro): lo que
caducaba era lo que cada prueba daba por cierto sobre «hoy». El candado lee el texto y no el calendario, así que nunca se pone rojo solo.
Las escenas no van en este PR: son escenas de plata con cientos de fechas y cifras hechas a mano, y la primera cae en agosto de 2030.

Felipe se lleva: si el CI se pone rojo en una prueba que nadie tocó, y el mismo commit pasó verde otro día, la primera sospecha es una
fecha fija mezclada con «hoy». El candado frena las nuevas, pero no ve el reloj que una función usa por dentro ni las fechas que la base
ya trae (el calendario de estaciones sembrado termina el 21-dic-2028), y una escena puesta «en el futuro» también tiene su fecha: el día
en que el futuro llega. Esas solo las encuentra correr las pruebas con el reloj adelantado, y este barrido es una foto del 7-dic.
