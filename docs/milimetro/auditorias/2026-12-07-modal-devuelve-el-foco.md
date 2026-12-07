# Auditoría al milímetro — `<Modal>`: a dónde vuelve el foco al cerrar una hoja (ADR-0736) · 2026-12-07 · `claude/modal-devuelve-el-foco` (sobre `f4250538a`)

Medido: 1440×900 claro, quieto y vivo, con teclado y con mouse · 1440 oscuro, con teclado · 375×812 claro con dedo (`pointer: coarse`).
Resumen: **0 graves · 0 medias abiertas (1 media corregida en este PR) · 0 leves** · 3 decididos a propósito · 1 heredada, abajo.

Lo nuevo es un comportamiento, no un dibujo: al cerrarse, `<Modal>` le devuelve el foco a quien la abrió (`components/ui/useFocoDeVuelta.ts`,
con la decisión pura en `lib/hojas-foco-de-vuelta.ts`). No cambió ningún `.css` ni la cara de ninguna pieza. Se auditó la hoja «Hoja sin
destino» y, para el foco que vuelve, siete casos más.

Cómo se midió: una página de prueba bajo `/login/zz-foco` (no se subió) dibujó las piezas reales, sin base: `<Modal>`, `<ModalRuta>`,
`MenuAcciones`, `ComboBuscable` y `useSalidaSinGuardar`. El «antes» se midió con `Modal.tsx` y `MenuAcciones.tsx` de `main` puestos de
vuelta un momento (copia de respaldo y vuelta comprobada con `shasum`). Los medidores de `/milimetro`, `/espacio`, `/tipografia`,
`/color`, `/movimiento` y `/textos` corrieron enteros y sin cambios: en vez de pegarlos a mano (~100 KB), se sirvieron un momento desde una
carpeta de la página de prueba y el navegador los evaluó tal cual. La raíz fue `[role=dialog]`, la hoja abierta.

## El foco al cerrar: antes y después

| Caso (con teclado salvo que diga otra cosa) | Antes (`main`) | Después |
|---|---|---|
| Hoja sin destino: Escape | `<body>`; el siguiente Tab arranca desde el principio de la página | «Hoja sin destino», con anillo; el siguiente Tab va al escáner |
| Hoja sin destino: Enter en «Guardar» | `<body>` | «Hoja sin destino», con anillo |
| Hoja con `alCerrarEnfocar` (Enter en «Listo», Escape) | sin medir | el escáner, como pide la pantalla |
| Dos apiladas: «Volver» en la confirmación de «Prendas con falla» | `<body>`, con «Prendas con falla» todavía abierta | «Confirmar», dentro de «Prendas con falla» |
| Dos apiladas: «Salir sin guardar» cierra las dos | `<body>` | «Prendas con falla» de la página (la cadena: quien abrió la de abajo) |
| Menú «⋯» → «Editar la fila» → Escape | `<body>` | «⋯», sin reabrir el menú |
| «Paso 1» reemplazado por «Paso 2» → «Terminar» | sin medir | «Paso 1 que se reemplaza» |
| Vender: ticket → «Venta registrada» → «Nueva venta» | sin medir | «Venta registrada» se queda con su foco; «Nueva venta» lleva al escáner |
| `<ModalRuta>` (se cierra con `router.back()`) | sin medir | el enlace que la abrió |
| Combo «+ Registrar proveedor» → «Guardar» | sin medir | la caja del combo, con la lista **cerrada** (ver Medias) |
| Con mouse: clic en «Hoja sin destino» → clic en «Guardar» | sin medir | «Hoja sin destino», **sin anillo** |
| 375 px con dedo: «Hoja sin destino» → «Guardar» | sin medir | «Hoja sin destino», sin anillo, la página no se movió (`scrollY` 0) |

## Medido

| Medidor | 1440 claro | 375 con dedo | 1440 oscuro |
|---|---|---|---|
| `/milimetro` (estados) | 0 apagados, 0 errores, 0 esperas escritas a mano, 0 bucles; con foco por teclado: 3 medidos, 0 sin anillo, 0 flojos, 0 tapados, 1 halo de campo (a ojo: se ve) | 0 apagados, 0 errores | igual que en claro |
| El anillo del foco que vuelve | `solid 2px rgb(26, 26, 24)`, separación 2 px: **idéntico** al de llegar con Tab | — | `solid 2px rgb(245, 240, 232)`, separación 2 px: idéntico al de Tab |
| `/espacio` | 0 blancos bajo 24 px, 0 fuera de escala, 0 radios invertidos | 0 blancos bajo 44 px con dedo (el campo llega por su marco) | — |
| `/tipografia` | 0 lectura bajo 14 px, 0 interlineado corto | igual | — |
| `/color` | 3 textos, 0 fallan, 0 avisos APCA | — | 3 textos, 0 fallan; 1 sin concluir (sobre vidrio: lo cubre `lib/vidrio-contraste.test.ts`) |
| `/movimiento` | vivo: 1 animación, 0 bucles, todo quieto a los 160 ms. El foco llega al botón **237 ms** después del Escape, cuando la hoja terminó de irse (`--t-hoja` = 260 ms): no hay anillo a medio camino | — | — |
| `/textos` | solo «soloPlaceholder»: el campo «Una nota» de la página de prueba (abajo) | — | — |

## Graves

Ninguno.

## Medias

1. **Corregida en este PR.** Al volverle el foco al combo que crea (`ComboBuscable` con `crear`), el combo **reabría su lista**
   (`aria-expanded` pasó a `true`): abre en cualquier foco (`components/ui/ComboBuscable.tsx`, su `onFocus`). Antes el foco caía en `<body>` y
   esto no pasaba; lo causaba este cambio. Arreglo: la vuelta es silenciosa. Mientras dura su `focus()`, `esFocoQueVuelve()`
   (`components/ui/useFocoDeVuelta.ts`) responde `true` y el combo no se abre; queda como tras elegir o tras Escape, y ↓, Enter o escribir la
   abren. Medido después: entrar con Tab sigue abriéndola; volver de «Registrar proveedor» la deja cerrada; ↓ la abre. El foco que pide la
   pantalla con `alCerrarEnfocar` llega como siempre. Va a `/milimetro` (estado de la pieza).

## Leves

Ninguna.

## Decidido a propósito

- **La vuelta no mueve la página** (`preventScroll`), como el `<dialog>` del navegador: quien abrió estaba a la vista cuando se tocó y la
  página no se movió debajo de la hoja. Lo pedido con `alCerrarEnfocar` sí se trae a la vista, como hasta hoy («la fila siguiente» puede
  quedar abajo). ADR-0736.
- **El anillo sale solo tras el teclado.** No lo decide la hoja: es la regla `:focus-visible` del navegador (ADR-0351). Medido: con teclado
  aparece, con mouse y con dedo no.
- **Una hoja que reemplaza a otra conserva su foco** («Venta registrada» tras el ticket): la que se va no se lo quita. ADR-0736.

## Heredado (no lo causa este cambio)

- **«¿Salir sin guardar?» sobre otra hoja abre con el foco en «Salir sin guardar»**, no en «Seguir editando» (que lleva `autoFocus`, en
  `components/ui/useSalidaSinGuardar.tsx`). Medido igual en `main` y en esta rama, con «Prendas con falla». La causa: el `autoFocus` corre
  mientras la trampa de foco de la hoja de abajo sigue activa, que se lo quita; después Radix enfoca lo primero de la pregunta. Un Enter
  sin mirar descarta lo anotado. Queda como tarea aparte (backlog de esta rama).

## Sin medir

- **Safari con mouse o dedo:** un clic no enfoca un botón, así que no hay a quién volver y el foco queda en `<body>` como antes. Con
  teclado, Safari sí enfoca: no se midió en WebKit.
- **El teclado en pantalla de Android** al volverle el foco a un campo de texto (el combo que crea): la emulación de 375 px no lo muestra.
- **Lector de pantalla** (VoiceOver, NVDA): qué anuncia al volver el foco.
- **`/graficos`:** no aplica, la hoja no tiene gráficos.
- **El campo «Una nota» sin etiqueta y los 2 `:hover` globales** que marcó `/milimetro` son de la página de prueba y de hojas de estilo de
  otras piezas (`.barra-t`, `.parecidas-punto`), no de la hoja: los cubre `lib/hover-con-mouse.test.ts`.
