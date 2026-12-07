## 2026-12-07 (Las pruebas que se iban a poner rojas solas con el calendario: nueve arregladas antes de su fecha y un candado para las nuevas)

Qué hice: después del rojo de todo el repo del 7-dic (#2112), corrí todas las pruebas de Postgres del CI con el reloj de la base
adelantado, cada fecha en una base privada nacida ese día como la del CI y con la hora real de control: diciembre y el Año Nuevo, seis
fechas de 2027 y, con las suites que tienen una fecha fija, el horizonte hasta 2031, mes por mes donde viven sus escenas. Tres iban a
bloquear todos los PR este mes: `plan-compra-descuento` el 16-dic a la medianoche, `frescura-lectura` el 21-dic a las 15:50 (cuando
empieza el verano del calendario sembrado) e `impuestos` el 1-ene-2027. Tres más, lejos: `temporadas` el 1-ene-2028,
`compras-candados-y-token` el 1-ene-2030 y el volumen de `estado-resultados` en 2031. Y tres escenas «en el futuro» caían mientras el
calendario pasaba por su mes: `estado-resultados` de agosto a octubre de 2030, `cuadre-ventas-finanzas` en septiembre y octubre de 2030 y
`perdidas` en marzo de 2031. Las nueve se arreglaron en la prueba, con lo de «hoy» contado dentro de la transacción del caso: las seis
primeras se comprobaron justo antes y justo después de su fecha; las escenas, que ahora cuentan su año desde hoy
(`scripts/pruebas/_escena_futura.mjs`), en su mes (la versión de antes en rojo, la nueva en verde), en el Año Nuevo y con la escena en
un año bisiesto. Un candado nuevo del CI (`scripts/ci/fechas-fijas.mjs`) pone en rojo una suite nueva que mezcle una fecha fija con el
reloj; las 58 que todavía mezclan quedan en su lista con su número exacto.

Por qué así: una prueba que mezcla «el 15 de diciembre de 2026» con «hoy» pasa hasta el día en que el calendario cruza esa fecha, y con
`main` estricta ese día se cae el CI de todo el equipo. Las funciones de la base contaban bien en los nueve casos (una oferta no puede
empezar antes de hoy, el año sale de hoy, la estación de una llegada es la más cercana, una factura no se emite en el futuro, y una
venta sembrada «hoy» cuenta en su mes): lo que caducaba era lo que cada prueba daba por cierto sobre «hoy». Las escenas conservan sus
cifras hechas a mano: el año de la escena es el de hoy más cuatro (en `perdidas`, más cinco), y en 2026 eso da el mismo 2030 y 2031 de
antes, así que el SQL que corre hoy es idéntico; solo cambia que la escena queda siempre igual de lejos de hoy. El candado lee el texto
y no el calendario, así que nunca se pone rojo solo.

Felipe se lleva: si el CI se pone rojo en una prueba que nadie tocó, y el mismo commit pasó verde otro día, la primera sospecha es una
fecha fija mezclada con «hoy». El candado frena las nuevas, pero no ve el reloj que una función usa por dentro ni las fechas que la base
ya trae (el calendario de estaciones sembrado termina el 21-dic-2028), y una escena puesta «en el futuro» con un año fijo también tiene
su fecha: el día en que el futuro llega. Esas solo las encuentra correr las pruebas con el reloj adelantado, y este barrido es una foto
del 7-dic.
