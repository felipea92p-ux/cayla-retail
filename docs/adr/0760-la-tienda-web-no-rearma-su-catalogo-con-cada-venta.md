# ADR-0760 — La tienda web: la cabecera sin el probador, la conexión sin la consulta de tipos y el catálogo que no se rearma con cada venta

- **Fecha:** 2026-12-22 · **Pidió:** Felipe («Apruebo», sobre los 13 hallazgos del informe de rendimiento) · **Estado:** construido en dos
  commits y verificado contra una copia local con volumen y otra con el seed. **Al escribirlo, ninguna de sus dos migraciones
  (`20261223021000` y `20261223022000`) está en producción.** Se pegan en ese orden y ANTES de publicar la tienda: la tienda nueva sin
  ellas no muestra «Arma el tuyo» y vuelve a pedir cada lectura cada medio minuto.
- **Informe:** `docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`, hallazgo H7.
- **Sigue a:** ADR-0408 (la tienda entra por el pooler en modo sesión: no cambia), ADR-0434 (el probador), ADR-0622 (medir con un año de
  datos y no cambiar ninguna respuesta), ADR-0616 (la tienda y el ERP no comparten estilos: aquí no se toca ninguno) y la huella del
  catálogo (`20261113202000_tienda_catalogo_version.sql`, sin ADR propio), de la que este cambia un descarte (parte 3).

## El problema

La tienda web es el 19 % del trabajo de la base que comparte con el ERP y con Dynamic. Medido en producción el 2026-12-22:

| Qué | Cuántas veces al día | Cada una |
|---|---|---|
| El catálogo (`tienda_catalogo`) con su huella | 779 | 590 ms, 862 KB |
| El probador (`tienda_probador`) con su huella | 392 | 838 ms, 520 KB |
| El probador entero, **solo para la cabecera** | 187 | 692 ms, 520 KB |
| Los looks (`tienda_looks`) | 947 | 156 ms |
| La pregunta de la huella | 1.866 | 9,7 ms |
| Conexiones nuevas | 5.450 | cada una empieza trayendo 888 filas de tipos |

Tres causas distintas, y este ADR las trata por separado.

## Parte 1 · La cabecera pregunta «¿hay probador?» sin bajar el probador

**Qué pasaba.** La cabecera de toda página muestra «Arma el tuyo» solo si hay algo que probar entre las prendas que se ven. Para saberlo
pedía `tienda_probador(null)` entero y de cada prenda miraba dos datos: su id y los códigos de sus colores. El precio de cada color con su
campaña, el stock por tienda, los recortes y lo que midió la IA no los mira.

DECIDÍ:
1. **Una función nueva, `retail.tienda_hay_probador()`**, que devuelve solo eso: `{"prendas": {"<id>": ["BEI", "NEG"]}}`. La cabecera la pide
   en vez del probador (`apps/tienda/lib/probador-servidor.ts`) y decide con `hayParaProbar` (`lib/probador.ts`), que es la misma regla que
   arma el probador. La copia sigue siendo de 10 minutos, como hoy.
2. **Devuelve la lista y no un sí o un no.** El sí o el no depende de qué prendas se ven en la página (el catálogo de la tienda elegida,
   filtrado o no por lo que hay ahí; la página de «no encontrada» y las de la cuenta pasan otra lista) y de la zona de cada categoría en el
   probador, que es una regla de TypeScript compartida con el ERP (`zonaDelProbador`, `packages/shared`). Un `boolean` por tienda obligaba a
   copiar en SQL esa regla y la del catálogo. Con la lista, la tienda sigue usando sus mismas reglas.
3. **Elige las prendas con las mismas condiciones que `tienda_probador`**, con lo barato primero como ya hace `tienda_catalogo`: la pasada
   barata solo dice «sí» cuando `fn_vitrina_publicable` dice «sí» con seguridad, y lo que no tiene claro lo decide la regla.
4. **Qué colores se ofrecen sale de `retail.fn_tienda_ofrecidas(productos[], sede)`** (nueva, regla interna): la primera mitad de
   `fn_tienda_precio_talla` (el precio de lista por tienda), sin la segunda, que resuelve las campañas. Qué talla se ofrece no depende de
   la campaña. Y con un atajo: la talla con precio en su ficha se ofrece en toda tienda, porque el precio propio de una tienda siempre es
   mayor que cero (`precios_sede_prenda_precio_positivo`, `precios_sede_variante_precio_con_tope`); solo la talla en S/ 0 se le pregunta a
   la regla. La parte 3 usa la misma función.

DESCARTÉ:
- Llamar a `fn_tienda_precios` para saber qué colores se ofrecen: exacto por construcción, pero resuelve las campañas de todo el probador
  para tirar el resultado (en la copia con volumen, 1,8 s de 2,8 s).
- Que la cabecera use la copia del probador de la página: después de cada cambio, la primera visita de cualquier página rearmaría el
  probador entero. Fue la avalancha del 2026-11-07.
- Reescribir las dos expresiones regulares que leen la dirección de una foto con funciones de texto: sería más rápido, pero dejaría dos
  formas de leer una dirección. Se dejaron letra por letra y se hizo que Postgres las mire prenda por prenda hasta la primera foto con
  recorte (`offset 0`), en vez de pasarlas por todas las fotos de la Vitrina.

SE ROMPE SI: cambia qué prendas entran al probador (`tienda_probador`) o qué talla se ofrece (`fn_tienda_precio_talla`) y aquí no. La
prueba compara las dos listas caso por caso y falla si difieren.

**Medido** (copia con volumen y la tienda de prueba, 363 prendas en el probador; la máquina estaba cargada, así que los bloques valen más
que los milisegundos):

| | Antes (`tienda_probador(null)`) | Después (`tienda_hay_probador()`) |
|---|---|---|
| Bytes | 415.980 | 20.341 |
| Bloques | 29.436 | 7.375 |
| Milisegundos (mediana, medidas intercaladas) | 1.488 | 66,5 |

## Parte 2 · La conexión no pregunta los tipos

**Qué pasaba.** `postgres.js` abre cada conexión preguntándole al catálogo de Postgres por todos los tipos de arreglo (888 filas en
producción, 754 y 79 bloques en local), para saber leer y escribir arreglos. La tienda abre unas 5.450 conexiones al día.

DECIDÍ: `fetch_types: false` en `apps/tienda/lib/base.ts`. Antes se leyó el driver (3.4.9, `src/connection.js` y `src/types.js`) y se
revisaron las 88 consultas de la tienda y las 79 funciones que llaman:
- **Lo que se lee no cambia.** Ninguna función devuelve un arreglo, un tipo compuesto ni filas: 73 devuelven `jsonb` y las demás texto,
  número, sí/no o nada, que el driver lee sin esa consulta.
- **Dos consultas sí dependían de los tipos:** `tienda_avisos_quitar_de_bandeja` y `tienda_avisos_borrar` reciben `text[]` y la tienda les
  mandaba un arreglo de JavaScript (`${lista}::text[]`). Sin los tipos el driver lo escribe `a,b` y Postgres responde «malformed array
  literal» (también con la lista vacía de «borrar todas»). Ahora la lista va como texto JSON y la base la convierte:
  `array(select jsonb_array_elements_text(${JSON.stringify(lista)}::text::jsonb))`. Las funciones no se tocan y reciben el mismo `text[]`.

DESCARTÉ: registrar a mano los tipos de arreglo en el driver (habría que escribir y probar el lector y el escritor de arreglos de Postgres
para una sola forma de uso).

SE ROMPE SI: alguien escribe una consulta nueva con `${lista}::algo[]` o `sql.array(…)`, o una función nueva de la tienda devuelve un
arreglo. Lo primero lo pone en rojo `lib/candados.test.ts`; lo segundo, `scripts/pruebas/tienda_hay_probador.mjs`.

**Comprobado con el driver de verdad** contra la copia local (un script suelto, no va al repo): con `fetch_types: true` la conexión corre
la consulta de tipos antes de la primera; con `false`, no. La forma vieja de mandar la lista falla con `22P02` sin los tipos y la nueva
entrega el mismo `text[]` (también con comas y comillas adentro) con y sin ellos.

## Parte 3 · El catálogo no se rearma si lo que muestra no cambió

**Qué pasaba.** La tienda guarda sus lecturas caras y las vuelve a pedir cuando cambia una huella, `tienda_catalogo_version()`
(`20261113202000`). Esa huella lleva la CUENTA de los movimientos de inventario desde ayer: cualquier venta, traslado, recepción o ajuste,
de cualquier sede y de cualquier prenda, la cambia y rearma todo, aunque lo que la tienda muestra siga igual. Además, cada copia se rehacía
a los 10 minutos por lo único que la huella no sigue («Más vendidos»): 6 veces por hora y por tienda, también de madrugada.

De todo lo que muestra el catálogo, una venta solo puede cambiar una cosa: el nivel de stock («hay», «quedan 2», «última», «no hay»). El
nombre, las fotos, los colores, el precio y la campaña —casi todo el peso y casi todo el tiempo de la lectura— no cambian.

**Analogía.** Hoy, cada vez que alguien vende una blusa en cualquier tienda, se reimprime el catálogo entero de la vitrina. Lo sensato: el
catálogo impreso se queda como está mientras nadie cambie una prenda o un precio, y al lado va una hojita chica con «cuánto queda de cada
cosa en cada tienda», que es la única que se reescribe cuando se vende.

### Los dos caminos, con números

Se armó una tienda web de verdad encima del volumen de ADR-0194 (`scripts/rendimiento/tienda-web-sobre-volumen.sql`: 755 prendas
publicadas, 3 tiendas en la web, catálogo de 830 KB contra los 862 KB de producción, stock de boutique de 0 a 3 por talla y tienda) y se
simuló un día de 105 transacciones, cada una en su tramo de medio minuto (`scripts/rendimiento/tienda-dia-simulado.sql`, todo en una
transacción que se deshace). Después de cada una se preguntaron la huella de hoy, una huella de todo lo que no es stock («estable») y una
huella de los niveles («stock»):

| Qué pasó en el día | Veces | Cambia la huella de hoy | Cambia la estable | Cambia la del stock |
|---|---|---|---|---|
| Venta de una prenda publicada en una tienda de la web | 63 | 63 | 0 | 63 |
| Venta de una talla con 9 unidades (no cambia el nivel) | 5 | 5 | 0 | 0 |
| Venta de una prenda sin publicar | 6 | 6 | 0 | 0 |
| Devolución | 8 | 8 | 0 | 8 |
| Apartado | 4 | 4 | 0 | 4 |
| Del piso al almacén de la misma tienda | 3 | 3 | 0 | 0 |
| Traslado entre tiendas (sale y llega, 15 tallas) | 4 | 4 | 0 | 4 |
| Recepción de proveedor (30 tallas) | 1 | 1 | 0 | 1 |
| Entra producción al Taller de una prenda que ya se vende | 4 | 4 | 0 | 0 |
| Edición del catálogo (precio, foto, prenda) | 6 | 6 | 6 | 0 |
| Una prenda sale de la Vitrina | 1 | 1 | 1 | 1 |
| **Total** | **105** | **105** | **7** | **81** |

Con el stock de una boutique casi toda venta cambia un nivel (se va la última M de una tienda): 81 de 105.

| | Hoy | (a) una huella con los niveles adentro | (b) dos huellas: lo estable y los niveles |
|---|---|---|---|
| Veces al día que se rearma el catálogo, por copia con visitas | hasta 249 (105 cambios + 144 tramos de 10 min) | 88 | **8** (7 + el cambio de día) |
| Y la lectura chica de niveles | — | — | 88 |

En producción el catálogo se rearma 779 veces al día, unas 3,1 copias con visitas. Llevado a esa proporción (**estimado**, no medido):

| Por día | Hoy (medido en producción) | (a) | (b) |
|---|---|---|---|
| Rearmados del catálogo | 779 | ~275 | **~25** |
| Rearmados del probador | 392 | ~138 | **~13** |
| Lecturas de niveles (una sirve al catálogo y al probador) | — | — | ~275 |
| Segundos de base: catálogo + probador + niveles | 788 | ~278 | **~41** |

(590 ms el catálogo y 838 ms el probador, de producción; los niveles, 57 ms: la proporción medida en la copia, 190 ms contra 1.966.)

DECIDÍ:
1. **(b): partir lo estable de los niveles, con dos huellas.** Con (a) el catálogo entero se seguiría rearmando con casi toda venta.
   - `retail.tienda_huella_estable()`: la huella de todo lo que la tienda muestra y no es un nivel. Es la de hoy sin la cuenta de
     movimientos. En su lugar lleva las dos únicas cosas, además de los niveles, que la tienda saca de `stock` y de `movimientos`: la etapa
     de las prendas publicadas con orden del Taller (si ya llegaron a una tienda y, solo si no, si están en el Taller) y qué prendas
     llegaron por primera vez a una tienda desde ayer («Lo nuevo»). Suma lo que leen los looks y la ficha (`vitrina_looks`,
     `vitrina_look_piezas`).
   - `retail.tienda_huella_stock()`: un hash de lo libre de cada talla activa de cada prenda publicada en cada tienda de la web, con tope
     en 4. Sus filas salen de `retail.fn_tienda_libres_web()` (regla interna).
   - `retail.tienda_niveles(sede)`: la hojita. El nivel de cada prenda y de cada color, con las reglas del catálogo y del probador.
2. **Sin una segunda copia del catálogo.** `tienda_catalogo` y `tienda_probador` siguen armando la parte pesada, sin tocarse: la tienda
   descarta el stock que traen y pone el de `tienda_niveles` (`apps/tienda/lib/niveles.ts`). La regla del catálogo sigue en un solo lugar.
3. **El tope en 4 no pierde nada.** La tienda muestra el nivel de una suma de tallas (por prenda, por color, por tienda o en todas) y el
   nivel solo distingue 0, 1, 2, 3 y «4 o más»; la suma de cifras recortadas a 4 cae en el mismo nivel que la suma de las cifras enteras.
4. **En la tienda** (`apps/tienda/lib/compartido-servidor.ts`): las dos huellas se preguntan juntas cada medio minuto. El catálogo y el
   probador se guardan con la estable (`lecturaConNiveles`); los niveles, los filtros, los looks, cada look y cada ficha, con las dos
   (`lecturaPorHuella`). Los looks y la ficha no iban por huella: se pedían cada medio minuto.
5. **«Más vendidos» dura el día de Lima** (Felipe aprobó quitar el tope de 10 minutos). Su puesto sale de las ventas de 30 días y sigue
   fuera de la huella, a propósito; su copia vive lo que la huella estable, que lleva el día: se rehace al menos una vez al día, y cada vez
   que cambia otra cosa.
6. **La huella del stock lee `stock` directo**, restringida a las tiendas de la web y a lo publicado, con la cuenta de «libre» de
   `fn_existencias_base` escrita ahí (físico, menos Cuarentena, menos apartado). Es una copia de tres sumas, a propósito: llamar a la
   regla recorre el stock de todas las sedes en cada pregunta. `tienda_niveles`, en cambio, sí llama a la regla (`fn_tienda_disponible`):
   se pide solo cuando algo cambió y es lo que la persona ve.

**Cambia un descarte de `20261113202000`.** Aquella migración descartó «(c) la suma de hashes de `stock`: exacta, pero recorre todas sus
filas en cada pregunta; los movimientos de desde ayer son unos cientos». Lo que se hashea aquí no es todo el stock: es lo que la tienda
muestra (tallas activas de prendas publicadas, en las tiendas de la web, con tope en 4). Medido en la copia, con 144 mil filas de stock:

| La pregunta de cada medio minuto | Milisegundos | Bloques |
|---|---|---|
| Hoy: `tienda_catalogo_version()` | 11,1 | 3.768 |
| `tienda_huella_estable()` | 31,8 | 8.798 |
| `tienda_huella_stock()` | 54,0 | 4.935 |

**La pregunta sale más cara que hoy** (86 ms contra 11 en la copia), y se paga a cambio de rearmar 30 veces menos el catálogo. La del
stock crece con las filas de stock de las tiendas de la web; producción tiene 10 mil filas en total, 14 veces menos que la copia, así que
ahí debería costar unos pocos milisegundos (**no medido**: se mide al pegar). La estable carga en la copia con un efecto de los datos
sintéticos (prendas con un año de ventas y su «primera llegada» ayer). Los otros dos descartes siguen en pie y se respetan: ningún
contador con disparador en `stock` (estas funciones solo leen: una venta del ERP no paga nada por ellas) y nada de `max(stock.updated_at)`.

DESCARTÉ:
- **(a) una sola huella con los niveles adentro:** los números de arriba.
- **Una función `tienda_catalogo_estable` sin el stock:** dos copias de la regla del catálogo que terminan diciendo cosas distintas.
- **Guardar el catálogo armado en una tabla:** dato derivado que se queda viejo (el descarte de `20261031161000`).
- **Contar las llegadas a tienda desde ayer** (más simple que «las primeras llegadas»): en la simulación movía la huella estable con cada
  recepción y cada traslado (10 cambios en vez de 7), aunque la prenda ya estuviera en la web.
- **Cambiar `tienda_catalogo_version()`:** la usa la tienda que hoy está publicada. Se queda como está; cuando la tienda nueva lleve unos
  días, nadie la llama y se puede borrar con su prueba.
- **Una compuerta barata delante de la huella del stock** (preguntar primero la cuenta de movimientos y calcular el hash solo si cambió):
  ahorraría la pregunta cara, pero vuelve a depender de que todo cambio de stock escriba su movimiento. Queda anotada para cuando `stock`
  crezca (ver «Se rompe si»).

SE ROMPE SI:
- Una lectura de la tienda empieza a mostrar algo que sale de `stock` o de `movimientos` y no es un nivel: la huella estable no lo vería
  hasta el cambio de día. La prueba recorre las funciones que arman las lecturas y falla si una lee esas tablas y no está en su lista de
  «cómo la cubre la huella».
- Cambia la cuenta de «libre» de `fn_existencias_base` y no la de `fn_tienda_libres_web`: la prueba compara sus filas con las de la regla.
- **Ya no hay red de 10 minutos.** Antes, lo que la huella no viera por un descuido se corregía solo a los 10 minutos; ahora, al cambiar
  el día. A cambio, la huella del stock lee `stock` y no los movimientos: un stock corregido a mano sin su movimiento, que antes tardaba
  10 minutos, ahora se ve en medio minuto.
- `stock` crece mucho: con 144 mil filas la pregunta de versión cuesta 86 ms. Si en producción pasa de ~20 ms, poner la compuerta.

**Qué refresca cada lectura y su peor retraso** (ninguno es peor que hoy para precio, disponibilidad, prenda nueva o campaña):

| Lo que el cliente ve | Qué lo refresca | Peor retraso | Hoy |
|---|---|---|---|
| Precio, foto, nombre, color, prenda nueva o quitada de la Vitrina | El contador del catálogo y la Vitrina, en la huella estable | 30 s | 30 s |
| Campaña que empieza o termina por fecha, insignias, «Lo nuevo» | El día de Lima, en la huella estable | 30 s tras la medianoche | igual |
| Disponibilidad: nivel por prenda, color, talla y tienda; filtros; looks completos | La huella del stock | 30 s | 30 s |
| Una prenda del Taller que llega a su primera tienda | La etapa y la primera llegada, en la huella estable | 30 s | 30 s |
| «¿Hay probador?» en la cabecera | Copia de 10 minutos | 10 min | 10 min |
| El puesto en «Más vendidos» | Cada vez que cambia la huella estable; como mucho, un día | **1 día** | 10 min |

(A esos 30 s se suma, como hoy, la copia de página de Next, que revisa cada 30 s.)

## Cómo se verificó

- **Parte 1 y 2.** `node scripts/pruebas/tienda_hay_probador.mjs --base <copia>`: 31 casos. La lista de la cabecera contra la que se
  deduce de `tienda_probador(null)` con la base como está (363 prendas en la copia con volumen) y en 13 casos armados;
  `fn_tienda_ofrecidas` contra `fn_tienda_precios` con «Todas», con cada tienda de la web y con el Taller; permisos; el doble pegado; y
  que ninguna función que la tienda llama devuelva arreglos. **Control:** con `--romper recorte` sale 1 caso en rojo en la copia del
  seed (2 en la del volumen) y con `--romper precio`, 4.
- **Parte 3.** `node scripts/pruebas/tienda_huellas.mjs --base <copia>`: 57 casos.
  - *Lo mismo en pantalla:* el catálogo y el probador con su stock borrado y vuelto a poner desde `tienda_niveles` tienen el mismo md5 que
    los de `tienda_catalogo` y `tienda_probador`, con «Todas», con cada tienda de la web y con el Taller: en la copia con volumen (753
    prendas, 726 colores del probador) y en casos armados (Cuarentena, apartado, almacén, Taller, talla retirada, cada umbral, sin
    tiendas en la web, una talla en S/ 0). Y las filas de la huella del stock son las de la regla (8.950 en la copia, ninguna de diferencia).
  - *Lo que pidió Felipe:* una venta de 9 a 8 no mueve ninguna huella (y la de antes sí: es el control de que la venta es de verdad);
    una que agota una talla mueve la del stock y no la estable; un precio, una prenda nueva, una campaña que empieza mañana y una que
    termina hoy mueven la estable.
  - *Cobertura:* las 38 tablas que leen las lecturas están en una huella o fuera a propósito con su motivo, las 48 funciones que las
    arman están en la lista de la huella estable y las 4 que leen `stock` o `movimientos` dicen cómo las cubre.
  - **Control:** cuatro mutantes hacen fallar su caso; con `--romper movimientos` (la estable que vuelve a contar todos los movimientos)
    salen 6 casos en rojo, con `--romper vitrina` 3, con `--romper tope` 2 y con `--romper apartado` 2.
- **La mezcla de TypeScript contra la base** (`node scripts/rendimiento/tienda-niveles-contra-la-base.mjs --base <copia>`, a mano): el
  catálogo y el probador de la copia con el stock borrado y mezclados por `apps/tienda/lib/niveles.ts` son iguales, valor por valor, a los
  que devuelve la base, en las 5 tiendas que se pueden pedir. Con los niveles sin una prenda, dejan de serlo (su control). Lo mismo se
  comprobó leyendo con el driver de la tienda y `fetch_types: false`.
- **`apps/tienda`:** `lib/compartido-servidor.test.ts` (un día entero de visitas sin cambios es una lectura; un día de 100 ventas rearma
  la pesada una vez y los niveles 101; sin huellas no se mezcla nada; si los niveles fallan, la lectura falla), `lib/niveles.test.ts`,
  `lib/probador.test.ts` y `lib/candados.test.ts`.
- **Las diez suites `tienda_*.mjs` de la lista de la tarea** siguen en verde (219 casos) con las dos migraciones pegadas, contra la
  copia con volumen y contra la del seed.

## Qué queda sin verificar

- **En producción, nada:** las cifras de «después» son de una copia local y las de la tabla «por día» son una estimación con un día
  simulado. Lo que falta medir allá: cuánto cuestan las dos huellas con el stock de verdad y cuántas veces al día sube el contador del
  catálogo (`retail.catalogo_version`), que es lo que más va a mover la huella estable.
- **La pantalla:** no se abrió la tienda en un navegador en esta sesión (lo hace quien integra).
- **El ahorro de la consulta de tipos en milisegundos por visita:** depende de cuántas visitas abren una conexión nueva; aquí solo se
  midió que la consulta deja de correr.
- **El contador del catálogo sube con cualquier edición,** también de una prenda sin publicar o de un código de barras. Si en producción
  sube muchas veces al día, el siguiente paso es una huella solo de lo publicado; no se hizo aquí.
