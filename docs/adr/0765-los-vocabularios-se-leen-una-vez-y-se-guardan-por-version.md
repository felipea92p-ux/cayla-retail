# ADR-0765 · Los vocabularios se leen una vez y se guardan por versión

- **Fecha:** 2026-12-22 · **Estado:** construido y probado en local (base `cayla_p_pantallas_b`). **Una migración, pegada en producción el
  2026-12-23:** `20261223035000_vocabularios_suben_la_version_del_catalogo.sql`. **Iba antes que la web** (ver «Orden»).
- **Pedido (Felipe):** corregir lo que encontró el análisis de rendimiento de la base
  (`docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`, hallazgo H5, puntos 2 a 4).
- **Toca:** la copia por versión del catálogo (`lib/copia-por-version.ts`, 2026-09-23 y 2026-11-13), ADR-0622 (lecturas a la par),
  ADR-0657 (identidad en un viaje) y ADR-0766 (`leerTodas` pide la primera página sola).

## El problema

La base tiene 2 núcleos y cada pantalla del ERP le manda decenas de consultas a la vez. Medido en producción el 2026-12-22:

- 512 segundos al día con 30 o más peticiones del servidor en el mismo segundo.
- `categorias` (52 filas) tarda 0,6 ms sola y **34 ms de media**: la consulta es la misma, lo que cambia es cuánto espera su turno.
- Las mismas listas chicas se leen en cada pantalla. Lugares del código que las piden: `categorias` 28, `ubicaciones` 26, `colores` 19,
  `familias` 16, `marcas` 14, `proveedores` 11, `tallas` 10, `tejidos` 9, `patrones` 8. Solo el catálogo y los posibles duplicados
  usaban la copia guardada por versión.
- Esas tablas casi no se escriben. En 40 días: `categorias` 0, `ubicaciones` 0, `familias` 0, `sububicaciones` 0, `patrones` 0,
  `tallas` 1, `tejidos` 4, `marcas` 23, `proveedores` 32, `colores` 228.

Contado en el código, consulta por consulta, para un líder en una tienda con la caja abierta:

| Pantalla | Consultas | Rondas en fila |
|---|---|---|
| Marco de toda la app | 11 (12 si el líder mira otra sede) | 3 |
| Inicio (además del marco) | 40 | 4, y `fn_actividad` por páginas (1 a 10) |
| Vender (además del marco) | 30 (36 en la tienda más grande) | 4 |
| Existencias (además del marco) | 33 (39 en la tienda más grande) | 4 |

## La decisión

### 1. Un lector por vocabulario, con copia guardada por versión (`lib/vocabularios.ts`)

Once lectores: `leerCategorias`, `leerSedes` (la tabla `ubicaciones`), `leerColores`, `leerFamilias`, `leerMarcas`, `leerProveedores`,
`leerTallas`, `leerTejidos`, `leerPatrones`, `leerSububicaciones` y `leerTallasDeCategorias`. Una pantalla del servidor llama al suyo en
vez de hacer su `supabase.from("categorias")…`.

- **Qué se guarda.** De cada tabla, TODAS las filas (activas o no), con las columnas de su definición y en el orden que pone la base
  (`lib/vocabularios-reglas.ts`). Cada pantalla saca lo suyo con funciones puras: `activas`, `aprobadas`, `enSuOrden`,
  `sedesActivasDe`, `sububicacionesDe`, `lugarDeDanadasDe`, `tallasPorCategoriaDe`.
- **El orden lo pone la base, nunca JavaScript.** La base ordena «Ñ» y las tildes a su manera; un texto vuelto a ordenar en la web
  saldría en otro lugar. Las listas se guardan por nombre, y lo único que se ordena en la web es un NÚMERO (`orden`), que es estable:
  lo que empata conserva el orden por nombre de la base. Eso da exactamente `order by orden, nombre`.
- **La llave.** La versión del catálogo (`retail.catalogo_version`), más la forma de lo guardado: las columnas y el orden de la
  definición, tal cual (`formaDe`). Lo guardado son las filas como las devuelve la base, sin transformar, así que cambiar una columna
  cambia la llave sola. No hay una huella que alguien tenga que acordarse de subir.
- **Nunca viejo.** La versión se pregunta antes de leer las filas: lo guardado nunca es más viejo que su llave. Escribir en una de
  estas tablas sube la versión en la misma transacción, así que la petición siguiente lee fresco.
- **Por páginas.** PostgREST corta en 1.000 filas sin avisar; la lectura va con `leerTodas` (la primera página sola, ADR-0766) y un
  orden único.

### 2. La migración: siete tablas más suben la versión

`categorias`, `colores`, `tallas` y `marcas` ya tenían el disparador `catalogo_version_cambio`. La migración se lo pone a
`ubicaciones`, `familias`, `sububicaciones`, `proveedores`, `tejidos`, `patrones` y `categoria_tallas`, con la misma forma (por
sentencia, `create or replace trigger`). Cada una cumple dos condiciones:

1. **Se escribe poco** (las cifras de arriba). `categoria_tallas` no estaba en la medición: solo la escribe
   `actualizar_categoria_ejes` (la pantalla de Categorías y el alta de un producto, que ya sube la versión por `productos`).
2. **Ningún flujo de venta, stock o caja la escribe.** Se buscó en el cuerpo de todas las funciones de `retail` y `public`, y en la
   web, quién hace insert, update, delete o truncate sobre cada una:

| Tabla | Quién la escribe |
|---|---|
| `ubicaciones` | `fijar_cierre_carga_inicial`, `guardar_hora_cierre_tienda`, `guardar_metas_tienda`, `guardar_whatsapp_tienda` |
| `familias` | Catálogo ▸ Familias (`/api/productos/familias`) |
| `sububicaciones` | `definir_lugar_danadas` y, una vez por Taller, `fn_cuarentena_del_taller` (busca antes de crear) |
| `proveedores` | `registrar_proveedor` y sus tres hermanas (de recepción, de orden, de gasto: buscan antes de crear), `actualizar_proveedor`, `cambiar_tipo_proveedor`, `desactivar_proveedor`, `reactivar_proveedor`, `guardar_cuentas_proveedor` |
| `tejidos`, `patrones` | Catálogo ▸ Atributos (`/api/productos/tejidos`, `/patrones`) y `marcar_tejido_que_se_nota` |
| `categoria_tallas` | `actualizar_categoria_ejes` |

Importa porque el disparador es por sentencia: sube la versión aunque la sentencia no toque ninguna fila, y cada subida refresca las
pantallas abiertas (`<PreciosEnVivo />`). Hoy la versión sube unas 294 veces al día (el mismo análisis); estas siete tablas suman menos de una.

### 3. La puerta va antes que la copia

La copia la llena la sesión de quien llega primero y la leen todos. Para que eso no le dé a nadie algo que no podía leer:

- **Cada lector espera a `requirePersonaActualV2()` antes de tocar la copia.** Quien no tiene acceso a Retail (una cuenta de Dynamic
  sin retail, una terminal desactivada) es redirigido ahí: ni lee la copia ni la llena. En una pantalla no suma una consulta: va con
  `cache()` y la pantalla ya la pasó.
- **Quien pasa la puerta podía leer la tabla entera.** La política de lectura de las once tablas es `fn_tiene_acceso_retail()`, igual
  para todas las cuentas y sin mirar la fila; y a quien la puerta deja pasar (`fn_persona_actual_resumen` le da una sede) esa
  función le dice que sí. La copia es exactamente lo que esa cuenta habría leído con su propia sesión.
- **Las columnas son de todos.** Los permisos por columna son del rol `authenticated`, no de cada cuenta: si una columna no se pudiera
  leer, fallaría la lectura que llena la copia, para todos. `proveedores` se guarda sin sus datos bancarios.
- **Una lista vacía no se guarda.** Segunda defensa: una lista vacía puede ser la de una sesión sin acceso. Sin filas, se entrega lo
  leído y no se guarda nada.
- **Fuera de una pantalla se lee en vivo.** En una ruta `/api` o en una acción, `cache()` de React no recuerda nada entre lecturas:
  la copia no ahorraría (la versión se preguntaría en cada lectura) y la puerta costaría una consulta. Allí cada lector lee con la
  sesión de quien pide, como antes.
- **La única lectura sin puerta** es la de la propia puerta: `requirePersonaActualV2` busca en la lista de sedes la que un líder
  eligió arriba, cuando ya sabe quién es la cuenta (`sedesSinPuerta`). Un vigía comprueba que nadie más importe
  `lib/vocabularios-copia.ts`.

### 4. Las cuatro pantallas

- **Marco.** El selector de sedes sale de la copia, sin el cierre de hoy (`getSedesActivas`): el horario es otra consulta y solo lo usa
  el recordatorio de cierre. La sede que un líder eligió arriba sale de la misma lista, no de una consulta por id en cada pantalla.
- **Inicio.** Las ~15 lecturas de «Te toca» esperaban a las cuatro cuentas que el Inicio lee aparte, aunque no dependen de ellas:
  ahora arrancan a la par. Una ronda menos.
- **Vender.** Las sedes, el WhatsApp de la tienda, los colores (se leían dos veces), las familias, y las categorías, las tallas y
  las tallas de cada categoría de «Prenda sin registrar» salen de la copia. Esa hoja pedía además los tejidos y los patrones de cada
  categoría, que no usa, y las tres lecturas iban una detrás de otra.
- **Existencias.** Los colores, las sububicaciones (se leían dos veces: la lista y el lugar de las dañadas) y las sedes salen de la
  copia; `fn_precios_en_sede` se pide una vez (`cache()`), y el barrido del piso ya no espera a que termine todo el lote.

Contado en el código para un líder en una tienda con la caja abierta y la copia al día (consultas a la base; entre paréntesis, la
tienda más grande, donde el stock de la sede son 9 páginas en vez de 3):

| Pantalla | Consultas antes | Después | Rondas en fila antes | Después |
|---|---|---|---|---|
| Marco | 11 | 10, más la versión | 3 | 3 |
| Marco, el líder mirando otra sede | 12 | 10, más la versión | 4 | 4 |
| Inicio (además del marco) | 40 | 40 | 4 | 3 |
| Vender (además del marco) | 30 (36) | 21 (27) | 4 | 2 |
| Existencias (además del marco) | 33 (39) | 29 (35) | 4 | 3 |

- «Más la versión»: `fn_catalogo_version`, una por petición. Vender, Existencias, Cambios, Buscar o Apartados ya la preguntaban por el
  catálogo; en el Inicio o en Caja es una consulta que antes no se hacía (el marco queda igual en cantidad y más liviano en la base).
- A una cuenta cuyo marco no lee las sedes (una integrante o una terminal que no cierra caja), Vender y Existencias le ahorran dos
  más: las sedes y su horario de hoy, que esas pantallas pedían y no usaban.
- Las rondas que quedan en fila en Vender y Existencias dependen de los datos: el stock de la sede (una ronda por cada 3.000 filas),
  las campañas (una por cada 1.000 prendas en campaña) y, en Existencias, lo que acompaña a las dañadas y a los apartados.
- Con la copia recién vencida (la primera petición después de que sube la versión), Vender llena seis vocabularios con seis
  consultas a la par; antes eran entre nueve y once en cada apertura, tres de ellas en fila.

Lo que cuesta EN LA BASE cada consulta que ya no se hace (una integrante, RLS real, conexión caliente, `explain (analyze, buffers)`
en la copia local, que tiene 44 categorías, 93 colores, 25 tallas y 3 sedes; las cifras de producción no se midieron para este ADR):

| Consulta que Vender dejó de hacer | Bloques | Ejecución |
|---|---|---|
| Categorías de la hoja | 69 | 9,4 ms |
| Tallas de la hoja | 12 | 0,3 ms |
| Colores de la hoja | 15 | 0,3 ms |
| Tallas, tejidos y patrones de cada categoría (tres, en fila) | 83 + 82 + 82 | 12,6 + 16,6 + 13,0 ms |
| WhatsApp de la tienda | 23 | 0,8 ms |
| Carta de colores | 15 | 1,0 ms |
| Familias fuera de los motores | 69 | 2,8 ms |
| **Total por apertura** | **450** | **56,8 ms** |
| La versión del catálogo (lo único que se pregunta ahora) | 2 | 0,1 ms |

Los milisegundos son de una máquina cargada y valen poco; lo que importa en producción no es ese trabajo sino que cada consulta
ocupa una conexión y un turno de núcleo (18 a 25 ms de piso por petición, medido el 2026-12-22).

## Descarté

- **Un contador aparte para los vocabularios.** Acertaría más veces (la versión del catálogo sube 294 veces al día y cada subida
  vacía también estas copias), pero es otra pregunta a la base en cada pantalla. La versión del catálogo ya se pregunta.
- **Guardar por tiempo** (5 minutos, una hora). Una sede o un color nuevo tardaría ese tiempo en verse, y nadie sabría por qué.
- **Ordenar los nombres en la web.** No hay garantía de que JavaScript ordene «Ñandú» donde lo ordena la base.
- **Una función de la base que diga qué tablas suben la versión,** para que la web no guarde una tabla sin su disparador. Cubre el
  caso de publicar la web antes de pegar la migración, pero es una función y una pregunta más. Lo cubren el orden de pegado y un vigía
  que cruza cada definición con las migraciones.
- **Leer la copia a la par de la puerta** (y entregar solo si la puerta pasa). Ahorra una espera en las pocas pantallas que piden
  las sedes junto con la identidad, pero una sesión sin acceso llegaría a leer y a llenar la copia. Primero la puerta.
- **`etiquetas`, `temporadas`, `empresas`, `categoria_tejidos`, `categoria_patrones`.** Ningún lector las usa: un disparador sin
  lector solo suma subidas de versión. `empresas`, además, la escribe la tarea de cada madrugada mientras una baja siga detenida.
- **Juntar las vueltas de `fn_actividad` del Inicio.** Cada vuelta pide «lo que sigue» a la última fila de la anterior (un cursor) y la
  función entrega 200 filas como máximo: las vueltas dependen una de otra. Un día normal es una sola; las 10 son un tope.

## Se rompe si

- **La web se publica antes de pegar la migración.** Las siete tablas todavía no subirían la versión: un cambio en ellas se vería
  recién con la siguiente escritura del catálogo, o en una hora. La migración va primero; sola no cambia nada de lo que se ve.
- **Una función de venta, stock o caja empieza a escribir una de las siete tablas,** aunque sea un `update` que no cambia nada: la
  versión subiría en cada operación y todas las pantallas abiertas se refrescarían. `vocabularios_version.mjs` falla con una función
  nueva que las escriba.
- **Cambia la política de lectura de una de las once tablas** para que dependa de la cuenta, de la sede o de la fila: esa tabla ya no
  puede compartirse. La misma prueba lo ve (dos controles).
- **Alguien define un vocabulario sobre una tabla sin el disparador:** saldría viejo. `vocabularios-reglas.test.ts` cruza cada
  definición con las dos migraciones.
- **Se usa un lector desde una página pública o un trabajo programado:** la puerta mandaría al login a quien no tiene sesión. Esos
  lugares siguen con su consulta.
- **Un guardado de configuración de una sede** (su meta, su hora de cierre) **coincide en el mismo instante con una recepción de esa
  sede:** los dos esperan la fila de la versión y pueden cruzarse; la base corta a uno (40P01) y se reintenta. Es el mismo riesgo que
  ya tenían las tablas del catálogo, y `ubicaciones` se escribió 0 veces en 40 días.

## Cómo se verificó

- `node scripts/pruebas/vocabularios_version.mjs --base cayla_p_pantallas_b`: 52 casos. La migración se pega dos veces; cada tabla sube
  la versión con un insert, un update y un delete aunque no toquen filas; alguien crea una sede, una categoría o un color y otra
  cuenta lo ve en la petición siguiente; abrir caja, mover del almacén al piso, vender y cerrar caja no mueven la versión; un líder,
  una integrante y una terminal leen las mismas filas y una cuenta sin retail ninguna; y lo que las pantallas sacan de la copia es,
  fila por fila y en el mismo orden, lo que devolvían sus consultas de antes (con «Ñ», tildes y colores que empatan en `orden`).
  Cinco controles: con el disparador apagado, con una función inventada que escribe `ubicaciones`, con una política por cuenta, con
  una que mira la fila y con los colores ordenados solo por nombre, la prueba sale en rojo.
- `lib/vocabularios.test.ts` (18 casos, con la copia de verdad y la caché de mentira): la segunda petición no consulta; la sede nueva
  se ve; sin acceso no se recibe ni se llena la copia; la lista vacía no se guarda; fuera de una pantalla se lee en vivo. Con su
  control: sin el disparador, la sede nueva no se vería.
- `lib/vocabularios-reglas.test.ts`, `lib/prenda-sin-registrar-listas.test.ts`, `lib/ubicaciones.test.ts`,
  `lib/persona-actual-sede-elegida.test.ts` y `lib/inicio-rondas.test.ts`: las listas de cada pantalla, la lista de sedes, la sede
  elegida y las rondas del Inicio.
- Chequeo de tipos de toda la web (`tsc --noEmit`) y lint de los 21 archivos tocados, en verde.
- De la suite de la web se corrieron las 7 pruebas nuevas o tocadas y 25 vigías que miran estos archivos (32 archivos, 779 casos).
  **La suite completa no se corrió en esta rama** (la máquina estaba sin memoria): la corre la integración.

## Actualización 2026-12-23 · Productos, Caja, Recibir y Traslados

Al integrar las ramas del informe, siete lecturas más pasaron a la copia: las cinco listas de los filtros de Productos, las tiendas de
`getPreciosDeLasTiendas`, las sedes y los proveedores del gasto rápido (`lib/gastos.ts`), el directorio de proveedores de Compras y
Recibir (`getProveedoresActivos`), los rubros en uso, las marcas por proveedor y el WhatsApp de las sedes. Cada una conserva su
tolerancia: la que tumbaba la pantalla la sigue tumbando y la que salía vacía sigue saliendo vacía (y un corte de navegación de Next
nunca se toma por una lista vacía).

Consultas por visita del presupuesto (`scripts/rendimiento/consultas.json`, con la copia al día, contra lo que había antes del informe):

| Pantalla | Antes | Ahora |
|---|---|---|
| Productos | 17 | 10 |
| Vender | 35 | 24 |
| Existencias | 24 | 19 |
| Caja | 30 | 25 |
| Recibir | 18 | 13 |

En esa cuenta entran también los otros cambios del mismo día (ADR-0756, 0764 y 0766). El escenario del presupuesto ganó una fila en cada
vocabulario: con las listas vacías se leían en cada visita, porque una lista vacía no se guarda, y en una base de verdad nunca lo están.

Se vio en el navegador (local, como líder): Productos con y sin búsqueda, Caja, Recibir, Existencias, Traslados, Vender a 375 px y la
hoja «Prenda sin registrar» con sus categorías y tallas.

## Queda abierto

- **Los tiempos en producción** no se midieron: las cuentas de arriba son del código, de las pruebas y de local.
- **Los demás lugares** que leen estos vocabularios (unos 90) siguen con su consulta. Tres avisos para convertirlos: los que ordenan
  solo por `orden` verían los empates por nombre (hoy salen como estén en el disco); los que embeben otra tabla se arman con dos
  lectores; y no se convierten los componentes del navegador, la página pública del club ni las rutas con llave de servicio.
- **La versión del catálogo sigue siendo una consulta por pantalla.** Si viajara dentro de `fn_mi_sesion`, toda copia saldría gratis.
- **El stock de la sede por páginas** (9 peticiones en 3 rondas en la tienda más grande) es lo que más pesa hoy en Vender y Existencias.
