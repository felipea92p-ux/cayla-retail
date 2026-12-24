# ADR-0763 — Higiene de índices: Tráfico lee por un B-tree de fecha y planifica con sus fechas; `produccion_fases` pierde su índice repetido

- **Fecha:** 2026-12-22 · **Estado:** construido, y su migración (`20261223032000_higiene_de_indices.sql`) **pegada en
  producción el 2026-12-24 al mediodía**, con el OK de Felipe. Ese día la tabla tenía 12.074 filas y nadie quedó esperando.
- **Pidió:** Felipe aprobó corregir los 13 hallazgos de `docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`. Este
  es el H13, «Higiene».
- **Sigue a:** ADR-0622 (medir con volumen, contar bloques y no cambiar ninguna respuesta) y ADR-0400 (las fases de una orden).
- **Cambia:** ADR-0495, que descartó un B-tree por fecha en `retail.trafico_web` y eligió un BRIN.

## El problema

Producción, leído el 2026-12-22 de los catálogos y de las estadísticas, que cuentan desde el 12 de noviembre:

| Qué | Cifra |
|---|---|
| `retail.trafico_web` | 11.774 filas, 1,5 MB, crece unas 250 filas al día |
| Recorridos completos de la tabla | 21.432, que leyeron 120 millones de filas |
| Búsquedas por índice | 160: 155 por la llave, 5 por «un pedido una vez» y **0 por el BRIN de la fecha** |
| `retail.produccion_fases` | dos índices con las mismas columnas `(produccion_id, secuencia)`: uno único, de una restricción, y otro que no |

El informe lo resumió como «le falta el índice por el que se filtra». Al medirlo, eso resultó ser la parte chica.

## Lo que se midió

En una copia local de `main`, con pasos sintéticos dentro de una transacción con ROLLBACK, llamando a la pantalla como líder y con los dos
valores del planificador que el informe leyó en producción (`random_page_cost = 1.1` y JIT apagado). Se cuentan bloques. Los
milisegundos son de una Mac que compartían otras sesiones (se tomó la corrida más tranquila): entre dos mediciones del mismo plan se
mueven hasta un 40 %, así que sirven para comparar órdenes de magnitud, no como cifra.

### 1. Quién lee la tabla

Cuatro funciones nombran `retail.trafico_web`: `tienda_anotar_pasos`, que solo agrega, y las tres de Tienda web ▸ Tráfico. Ni `apps/web` ni
`apps/tienda` la leen directo. Una apertura de la pantalla la lee **22 veces**, 21 de ellas por un rango de `ocurrio_en`:

| Lectura | Dónde vive | Filtro | Veces en «Hoy» |
|---|---|---|---|
| La gente del período | `fn_trafico_web_personas` | el rango de fechas | 12: hoy y ayer (7), 28 días (3), el mes y 90 días |
| Las prendas | `fn_trafico_web_prendas` | el rango y `paso between 1 and 4`, cruzado por `visitante` | 3 |
| Tallas que piden | `resumen_trafico_web` | el rango y `paso in (2, 3)`, cruzado por `visitante` | 1 |
| Quién vuelve | `resumen_trafico_web` | los 180 días de antes y `paso = 0` | 4: el planificador copia la subconsulta en cada `filter` |
| Ahora | `resumen_trafico_web` | los últimos 5 minutos | 1 |
| El último dato | `resumen_trafico_web` | `order by id desc limit 1` | 1, por la llave |

### 2. La causa grande: desde la sexta llamada, un plan que no conoce las fechas

Postgres guarda por conexión el plan de cada consulta de una función. Las primeras 5 veces lo arma con los valores que le pasan; desde la
sexta puede quedarse con un plan «genérico», armado sin conocerlos, si le parece igual de barato. Para `resumen_trafico_web` ese plan
supone que cada ventana trae un puñado de filas y cruza todo con bucles anidados. Ocho llamadas seguidas a «Hoy» en una misma conexión,
con la tabla del tamaño de hoy (11.774 filas en 60 días):

| | Llamadas 1 a 5 | Llamadas 6 a 8 |
|---|---|---|
| Como se porta hoy producción (sin índice por fecha que sirva, la función sin ajuste) | 21 recorridos, 247 mil filas, 0,15 a 0,2 s | **172 recorridos, 2 millones de filas, 0,7 a 0,9 s** |
| El índice nuevo solo | 5 recorridos y 48 búsquedas, 0,16 a 0,2 s | **4.725 búsquedas, 6 a 8 s** |
| La migración entera (el índice y planes a la medida) | 5 recorridos y 48 búsquedas, 0,13 a 0,2 s | lo mismo |

Dos conclusiones:

- **El índice solo es una regresión.** Con un índice barato a mano, el plan genérico lo repite dentro del bucle: miles de búsquedas y, con
  la tabla de hoy, de 6 a 8 s por llamada, justo en el tope de 8 s que Supabase le da a quien tiene sesión. Con mil filas ya se ve. Con
  100 mil filas en dos años, la sexta llamada hizo 3.290 búsquedas y tardó 3,2 s contra 0,2 s de las cinco primeras.
- **Los números de producción no cuadran con planes a la medida.** 21.432 recorridos entre 155 lecturas de la llave (una por apertura) da
  138 recorridos por apertura. A la medida son 21; con el plan genérico, 172. Una mezcla con tres de cada cuatro aperturas en el plan
  genérico da 138. Es una deducción: se confirma en producción con la consulta de «En producción». Si es así, hoy la pantalla tarda
  unas 4 veces más de lo que tardaría con el plan a la medida, con o sin índice.

(De las 48 búsquedas por llamada, unas 30 son del propio planificador, que mira en el índice cuál es la fecha más nueva: ver el punto 5.)

### 3. Con la tabla crecida: 500 mil filas al ritmo de hoy (2.000 días, 5.566 páginas)

Una apertura de «Hoy», con el plan a la medida. Bloques de la tabla que lee cada grupo de lecturas:

| Lectura y ventana | Veces | Filas de la ventana | Sin índice | BRIN al día | BRIN, 10 % sin resumir | Los dos | B-tree |
|---|---|---|---|---|---|---|---|
| La gente, 1 día | 7 | 251 | 38.962 | 448 | 4.032 | 52 | 52 |
| La gente, 28 días | 3 | 6.980 | 16.698 | 960 | 2.112 | 327 | 327 |
| La gente, el mes | 1 | 5.481 | 5.566 | 192 | 704 | 89 | 89 |
| La gente, 90 días | 1 | 22.483 | 5.566 | 448 | 704 | 325 | 325 |
| Las prendas, 1 día | 2 | 251 | 11.132 | 128 | 1.152 | 15 | 15 |
| Las prendas, 28 días | 1 | 6.980 | 5.566 | 320 | 704 | 109 | 109 |
| Tallas que piden, 28 días | 1 | 6.980 | 5.566 | 320 | 704 | 109 | 109 |
| Quién vuelve, 180 días | 4 | 45.006 | 22.264 | 2.816 | 2.816 | 2.556 | 2.556 |
| Ahora, 5 minutos | 1 | 1 | 5.566 | 64 | 576 | 4 | 4 |
| El último dato | 1 | 1 | 4 | 4 | 4 | 4 | 4 |
| **La tabla, por apertura** | 22 | | **116.890** | 5.700 | 13.508 | 3.590 | **3.590** |
| La pantalla entera, bloques | | | 117.375 | 6.227 | 14.035 | 4.289 | 4.268 |
| La pantalla entera, ms (la mejor de 2) | | | 2.776 | 272 | 564 | 324 | 265 |
| Recorridos completos | | | 21 (10,5 millones de filas) | 0 | 0 | 0 | 0 |

- **«Sin índice»** es como se porta hoy producción. **«BRIN al día»** es su mejor caso: todos los rangos recién resumidos. **«10 % sin
  resumir»** es como queda entre dos pasadas de la aspiradora automática, que en una tabla que solo se agrega pasa cada +20 % de filas: un
  rango sin resumir se lee siempre entero, y son justo los más nuevos, los que piden «Hoy» y «ahora».
- **«Los dos»:** con el B-tree al lado, el planificador no eligió el BRIN en ninguna de las 22 lecturas. Sus dos columnas son el mismo
  plan: la diferencia entre 324 y 265 ms es el ruido de la máquina.
- **Sin índice, 2,8 s; con el B-tree, 0,3 s.** Un BRIN recién resumido tarda lo mismo que el B-tree; con el 10 % sin resumir, el doble.
- Con la tabla **de hoy** (11.778 filas, 132 páginas) la misma apertura pasa de 3.219 a 1.809 bloques, y en milisegundos la diferencia
  se pierde en el ruido (entre 0,1 y 0,3 s con índice o sin él). Con el plan a la medida, hoy la ganancia del índice es chica: es para
  cuando la tabla crezca. Quedan 5 recorridos que están bien: las ventanas de 90 y 180 días son la tabla entera.
- Los bloques se mueven cerca de 1 % de una corrida a otra: la escena se arma respecto del reloj.

### 4. Con 5 veces el tráfico: 500 mil filas en un año (el volumen que calculó ADR-0495)

Son 1.370 filas al día. La misma apertura de «Hoy», en bloques de la tabla:

| Lecturas | Sin índice | BRIN al día | BRIN, 10 % sin resumir | B-tree |
|---|---|---|---|---|
| Las 9 de un día | 50.094 | 576 | 5.184 | 262 |
| Las 6 de 28 días y del mes | 33.396 | 3.456 | 4.224 | 3.866 |
| La de 90 días | 5.566 | 1.600 | 1.600 | 2.156 |
| Quién vuelve, 180 días, 4 veces | 22.264 | 12.032 | 12.032 | 17.256 |
| Ahora | 5.566 | 64 | 576 | 4 |
| **La tabla, por apertura** | **116.890** | 17.732 | 23.620 | **23.548** |
| La pantalla entera, bloques | 118.967 | 19.851 | 25.739 | 25.947 |
| La pantalla entera, ms (la mejor de 2) | 3.574 | 1.355 | 1.780 | 1.818 y 2.230 (dos mediciones) |

Con ese volumen las ventanas largas son media tabla y mandan. El B-tree gana en las cortas y pierde en las largas, porque además de la
tabla lee sus hojas: 16 % más que un BRIN recién resumido en 28 días, 35 % más en 90 y 43 % más en 180. En total, un BRIN al día lee 25 %
menos que el B-tree y tardó 1,4 s contra unos 2; uno con el 10 % sin resumir lee y tarda lo mismo que el B-tree. De los 23.548 bloques
del B-tree, 17.256 son «quién vuelve» calculado 4 veces. Se midió con `work_mem = 64MB`: con los 4 MB de fábrica esa subconsulta deja de
caber en memoria y la pantalla tarda minutos (ver «Lo que se vio y no se tocó»).

### 5. Un día que la base todavía no midió

El 2026-11-18 la pantalla se cortó porque Postgres calculaba 1 fila para un día con 372 (`20261119002000`). Con un B-tree en la columna, el
planificador lee en el índice la fecha más nueva de verdad. Para las últimas 24 horas, llegadas después de la última medición: con el
BRIN calcula 2 filas de 197 (tabla de hoy), 50 de 249 (500 mil filas al ritmo de hoy) y 50 de 1.367 (500 mil filas en un año); con el
B-tree, 76 de 197, 236 de 249 y 1.057 de 1.367.

### 6. El índice repetido

`produccion_fases_orden_idx` y `produccion_fases_secuencia_unica` son iguales en el catálogo: B-tree, columnas `(produccion_id,
secuencia)`, las mismas clases, la misma colación y el mismo orden, sin condición ni expresiones. El segundo es único y lo sostiene una
restricción. Del primero no depende nada: ninguna restricción, ningún `cluster`, ninguna identidad de réplica, ninguna función, y en el
repo solo lo nombra la migración que lo creó (`20261014154000`, línea 136). Es el único par de gemelos exactos del esquema `retail`.

## Decisión

```
DECIDÍ:      un B-tree simple, retail.trafico_web_por_fecha, en (ocurrio_en). Las 21 lecturas filtran por un rango de esa columna y
             el paso se filtra después, sobre las filas del rango. La tabla solo se agrega y llega en orden de tiempo, así que las
             filas de un rango están juntas: el índice lee las páginas de ese rango y nada más.
DECIDÍ:      que resumen_trafico_web arme su plan en cada llamada (alter function … set plan_cache_mode = force_custom_plan), en la
             MISMA migración que el índice. Lo que cambia de una llamada a otra son las fechas y de ellas depende todo (un día son
             250 filas; 180 días, 45 mil). No es create or replace: el cuerpo, security definer, el search_path y los permisos no
             cambian, y la respuesta tampoco. Se paga planificar en cada llamada, que es lo que ya hacen las 5 primeras.
DECIDÍ:      quitar el BRIN trafico_web_cuando. Con el B-tree al lado no se eligió ni una vez (tabla de hoy, 500 mil filas al ritmo
             de hoy y 500 mil filas en un año), y tuvo cero usos en producción.
DECIDÍ:      quitar produccion_fases_orden_idx y dejar el único, que es el que impide dos fases en el mismo lugar de la ruta.
DECIDÍ:      que la migración compruebe antes de quitar: aborta sin tocar nada si el índice único no es el gemelo exacto y válido, o
             si ya existe un trafico_web_por_fecha que es otra cosa.
DESCARTÉ:    el índice solo, sin el ajuste de la función: regresión medida (punto 2).
DESCARTÉ:    un segundo índice (visitante, ocurrio_en) para que los bucles del plan genérico salgan baratos: es acomodar la base a un
             plan que parte de un cálculo equivocado. Con planes a la medida esos cruces son una pasada por el rango.
DESCARTÉ:    afinar el BRIN (rangos de 8 páginas, resumen automático). En su mejor caso lee parecido al B-tree y pesa 40 kB contra
             11 MB con 500 mil filas, pero lo que lee depende de cuándo pasó la aspiradora y el planificador no lo sabe. Los 11 MB no
             pesan en una base de 235 MB que cabe cuatro veces en memoria. Cifras en «Lo descartado, medido».
DESCARTÉ:    un índice (ocurrio_en, paso), uno parcial por paso o uno que cubra visitante: las filas del rango ya están juntas, así
             que filtrar el paso dentro del índice no ahorra páginas; y leer solo el índice pide que la aspiradora haya marcado las
             páginas, que es lo que no pasa con las filas de hoy.
DESCARTÉ:    dejar los dos índices por fecha. Con el costo de página de fábrica (4, el del Postgres local) el planificador eligió
             el BRIN para 28 días con la tabla de hoy y la leyó entera: 134 bloques contra 87 del B-tree solo.
SE ROMPE SI: alguien reescribe resumen_trafico_web con create or replace y no repite set plan_cache_mode = force_custom_plan: vuelve
             el plan genérico desde la sexta llamada de cada conexión, y ahora con un índice que lo empeora. La prueba la llama 7
             veces seguidas y sale en rojo.
SE ROMPE SI: una lectura nueva de trafico_web no filtra por ocurrio_en: este índice no la sirve. La prueba lee los planes de la
             función con la tabla crecida, y tiene la lista de quién nombra la tabla.
SE ROMPE SI: el tráfico crece unas 5 veces y las ventanas de 90 y 180 días pasan a ser media tabla: ahí un BRIN recién resumido lee
             25 % menos que el B-tree, que además tiene que leer sus hojas, y tardó 1,4 s contra unos 2 (punto 4). Antes de eso
             pesa más calcular «quién vuelve» una sola vez (ver «Lo que se vio y no se tocó»).
```

### Lo descartado, medido

Con 500 mil filas al ritmo de hoy, por apertura de «Hoy»:

| Índice por fecha | Bloques de la tabla | Pesa |
|---|---|---|
| **B-tree** (lo que se hace) | 3.590 | 10.992 kB |
| El BRIN de hoy (rangos de 128 páginas), al día | 5.700 | 24 kB |
| El BRIN de hoy, con el 10 % sin resumir | 13.508 | |
| BRIN afinado (rangos de 8 páginas), al día | 2.982 | 40 kB |
| BRIN afinado, con el 10 % sin resumir | 11.894 | |
| Los dos a la vez | 3.590: el planificador eligió el B-tree en las 22 lecturas | |

- **El BRIN afinado**, al día, lee 17 % menos que el B-tree y pesa 275 veces menos; con resumen automático lo normal sería quedar cerca de
  esa cifra. Se descartó por tres cosas. Su cifra buena depende de que algo resuma cada rango nuevo (la aspiradora, o un pedido de resumen
  que Postgres puede perder), y cuando no pasa se va hacia 11.894 sin que el planificador lo sepa. No le dice al planificador cuál es la
  fecha más nueva: el día sin medir sigue en 50 filas de 249 (236 con el B-tree), que es la clase de error que ya cortó esta pantalla. Y
  sería el único BRIN de `retail` entre 1.059 índices (1.055 B-tree y 3 GIN). Lo que ahorra, 11 MB con 500 mil filas, no pesa en una base
  de 235 MB.
- **Los dos a la vez**, con el costo de página de fábrica (`random_page_cost = 4`) y la tabla de hoy: el planificador eligió el BRIN para
  las tres lecturas de 28 días y leyó la tabla entera (402, 134 y 134 bloques contra 261, 87 y 87 del B-tree solo; 1.462 por apertura
  contra 1.227).
- **El índice solo** y **`(visitante, ocurrio_en)`**: punto 2.

## Lo que se vio y no se tocó

Es de la función, no de los índices, y cambia su cuerpo: va aparte, con candado md5 y comparación de respuestas (ADR-0622).

- **«Quién vuelve» se calcula 4 veces por apertura.** La subconsulta de los 180 días de antes se copia en cada `filter` de la cuenta: con
  500 mil filas son 2.556 de los 3.590 bloques que la pantalla lee de la tabla (71 %). Calculada una vez serían 639.
- **Esa subconsulta tiene un tope de memoria.** Postgres la compara contra una tabla en memoria mientras quepa en `work_mem`; si no,
  compara fila contra fila. Con los 4 MB de fábrica cabe con 39 mil filas de «entró» en los 180 días (el ritmo de hoy) y ya no cabe con
  212 mil (500 mil filas en un año): ahí tardó 34 s ella sola, medida aparte. El tope exacto no se midió, y falta saber el `work_mem` de
  producción.
- **`fn_trafico_web_personas` corre 12 veces por apertura**, 7 de ellas para ventanas de un día.
- **El salto de la sexta llamada puede estar en otras funciones PL/pgSQL que reciben fechas** (las de Finanzas y análisis del hallazgo
  H9, que rozan los 8 s). Se mira igual: 8 llamadas seguidas en una conexión, con la consulta de «En producción».

## Lo que se decidió NO hacer

Del mismo hallazgo H13, con sus cifras de producción, para que nadie repita el análisis:

- **Quitar los índices «sin uso».** En las tablas con tráfico, los índices con cero usos en 40 días pesan de 8 a 16 kB cada uno y están en
  tablas de decenas de filas (`cambios` 33, `devoluciones` 4, `separaciones` 13, `transferencias` 2…). Están sin uso porque la tabla es
  chica y Postgres prefiere recorrerla; van a servir cuando crezcan. Entre todos pesan menos de 1 MB. Ninguna tabla caliente
  (`variantes`, `productos`, `stock`, `movimientos`, `ventas`) tiene un índice sin uso.
- **Autovacuum propio por tabla.** Las dos tablas que se reescriben sin parar (`diario_foto_lineas`: 22 mil filas, 4,9 millones de
  inserciones y otros tantos borrados; `rendimiento_estado`: 1.153 filas, 982 mil) tienen cero filas muertas y no están infladas: el
  autovacuum pasó 286 y 937 veces. La causa, reescribirlas enteras, la corrige otra actividad (H10).
- **`to authenticated` en las 133 políticas que no lo llevan.** No gana nada medible para una cuenta con sesión y es un riesgo para los
  otros roles que leen.
- **Índices para las 685 llaves foráneas que no tienen.** Las tablas son chicas y las filas padre no se borran nunca (regla del repo).

## Verificación

- **`node scripts/pruebas/higiene_de_indices.mjs`: 40/40** contra una copia con la migración pegada (como queda el CI), todo con ROLLBACK.
  Mira la base tal como está, parte del estado de antes, pega la migración dos veces, hace crecer la tabla a 100 mil filas y lee con
  `auto_explain` los planes de adentro de `resumen_trafico_web`, llamada como líder: las 22 lecturas entran por el índice en «Hoy» y en
  «30 días», ninguna recorre la tabla y 7 llamadas seguidas leen lo mismo. Tiene 9 controles que rompen algo y exigen el rojo: el BRIN de
  antes, ningún índice por fecha, la función sin su ajuste, el gemelo de vuelta y la tabla sin su candado único.
- **La respuesta no cambia.** 60 combinaciones de período y filtro (10 por 6) dan la misma huella md5 con lo de antes y con la migración,
  sobre las mismas 100 mil filas, y las 60 respuestas son distintas entre sí (`--respuestas`). La prueba repite 4 en cada corrida.
- **Las pruebas que ya existían, contra la copia migrada:** `tienda_trafico_resumen.mjs` 90/90, `tienda_trafico.mjs` 21/21 y
  `produccion_fases.mjs` 27/27.
- **Pegada dos veces** con `psql -1` (una transacción, como el SQL Editor): la segunda solo avisa «no existe» y «ya existe» y deja el
  catálogo idéntico. La función conserva su cuerpo (md5 `63267b770a20eecb7643120a39370f09`) y queda con
  `search_path=retail, public; plan_cache_mode=force_custom_plan`.
- **Si lo que encuentra no es lo que espera, aborta:** sin el índice único, con un único de otra forma, o con un `trafico_web_por_fecha`
  que es otra cosa (tres casos de la prueba).
- **Vigías:** `sin-drop-trigger`, `versiones` (ninguna repetida) y `fechas-fijas`, en verde.

## Qué queda sin verificar

- **Que producción esté en el plan genérico.** Es una deducción de sus contadores (punto 2). Se confirma con la consulta de abajo.
- **El `work_mem` de producción** y, con él, dónde queda el tope de «quién vuelve».
- **`auto_explain` en el CI.** La prueba lee con él los planes de adentro de la función. En el Postgres local de Supabase viene cargado y
  `postgres` lo puede encender; se da por sentado que la imagen del CI es igual. Si no, esos casos salen en rojo diciendo por qué.
- **`pnpm migraciones:partes-sin-deadlock`** no se corrió: mide contra la base `postgres`, que comparten otras sesiones. La migración no
  crea políticas ni disparadores.
- **«Separó» y «recogió» con volumen.** Los pasos sintéticos llegan hasta «a la bolsa»: el seed no tiene pedidos web. Esas ramas las
  cubren los 90 casos de `tienda_trafico_resumen.mjs`, con pocas filas.
- **Los milisegundos.** La máquina donde se midió estaba cargada; los bloques no dependen de eso.

## En producción

Se pega entera y de una vez, en cualquier momento: no depende de la web ni la web de ella. Toma `trafico_web` y `produccion_fases` en exclusiva unos
milisegundos; si alguien las tiene ocupadas más de 3 s, falla sin cambiar nada y se vuelve a pegar. Se puede pegar dos veces.

Para confirmar el plan genérico antes de pegar, y que desapareció después (solo lectura; cambia el id por el de una cuenta de líder):

```sql
begin transaction read only;
set local request.jwt.claims = '{"sub":"<auth_user_id de un líder>","role":"authenticated"}';
set local role authenticated;
select n,
       pg_stat_get_xact_numscans('retail.trafico_web'::regclass) as recorridos_hasta_aqui,
       clock_timestamp() as empieza,
       length(retail.resumen_trafico_web(retail.fn_hoy_lima(), retail.fn_hoy_lima())::text) as largo
from generate_series(1, 8) n;
rollback;
```

Cada fila es una llamada: la diferencia de `recorridos_hasta_aqui` entre una fila y la siguiente son los recorridos de esa llamada, y la
de `empieza`, lo que tardó. Probada en la copia local con la tabla de hoy: antes de la migración, 21 recorridos en cada una de las 5
primeras y unos 170 desde la sexta, que además tarda varias veces más; después, 5 en cada una de las 8. En producción las cifras
pueden ser otras; lo que se busca es el salto en la sexta.

`pnpm migraciones:verificar`, que informa y no bloquea, va a listar `20261023230000` y `20261014154000` como «prometen un índice que no
está»: es lo esperado. Los diccionarios de `docs/datos/generado/` solo listan índices únicos: ninguno cambia.

## Cómo se repite

Contra una copia de la base con todas las migraciones, nunca contra la que comparten otras sesiones. Todo corre con ROLLBACK.

```
node scripts/pruebas/higiene_de_indices.mjs --base <copia>                                        # la prueba
node scripts/pruebas/higiene_de_indices.mjs --base <copia> --seguidas --filas 11774 --dias 60     # punto 2, la tabla de hoy
node scripts/pruebas/higiene_de_indices.mjs --base <copia> --seguidas --filas 100000 --dias 730 --llamadas 6   # punto 2, 100 mil filas
node scripts/pruebas/higiene_de_indices.mjs --base <copia> --medir --filas 500000 --dias 2000     # punto 3
node scripts/pruebas/higiene_de_indices.mjs --base <copia> --medir --filas 11774 --dias 60        # punto 3, la tabla de hoy
node scripts/pruebas/higiene_de_indices.mjs --base <copia> --medir --filas 500000 --dias 365 --work-mem 64MB   # punto 4
node scripts/pruebas/higiene_de_indices.mjs --base <copia> --medir --filas 500000 --dias 2000 --brin-con "pages_per_range = 8"   # el BRIN afinado
node scripts/pruebas/higiene_de_indices.mjs --base <copia> --medir --filas 11774 --dias 60 --costo-pagina 4   # los dos índices, costo de fábrica
node scripts/pruebas/higiene_de_indices.mjs --base <copia> --respuestas                           # las 60 respuestas, antes y después
```
