# Auditoría al milímetro — La ficha de la prenda en el celular (`/inventario`) · 2026-12-23 · `claude/festive-noyce-c25ec8`

Medido: la ficha a pantalla completa y «Todas las tallas», a 375 × 812 con el dedo, con los medidores del set (estados con foco, espacio, tipografía,
color, textos y movimiento), `tema:auditar` con sus cinco escenarios y `guias:recorrer`. Servidor de la rama contra la base local, cuenta Líder en Tienda
Lima; a ojo, también Taller y Trujillo. Anchos: 320, 360, 375, 390 y 430 px; la computadora, a 1440.

Resumen: **0 graves · 0 medias · 2 leves**.

## Lo que se midió

| Medidor | Resultado (Medido) |
|---|---|
| lo de arriba, quieto | 6 combinaciones de color y talla: tallas a 275,7 px y stock a 382,7 px en todas; el pie, siempre en 812 |
| anchos | de 320 a 430 px, ni la ficha ni la hoja se salen de su ancho |
| espacio | 0 valores fuera de escala, 0 esquinas invertidas; el bloque usa los 343 px útiles |
| tacto | ficha, tallas, acciones, otras sedes y menú «⋯»: todo se toca en 44 px o más |
| tipografía | cinco tamaños en la ficha y seis en la hoja; nada bajo 13 px; cifras de ancho fijo |
| color | 0 textos bajo el mínimo, en claro y en oscuro; 0 hallazgos solo en oscuro en los cinco escenarios |
| foco | 15 controles de la ficha: ninguno sin anillo, uno flojo |
| guía | 23 pasos a 375 px y 36 a 1440, en verde |

## Lo que se arregló en el camino

- **«Falta» en oscuro daba 2,9:1**: ámbar translúcido sobre la gota clara. Su mitad de la celda pasó a una mezcla opaca con el papel del tema.
- **«Acciones de stock» se salía de la pantalla** al pasar a una talla más corta con la ficha bajada: el pie es fijo y la reserva de `<PaginaEstable>` lo bajaba
  57 px. Ahora la compensa, con su prueba.
- La «g» de «Beige» salía cortada, y la insignia de las dañadas tapaba el nombre de su talla.

## Leves

1. **El anillo de foco de la talla puesta** casi no se separa de su relleno oscuro (1:1). Viene de la píldora compartida; ya estaba anotado.
2. **El punto de color** da menos de 3:1 contra la tarjeta cuando la prenda es de un color parecido a ella. Es el color de la prenda; su nombre va escrito encima.

## Sin medir

- El foco dentro de «Todas las tallas»: el medidor no encontró controles en la segunda hoja.
- Un teléfono de verdad (Safari de iPhone): todo es emulado.
- Una prenda agotada del todo y un modelo de más de cuatro tallas: la base local no los tiene; las dos filas se vieron simuladas a 320 px.
