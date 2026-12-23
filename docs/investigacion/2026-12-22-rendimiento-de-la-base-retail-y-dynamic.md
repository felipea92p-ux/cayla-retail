# Rendimiento de la base de CAYLA: Retail, tienda web y Dynamic (2026-12-22)

Informe para Felipe. Rama `claude/cayla-postgresql-optimization-c4aeb0`. **Este documento es el análisis: al escribirlo no se cambió nada en
la base ni en el código.** Lo que se construyó después está en los ADR-0755 a 0767, y lo que hubo que corregir de aquí, en la sección 8 bis.
Todo se midió en producción con consultas de lectura (catálogos y estadísticas, nunca datos de personas ni de clientes) y leyendo el
código de `apps/web`, `apps/tienda` y del repo de Dynamic.

Sigue a ADR-0013 (geografía), ADR-0194 y ADR-0622 (rendimiento con un año de datos), ADR-0603 (tiempo real), ADR-0656 (vigía de
rendimiento), ADR-0657 (identidad en un viaje) y ADR-0727 (vigía de capacidad). Parte de lo que esos ya arreglaron y respeta lo que
ya descartaron (sección 6).

## En corto

- **La base no es lenta por tamaño ni por memoria.** Pesa 235 MB, lee todo desde memoria y no tiene bloqueos. Es lenta por **cómo se
  le pregunta**: muchas preguntas chicas a la vez, muchas repetidas, y unas pocas que recorren toda la base para responder por un
  puñado de filas.
- **Dynamic:** leer `jornadas` tarda 528 ms porque sus políticas de seguridad llaman cuatro funciones **por cada fila**. Escrita
  como `marcajes` (que se corrigió el 30 de octubre), tarda 5,6 ms. El patrón lento sigue en 177 políticas de 111 tablas, y el
  asesor de Supabase no lo ve.
- **Retail:** para clasificar 7 prendas con orden de producción, `fn_productos_por_etapa` recorre **dos veces todos los movimientos
  de todas las tiendas** (162 mil lecturas, 223 ms). Reescrita, la misma respuesta sale en 2,5 ms. Está dentro de 4 de las 10
  consultas más caras.
- **Más de la mitad del tráfico son sondeos.** Las pestañas del ERP hacen 112 mil peticiones al día para preguntar «¿cambió algo?».
  Una pestaña de Vender hace unas 50 por minuto. Para impresión y tickets: unos 36 mil sondeos al día para recoger unos 26 eventos.
- **El aviso en tiempo real cuesta el 13 % del trabajo de la base** para unas 7 pestañas. El vigía de rendimiento no lo mide.
- **Cada pantalla del ERP hace entre 26 y 42 consultas, en 4 a 8 rondas,** contra una base de 2 núcleos. Por eso una lectura que
  cuesta 1 ms tiene una media de 35 ms y, 1 de cada 20 veces, pasa de 200 ms.
- **Dynamic:** cada marcación de asistencia hace que cada pestaña abierta del panel vuelva a pedir la Bandeja entera (32 a 41
  peticiones).
- **La tienda web** rearma un catálogo de 862 KB unas 780 veces al día: cada movimiento de inventario de cualquier sede lo dispara.
- **Hoy hay pantallas que se cortan:** 12 funciones de Finanzas y de análisis rozan el tope de 8 s. El control diario de
  invariantes no terminó unos 9 de los últimos 40 días.
- **Geografía:** desde Perú, las páginas del ERP entran a Vercel por Washington y de ahí viajan a São Paulo: ~120 ms de más en cada
  navegación. São Paulo y Virginia quedan igual de lejos de Lima.

## 1. Cómo se hizo

**Estudio previo.** Antes de abrir la base se estudió, leyendo las fuentes y no de memoria: la documentación oficial de PostgreSQL
(EXPLAIN, estadísticas del planificador, índices, seguridad por fila, volatilidad de funciones, caché de planes de PL/pgSQL,
vacuum), *PostgreSQL 14 Internals* de Egor Rogov, *Use The Index, Luke* de Markus Winand, la documentación de Supabase (rendimiento
de RLS, planes de consulta, conexiones, timeouts, Realtime, autenticación en Next.js), la de PostgREST (transacciones por petición,
pool de conexiones, conteos), la de Next.js y Vercel (lecturas en paralelo, caché, regiones, proxy) y artículos de pganalyze,
pgMustard, Crunchy Data y depesz. Tres de esas líneas reprodujeron sus afirmaciones en un Postgres 17 local. Lista al final.

**Medición.** El 2026-12-22, de 17:50 a 18:40 de Lima (hora punta):

- `pg_stat_statements` (40 días, desde el reinicio del 2026-11-12) y las fotos horarias del vigía (`rendimiento_fotos`).
- Estadísticas de tablas, índices, políticas, funciones, triggers, conexiones y configuración.
- Los registros de la API de Supabase de las últimas 24 h: cada petición con su ruta, su origen y su tiempo.
- Planes reales con `EXPLAIN (ANALYZE, BUFFERS)` como una cuenta de líder y una de integrante, dentro de transacciones de solo
  lectura. Para ver dentro de las funciones se encendió `auto_explain` solo en esa conexión.
- Cuatro lecturas del código, una por aplicación, cada hallazgo con su archivo y su línea.

**Verificación.** Las dos correcciones principales se probaron en producción en modo lectura: la consulta reescrita junto a la
original, comparando tiempo, lecturas y filas. Una hipótesis propia se descartó con datos (sección 4.1).

**Límites.** `pg_stat_statements` solo cuenta lo que termina bien y no ve dentro de una función. No hay tiempo real por pantalla y
por sede: el cronómetro del clic (ADR-0654) no tiene datos en la base. Lo que es deducción está marcado.

## 2. La foto de hoy

| Qué | Valor |
|---|---|
| Motor | PostgreSQL 17.6 en Supabase, región São Paulo |
| Máquina | Medium: 4 GB de memoria, **2 núcleos compartidos**, tope de 120 conexiones |
| Tamaño | 235 MB. Se lee desde memoria el 100 % |
| Schema `retail` | 391 tablas, 1.070 índices, 2.483 funciones, 566 triggers, 141 políticas. 66 MB de datos y 66 MB de índices |
| Schema `public` (Dynamic) | 139 tablas, 330 índices, 917 funciones, 161 triggers, 200 políticas. 26 MB de datos |
| Tablas con más filas | `movimientos` 23,6 mil, `actividad` 16 mil, `marcajes` 14,4 mil, `stock` 10,2 mil, `venta_items` 8,6 mil, `variantes` 6,2 mil, `jornadas` 6,2 mil, `ventas` 5,4 mil, `productos` 914 |

Es una base **chica en datos y enorme en catálogo**: 530 tablas y 3.400 funciones para menos de 300 mil filas. Aquí casi nunca falta
un índice. Lo que pesa es el costo fijo de cada petición, planificar funciones, y las consultas que repiten trabajo.

**A quién le trabaja la base** (40 días, 267 mil segundos de ejecución, unas 1,85 horas por día):

| Sistema | Tiempo | Llamadas | Media |
|---|---|---|---|
| ERP Retail | 53,8 % | 9,4 millones | 15 ms |
| Tienda web | 19,3 % | 0,9 millones | 56 ms |
| Realtime (aviso de cambios) | 13,3 % | 4,1 millones | 8,7 ms |
| Dynamic | 12,8 % | 0,75 millones | 46 ms |

**Quién le pregunta** (API de datos, últimas 24 h, unas 194 mil peticiones):

| Origen | Peticiones | Mediana |
|---|---|---|
| ERP, desde el navegador (sondeos y pantallas de cliente) | 112 mil | 102 ms |
| ERP, desde el servidor (lo que arma cada pantalla) | 64 mil | 42 ms |
| Dynamic, desde el navegador | 15 mil | 143 a 170 ms |

**Lo que más tiempo le costó a la base en la última semana** (ERP y tienda; por día):

| Consulta | Llamadas por día | Media | Parte del tiempo |
|---|---|---|---|
| `fn_productos_facetas` (Catálogo ▸ Productos) | 566 | 1.067 ms | 10,0 % |
| `tienda_catalogo` | 806 | 705 ms | 9,4 % |
| `tienda_probador` | 601 | 895 ms | 8,9 % |
| `fn_productos_listado` (Catálogo ▸ Productos) | 566 | 768 ms | 7,2 % |
| `campanas_firma` (sondeo) | 7.872 | 43 ms | 5,6 % |
| `stock`, lectura directa | 4.646 | 67 ms | 5,2 % |
| `tomar_impresion` (sondeo) | 12.711 | 18 ms | 3,8 % |
| `campanas_vigentes` | 4.691 | 48 ms | 3,7 % |
| `tienda_looks` | 998 | 169 ms | 2,8 % |
| `fn_productos_aun_no_en_tienda` | 209 | 607 ms | 2,1 % |
| `fn_piso_plan_lectura` | 117 | 1.067 ms | 2,1 % |

**Una aclaración sobre la CPU.** ADR-0727 midió 3 % de CPU en promedio y eso sigue siendo cierto: la máquina está ociosa casi todo
el tiempo. El problema no es el promedio, es que el trabajo llega junto. Cuarenta consultas que necesitan 5 ms de CPU cada una, si
llegan en el mismo instante a 2 núcleos, tardan 100 ms en salir todas; cada una «tardó» 50 ms aunque costara 5.

## 3. Hallazgos, del que más rinde al que menos

Cada hallazgo dice qué pasa, con qué se comprobó, por qué pasa, cómo se corrige y qué se gana. «Medido» es un número tomado en
producción; «estimado» es una cuenta hecha con esos números.

### H1 · Dynamic: las políticas de seguridad llaman funciones por cada fila

**Qué pasa.** Las políticas de `public` preguntan «¿es admin o líder?», «¿qué rol tiene?», «¿cuál es su sede?» y «¿quién es?» con
la función escrita directamente. Postgres la evalúa **una vez por fila**, no una vez por consulta.

**Evidencia (medido, la misma cuenta de integrante, las mismas 270 filas visibles):**

| Lectura | Tiempo | Lecturas de página |
|---|---|---|
| `select count(*) from jornadas` (6.225 filas), política de hoy | **528 ms** | 43.229 |
| La misma con las funciones envueltas en `(select …)` | **5,6 ms** | 750 |
| `select count(*) from marcajes` (14.392 filas, ya envuelta) | 10,6 ms | 880 |

Una cuenta de admin tarda lo mismo (482 ms): su condición es la última del `OR`, así que también paga las otras por cada fila.

**Esto ya se resolvió una vez, en una sola tabla.** El 2026-10-30 una sesión de Retail encontró que una lectura de `marcajes` era
la consulta más cara de toda la base (993 ms de media, 12,6 horas acumuladas) y corrigió sus 4 políticas con
`supabase/migrations/pegar-en-produccion-marcajes-politicas-una-vez-por-consulta-2026-10-30.sql`: 811 ms → 92 ms, las mismas filas
para 8 identidades. Dos cosas quedaron pendientes:

- **Las otras 111 tablas.** 177 políticas de `public` llaman una función propia sin envolver. `fn_es_admin_o_lider()` está en 109,
  `fn_persona_actual_id()` en 57, `fn_rol_actual()` en 36, `fn_sede_actual_persona()` en 34.
- **El repo de Dynamic.** Ese archivo advierte que el cambio debía quedar escrito en Dynamic. No está: ninguna de sus 612
  migraciones envuelve una política. Si Dynamic recrea las de `marcajes` desde sus archivos, la corrección se pierde en silencio.

**Dos casos que envolver no arregla:** `horarios_select_terminal` y `turnos_select_terminal` llaman
`fn_persona_en_roster_terminal(persona_id)`, que recibe la fila. Se corrigen como `marcajes`: se pide la lista de la terminal una
vez y se compara contra ella.

**Por qué el asesor de Supabase no avisa.** Su regla busca `auth.uid()` sin envolver y encuentra 4. No mira funciones propias.

**Corrección.**

```sql
-- hoy
using (fn_es_admin_o_lider() or persona_id = fn_persona_actual_id())
-- corregida: mismo resultado, una evaluación por consulta
using ((select fn_es_admin_o_lider()) or persona_id = (select fn_persona_actual_id()))
-- cuando la función recibe la fila: la lista se pide una vez
using (persona_id = any ((select fn_roster_terminal_actual())::uuid[]))
```

Una migración **en el repo de Dynamic** con `alter policy` (no deja un instante sin política), partida como pide su regla para el
SQL Editor, que incluya también las 4 de `marcajes`. Y un vigía en su CI que lea `pg_policy` y falle si una política llama una de
esas funciones sin envolver, con el molde de `pnpm pruebas:reglas-por-fila`.

**Qué se gana.** Las lecturas directas de esas tablas (unas 3 mil al día) dejan de pagar entre decenas y cientos de milisegundos.
Un recorrido de `jornadas` pasa de ~500 ms a ~5 ms.

**Riesgo y cómo se cuida.** No cambia qué fila ve cada quien: las funciones no dependen de la fila. Se comprueba antes de pegar,
dentro de `begin … rollback`, con la huella de las filas visibles por identidad y por tabla, como se hizo con `marcajes`.

### H2 · Retail: `fn_productos_por_etapa` recorre toda la base para responder por 7 prendas

**Qué pasa.** La función dice en qué etapa está cada prenda con orden de producción. Hoy hay 7. Para responderlo, Postgres arma
tres listas completas: las variantes con stock en tiendas (2.680), **todos los movimientos que tocan una tienda (23.636)** y las
del taller. Y arma cada lista dos veces, porque la consulta usa esos datos en el `select` y otra vez en el `where`.

**Evidencia (medido con `auto_explain`):** 162.024 lecturas de página y 223 ms para devolver 7 filas. Cada llamada hace unas 47 mil
búsquedas en el índice de `variantes`. Eso explica una cifra que sola no se entendía: `variantes` (6.209 filas) acumula **2.140
millones** de búsquedas por índice en 40 días.

**Dónde pega.** La llaman `fn_productos_filtro` (dentro de `fn_productos_facetas` y de `fn_productos_listado`, que Productos pide
juntas), `fn_productos_aun_no_en_tienda` (607 ms, 209 veces al día) y `tienda_catalogo`.

**Por qué pasa.** El planificador cree que hay 189 prendas con orden y calcula que conviene preparar las listas enteras. Con 7,
buscar prenda por prenda es cientos de veces más barato.

**Corrección probada (medido en producción, solo lectura): 2,5 ms y 740 lecturas, las mismas 7 filas.** La consulta va desde las
7 prendas hacia afuera y corta en la primera coincidencia:

```sql
with con_orden as materialized (… las prendas con orden …),
leida as materialized (
  select c.producto_id, c.abierta, t.en_taller, coalesce(a.llego, b.llego, false) as llego_a_tienda
  from con_orden c
  left join lateral (select true as en_taller from variantes v join stock s … where v.producto_id = c.producto_id limit 1) t on true
  left join lateral (select true as llego     from variantes v join stock s … where v.producto_id = c.producto_id limit 1) a on true
  left join lateral (select true as llego     from variantes v join movimientos m … where v.producto_id = c.producto_id limit 1) b
         on a.llego is null
)
select … from leida …
```

| Opción | Ganas | Pagas |
|---|---|---|
| **A. Reescribir la consulta (recomendada)** | 223 ms → 2,5 ms medido. Sin cambio de esquema. Se compara por md5 contra la de hoy, como pide ADR-0622 | Sigue siendo una consulta en cada llamada |
| B. Guardar el hecho: `productos.llego_a_tienda_en`, puesto por el trigger de `movimientos` la primera vez | La pregunta desaparece. «Llegó a tienda» no se deshace | Columna y trigger nuevos, y cargar el pasado una vez |
| C. Subir el detalle de estadísticas de `producciones` | Una línea | Frágil: vuelve a fallar cuando cambie la proporción |

**Además, en la misma pantalla.** Productos pide `fn_productos_facetas` y `fn_productos_listado` con los mismos filtros
(`app/(app)/productos/page.tsx:129-131`), y cada una calcula por dentro `fn_productos_filtro` (353 ms y 255 ms medidos) y las
existencias de la red (~45 ms, tres veces por carga). Una función que calcule el filtro una vez y devuelva página y facetas ahorra
otros ~130 ms.

**Qué se gana.** En la medición, las dos funciones sumaron 940 ms. Sin los 413 ms de la etapa quedan ~530 ms, y juntándolas, ~400 ms
(estimado). En producción la media de hoy es 1.835 ms porque además esperan turno (H5). `fn_productos_aun_no_en_tienda` baja de
~600 ms a menos de 50 ms (estimado).

### H3 · Los sondeos del navegador: 112 mil peticiones al día

**Qué pasa.** Cada pestaña abierta pregunta sola, cada pocos segundos, por 8 a 10 cosas distintas. Es el 56 % de las peticiones a
la API y cerca del 16 % del tiempo de la base.

**El inventario (leído en el código; peticiones medidas en 24 h):**

| Cada | Qué pide | Dónde vive | Al día |
|---|---|---|---|
| 5 s | `tomar_etiquetas` | Marco de toda la app, en la estación de etiquetas. Sigue con la pestaña oculta (`components/impresion/EstacionDeEtiquetasActiva.tsx:115`) | 14.033 |
| 5 s | `fn_tickets_compartidos` | Vender con caja abierta (`lib/useTicketsDelPiso.ts:40`) | 11.053 |
| 5 s | `fn_sello_caja` | Caja (`lib/useCajaEnVivo.ts:70`) | 1.489 |
| 10 s | `fn_catalogo_version` y `campanas_firma` | Marco de toda la app (`components/PreciosEnVivo.tsx:88`) | 18.620 y 12.990 |
| 10 s | La versión y **las cuatro listas enteras** de campañas, ofertas y precios | Vender con caja (`lib/usePreciosEnVivo.ts:116-141`) | ~5.800 cada una |
| 10 s | `tomar_impresion` | Marco, en la estación de la caja. Sigue con la pestaña oculta (`components/impresion/EstacionActiva.tsx:115`) | 17.576 |
| 10 s, o 60 s con el aviso en vivo | `fn_stock_huella` | Vender, Apartar, Cambios (`lib/useStockEnVivo.ts:157`) | 2.098 |
| 20 s | `fn_asesoras_de_turno` | **Uno por cada selector de responsable montado** (`lib/useDeTurno.ts:96`) | 3.863 |

**Lo que el código muestra:**

- **Vender baja las cuatro listas completas cada 10 s sin mirar antes si algo cambió.** El marco global sí mira primero la firma.
  `fn_precios_en_sede` en cada vuelta sobra: un precio propio ya sube la versión del catálogo.
- **Cuando la firma cambia, el marco rehace la pantalla abierta, muestre precios o no** (`PreciosEnVivo.tsx:49-50`): identidad,
  marco y página, unas 40 consultas. La versión del catálogo es una sola para todas las sedes y sube 294 veces al día: con cada
  foto, cada código de barras y cada talla que alguien guarda.
- **Ningún sondeo mira la sesión.** Al cerrar o vencer, siguen corriendo: de ahí los 113 errores diarios de «permission denied».
- **Nada coordina varias pestañas.** Tres pestañas del mismo equipo preguntan por triplicado.

**La desproporción (40 días, por día):**

| Qué | Cambia | Se pregunta o se recalcula |
|---|---|---|
| Campañas, ofertas y etiquetas de prenda | 119 veces (las reglas de campaña, ninguna en 40 días) | ~27.000 |
| Precios propios de sede | 9 | 6.676 |
| Impresiones y tickets compartidos | 26 | ~36.000 |
| Roles y accesos | menos de 1 | 4.570 de identidad, y un chequeo dentro de casi cada función |

**Corrección, de lo más barato a lo más estructural:**

1. **Vender mira la firma antes de bajar las listas**, como ya hace el marco. Sin cambios en la base. Ya estaba propuesto en
   `docs/innovacion/2026-11-16-campanas-ofertas.md`. Quita unas 23 mil peticiones al día.
2. **Un reloj por pestaña, no uno por pieza.** `fn_asesoras_de_turno` compartido entre todos los selectores; los sondeos se
   detienen sin sesión.
3. **Un solo pulso.** Una función `fn_pulso(sede)` que devuelve juntas la versión del catálogo, la firma de campañas y ofertas, si
   hay tickets esperando, si hay impresiones pendientes y el sello de caja. Una petición en vez de 5 a 8. Se sigue sondeando, como
   decidieron ADR-0701, ADR-0670 y ADR-0690.
4. **Una firma de campañas barata.** Hoy `campanas_firma` resuelve todas las campañas en cada vuelta (43 ms). Un contador que sube
   por trigger en las tablas de campañas y etiquetas, más el día de Lima en la llave. ADR-0363 descartó el contador porque no ve
   las campañas que empiezan o terminan por fecha; el día en la llave resuelve eso, porque la vigencia es por día
   (`fn_campanas_en_sede` recibe `fn_hoy_lima()`).
5. **Que el refresco sea puntual.** Separar «cambió un precio» de «cambió algo del catálogo», y rehacer solo las pantallas que
   muestran precios.

**Qué se gana (estimado).** Con 1, 2 y 3: de ~112 mil a ~35–45 mil peticiones al día, sin cambiar lo que ve la persona.

### H4 · El aviso en tiempo real cuesta el 13 % de la base para unas 7 pestañas

**Qué pasa.** ADR-0603 activó Realtime en `stock` y `ventas` con una idea correcta: «el socket solo avisa, no trae datos». Lo que
cuesta es el transporte elegido, «Postgres Changes». En ese modo el servidor de Realtime sondea a la base algo más de una vez por
segundo con `realtime.list_changes`, que decodifica **todo** lo que la base escribió desde la última vez.

**Evidencia (medido):** 4,08 millones de llamadas en 40 días, 35.585 segundos, 8,7 ms de media y 4 ms la más barata, 1.640 lecturas
de página por llamada. Es la sentencia que más tiempo total consume de toda la base. Había 7 suscripciones al medir.

**Por qué no se había visto.** El vigía de rendimiento (ADR-0656) mira los roles de las aplicaciones; esto corre con el rol interno
de Supabase.

**En el código** (`lib/useCambiosEnVivo.ts`): cada pantalla que escucha abre su propio canal, no lo suelta con la pestaña oculta, y
**ignora la fila del evento**. En Existencias, cada cambio de stock de la sede rehace la página entera
(`lib/useRefrescoEnVivo.ts:53`).

**Corrección.** El mismo aviso por **Broadcast**: un trigger publica «cambió el stock de la sede X» y el navegador escucha ese
tema. Como el código ya ignora la fila, el cambio en el navegador es chico. Sin suscriptores de «Postgres Changes» el sondeo deja de
correr. Supabase recomienda Broadcast «para la mayoría de los casos» por esta razón, y Dynamic ya lo usa (su ADR 0006).

No choca con el contador de stock que se descartó por bloqueos entre traslados cruzados: Broadcast inserta una fila nueva por aviso,
no actualiza una fila compartida.

**Qué se gana.** Ese 13 %, que además es trabajo de fondo que compite por los 2 núcleos en hora punta.

**Lo decide Felipe:** es un cambio sobre lo que aprobó en ADR-0603. La función no cambia; cambia el transporte.
**Mientras tanto:** sumar al vigía el rol interno de Realtime, para que el costo quede a la vista.

### H5 · Cada pantalla hace decenas de consultas contra 2 núcleos

**Qué pasa.** Desde ADR-0622 las lecturas de una pantalla van en paralelo, y eso fue correcto contra la cascada en fila. El costo
que queda es otro: son muchas, y la base tiene 2 núcleos.

**Consultas por pantalla** (leído en el código; un líder, una tienda con caja abierta):

| Pantalla | Consultas | Rondas en fila |
|---|---|---|
| Marco de toda la app | 11 | 3 |
| Inicio | ~42 | 4, más un bucle de hasta 10 |
| Caja | ~38 | 8 |
| Vender | ~35 | 4 |
| Existencias | ~35 | 4 |
| Finanzas ▸ Resumen | ~30 | por bloques, a propósito (ADR-0661) |
| Recibir | ~29 | 8 |
| Productos | ~26 | 6 |
| Traslados | ~26 | 7 |
| Producción ▸ Resumen | ~26 | 5 |

**Evidencia en la base (24 h):**

- 512 segundos al día con 30 o más peticiones del servidor en el mismo segundo; el máximo, 87.
- Lecturas triviales con piso de 18 a 25 ms, mediana de 25 a 60 ms y percentil 95 de 150 a 270 ms: `ubicaciones`, `cajas`,
  `categorias`, `fn_mi_sesion`.
- `categorias` (52 filas): mínima 0,6 ms, **media 34 ms**. La consulta es la misma; cambia cuánto espera su turno.
- En vivo, en hora punta: la misma función tardó 33 ms en una corrida y 7,5 ms minutos después.
- PostgREST abre unas **19 mil conexiones nuevas al día**, una cada 7 peticiones. Una conexión nueva arranca «en frío»: la primera
  vez que ve una función la tiene que compilar y planificar. Medido: `fn_tickets_compartidos` tarda 24,7 ms la primera vez en una
  conexión y 1,6 ms la segunda.

**De dónde salen tantas** (leído en el código):

- **Vocabularios que casi no cambian, leídos en cada pantalla:** `categorias` (28 lugares), `ubicaciones` (26), `colores` (19),
  `familias` (16), `marcas` (14), `proveedores` (14), `tallas` (10). Solo el catálogo y los posibles duplicados usan la copia por
  versión.
- **`leerTodas` pide siempre 3 páginas a la vez** (`lib/resultado.ts:72`). En una tabla de menos de 1.000 filas, 2 de las 3
  peticiones vuelven vacías. En una función, **cada página la recalcula entera**. La opción `enParalelo: 1` existe desde ADR-0192,
  pero cerca de la mitad de los lugares que la llaman (unos 27) todavía piden 3 a la vez.
- **Lo mismo pedido dos veces en una pantalla.** Caja: `cajas` 5 veces, `fn_nombres_personas` 5 o 6, `fn_gastos_de_caja` y
  `fn_comparativa_caja` 2 cada una. Recibir: las recepciones recientes 2 veces, con 7 peticiones cada vez. Existencias:
  `fn_precios_en_sede` 2 veces. Vender: `colores` 2 veces.
- **Rondas en fila que no dependen entre sí:** Caja y Recibir 8, Traslados 7, Productos 6.
- **La identidad no se guarda entre peticiones:** se pide en cada navegación, cada refresco, 23 rutas `/api` y el recordatorio de
  cierre (cada 5 minutos por pestaña, también oculta).

**Corrección.**

1. `leerTodas` con `enParalelo: 1` de fábrica: la segunda página se pide solo si la primera vino llena. Una línea.
2. Los vocabularios, por `conCopiaPorVersion`: `categorias`, `colores`, `tallas` y `marcas` ya suben la versión del catálogo.
3. `cache()` en las lecturas repetidas de Caja, Recibir, Existencias y Vender.
4. Juntar las rondas que no dependen entre sí.
5. Un tope de consultas simultáneas por pantalla (6 a 8).
6. **Experimento reversible en minutos:** fijar el pool de PostgREST en ~12 conexiones. Con 2 núcleos, 12 conexiones ocupadas
   rinden más que 40 peleando por CPU. Se mide un día el percentil 95 antes y después.
7. Para las pantallas más pesadas, una función que devuelva todo junto.

**Para que no vuelva:** un presupuesto de peticiones por pantalla en el CI, igual que el presupuesto de bloques de ADR-0656.

### H6 · «Quién eres» y «qué puedes» se vuelven a planificar en cada llamada

**Qué pasa.** PostgreSQL 17 no guarda el plan de una función escrita en SQL: la analiza y la planifica **en cada llamada**. En
`retail` hay 693 funciones SQL que no se pueden fundir en la consulta que las llama, y en Dynamic 172. Las de identidad y permisos
son todas así, y casi toda función empieza por llamarlas.

**Evidencia (medido):**

| Qué | Tiempo |
|---|---|
| «¿Es líder?»: planificar, conexión caliente | 0,43 ms |
| «¿Es líder?»: ejecutar | 0,08 ms |
| Lo mismo en una conexión nueva | 2,07 ms de plan (402 lecturas) y 0,23 ms de ejecución |
| `fn_ve_modulo('vender')`, cada vez que una función la llama | 4,2 ms |
| `fn_mi_sesion()`, conexión caliente | 7,5 ms (media en producción, 15,5 ms) |
| La misma consulta con el plan ya guardado | 0,06 ms |

Planificar cuesta entre 5 y 10 veces más que ejecutar.

**Corrección.**

- Las «puertas» que se llaman en cada petición (`fn_mi_sesion`, `fn_ve_modulo`, `fn_exigir_modulo`, `fn_puede_operar_ubicacion`,
  `fn_tiene_acceso_retail`) pasan a PL/pgSQL con **una sola consulta** que trae persona, rol, sede y terminal. PL/pgSQL sí guarda
  el plan por conexión.
- La convención de dos capas de ADR-0657 se mantiene: la regla por fila sigue en SQL sin ajustes; la puerta, en PL/pgSQL.
- `fn_ve_modulo` es la que ADR-0657 dejó pendiente «con su propia medición»: esta es la medición.

**Qué se gana (estimado).** De 4 a 7 ms menos en casi cada petición del ERP con la conexión caliente, y más en frío.

**Lo que no se propone.** Esperar a PostgreSQL 18, que sí guarda esos planes: la guía de Supabase hoy documenta hasta la 17. Ni
guardar la sesión unos segundos entre peticiones: ADR-0657 lo dejó esperando la decisión de Felipe y no hace falta para lo de
arriba.

### H7 · La tienda web rearma un catálogo de 862 KB unas 780 veces al día

**Qué pasa.** `tienda_catalogo` devuelve todo el catálogo como un JSON de **862 KB** en 590 ms; `tienda_probador`, otro de 520 KB
en 840 ms. El navegador nunca recibe el primero: el servidor lo valida entero en cada visita para dibujar 30 tarjetas.

**Por qué se rearma tanto** (leído en `apps/tienda/lib/compartido-servidor.ts` y en la migración de la huella):

- La huella que decide si rearmar cuenta **todos los movimientos de inventario desde ayer, de cualquier sede y de cualquier tipo**.
  Un traslado del taller, o una venta que no cambia ningún nivel de stock, rearma las 4 copias (una por sede y una general).
- Hay un tope de 10 minutos que cambia la llave aunque nada haya cambiado, para que «Más vendidos» no envejezca. De madrugada,
  con los rastreadores pidiendo páginas, eso solo da 24 rearmados por hora.
- **La cabecera de toda página pide `tienda_probador` (520 KB, 690 ms) para saber un sí o un no:** si hay probador. 187 veces al día.
- Los looks no usan huella: se rearman cada 30 s con visitas (947 al día). `tienda_look` arma el catálogo entero por dentro.
- «Una a la vez» es por proceso: con N instancias de Vercel, N rearmados.

**Tres cosas más:**

- **Los cortes por tiempo de la tienda no son consultas lentas.** Los 7 de hoy ocurrieron en la fase `PARSE`: la base esperaba que
  el cliente terminara de mandar la consulta. Es el mismo síntoma que ADR-0408 midió en modo transacción. Lo más probable es una
  instancia de Vercel congelada mientras rearmaba una copia en segundo plano; se confirma cruzando la hora con los registros de
  Vercel.
- **Conexiones.** 219 mil conexiones nuevas en 40 días (5.450 al día). Cada una empieza trayendo 888 filas de tipos de datos,
  porque `postgres.js` lo hace de fábrica.
- **Un precipicio.** La copia de datos de Next no guarda nada de más de 2 MB. Con el doble de prendas, cada visita iría a la base.

**Corrección.** Casi todo ya está anotado como pendiente; este informe le pone números y orden:

1. `tienda_hay_probador` para la cabecera (backlog del 7 de noviembre): quita el 10 % del trabajo de la tienda.
2. **Separar lo estable del stock** (backlog del 30 de noviembre): nombres, fotos, colores y precios por la versión del catálogo;
   aparte, un documento chico con los niveles de stock de las tres sedes. La parte pesada se rearma solo cuando alguien edita el
   catálogo.
3. «Más vendidos» por día de Lima, que la huella ya lleva, y quitar el tope de 10 minutos.
4. Looks y ficha por huella (backlog del 13 de noviembre).
5. `fetch_types: false` en `apps/tienda/lib/base.ts`.

Lo que **no** se propone, porque ya se descartó con razón: guardar el catálogo armado en una tabla, un contador con trigger en
`stock`, una réplica de lectura, subir el tope de tiempo.

**Qué se gana (estimado).** Con 1, 2 y 3 la tienda baja a menos de la mitad de su trabajo actual. Si el probador sigue el mismo
camino que el catálogo (lo estable por un lado, el stock por otro), pasa de ~19 % a menos de 5 % del trabajo de la base.

### H8 · Precios y campañas se resuelven de nuevo dentro de cada función

**Qué pasa.** Resolver qué campaña rige para cada prenda en cada sede (`fn_campanas_en_sede`: 14 tablas, 5 funciones por regla) se
hace de nuevo dentro de `campanas_firma`, `campanas_vigentes`, `fn_campanas_por_variante`, `tienda_catalogo`, `tienda_probador`,
`tienda_looks` y `tienda_ficha`.

**Evidencia (medido):** dentro de `tienda_catalogo`, los precios toman 263 ms de 605, y de esos, 113 ms son las campañas, con solo
234 lecturas de página: el tiempo se va en planificar y evaluar funciones, no en leer datos.

**Corrección.** Las de H3 (firma barata, listas solo si cambia) y H7 (rearmar menos) atacan la frecuencia, que es lo que pesa. La
resolución en sí se mira después con el método de H2. No se propone una tabla de precios vigentes: es el «dato derivado que se queda
viejo» que la migración del 31 de octubre ya descartó.

El precio que cobra `registrar_venta` no se toca en ningún caso.

### H9 · Finanzas y análisis rozan el tope de 8 segundos, y el control de invariantes se corta

**Evidencia (40 días; la peor llamada registrada, y solo cuentan las que terminaron):**

| Función | Media | La peor | Lecturas por llamada |
|---|---|---|---|
| `fn_estado_resultados` | 1,4 s | 7,9 s | 38 mil |
| `fn_rendimiento_serie` | 1,6 s | 7,9 s | 19 mil |
| `fn_historial_prenda` | 3,7 s | 7,8 s | 33 mil |
| `fn_flujo_caja_real_dias` | 4,2 s | 7,8 s | 44 mil |
| `fn_analisis_sede` | 1,8 s | 7,6 s | 28 mil |
| `fn_frescura_sede` | 1,9 s | 7,6 s | 169 mil |
| `fn_resumen_finanzas_partes` | 2,4 s | 7,5 s | 65 mil |
| `fn_rendimiento_persona_dias` | 2,0 s | 7,3 s | 38 mil |
| `fn_balance_por_tienda` | 3,1 s | 7,1 s | 107 mil |
| `fn_presupuesto_vs_real` | 3,2 s | 6,7 s | 74 mil |
| `fn_plan_compra` | 2,4 s | 5,9 s | 34 mil |
| `fn_demanda_sede` | 2,2 s | 5,5 s | 16 mil |

En las últimas 24 h se cortaron: `fn_balance_por_tienda` (2), `fn_resumen_finanzas_partes` (2), `fn_estado_resultados`,
`fn_frescura_sede` y `fn_historial_prenda` (2).

**Lo más delicado.** `fn_correr_invariantes`, el control diario que avisa si el inventario o la caja quedaron en un estado
imposible, está programado una vez al día y terminó 31 veces en 40 días, con 5,8 s de media y 7,9 s la peor. **Unas 9 corridas no
terminaron; la de hoy se cortó por tiempo.** Crece con los datos.

**Corrección.**

- **Ya:** darle a `fn_correr_invariantes` su propio tope (`alter function … set statement_timeout = '60s'`; PostgREST respeta ese
  ajuste) o correr cada invariante en su propia llamada, y que el vigía avise cuando la corrida no termina.
- Finanzas ya tiene su camino en ADR-0622: el diario se arma de cero porque los meses no están cerrados. Cerrar un mes congela su
  diario. Es decisión de negocio de Felipe.
- Para las demás, el método de H2. Los candidatos claros por lecturas por llamada son `fn_frescura_sede` y `fn_balance_por_tienda`.
- `leerTodas` (H5) triplica algunas: `fn_diario` se calcula tres veces por lectura (`lib/contador.ts:95`).

### H10 · Los trabajos de fondo reescriben tablas enteras

| Trabajo | Cada cuánto | Qué escribe en 40 días |
|---|---|---|
| Foto del diario (`rehacer_fotos_diario`) | 5 minutos | 1,6 GB de registro de escritura. `diario_foto_lineas` tiene 22 mil filas y lleva 4,8 millones de inserciones y otros tantos borrados |
| Vigía de rendimiento (`fn_foto_rendimiento`) | 1 hora | 691 MB. Reescribe `rendimiento_estado` entera cada vez. `rendimiento_fotos` ya es **la tabla más pesada de la base** (30 MB) y crece ~0,75 MB por día sin tope |

Entre los dos escriben cerca del 60 % de todo lo que escribe una base de 235 MB. Ese volumen es el que Realtime decodifica (H4) y
el que se archiva para los respaldos.

**Corrección.** Foto del diario: rehacer solo si algo cambió y escribir solo las líneas distintas. Vigía: retención (por hora 30
días, por día después) y actualizar su estado en el lugar. `cron.job_run_details` (de Dynamic) guarda 15.768 corridas desde julio
y nunca se purga.

### H11 · Dynamic: cada marcación rehace la Bandeja en todas las pestañas

**Qué pasa** (leído en el código de Dynamic; la «lectura una vez por pestaña» del 17 de noviembre ya está en `main`):

- Cada marcación de cualquier sede emite el aviso `asistencia`. Cada pestaña visible del panel responde pidiendo **la Bandeja
  entera**: 26 funciones y unas 15 lecturas de tablas en un solo lote (`lib/admin/bandeja-fuentes.ts:535`). Suma 11 si está en el
  Dashboard y 21 si está en Turnos.
- También la relanzan volver a la ventana (pasados 5 s), un respaldo cada 5 minutos y la conexión del canal: abrir en frío son dos
  rondas seguidas.
- El menú pide además la Bandeja «mía», 23 peticiones, para mostrar un solo número.

**Evidencia en la base.** Cada función de la Bandeja aparece ~9.920 veces en 40 días. Sus tiempos mínimos son de 1 a 12 ms y sus
medias de 25 a 145 ms: llegan 28 juntas a 2 núcleos (H5) y cada una se planifica de nuevo (H6).
`fn_liquidaciones_vencidas_bandeja` corre el motor de planilla por cada persona cesada sin pago: 533 ms de media, 4,9 s la peor.

**Otras pantallas** (rondas en fila; cada ronda desde un navegador en Perú cuesta ≥100 ms de red):

| Pantalla | Rondas | Peticiones |
|---|---|---|
| Marco del panel | 2 | ~70 |
| Lo mío | 3 | ~60, con `fn_planilla_calcular_persona` (0,53 s) en cada apertura |
| Bandeja | 2, y subcadenas de hasta 5 | ~43 |
| Turnos | 1 a 3 | ~29 |
| Dashboard | 2 | 22 |
| Equipo | **5** (4 no dependen entre sí) | 13 |
| Planilla | **4** | 10 y más |
| Terminal, al abrir | **5** | 9 |

Planilla: `fn_grati_cts_periodo` tarda 2,8 s de media y 7,8 s la peor, con 584 mil lecturas por llamada: llama hasta 4 veces a
`fn_provisiones`. La terminal lee `horarios_asignados` sin ningún filtro (`lib/terminal/sugerencias.ts:73`), con la política por
fila de H1.

**Corrección.**

1. H1, las políticas.
2. Ante un aviso, releer solo lo que depende de ese tema, no la Bandeja entera.
3. El menú, con una función que devuelve conteos; la lista, solo dentro de la Bandeja.
4. Una función «bandeja» que devuelva todo: 1 petición en vez de ~40.
5. Juntar las rondas independientes de Equipo, Planilla y la terminal.
6. «Lo mío»: calcular la planilla al abrir esa tarjeta, no al entrar.

Los puntos 2 a 5 coinciden con el orden que el estado de Dynamic dejó anotado el 2026-11-17.

### H12 · Geografía: Perú → Washington → São Paulo

**Evidencia (medido desde una Mac en Perú, con la conexión ya abierta):**

| Qué | Tiempo hasta el primer byte |
|---|---|
| Página estática del ERP, servida por el borde de Vercel | 159 ms |
| Ruta del ERP que corre en la función (São Paulo) y hace una consulta | 280 ms |
| Ida y vuelta a AWS São Paulo | 107 a 120 ms |
| Ida y vuelta a AWS Virginia | 104 a 113 ms |

La cabecera de Vercel dice `iad1::gru1`: la petición entra por Washington y viaja a São Paulo. El `proxy.ts` corre en Washington:
Vercel lo despliega en todas las regiones sin importar la configurada. No consulta la base (solo `getClaims()`), así que no paga
ese tramo. ADR-0013 movió la función a São Paulo suponiendo que quedaba más cerca de Perú que Washington; medido hoy, quedan igual,
y la entrada sigue siendo Washington.

| Opción | Ganas | Pagas |
|---|---|---|
| **A. Dejarlo y reducir viajes (recomendada)** | Nada que migrar. Cada viaje que se ahorra con H3, H5 y H11 vale 100 a 280 ms | El desvío sigue |
| B. Mover la base y las funciones a Virginia | ~120 ms menos en cada navegación del ERP | Migrar el proyecto de Supabase: proyecto nuevo, corte, sesiones. La operación más riesgosa de esta lista |
| C. Mover solo las funciones a Washington | Nada | Cada ronda de consultas pagaría los ~120 ms |

Antes de pensar en B hay que medir desde las tres sedes: cada proveedor de internet enruta distinto (en los registros de Supabase
hay entradas por Lima, Jacksonville, Santiago y São Paulo).

### H13 · Higiene: poco tiempo, poco riesgo

- **`trafico_web`** (11.770 filas): 21.432 recorridos completos y solo 160 usos de índice. Le falta el índice por el que se filtra.
- **Índices redundantes** (15) y **sin uso** (108 en `retail`, 30 en `public`; 2 MB en total). No aceleran lecturas y encarecen cada
  escritura. `movimientos` tiene 11 índices y 14 triggers.
- **Claves foráneas sin índice:** 685 en `retail` y 190 en `public`. **No conviene indexarlas en masa**: las tablas son chicas y casi
  nunca se borra un padre.
- **Autovacuum por tabla** en las chicas que se leen muchísimo (`variantes`, `stock`, `productos`, `producto_fotos`,
  `codigos_barras`): hoy tienen entre 0 % y 16 % de páginas marcadas como «todo visible».
- **`retail.stock` no tiene clave primaria** (tiene un índice único). Funciona; conviene declararla.
- **Políticas de `retail` sin `to authenticated`** (133 de 141): Supabase pide declararlo para no evaluarlas con el rol anónimo.
- **Dynamic guarda archivos dentro de filas:** `documentos_firmados`, `contratos_generados` y `firmas_escaneadas` pesan de 1 a 8 MB
  con decenas de filas. Hay que pedir columnas, nunca la fila entera.
- **La huella de stock** se pensó para ~1.500 filas en TRU y hoy hay 6.130: llegó en dos meses al tamaño estimado para tres años.
  Sigue siendo barata (25 ms), pero su «se rompe si» se acerca.

## 4. Cosas que se comprobaron y no eran

### 4.1 Las ráfagas no son muchas pestañas recargando a la vez

El código sugería que, al subir la versión del catálogo, todas las pestañas de todas las sedes se rehacen en los mismos 10
segundos. Se midió: en 2.513 tramos de 10 segundos con cargas del servidor, la mediana es 1 sesión, el percentil 99 son 4 y el
máximo 6. Los tramos más cargados son **una sola sesión encadenando varias cargas de ~40 consultas** (199 peticiones de 5 cargas de
una sesión, 186 de 6). El refresco automático existe y conviene acotarlo (H3), pero no es la causa de las ráfagas.

### 4.2 Productos no pide sus funciones dos veces siempre

La segunda llamada a facetas y listado solo ocurre cuando lo buscado existe únicamente entre las descontinuadas.

### 4.3 La verificación de sesión no viaja a la red

Solo ~390 viajes al día al servidor de autenticación: `getClaims()` verifica en local, como dejó ADR-0013.

## 5. Lo que está bien y no hay que tocar

- **Memoria y disco.** La base cabe cuatro veces en la caché. Más memoria no acelera nada.
- **Configuración del motor.** JIT apagado, costo de página aleatoria en 1,1, autovacuum sano, puntos de control por tiempo. Cero
  interbloqueos y ninguna espera de candado registrada en 24 h.
- **Las políticas de `retail`.** 138 de 141 ya usan el patrón correcto.
- **La región de las funciones** junto a la base, y el modo sesión del pooler en la tienda (ADR-0408).
- **Índices nuevos, particiones, BRIN, réplicas de lectura.** Con menos de 25 mil filas por tabla, ninguno aplica.
- **Subir de máquina.** Large da 2 núcleos dedicados en vez de compartidos. Aliviaría la cola de H5, pero tapa el problema y cuesta
  cada mes; cada corrección de arriba rinde entre 5 y 100 veces en lo suyo. Se vuelve a medir después.
- **Dynamic, la marcación:** `fn_registrar_marcaje` responde en 26 ms.

## 6. Decisiones anteriores que este informe respeta

| Decisión | Dónde | Qué hace este informe |
|---|---|---|
| Sondeo y no tiempo real para tickets, impresión, barrido y recordatorio | ADR-0701, ADR-0670, ADR-0690, ADR-0305 | Se mantiene el sondeo; se junta en una petición (H3) |
| Versión de precios por trigger, descartada porque no ve las campañas por fecha | ADR-0363 | Propone el contador con el día en la llave (H3) |
| Contador de stock por sede, descartado por bloqueos entre traslados cruzados | migración de la huella del stock | No propone contador; propone aviso sin fila compartida (H4) |
| Tiempo real en `stock` y `ventas`, «el socket solo avisa» | ADR-0603 | Mantiene la función; pide cambiar el transporte, con el OK de Felipe (H4) |
| No guardar el catálogo armado en una tabla; no contador con trigger en `stock` para la tienda | migraciones del 31-oct y del 13-nov | No lo propone (H7, H8) |
| Guardar la sesión unos segundos: espera a Felipe | ADR-0657 | Sigue esperando; no hace falta (H6) |
| Toda función reescrita se compara por md5 y lleva candado | ADR-0622 | Todas las correcciones de base lo siguen |

## 7. Orden sugerido

| Etapa | Qué | Por qué primero |
|---|---|---|
| 1 | H9, el tope de `fn_correr_invariantes` | Es el control que protege el inventario y hoy se corta |
| 1 | H1, políticas de Dynamic, en su repo | 94 veces más rápido, medido, y ya probado en `marcajes` |
| 1 | H2 opción A, `fn_productos_por_etapa` | 90 veces más rápido, medido; 4 de las 10 consultas más caras |
| 1 | H5 punto 1, `leerTodas` de a una página | Una línea |
| 2 | H3 puntos 1 y 2, Vender mira la firma; un reloj por pestaña | Solo web; quita ~25 mil peticiones al día |
| 2 | H7 puntos 1 y 5, `tienda_hay_probador` y `fetch_types` | Chicos; 10 % del trabajo de la tienda |
| 2 | H6, puertas de identidad en PL/pgSQL | Baja el costo fijo de casi cada petición |
| 2 | H5 puntos 2 a 6 | Vocabularios, repetidas, rondas, tope y pool |
| 3 | H3 puntos 3 a 5, H4 | Pulso, firma barata y Broadcast |
| 3 | H7 puntos 2 a 4, H11 | Rediseños de la tienda y de la Bandeja |
| 4 | H10, H13 | Higiene |
| — | H12 | Solo medir desde las sedes, por ahora |

Toda migración de esta lista se pega en producción solo con el OK de Felipe.

## 8. Verificado, no verificado y riesgo

**Verificado, y con qué:**

- H1: `EXPLAIN (ANALYZE, BUFFERS)` en producción, como integrante y como admin, con la política de hoy y con la expresión envuelta:
  528 ms y 43.229 lecturas contra 5,6 ms y 750, las mismas 270 filas.
- H2: el plan de la función capturado con `auto_explain` (162.024 lecturas, 223 ms) y la consulta reescrita ejecutada en
  producción en solo lectura (740 lecturas, 2,5 ms), las mismas 7 filas.
- H3 a H5: conteos de los registros de la API de 24 h, cruzados con `pg_stat_statements` y con el código.
- H6: tiempos de plan y de ejecución medidos por separado, en frío y en caliente, en la misma conexión.
- 4.1: la hipótesis de las recargas simultáneas se midió y se descartó.

**No verificado:**

- El tiempo que espera la persona por pantalla y por sede.
- La espera por una conexión libre en PostgREST: la explicación de H5 cuadra con todos los números, pero esa cola no se pudo leer.
  Se confirma con `Server-Timing` de PostgREST o con sus métricas de pool.
- El tamaño del pool de PostgREST y su tiempo de inactividad en Supabase.
- La causa de los cortes en `PARSE` de la tienda (H7): es la explicación más probable, no una medición.
- La red desde las sedes: las medidas de H12 son de una sola conexión, en Lima.
- Las funciones de H9: están sin abrir.
- Las equivalencias exactas: la consulta reescrita de H2 devolvió las mismas filas hoy; antes de pegarla hay que compararla por md5
  con los casos raros, dentro de `begin … rollback`.

**Riesgo, y cómo se notaría:**

- H1 toca políticas de 111 tablas de Dynamic. Un error deja a alguien sin ver sus filas o viendo de más. Se nota con la huella de
  filas visibles por identidad antes y después; no se pega sin esa comparación.
- H4 cambia cómo se entera una caja de un cambio. Si el aviso falla, el sondeo de respaldo sigue ahí (principio 9).
- El pool en 12 (H5) puede dar errores 504 si varias consultas de 5 s coinciden. Se nota en los registros de la API en minutos y se
  revierte en el panel.

## 8 bis. Lo que corrigió construirlo (2026-12-23)

El informe de arriba queda como se escribió el 22 de diciembre. Al construir las correcciones aparecieron estas diferencias; donde
no coincidan, vale lo de aquí.

| Dónde | Decía | Lo que se encontró al construir |
|---|---|---|
| H1 | 177 políticas de 111 tablas | 172 políticas de 104 tablas, con 237 llamadas de identidad sin envolver; y 5 que preguntan por el turno de la terminal |
| H2, la causa | Una consulta que recorre toda la base | La consulta y, además, que Postgres nunca midió `producciones` en producción: creía que había 189 prendas con orden y son 7. Con el tamaño de producción, la función de antes lee 89 mil filas si Postgres no las midió y 69 si las midió; la nueva, unas 45 en los dos casos |
| H2, Productos | Una función en vez de dos baja la espera | Baja el trabajo de la base (−14 % al entrar, −37 % con búsqueda) y una conexión; la espera de una carga suelta queda casi igual, porque las dos de antes corrían a la vez |
| H3 | De ~112 mil a 35–45 mil peticiones al día | El techo queda en unas 72 mil: Vender baja de 51 a 19 peticiones por minuto y una pantalla cualquiera de 12 a 6, pero las estaciones de impresión no bajan. Lo que más ahorra es no bajar la lista de precios entera cada 10 segundos |
| H4 | El aviso en la base cuesta poco | Cierto: 0,2 a 0,3 ms por aviso y 12 bloques más por venta (1 a 3,5 %), contra una consulta de 1.640 bloques que corre más de una vez por segundo |
| H5 | Vender ~35 consultas, `proveedores` en 14 lugares | Vender 30 en una tienda y 36 en la más grande (el stock va por páginas); `proveedores` en 11 |
| H5, repetidas | `cache()` en las lecturas repetidas | Next ya junta las lecturas de tabla idénticas dentro de una pantalla; solo se repiten de verdad las funciones |
| H6 | De 4 a 7 ms menos en casi cada petición | Cierto para el marco y para las funciones que piden un módulo. Una lectura simple baja 0,1 a 0,5 ms, y la primera llamada de una conexión nueva cuesta 0,3 a 0,6 ms más (medido en local) |
| H7 | Rearmar el catálogo solo cuando cambia algo que no es stock | Cierto, pero el catálogo se edita más de lo supuesto: 21 tramos de 30 segundos en un día típico y hasta 80. La tienda queda en ~190 segundos de base al día (~320 si se edita mucho), contra 1.084 de hoy |
| H9, Finanzas | Bajar las cinco lecturas lentas | Bajan cuatro. `fn_flujo_caja_real_dias` queda igual: para seis días arma el libro del dinero trece veces, y juntarlo pide cambiar tres funciones con más de veinte migraciones encima |
| H9, análisis | Seguir el método de H2 en las que más leen | Bajan las siete. Casi todo era un mismo error: una pregunta que vale para toda la lectura (el permiso, si la línea es de CLAURE, si la familia cuenta) hecha una vez por fila. Con un año de datos, la frescura baja de 38,6 a 0,95 s y el historial de una prenda de 1,4 s a 3 ms; la demanda, la que menos, de 1,5 a 1,3 s |
| H9, `fn_diario` | Se calcula tres veces por lectura | Se calculaba entero una vez por cada página de 1.000 líneas, y un mes de producción pasa de 10 mil |
| H13, `trafico_web` | Le falta el índice | Le faltaba, pero la causa grande era otra: desde la sexta llamada de una conexión, Postgres pasaba a un plan que no conoce las fechas (172 recorridos en vez de 21). El índice solo, sin corregir eso, la empeoraba |
| H13, índices sin uso | Quitarlos | No se quitan: 8 a 16 kB cada uno, en tablas de pocas filas. Se quitó uno repetido en `retail` y tres en Dynamic |
| H13, autovacuum por tabla | Ajustarlo | No hacía falta: 0 filas muertas en las que se midieron |
| H13, `to authenticated` y clave de `stock` | Declararlos | No se hizo: no cambia ningún tiempo medido |

Una lección que sirve para lo que venga: una función PL/pgSQL con fechas o filtros opcionales puede volverse mucho más lenta **desde la
sexta llamada en la misma conexión**, y PostgREST reutiliza conexiones. Medirla una vez no alcanza: hay que llamarla ocho veces seguidas.

### El ensayo del pegado, con un año de datos (2026-12-23)

Antes de tocar producción, las migraciones que no corren en una venta se pegaron en una copia local con un año de datos inventados, y se
compararon 29 lecturas de Análisis y de Finanzas antes y después, como líder. Todas responden lo mismo. En una sola, las curvas del plan de
campaña, las mismas filas salen en otro orden: ninguna de las dos versiones pide un orden y la pantalla las guarda por categoría y talla.
Cada parte tardó menos de medio segundo en pegarse.

| Lectura | Antes | Después |
|---|---|---|
| Frescura de una tienda | 28 a 30 s | 1,2 s |
| Análisis de una tienda | 1,3 a 1,6 s | 0,6 a 0,8 s |
| Demanda de una tienda | 1,6 a 1,7 s | 1,2 a 1,3 s |
| Plan de campaña | 0,41 s | 0,24 s |
| Estado de resultados, todas las tiendas | 1,1 s | 0,4 s |
| Presupuesto contra lo real | 1,0 s | 0,3 s |
| Balance de hoy | 1,4 s | 0,7 s |
| Balance del mes pasado | 3,3 s | 0,8 s |
| Resumen de Finanzas | 3,5 s | 2,2 s |

Se midió con varias lecturas corriendo a la vez en la misma máquina: los segundos sirven para comparar una columna con la otra, no para
prometer lo que tardará producción.

También se ensayó volver atrás. Las 17 funciones regresan idénticas a las de `main` (texto, ajustes, dueño y permisos) y se pueden pegar
otra vez. El ensayo encontró una trampa: si se vuelve atrás la `20261223010000` restaurando solo sus funciones, el vigía de antes choca con
la llave foránea nueva. Hay que soltar también esa llave; está escrito en el encabezado de la migración.

## 9. Fuentes estudiadas

- PostgreSQL, documentación oficial: *Using EXPLAIN*, *Statistics Used by the Planner*, *Indexes* (capítulo 11), *Row Security
  Policies*, *Function Volatility Categories*, *PL/pgSQL Plan Caching*, *Routine Vacuuming*, *Explicit Locking*, y las notas de las
  versiones 17, 18 y 19. Wiki: *Inlining of SQL functions*, *Don't Do This*.
- Egor Rogov, *PostgreSQL 14 Internals* (Postgres Professional).
- Markus Winand, *Use The Index, Luke*.
- Supabase: *RLS Performance and Best Practices*, *Row Level Security performance*, *Query plans with explain()*, *Connection
  management*, *Connection pooling and limits*, *Connect to your database*, *Timeouts*, *Compute and Disk*, *Subscribing to
  Database Changes*, *Postgres Changes*, *Realtime architecture*, *Server-Side Auth for Next.js*, *JWT Signing Keys*, *Advisors*,
  y el repositorio de pruebas de RLS de Gary Austin.
- PostgREST: *Transactions*, *Connection Pool*, *Pagination and Count*, *Functions as RPC*, *Observability*.
- Next.js y Vercel: *Fetching Data*, *Caching*, `fetch` y su memoización, *Proxy*, *Configuring regions*, *Routing Middleware*.
- Artículos de pganalyze, pgMustard, Crunchy Data, depesz y EDB sobre planes, índices, RLS y subtransacciones.

## Apéndice: consultas para repetir la medición

Todas son de solo lectura.

```sql
-- A quién le trabaja la base
select r.rolname, sum(s.calls) as llamadas, round((sum(s.total_exec_time)/1000)::numeric) as segundos
from extensions.pg_stat_statements s join pg_roles r on r.oid = s.userid
group by 1 order by 3 desc;

-- Realtime, que el vigía de rendimiento no mira
select calls, round(mean_exec_time::numeric, 1) as media_ms, round((total_exec_time/1000)::numeric) as segundos
from extensions.pg_stat_statements where query ~ 'realtime\.list_changes';

-- Conexiones nuevas de PostgREST (una llamada por conexión abierta)
select s.calls from extensions.pg_stat_statements s join pg_roles r on r.oid = s.userid
where r.rolname = 'authenticator' and s.query = 'SET client_encoding = ''UTF8''';

-- Políticas que llaman una función propia sin envolverla en (select …)
select n.nspname, c.relname, p.polname
from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'retail')
  and (coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ' ' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), ''))
      ~ '(?<!SELECT )(?<![a-z_\.])(public\.|retail\.)?fn_[a-z_0-9]+\(';

-- Ver una lectura como la ve una cuenta, con su política
begin transaction read only;
set local role authenticated;
set local request.jwt.claims = '{"sub":"<id de la cuenta>","role":"authenticated"}';
explain (analyze, buffers) select count(*) from public.jornadas;
rollback;

-- Ver dentro de una función: los planes de sus consultas internas quedan en el registro de Postgres
begin transaction read only;
set local auto_explain.log_min_duration = '15ms';
set local auto_explain.log_analyze = on;
set local auto_explain.log_buffers = on;
set local auto_explain.log_timing = off;
set local auto_explain.log_nested_statements = on;
select retail.fn_productos_facetas(/* … */);
rollback;
```

En los registros de la API (Explorer ▸ Logs), `response.origin_time` es el tiempo de cada petición, `request.headers.x_client_info`
dice si vino del servidor o del navegador, y `request.cf.colo` por dónde entró.
