# Auditoría al milímetro — /recibir (filas de envíos) y /recibir/envio/[id] («En el stock») · 2026-12-30 · claude/recibir-auditoria-portada sobre e1e403829

Medido: 1440×900 claro · 375×812 claro · 1440 oscuro · quieto (las animaciones arrancan apagadas); además 1280 y 1920 en la prenda     Servidor: http://auditoria.localhost:3147 contra el banco `cayla-recibir81` (solo lectura: no se confirmó ningún cierre)

Resumen: 0 graves · 0 medias abiertas · 0 leves abiertas · 3 decididos a propósito (1 media y 3 leves corregidas en el camino; la categoría abierta pasó a «Bloque», elegido por Felipe)

Alcance: lo que cambiaron los PR #2223 y #2224 (la pestaña «Por cerrar» por defecto, «Seguir» y «Cerrar» en cada fila, la categoría sin foto y marcada al abrirse, el total de la prenda en la cabecera).

## Graves

Ninguno.

## Medias

1. **Corregida.** El nombre largo de una prenda se partía a media palabra («Murciélag-o») — `.rl-ver > .rm-tit > .rm-total > .rl-cuando`, `apps/web/app/estilos/vidrio/recibir-lista.css` — medido a 1280 px con «Blusa Murciélago Denim Manga Larga»: el bloque del total pedía 408 px (su fecha con `flex-basis: 100%` contaba para el ancho) y le dejaba 121 px al nombre — regla: ningún texto se corta, un nombre baja de línea entera (ADR-0781) — va a /textos. Ahora la fecha no cuenta para el ancho (`width: 0; min-width: 100%`): el bloque mide 250 px y el nombre, 271 px en dos líneas enteras. Captura: `capturas/2026-12-30-recibir-auditoria-prenda-nombre-largo-1280.jpg`.

## Leves

1. **Corregida.** Los dos botones de «Por cerrar» no cabían en su columna — `.rp-env`, `recibir-portada.css` — medido 165 px de botones en 160 px de columna (invadían 5 px del espacio con la barra) — ahora 168 px, en las dos reglas. Las 7 filas: barra de 871 a 1180 y botones de 1201 a 1366, iguales en todas; lo mismo en las otras tres pestañas.
2. **Corregida.** El total de la prenda terminaba 10 px más a la derecha que la tabla de abajo — `.rl-ver > .rm-tit > .rm-total:last-child` — medido 1383 contra 1373 (la cabecera tiene 16 px de margen y el cuerpo, 26) — ahora coinciden: 1373/1373 a 1440, 1206/1206 a 1280, 1853/1853 a 1920 y 361/361 a 375.
3. **Corregida.** En el celular, «Seguir» quedaba 19 px a la derecha del texto de la fila (no tiene borde, y su margen interior se veía como sangría) — `.rp-accion > .btn-sutil:first-child` en el bloque de celular de `recibir-portada.css` — ahora su palabra empieza donde empieza el texto (0 px); igual «Ver» en «Cerrados». Captura: `capturas/2026-12-30-recibir-auditoria-portada-375.jpg`.

## Decidido a propósito

- **La categoría abierta es un bloque (Felipe eligió mirando, 2026-12-30).** Vio cinco opciones dibujadas sobre la pantalla real (`capturas/2026-12-30-recibir-auditoria-categoria-opciones.jpg`: hoy, hilo rojo, tinta, bloque, verde suave) y eligió «Bloque»: la categoría y sus prendas en un mismo panel hundido (`--hundido-fondo`, `--hundido-sombra`, `--hundido-borde`), con la cabecera en gota. Medido después: el texto de la abierta y el de las cerradas empiezan en el mismo punto (323/323) y sus cifras terminan igual (545/545); el nombre de una prenda conserva su ancho (76 y 86 px en el ancho más angosto de dos columnas, igual que sin bloque); dos bloques seguidos quedan a 6 px; 0 textos bajo su mínimo entre 83 medidos, en claro y en oscuro; a 375 px va de 14 a 361 sin desborde. Capturas: `…-categoria-bloque-1440.jpg`, `…-375.jpg`, `…-oscuro.png`.
- **Los espacios fuera de escala de Recibir** (5, 7, 9, 14, 18, 22 y 26 px; 36 valores en el envío) son del diseño propio de la pantalla, aprobado mirando (ADR-0781). No son de estos PR.
- **El segmento de pestañas en oscuro** dice lo elegido con su gota y su filo (`gotaContraPozo` 1,74 en el medidor de color): es la pieza del sistema (`segmento-cayla`), no de esta pantalla.

## Lo que pasó sin hallazgos

- **Estados (`/milimetro`):** 0 apagados, 0 ocupados que se pulsan, 0 errores, 0 etiquetas sueltas. Con el teclado: la fila, después «Seguir», después «Cerrar», cada uno con su anillo de 2 px en tinta a 2 px.
- **Color:** 0 textos bajo su mínimo en claro (18 medidos en la portada, 84 en el envío) y 0 en oscuro (56 y 84). Sin rojo en la vista.
- **Tipografía:** nada bajo 13 px; la portada usa 13 y 14 px; 0 columnas sin alinear.
- **Espacio:** 0 blancos bajo 24 px; con el dedo, «Seguir» mide 79×44 y «Cerrar» 80×44.
- **Movimiento:** 0 animaciones en bucle.
- **Textos:** `pnpm --filter web textos:cortados -- --puntos /recibir,/recibir/envio/<id>`: ningún texto cortado entre 672 medidos, a 360, 375, 430, 768, 1024, 1280, 1440 y 1920 px.
- **A la vista:** abre en «Por cerrar»; la hoja «Cerrar 1 envío» abre con su prenda y su responsable; las 12 categorías sin foto; el total a la altura del nombre (272 contra 271 px) y la fecha a la altura de la marca.

## Sin medir

- **Confirmar un cierre.** El banco es de otra sesión: la hoja «Cerrar 1 envío» se abrió y se canceló.
- **Safari.** Todo se midió en Chrome.
- **Animado.** Las animaciones arrancan apagadas y así se midió; no se encendieron en «Apariencia».
- **La alineación del total a 1024 px** después del arreglo (a ese ancho la cabecera toma la forma del celular, que sí se midió a 375).
- **El bloque de la categoría con `textos:cortados`:** esa prueba abre la pantalla con las categorías cerradas; los nombres dentro del bloque se midieron a mano a 1180, 1230, 1280, 1440 y 375 px.
- **El medidor de gráficos:** no hay gráficos nuevos en lo cambiado.
- **«Colaborador · Tienda Trujillo» con «…» en el menú lateral:** lo marca el medidor de textos, es del marco y no de esta pantalla.
