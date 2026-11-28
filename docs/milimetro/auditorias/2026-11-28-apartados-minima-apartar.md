# Auditoría al milímetro — Apartar en la «Mínima» (las prendas, el cliente y el adelanto) · 2026-11-28 · `claude/apartados-minima-apartar`

Medido en local con la página de prueba de la maqueta (datos inventados, una base de mentira: ni producción, ni una sesión, ni la base
compartida), con los medidores de `/milimetro` (y su foco con Tab real), `/espacio`, `/tipografia`, `/color` y `/textos`, sobre los cuatro
estados de Apartar que cambian en ADR-0720 (actividades 5 a 7): el ticket con dos prendas, el paso del cliente («buscar primero»), el
adelanto con las condiciones abiertas y todo listo, plegado. Anchos y temas: 1440 × 900 en claro y en oscuro; 1024 × 768; 375 × 812 con
el dedo. No hay gráficos en estas vistas.

Resumen: **3 leves arregladas · 0 graves ni medias abiertas** · lo heredado de piezas compartidas, abajo.

## Leves (arregladas)

- **Los pasos que vienen, plegados** («2 Adelanto», «3 Si no viene a recoger»), iban al 60 % y daban 4,43:1 contra el panel (`/color` pide
  4,5): ahora al 70 %, pasan en claro y en oscuro (`ApartarVista.tsx`).
- **El paso hecho** (el visto bueno, el nombre y su «Editar») separaba con 10 px, fuera de la escala de 4: 12 px.
- **«Se lo leí» con el dedo:** la casilla mide 24 px; la fila entera ahora mide 44 en una pantalla táctil (`/espacio`, ADR-0611 mejora 5).

## Foco

Se tocaron todos los controles de los cuatro estados con Tab: todos toman el foco y ninguno queda tapado. Dos sin anillo, heredados (abajo).

## Decidido a propósito

- **El panel del cobro queda quieto** en el escritorio (`useTopeDelCobro`, el mismo de Cobrar y entregar): a 1024 × 768 «Confirmar y
  cobrar» y el responsable se ven sin bajar; lo de en medio corre por dentro.
- **Entre 1024 y 1279 px** los cinco medios del adelanto van en tres columnas («Efectivo» se cortaba en cinco) y el botón va sin su ícono
  para no partirse en dos renglones.

## Heredado, no tocado (piezas compartidas o del módulo)

- **El dinero de Apartados se escribe con `money()`** («S/219.80»): `/textos` pide `soles` (ADR-0413). Es todo el módulo desde antes.
- **La pieza del cobro de Vender** (`.hoja-cobro-paso`, los medios y los billetes): rellenos de 13 y 10,6 px y medios pasos de 6 y 10 px;
  los campos «Otro monto de adelanto» y «Efectivo recibido» no llevan borde de control ni anillo de foco (su caja es el billete o la raya).
- **La foto sin foto** (`MosaicoPrenda`): la categoría escrita sobre el color de la prenda da 2,37:1 a 11 px sobre el camel (es dato).
- **`<Volver>`** con el dedo: 42 × 42 px. **`<Casilla>`** con el dedo: 24 px (la fila de «Se lo leí» sí mide 44).
- **`<Pestanas>`:** la elegida se distingue solo por el color de su gota (1,24:1), ya anotado en la auditoría de Pendientes.

## Sin medir

- `pnpm --filter web tema:auditar` y `guias:recorrer`: necesitan la base local con sesión.
- `/movimiento` grabando una acción (plegar un paso al seguir).

Capturas a 375 px: `capturas/2026-11-28-apartados-minima-apartar/`.
