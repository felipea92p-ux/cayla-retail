# ADR-0766 · `leerTodas` pide la primera página sola

- **Fecha:** 2026-12-22 · **Estado:** construido y probado en local. **Sin migración**: solo web.
- **Pedido (Felipe):** corregir todo lo que encontró el análisis de rendimiento de la base
  (`docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`, hallazgo H5).
- **Toca:** ADR-0192 (`leerTodas` y la opción `enParalelo: 1`).

## El problema

PostgREST corta cualquier respuesta en 1.000 filas sin error, así que toda lectura que puede pasar de ahí va por `leerTodas`
(ADR-0192). Desde septiembre pedía siempre **tres páginas a la vez**: servía para el catálogo de variantes y el stock de una sede,
que pasan de 1.000 filas, y la nota decía «las páginas que vienen vacías cuestan poco».

Medido en producción el 2026-12-22, eso ya no es cierto:

- La base tiene 2 núcleos y cada pantalla del ERP le manda unas 40 peticiones juntas. Una página vacía es otra petición con su
  sesión, sus políticas y su plan: ocupa una conexión y un turno de núcleo aunque no devuelva filas.
- Cuando lo que se pagina es una RPC, cada página **recalcula la función entera**.
- De las 54 lecturas por páginas de la web, 27 ya pedían `enParalelo: 1` y 27 iban con el valor de fábrica.
- Muchas de esas 27 caben en una página: `cajas` tiene 214 filas y las prendas dañadas son 24.

## La decisión

`leerTodas(pagina, opciones)` decide cuántas páginas pide a la vez así:

| Opción | Qué hace | Para qué |
|---|---|---|
| Ninguna | La primera página **sola**; si vino llena, sigue de a 3 | El valor de fábrica: una petición cuando cabe |
| `LECTURA_GRANDE` (`enParalelo: 3`) | De a 3 desde el inicio, como antes | La lectura que ya se sabe que pasa de 1.000 filas |
| `LECTURA_POR_CRECER` (`enParalelo: 2`) | De a 2 desde el inicio | La que hoy cabe y está por pasar de 1.000 |
| `enParalelo: 1` | Una por una | Una RPC que puede pasar de 1.000 (ADR-0192) |

Las 27 lecturas que iban con el valor de fábrica se marcaron con las cifras de producción de ese día:

- **`LECTURA_GRANDE` (9 lecturas, quedan exactamente como estaban):** las variantes activas (6.040), el stock de una sede (6.130
  filas la mayor; 1.498 con cantidad), las fotos (2.255), las etiquetas por variante (2.092), los comprobantes de un mes (1.894 el
  mes mayor) y `fn_diario` de un mes (unas 5.400 líneas, según la nota de esa lectura).
- **`LECTURA_POR_CRECER` (6 lecturas):** las del catálogo entero de productos (916 hoy; eran unos 450 cuando se escribió la
  primera). De a 2 cubren hasta 2.000 productos en una sola vuelta: hoy piden una página de más en vez de dos, y el día que pasen
  de 1.000 no pagan una vuelta extra.
- **`{ enParalelo: 2 }` (1 lectura):** el registro de ventas del cruce con SUNAT. Un mes da entre 1.000 y 2.000 comprobantes y cada
  página recalcula la función: dos cálculos en vez de tres.
- **Sin opción (11 lecturas, una petición en vez de tres):** las cajas con diferencia de apertura, las prendas dañadas (3
  lecturas), las fotos y las tallas que se piden por tandas de prendas, las prendas de un traslado, los movimientos de un ingreso
  y de una compra, los comprobantes que salen de un cambio y las campañas de Etiquetas (`fn_campanas_en_sede`, que se calculaba
  tres veces).

## Descarté

- **Pedir el total con `count` y lanzar justo las páginas que faltan.** `leerTodas` recibe la consulta ya armada y no puede
  agregarle el conteo; habría que cambiar las 54 lecturas. Y el conteo exacto hace que la base recorra el conjunto otra vez.
- **Dejar el valor de fábrica en 3 y pasar a mano `enParalelo: 1` donde hiciera falta.** Es lo que había, y 11 lecturas chicas
  se quedaron pidiendo tres páginas. El valor de fábrica tiene que ser el barato.
- **Recordar el tamaño de la última lectura para adivinar la siguiente.** Estado compartido entre peticiones de un servidor sin
  memoria fija, para ahorrar una vuelta en pocas lecturas.

## Se rompe si

- Una lectura sin opción pasa de 1.000 filas: sigue trayendo todas, pero paga una vuelta más que antes (la primera sola y después
  de a 3). Si es una lectura caliente, se marca `LECTURA_GRANDE`.
- Alguien quita el orden único de una lectura por páginas: dos páginas pueden repetir o saltarse filas. Eso no cambió.

## Cómo se verificó

- `lib/resultado.test.ts`: una lectura que cabe hace una petición (el control: con `LECTURA_GRANDE` hace tres); la primera página
  va sola y las siguientes de a 3; `LECTURA_GRANDE` y `LECTURA_POR_CRECER` van juntas desde el inicio; con 1.295, 3.500 y 7.200
  filas no se repite ni se salta ninguna. `lib/lecturas-por-paginas.test.ts` sigue verde.
- Chequeo de tipos y lint de la web.
- El recuento de las 54 lecturas se hizo leyendo cada llamada entera, no por búsqueda de texto.

## Queda abierto

- `fn_diario` de un mes entero sigue calculándose una vez por página (seis veces para 5.400 líneas). La salida de fondo es que la
  base devuelva la lista en una sola respuesta; queda anotado en el backlog del día.
