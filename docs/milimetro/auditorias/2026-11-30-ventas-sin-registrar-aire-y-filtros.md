# Auditoría al milímetro — Ventas sin registrar: aire, bloque de confirmar y filtros (`/inventario/por-regularizar`) · 2026-11-30 · `claude/regularizar-aire-y-filtros`

Medido en local (base compartida del seed, cuenta Admin, Tienda Lima con 3 ventas sin registrar inventadas, borradas después) con los medidores
de `/milimetro`, `/espacio`, `/tipografia` y `/color` sobre la tarjeta de la mesa (`window.__milimetro.raiz = ".card-cayla"`), a 1440 × 900 en
claro y quieto, con el panel de filtros abierto y una prenda elegida; posiciones medidas también a 1880 × 940 (la pantalla de Felipe) y 375 × 812.

Resumen: **0 graves · 0 medias · 2 leves (arregladas)** · lo heredado, abajo.

## Lo que pidió Felipe y cómo quedó, medido
- **Aire:** la mesa tiene 20 px a los lados (los mismos de la barra de herramientas); «Venta N de M» a 18 px y las flechas de 40 px ya no tocan el borde; las tarjetas de prenda, 12 px de relleno y 16 de separación.
- **El bloque de confirmar a la vista:** a 1880 × 940, al elegir una prenda la columna de la venta queda entre y = 84 y y = 940 (entera), con «¿Cómo estaba?» en 565–710 y «Regularizar» en 860–940. La venta se compacta (miniatura al lado del nombre) y la columna se desplaza sola si no cabe, con el botón pegado a su pie.
- **Sin el párrafo del plazo de la cola:** el motivo va bajo «Cerrar la cola de arranque», apagada en «Más» («Primero cuadra el piso.»).
- **Filtros con la pieza del ERP:** `PanelPildoras` + `FilaPildoras` + `DesplegablePildora` (ADR-0358, «Filtro que se abre»), en la página como Productos y Existencias; la fecha y el precio también son píldoras.

## Hallazgos
| # | Severidad | Qué | Medido | Estado |
|---|---|---|---|---|
| 1 | Leve | «Se cobró S/ 49.90; esta cuesta S/ 74.90» (`.vsr-difs li`) a 13 px | 13 px | Arreglado: 14 px dentro de `.vsr-turno` |
| 2 | Leve | «Se cobró S/ 25.00 menos que el oficial» (`.vsr-bal-t b`) a 13 px | 13 px | Arreglado: 14 px dentro de `.vsr-turno` |

## Lo que salió limpio
- Color: 70 textos medidos, 0 fallan; 0 controles que fallen.
- Espacio: 0 blancos bajo 24 px que fallen AA; sin desborde a 375 px (`scrollWidth` 375).
- Estados: 0 apagados sin motivo, 0 «Cargando…» a mano, 0 bucles.

## Heredado (no se tocó)
- `.vsr-f-mes` («Este mes: … de descuento») a 13 px, en la franja de avance.
- El chip del responsable («Admin, queda a tu nombre») a 13 px: es la pieza decidida de `ComboResponsable`.
- Valores de espacio fuera de la escala de 4 dentro de piezas decididas (`.vsr-sug`, `.vsr-dif`, `barra-avance`).
