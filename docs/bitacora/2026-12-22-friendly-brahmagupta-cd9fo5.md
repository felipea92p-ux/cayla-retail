# 2026-12-22 · Maqueta navideña de la tienda online

- **Qué:** maqueta navegable de las 31 páginas de la tienda con cinco direcciones navideñas, dos intensidades y versión de Año Nuevo (`docs/maquetas/tienda-navidad-2026-12/`). No toca `apps/tienda`.
- **Por qué así:** es una capa aparte (una hoja y unos huecos) sobre las páginas reales, para que lo elegido pase a la tienda sin rediseñar nada y se apague igual de fácil.
- **Verificado:** 93 mediciones (31 páginas en 1440, 1280 y 390 px, por cinco direcciones, en «sutil»): sin desborde y sin adornos sobre textos.

## 2026-12-23 · Lo elegido, en la tienda

- **Qué:** Felipe eligió Hilo dorado en casi todo, Cinta en «Arma tu outfit», «¡Lo separaste!», Tiendas y «no está», y Luces en las de entrar. Vive en `apps/tienda/lib/fiestas.ts` (fechas, qué lleva cada página, textos) y `app/estilos/fiestas.css`. Navidad hasta el 30, Año Nuevo desde el 31 a las 00:00 de Lima, y el 7 de enero se apaga sola.
- **Por qué así:** las páginas salen guardadas de la caché y el servidor no sabe a qué hora se miran; por eso la temporada la marca un script antes de pintar, igual que el tema. Sin temporada no queda ningún atributo y la tienda es la de siempre.
- **Sin nieve:** Felipe la vio como demo en la maqueta y decidió publicar sin ella.

## 2026-12-28 · La portada de Trujillo volvía al desfile

- **Qué:** si a una tienda le faltan prendas nuevas para la portada, se completa con lo más vendido (`apps/tienda/lib/portada-l.ts`). Lo vio Felipe en cayla.pe.
- **Causa:** la escena pide tres prendas de menos de 30 días que no sean muy claras; Trujillo tenía tres y una es blanca.
- **Por qué así:** es la tienda que se abre por defecto: sin esto, el 31 casi nadie vería el título de Año Nuevo. Actualiza el punto 6 del ADR-0615.
