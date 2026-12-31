# Auditoría al milímetro — /recibir/envio/[id] ▸ «Prenda nueva», la fila «Marca nueva» de la lista de marcas · 2026-12-30 · claude/practical-vaughan-0ca105 sobre cdc769c56

Medido: 1440×900 claro · 375×812 claro (con dedo) · 1440 oscuro · quieto (las animaciones arrancan apagadas)     Servidor: http://recibir81.localhost:3081 contra el banco `cayla-recibir81` (envío sin aviso ENV-001349; no se guardó nada en esta pasada)

Resumen: 0 graves · 0 medias · 0 leves · 2 decididos a propósito

Alcance: lo que cambia el commit `cdc769c56`: la fila de crear de `CampoDeLista` deja de ir dentro de lo que se desplaza y queda fija al pie (`.rf-pie-crea`), con «Marca nueva» sin haber escrito nada; en la hoja «Marca nueva», «+ Agregar proveedor» va primero en la lista de proveedores y, en un envío con guía, el campo vuelve a decir a dónde va lo de otro proveedor. No hay pieza nueva: la fila es `CrearDeLaLista` (`rf-op rf-crea`), la que ya existía.

## Graves

Ninguno.

## Medias

Ninguna.

## Leves

Ninguna.

## Lo medido

| Sección | Qué | Medido | Regla |
|---|---|---|---|
| Espacio, 1440 | fila «Marca nueva» en el panel colgado | 276 × 40 px; ningún blanco bajo 24 px | WCAG 2.5.8 (24 px con mouse) |
| Espacio, 375 con dedo | fila «Marca nueva» en la hoja | 313 × 48 px; 0 blancos bajo 44 px; pie de 746 a 811 en una vista de 812; la última marca visible termina en 703, sin asomar por debajo | 44 px con el dedo (ADR-0516) |
| Espacio | relleno y huecos de la hoja | 0 valores fuera de la escala de 4 px; 0 radios invertidos | `/espacio` |
| Tipografía | letra de la fila | 16 px, peso 600; nada bajo 13 px | ADR-0691 |
| Color, claro | texto de la fila y de las marcas | 0 textos bajo 4.5:1 (9 medidos en vista) | WCAG 1.4.3 |
| Color, oscuro | «Marca nueva» y su «+» sobre el panel | 13.63:1 (calculado a mano: letra 245/240/232 sobre 39/36/31) | WCAG 1.4.3 |
| Foco | fila alcanzada con Tab | anillo sólido de 3 px en tinta, entero dentro del panel | WCAG 2.4.7 |
| Texto | «Marca nueva», «Crear «…»» | no se corta a 375 px (`scrollWidth` = `clientWidth`) | ADR-0781 «Ningún texto se corta» |
| Estados | apagados, elegidos, errores, bucles | 0 en el panel y en la hoja | `/milimetro` |
| Movimiento | nada nuevo: la fila no se anima | no aplica | ADR-0136 |

## Decidido a propósito

- El texto bajo el proveedor en un envío con guía, «¿Llegó de otro proveedor? Recíbelo aparte con «Sin aviso».», tiene 9 palabras (una más que «Poco texto a la vista»): es el texto literal de ADR-0635 y se repone tal cual.
- Los nombres de marca en mayúsculas («AELO», «CHEN») que marca el medidor de textos son datos del catálogo, no texto del sistema.

## Falsos avisos del medidor, revisados

- `/color` en oscuro dio 1.1:1 en los nueve textos, incluidas las marcas que ya existían: midió con el tema recién cambiado a mano. La captura se lee bien y el cálculo a mano da 13.63:1.
- `/color` dice «sin outline» del buscador de la lista: es el campo de antes (lleva halo), no lo toca este cambio.

## Sin medir

- Safari/WebKit y un iPhone real.
- El oscuro a 375 px y la hoja «Marca nueva» completa (ahí solo cambia el orden de una fila y un texto; se vio en capturas al construirla).
- `pnpm --filter web tema:auditar` entero (llena el disco, ver memoria del equipo): el color se midió en la pieza.
- La insignia «N» de Next tapa el «+» de la fila a 375 px: solo existe en desarrollo.
