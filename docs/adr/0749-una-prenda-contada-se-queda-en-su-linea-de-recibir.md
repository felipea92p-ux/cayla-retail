# ADR-0749 · Una prenda que ya está en una línea de Recibir se queda en ella, aunque le cambien la marca o la categoría

- **Fecha:** 2026-12-16 · **Estado:** **la migración está en producción desde el 2026-12-16** (con el OK de Felipe, aplicada y
  verificada; ver «Aplicada»). El envío afectado también está corregido (ver «El caso»).
- **Pedido (Felipe):** «que todo quede cuadrado y nada se saque de la línea de recibir».
- **Toca:** ADR-0393 (Recibir contando, llevar al stock sin cerrar), ADR-0522 (guardar lo contado).

## El problema

La línea de un envío se identifica por proveedor, categoría y marca. Cada puerta que guarda comparaba la ficha **de hoy** de la prenda
con esa línea. Si entre contar y guardar alguien le ponía o corregía la marca en Productos, la prenda pasaba a ser «de otra categoría o
marca»: el buscador de su línea ya no la mostraba y la base rechazaba guardarla, llevarla al stock y cerrar el envío.

## El caso (2026-12-16, ENV-000049, Tienda TRU)

A las 17:53 entraron 13 Vestido Diva desde la línea «sin marca». A las 17:54 se le puso marca. A las 18:10 se sacaron las 13 con
«Ajustar stock» y a las 18:13 se recibieron otra vez en una línea nueva. «Ajustar stock» no le avisa al envío, que quedó con 31
vestidos contados en vez de 18 y ofreciendo 26 etiquetas. El stock estaba bien (13). Corregido el mismo día, sin borrar movimientos:
`docs/datos/correcciones/2026-12-16-env-000049-vestido-diva-contada-dos-veces.sql`.

## La decisión

**La línea dice lo que llegó; la ficha se puede corregir después.** «Es de esta línea» = coincide la categoría y la marca, **o** la
prenda ya está en la línea (separada, llevada al stock, recibida o pendiente). Una tanda **corregida** no cuenta: sus unidades
vuelven a lo separado, y si de ahí se quitan, la prenda salió de la línea. Lo pregunta una sola función,
`retail.fn_prenda_ya_en_linea`, desde `guardar_conteo_envio`, `fn_recepcion_entrar`, `cerrar_conteo_envio` y
`resolver_pendiente_envio`. `fn_prendas_para_recibir` sigue mostrando en su línea las prendas de un envío abierto, así que la web no
cambia.

**Agregar una prenda nueva a una línea sigue igual de estricto.** Y `recibir_despacho` (formulario de un solo paso) escribe el conteo
en la misma transacción antes de comprobar, así que ahí lo recién escrito no cuenta como prueba (`retail.conteo_recien_escrito`). Ese
hueco lo encontró el caso R8 de `recepcion_de_envio.mjs`.

## Descarté

- **Mover la línea a la marca nueva al editar la ficha:** una línea lleva varias prendas y su proveedor, y la línea nueva podía ya existir.
- **No dejar cambiar la marca de una prenda que está en un envío abierto:** al recibirla es justo cuando se nota que falta.
- **Arreglarlo solo en la web:** el rechazo está en la base.

## Se rompe si

- Una función nueva que meta prendas a un envío compara marca y categoría sin preguntar `fn_prenda_ya_en_linea`.
- Otra puerta escribe lo separado con lo que manda la pantalla **antes** de comprobar, sin marcar `retail.conteo_recien_escrito`.
- Se redefine entera una de las seis funciones desde una versión vieja: el reemplazo anclado se perdería.

## Cómo se verificó

`scripts/pruebas/envio_sin_aviso.mjs`, casos B1 a B5 (sin la migración, B1 y B2 fallan con el mismo mensaje que vio la tienda):
51 de 51. Antes del ajuste de la tanda corregida, las 24 suites que nombran las funciones tocadas corrieron con la migración puesta
en la base local: todas en verde salvo `costo_dudoso` L3 y L5, que fallan igual sin ella. El CI del PR las corre con la versión final. No se probó haciendo clic en la pantalla: la web no cambia.

## Aplicada (2026-12-16)

El archivo se corrió entero con `execute_sql` sobre cayla-dynamic (no con `apply_migration`, que anotaría una versión de retail en
el historial de Dynamic). Antes se comprobó que las nueve anclas aparecen una sola vez en las funciones vivas. Después, en solo
lectura: las funciones ya preguntan la regla, los dos ayudantes no se pueden llamar desde la web, y en ENV-000049 la Diva es de la
línea con marca y no de la línea sin marca. Los dos ayudantes se volvieron a crear tras cerrar el borde de la tanda corregida.

## Queda abierto

«Ajustar stock» sobre una prenda que acaba de entrar por un envío abierto no avisa que se corrige en Recibir. Con esta regla ya no hay
motivo para usarlo así, pero nada lo impide.
