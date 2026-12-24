# ADR-0761 · Finanzas bajo el tope de 8 segundos: lo que se calculaba de más, y lo que todavía no se pudo quitar

- **Fecha:** 2026-12-22, terminado el 2026-12-23 · **Estado:** construido, y sus dos migraciones **pegadas en producción el 2026-12-23 por la noche**
  (`20261223024000`, en cuatro partes, y `20261223025000`). La web cambia en dos lecturas y funciona con o sin la segunda migración.
- **Pidió:** Felipe aprobó corregir los hallazgos del informe de rendimiento del 2026-12-22
  (`docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`); este ADR es su hallazgo H9, la parte de Finanzas.
- **Sigue a:** ADR-0583 (lecturas que escalan), ADR-0622 (medir con un año de datos, candado md5), ADR-0633 (la foto del diario),
  ADR-0739 (lo que rinde el Taller). Medido encima de ADR-0753 (la diferencia de un cambio con varios medios), ADR-0755 (identidad con el
  plan guardado) y ADR-0757 (la foto del diario escribe solo lo que cambió).

## El problema

En producción, en 40 días (solo cuentan las llamadas que terminaron):

| Función | Media | La peor | Bloques por llamada |
|---|---|---|---|
| `fn_balance_por_tienda` | 3,1 s | 7,1 s | 107 mil |
| `fn_presupuesto_vs_real` | 3,2 s | 6,7 s | 74 mil |
| `fn_resumen_finanzas_partes` | 2,4 s | 7,5 s | 65 mil |
| `fn_flujo_caja_real_dias` | 4,2 s | 7,8 s | 44 mil |
| `fn_estado_resultados` | 1,4 s | 7,9 s | 38 mil |

La API corta a los 8 s. En las últimas 24 h se cortaron `fn_balance_por_tienda` (2), `fn_resumen_finanzas_partes` (2) y
`fn_estado_resultados`: a quien mira Finanzas le sale «no se pudo leer».

## Cómo se midió

En una copia local de `main` con un año de operación sintética (131 mil ventas, 407 mil movimientos, 144 mil filas de stock) y
**configurada como producción**: `usar_foto_diario` encendido con la foto de cada mes terminado (601 mil líneas), el punto de partida
del Balance puesto hace un año y Finanzas contando desde ahí. Esto importa: sin punto de partida, `fn_balance_por_tienda` ni siquiera
lee las cuentas del Taller, y sin foto todo se arma en vivo. Los planes de las consultas de adentro, con `auto_explain`.

La copia tiene **más de cuatro veces** el volumen mensual de producción (54 mil líneas de diario en un mes entero contra 12.334 en noviembre) y casi nada
de gastos, compras ni presupuestos: lo que la prueba necesita de eso lo arma dentro de su transacción. Los milisegundos son de una Mac
que compartían otras sesiones y sirven para comparar antes y después en la misma corrida; **los bloques no dependen de la carga** y son
la cifra que vale.

El 2026-12-23 se midieron otra vez las lecturas de «Resultado», con `main` de ese día y las otras piezas del informe ya puestas. El
desglose por dentro de «Lo que se encontró» (1 a 4) y de «Lo que no se pudo bajar» (1 y 3) es de la víspera. Las tres funciones que se
cambian tenían el mismo cuerpo los dos días: ADR-0753 reescribió `fn_asientos`, `fn_dinero_libro`, `fn_aliada_cambios` y otras de la
familia, pero no estas.

## Lo que se encontró

Ninguna de las cinco es lenta por tamaño. Repiten trabajo:

1. **`fn_estado_resultados` armaba cinco listas una vez por cada unidad.** El IGV de lo vendido, las prendas vendidas sin costo, las
   mermas sin costo, los asientos descuadrados y la nota de la planilla son cinco `with` que la consulta usa dentro de una subconsulta
   por fila (`(select … from sc s where s.u is not distinct from p.id)`). Sin `materialized`, Postgres mete cada `with` dentro de la
   subconsulta y lo ejecuta de nuevo por cada unidad (8, con seis tiendas, el Taller y la empresa). En el plan:

   ```
   SubPlan 7  (las vendidas sin costo)
     ->  Seq Scan on venta_items vi  (actual rows=0 loops=8)   Rows Removed by Filter: 262819
   SubPlan 9  (los descuadrados)
     ->  HashAggregate  (actual rows=0 loops=8)   Batches: 33  Disk Usage: 3688kB
           ->  CTE Scan on a  (actual rows=39651 loops=8)
   ```

   `venta_items` entera ocho veces, los movimientos del rango ocho veces y el diario entero veinticuatro.
2. **`fn_presupuesto_vs_real_de` armaba las metas una vez por unidad, y cada día dos veces.** La CTE `metas` (la meta del mes y la meta
   a la fecha de cada tienda) no estaba materializada y quedaba del lado de adentro de un cruce: 48 llamadas a `fn_meta_mes` donde
   bastan 6. Además `fn_meta_mes` recorre el mes entero y, aparte, se volvían a pedir los días 1..corte: **2.544 llamadas a
   `fn_parametros_caja` por lectura** (cada una, siete consultas). Es casi toda la diferencia entre los 3,2 s del presupuesto y los
   1,4 s del estado de resultados que lleva adentro.
3. **`fn_bal_stock` a una fecha pasada llamaba a `fn_costo_en_al` por cada línea de stock.** Para «hoy» el costo sale de la ficha;
   para cualquier otra fecha (el balance de un mes ya cerrado, las comparaciones de Reportes ▸ Balance) eran 144 mil llamadas, cada
   una con tres consultas: **907 mil bloques**. Es lo que domina `fn_balance_por_tienda` con una fecha que no es hoy.
4. **El diario vivo leía `movimientos` entera hasta ocho veces por lectura, y `ventas` dos.** `fn_asientos_claure` llama seis veces a
   los cambios de prenda de las empresas aliadas y cada llamada busca `m.cambio_id = …` sin índice (57.800 bloques de los 160 mil del
   diario de un mes); `fn_a_prueba_cobrado_de` lee todos los movimientos anteriores al corte para encontrar unas decenas de
   recepciones (12 mil); y las ventas anuladas se buscan por `anulado_en`, sin índice, en `fn_asientos` y en `fn_aliada_ventas`.
5. **La web pedía el libro diario por páginas y cada página lo calculaba entero** (hallazgo de la sesión principal). PostgREST corta
   en 1.000 filas; un mes de producción (12.334 líneas en noviembre) eran trece cálculos del diario, de a tres a la vez.
6. **Desde la sexta llamada en una misma conexión, el estado de resultados buscaba las líneas sin costo venta por venta.** Las primeras
   cinco veces Postgres planifica con las fechas y lee `venta_items` de una pasada (4 mil bloques); después puede usar un plan que no
   las conoce (el «plan genérico») y hace una búsqueda por cada venta del rango (54 mil). La API reutiliza sus conexiones, así que en
   producción casi todas las llamadas son «la sexta»: el mes anterior, ya leído de su foto, pasaba de 9.400 a 61.000 bloques.

## Decisión

**DECIDÍ**

- **Cada lista del estado de resultados se arma una vez:** los cinco `with` ganan `materialized` (cinco reemplazos anclados de una
  palabra). El resultado es el mismo conjunto: cada `with` ya agrupaba por unidad y la subconsulta se queda con la suya.
- **Las metas del presupuesto, una vez por tienda y por día:** la CTE `metas` se materializa y suma en una pasada los días del mes (la
  meta del mes) y, de ellos, los que van hasta el corte (la meta a la fecha). Es la suma de `fn_meta_mes`, con los mismos días y la
  misma `fn_parametros_caja`: 2.544 llamadas → 186.
- **El costo a una fecha pasada, en una pasada:** `fn_bal_stock` cruza las líneas de stock con la historia de costos (la última fila
  del Taller hasta ese instante; si no, la última de `costo_historial`; si no, el costo «anterior» de la primera fila posterior; si
  no, el costo de hoy; si no, 0). Es la regla de `fn_costo_en_al` y `fn_costo_variante_al`, escrita como cruce.
- **Cuatro índices parciales** (`movimientos.cambio_id`, `movimientos.transferencia_recepcion_id`, `ventas.anulado_en` y
  `venta_items.venta_id` de las líneas con costo 0): solo guardan las filas que tienen el dato, así que una venta o un movimiento de todos
  los días no los toca. El último es el que quita el salto de la sexta llamada (punto 6): son pocas líneas y los dos planes leen solo esas.
  **Se pegan una tabla por parte** porque crear un índice frena la escritura de su tabla hasta que termina la ejecución: todos en una sola,
  una venta esperaría por las tres tablas a la vez y dos transacciones podrían cruzarse. Por partes, cada espera es la de su tabla (de 14 a
  38 ms por índice con un año de datos), y así se pudo pegar con tiendas vendiendo.
- **Una puerta nueva para el libro diario, `fn_diario_entero`:** llama una vez a `fn_diario` y devuelve todas sus líneas en un solo
  valor `json`, en el orden con que la web las paginaba. La web la usa en sus dos lecturas del diario (`lib/diario-entero.ts`) y, si la
  base todavía no la tiene, lee por páginas como antes. `json` y no `jsonb`: aquí solo se arma y se manda (0,83 a 0,90 s contra 1,01 a
  1,16 s con 39.651 líneas).
- **Tocar lo mínimo de cada función.** `fn_estado_resultados` lleva nueve migraciones que la parchan por ancla y decenas de pruebas
  las vuelven a pegar dentro de su transacción; con un cuerpo nuevo, todas abortarían. Por eso los cambios son reemplazos anclados y
  no cuerpos enteros. Solo `fn_bal_stock` cambia entera (doce líneas) y lleva su capa en `_deshacer_20261205151000.mjs`.
- **Candado md5 en las tres** (ADR-0622): la migración frena si alguna no es la de `main` ni la nueva.

**DESCARTÉ**

- **Que el balance y el estado de resultados compartan el diario del mes.** Dentro de `fn_balance_por_tienda` el diario del mes en
  curso se arma dos veces: para el resultado y para las tres cuentas del Taller (tela, en proceso, a prueba; ADR-0739, que ya lo
  dejó escrito: «SE ROMPE SI el Resumen pasa de un segundo: el mes abierto se rearma dos veces»). Compartirlo pide pasarle el diario
  ya armado a `fn_estado_resultados`, o sea mover su cuerpo a otra función, y eso rompe las nueve migraciones ancladas y las pruebas
  que las vuelven a pegar. Tampoco se puede leer solo «las reglas del Taller»: una categoría de gasto cae en esas cuentas
  (`telas_insumos` → 241, `maquila` → 231), así que hay que armar el diario entero para saberlo.
- **Reescribir `fn_asientos_claure`** para que llame una vez (y no seis) a los cambios de las aliadas: veinte pruebas vuelven a pegar
  sus migraciones por ancla. El índice de `movimientos.cambio_id` le quita casi todo el costo a cada una de las seis llamadas.
- **Guardar el diario del mes en curso o el saldo de las cuentas del Taller.** Sería un dato derivado que hay que mantener al día con
  cada venta; es decisión de diseño aparte (abajo).
- **Cerrar meses.** Es decisión de negocio de Felipe (ADR-0622). Con la foto encendida, un mes terminado ya cuesta lo que cuesta
  leer su foto.
- **Forzar planes a la medida en `fn_asientos`** (`plan_cache_mode = force_custom_plan`): medido, tarda más (ver «Lo que no se pudo», 4).
- **Un tope de líneas en `fn_diario_entero`** (abajo, «Cuánto pesa el libro diario»).

**SE ROMPE SI**

- Alguien cambia `fn_costo_en_al` o `fn_costo_variante_al` (el costo de una prenda a una fecha) sin cambiar `fn_bal_stock`, o
  `fn_meta_mes` sin cambiar la CTE `metas` de `fn_presupuesto_vs_real_de`: la misma regla quedó escrita en dos lugares.
  `finanzas_bajo_el_tope.mjs` compara la versión nueva con la de antes (que sí llama a esas funciones) y sale en rojo.
- Una migración redefine entera `fn_estado_resultados` o `fn_presupuesto_vs_real_de` desde una versión vieja: pierde los
  `materialized` y vuelve a costar lo de antes (la respuesta no cambia). El candado de esta migración lo diría al volver a pegarla.
- Cambian las columnas de `fn_diario`: `fn_diario_entero` las devuelve tal cual y la web las vería cambiar, igual que hoy.

## Resultado

Como líder, CAYLA entera, con un año de datos y la foto encendida. Ocho llamadas seguidas en una conexión nueva, como las que hace la API:
«2.ª» es una llamada de las cinco primeras y «8.ª», una con el plan genérico. Los segundos, de la llamada más rápida de cada tramo. Lo repite
`node scripts/pruebas/finanzas_bajo_el_tope.mjs --base <copia> --ocho`.

| Lectura | Miles de bloques, antes (2.ª / 8.ª) | Después (2.ª / 8.ª) | Segundos, antes | Después |
|---|---|---|---|---|
| `fn_estado_resultados`, mes en curso | 220 / 306 | 87 / 152 | 1,3 / 1,2 | **0,5 / 0,5** |
| `fn_estado_resultados`, mes anterior (de su foto) | 67 / 101 | 5,4 / 5,3 | 0,8 / 0,7 | **0,2 / 0,2** |
| `fn_estado_resultados`, un año | 245 / 1.053 (+404 temporales) | 100 / 271 (+91) | 7,5 / 8,0 | **2,3 / 2,3** |
| `fn_presupuesto_vs_real`, mes en curso | 238 / 324 | 88 / 154 | 1,6 / 1,4 | **0,6 / 0,6** |
| `fn_balance_por_tienda`, hoy | 404 / 663 | 195 / 431 | 5,0 / 5,0 | **3,2 / 2,9** |
| `fn_balance_por_tienda`, fin del mes anterior | 996 / 1.135 | 70 / 175 | 5,3 / 5,3 | **2,4 / 2,4** |
| `fn_bal_stock`, fin del mes anterior | 907 / 907 | 43 / 43 | 4,6 / 6,6 | **0,7 / 0,7** |
| `fn_resumen_finanzas_partes`, el mes con el balance | 422 / 681 | 197 / 432 | 5,1 / 6,4 | **3,0 / 2,5** |
| `fn_resumen_finanzas_partes`, el mes anterior | 67 / 101 | 5,4 / 5,3 | 1,0 / 1,1 | **0,3 / 0,3** |
| `fn_balance_general` de CAYLA entera, fin del mes anterior | 303 / 408 | 293 / 398 | 2,8 | igual |
| `fn_resumen_finanzas_partes`, lo rápido (cuentas, por pagar, flujo, IGV…) | 317 / 317 | 309 / 309 | 1,7 | igual |
| `fn_flujo_caja_real_dias`, seis días | 143 / 143 | 143 / 143 | 2,8 | igual |

«Antes» son las tres funciones de `main` y ninguno de los cuatro índices. **En ninguna de las ocho llamadas la versión nueva lee más que la
de antes, y ninguna tarda más desde la sexta que en las primeras.** Lo que en la copia sigue por encima de 2 s es el balance (el de hoy, el del
mes anterior y el que lleva el Resumen) y el estado de resultados de un año. Las tres últimas filas casi no cambian: leen el diario de todos
los meses o el libro del dinero, que siguen igual (abajo, «Lo que no se pudo bajar»).

Pidiendo una sola sede, y como terminal (que ve solo la suya y no usa la foto del diario), pasa lo mismo: en la octava llamada, el estado de
resultados del mes baja de 169 a 85 mil bloques, el presupuesto de 170 a 86, el balance de su sede a hoy de 183 a 99 y a fin del mes anterior
de 1.185 a 160. Las ocho leen menos que antes y no tardan más desde la sexta.

Si en producción se mantienen esas proporciones, la media del balance pasaría de 3,1 a menos de 2 s y la del presupuesto, de 3,2 a cerca de
1,3 s. Es una proyección: se confirma midiendo después de pegar.

Lo que le queda al balance es leer el diario desde el punto de partida para las tres cuentas del Taller, para quedarse con unas decenas de
líneas: `fn_diario` entrega las 601 mil del año, ordenadas.

### Cuánto pesa el libro diario

Cada línea son 314 bytes. Un mes de producción (12.334 líneas en noviembre), 3,9 MB; el mes en curso de la copia (39.651), 12,5 MB, que comprimidos
viajan en medio mega. Son los mismos bytes que ya bajaban repartidos en páginas: lo que cambia es que la base arma el diario una vez y no una
por página (en la copia, cada página cuesta lo mismo que el diario entero, y son 40).

El libro del contador pide un mes. «De dónde sale» pide el período que se mira, que puede llegar hasta el día en que Finanzas empezó a
contar: hoy son tres meses, unas 35 mil líneas (11 MB); un año entero serían unas 150 mil (46 MB). **Un tope no conviene:** convertiría una lectura lenta en un error antes de tiempo, y
el corte de 8 s ya hace de freno. Si un período largo empieza a pesar, lo que toca es pedirle a la base solo las cuentas de la cifra (y la
7019, que «Venta interna» resta), con un argumento más.

## Lo que no se pudo bajar, y por qué

1. **`fn_flujo_caja_real_dias` (4,2 s de media en producción) no cambia.** Para seis días arma el libro del dinero
   (`fn_dinero_libro`, toda la plata desde el arranque) **trece veces**: siete para los saldos de cada fecha
   (`fn_cuentas_dinero_saldos`) y seis para las líneas de cada día (`fn_flujo_lineas(d, d)`, que arma el libro hasta `d` y se queda
   con un solo día). Son 149 mil bloques, casi todos del libro, y en producción 13 × 3.400 ≈ los 44 mil medidos. El libro de una
   fecha es el de la fecha mayor cortado por fecha, así que bastaría armarlo una vez; pero para pasárselo a esas dos funciones hay
   que cambiarlas a ellas y a `fn_dinero_libro`, que entre las tres llevan más de veinte migraciones ancladas y unas treinta pruebas
   que las vuelven a pegar. Va en su propia sesión, con sus ayudantes `_deshacer`.
   **Hecho después, en el ADR-0769** (`20261223214000`): el libro se arma una vez por lectura.
2. **El mes en curso se arma dos veces dentro del balance** (arriba, «Descarté»). Con las correcciones de aquí cada una de las dos
   cuesta la mitad, pero siguen siendo dos.
3. **Lo fijo del diario.** Aunque se pida un solo día, el diario vivo lee cosas que no dependen del rango:
   `fn_conteo_explicado()` recorre `movimientos` entera (filtra con una expresión que ningún índice sirve) y lo hace dos veces si el
   rango tiene mermas; `fn_claure_fuera` y `fn_aliada_filas` recorren la historia de la empresa aliada preguntando de quién es cada
   línea (`fn_dueno_de_la_linea`, una consulta por línea: en el Resumen, cerca de un tercio de los bloques de «lo rápido»). Son
   funciones compartidas con Pérdidas y con las pantallas de las aliadas.
4. **Desde la sexta llamada, el diario vivo lee más bloques, pero no tarda más.** Con el plan genérico, `fn_asientos` busca las líneas y los
   pagos venta por venta en vez de leerlos de una pasada: de 83 mil a 149 mil bloques (todos en memoria) y el mismo tiempo, de 213 a 241 ms las
   cinco primeras y de 205 a 238 ms las demás. Ya era así antes de este cambio. Se probó `alter function retail.fn_asientos … set plan_cache_mode
   = force_custom_plan`: los bloques no suben, pero cada llamada tarda **más** (de 292 a 346 ms), porque el diario llama miles de veces a
   funciones chicas (`fn_tasa_igv`, una vez por venta) y con ese ajuste cada una se vuelve a planificar. Dejando esas dos fuera del ajuste,
   de 237 a 270 ms: tampoco gana. **No se aplicó.** Lo mismo pasa en `fn_diario` al leer once meses de foto (de 12 mil a 117 mil bloques) y,
   otra vez, sin tardar más.

## Decisiones que quedan para Felipe

| Decisión | Ganas | Pagas |
|---|---|---|
| **Una sesión para el libro del dinero. Hecho: ADR-0769** (`fn_dinero_libro` una vez por lectura en el flujo y en el Resumen) | `fn_flujo_caja_real_dias` baja a una fracción (13 libros → 1) y «lo rápido» del Resumen, de 5 libros a 1 | Tocar tres funciones con mucha historia y adaptar unas treinta pruebas |
| **Guardar al cierre del día el saldo de las cuentas del Taller** (o la foto del mes en curso hasta ayer) | El balance deja de armar el diario del mes dos veces | Un dato derivado más que mantener; un trabajo programado |

## Cómo se verificó

Todo se corrió el 2026-12-23, sobre los cuerpos de `main` de ese día.

- **Idéntico, por md5 de la salida ordenada.** `node scripts/pruebas/finanzas_bajo_el_tope.mjs` arma una escena y compara la versión nueva
  con la de antes, que rearma deshaciendo los reemplazos de la propia migración. La escena: metas por día, por mes y por fecha, topes,
  gastos de tiendas, de la empresa y de las cuentas del Taller, gastos fijos, stock de hace meses con historias de costo al azar, una venta
  con una línea sin costo, y **un cambio pagado con efectivo y Yape** registrado con la función que usa la web, más otro de una prenda de la
  empresa aliada. La foto del diario queda encendida, con un mes al día y otro vencido por un gasto que llegó tarde. Se pregunta como líder,
  como integrante con «Reportes financieros», como terminal de una sola sede y sin cuenta; con sede y sin sede; el mes en curso, los dos
  anteriores, un año, un rango vacío y uno al revés; el balance a hoy y a seis fechas pasadas; el Resumen por partes. En una copia recién
  sembrada (lo que corre el CI): **33 de 33, con 227 comparaciones**. **Control:** con una función rota a propósito (un sol de más en el
  costo, la historia de costos al revés, un día de menos en la meta, un sol de más en el IGV, la línea sin costo sin contar) la comparación
  sale distinta las seis veces.
- **Lo mismo con un año de datos**, por tandas y con tres sedes: 63 comparaciones del estado de resultados, 56 del presupuesto, 47 del
  balance, 13 del valor del stock y 48 del Resumen, todas iguales.
- **Dos bases de verdad.** Dos copias iguales del año de datos, con la escena guardada, una sin las migraciones y otra con ellas: 242
  lecturas de Finanzas como líder, integrante y terminal (219 con filas) y ninguna distinta.
- **Ocho llamadas seguidas en la misma conexión** (`--ocho`), que es lo que hace la API: la tabla de arriba, con la misma respuesta las ocho;
  y aparte, de una sola sede y como terminal.
- **Las otras pantallas que leen esas tablas.** 25 lecturas de Inventario, Movimientos, Taller, Club, Pérdidas y aliadas, ocho llamadas sin
  los cuatro índices y con ellos: la misma respuesta y el mismo costo (la que más sube, 1,3 %). Cuatro ganan sin haberlas tocado: el cierre
  de mes (de 270 a 192 mil bloques), las ventas del Taller (de 17 a 2 mil), lo que falta devolver al Taller (de 5,6 a 1,6 mil) y la cuenta
  con la aliada (de 109 a 100 mil).
- **El libro diario** (`node scripts/pruebas/diario_en_una_lectura.mjs`, 14 de 14 con 50 lecturas, también con 93.703 líneas): la puerta
  devuelve las filas de `fn_diario` en su orden, las páginas de 1.000 son los tramos del arreglo, y los errores y permisos son los mismos.
  **La foto del diario sigue siendo el diario, línea por línea:** el mes leído de su foto, armado en vivo y tal como está guardado son las
  mismas líneas (54.011 en la copia con volumen), y el vigía de las fotos no ve diferencia. Con un sol de más en una línea, lo ven los tres.
- **Las pruebas de siempre.** Las 54 de Finanzas, compras, cambios, roles y aliadas que aceptan otra base, contra la copia con las dos
  migraciones y contra la misma copia sin ellas: 49 en verde, y cinco (`claure_cambios`, `claure_igv`, `claure_igv_lo_pone_cayla`,
  `claure_efectivo_claudia`, `claure_proyeccion`) en rojo **igual con y sin esto**: la base local trae guardado un gasto de S/ 5 que se le
  carga a la aliada, y esas pruebas esperan un saldo exacto. (Por lo mismo, `balance_claure` pidió reactivar en las copias dos proveedores de
  la semilla que la base local tiene apagados.) Dos miraban el texto de `fn_bal_stock` y se pusieron al día: `dos_costos.mjs` (exigía la
  llamada a `fn_costo_en_al`; ahora exige el cruce con la historia de cada sede) y `lineas_del_balance.mjs` (su mutante).
- **La migración**, pegada dos veces como lo hace el SQL Editor (todo en una transacción), en la copia sembrada y en la de un año: la
  segunda no cambia nada. Los cuatro índices se construyen en 14 a 38 ms con un año de datos.

## Qué queda sin verificar

- **Producción.** Nada de esto se midió ni se pegó allá. Los md5 de las tres funciones se comprueban contra producción antes de
  pegar (el candado lo hace solo).
- **El tiempo que gana la persona.** Los bloques bajan lo que dice la tabla; cuántos segundos son en la máquina de producción
  (2 núcleos compartidos) solo se sabe midiendo después de pegar (`pg_stat_statements` de las cinco funciones).
- **La pantalla, con los datos de la base local.** Al integrar se abrieron en el navegador el Resumen, Ganancias y pérdidas, el Balance y el
  libro diario de octubre, que salió completo por `fn_diario_entero` a través de la API (una llamada), y «De dónde sale» las ventas de CAYLA
  de octubre: sus líneas suman la cifra de la pantalla (S/ 457 menos S/ 199, S/ 258). Falta mirarlas con los datos de producción.
- **Las suites que solo corren contra la base compartida** (`balance`, `estado_resultados`, `presupuesto`, `flujo_caja` y otras traen el
  nombre de la base escrito): las corre el CI.
- **Dos lecturas que ya tardan de más con un año de datos**, con esto y sin esto: la conciliación contable (`fn_conciliacion_contable`) no
  terminó en 110 s, así que no se pudo comparar ahí, y `fn_frescura_sede` toma cerca de un minuto y quedó fuera de las ocho llamadas.
