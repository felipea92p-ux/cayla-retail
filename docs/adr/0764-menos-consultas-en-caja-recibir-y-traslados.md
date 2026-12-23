# ADR-0764 · Caja, Recibir y Traslados le piden menos a la base, y una prueba cuenta cuánto

- **Fecha:** 2026-12-22 · **Estado:** construido y probado en local. **Sin migración**: solo web, más una auditoría de la base
  (`scripts/pruebas/caja_lecturas_compartidas.mjs`).
- **Pedido (Felipe):** corregir todo lo que encontró el análisis de rendimiento de la base
  (`docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`, hallazgo H5, puntos 3, 4 y 7).
- **Sigue a:** ADR-0622 (la web pide junto lo que no depende entre sí), ADR-0766 (`leerTodas` pide la primera página sola).
- **Toca:** ADR-0186 y ADR-0195 (el fondo y los traslados de cada cierre se leían aparte), ADR-0491 (los gastos que ve Caja),
  ADR-0393 (las dos puertas de Recibir) y ADR-0355 (el pase de Traslados). Ninguna de esas decisiones cambia: cambia cuántas veces
  se va a la base para cumplirlas.

## El problema

La base tiene 2 núcleos y cada pantalla del ERP le manda decenas de consultas juntas. Una lectura de 52 filas que sola tarda
0,6 ms tiene una media de 34 ms en producción: lo que cambia es cuánto espera su turno. Cada consulta que se quita le saca peso a
todas las demás.

Lo que estas tres pantallas pedían al abrirse, contado con el código del commit `7d4567194` corriendo contra una base de mentira
que anota cada consulta (un líder, que es quien más pide; sin la identidad ni el resto del marco, que son de otra corrección):

| Pantalla | Consultas | Rondas en fila |
|---|---|---|
| Caja, con la caja abierta | 37 | 7 |
| Caja, con la caja cerrada | 10 | 4 |
| Recibir ▸ Llegó mercadería (la vista que abre) | 26 | 8 |
| Recibir ▸ Recibidas | 16 | 6 |
| Recibir ▸ Contra una factura | 12 | 6 |
| Traslados (la billetera y el pase que se abre solo) | 23 | 6 |

La lectura de código del informe decía 38, 29 y 26, con la identidad adentro y antes de ADR-0766: coincide.

De dónde salían:

- **Caja pedía lo mismo varias veces.** `fn_nombres_personas` seis veces (una por cada lista que muestra «quién lo hizo»); `cajas`
  cinco (dos de ellas para volver a leer, por id, las mismas filas que acababa de traer); `fn_gastos_de_caja` dos (los 90 días
  del mosaico y, aparte, los de hoy); y la lista entera de devoluciones pendientes, con sus prendas, sus comprobantes y sus
  nombres, para mirar cuántas eran.
- **Recibir pedía lo que no dibuja.** Desde ADR-0393 la puerta es «Llegó sin aviso», que no usa el catálogo, ni «Llegó esta
  semana», ni los rubros de los proveedores: son de la puerta de antes. Se leían igual en cada apertura y se tiraban.
- **Las tres esperaban en fila lecturas que no dependían entre sí.** Caja esperaba el nombre de quien abrió la caja para empezar,
  y el tablero de las pantallas vecinas esperaba a toda la primera tanda. Recibir esperaba sola la consignación, y después los
  envíos a medias, y después las compras pagadas. El pase de Traslados esperaba el detalle entero para pedir los lugares y los
  precios de sus sedes.

## La decisión

**DECIDÍ** quitar lo repetido, no pedir lo que no se dibuja y juntar las rondas que no dependen entre sí, **sin tocar una función
de la base ni una cifra**: las mismas funciones con los mismos argumentos, y cada lectura con la misma regla de siempre para
cuando falla (la que tumbaba la pantalla la sigue tumbando; la que dejaba la pantalla en pie con su aviso, también).

| Pantalla | Antes | Después |
|---|---|---|
| Caja, con la caja abierta | 37 consultas en 7 rondas | **27 en 3** |
| Caja, con la caja cerrada | 10 en 4 | **7 en 3** |
| Recibir ▸ Llegó mercadería | 26 en 8 | **17 en 2** |
| Recibir ▸ Recibidas | 16 en 6 | **13 en 3** |
| Recibir ▸ Contra una factura | 12 en 6 | **11 en 5** |
| Traslados (billetera y pase) | 23 en 6 | **22 en 4** |

### Caja (`lib/caja-carga.ts`)

1. **Los nombres, una vez.** Una lectura que muestra «quién lo hizo» se parte en dos: trae sus filas y dice qué personas le
   faltan; cuando llegan los nombres, termina de armarse (`ConNombres`, `lib/nombres-de-personas.ts`). Caja junta las personas de
   los movimientos, los cambios y devoluciones, los cierres y las ventas, y pregunta una sola vez. La respuesta viaja con la
   forma de supabase-js, así cada lista aplica SU regla: movimientos y cierres la exigen, ventas y posventa la toleran.
2. **Cada cierre, en una consulta.** El cierre trae su fondo, su apertura esperada, el fondo que regía y sus traslados
   (`caja_traslados` embebida por su llave, en el orden en que se registraron). Eran cuatro consultas, tres con cada id en la URL.
   Si esa consulta falla por lo que sea, se vuelve al camino de antes, que sigue en el archivo.
3. **Los gastos, una vez.** La tarjeta «Gastos del turno» toma los de hoy de la lista de 90 días que ya se lee para el mosaico.
   `fn_gastos_de_caja(sede, hoy)` devuelve justo las filas de `fn_gastos_de_caja(sede, hoy − 90)` con `fecha >= hoy`, en el
   mismo orden: lo vigila la auditoría de la base.
4. **«Devoluciones por aprobar» cuenta** (`contarDevolucionesPendientes`, una consulta sin filas) en vez de traer la lista entera.
5. **Tres rondas en vez de siete.** La fila de la caja se lee aparte del nombre de quien la abrió
   (`getCajaAbiertaSinNombre`): con su id sale todo lo demás, y el nombre llega a la par. Lo que el tablero lee de las pantallas
   vecinas (`leerVecinasDelTablero`) sale con la primera tanda; armar las tarjetas (`armarContextoTableroCaja`) ya no va a la base.

### Recibir (`lib/recibir-carga.ts`)

1. **La puerta de hoy no pide lo de la puerta de antes.** El catálogo de la sede, «Llegó esta semana» y los rubros se leen solo
   si la base todavía no cuenta primero, que es cuando `LlegoMercaderia` los dibuja.
2. **La consignación sale con el resto**, y las vistas que no la usan (Recibidas, Contra una factura) no la piden.
3. **Lo de «cuenta primero» sale junto**, apenas la base dice que cuenta primero: los envíos a medias, las compras pagadas y lo
   contado de cada envío sin aviso. Siguen detrás de esa respuesta porque solo existen con ella.
4. **`getRecepcionesRecientes`: de cinco consultas en cuatro rondas a cuatro en dos.** El envío de cada lote (`despacho_id`) viaja
   en la fila del lote; la llegada, las prendas y los nombres salen juntos.

### Traslados (`lib/traslados-carga.ts`)

Traslados casi no repetía lecturas: tenía esperas.

1. **El color y la foto de cada prenda del pase salen del catálogo**, que el pase ya lee para escanear: las mismas tablas con la
   misma regla (`colores.hex` y `fotoPrincipal`). Una consulta y una ronda menos.
2. **Los lugares de la sede destino y los precios de las dos sedes** se piden apenas se sabe de qué sedes es el traslado
   (`getSedesDelTraslado`, la misma fila con que empieza el detalle), a la par de sus prendas.
3. **Lo contado de más por revisar** (`fn_sobrantes_por_revisar`) se comparte con el contador del menú: en una carga completa de
   la página eran dos idas a la base por lo mismo.

### La regla que queda

- **Lo que una pantalla le pide a la base vive en `lib/<pantalla>-carga.ts`**, no en su `page.tsx`: una función que recibe lo
  que la página ya sabe de la cuenta y devuelve los datos. La página decide qué se dibuja.
- **Cada carga tiene su prueba de presupuesto** (`lib/<pantalla>-carga.test.ts`): corre la carga de verdad, con los lectores de
  `lib/` sin tocar, contra la base de mentira de `lib/consultas-por-pantalla-fixture.ts`, y compara las consultas ronda por
  ronda. La base de mentira no responde hasta que la carga se queda esperando, y entonces responde todo lo pendiente a la vez:
  lo que sale después es otra ronda. `cache()` de React se reemplaza por una memoria que dura una petición, como en el servidor.
  Una consulta de más, o una que se puso a esperar a otra, pone la prueba en rojo y dice cuál.
- **Lo mismo no se lee dos veces en una petición**: si dos partes de una pantalla necesitan lo mismo, una lo lee y la otra lo
  recibe. Si necesitan casi lo mismo, se lee lo más amplio y se filtra, y una prueba de la base cuida que filtrar dé lo mismo.

## Descarté

- **Una función de la base que devuelva junto todo lo de la pantalla** (H5, punto 7). Se midió para Caja, que es la que queda
  más arriba (27): once lecturas son funciones chicas con la misma sede. Con la conexión caliente, sueltas o dentro de una sola
  consulta leen **los mismos 379 bloques**: juntarlas no le quita trabajo a la base, solo diez viajes. A cambio, las once
  pasarían a correr en fila dentro de una petición y a compartir su tope de 8 segundos (hoy una secundaria lenta no puede tumbar
  a la principal), y Caja tendría dos caminos que mantener en la pantalla del dinero. El número no lo justifica hoy. Se vuelve a
  mirar con la medición en el navegador, después del tope de consultas simultáneas y de los vocabularios guardados.
- **Juntar las preguntas de nombres con un temporizador** (esperar unos milisegundos y mandar lo acumulado). Agrega una espera a
  cada pantalla y hace que el número de consultas dependa del reloj. Partir la lectura en dos es explícito y se puede probar.
- **Borrar los caminos de respaldo** (los cierres en cuatro consultas, el lote sin su envío). Las migraciones que los hacían
  necesarios llevan meses en producción, pero esa consulta junta no se pudo probar contra PostgREST en local: si falla, Caja
  tiene que abrir igual. Quedan, y cuando se usan sin que falte una columna lo dejan en el registro.
- **Sacar «Llegó esta semana» de la lista de lo recibido.** Sale de ella (las 20 de la semana son las primeras de las últimas
  50), pero solo la dibuja la puerta de antes: bastó con no pedirla en la de hoy.
- **Leer la fila del pase de la billetera**, que ya la trae. Ahorra una consulta y una ronda al abrir Traslados, pero obliga a
  pasar filas crudas de un lector a otro por una memoria de la petición. Queda anotado.
- **Pedir las prendas del traslado a la par de su fila.** Solo dependen del id, pero hoy no se piden si el traslado no existe o
  la cuenta no lo ve. Una lectura que solo corre cuando otra dio un resultado se queda detrás.
- **`fn_comparativa_caja` una vez para hoy y ayer.** Son dos días: no es la misma pregunta, y unirla es cambiar una función de
  Caja.

## Se rompe si

- Alguien cambia `fn_gastos_de_caja` de modo que pedirla con un día ya no dé las filas de la lista de 90 días con esa fecha en
  adelante (por ejemplo, recortando por el día en que se registró el gasto): la tarjeta «Gastos del turno» mostraría otra cosa.
  Lo detecta `scripts/pruebas/caja_lecturas_compartidas.mjs`.
- Alguien le pone un tope a `fn_nombres_personas`, o la hace responder distinto según cuántas personas se le piden: las listas
  de Caja saldrían sin nombres. Lo detecta la misma prueba.
- `caja_traslados` deja de tener su llave a `cajas`, o gana una segunda: la consulta junta de los cierres falla. Caja abre igual
  por el camino de antes y queda una línea en el registro («no se pudieron leer en una sola consulta»).
- La puerta de hoy de Recibir vuelve a dibujar algo del catálogo: hay que pedirlo en `cargarLlegada`, fuera de
  `deLaPuertaDeAntesP`. La prueba de Recibir dice que hoy no se pide.
- Un lector que se quiere compartir con `cache()` recibe el cliente de Supabase como argumento: `cache()` compara los
  argumentos, y un cliente distinto por cada lector no coincide nunca. Por eso lo contado de más por revisar no se compartía; ahora
  crea su cliente y recibe solo la sede.
- Una carga crea una promesa, hace un `await` y recién después la suma a su `Promise.all`: si esa promesa falla en el medio, no
  tiene quién la reciba. Las cargas crean todas sus promesas juntas y las esperan juntas.

## Cómo se verificó

- **El antes y el después, con la misma vara.** Las cargas del commit `7d4567194` se copiaron sin su dibujo y se midieron con la
  base de mentira; después, las nuevas con los mismos datos. De ahí salen las dos tablas.
- **32 pruebas** en `lib/caja-carga.test.ts`, `lib/recibir-carga.test.ts` y `lib/traslados-carga.test.ts`: el presupuesto ronda
  por ronda; que cada lista sale con sus nombres, cada cierre con su fondo y sus traslados y cada lote con su envío; que lo que
  tumbaba la pantalla la sigue tumbando y lo que no, no; que una cuenta sin un módulo no pide lo de ese módulo; los caminos de
  respaldo; y los mismos lectores donde los usa otra pantalla (el historial de cierres, el modal por mes, el detalle de un
  traslado en las pantallas de la guía).
- **El control.** Con la lectura de los gastos de hoy puesta otra vez aparte, la prueba de Caja sale en rojo y nombra la
  consulta de más.
- **La base, con casos reales** dentro de `begin … rollback` (`scripts/pruebas/caja_lecturas_compartidas.mjs`, 24 casos): como
  líder, terminal de ventas, integrante de la sede, integrante de otra sede, cuenta sin fila y sin sesión; gastos del cajón, por
  Yape, por Plin y por transferencia, de hoy, de ayer y del borde de los 90 días; cierres con dos traslados, con uno y con
  ninguno. Su control rompe `fn_gastos_de_caja` y `fn_nombres_personas` dentro de la transacción y tiene que notarlo.
- **Los cierres, en bloques.** Con seis cierres y sus traslados, como líder: 64 bloques en las cuatro consultas de antes, 49 en
  la consulta junta (medido con `explain (analyze, buffers)` sobre el SQL equivalente al que arma PostgREST).
- Chequeo de tipos de toda la web y lint de los archivos tocados, sin errores; y los vigías que miran lo tocado
  (`arquitectura-cliente-servidor`, `relleno-silencioso`, `antes-de-declarar`, `guias`, `guia-de-foco`, `sugerir`, `unificar`,
  `sin-punto-medio`, `costo-no-llega-al-cliente`, `lecturas-por-paginas`).

## Qué queda sin verificar

- **La consulta junta de los cierres y la del lote con su envío contra PostgREST.** En local se probaron contra la base de
  mentira (la de los cierres, además, en SQL contra las políticas de cada cuenta); la copia de la base de esta corrección no
  tiene API. Por eso las dos tienen camino de respaldo. Se ve al abrir Caja y Recibir en el navegador, y en el registro: si
  aparece «no se pudieron leer en una sola consulta» o «El envío de cada lote recibido», se está usando el respaldo.
- **Cuánto baja lo que espera la persona.** Aquí se cuentan consultas y rondas, no milisegundos.
- **Que producción cuente primero en Recibir** (`fn_recepcion_pendientes`). Si no existiera, Recibir abre la puerta de antes
  con todo lo suyo, una ronda más tarde.

## Queda abierto

- Los vocabularios que estas pantallas leen (`proveedores` en Caja y Recibir, `marcas` y `marca_proveedores` en Recibir,
  `ubicaciones` en Caja y Traslados) pasan a la copia guardada común; `fn_categorias_gasto` es candidata.
- `fn_hora_cierre_de` se pide dos veces (el marco y Caja) cuando la caja quedó abierta de un día para otro.
- La fila del pase desde la billetera, y la función que junta lecturas, si la medición en el navegador lo pide.
