# ADR-0736 · Al cerrarse, la hoja le devuelve el foco a quien la abrió

- **Fecha:** 2026-12-07 · **Estado:** construido y medido en el navegador local (teclado, mouse y dedo); `<Modal>` fusionado en #2120, el
  candado en #2122. **Actualización del mismo día:** `<Cajon>` también (al final, antes de «CAYLA Dynamic»).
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
- **Fuera:** nada de `components/` ni `app/`. `<Cajon>` era la única entrada de `FALTAN` y aprendió en la actualización de abajo: la lista
  quedó vacía. `CapaDeFiltro` no cuenta: es un `Popover` de Radix, que ya devuelve el foco a su disparador.

## Medido (detalle en `docs/milimetro/auditorias/2026-12-07-modal-devuelve-el-foco.md`)

Antes, con el código de `main`: en los cuatro cierres medidos el foco quedó en `<body>`. Después: Escape y «Guardar» vuelven al botón que
abrió; dos apiladas vuelven a «Confirmar» y, al cerrarse las dos, al botón de la página; el menú vuelve al «⋯»; un paso reemplazado vuelve
al botón del paso 1; `<ModalRuta>` vuelve a su enlace; Vender sigue con su escáner. El anillo al volver es idéntico al de llegar con Tab,
en claro y en oscuro; con mouse y con dedo no hay anillo y la página no se mueve. Con animaciones, el foco llega a los 237 ms, cuando la
hoja terminó de irse.

## Actualización 2026-12-07 · el cajón también (rama `claude/cajon-devuelve-el-foco`)

- **`<Cajon>`** (15 usos en 15 archivos, contados de nuevo; antes decía 20 en 18) llama al mismo gancho que `<Modal>`:
  `useFocoDeVuelta(alCerrarEnfocar)` en su primer render, `enlazar` en el ref de su `Dialog.Content` y `alCerrar` en su
  `onCloseAutoFocus`. Suma `alCerrarEnfocar` (opcional), el mismo de `<Modal>`, para otro destino (abajo, «Un cajón que pasa de
  registro»). Sale de `FALTAN`, que queda vacía: hoy toda hoja de `components/` y `app/` devuelve el foco.
- **Sin velo** (`velo={false}`; hoy ningún cajón del repo lo usa): el cajón no se lleva el foco al abrir. Si al cerrarse el foco sigue
  afuera, no se toca; si estaba adentro, vuelve a quien lo abrió. Lo que no hace: si con el cajón abierto el foco pasa a otra fila y después
  entra al cajón, al cerrarse vuelve a la fila que lo abrió, no a la última (backlog de la rama; se mira el día que un cajón use
  `velo={false}`).
- **Una hoja abierta desde un cajón** recuerda también a quien abrió el cajón (regla 1): si el cajón se va antes o a la vez, el foco sigue
  con quien lo abrió. Antes el cajón no guardaba su cadena y el foco caía en `<body>`.
- **Un cajón que pasa de registro** (↑ ↓ sin cerrarlo; aquí se nombraron tres, Tráfico, Libro de reclamaciones y Recomendaciones, y son
  ocho: ver «Actualización 2026-12-07 (2)»): quien lo abrió es la fila del
  PRIMER registro. Tráfico ya devolvía el foco a la fila de la última prenda que se miró, con un temporizador propio de 50 ms que solo
  actuaba si el foco se había perdido; el cajón ahora lo devuelve antes (un tick después de irse) y ese temporizador ya no hacía nada.
  Medido con la tabla real de Tráfico: con ↓ ↓ ↓ desde la prenda 1, al cerrar el foco caía en la 1 (en `main`, en la 4). Arreglo:
  `<Cajon>` acepta `alCerrarEnfocar` y Tráfico le pide la fila de la última prenda que se miró (la anota al cerrar); su temporizador se
  borra. Medido después: la 4, con teclado (con anillo) y con mouse (sin anillo); sin flechas, la que abrió. Libro de reclamaciones y
  Recomendaciones no tenían nada propio: vuelven a la fila que abrió el cajón (antes, a `<body>`), no a la del registro que se miraba
  (backlog de la rama).
  DECIDÍ: `alCerrarEnfocar` en `<Cajon>`, con el contrato de `<Modal>`, y que Tráfico lo use.
  DESCARTÉ: quitarle a Tráfico su guardia («si nadie tomó el foco»), porque quedan dos mecanismos peleando por el foco con 50 ms de
  diferencia: gana el último, y una hoja que se abra en ese medio lo pierde; y atrasar la vuelta del cajón para que la pantalla llegue
  primero, porque demora toda vuelta y depende de un tiempo.
  SE ROMPE SI: una pantalla vuelve a armar su propia vuelta del foco con un temporizador que pregunta si el foco quedó en `<body>`: llega
  tarde y no hace nada. Hoy ninguna (buscado `activeElement` en `components/` y `app/`: las demás guardan quién abrió y lo pasan como
  `alCerrarEnfocar`).
- **El gancho devuelve el mismo objeto mientras la hoja vive.** Al medir se vio que, desde #2120, el `ponerHoja` de `<Modal>` cambiaba en
  cada redibujo: dependía de un objeto nuevo cada vez. No rearmaba el arrastre porque Radix envuelve el ref de la hoja en uno fijo
  (`Presence`, `useStableComposedRefs`; medido: 0 oyentes nuevos y 0 llamadas a `enlazar` en 5 redibujos).
  DECIDÍ: que el gancho devuelva el mismo objeto (`useMemo`, como `useHojaArrastre`), una vez para todas las hojas.
  DESCARTÉ: que cada hoja saque `enlazar` y `alCerrar` del objeto para sus dependencias, porque cada hoja nueva tendría que saberlo (la
  misma deuda que este ADR evita); y no hacer nada porque Radix lo tapa, porque es un detalle de Radix que una versión nueva puede cambiar,
  y el cajón rearma el vidrio que dobla cada vez que su ref corre.
  SE ROMPE SI: una pantalla pasa como `alCerrarEnfocar` un objeto creado en el render (`{ current: … }`) en vez de un `useRef`: `alCerrar`
  cambia en cada redibujo y el objeto con él. Hoy ninguna lo hace (los 81 usos pasan un ref con nombre).

Medido con el teclado, antes y después (detalle en `docs/milimetro/auditorias/2026-12-07-cajon-devuelve-el-foco.md`): con velo, Escape
llevaba el foco a `<body>` y ahora vuelve a quien abrió; sin velo, con el foco afuera, no se toca (antes y después); sin velo con el foco
adentro, de `<body>` a quien abrió; una hoja abierta desde el cajón vuelve a su botón y, cuando el cajón se cierra después o a la vez, a
quien abrió el cajón (antes, `<body>`). Con mouse y con dedo, sin anillo y sin mover la página; con «atrás» del teléfono, igual. Con
animaciones, el foco llega a los 251 ms (la salida del cajón dura 240 ms). En Tráfico, después de pasar de prenda, a la última que se
miró (arriba).

## Actualización 2026-12-07 (2) · el cajón vuelve a la fila que se miraba (rama `claude/cajon-vuelve-a-la-fila-mirada`)

- **Son ocho los cajones que pasan de registro, no tres.** Los encontró el vigía (abajo), no una búsqueda a mano: Tráfico, Libro de
  reclamaciones, Recomendaciones, Movimientos, Gastos, Por pagar, Proveedores y Recepciones. La actualización anterior nombró tres.
- **Libro de reclamaciones y Recomendaciones piden la fila del registro que se miraba**, como Tráfico: la pantalla anota la fila en su
  `cerrar` (cuando el registro abierto todavía es el último que se miró; la busca por su id, `data-hoja` y `data-recomendacion`), la
  vacía en su `abrir` y se la pasa a su cajón, que la pasa a `<Cajon>` como `alCerrarEnfocar`. Medido con el teclado, antes y después:
  desde la 1, ↓ ↓ ↓ y Escape, el foco iba a la 1 y ahora a la 4; desde la última de la página, ↓ (pasa a la página 2) y Escape, iba a
  `<body>` (la fila que abrió ya no está) y ahora a la que se miraba, en la página 2. Con mouse, sin anillo; a 375 px con dedo y con
  «atrás», igual, sin anillo y a la vista. Detalle en `docs/milimetro/auditorias/2026-12-07-cajon-vuelve-a-la-fila-mirada.md`.
- **El vigía, dos partes nuevas en `lib/hojas-foco-de-vuelta.test.ts`**, que leen el código con el lector de TypeScript (como
  `lib/sin-punto-medio.test.ts`): (a) todo elemento que recibe `navegacion=` u `onNavegar=` recibe también `alCerrarEnfocar=`; las cinco
  pantallas que todavía no lo piden están en `SIN_VUELTA_A_LA_FILA` (con su cajón: nueve archivos), una lista que solo baja; (b) ningún
  `setTimeout`, `requestAnimationFrame` ni `queueMicrotask` cuya función pregunte por `activeElement` y `document.body` y enfoque algo:
  convierte en prueba el «SE ROMPE SI» de la actualización anterior, con el código viejo de Tráfico como caso que tiene que reconocer.
  DECIDÍ: que cada pantalla anote su fila y la pida (lo que ya hace Tráfico), y un vigía que lee el código, con su lista de deuda.
  DESCARTÉ: que `<Cajon>` busque solo la fila marcada (`aria-current`) en la lista de atrás, porque ata el cajón a cómo cada lista marca
  su fila y, en una que no la marque, falla callado; y que `alCerrarEnfocar` sea obligatorio dentro de `navegacion`, porque obliga a las
  ocho hoy (o a un `null` que no dice nada) y cambia las props que se fusionaron hoy.
  SE ROMPE SI: (1) una pantalla le pasa la navegación a su cajón con `{...props}` o con otro nombre: el vigía solo ve los atributos
  `navegacion` y `onNavegar` escritos en el elemento; (2) la pantalla anota otra fila: el vigía mira que la pida, no cuál pide (se mide
  con el teclado); (3) un temporizador llama a una función con nombre que hace la vuelta: el vigía solo lee la función escrita en la llamada.
- **Un matiz medido en Recomendaciones:** su fila tiene adentro un botón con el nombre que también abre. Abierto con ese botón y cerrado
  sin pasar de registro, el foco ahora queda en la fila (antes, en el botón): el mismo registro, una parada de Tab antes. Que gane quien
  abrió cuando vive dentro de lo pedido cambiaría el contrato de `alCerrarEnfocar` para todas las hojas que lo usan: queda en el backlog
  de la rama, para que Felipe lo decida.

## CAYLA Dynamic

`components/ui/` es de las dos apps (ADR-0516): **queda como tarea allá**. Lo que cambia en cómo funciona `<Modal>`: al cerrarse devuelve el
foco a quien la abrió si el foco se perdió, sin cambiar sus props; `alCerrarEnfocar` sigue igual. Archivos nuevos:
`components/ui/useFocoDeVuelta.ts` y `lib/hojas-foco-de-vuelta.ts` (con su prueba, que trae el candado: allá, `FALTAN` lleva las piezas
de Dynamic que arman su propio `Dialog.Content`). Cambian `MenuAcciones` (foco al «⋯» antes de la acción) y `ComboBuscable` (no abre su
lista con el foco que vuelve). **Con la actualización** cambian también `<Cajon>` (devuelve el foco con el mismo gancho y suma
`alCerrarEnfocar`, opcional, como `<Modal>`; si Dynamic tiene su cajón, sale de su `FALTAN`) y `useFocoDeVuelta` (devuelve el mismo
objeto mientras la hoja vive). Ojo allá: una pantalla que devuelva el foco con su propio temporizador después de cerrar una hoja («si
el foco quedó en `<body>`…») deja de funcionar, porque la hoja llega antes; se pasa a `alCerrarEnfocar`, como Tráfico aquí. **La
actualización (2)** no toca `components/ui/`: nada que llevar. Si allá un cajón pasa de registro, las dos partes nuevas del vigía sirven
igual.
