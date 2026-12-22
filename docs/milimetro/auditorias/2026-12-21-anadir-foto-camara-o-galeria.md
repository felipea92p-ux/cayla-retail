# Auditoría al milímetro — «Añadir foto» de Recibir ▸ Contar: cámara o galería con el dedo (`BotonFoto` + `<MenuAcciones cara>`) · 2026-12-21 · rama `claude/anadir-foto-camara-o-galeria` (6747d4fa4)

Medido: 375×812 claro y oscuro, táctil (`pointer: coarse`), con el menú abierto · 1440×900 claro vivo · 1440 oscuro · quieto (375 y 1440) · 700×1000 táctil.
Servidor `http://localhost:3010`, base local, envío `77af3897…`, modelo «Polo Mar». Medidores pegados enteros con `javascript_tool`: `milimetro` (estados, y con
`foco: true`), `espacio`, `tipografia`, `color`, `movimiento`, `textos`. Raíz: `[role=menu]` a 375 y `.rc-placa-foto-acciones` a 1440. El selector de archivos no
se abrió: `HTMLInputElement.prototype.click` se cambió por un registro, y la página se recargó al terminar.
Resumen: 0 graves · 1 media (espera a Felipe) · 1 leve abierta · 2 leves corregidas · 2 decididos a propósito; de antes, 1 leve en `MenuAcciones`. Con el mouse nada cambió de aspecto.

## Graves
Ninguno.

## Medias
1. **La cara nueva del menú no está en el registro de su familia.** `<MenuAcciones cara>` es una tercera cara del menú «Más»: el botón ajeno, sin «▾» y sin «⋯».
   Está en `MenuAcciones.tsx:100-102` y `:200-203`. El registro `docs/unificar/accion.menu.md` solo tiene dos caras, «Más ▾» y el «⋯» de fila, y Felipe las eligió mirando.
   Regla: «Una función, una pieza» (ADR-0358, `unificar.md`). La pieza sí es `MenuAcciones`; la cara nueva necesita su línea en el registro. `lib/unificar.test.ts` pasa: no la vigila.
   Además, `MenuAcciones` vive en `components/ui/`, así que el PR tiene que decir que esto queda como tarea en Dynamic (prop nueva `cara`, `vidrio.md` «Los dos sistemas»). Va a `/unificar`.

## Leves
2. **Corregida.** La cara ahora lleva el «▾» de «Más ▾», que da media vuelta al abrirse (`MenuAcciones.tsx`, la misma flecha para `texto` y `cara`). Verificado a 375 abierto.
   Lo medido antes: **la cara no decía que abre un menú, ni que está abierto.** A 375 «Añadir foto» abre una lista, pero no lleva «▾». Con `aria-expanded="true"` no cambia: medido abierto,
   el borde es rgb(150, 120, 106) y el degradado es el del secundario en reposo. Ninguna regla de `btn-cayla` mira `aria-expanded`. El «Más ▾» gira su flecha y el «⋯» se rellena.
   Está en `MenuAcciones.tsx:202-203`, donde `cara.contenido` va sin flecha. [Práctica]. Va a `/milimetro`.
3. **Corregida.** «Con el celular» ahora mira el dedo (`!conDedo`, `PlacaDelModelo.tsx`), como el menú: a 700×1000 táctil ya no se ve; con el mouse se ve
   aunque la ventana sea angosta (616 px, medido). Lo medido antes: **en una tablet táctil había dos caminos a la cámara, uno al lado del otro.** A 700×1000 con el dedo se ven «Añadir foto», que ya ofrece «Tomar foto», y «Con el celular».
   El menú mira el dedo (`useConDedo`, `FotosAlta.tsx:107`). «Con el celular» mira el ancho (`!enCelular`, `PlacaDelModelo.tsx:533`). Su comentario dice que es
   «para quien cuenta en la computadora». Ley 8 de `/formidable`: quitar antes de agregar. Va a `/formidable`.
4. **Abierta.** **A 1440, un globito repite la etiqueta.** El botón lleva `title="Añadir foto"`, igual a su texto (`FotosAlta.tsx:150`). La `<label>` de antes no lo tenía. Va a `/textos`.

## Decidido a propósito
- La opción donde estás se marca con la gota, sin anillo (`focus:outline-none`, `MenuAcciones.tsx:246`). Es «A · La lista del combo» (ADR-0596, `notas-avisos-combos.css:139-146`).
  Medido en claro: la gota contra el vidrio de la lista da 1,01–1,03:1. Se nota por su sombra y su luz: pasa 2.4.7 (AA) a ojo, y 2.4.13 (AAA) no.
- Abierta con un toque, el foco va a la lista y no a «Tomar foto» (`MenuAcciones.tsx:140-144`): ninguna opción nace marcada. Con Enter va a «Tomar foto».

## Ya estaba antes (en `MenuAcciones`; este cambio no lo empeora)
- Leve: cada opción redondea 14 px (`--radius-campo`) dentro de una lista de 22 px, a 6 px del borde. La cuenta concéntrica daría 16 (`esquinas.md`).
  Está en `notas-avisos-combos.css:145`.

## Lo que se comprobó bien
- **375, con el dedo.** «Añadir foto» mide 128×44 y abre `[role=menu]` de 208×102, alineado a su borde izquierdo y 4 px debajo. Las dos opciones miden 194×44
  (`tacto.css:38`). `espacio` cuenta 0 blancos bajo 44 y 0 bajo 24.
- **Cada opción abre su selector.** «Tomar foto» llama al input con `capture="environment"`; «Elegir de la galería», al de siempre, sin `capture`. Lo registrado:
  `["environment"]` y `["galeria"]`. El foco vuelve a «Añadir foto»: tras un toque, sin anillo; tras el teclado, con su anillo.
- **Teclado.** Enter abre con la gota en «Tomar foto», las flechas recorren y Escape cierra solo el menú. El foco vuelve al botón y la pantalla no se mueve.
- **Letra y color.** Las opciones van a 16 px (`text-sm`) y el botón a 13 px (`text-xs`), los dos en la escala. El texto de las opciones da 16,9:1 en claro y
  12,0 y 11,6:1 en oscuro, sobre el vidrio sin contar el desenfoque. `color` no marca nada de la pieza en claro ni en oscuro.
- **Movimiento.** La lista entra con `anim-revelar` (`--t-cambio`, 160 ms, `--ease-cayla`), con las opciones en cascada a 0 y 30 ms. La gota cambia en 160 ms
  (pieza decidida). Quieto: 1e-05 s y 0 bucles.
- **1440, con el mouse.** Es un `<button>`, no un menú: mide 40 px de alto y abre el input sin `capture` (`["galeria"]`). Su anillo de 2 px de tinta da 15,4:1 en claro
  y 15,3:1 en oscuro, sin nada encima. `textos` y `tipografia` no marcan nada de la pieza. Quieto: 0 animaciones.
- **Dos «revisar» que resultaron falsos.** `textos` marcó «Añadir foto» como cortado a 375 (`scrollWidth` 132 contra 126). Es la luz `::before` de `.mov-boton`:
  el texto va de 52 a 142 px dentro de un botón de 33 a 161, con 18 px de relleno. `milimetro` marcó «Elegir de la galería» sin anillo: el script enfoca y mide en el mismo instante,
  y React pone `opcion-activa` en el cuadro siguiente. A los 100 ms tiene su gota.
- **Pruebas.** `hover-con-mouse`, `tacto`, `unificar`, `guias`, `tema-colores`, `esquina-suelta`, `letra-suelta` y `hojas-foco-de-vuelta`: 8 archivos, 310 pruebas en verde.
  Los dos `:hover` sueltos que ve el medidor (`.barra-t` y `.parecidas-punto`) son de otras pantallas y llevan su `hover-tactil`.

## Sin medir
- **Un teléfono de verdad.** No se vio en un iPhone ni en un Android que «Tomar foto» abra la cámara y «Elegir de la galería» el carrete. Tampoco que el navegador acepte
  el clic al input desde `onSelect`, después de `cerrar(true)`. La emulación no abre el selector.
- **`movimiento` grabando.** Con el panel oculto, la página corre en segundo plano y `requestAnimationFrame` no avanza. Los tiempos salen del CSS calculado.
- **`graficos`.** La pieza no tiene gráficos.
- **`milimetro` (estados) a 1440 en oscuro.** No se corrió. `color` sí se corrió en oscuro, a 375 y a 1440.
- **La lista en la cuenta de la escala.** `espacio` y `tipografia` miden la pantalla entera, y la lista cuelga de `body`, fuera de `<main>`: su relleno no entra.
  Leído a mano: 6 px arriba y a los lados, 10 y 8 px dentro de cada opción. Son medios pasos dentro de un control.
- **Los otros usos de la pieza.** No se abrieron Nuevo producto ▸ «Añadir fotos» (`FotosYColores.tsx:812`) ni Recibir ▸ «Cambiar foto» (`FotoContada.tsx:249`).
  «Cambiar foto» de esta placa tampoco se vio: el modelo no tenía foto.
- **El resto de la pantalla en oscuro.** A 1440, `color` marcó 30 textos bajo 4,5:1; el tema se cambió en caliente con `data-tema`. Ninguno es de la pieza y no se revisaron.
