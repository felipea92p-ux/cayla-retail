# ADR-0769 · El libro del dinero se arma una sola vez por lectura

- **Fecha:** 2026-12-23 · **Estado:** construido, probado en local y **pegado en producción el 2026-12-23 por la noche**
  (`20261223214000_libro_del_dinero_una_vez.sql`, una sola parte). Solo base: la web no cambia y funciona antes y después.
- **Pidió:** la sesión del informe de rendimiento del 2026-12-22, con el visto bueno de Felipe para corregir sus hallazgos. Es la lectura que
  ADR-0761 (PR 2180, sin fusionar al escribir esto) dejó fuera a propósito: «va en su propia sesión».
- **Sigue a:** ADR-0661 («Movimientos» en una sola lectura), ADR-0622 (candado md5, medir con un año de datos), ADR-0621 (los fondos).

## El problema

`fn_dinero_libro(hasta)` es toda la plata que entró y salió desde el arranque hasta ese día. De ahí salen los saldos, el flujo y lo que no
tiene cuenta. Cada función que lo necesita lo arma de nuevo, y una lectura de Finanzas llama a varias:

| Lectura | Veces que arma el libro, antes | Ahora |
|---|---:|---:|
| «Movimientos», seis días (`fn_flujo_caja_real_dias`) | 13 (7 de saldos y 6 de líneas) | 1 |
| «Movimientos», 31 días | 63 o más | 1 |
| Lo rápido del Resumen (`fn_resumen_finanzas_partes`) | 5 | 1 |
| El Flujo entre dos fechas (`fn_flujo_caja_real`) | 4, o 5 si alguna cuenta arranca después de la primera | 1 |
| La proyección (`fn_flujo_caja_proyeccion`) | 3 | 1 |

En producción «Movimientos» tarda 4,2 s de media y 7,8 s en el peor caso. La API corta a los 8 s.

## Lo que lo hace posible

Cada fuente del libro se corta por la fecha de su propio renglón, y los cobros se agrupan también por fecha. Por eso **el libro hasta el lunes
es el libro hasta el viernes sin los renglones de martes a viernes.** Basta armar el más largo y cortarlo.

## Decisión

**DECIDÍ**

- **Un valor que lleva el libro y hasta qué día llega, juntos** (`retail.dinero_libro_armado`). Si fueran dos datos sueltos, alguien podría decir
  que un libro llega más lejos de lo que llega.
- **Una sola puerta para leerlo.** `fn_dinero_libro_armar(hasta, libro)` lo arma, o devuelve el que le dan si ya alcanza.
  `fn_dinero_libro_al(hasta, libro)` da los renglones hasta ese día; si el libro que recibe no alcanza, lee `fn_dinero_libro`. Un libro corto
  cuesta tiempo, nunca plata que falta. `fn_dinero_libro` no se toca y sigue siendo la única que sabe de dónde sale cada renglón.
- **El cuerpo de cada función se muda a su `…_de`, que recibe el libro;** la de siempre queda como envoltorio, con la misma firma, los mismos
  permisos y la misma respuesta. Son los saldos, las líneas del flujo, lo de antes del arranque, lo que no tiene cuenta, la proyección y el Flujo.
  Es el patrón que ADR-0661 usó con el estado de resultados.
- **Mudar con reemplazos anclados, no pegar cuerpos enteros:** en siete funciones son 963 líneas que no cambian y 15 que sí. El candado comprueba
  antes que cada cuerpo es el de `main` y después que el nuevo es, byte por byte, el que se probó.
- **«Disponible» y «por volver», en un solo lugar** (`fn_flujo_saldos_al`). ADR-0661 había dejado esa suma escrita dos veces.
- **Las `…_de`, cerradas para todos.** Quien pudiera llamarlas le pasaría un libro inventado.

**DESCARTÉ**

- **Leer las líneas de todos los días de una vez.** Una caja que cierra un día y cuyo traslado quedó con la fecha del siguiente (cierre pasada la
  medianoche) dice «depósito sin cuenta» mirada sola y «entre cuentas» mirada junto al otro día. Cambiaría lo que ve Finanzas. Las líneas siguen
  día por día; lo que se comparte es el libro.
- **Guardar el libro por día en una tabla.** Es un dato derivado más que mantener al día con cada venta (principio 4).
- **Pasarlo por una tabla temporal o una variable de sesión.** Es un estado escondido: una lectura podría encontrar uno viejo.
- **Un parámetro nuevo y opcional en las funciones de siempre.** Cambia la firma que ve la API y deja que cualquiera mande su propio libro.
- **Desarmar el arreglo en cada función** (`unnest`). Postgres supone que un arreglo trae diez renglones y elige otro plan; la puerta supone mil,
  igual que `fn_dinero_libro`, y los planes de las demás no se mueven.

**SE ROMPE SI**

- Alguien suma a `fn_dinero_libro` una fuente que no se corte por la fecha de su renglón, o que mire `hasta` para decidir otra cosa. El libro largo
  cortado dejaría de ser el corto. Por eso `pnpm pruebas:libro-una-vez` lo compara en 81 fechas y, además, **sale en rojo cada vez que
  `fn_dinero_libro` cambia**: pide revisar el corte de lo nuevo, sumarlo a la escena y anotar el md5. Es un paso más para quien toque el libro; sin él,
  una fuente que la escena no tiene pasaría callada.
- Una migración nueva parcha una función de siempre (`fn_flujo_lineas`, `fn_cuentas_dinero_saldos`…): su cuerpo ahora vive en la `…_de`. Con un
  reemplazo anclado (ADR-0377) no encuentra su texto y se detiene sin cambiar nada; con un `replace` a secas no cambiaría nada y no avisaría.

## Resultado

Copia local con un año de ventas (6.570 renglones del libro son cobros), como líder, ocho llamadas seguidas en una misma conexión (`pnpm pruebas:libro-una-vez --base <copia> --ocho`). Los
bloques son los de la octava llamada; el tiempo, la mediana de las ocho.

| Lectura | Bloques, antes | Bloques, ahora | Tiempo, antes | Tiempo, ahora |
|---|---:|---:|---:|---:|
| «Movimientos», seis días | 141 mil | 15,8 mil | 1,35 s | 0,13 s |
| «Movimientos», un día | 32,7 mil | 11,7 mil | 0,31 s | 0,11 s |
| El Flujo del mes | 55,5 mil | 24,4 mil | 0,42 s | 0,12 s |
| El Flujo de un año | 254 mil | 231 mil | 0,62 s | 0,46 s |
| La proyección | 183 mil | 162 mil | 0,73 s | 0,53 s |
| Los saldos de las cuentas | 10,7 mil | 10,7 mil | 0,11 s | 0,11 s |
| Lo que no tiene cuenta | 10,5 mil | 10,5 mil | 0,11 s | 0,11 s |
| Lo rápido del Resumen | 317 mil | 275 mil | 1,42 s | 0,97 s |

- **Ninguna salta desde la sexta llamada**, que es cuando Postgres puede dejar de mirar las fechas al armar su plan.
- **Los saldos y lo que no tiene cuenta quedan iguales:** ya armaban el libro una sola vez. La primera llamada de cada conexión lee 1 % más (160
  bloques de 16.750), porque hay una función más que preparar.
- **Un libro de un año son 6.572 renglones y 0,67 MB,** y vive lo que dura la lectura. Con cinco años seguiría siendo poco.

## Cómo se verificó

- **La respuesta es la misma, por md5 de la salida ordenada** (`pnpm pruebas:libro-una-vez`). La prueba arma 75 días de plata por todas las fuentes
  del libro y compara la versión nueva con la de antes, que rearma deshaciendo la propia migración. Pregunta como la API, con siete cuentas: el líder,
  una integrante con cuatro juegos de módulos, una terminal y una cuenta que no existe; todas las sedes; fechas a los dos lados de cada borde.
  En una base recién sembrada, como la del CI: 43 de 43, con 649 comparaciones. En la copia con un año de ventas, y la misma escena encima: 773
  comparaciones, todas iguales.
- **El libro largo, cortado, es el corto:** renglón por renglón, en cada una de 81 fechas, en las dos bases.
- **El corte por fecha, con los datos reales** (producción, solo lectura, 2026-12-23): el libro de hoy, cortado en 8 fechas, contra el que se arma hasta
  cada una: **0 distintas**. Seis son las de esta consulta; las otras dos, las que faltaban para cortar cada fuente el día anterior a su último renglón.
  Ocho de las nueve fuentes tienen renglones allá; la novena, lo que devuelve un proveedor, hoy no tiene ninguno y queda cubierta solo por la
  prueba local. En local la consulta también da 0, y se nota con cada una de las nueve rota a propósito.

  ```sql
  with hoy as materialized (select * from retail.fn_dinero_libro(retail.fn_hoy_lima())),
       fechas as (select retail.fn_hoy_lima() - n as d from unnest(array[1, 2, 7, 15, 30, 60]) n)
  select count(*) as fechas_miradas, count(*) filter (where cortado.h is distinct from armado.h) as distintas
    from fechas f
   cross join lateral (select md5(string_agg(t::text, chr(10) order by t::text)) as h from hoy t where t.fecha <= f.d) cortado
   cross join lateral (select md5(string_agg(t::text, chr(10) order by t::text)) as h from retail.fn_dinero_libro(f.d) t) armado;
  ```

- **La prueba puede fallar.** Con una regla rota a propósito sale distinta las once veces (la puerta sin cortar, un día corrido, la tarjeta de crédito
  sumada como plata, un fondo archivado contado…). Con cada una de las nueve fuentes del libro sin su corte por fecha, también se nota.
- **Si otra migración cambia el libro:** en una copia con `fn_dinero_libro` tocado, seis de las pruebas que vuelven a pegar migraciones viejas siguen en
  verde y solo la nueva avisa.
- **La migración, ida y vuelta:** pegada dos veces no cambia nada la segunda; deshecha, la base queda idéntica a `main` (definiciones, permisos y
  comentarios); con una función cambiada a mano, el candado se detiene y no toca nada. En producción (solo lectura, 2026-12-23) las doce funciones
  que revisa el candado son las de `main`, con los mismos permisos.
- **Las pruebas de siempre.** Las 40 que nombran alguna de las funciones que cambian, y 9 más que usan los ayudantes adaptados o son vecinas: 49 de 49,
  en copias recién sembradas.
  Trece pruebas y dos ayudantes se adaptaron porque vuelven a pegar migraciones viejas o miraban el texto de una función mudada: ahora lo
  hacen entre `DESHACER_LIBRO_UNA_VEZ` y `REHACER_LIBRO_UNA_VEZ` (`scripts/pruebas/_deshacer_20261223214000.mjs`). Ninguna dejó de comprobar algo.
- **Junto con el PR 2180** (ADR-0761 y las otras piezas del informe): sus 17 migraciones y esta dejan el mismo catálogo en los dos órdenes, y las 60
  pruebas de Finanzas de las dos ramas pasan juntas. Se puede pegar y fusionar primero cualquiera de los dos.

## Qué queda sin verificar

- **La media de «Movimientos» en producción.** Se pegó el 2026-12-23 por la noche y las siete huellas de los períodos cerrados salieron idénticas antes
  y después («Movimientos» de seis días, el Flujo del mes pasado y del mes hasta ayer, los saldos de ayer, por sede y al fin del mes, y lo que no tiene
  cuenta). Con la base en caliente, una llamada de «Movimientos» bajó de 0,78 s a 0,29 s y el Flujo del mes, de 0,27 s a 0,14 s. La media histórica era
  otra cosa, 4,2 s, porque cuenta también las llamadas en frío y con la base cargada: si esa bajó, lo dirá `pg_stat_statements` con unos días de uso.
- **Lo rápido del Resumen sigue leyendo mucho.** Baja un tercio en tiempo y 13 % en bloques: se ahorra cuatro libros, pero lo más pesado de esa lectura
  es la parte de la proyección que busca de quién es cada línea vendida (ADR-0761, «Lo que no se pudo bajar», 3). Es otro trabajo.
- **La conciliación contable** (`fn_conciliacion_contable`) también arma el libro más de una vez. No estaba en este encargo.
- **El diccionario de datos** (`docs/datos/generado/`) sale del volcado de producción: se regenera después de pegar.
