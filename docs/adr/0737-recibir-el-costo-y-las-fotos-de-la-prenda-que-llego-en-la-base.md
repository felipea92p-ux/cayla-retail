# ADR-0737 · Recibir: el costo y las fotos de la prenda que llegó quedan en la base

- **Fecha:** 2026-12-07 · **Estado:** construido y probado en la base local (las dos pruebas de Postgres, 11 de 11 cada una) y en el navegador.
  **Pegado en producción el 2026-12-08** con el OK de Felipe (ver «Producción», abajo).
- **Decide:** Felipe, 2026-12-07, al revisar «Llegó sin aviso»: el costo, «en el envío, en la base, y pega tú la migración con mi ok»; las fotos, «en la
  prenda, y nadie revisa ni aprueba: cualquiera puede hacerlo, pega tú la migración».
- **Toca:** ADR-0699 (Recibir: cada modelo sale al stock desde el contador), ADR-0641 (el costo junto al precio al crear), ADR-0659 (la foto de catálogo
  con IA), ADR-0663 (los colores salen de la foto), ADR-0371 (la prenda que crea quien no edita el catálogo nace pendiente).
- **Migraciones:** `supabase/migrations/20261207224000_recibir_costo_al_crear_la_prenda.sql` y `20261207225000_recibir_fotos_al_crear_la_prenda.sql`.
  Pruebas: `scripts/pruebas/costo_al_crear_la_prenda.mjs` y `scripts/pruebas/fotos_al_recibir.mjs`, en la lista `PRUEBAS` de `scripts/ci/pruebas-postgres.mjs`.

## El problema

Dos datos que se escriben al crear la prenda que llegó («Crear la prenda que llegó», Recibir) no llegaban a la base:

1. **El costo.** Se escribe en el paso «Precio», junto al precio (ADR-0641). Quedaba en el navegador (`localStorage`, `lib/recepcion-cierre-borrador.ts`)
   hasta «Llevar al stock» o el cierre. Si el envío se seguía en otro aparato, si lo cerraba otra persona o si se limpiaba el navegador, la prenda entraba
   al stock con el costo de su línea o sin costo, y nadie lo notaba. Es dinero: así entró «Chaleco Camelia» con `variantes.costo = 0`.
2. **Las fotos.** Van a `producto_fotos`, que solo deja escribir a quien edita el catálogo (`fn_puede_editar_catalogo`: el líder, o un rol con
   Productos o Atributos). Quien solo ve Recibir —lo normal en una sede— tomaba la foto al contar y le quitaba el fondo con la IA, pero al crear la
   prenda la pantalla ni se la pedía: la prenda quedaba sin foto y la foto tomada se perdía.

## Lo que se decide

DECIDÍ:
- **El costo, en el envío:** `anotar_costo_al_recibir(envío, línea o posición fuera de la guía, prenda, costo)` lo escribe en `costos_prendas` del conteo
  de su línea. Es la llave que ya escriben y leen «Llevar al stock» (`llevar_al_stock_ahora`), «Hacer ahora» y el cierre. No mueve stock, no cambia lo
  contado ni su `version`, y no fija el costo de nada: se fija al entrar al stock, con los candados de siempre (el costo dudoso se confirma ahí,
  ADR-0668). Lleva los candados de `llevar_al_stock_ahora`: el módulo, el envío abierto, quién recibe (`fn_actor_persona_id(true)`), la sede, la línea,
  un costo de S/ 0 a S/ 99 999.99 y, fuera de la guía de un envío sin aviso, `fn_puede_poner_costo_al_recibir()`. Además, la prenda tiene que ser de la
  categoría de la línea.
- **Las fotos, en la prenda, sin revisión:** `fn_puede_guardar_fotos_al_recibir()` es la regla en un solo lugar (quien edita el catálogo o quien ve
  Recibir); la pantalla la pregunta en `GET /api/fotos/catalogo`. `anotar_fotos_al_recibir(envío, prenda, fotos)` anota en la prenda las fotos ya subidas
  al almacén, detrás de las que tiene. La primera es la principal solo si la prenda no tiene una. Esta regla la aplicaba la pantalla
  (`lugarDeLasFotosNuevas`) y ahora la aplica la base. Candados: el envío abierto, quién recibe, la sede, una prenda de la categoría de una línea del envío,
  cada foto un archivo que de verdad está en `retail-productos-fotos` y un color que existe, de 1 a 20 fotos por vez, y lo repetido no se anota dos veces.
  Queda en la actividad del envío («guardó 1 foto de … en ENV-…»).

DESCARTÉ:
1. Mandar el costo dentro de `preparar_prenda_al_recibir`: habría que parchar la función grande del alta para algo que no es del alta, y la prenda
   todavía no está en lo contado de la línea cuando se crea.
2. Subir la `version` del conteo al anotar el costo: «Llevar al stock», abierto en otra pestaña, diría «alguien cambió lo contado» por un costo que no lo cambia.
3. Abrir la política de `producto_fotos` a quien ve Recibir: le dejaría poner, cambiar o quitar fotos de cualquier prenda desde la consola, y una
   política se pega en producción aparte y al final (deadlocks, `sql-produccion.md`). La función solo suma, y solo a lo que se recibe.
4. Una cola «por revisar» para las fotos de Recibir: Felipe dijo que nadie revisa.

SE ROMPE SI:
1. La línea todavía no llegó a la base cuando se crea la prenda (se contó sin red). Entonces el costo queda anotado en el aparato, como antes, y el
   cierre lo trae de ahí (`argsAnotarCosto` devuelve `null`).
2. Alguien sube a mano una dirección de afuera: la función la rechaza (`recepcion_foto_no_existe`).
3. Una prenda creada por quien no edita el catálogo sigue naciendo pendiente (ADR-0371): eso no cambia, y su foto entra igual.

## La foto que se toma al contar, de punta a punta (en la web, sin migración)

En la misma ronda, Felipe: «si yo subí la imagen a una prenda antes de crearla, al momento de crearla esa imagen se pierde; debería poder visualizarse,
cambiar la imagen y ahí mismo aplicar la IA».
- **En grande arriba de «Cómo es»** (`components/recepcion-envio/FotoContada.tsx`, ficha `docs/milimetro/foto-de-la-prenda-al-crear.md`): con «Cambiar
  foto» y «Quitar fondo», el mismo interruptor de Contar, que arranca como lo último que elegiste. Lo que se elige ahí es lo que entra a «Fotos y colores».
- **La IA se paga una vez por foto:** si la versión sin fondo viene en camino (se pidió al contar o en «Cómo es»), «Fotos y colores» espera ese mismo
  pedido (`FotoInicial.iaEnCamino`). Probado: 2 pedidos para 2 fotos, también pasando al paso 2 con la IA trabajando.
- **Vuelve a Contar:** la foto cambiada o su versión sin fondo vuelve a la placa (`ponerFoto`), así que cancelar la hoja no la pierde.
- **Queda en el aparato hasta crear la prenda** (IndexedDB, `lib/fotos-del-conteo-aparato.ts`, Felipe: «que quede en el aparato»): recargar ya no la
  pierde. Al crear la prenda se borra de ahí. Lo que nadie toca en 14 días se borra solo.
- **Sigue a la prenda creada:** la llave de un modelo sin aviso pasa del nombre a la prenda al crearla. Antes la foto quedaba en la llave vieja y la fila
  volvía a su ícono, y tampoco se abría «Tallas y colores» después de crear. Ahora la foto y el contador siguen a la fila nueva.
- **Si se salta el paso 2** con los puntos de arriba, la foto contada se sube igual al crear, como la de todos los colores.

## Mientras no estén en producción

La web se puede publicar antes que las migraciones: si la base responde que la función no existe (PGRST202 o 42883, `esFuncionAusente`), hace lo de antes.
El costo queda en el aparato, las fotos van directo a `producto_fotos` y solo se ofrecen a quien edita el catálogo (`GET /api/fotos/catalogo` vuelve a
preguntar `fn_puede_editar_catalogo`). Cuando las dos estén en producción, esos respaldos se pueden quitar (anotado en el backlog de la rama).

## Producción

Cada migración es UNA parte idempotente: una o dos funciones nuevas, sin tablas en uso, sin políticas ni `drop trigger` (el detector del CI,
`partes-sin-deadlock`, no encontró mezclas). **Pegadas el 2026-12-08** con el OK de Felipe («Si»), por el conector de Supabase y con el texto entero de
cada archivo, como en el SQL Editor (sin fila en `schema_migrations`). Antes se comprobó, solo leyendo, que en producción ya estaban las funciones de
apoyo y las 14 columnas que usan. Después, verificado:
- las tres funciones tienen el mismo `md5(prosrc)` que en la base local;
- las dos que escriben corren como su dueña y tienen `search_path` fijo;
- `authenticated` puede ejecutarlas y `anon` no.

El diccionario se refrescó por diferencia (`pnpm datos:refrescar`): las 2383 huellas coinciden con producción (foto del 2026-12-08: 374 relaciones y
2334 funciones). `datos:comparar` no encontró ninguna pantalla que llame a una función con parámetros que producción no acepte, y `datos:aviario` y
`diccionario-datos` pasan.
