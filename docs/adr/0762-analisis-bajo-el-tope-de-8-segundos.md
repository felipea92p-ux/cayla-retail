# ADR-0762 — Las lecturas de análisis, bajo el tope de 8 segundos: la misma pregunta, una vez y no una vez por fila

- **Fecha:** 2026-12-22; revisado y medido de nuevo el 2026-12-23 · **Estado:** construido en una rama de trabajo; **las dos migraciones
  (`20261223030000` y `20261223031000`) NO están en producción** (cada una se pega en una sola ejecución; no dependen de la web ni entre sí).
- **Pidió:** Felipe, al aprobar los 13 hallazgos del informe `docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`.
  Este ADR es el hallazgo **H9**, la parte de análisis (la de Finanzas y el control de invariantes van en otros ADR).
- **Sigue a:** ADR-0622 (rendimiento medido con un año de datos; el candado md5), ADR-0658 (CLAURE de una pasada), ADR-0377 (familias
  fuera de los motores), ADR-0208 (Frescura del piso), ADR-0354 (el historial de la prenda), ADR-0194 (la copia con un año sintético) y
  ADR-0755 (la identidad guarda su plan: abarata el permiso que aquí se deja de preguntar por fila).

## El problema

Siete lecturas de análisis rozan el corte de 8 s de PostgREST con la base todavía chica (235 MB). `pg_stat_statements`, 40 días hasta el
2026-12-22; solo cuentan las llamadas que terminaron:

| Función | Pantalla | Media | La peor | Bloques por llamada |
|---|---|---|---|---|
| `fn_frescura_sede` | Frescura del piso | 1,9 s | 7,6 s | 169 mil |
| `fn_historial_prenda` | Historial de una prenda | 3,7 s | 7,8 s | 33 mil |
| `fn_rendimiento_persona_dias` | Rendimiento | 2,0 s | 7,3 s | 38 mil |
| `fn_plan_compra` | Plan de campaña | 2,4 s | 5,9 s | 34 mil |
| `fn_analisis_sede` | Análisis | 1,8 s | 7,6 s | 28 mil |
| `fn_rendimiento_serie` | Rendimiento y Resumen de Finanzas | 1,6 s | 7,9 s | 19 mil |
| `fn_demanda_sede` | Producción ▸ Resumen | 2,2 s | 5,5 s | 16 mil |

En las últimas 24 h se cortaron `fn_frescura_sede` (una vez) y `fn_historial_prenda` (dos). Pocos bloques y mucho tiempo: en casi todas el
tiempo no está en leer, está en CPU.

## Lo que se encontró (con `auto_explain`, en una copia de main con un año de datos)

La copia es la de `scripts/carga/01_volumen.sql`: 6 tiendas, 24 mil tallas por tienda, 131 mil ventas, 263 mil líneas, 407 mil movimientos; una
tienda ligada a CLAURE, como LIM en producción. Se midió con la sesión de un líder. Los planes de esta sección son del 2026-12-22, antes de
ADR-0755; las cifras de «Resultado», del 2026-12-23, con ADR-0755 puesta.

**Casi todo es un mismo error: una pregunta que se podía hacer una vez, hecha una vez por fila.**

1. **El permiso, por cada fila de costo de todo el ledger** (`fn_historial_prenda`). Para las ~30 filas de UNA prenda recorría
   `historial_producto_cambios` entero, lo cruzaba con todas las variantes y recién al final filtraba la prenda. Por cada fila de costo —de
   cualquier prenda— llamaba a `fn_puede_ver_dinero_de_compras()`, que por dentro vuelve a planificar `fn_es_lider()` en cada llamada (una
   función SQL llamada desde otra se planifica de nuevo cada vez que corre la de afuera):
   ```
   Seq Scan on historial_producto_cambios h (actual rows=93139)
     Filter: ((campo <> 'eliminado') AND ((campo <> ALL ('{costo,costo_declarado}')) OR fn_puede_ver_dinero_de_compras()))
     Buffers: shared hit=433878
   Hash Left Join … Rows Removed by Filter: 93110        ← de 93.139 filas quedan 29
   ```
   ADR-0755 abarata cada pregunta: el historial de antes baja de 8,3 a 1,4 s como líder y de 45 a 7,0 s como integrante. Pero la sigue
   haciendo una vez por cada fila de costo del ledger, y crece con él. No es el plan genérico de la sexta llamada: es una función SQL, que
   Postgres 17 planifica en cada llamada. Ocho llamadas seguidas de la nueva leen lo mismo (234 bloques y 3 ms desde la segunda).
2. **La historia, por cada modelo y por cada talla** (`fn_frescura_sede`). La lista de prendas buscaba en `movimientos`, para cada modelo+color,
   los movimientos de TODAS las sedes de cada una de sus tallas (la primera exhibición y la llegada a CAYLA), y para cada talla su stock y su
   última llegada. Y por cada entrada al piso preguntaba «¿se apartó en ese mismo instante?» con una subconsulta que Postgres resolvía cruzando el
   índice de la hora exacta:
   ```
   SubPlan 3 (actual rows=1 loops=24035)
     BitmapAnd
       Bitmap Index Scan on movimientos_variante_ubicacion_idx (actual rows=4 loops=24035)
       Bitmap Index Scan on movimientos_created_at_idx (cost=0.00..4.61 rows=25) (actual rows=243586 loops=24035)
         Index Cond: (created_at = m.created_at)          Buffers: shared hit=4922109
   ```
   Postgres esperaba 25 filas con esa hora y eran 243 mil: una carga guardada en una sola transacción deja miles de filas con la misma hora, y
   cada búsqueda recorría la carga entera. De los 6,2 millones de bloques de una llamada, 4,9 millones eran esa línea.
3. **CLAURE, línea por línea** (`fn_rendimiento_serie`, `fn_rendimiento_persona_dias`, `fn_analisis_sede`). Lo mismo que ADR-0658 arregló en el
   plan del piso, el plan de campaña y la demanda; estas tres quedaron afuera. Análisis lo hacía por cada línea de TODA la historia de la sede:
   ```
   Hash Join (actual rows=43818)
     Join Filter: (NOT fn_item_es_de_claure(vi.id, v.ubicacion_id, v.created_at))      ← 43.818 llamadas, 4,4 s de 6,0 s
   ```
4. **La familia apagada, prenda por prenda** (`fn_analisis_sede`, `fn_plan_compra`, `fn_demanda_sede`). `fn_categoria_entra_a_motores` se
   preguntaba por cada producto o por cada talla —24 mil veces en Análisis y en la demanda; 18 mil en el plan de campaña, 3 mil en cada una de sus
   seis sumas— cuando las categorías son 44. Unos 25 µs y 2 bloques por llamada.
5. **El plan de campaña pedía las líneas de CLAURE hasta seis veces** (dos por ventana: lo vendido con prenda y lo anotado «sin registrar»), con
   ventanas que se contienen: la de 30 días está dentro de la de 90.
6. **La demanda juntaba sus tres listas de grupos con `LEFT JOIN … is not distinct from`**, que Postgres solo sabe cruzar fila contra fila: con
   1.946 grupos, 3,8 millones de comparaciones.

Y una que no es «por fila»:

7. **El plan genérico desde la sexta llamada** (`fn_plan_compra`). PL/pgSQL planifica a la medida las cinco primeras llamadas de una conexión y
   desde la sexta puede pasar a un plan genérico, que no conoce las fechas de las ventanas: cree que cada una trae un puñado de ventas y cruza
   fila por fila. Ocho llamadas seguidas en una misma sesión, con la función de main:

   | Llamada | 1 a 5 | 6 a 8 |
   |---|---|---|
   | Bloques | 243 mil | 1,03 millones |
   | Milisegundos (mediana) | 519 | 1.481 |

   PostgREST abre en promedio una conexión cada 7 peticiones (el informe, H5): no toda llamada llega a ser la sexta de su conexión, pero en
   las que viven más, sí. Cuántas son en producción no se midió. `fn_frescura_sede` ya planificaba a la medida. Las otras cuatro en PL/pgSQL
   leen algo más desde la sexta llamada, igual que antes de este cambio, pero ninguna tarda más, porque dejan de planificar en cada llamada: en
   la tienda con aliada, entre 0 y 16 % más bloques; en la tienda chica de la copia enriquecida, `fn_rendimiento_persona_dias` pasa de 5 a
   19 mil y `fn_rendimiento_serie` de 5 a 8 mil, y sus tiempos bajan de 26 a 14 ms y de 22 a 10 ms.

## Decisión

DECIDÍ:

1. **`fn_historial_prenda` va de la prenda hacia el ledger.** Lee por el índice (entidad, entidad_id) las filas del modelo y las de cada una de sus
   tallas, y el permiso se pregunta una vez (un CTE que las dos ramas leen, y solo si hay filas de costo). Se reescribe entera, con candado.
   De paso pide la misma puerta que la ficha de la prenda (`fn_tiene_acceso_retail()`, la de `productos_select`; Felipe, 2026-12-23): quien no
   ve el producto no recibe ninguna fila de su historia. Se pregunta una vez y no se nota en el tiempo.
2. **`fn_frescura_sede` lee la historia de la tienda una vez.** Un CTE `historia` (lo que entró, lo apartado y lo liberado en la tienda) alimenta la
   primera exhibición y la última llegada; las llegadas a CAYLA se leen en una pasada por `movimientos` y el stock de la tienda en otra. Lo que
   entra al piso y lo que se aparta en un mismo instante se **apila y se agrupa** por prenda y hora: no se cruza (ver DESCARTÉ). Las reglas son
   las mismas, escritas una vez: las tres de la primera exhibición (ADR-0208, revisión 9), la llegada a CAYLA y lo libre de hoy. No se tocan la
   puerta, la lista de prendas (que sigue preguntando la familia apagada), lo apartado, las bajadas ni el libro.
3. **CLAURE de una pasada en las tres que faltaban**, con `fn_lineas_de_claure` de ADR-0658 y la misma ventana y sede que cada consulta ya filtra.
4. **La familia apagada, una vez por categoría.** Un CTE (`fuera_de_motores`) o una lista (`v_fuera_de_motores`) con las categorías de una familia
   apagada; las consultas preguntan si la categoría de la prenda está ahí. La regla sigue siendo UNA —`fn_categoria_entra_a_motores`— y una prenda
   sin categoría sigue entrando.
5. **El plan de campaña pide las líneas de CLAURE una vez** (dos, si la campaña empieza antes de los últimos 90 días). Vale porque el ayudante marca
   una línea por su venta, su sede y su dueño: para una venta que ya está dentro de la ventana que mira una consulta, una lista pedida con esa
   ventana y una pedida con otra más ancha que la contenga la marcan igual.
6. **El plan de campaña planifica siempre a la medida** (`alter function … set plan_cache_mode = force_custom_plan`, como ya hace
   `fn_frescura_sede`). No toca el cuerpo ni la respuesta; cuesta planificar su consulta en cada llamada.
7. **Los grupos de la demanda se apilan y se agrupan por la llave.** `group by` trata dos vacíos como iguales, como el `is not distinct from` de antes,
   pero con una tabla de hash.
8. **A quien tiene acceso a Retail no le cambia ninguna respuesta, y queda una prueba que lo exige.** `scripts/pruebas/analisis_bajo_el_tope.mjs`
   arma «la de antes» dentro de la transacción (los reemplazos de la migración al revés; el historial, de su migración original), comprueba que
   su md5 es el de main, y compara las dos salidas en una escena con cada regla tocada, con cuatro sesiones. Cada regla lleva su CONTROL: rota a
   propósito, la comparación tiene que salir distinta.
9. **Candado md5 en las siete** (ADR-0622): cada migración aborta si el cuerpo vivo no es el de main o el suyo. `fn_historial_prenda` acepta además
   el md5 de producción, que tiene el mismo cuerpo sin comentarios. Seis van por reemplazos anclados, para no pisar la cadena de parches que cada
   una trae; el historial, entero.

DESCARTÉ:

- **Cruzar lo que entra al piso con lo que se aparta** (un `left join` entre las dos lecturas). Fue la primera versión y daba lo mismo, pero
  ninguna de las dos lecturas tiene índice: Postgres calculaba tres subidas al piso donde había 4.761 y comparaba cada una con los 4.033
  apartados de la historia de la tienda (19 millones de comparaciones, unos 2 s de 3,3). El volumen sintético no trae apartados y no lo
  mostraba; apareció al sumarlos. Con el triple de filas y las estadísticas sin refrescar, 5,3 s cruzando y 1,2 s apilando.
- **Subir el corte de 8 s o darle a estas funciones su propio `statement_timeout`.** Esconde la causa y deja la pantalla esperando.
- **Guardar lo calculado en una tabla** (la frescura por tienda, lo vendido por día): es el dato derivado que se queda viejo; ADR-0658 ya lo
  descartó para lo vendido, y aquí la causa no era el volumen sino la pregunta repetida.
- **Un índice nuevo en `movimientos`** (parcial, por las llegadas a CAYLA, o por tienda y hora para lo apartado). La pasada por `movimientos` de la
  llegada a CAYLA cuesta 9,5 mil bloques con un año de datos y, calculado por sus 23,6 mil filas, unos 550 hoy en producción: no paga tocar la
  tabla del núcleo. Queda anotado para
  cuando `movimientos` pase de unos 2 millones de filas.
- **Copiar la regla del dueño dentro de las consultas** para no llamar a `fn_dueno_de_la_linea` por cada línea de la sede con aliada: ADR-0658 ya lo
  descartó (la regla quedaría escrita en dos lugares). Ver «Lo que queda».
- **Pasar `fn_historial_prenda` a PL/pgSQL para guardar su plan:** con la forma nueva la llamada entera cuesta entre 2 y 7 ms.
- **Forzar el plan a la medida en las cinco de PL/pgSQL:** solo el plan de campaña cambia de plan desde la sexta llamada; a las otras les costaría
  planificar en cada llamada sin ganar nada medible.
- **Tocar los ayudantes compartidos** (`fn_ledger_puntos`, `fn_bajadas_del_piso_nucleo`, `fn_lineas_de_claure`, `fn_existencias_base`,
  `fn_categoria_entra_a_motores`): los usan otras pantallas, y lo que cuestan aquí se dice abajo.
- **Deducir `stock` de `stock_sedes` en el plan de campaña, o contar en dos pasos los días expuestos de la demanda** (medido: 8 % menos): ganan
  poco y cambian más texto del que conviene parchar.

SE ROMPE SI:

- **El ledger suma una tercera entidad** (hoy 'producto' y 'variante', por su `check`): `fn_historial_prenda` no la leería.
- **Alguien cambia una regla de la primera exhibición en `primera_de` y no en `exhibida`,** que es donde viven ahora. Los comentarios lo dicen y
  `pruebas:frescura-lectura` tiene los valores escritos a mano.
- **Alguien vuelve a cruzar dos lecturas sin índice** (dos CTE, o un CTE y un filtro que Postgres cree que trae tres filas): puede compararlas
  todas contra todas. El volumen sintético no lo muestra si no trae ese dato.
- **CLAURE vende más de 100 mil líneas en 90 días:** la lista del plan de campaña ya no cabe en la tabla de hash (medido con `work_mem` de 2 MB) y
  Postgres la recorrería entera por cada venta. Las seis tiendas del volumen juntas venden 64 mil.
- **Alguien cambia una de las tres ventanas del plan de campaña** sin mirar la lista compartida: solo vale mientras la de 30 días esté dentro de la de
  90 y las dos terminen en `now()`. La prueba tiene el control de la ventana que no cabe.
- **`fn_item_es_de_claure` cambia su regla y nadie cambia `fn_lineas_de_claure`** (lo ataja `pruebas:lineas-de-claure`).
- **Un motor nuevo vuelve a preguntar CLAURE línea por línea o la familia prenda por prenda.** El final de `20261223031000` lo comprueba en estas
  cinco; una función nueva no tiene quien la vigile.
- **Una migración posterior reescribe una de las siete copiando un archivo anterior:** vuelve la pregunta por fila, y un `create or replace` escrito a
  mano del plan de campaña le quita el plan a la medida. El candado de esa migración tendría que nombrar el md5 de este ADR.

## Resultado (2026-12-23, con ADR-0755 puesta; antes → después)

La tienda con aliada de la copia con un año de datos (24 mil tallas), con la sesión de un líder:

| Función | Bloques | Milisegundos | ¿Bajo 2 s? |
|---|---|---|---|
| `fn_historial_prenda`, líder | 110 mil → 234 | 1.420 → 3 | Sí |
| `fn_historial_prenda`, integrante | 438 mil → 266 | 7.020 → 2 | Sí |
| `fn_frescura_sede` (120 días) | 6,0 millones → 141 mil | 38.560 → 950 | Sí |
| `fn_rendimiento_serie` (el mes) | 133 mil → 42 mil | 349 → 45 | Sí |
| `fn_rendimiento_persona_dias` (dos meses) | 305 mil → 89 mil | 1.059 → 104 | Sí |
| `fn_analisis_sede` | 559 mil → 144 mil | 2.842 → 938 | Sí |
| `fn_plan_compra`, llamadas 1 a 5 | 243 mil → 124 mil | 519 → 333 | Sí |
| `fn_plan_compra`, desde la sexta llamada | 1,03 millones → 124 mil | 1.481 → 377 | Sí |
| `fn_demanda_sede` (28 días) | 215 mil → 95 mil | 1.516 → 1.319 | Sí; con la máquina cargada, no |

Una tienda de 5.536 tallas con stock, en la copia a la que se le sumó lo que el volumen no trae (ver «Cómo se comprobó»):

| Función | Bloques | Milisegundos |
|---|---|---|
| `fn_frescura_sede` (120 días) | 4,3 millones → 219 mil | 24.420 → 1.310 |
| `fn_plan_compra` | 904 mil → 359 mil | 960 → 462 |
| `fn_analisis_sede` | 235 mil → 73 mil | 1.046 → 457 |
| `fn_demanda_sede` (28 días) | 213 mil → 173 mil | 630 → 488 |
| `fn_rendimiento_persona_dias` (dos meses) | 30 mil → 5 mil | 112 → 26 |
| `fn_rendimiento_serie` (el mes) | 16 mil → 5 mil | 60 → 22 |

Son medianas de rondas intercaladas (la de antes, la de ahora, la de antes…) de siete u ocho llamadas seguidas en una conexión; la frescura de
antes, de una llamada por ronda. Los bloques son los de la segunda llamada en adelante y no dependen de la carga de la máquina; los
milisegundos sí, y otras sesiones la usaban: en rondas anteriores del mismo día, con más carga, la mediana de la demanda fue 2,2 s (la peor
llamada, 3,3 s) y la de Análisis 1,5 s (la peor, 2,4 s). El historial se midió con un año de ledger sumado dentro de la transacción (93 mil
filas, 36 mil de costo), porque el volumen no lo trae.

**El historial de antes, sin ADR-0755** (medido el 2026-12-22; así está producción mientras no se pegue `20261223002000`): 8.324 ms como líder y
45.151 ms como integrante.

## Lo que queda, con su porqué

- **`fn_demanda_sede` es la que menos mejora.** Lo que queda es exponer cada prenda día por día (672 mil filas prenda × día con 24 mil tallas) y
  ordenarlas para contar los días de cada grupo. Producción tiene 6,2 mil tallas en total (el informe), y sus cifras de 40 días son en buena
  parte anteriores a su arreglo del 3 de diciembre (`20261203174000`, que la dejó entre 0,1 y 0,45 s medida allá).
- **`fn_frescura_sede` sigue llamando dos veces al libro** (`fn_ledger_puntos`): una desde el núcleo de las bajadas y otra para toda la lista. El
  núcleo es compartido con el indicador de registro y con Bajadas: no se tocó. Otros 72 mil de sus 141 mil bloques son buscar por su llave el
  modelo de cada talla exhibida: 15 ms.
- **En la sede donde opera la aliada, Análisis le pregunta el dueño a cada línea de su historia** (`fn_lineas_de_claure` llama a
  `fn_dueno_de_la_linea` una vez por línea candidata: ~11 bloques y ~58 µs cada una en la copia). Crece con la historia de esa sede desde el
  arranque de la cuenta. Es una decisión para Felipe: resolver el dueño con un cruce dentro del ayudante (la regla escrita en dos lugares, lo que
  ADR-0658 descartó) o dejar de mirar toda la historia en Análisis.
- **Las cifras de producción son de antes de estos arreglos y, en dos casos (el plan de campaña y la demanda), en parte de antes de los de
  ADR-0658:** hay que volver a leerlas una semana después de pegar.

## Cómo se comprobó

- **`node scripts/pruebas/analisis_bajo_el_tope.mjs`** (nueva): 99 verificaciones. Para cada función, la de antes contra la de ahora con cuatro
  sesiones (líder, integrante con los módulos de esas pantallas, la misma sin ellos, y sin sesión; en el historial, la cuarta es una terminal,
  y sin acceso a Retail se exige que no salga ninguna fila), con los argumentos que manda cada pantalla y
  sus bordes, sobre una escena armada dentro de la transacción y sobre las tiendas que la base ya trae: 305 comparaciones en la base del seed. La
  escena trae CLAURE antes y después de su arranque (y el borde del día), dueño por la salida del libro en las dos direcciones, una familia
  apagada, una prenda sin categoría, un producto y una venta de prueba, una venta online, anotadas, lo pedido que no había, un cambio, una
  devolución, una línea de cuarentena liquidada, grupos sin talla ni color, tres campañas (dentro de los 90 días, más vieja y futura), carga
  inicial con su bajada en el mismo instante, lote, producción inventariada y sin inventariar, el pedido que sube al piso y se aparta al instante,
  dos entradas a la vez con una apartada, la liberación con entrega y sin ella, y temporadas por modelo, color y categoría. **24 controles:** con
  cada regla rota a propósito, la comparación sale distinta.
- **Con un año de volumen, y lo que le faltaba.** El volumen sintético no trae apartados, liberaciones, lotes, producción, traslados al piso,
  devoluciones, familias apagadas ni pedidos perdidos: se sumaron en una copia desechable. Sobre ella, las seis tiendas y el Taller, con el líder,
  la integrante con los módulos y sin ellos, sin sesión y (la frescura) con la llave del cron: **205 comparaciones, 0 distintas**. Y 21 reglas
  rotas a propósito, una por una: las 21 cambian la salida (la de dos entradas a la vez solo la ejercita la escena).
- **Quién ve el costo.** En 300 modelos: el líder ve 9.579 filas, 3.601 de costo; la integrante sin el dinero de compras, 5.978 y ninguna de costo;
  la misma con Facturas de compra, 9.579 y 3.601. Igual que antes.
- **La puerta del historial, con un año de cambios** (300 prendas; 96 mil a 130 mil filas de ledger): con ella y sin ella, el líder, la integrante y
  la terminal reciben exactamente las mismas filas (10.456, 5.378 y 5.378), y la llamada tarda lo mismo: 3,0 ms. Sin acceso no se lee el ledger.
- **Las suites que ya existían,** con las dos migraciones pegadas en copias del seed: 35 en verde (unas 1.300 verificaciones), entre ellas
  `frescura_lectura` (261, con valores escritos a mano), `frescura_bajadas` (184), `frescura_decisiones` (157), `metas_persona` (70),
  `piso_plan_lectura` (62), `cuadrar_piso` (44), `motores_familias_apagadas` (15) y las once de `plan_compra*`. Antes se corrieron las originales sobre
  la base sin este cambio: también en verde.
- **Las pruebas que vuelven a pegar migraciones viejas sobre estas funciones** deshacen primero este parche (`scripts/pruebas/_deshacer_0762.mjs` y
  las listas `DESHACER_*` de las suites de Frescura), igual que ya hacían con los anteriores; las que miden la versión de hoy lo vuelven a poner.
  `lineas_de_claure` (3c) compara ahora ordenadas las listas del plan de campaña, que no llevan `order by` y cambian de orden según el plan.
- **Las dos migraciones** se pegaron dos veces cada una, en una sola transacción y en los dos órdenes, sobre el cuerpo de main y (el historial)
  sobre el que tiene producción: el de main sin sus líneas de comentario da exactamente ese md5. Con cualquier otro cuerpo en una de las
  siete, su candado aborta. La vuelta atrás las deja idénticas a como estaban, y se pueden volver a pegar.

## Cómo se pega en producción

1. `supabase/migrations/20261223030000_analisis_bajo_el_tope_historial_y_frescura.sql`: una sola ejecución en el SQL Editor, con el archivo
   entero y **sus comentarios** (los reemplazos y el candado miran el texto exacto; sin ellos aborta y no cambia nada).
2. `supabase/migrations/20261223031000_analisis_bajo_el_tope_rendimiento_analisis_plan_y_demanda.sql`: lo mismo.

Las dos son `create or replace` de funciones (y un `alter function … set`): sin tablas, políticas ni disparadores, así que no pueden trabarse con
la tienda. No dependen una de la otra ni de la web (la web no cambia). Cada una termina con «QUEDÓ BIEN» y se puede pegar dos veces. Si un
candado dice «tiene otro cuerpo en esta base», producción tiene otra versión de esa función: no se pega y se regenera desde la definición real.

**Para volver atrás:** `node scripts/pruebas/analisis_bajo_el_tope.mjs --volver-atras` imprime el SQL que deja las siete como estaban (sale de
las mismas migraciones y no toca ninguna base). Se pega de una vez y comprueba sus md5. El historial vuelve a su consulta de antes, pero con su
puerta.

**Antes de pegar (solo lectura, opcional).** Tiene que devolver las siete filas con `true`:

```sql
set transaction read only;
select p.proname, md5(p.prosrc) = any (e.validos) as el_candado_pasa
  from (values
    ('fn_historial_prenda', array['ee412bbc9f1e764a703007d2dee9b25c', 'ed0a08734712cfd3ce74f2d6e74b154f']),
    ('fn_frescura_sede', array['b458fa7a542c2de03e11365795a703e8']),
    ('fn_rendimiento_serie', array['fef474e297309d0bbb16f34d91c577e7']),
    ('fn_rendimiento_persona_dias', array['d83d1f4d64f9e6924d4a30c98ac831e5']),
    ('fn_analisis_sede', array['4c1e0ccf380cb42acd9825ac39893fff']),
    ('fn_plan_compra', array['b43d6631b4b0ff469ddf371d498772d2']),
    ('fn_demanda_sede', array['71c9731baa28d85f2341798fd2186955'])
  ) as e(nombre, validos)
  join pg_proc p on p.proname = e.nombre and p.pronamespace = 'retail'::regnamespace
 order by 1;
```

## Verificado y no verificado

- **Verificado:** que las siete responden lo mismo que antes, a las mismas cuentas (arriba); que las migraciones se pegan dos veces y se pueden
  deshacer; los bloques y los tiempos de las tablas, en copias con un año de datos.
- **No verificado:** nada en producción. No se leyó su plan ni se midió allá: las causas se dedujeron de sus cifras (pocos bloques y mucho
  tiempo) y se reprodujeron en la copia. En particular, que la subconsulta de la hora exacta sea lo que pesa en la frescura de producción depende
  de cuántas filas compartan una misma hora allá; la reescritura no depende de eso.
- **Visto en el navegador** (local, líder, con las dos migraciones puestas): Frescura del piso, el historial de una prenda, Rendimiento, el
  plan de campaña, Análisis, Insignias, el Resumen de Finanzas y el del Taller cargan sin errores. La cifra por persona de Rendimiento se
  comparó con la función de antes: la misma salida. Como integrante sin dinero de compras, solo por las pruebas.
- **Riesgo:** las seis funciones parchadas por ancla quedan con su regla escrita igual que antes, pero en otro lugar del texto; una migración vieja
  pegada de nuevo sobre ellas aborta («cambió desde que se escribió esta migración») en vez de aplicarse, que es lo que se quiere.
