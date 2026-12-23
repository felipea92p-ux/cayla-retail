# ADR-0760 — La tienda web: la cabecera sin el probador, la conexión sin la consulta de tipos y el catálogo que no se rearma con cada venta

- **Fecha:** 2026-12-22 · **Pidió:** Felipe («Apruebo», sobre los 13 hallazgos del informe de rendimiento) · **Estado:** construido en dos
  commits y verificado contra una copia local con volumen. **Ninguna migración está en producción:** las pega Felipe.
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
| Bytes | 415.628 | 20.341 |
| Bloques | 29.119 | 7.303 |
| Milisegundos | 2.291 | 104 |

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

Va en el segundo commit de esta rama (migración `20261223022000`): ver abajo cuando esté.

## Cómo se verificó

- `node scripts/pruebas/tienda_hay_probador.mjs --base <copia>`: 31 casos. La lista de la cabecera contra la que se deduce de
  `tienda_probador(null)` con la base como está (363 prendas en la copia con volumen) y en 13 casos armados; `fn_tienda_ofrecidas` contra
  `fn_tienda_precios` con «Todas», con cada tienda de la web y con el Taller; permisos; el doble pegado; y que ninguna función que la
  tienda llama devuelva arreglos. **Control:** dos mutantes (aceptar un recorte sin revisar; ofrecer lo que está en S/ 0) hacen fallar su
  caso, y con `--romper recorte` o `--romper precio` la prueba entera sale en rojo.
- `apps/tienda`: `lib/probador.test.ts` (la cabecera dice lo mismo que armar el probador entero, en más de 500 combinaciones) y
  `lib/candados.test.ts` (la conexión sin tipos y la cabecera sin el probador).
- Las diez suites `tienda_*.mjs` de la lista de la tarea siguen en verde contra la copia.

## Qué queda sin verificar

- **En producción, nada:** las cifras de «después» son de una copia local. La de «antes» sí es de producción.
- **La pantalla:** no se abrió la tienda en un navegador en esta sesión (lo hace quien integra).
- **El ahorro de la consulta de tipos en milisegundos por visita:** depende de cuántas visitas abren una conexión nueva; aquí solo se midió
  que la consulta deja de correr.
