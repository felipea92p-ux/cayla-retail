# ADR-0756 · Productos: la etapa de una prenda se busca prenda por prenda, y la pantalla pide una sola función

- **Fecha:** 2026-12-22 · **Estado:** construido, **sin pegar en producción** (espera el OK de Felipe). Dos migraciones, una por parte:
  `20261223004000_etapa_de_prenda_desde_las_ordenes.sql` (parte 1) y `20261223005000` (parte 2: la pantalla pide una sola función; llega
  en el commit siguiente, con su sección en este mismo ADR).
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

**Rápida, sin depender de la máquina.** La prueba cuenta las filas de `stock` y de `movimientos` que lee la función
(`pg_stat_xact_user_tables`) y exige que no pasen de las que tienen las prendas con orden. Se cuenta con el planificador buscando por
índice: en una base de semilla las tablas caben en un par de páginas y a Postgres le da igual recorrerlas enteras.

**Medido** (bloques de `explain (analyze, buffers)`; los milisegundos son de una máquina cargada):

| Dónde | Antes | Después |
|---|---|---|
| Producción, 7 prendas con orden (2026-12-22, solo lectura, sin el filtro `p_ids`) | 162.024 bloques, 223 ms | 740 bloques, 2,5 ms |
| Copia con un año de volumen, 23 prendas con orden, ajustes de fábrica | 809 bloques, 0,8 a 1,9 ms | 817 bloques, 1,6 a 2,5 ms |
| La misma, con 300 órdenes anuladas (Postgres cree que hay 200 prendas) y los ajustes de producción (`random_page_cost` 1,1, sin JIT) | 804 bloques, 0,9 a 1,2 ms | 771 bloques, 1,0 a 1,4 ms |
| La misma, con estadísticas viejas (Postgres cree que hay unas 3.000) | 966 bloques, 1,2 a 4,2 ms | 932 bloques, 1,2 a 1,7 ms |

Y el plan que producción elegía, escrito a propósito en la copia con volumen (la escena de la prueba, 19 prendas con orden): la versión
que arma la lista entera lee **41.341 bloques en 443 ms**; la función, **668 bloques en 1,5 ms**, con las mismas filas.

**La lentitud de la función de antes no se reproduce en la copia con volumen, y hay que decirlo.** Con tablas 15 veces más grandes que
las de producción, armar las listas le sale más caro a Postgres que 200 búsquedas, y la función de antes ya buscaba prenda por prenda: lee
lo mismo que la nueva. Lo de producción era de sus tamaños de hoy más la falta de estadísticas. La consulta nueva deja de depender de esa
cuenta: su plan, visto con `auto_explain` en el régimen de las 300 anuladas, son tres búsquedas con `limit 1` que parten del índice de
`variantes` por prenda; en los tres regímenes lee unos 35 bloques por prenda con orden. La meta era menos de 5 ms y de 2.000 bloques con
la escena y el volumen: se cumple.

### Qué queda sin verificar

- **El número de producción con `p_ids`.** La medición de producción se hizo con la consulta sin ese filtro. El filtro solo recorta
  `con_orden`, antes de las búsquedas.
- **La prueba contra una base sin volumen** (la del CI). Se corrió solo contra la copia con volumen. Lo que depende del tamaño está fijado
  en la prueba (cuenta filas, con el planificador por índice), pero no se vio correr allí.
- Al pegarla, la tienda web rearma su catálogo una vez: su huella (`tienda_catalogo_version`) mira esta función.
