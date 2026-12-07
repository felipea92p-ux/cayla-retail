# ADR-0736 · Al cerrarse, la hoja le devuelve el foco a quien la abrió

- **Fecha:** 2026-12-07 · **Estado:** construido y medido en el navegador local (teclado, mouse y dedo); espera la revisión de Felipe en el PR.
- **Pedido:** actividad 3d de ADR-0734 (rama `claude/business-units-empresa-40d327`, sin fusionar todavía): «que `<Modal>` devuelva el foco
  a quien lo abrió al cerrarse, sin que cada pantalla lo pida».
- **Toca:** ADR-0136 (la regla de modales), ADR-0351 (el anillo del foco), ADR-0528 (la pila de «atrás»), ADR-0209/ADR-0211 (el combo).
  `components/ui/` lo mira también CAYLA Dynamic: queda como tarea allá (al final).

## El problema

`<Modal>` es controlado: lo abre una fila, un menú, un atajo o una URL, y no tiene un botón disparador propio. Al cerrarse, Radix intenta
devolverle el foco a su disparador, que no existe, y el foco cae en `<body>`. Quien trabaja con el teclado pierde su lugar cada vez que
cierra una hoja: el siguiente Tab arranca desde el principio de la página (WCAG 2.4.3, orden del foco). En una tienda, eso es la asesora
que registra una prenda, cierra la hoja y tiene que volver a llegar con el Tab hasta el escáner.

Solo lo resolvían las pantallas que pasaban `alCerrarEnfocar`, cada una a mano. Medido en el árbol del 2026-12-07: de **448** usos de
`<Modal>` en 336 archivos (más 6 de `<ModalRuta>`), solo pedían destino **81** (63 archivos). Unas **367 hojas** dejaban el foco en
`<body>`, y cada hoja nueva nacía igual.

## Lo que se decide

DECIDÍ: que `<Modal>` lo resuelva sola, con una regla en cuatro partes. **(1)** Al abrir, en el primer render de la hoja (antes de que Radix
lleve el foco adentro), recuerda quién tenía el foco; si ese elemento vive dentro de otra hoja, recuerda también la cadena que recordó esa.
**(2)** Al cerrar, devuelve el foco **solo si se perdió** (quedó en `<body>`); si otra hoja ya lo tiene (una que reemplazó a esta, como
«Venta registrada» tras el ticket) o la pantalla enfocó algo a propósito, no lo toca. Si quien abrió ya no está (vivía en una hoja que se
cerró primero), prueba con quien abrió esa. **(3)** `alCerrarEnfocar` sigue mandando con su regla de siempre, y quien abrió queda de
respaldo. **(4)** La vuelta es silenciosa: no mueve la página (como el `<dialog>` del navegador) y lo que se abre al recibir el foco
pregunta `esFocoQueVuelve()` y no se abre (el combo no despliega su lista: la persona no entró, volvió).

DESCARTÉ: (1) **que cada pantalla pase `alCerrarEnfocar`:** son 367 hojas por tocar, y la siguiente que se escriba lo olvida otra vez: una
deuda que crece sola. (2) **darle a `<Modal>` un `Dialog.Trigger` de Radix:** la hoja no tiene un disparador único (una fila, un menú, una
URL); habría que cambiar los 448 usos. (3) **recordar a quien abrió después, en un efecto (`useEffect`) o en `onOpenAutoFocus`:** depende
del orden en que Radix monta su portal, y un campo con `autoFocus` se lleva el foco al montarse (entonces Radix ni siquiera llama a
`onOpenAutoFocus`); en un reemplazo en el mismo instante, la hoja de antes ya se fue con su cadena. El primer render es el único momento
en que el foco está seguro en quien abrió. (4) **devolverlo siempre:** le quitaría el foco a «Venta registrada» (que lo toma al reemplazar al ticket) y a la
pantalla que enfoca algo a propósito al cerrar. (5) **cambiar a `<dialog>` del navegador:** lo haría solo, pero obliga a rehacer el velo,
los gestos del celular y la pila de «atrás» de todas las hojas. (6) **devolverlo solo después del teclado:** el navegador ya pinta el
anillo solo tras el teclado (`:focus-visible`, ADR-0351); adivinar el modo sería más código para lo mismo, y el `<dialog>` nativo
tampoco lo hace.

SE ROMPE SI: (a) la hoja se abre desde algo que desaparece al abrirla y no vivía en otra hoja (una fila que se borra, un botón que pasa a
«Guardando…»): no hay a quién volver y el foco queda en `<body>`, como antes; para eso sigue `alCerrarEnfocar`. (b) en Safari con mouse
o dedo: un clic no enfoca un botón, así que no hay a quién volver (como antes); con teclado sí. (c) una pieza nueva que abre algo al
recibir el foco no pregunta `esFocoQueVuelve()`: se abriría sola al volver (hoy solo lo hace `ComboBuscable`, y ya pregunta). (d) en
Android, volverle el foco a un campo de texto (el combo que crea) puede subir el teclado en pantalla; no se pudo medir aquí.

## Cómo queda

- **`lib/hojas-foco-de-vuelta.ts`** (puro, con su prueba de 15 casos): `cadenaAlAbrir` y `aQuienDevolverElFoco`, que devuelve los
  destinos en orden y de qué tipo es cada uno (`"pedido"` o `"vuelta"`). Contrato en su cabecera: promete la lista sin repetidos y solo
  con elementos que siguen en el documento; no promete que el foco llegue (lo dice el navegador al probar).
- **`components/ui/useFocoDeVuelta.ts`** (la cáscara del navegador): `enlazar` va en el ref del `Dialog.Content` (guarda la cadena de cada
  hoja abierta en un `WeakMap`), `alCerrar` en su `onCloseAutoFocus` (Radix lo llama un tick después de desmontar la hoja), y
  `esFocoQueVuelve()` responde `true` solo mientras dura el `focus()` de una vuelta. Prueba cada destino en orden: uno deshabilitado,
  oculto o inerte no toma el foco y pasa al siguiente. Si la hoja sigue en el documento no es un cierre (React en modo estricto ensaya
  desmontar al abrir) y nadie se mueve.
- **`<Modal>`** la llama; su API no cambia. **`MenuAcciones`** devuelve el foco al «⋯» antes de correr la acción (el «menú de acciones» de
  WAI-ARIA): la opción desaparece con el menú, y la hoja que abre la acción recuerda el botón. **`ComboBuscable`** pregunta
  `esFocoQueVuelve()` en su `onFocus`.
- **El candado** (la segunda mitad de `lib/hojas-foco-de-vuelta.test.ts`, sumado con el OK de Felipe): toda pieza de `components/` o
  `app/` que arme su propio `Dialog.Content` llama a `useFocoDeVuelta`, con su `enlazar` en el ref y su `alCerrar` en el
  `onCloseAutoFocus`; si no, el CI sale rojo y dice qué le falta. La deuda de hoy va en `FALTAN`, que solo baja: cuando una pieza aprende,
  la prueba exige sacarla. Se comprobó que atrapa una hoja sin el gancho, un `onCloseAutoFocus` que no es el suyo (un conteo simple lo
  dejaba pasar) y una entrada vieja en `FALTAN`. No ve una hoja que importe el `Dialog` con otro nombre, igual que los candados de Escape y
  de «atrás».
- **Fuera, por ahora:** `<Cajon>` (20 usos en 18 archivos) arma su propio `Dialog.Content` y todavía deja el foco en `<body>`: es la única
  entrada de `FALTAN`. Backlog de la rama. `CapaDeFiltro` no cuenta: es un `Popover` de Radix, que ya devuelve el foco a su disparador.

## Medido (detalle en `docs/milimetro/auditorias/2026-12-07-modal-devuelve-el-foco.md`)

Antes, con el código de `main`: en los cuatro cierres medidos el foco quedó en `<body>`. Después: Escape y «Guardar» vuelven al botón que
abrió; dos apiladas vuelven a «Confirmar» y, al cerrarse las dos, al botón de la página; el menú vuelve al «⋯»; un paso reemplazado vuelve
al botón del paso 1; `<ModalRuta>` vuelve a su enlace; Vender sigue con su escáner. El anillo al volver es idéntico al de llegar con Tab,
en claro y en oscuro; con mouse y con dedo no hay anillo y la página no se mueve. Con animaciones, el foco llega a los 237 ms, cuando la
hoja terminó de irse.

## CAYLA Dynamic

`components/ui/` es de las dos apps (ADR-0516): **queda como tarea allá**. Lo que cambia en cómo funciona `<Modal>`: al cerrarse devuelve el
foco a quien la abrió si el foco se perdió, sin cambiar sus props; `alCerrarEnfocar` sigue igual. Archivos nuevos:
`components/ui/useFocoDeVuelta.ts` y `lib/hojas-foco-de-vuelta.ts` (con su prueba, que trae el candado: allá, `FALTAN` lleva las piezas
de Dynamic que arman su propio `Dialog.Content`). Cambian `MenuAcciones` (foco al «⋯» antes de la acción) y `ComboBuscable` (no abre su
lista con el foco que vuelve).
