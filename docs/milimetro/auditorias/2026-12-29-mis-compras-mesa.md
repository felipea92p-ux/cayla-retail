# Auditoría al milímetro — Mis compras: la portada, la mesa y sus hojas · 2026-12-29 · rama `claude/admiring-stonebraker-f60607`

Medido: `/compras/mi-plata` (sus tres pestañas y las hojas «Mandar a las tiendas», «Me dieron plata», «Otro gasto» y «Cerrar mi ronda») y `/compras/mi-plata/bolsa` (anotar, ver, corregir), en `next dev` con banco propio, Chromium a 1440 claro y oscuro y a 375 claro; mirado también a 768 y 1920.
Resumen: 0 graves · 3 medias arregladas · 2 leves abiertas · 5 decididos a propósito.

| Qué | 1440 claro | 1440 oscuro | 375 claro |
|---|---|---|---|
| Texto con poco contraste | 0 | 0 | 0 |
| Blancos chicos (24 px con mouse, 44 con dedo) | 0 | no aplica | 0 |
| Cifras sin columna, montos que se parten | 0 | no aplica | 0 |
| Campos sin etiqueta | 0 | 0 | 0 |
| Desborde a lo ancho | 0 | 0 | 0 |

- **Movimiento:** portada quieta a los 260 ms y mesa a los 477 ms; con «menos movimiento», 0 animaciones. Tiempos sueltos: 0.
- **Claro contra oscuro** (`tema:auditar`, 2 rutas y 10 escenarios a 1440 y a 375): 0 hallazgos reales solo en oscuro. El único que marcó, el selector
  de tienda detrás del detalle de un gasto a 375 px, está tapado y desenfocado por la hoja.

## Se arregló

| Peso | Dónde | Antes | Ahora |
|---|---|---|---|
| Media | Las cifras de la portada a 375 px | 12 px entre rótulo y barra, 10 afuera: el grupo se leía partido | 10 y 10 |
| Media | La mesa a 375 px, entre la foto y los campos | 16 px afuera contra 20 adentro | 20 y 20 |
| Media | «Por mandar» en la mesa | Kantu decía 20 y la portada contaba 44 de 94: 20 prendas no salían en ningún lado | «20 de 40» |

## Después, el 2026-12-30: los tres cambios de claridad

Medido a 1440, 1024 y 375 px: sin el círculo, las cantidades de «Por mandar» terminan en la misma línea que la de su título; «Usar el 0416» mide 32 px de alto con
mouse y 44 con dedo, y deja 65 px o más hasta el rótulo «Sticker»; la nota de la plata ocupa tres líneas a 1440 (la placa no crece) y cuatro a 375.

## Decidido a propósito

- **Seis tamaños de letra o siete** a la vista: todos de la escala, más la cifra grande de la maqueta que Felipe aprobó.
- **Los espacios de 14, 18, 22 y 26 px** son los de la maqueta aprobada y los de Recibir en tres toques (ADR-0781).
- **El segmento elegido se distingue por la gota y no por otra marca:** es la pieza `<SegmentoDeslizante>`, igual en todo el ERP.
- **El campo de la foto sin borde propio:** es el `input` escondido; lo que se ve y recibe el foco es la tarjeta.
- **El menos de los fardos, apagado en 1:** no hay menos de un fardo; se entiende sin decirlo.

## Leves, abiertas

- Con teclado, el foco de cada fila de la portada se dibuja en toda la fila y no en el nombre: el medidor lo lee como «sin anillo». Se ve bien.
- «BHKM» sale como «mayúsculas a mano»: es el nombre de la marca.

## Sin medir

- Safari y un iPhone de verdad: en este equipo no está instalado el motor de prueba de Safari. Es lo primero que conviene mirar en el PR.
- El vidrio de las hojas con muchas filas detrás en el equipo de una sede.
