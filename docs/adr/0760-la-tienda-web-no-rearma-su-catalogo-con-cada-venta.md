# ADR-0760 — La tienda web: el catálogo no se rearma con cada venta, la cabecera sin el probador y la conexión sin la consulta de tipos

- **Fecha:** 2026-12-22, revisado el 2026-12-23 · **Pidió:** Felipe («Apruebo», sobre los 13 hallazgos del informe de rendimiento) ·
  **Estado:** construido y verificado en local. **Una migración, pegada en producción el 2026-12-23:** `20261223022000_tienda_huellas_y_niveles.sql`.
  Iba antes de publicar la tienda (ver «En los dos sentidos»).
- **Informe:** `docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`, hallazgo H7.
- **Sigue a:** ADR-0408 (la tienda entra por el pooler en modo sesión: no cambia), ADR-0455 (la cabecera sin «Arma el tuyo»), ADR-0622
  (medir con un año de datos y no cambiar ninguna respuesta), ADR-0756 (`fn_productos_por_etapa`) y la huella del catálogo
  (`20261113202000_tienda_catalogo_version.sql`, sin ADR propio), de la que este cambia un descarte.

## El problema

La tienda web es el 19 % del trabajo de la base que comparte con el ERP y con Dynamic. Medido en producción el 2026-12-22:

| Qué | Veces al día | Cada una |
|---|---|---|
| El catálogo (`tienda_catalogo`) con su huella | 779 | 590 ms, 862 KB |
| El probador (`tienda_probador`) con su huella | 392 | 838 ms, 520 KB |
| El probador entero, **solo para la cabecera** | 187 | 692 ms, 520 KB |
| Los looks (`tienda_looks`) | 947 | 156 ms |
| La pregunta de la huella | 1.866 | 9,7 ms |
| Conexiones nuevas | 5.450 | cada una empieza trayendo 888 filas de tipos |

## Parte 1 · La cabecera no lee el probador

Toda página pedía `tienda_probador(null)` entero para decidir si la cabecera mostraba «Arma el tuyo». Ese enlace **ya no existe**: ADR-0455
lo quitó el 2026-10-19 y dejó el botón «Arma tu outfit» siempre a la vista. La lectura siguió corriendo, 187 veces al día, para un valor que
nadie dibuja.

DECIDÍ: quitarla (`hayAlgoParaProbar`, `hayParaProbar` y `datos.probador`). Son 129 segundos de base al día menos y nada cambia en pantalla.

DESCARTÉ: `retail.tienda_hay_probador()`, lo que proponía el informe. Se construyó y se probó (31 casos: la misma respuesta con 20 KB en vez
de 416), y se retiró en la revisión al ver que nadie usa la respuesta. Si algún día la cabecera vuelve a necesitarla, está en `a21b7d46e`.

SE ROMPE SI: un marco vuelve a leer el probador. Lo pone en rojo `lib/candados.test.ts`.

## Parte 2 · La conexión no pregunta los tipos

`postgres.js` abre cada conexión preguntándole a Postgres por todos los tipos de arreglo, para saber leerlos y escribirlos.

DECIDÍ: `fetch_types: false` en `apps/tienda/lib/base.ts`, después de leer el driver (3.4.9) y las 81 funciones que la tienda llama:
- **Lo que se lee no cambia:** ninguna devuelve un arreglo, un tipo compuesto ni filas.
- **Dos consultas sí dependían de los tipos:** `tienda_avisos_quitar_de_bandeja` y `tienda_avisos_borrar` reciben `text[]`. Ahora la lista
  va como texto JSON y la base la convierte. Las funciones no se tocan.

SE ROMPE SI: alguien escribe `${lista}::algo[]` o `sql.array(…)` (rojo en `lib/candados.test.ts`), o una función nueva de la tienda devuelve
un arreglo (rojo en `scripts/pruebas/tienda_huellas.mjs`, sección 10).

## Parte 3 · El catálogo no se rearma si lo que muestra no cambió

**Qué pasaba.** La tienda guarda sus lecturas caras y las vuelve a pedir cuando cambia una huella, `tienda_catalogo_version()`. Esa huella
cuenta los movimientos de inventario desde ayer: cualquier venta, traslado o ajuste, de cualquier sede y prenda, rearma todo. Además, cada
copia se rehacía a los 10 minutos, también de madrugada.

De todo lo que muestra el catálogo, una venta solo puede cambiar una cosa: el nivel de stock («hay», «quedan 2», «última», «no hay»).

**Analogía.** Hoy, cada vez que alguien vende una blusa en cualquier tienda, se reimprime el catálogo entero de la vitrina. Lo sensato: el
catálogo impreso se queda como está mientras nadie cambie una prenda o un precio, y al lado va una hojita chica con «cuánto queda de cada
cosa en cada tienda», que es la única que se reescribe cuando se vende.

### Los dos caminos, con números

Un día simulado de 105 transacciones sobre la copia con volumen y una tienda web de prueba (755 prendas publicadas, 3 tiendas, stock de
boutique de 0 a 3 por talla; `scripts/rendimiento/tienda-dia-simulado.sql`, todo en una transacción que se deshace):

| Qué pasó | Veces | Cambia la huella de hoy | La estable | La del stock |
|---|---|---|---|---|
| Venta de una prenda publicada | 63 | 63 | 0 | 63 |
| Venta que no cambia un nivel, o de algo sin publicar | 11 | 11 | 0 | 0 |
| Devolución o apartado | 12 | 12 | 0 | 12 |
| Traslado entre tiendas o recepción de proveedor | 5 | 5 | 0 | 5 |
| Del piso al almacén, o entrada de producción al Taller | 7 | 7 | 0 | 0 |
| Edición del catálogo | 6 | 6 | 6 | 0 |
| Una prenda sale de la Vitrina | 1 | 1 | 1 | 1 |
| **Total** | **105** | **105** | **7** | **81** |

| Veces al día que se rearma el catálogo, por copia con visitas | |
|---|---|
| Hoy | hasta 249 (105 cambios + 144 tramos de 10 min) |
| (a) Una huella con los niveles adentro | 88 |
| (b) Dos huellas: lo estable y los niveles | **8** (y 88 veces la hojita de niveles) |

DECIDÍ:
1. **(b).** Con (a) el catálogo entero se seguiría rearmando con casi toda venta: en una boutique, casi toda venta cambia un nivel.
   - `retail.tienda_huella_estable()`: todo lo que la tienda muestra y no es un nivel. Es la de hoy sin la cuenta de movimientos; en su
     lugar lleva las dos únicas cosas, además de los niveles, que la tienda saca de `stock` y `movimientos`: la etapa de las prendas con
     orden del Taller y de qué prendas se anotó desde ayer su primera llegada a una tienda («Lo nuevo»). Suma lo que leen los looks y la
     ficha.
   - `retail.tienda_huella_stock()`: un hash de lo libre, con tope en 4, de cada talla publicada en cada tienda de la web. El tope no pierde
     nada: el nivel solo distingue 0, 1, 2, 3 y «4 o más», y la suma de cifras recortadas a 4 cae en el mismo nivel.
   - `retail.tienda_niveles(sede)`: la hojita. El nivel de cada prenda y de cada color, con las reglas del catálogo y del probador.
2. **Sin una segunda copia de la regla.** `tienda_catalogo` y `tienda_probador` siguen armando la parte pesada, sin tocarse: la tienda
   descarta el stock que traen y pone el de `tienda_niveles` (`lib/niveles.ts`).
3. **El catálogo y el probador se guardan con la estable; los niveles, los filtros, los looks y la ficha, con las dos.** Los looks y la ficha
   no iban por huella: se pedían cada medio minuto y, sin visitas, mostraban lo de la última.
4. **La visita espera la pregunta de las huellas si la copia venció.** Next sirve una copia vencida, tenga la edad que tenga, y la rehace por
   detrás: la primera visita de la mañana veía lo de anoche. Se espera la misma pregunta que Next ya mandó; a la base no le llega una más.
5. **Un tropiezo de la base no revive lo del tropiezo anterior.** Si la base contesta que no da las huellas, las lecturas se piden directo y
   su copia se guarda bajo el instante de esa pregunta, no bajo un nombre fijo. Si no contesta, se sigue viendo lo último que dijo.
6. **La huella del stock lee `stock` directo,** con la cuenta de «libre» de `fn_existencias_base` escrita ahí (físico, menos Cuarentena,
   menos apartado): llamar a la regla recorre el stock de todas las sedes en cada pregunta. `tienda_niveles`, que es lo que se ve, sí llama
   a la regla.

**Cambia un descarte de `20261113202000`,** «la suma de hashes de `stock`: recorre todas sus filas en cada pregunta». Lo que se hashea aquí no
es todo el stock, es lo que la tienda muestra. Los otros dos siguen en pie: ningún contador con disparador en `stock` y nada de
`max(stock.updated_at)`.

DESCARTÉ:
- **Una función `tienda_catalogo_estable` sin el stock:** dos copias de la regla que terminan diciendo cosas distintas.
- **Guardar el catálogo armado en una tabla:** dato derivado que se queda viejo (el descarte de `20261031161000`).
- **Contar las llegadas desde ayer** (más simple que «las primeras llegadas»): rearmaba el catálogo con cada recepción y cada traslado.
- **Mirar 8 días de movimientos** para ver una llegada subida tarde: 12.736 bloques contra 2.055. Su lote dice cuándo se subió.
- **Cambiar `tienda_catalogo_version()`:** la usa la tienda publicada hoy. Cuando la nueva lleve unos días, se puede borrar con su prueba.
- **Una compuerta barata delante de la huella del stock:** ahorra la pregunta cara, pero vuelve a depender de que todo cambio de stock escriba
  su movimiento. Queda para cuando `stock` crezca.

### Qué cambia y cuánto tarda en verse

Medido con el código de hoy y con el nuevo sobre el mismo tráfico simulado (12 días distintos por caso), con la caché de Next tal como se
porta: sirve lo vencido y rehace por detrás. El retraso más largo con que una visita vio una talla, un precio, una campaña o una prenda que
ya no era así:

| Dónde | Mucha gente (esa página cada 20 s) | Día normal (cada 10 min) | Página poco vista (cada 12 h) |
|---|---|---|---|
| Catálogo | 29 s → 29 s | 25 s → 26 s | 27 s → 27 s |
| Filtros (y el probador, que va igual) | 31 s → 29 s | 44 s → 21 s | 0 → 0 |
| Ficha y looks | 49 s → 29 s | **15 min → 21 s** | **17,7 h → 0** |

El tope es 30 s en todas, haya gente o no, y la base recibe las mismas preguntas que hoy (al catálogo se le suma, como hoy, la copia de
página de Next). Y con dos tropiezos de la base separados por 3 días, en el segundo:

| | Hoy | Ahora |
|---|---|---|
| Catálogo y probador, si la base no contesta | lo de hace 3 días | lo último que dijo |
| Filtros, también si solo se corta la pregunta | lo de hace 3 días | lo de ahora, o lo último que dijo |
| Ficha y looks | lo último que dijo | igual |

**Lo único que se ve más tarde es el puesto en «Más vendidos»:** de 30 s tras cada venta a, como mucho, un día. Es lo que propuso el informe
que Felipe aprobó: sale de las ventas de 30 días y no cambia de minuto a minuto. Se rehace con el día de Lima y cada vez que cambia algo del
catálogo.

### Cuánto trabaja la base

Copia con 144 mil filas de stock, sesión nueva cada vez, medianas intercaladas:

| | Milisegundos | Bloques |
|---|---|---|
| `tienda_catalogo(null)` | 2.702 | 54.876 |
| `tienda_probador(null)` | 1.737 | 29.384 |
| `tienda_niveles(null)` | 187 a 229 | 10.608 |
| Preguntar hoy: `tienda_catalogo_version()` | 10 | 3.797 |
| Preguntar ahora: estable + stock | 22 + 54 | 6.357 + 4.950 |

**Preguntar sale más caro que hoy,** a cambio de rearmar 30 veces menos el catálogo. La huella del stock crece con las filas de `stock` de las
tiendas de la web; producción tiene 14 veces menos que la copia.

Segundos de base al día, llevado a las visitas de producción (**estimado**; lo de hoy, medido):

| | Hoy | Después |
|---|---|---|
| Catálogo | 460 | ~15 |
| Probador | 329 | ~11 |
| Probador para la cabecera | 129 | 0 |
| Looks | 148 | ~50 |
| La hojita de niveles | — | ~22 |
| Preguntar las huellas | 18 | ~47 |
| **Total** | **1.084** | **~145** |

**Corrección con lo de producción (2026-12-23, solo lectura).** La cuenta supone 7 cambios del catálogo al día. En los últimos 29 días, los
tramos de 30 segundos en que alguien tocó el catálogo fueron 21 en el día típico, 61 en uno de cada diez y 80 el que más (el contador sube
~300 veces al día, pero en ráfagas: guardar una prenda lo sube varias). Con eso, «Después» queda en **~190 segundos en un día típico y ~320 en
uno de mucha edición**, no en 145. Sigue siendo de 3 a 6 veces menos que hoy.

La ficha no está en la tabla: cada lectura trae además las dos huellas (unos 25 ms más), se pide menos veces y falta saber cuántas son hoy.
Lo que gana ahí no es la base, es el cliente: deja de ver el stock de la última visita.

SE ROMPE SI:
- Una lectura de la tienda muestra algo que sale de `stock` o `movimientos` y no es un nivel, o que cambia con la **hora** y no con el día: ya
  no hay red de 10 minutos y se vería mañana. La prueba recorre las funciones y falla si una lo hace sin decir cómo se cubre.
- Cambia la cuenta de «libre» de `fn_existencias_base` o qué talla se ofrece (`fn_tienda_precio_talla`) y aquí no: la prueba compara las filas.
- Otra función registra una llegada con hora pasada sin anotar en su lote cuándo se subió (`lotes.subida_en`): «Lo nuevo» la vería mañana.
- `stock` crece mucho: si en producción preguntar pasa de ~20 ms por la huella del stock, poner la compuerta.

## En los dos sentidos

- **La tienda de hoy con la migración pegada:** igual. Solo agrega cinco funciones; ninguna que ya existía cambia de cuerpo, permisos ni
  versión, y su huella da el mismo valor (comprobado).
- **La tienda nueva sin la migración:** el cliente ve lo mismo, con a lo más medio minuto de atraso. No falta ningún botón ni ninguna prenda.
  Lo que cambia es el trabajo: cada lectura cara se vuelve a pedir cada medio minuto con visitas, como antes del 2026-11-13, y la primera
  visita de cada medio minuto la espera (el probador, cerca de 1 s). Al pegarla se arregla sola en 30 s, sin publicar de nuevo.
- **¿Puede publicarse sola antes de pegar?** Vercel publica al fusionar, pero el check «SQL pegado» es obligatorio en `main` y compara con
  producción. Solo pasaría si alguien marca «El SQL se pega después de fusionar».

## Qué encontró la revisión

La primera versión pasaba sus 88 pruebas de base y las de la tienda. La revisión del 2026-12-23 encontró cuatro cosas:

1. **Un tropiezo de la base mostraba la ficha y los looks de hace días.** La copia «sin huella» tenía un nombre fijo, y Next la sirve aunque
   esté vencida: con dos tropiezos separados por 3 días, el segundo mostraba el precio y las tallas del primero. El catálogo, los filtros y
   el probador ya tenían ese defecto en producción. La prueba no lo veía porque imitaba una caché que nunca sirve lo vencido.
2. **`/sitemap.xml` habría dejado de armarse.** Pide los looks mientras Next lo arma por adelantado, y ahí no se puede leer `Date.now()`.
3. **Una primera llegada contada sin conexión y subida días después** (ADR-0725) no movía la huella estable: «Nuevo» salía al día siguiente.
4. **La respuesta de `tienda_hay_probador()` no la usaba nadie** (parte 1).

## Cómo se verificó

- **En la base:** `node scripts/pruebas/tienda_huellas.mjs --base <copia>`, 70 casos, en la base integrada (con y sin la migración pegada) y
  en la copia con volumen. El catálogo y el probador rearmados desde los niveles tienen el md5 de los de la base en todas las tiendas (753
  prendas, 726 colores); una venta de 9 a 8 no mueve ninguna huella y la que agota una talla mueve la del stock; un precio, una prenda nueva y
  una campaña que empieza o termina por fecha mueven la estable; cobertura de 38 tablas, 47 funciones y el reloj. **Control:** seis mutantes.
- **En la tienda:** `lib/compartido-frescura.test.ts` (nueva) imita la caché de Next tal como es, mide los 30 s y prueba los tropiezos.
  **Control:** con el código de la primera versión salen 7 de sus 8 casos en rojo. Toda la tienda, en verde: 91 archivos de prueba.
- **La mezcla de TypeScript contra la base:** `scripts/rendimiento/tienda-niveles-contra-la-base.mjs`, igual valor por valor.
- **`tienda_catalogo_version` y 17 suites más de la tienda,** en verde contra la base integrada.
- **Compilada y encendida (al integrar, 2026-12-23):** `next build` contra la copia con volumen; `/sitemap.xml` sale armado por adelantado con
  sus 753 prendas y 10 looks. Y la frescura, de verdad: al agotarse una prenda en la base, dejó de verse en `/catalogo?sede=trujillo` a los
  32 segundos, y al volver, en 1; en las dos, `tienda_catalogo` no corrió ni una vez y `tienda_niveles`, una.

## Qué queda sin verificar

- **Cuánto cuestan las dos huellas con el stock de verdad:** se mide al pegar la migración. Si el catálogo se edita mucho más que hoy, el
  siguiente paso es una huella solo de lo publicado (el contador sube también con lo que no se publica).
- **El ahorro de la consulta de tipos por visita:** solo se comprobó que deja de correr.
