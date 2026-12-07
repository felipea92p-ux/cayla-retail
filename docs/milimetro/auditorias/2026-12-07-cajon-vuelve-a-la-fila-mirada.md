# Auditoría al milímetro — Libro de reclamaciones y Recomendaciones: el cajón vuelve a la fila que se miraba (ADR-0736, actualización (2)) · 2026-12-07 · `claude/cajon-vuelve-a-la-fila-mirada` (sobre `1c9670a9b`)

Medido: con teclado, antes y después, al ancho del panel (512 px) y, después, también a 1440×900 claro · con mouse a 512 px · 1440×900
oscuro · vivo y quieto · 375×812 claro con dedo (`pointer: coarse`) y con «atrás» · `LibroPantalla` y `RecomendacionesPantalla` reales,
con 27 registros inventados cada una (dos páginas de 25 y 2).
Resumen: **0 graves · 0 medias · 0 leves** · 1 decidido a propósito · 2 de antes, fuera de este cambio (el «Página anterior» apagado y la tecla «/» del buscador en oscuro).

Lo nuevo es un comportamiento, no un dibujo: al cerrar el cajón después de pasar de registro con ↑ ↓, el foco va a la fila del último
registro que se miró. No cambió ningún `.css`, ningún texto ni la cara de la lista o del cajón; las filas suman un atributo con su id
(`data-hoja`, `data-recomendacion`) que no se ve. Se auditó la lista (`.tabla-cayla`), que es donde ahora cae el foco.

Cómo se midió: dos páginas de prueba bajo `/login/zz-libro` y `/login/zz-recomendaciones` (no se subieron) dibujaron las pantallas reales
sin base. El «antes» se midió con el código de `main` (`1c9670a9b`), el «después» con esta rama, con las mismas teclas reales (Enter para
abrir, ↓ para pasar de registro, Escape para cerrar) y leyendo `document.activeElement` y `:focus-visible`. Los medidores de `/milimetro`
(estados, con foco) y `/color` corrieron enteros y sin cambios, servidos un momento desde una carpeta de la página de prueba.

## El foco al cerrar: antes y después

| Caso | Antes (`main`) | Después |
|---|---|---|
| Libro, con teclado: Enter en la 101, ↓ ↓ ↓ hasta la 104, Escape | la 101 (la que abrió), con anillo | **la 104**, con anillo |
| Libro: Enter en la 125 (última de la página 1), ↓ a la 126 (página 2), Escape | **`<body>`**: la 125 ya no está y el siguiente Tab arranca desde arriba | **la 126**, en la página 2, con anillo |
| Recomendaciones, con teclado: Enter en la 1, ↓ ↓ ↓ hasta la 4, Escape | la 1, con anillo | **la 4**, con anillo |
| Recomendaciones: Enter en la 25, ↓ a la 26 (página 2), Escape | **`<body>`** | **la 26**, con anillo |
| Recomendaciones, abierta con el botón del nombre (dentro de la fila), Escape sin pasar de registro | el botón del nombre | la fila de ese mismo registro, con anillo (ver «Decidido a propósito») |
| Recomendaciones con mouse (a 512 px, el ancho del panel): clic en la 2, «›» a la 3, la × | sin medir | la 3, **sin anillo**, a la vista |
| Libro a 375 px con dedo: la 101, «Hoja siguiente» tres veces, «atrás» del teléfono | sin medir | el cajón se cierra sin salir de la pantalla y el foco va a la 104, sin anillo, a la vista |

## Medido

| Medidor | 1440 claro | 1440 oscuro |
|---|---|---|
| El anillo de la fila a la que vuelve el foco | `solid 2px rgb(26, 26, 24)`, separación −2 px: **idéntico** al de llegar a la fila con Tab (Libro: la 4 con Tab, la 5 con el cajón; Recomendaciones: la 4). Va hacia adentro de la fila, así que el borde de la tarjeta (`overflow-x-auto`) no lo corta | `2px solid rgb(245, 240, 232)`, contraste 15,31:1 (pasa 1.4.11 y 2.4.13) |
| `/milimetro` estados, raíz la lista, con foco por teclado | Libro: 30 medidos, 0 sin anillo, 0 flojos, 0 tapados, 0 errores, 0 sin etiqueta, 0 bucles. Recomendaciones: 56 medidos, 0 sin anillo, 0 flojos, 0 tapados | igual: 30 y 56 medidos, 0 sin anillo, 0 flojos, 0 tapados |
| `/color`, raíz la lista | Libro: 67 textos, 0 fallan; Recomendaciones: 61, 0 fallan; anillo 15,36:1 | Libro: 67, 0 fallan; Recomendaciones: 61, 0 fallan; 1 aviso APCA en cada una (abajo, «De antes») |
| `/movimiento` | vivo: el foco llega a la fila **316 ms** después del Escape, cuando el cajón ancho terminó de irse: no hay anillo a medio camino. Quieto (el de fábrica): todos los casos de la tabla de arriba se midieron así | — |
| `/espacio`, `/tipografia`, `/textos` | sin medir: este cambio no toca medidas, letra ni textos | — |

## Graves

Ninguno.

## Medias

Ninguna.

## Leves

Ninguna.

## Decidido a propósito

- **Siempre la fila, aunque se haya abierto con el botón del nombre.** En Recomendaciones la fila tiene adentro un botón con el nombre
  que también abre. Abierto con él y cerrado sin pasar de registro, el foco queda en la fila (antes, en el botón): el mismo registro, una
  parada de Tab antes. Que gane quien abrió cuando vive dentro de lo pedido es un cambio de la regla compartida
  (`lib/hojas-foco-de-vuelta.ts`) que toca a todas las hojas con `alCerrarEnfocar`: queda en el backlog de la rama para que Felipe decida.

## De antes, fuera de este cambio

- **«Página anterior» apagado en la página 1** (`/milimetro`: «apagado sin motivo a la vista», contraste 1,8:1). Es la pieza compartida
  `PaginacionLocal`, igual en todo el ERP; WCAG 1.4.3 no le pide contraste a un control inactivo, y en la página 1 no hay anterior.
- **La tecla «/» del buscador en oscuro** (`kbd.buscador-atajo`): 6,7:1, pasa WCAG; APCA la marca para una segunda mirada (Lc −51 a
  13 px). Es de `<Buscador>`, en las dos pantallas y en todo el ERP.
