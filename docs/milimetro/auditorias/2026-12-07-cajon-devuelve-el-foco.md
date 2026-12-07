# Auditoría al milímetro — `<Cajon>`: a dónde vuelve el foco al cerrar un cajón (ADR-0736, actualización) · 2026-12-07 · `claude/cajon-devuelve-el-foco` (sobre `e3390f076`)

Medido: 1440×900 claro, quieto y vivo, con teclado y con mouse · 1440 oscuro, con teclado · 375×812 claro con dedo (`pointer: coarse`) ·
la tabla real de Tráfico (`PrendasTrafico`, seis prendas inventadas), 1440 claro, con teclado y con mouse, sobre `30fe992ea`, y 375×812
con dedo y con «atrás», sobre `26dc3c04a`.
Resumen: **0 graves · 0 medias · 0 leves** · 3 decididos a propósito · 2 hallazgos de paso, corregidos en este PR (el ref de `<Modal>` y la vuelta de Tráfico).

Lo nuevo es un comportamiento, no un dibujo: al cerrarse, `<Cajon>` le devuelve el foco a quien lo abrió, con el mismo gancho que
`<Modal>` (`components/ui/useFocoDeVuelta.ts`; la decisión, pura, en `lib/hojas-foco-de-vuelta.ts`). No cambió ningún `.css` ni la cara del
cajón. Se auditó el cajón abierto (`[role=dialog]`) y, para el foco que vuelve, siete casos.

Cómo se midió: una página de prueba bajo `/login/zz-foco` (no se subió) dibujó las piezas reales, sin base: `<Cajon>` con velo y sin velo
(`velo={false}`, que hoy ningún cajón del repo usa) y un `<Modal>` abierto desde el pie del cajón. El «antes» se midió con el código de
`main` (`Cajon.tsx` sin tocar), el «después» con esta rama, con las mismas teclas reales (Enter para abrir, Tab, Escape). Los medidores de
`/milimetro`, `/espacio`, `/tipografia`, `/color`, `/movimiento` y `/textos` corrieron enteros y sin cambios, servidos un momento desde
una carpeta de la página de prueba.

## El foco al cerrar: antes y después

| Caso (con teclado salvo que diga otra cosa) | Antes (`main`) | Después |
|---|---|---|
| Cajón con velo: Escape | `<body>`; el siguiente Tab arranca desde arriba de la página | «Abrir cajón con velo», con anillo; el siguiente Tab va al botón de al lado |
| Sin velo, Escape con el foco todavía afuera | se queda en quien lo abrió | igual: no se toca |
| Sin velo, se entra con Tab y se cierra con Escape desde adentro | `<body>` | «Abrir cajón sin velo», con anillo |
| Hoja abierta desde el cajón: Escape la cierra | el botón del cajón que la abrió (ya lo hacía `<Modal>`) | igual |
| … y después Escape cierra el cajón | `<body>` | «Abrir cajón con velo» |
| Hoja y cajón se cierran a la vez («Confirmar y cerrar todo») | `<body>` | «Abrir cajón con velo» (la cadena: quien abrió el cajón) |
| Con mouse: clic en abrir, clic en la × | sin medir | «Abrir cajón con velo», **sin anillo**, la página no se movió |
| 375 px con dedo: la × | sin medir | quien lo abrió, sin anillo, `scrollY` 0 |
| 375 px: «atrás» del teléfono | sin medir | el cajón se cierra sin salir de la pantalla y el foco vuelve a quien lo abrió, sin anillo |
| Tráfico: Enter en la prenda 1, ↓ ↓ ↓ hasta la 4, Escape | la 4 (su temporizador propio) | la 4, con anillo (`alCerrarEnfocar`). Con el cajón nuevo y Tráfico sin tocar: **la 1** (ver «Hallazgo de paso») |
| Tráfico con mouse: clic en la 3, «Prenda siguiente», la × | sin medir | la 4, sin anillo, la página no se movió |
| Tráfico sin flechas: Enter en la 2, Escape | sin medir | la 2, con anillo |
| Tráfico a 375 px con dedo: la 1, «Prenda siguiente» dos veces, «Cerrar» | sin medir | la 3, sin anillo |
| Tráfico a 375 px: la 1, «Prenda siguiente», «atrás» del teléfono | sin medir | el cajón se cierra sin salir de la pantalla y el foco va a la 2, sin anillo |

## Medido

| Medidor | 1440 claro | 375 con dedo | 1440 oscuro |
|---|---|---|---|
| `/milimetro` (estados, raíz el cajón) | 0 apagados, 0 errores, 0 sin etiqueta, 0 bucles; con foco por teclado: 5 medidos, 0 sin anillo, 0 flojos, 0 tapados | 0 apagados, 0 errores, 0 bucles | igual que en claro (5 medidos, 0 sin anillo) |
| El anillo del foco que vuelve | `solid 2px rgb(26, 26, 24)`, separación 2 px: **idéntico** al de llegar con Tab | — | `solid 2px rgb(245, 240, 232)`, separación 2 px; contraste 12,72:1 |
| `/espacio` | 0 blancos bajo 24 px, 0 fuera de escala, 0 radios invertidos | 0 blancos bajo 44 px con dedo | — |
| `/tipografia` | 0 lectura bajo 14 px, 0 interlineado corto, 0 líneas de más de 80 | igual | — |
| `/color` | 6 textos, 0 fallan, 0 avisos APCA (4 «tapados»: los botones de la página, bajo el velo) | — | 6 textos, 0 fallan, 0 sin concluir (una primera pasada a 400 ms del cambio de tema dio 4 sin concluir; repetida con el tema asentado, 0) |
| `/movimiento` | vivo: al abrir, 3 animaciones (velo 160 ms, asentar 320 ms, entrada 380 ms), 0 bucles. El foco llega **251 ms** después del Escape, cuando el cajón terminó de irse (su salida dura 240 ms): no hay anillo a medio camino. Quieto: llega a los 63 ms | — | — |
| `/textos` | sin fallas | — | — |

## Graves

Ninguno.

## Medias

Ninguna.

## Leves

Ninguna. (`/milimetro` lista dos `:hover` para revisar, `.barra-t:hover` y `.parecidas-punto:hover::after`: son reglas globales de la
página, no del cajón, y las vigila `lib/hover-con-mouse.test.ts`, en verde.)

## Decidido a propósito

- **Sin velo, el foco que sigue afuera no se toca.** Un cajón sin velo no se lleva el foco al abrir (la lista de atrás sigue en uso); si al
  cerrarse el foco sigue en la pantalla, es de la pantalla. ADR-0736, regla 2.
- **La vuelta no mueve la página** (`preventScroll`) y **el anillo sale solo tras el teclado** (`:focus-visible`, ADR-0351): medido con
  mouse y con dedo, sin anillo; con teclado, el de siempre.
- **Abrir con un `click()` de programa no deja a quién volver.** Un `click()` desde JavaScript no le da el foco al botón: si el foco estaba
  en `<body>` al abrir, al cerrar se queda ahí (medido). Es el mismo caso que Safari con mouse; ADR-0736, «Se rompe si» (b).

## Hallazgo de paso (corregido en este PR)

- **El ref de la hoja de `<Modal>` cambiaba en cada redibujo** desde #2120: `useFocoDeVuelta` devolvía un objeto nuevo cada vez y
  `<Modal>` lo tiene en las dependencias de su `ponerHoja`. Medido en las fibras de React: el `ponerHoja` de dos redibujos seguidos era
  distinto. **No llegaba a la persona:** Radix envuelve el ref de la hoja en uno fijo (`Presence`, `useStableComposedRefs`), y se midió
  que el arrastre no se rearmaba (0 oyentes nuevos y 0 llamadas a `enlazar` en 5 redibujos). Arreglo: el gancho devuelve el mismo objeto
  mientras la hoja vive (`useMemo`, como `useHojaArrastre`); medido después, el `ponerHoja` de `<Modal>` y el de `<Cajon>` son los mismos
  entre redibujos.
- **Tráfico volvía a la primera prenda, no a la última que se miró** (lo traía este mismo cambio; se vio antes de abrir el PR). Su cajón
  pasa de prenda con ↑ ↓, y un temporizador propio de 50 ms devolvía el foco a la fila de la última, solo si el foco se había perdido.
  `<Cajon>` ahora lo devuelve antes (un tick después de irse) a quien lo abrió, y el temporizador ya no hacía nada. Medido: con ↓ ↓ ↓
  desde la 1, el foco caía en la 1 (en `main`, en la 4). Habría sido **media**: rompía algo que la pantalla ya hacía bien. Arreglo:
  `<Cajon>` acepta `alCerrarEnfocar`, como `<Modal>`, y Tráfico le pide la fila de la última prenda que se miró; su temporizador se
  borró. Medido después: la 4.

## Sin medir

- **Safari/WebKit**, con teclado y con mouse (un clic no enfoca un botón: no hay a quién volver, como antes).
- **Bajar el cajón con el dedo:** el panel del navegador manda clics de mouse, no gestos. Usa el mismo camino que la × (`setCerrando`).
- **Un aparato Android real** (el teclado en pantalla al volver a un campo de texto).
- **Libro de reclamaciones y Recomendaciones** (también pasan de registro con ↑ ↓): sin medir en su pantalla. Por el código, al cerrar
  vuelven a la fila que abrió el cajón, no a la del registro que se miraba (antes, a `<body>`). Backlog de la rama.
