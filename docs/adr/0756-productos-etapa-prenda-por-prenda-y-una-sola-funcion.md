# ADR-0756 · Productos: la etapa de una prenda se busca prenda por prenda, y la pantalla pide una sola función

- **Fecha:** 2026-12-22 · **Estado:** construido, **sin pegar en producción** (espera el OK de Felipe). Dos migraciones, una por parte:
  `20261223004000_etapa_de_prenda_desde_las_ordenes.sql` (parte 1) y `20261223005000_productos_pagina_en_un_viaje.sql` (parte 2, más
  cambios de la web en `apps/web/lib/catalogo-v2.ts`, `lib/productos-pagina*.ts` y `app/(app)/productos/page.tsx`).
- **Pidió:** Felipe, al aprobar las correcciones del informe `docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`
  (hallazgo H2 y su parte de H5).
- **Sigue a:** ADR-0614 (las tres etapas de una prenda), ADR-0622 (una función se reescribe sin cambiar su respuesta, con candado md5),
  ADR-0308 (el listado y los conteos de Productos), ADR-0657 (varias preguntas en un viaje, con respaldo) y ADR-0656 (se cuentan bloques).

## Parte 1 · `fn_productos_por_etapa` va de las prendas con orden hacia afuera

### El problema

`retail.fn_productos_por_etapa` dice en qué etapa está cada prenda con orden de producción: `en_produccion`, `terminada` o `en_tienda`
(ADR-0614). La etapa se deriva de la orden, el stock y los movimientos; no se guarda.

Medido en producción el 2026-12-22 con `auto_explain`: para clasificar **7 prendas** leía **162.024 bloques en 223 ms**. La llaman
`fn_productos_filtro` (Catálogo ▸ Productos la corre dos veces por entrada, 566 entradas al día), `fn_productos_aun_no_en_tienda` (Vender,
Apartados, Cambios, Buscar y Existencias: 607 ms de media, 209 veces al día) y `tienda_catalogo`. Estaba dentro de 4 de las 10 consultas más
caras de la base.

### La causa

Dos cosas juntas:

1. **La consulta preguntaba con `exists (…)` sueltos**, en el `select` y otra vez en el `where`. Postgres puede resolver un `exists` de dos
   formas: buscar para cada prenda, o copiar a memoria la lista entera una vez y consultarla (un SubPlan con hash). Y como estaban dos
   veces, lo que eligiera lo hacía dos veces.
2. **Postgres creía que había 189 prendas con orden** (medido). La explicación más probable es una deducción, porque no se leyó el
   catálogo de producción: `producciones` tiene tan pocas filas que nunca le tomó estadísticas, y a una tabla así le supone 10 páginas;
   con el ancho de sus columnas eso da unas 187 filas, y 189 es lo que salió. Con 189 por delante y tablas del tamaño de hoy (10 mil filas
   de stock, 23 mil movimientos), copiar las listas le salía más barato en su cuenta. Con las 7 de verdad, buscar por prenda es cientos
   de veces más barato.

**Analogía CAYLA.** Para saber si 7 prendas del Taller ya llegaron a una tienda, la encargada copiaba en un cuaderno el stock de todas las
tiendas y en otro todos los movimientos del año, y recién después buscaba sus 7 prendas. Y lo hacía dos veces. Ahora toma cada prenda, abre
su kardex y lee hasta el primer renglón que diga «tienda».

### Decisión

**DECIDÍ** reescribir la consulta sin tocar la regla (opción A del informe):

- Cada pregunta es una búsqueda por prenda que corta en la primera coincidencia: `left join lateral (… limit 1)`. Postgres ya no tiene una
  lista entera que armar, crea lo que crea sobre cuántas prendas con orden hay.
- Las dos lecturas (`con_orden`, `leida`) son `materialized`: cada pregunta se hace una vez.
- «¿Pasó alguna vez por una tienda?» solo cuenta si hoy no tiene stock en ninguna (`on a.llego is null`).
- No cambian el filtro `p_ids`, la firma, el lenguaje (PL/pgSQL: en SQL se volvía a planear en cada llamada de la tienda web,
  `20261106014000`), `security definer`, el `search_path` ni los permisos (nadie de afuera la ejecuta).

**DESCARTÉ:**

- **Guardar el hecho** en `productos.llego_a_tienda_en` con un disparador en `movimientos` (opción B). Columna, disparador y una carga del
  pasado para una pregunta que ahora cuesta 2 ms; y la etapa dejaría de derivarse (principio 4).
- **Analizar `producciones` o subirle el detalle de estadísticas** (opción C). Arregla hoy y vuelve a fallar cuando cambie la proporción
  entre órdenes y movimientos.
- **Mover `a.llego is null` adentro de la tercera búsqueda**, para que no se abra si la prenda ya tiene stock en una tienda. Hoy Postgres
  la abre y descarta el resultado: unos bloques por prenda. Se deja como se midió en producción.

**SE ROMPE SI:**

- Alguien vuelve a escribir las preguntas como `exists` sueltos: vuelve la lentitud, no un error. Lo frena `pruebas:productos-por-etapa-rapida`.
- La regla de ADR-0614 cambia en la función y no en la prueba: sale otro md5.
- Una migración recrea la función desde un archivo anterior: el candado de `20261223004000` no la protege de eso (solo impide que ESTE
  archivo pise un cuerpo ajeno); la prueba sí, porque mira la función viva.

### Cómo se verificó

**Misma respuesta.** `scripts/pruebas/productos_por_etapa_rapida.mjs` compara por md5 de la salida ordenada la función viva contra la de
antes (el cuerpo de `20261106014000`, recreado con otro nombre dentro de la transacción; la prueba comprueba que su md5 es el que el candado
llama «main»). La escena tiene 19 prendas, una por rama: orden abierta sin nada; terminada con stock solo en el Taller; terminada con stock
en una tienda; solo órdenes anuladas; una anulada y una abierta; abierta con stock solo en el Taller; abierta con stock solo en una tienda;
sin stock hoy y con un movimiento que pasó por una tienda como origen, y otra como destino; stock en cero en una tienda y en el Taller; sin
variantes; stock y movimientos solo en un almacén; cerrada sin nada; dos órdenes terminadas; en el Taller y con paso por una tienda. Más dos
prendas que ya existían con stock en una tienda, con una orden abierta. Y 14 formas de `p_ids`: nulo, vacío, uno de cada etapa, uno con
solo anuladas, uno sin orden, uno que no existe, varios, varios con uno sin orden, con un nulo adentro, repetidos y toda la escena.
También compara la puerta `fn_productos_aun_no_en_tienda` con la función de antes y con la de ahora, como líder y como integrante.
**28 de 28** en la copia con un año de volumen.

**Controles.** Con una regla cambiada a propósito (no mirar el destino del traslado) puesta como función viva, la prueba da 8 casos en
rojo. Con una versión que da la misma respuesta armando la lista entera puesta como función viva, los md5 pasan y falla solo «rápida»:
leyó 142.292 filas con un tope de 481.

**Rápida, sin depender de la máquina ni de la base.** La prueba cuenta las filas de `stock` y de `movimientos` que lee la función
(`pg_stat_xact_user_tables`) y exige que no pasen de las que tienen las prendas con orden, la primera vez y con el plan ya guardado (la
octava llamada). Antes de contar arma, dentro de su transacción, 300 prendas SIN orden con tanto stock y tantos movimientos como tiene
producción (10.800 y 21.600 filas; allá, 10.275 y 23.401) y deja que Postgres elija su plan, sin forzarle ningún ajuste. Así repite el problema de verdad en
cualquier base (2026-12-23, base recién sembrada, como la del CI):

| Lo que Postgres sabe de las órdenes | La función de antes | La nueva |
|---|---|---|
| Nada (así está producción) | 89.064 filas, 202.322 bloques, 37,7 ms | 45 filas, 437 bloques, 0,1 ms |
| Todo medido | 69 filas, 863 bloques, 1,0 ms | 40 filas, 450 bloques, 0,2 ms |
| Todo medido, con los ajustes de producción | 69 filas, 849 bloques, 1,0 ms | 36 filas, 434 bloques, 0,1 ms |

El tope en los tres casos es 235 filas. La causa, que arriba era una deducción, quedó confirmada el 2026-12-23 leyendo el catálogo de
producción: Postgres nunca midió `producciones` (`reltuples = -1`). La función de antes solo es lenta en ese caso, y la nueva lee lo mismo
lo sepa o no.

**Medido** (bloques de `explain (analyze, buffers)`; los milisegundos son de una máquina cargada):

| Dónde | Antes | Después |
|---|---|---|
| Producción, 7 prendas con orden (2026-12-22, solo lectura, sin el filtro `p_ids`) | 162.024 bloques, 223 ms | 740 bloques, 2,5 ms |
| Copia con un año de volumen, 23 prendas con orden, ajustes de fábrica | 809 bloques, 0,8 a 1,9 ms | 817 bloques, 1,6 a 2,5 ms |
| La misma, con 300 órdenes anuladas (Postgres cree que hay 200 prendas) y los ajustes de producción (`random_page_cost` 1,1, sin JIT) | 804 bloques, 0,9 a 1,2 ms | 771 bloques, 1,0 a 1,4 ms |
| La misma, con estadísticas viejas (Postgres cree que hay unas 3.000) | 966 bloques, 1,2 a 4,2 ms | 932 bloques, 1,2 a 1,7 ms |

Y el plan que producción elegía, escrito a propósito en la copia con volumen (la escena de la prueba, 19 prendas con orden): la versión
que arma la lista entera lee **41.341 bloques en 443 ms**; la función, **668 bloques en 1,5 ms**, con las mismas filas.

**La lentitud de la función de antes no se reproduce en la copia con un año de volumen, y hay que decirlo** (sí con el tamaño de
producción: la tabla de arriba). Con tablas 15 veces más grandes que las de producción, armar las listas le sale más caro a Postgres que 200 búsquedas, y la función de antes ya buscaba prenda por prenda: lee
lo mismo que la nueva. Lo de producción era de sus tamaños de hoy más la falta de estadísticas. La consulta nueva deja de depender de esa
cuenta: su plan, visto con `auto_explain` en el régimen de las 300 anuladas, son tres búsquedas con `limit 1` que parten del índice de
`variantes` por prenda; en los tres regímenes lee unos 35 bloques por prenda con orden. La meta era menos de 5 ms y de 2.000 bloques con
la escena y el volumen: se cumple.

### Qué queda sin verificar

- **El número de producción con `p_ids`.** La medición de producción se hizo con la consulta sin ese filtro. El filtro solo recorta
  `con_orden`, antes de las búsquedas.
- Al pegarla, la tienda web rearma su catálogo una vez: su huella (`tienda_catalogo_version`) mira esta función.

## Parte 2 · Productos pide una función: `fn_productos_pagina`

### El problema

Catálogo ▸ Productos se abre unas 566 veces al día y cada vez pide dos funciones con los mismos filtros (`app/(app)/productos/page.tsx`):
`fn_productos_listado` (la página; 768 ms de media en producción) y `fn_productos_facetas` (cuántas prendas hay en cada opción del
filtro; 1.067 ms). Son las dos consultas del ERP que más tiempo le cuestan a la base: 17 % entre las dos. Cada una calcula por dentro
`fn_productos_filtro`, que recorre todas las variantes del catálogo con su precio en la sede, corre el buscador y pregunta la etapa de
las prendas del Taller. Lo mismo, dos veces, en dos peticiones que compiten por los 2 núcleos de la base (H5 del informe). Y cuando lo
buscado solo existe entre las descontinuadas, la pantalla pide el par una segunda vez.

**Analogía CAYLA.** Para armar la vitrina y para contar cuántas prendas hay de cada categoría, dos personas sacaban del almacén todas
las prendas, cada una por su lado, y las revisaban una por una. Ahora las saca una sola, una vez, y de esa misma mesa sale la vitrina
y sale el conteo.

### Decisión

**DECIDÍ:**

1. **Una puerta nueva, `retail.fn_productos_pagina(…)`**, con los argumentos de `fn_productos_listado`. Devuelve un sobre:
   `{ listado: [las filas de fn_productos_listado, en su orden y con sus nombres], facetas: {lo que devuelve fn_productos_facetas} }`.
   Calcula el filtro una vez (`filas as materialized`) y con esas filas arma las dos respuestas.
2. **Cada respuesta se arma con la cadena de su función, copiada tal cual** (los mismos CTE, en el mismo orden, con sus comentarios),
   cada una en su propio `with`, sin compartir nada más que el filtro. Lo único propio de la función nueva es el filtro compartido, el
   orden de las filas (viaja en `n_fila`, un `row_number()` con las claves del `order by` de la lista) y el sobre.
3. **El filtro compartido va con el stock de la sede cuando hay sede**, como lo piden los conteos. La lista lo pide con stock solo
   con «hay en la sede» y «sin stock en la sede»; en los demás casos no lee esas columnas, así que su respuesta es la misma.
4. **Las dos de antes no se tocan.** La web publicada las sigue llamando, la web nueva vuelve a ellas si la función no está o falla,
   y son el oráculo de la prueba.
5. **`plan_cache_mode = force_custom_plan`**, por la razón de sus vecinas (ADR-0194): es PL/pgSQL con filtros opcionales, y desde la
   sexta llamada en una conexión Postgres pasaría a un plan genérico que no sabe qué filtros vienen vacíos (70 ms → 800 ms medidos en
   `fn_productos`). PostgREST reutiliza las conexiones.
6. **La web pide el par en un viaje** (`leerListaYConteos` → `leerFilasYFacetas`). Si la función nueva no entrega una respuesta bien
   formada (no existe todavía, se le quitó el permiso, falló), pide las dos de antes, a la vez, como hoy: la pantalla se porta igual
   que antes también cuando algo falla. Para volver atrás sin publicar: `revoke execute … from authenticated`.
7. **Lo que el listado no trae** (descripción, tejido, patrón, empresa, rasgos, foto general: tres lecturas de hasta 20 filas) se pide
   en la última ronda, junto a las existencias, los precios de las tiendas y las campañas, y solo para la lista que se va a dibujar.
   Antes se pedía apenas llegaba la lista (mientras los conteos seguían calculándose) y, si después se mostraban las descontinuadas,
   se había pedido para una lista que se descartaba.

**DESCARTÉ:**

- **Componer**: que la función nueva llame adentro a las dos de antes, como `fn_mi_sesion` hace con las suyas (ADR-0657). Ahorra una
  petición, pero no el filtro repetido, que es el costo. Aquí se decide al revés que en ADR-0657 y por eso se dice: allá lo que se
  repetía era barato de componer; aquí lo que se repite está dentro de las dos funciones.
- **Pasar las filas del filtro como parámetro** (un arreglo) a las dos de antes: habría que reescribirlas, y un arreglo de 24 mil
  filas pesa más que el CTE.
- **Que la red de la página salga de la de los conteos** (una llamada menos a `fn_existencias_base`). Medido con un año de volumen:
  2.417 bloques menos de 124 mil y unos 150 ms de 1.984. A cambio, la copia de la lista dejaría de ser el texto de
  `fn_productos_listado` y dependería de un CTE de los conteos. La causa de fondo está en otro lado: `fn_existencias_base` con una lista
  corta de prendas recorre todo `stock` (2.397 bloques y unos 40 ms para las 20 de una página). Arreglar eso le sirve a todos los que
  la llaman; queda anotado como pendiente.
- **Los vocabularios por `conCopiaPorVersion`** (categorías, colores, marcas, proveedores, tallas, temporadas): salió de esta actividad;
  lo hace un módulo común para todas las pantallas.

**SE ROMPE SI:**

- Alguien cambia `fn_productos_listado` o `fn_productos_facetas` y no `fn_productos_pagina`: la pantalla mostraría una cosa u otra
  según el camino. Lo frena `pruebas:productos-pagina`, que compara las respuestas y exige que el texto de cada cadena esté idéntico
  dentro de la función nueva (dice qué tramo ya no coincide). El mismo reemplazo anclado que se aplique a una se aplica a la otra: el
  texto es el mismo, solo cambia la sangría.
- `fn_productos_filtro` cambia lo que significa `p_con_stock`: la lista dejaría de poder compartir el filtro de los conteos.
- Una página trae más de 1.000 variantes: por la lista, PostgREST las cortaba en 1.000 sin avisar; por el sobre llegan todas. Hoy no
  pasa (20 prendas por página, unas 7 variantes por prenda), pero ahí las dos respuestas dejarían de ser iguales, a favor de la nueva.

### Cómo se verificó

**Cada parte, idéntica.** `scripts/pruebas/productos_pagina.mjs` compara (igualdad de jsonb, en una transacción `repeatable read` para
que las tres funciones vean la misma foto) la función nueva con las dos de antes: 51 combinaciones de argumentos como líder y 8 como
integrante. Sin filtros y sin sede; activas con sede, páginas 1 y 2; por categoría; solo descontinuadas; una búsqueda página por página
(cuatro páginas y una que ya no existe); activas, descontinuadas y todas; dos palabras; sin resultados; por empresa (CAYLA y CLAURE); las
cinco disponibilidades (las de la red, también su página 2); los seis órdenes; uno y dos colores, una familia, una talla, precio,
temporada y «sin temporada»; una marca, «sin marca» y «sin proveedor»; las cinco faltas; y los bordes del paginado. La escena tiene 12
prendas propias: con poco stock y ventas recientes, solo en otra tienda, descontinuada, con todas sus tallas apagadas, de la otra
empresa, de prueba, y una en cada etapa del Taller (las dos que aún no llegan a una tienda no salen por ningún camino).
**87 de 87** en la copia con un año de volumen (7 min 34 s allí: cada comparación corre las tres funciones sobre 24 mil variantes).

**Controles.** Una copia con el orden por precio cambiado da otra página; una sin el stock de la sede en el filtro da otra página con
«hay en la sede» y otros conteos al entrar; y si se cambia `fn_productos_facetas` sin tocar la copia, los conteos salen distintos.
Además se puso como función viva una copia con el total de los conteos cambiado: la prueba dio 63 casos en rojo de 87 (todas las
comparaciones, «la copia lleva tal cual la cadena de fn_productos_facetas» y el candado de la migración).

**El filtro, una vez.** Con `track_functions`, por la función nueva `fn_productos_filtro`, el buscador y `fn_productos_por_etapa` corren
una vez; por las dos de antes, dos.

**La web.** `lib/productos-pagina.test.ts` le pasa a `leerFilasYFacetas` un cliente de mentira: por el viaje único hace una llamada y
devuelve lo mismo que por las dos de antes (cuando la función no existe, perdió el permiso, se pasó de tiempo o devolvió otra cosa).
`lib/productos-pagina-reglas.test.ts` fija, campo por campo, la página que se arma con las filas.

**Medido** (copia con un año de volumen; como líder, activas, con la sede elegida, página 1; bloques de `explain (analyze, buffers)`,
la menor de dos corridas):

| | Las dos de antes (lista + conteos) | Una función | Diferencia |
|---|---|---|---|
| Al entrar, sin búsqueda | 6.765 + 118.847 = 125.612 bloques, 2.072 ms | 124.416 bloques, 1.908 ms | −1 % de bloques, −8 % de tiempo |
| Con una búsqueda de texto | 45.498 + 140.370 = 185.868 bloques, 3.003 ms | 145.200 bloques, 1.998 ms | −22 % y −33 % |

Al entrar se gana poco en bloques porque el filtro gasta en calcular el precio de cada variante, no en leer. Con búsqueda se ahorra un
buscador entero (`fn_productos_buscar_palabras`), que es lo más caro de esa lista.

**Lo que espera la pantalla** (reloj de pared: el par pedido a la vez por dos conexiones, como lo pide la pantalla, contra la función
por una; cuenta de `authenticated`, segunda llamada de cada conexión; mediana de 5 a 7 vueltas con la máquina cargada):

| | Hasta tener las dos de antes | Una función | Trabajo sumado |
|---|---|---|---|
| Al entrar, serie 1 | 1.295 ms | 1.283 ms | 1.499 → 1.283 ms (−14 %) |
| Al entrar, serie 2 | 1.679 ms | 1.746 ms | 2.030 → 1.746 ms (−14 %) |
| Con búsqueda | 1.518 ms | 1.666 ms (+10 %) | 2.638 → 1.666 ms (−37 %) |

- **Se gana** trabajo de la base (−14 % al entrar, −37 % con búsqueda) y peticiones: 2 → 1 por entrada, 4 → 2 cuando lo buscado solo
  existe entre las descontinuadas.
- **Se paga** que las dos cosas ya no corren a la vez. Con núcleos libres, la pantalla puede esperar algo más: al entrar salió igual
  dentro del ruido, y con búsqueda, 10 % más. Con la base ocupada pide menos trabajo y una conexión en vez de dos: es el caso que el
  informe midió en producción (2 núcleos, ~26 consultas por pantalla; medias de 1.067 y 768 ms para dos funciones que corren en 692 y
  312).

**Peticiones de la pantalla** (leyendo el código; líder con sede, sin filtros, sin contar el marco): 24 antes, 23 después. Cuando lo
buscado solo existe entre las descontinuadas: 29 antes, 24 después.

### Qué queda sin verificar

- **Producción.** No se midió la función nueva allá. Con los tiempos de la traza del 2026-12-22 y la parte 1 ya puesta, el filtro
  repetido serían unos 65 ms de 590 (estimado).
- **Lo que espera la persona**, con la base ocupada de verdad. La copia local no tiene el tráfico de producción: lo que se gana por
  pedir menos a 2 núcleos es una deducción del informe, no una medida de esta rama. Si después de pegarla la media de Productos no
  baja, se vuelve atrás con el `revoke` y no se pierde nada.
- **En pantalla.** No se abrió la pantalla en el navegador (esta actividad corrió sin navegador).
- **La prueba contra una base sin volumen** (la del CI): corrió solo contra la copia con volumen.
