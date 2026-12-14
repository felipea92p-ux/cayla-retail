# Auditoría al milímetro — Órdenes: las prendas que volvieron con falla (ADR-0734, actividad 3d) · 2026-12-07 · `claude/business-units-empresa-40d327`

Medido: 1440×900 claro (quieto y vivo, con y sin foco) · 375×812 claro (teléfono, con el dedo) · 1440×900 oscuro (aviso, hoja y confirmación, con foco). Servidor: local, cuenta de líder, sede Taller.
Resumen: **0 graves · 0 medias · 0 leves del cambio** · 6 decididos a propósito · 3 cosas heredadas, abajo.

Medido en la base local con tres prendas que volvieron de una tienda con falla, en la cuarentena del Taller. Se usaron los medidores de
`/milimetro`, `/espacio`, `/tipografia`, `/color`, `/movimiento` y `/textos`, pasados con el navegador integrado. `/milimetro` midió solo la pieza
(`raiz`: el aviso, la hoja o la confirmación). Los que miden toda la página se filtraron a los textos de la pieza. Para llegar a cada estado solo
se abrieron hojas y se cerraron con Cancelar o Escape. Nada guardó: la base tenía 3 prendas en cuarentena antes y después.

Lo que cambia la actividad, a la vista (`/produccion/ordenes`):
- **El aviso** «3 prendas volvieron con falla», con su línea «No salen del Taller hasta revisarlas.» y el botón «Revisar». No se dibuja
  mientras «Nueva orden» está abierta.
- **La hoja «Prendas con falla»:** cada prenda dice qué es y qué tiene («Descosido (costura abierta en la manga)»). Lleva «Se arregló» y
  «Dar de baja» debajo, en mitades a 375 px y alineados bajo el nombre en escritorio.
- **La confirmación** se abre sobre la hoja. Pregunta en el título («¿Se arregló esta prenda?», «¿Dar de baja esta prenda?») y nombra la
  prenda debajo. Dice la consecuencia en una línea: «Vuelve al almacén del Taller, lista para enviar.» o «Sale del Taller como pérdida.».
  Trae «Nota (opcional)», quién responde y, solo para dar de baja, «No se puede deshacer».
- **Errores:** un error se dice dentro de la hoja, sobre los botones. Si la conexión se corta, los campos se congelan y la hoja pide no cambiar nada.

## Medido

| Medidor | 1440 claro | 375 claro | 1440 oscuro | Quieto |
|---|---|---|---|---|
| `/milimetro` (estados) | Aviso, hoja y confirmación: 0 apagados, 0 ocupados que se pulsen, 0 errores, 0 etiquetas. Con foco: 7 en la hoja (la × y los seis botones) y 3 en la confirmación (Nota, Cancelar, Dar de baja); 0 sin anillo, 0 flojos, 0 tapados | igual; con foco, 7 en la hoja y 0 hallazgos | igual: 7 y 3 con foco, 0 hallazgos | 0 en bucle |
| `/espacio` | 0 en la pieza; controles de 36, 40 y 42 px | 0 en la pieza; con el dedo, 0 bajo 44 px | — | — |
| `/tipografia` | 0 en la pieza: 14 y 16 px; el título de la hoja, 27 | 0 en la pieza; el título, 25 | — | — |
| `/color` | 0 fallan: el aviso con la hoja cerrada (51 textos de la página), la hoja (18) y la confirmación (8). El anillo de foco es de 2 px en tinta, a 15:1 | — | 0 fallan, con los mismos 51, 18 y 8 textos. Dos segundas miradas de APCA en piezas decididas (abajo). «No concluyente», solo la chapa del responsable (heredado) | — |
| `/movimiento` | Al abrir la hoja: el velo (160 ms), la hoja (260 ms) y su cascada (3 × 260 ms); todo queda quieto a los 372 ms, sin bucles. El ícono del aviso se dibuja una vez | — | — | 0 animaciones |
| `/textos` | 0 en la hoja y en la confirmación | — | — | — |

A 375 px el aviso mide 343 × 110 px. Los dos botones de cada prenda miden 159 × 44, y lo mismo Cancelar y «Dar de baja» en el pie de la
confirmación, que queda a la vista sin desplazar (a 743 px de arriba, en 812). El foco sigue el camino de la ficha, en claro y en oscuro.
Con Escape, la confirmación se cierra sola y el foco vuelve al «Dar de baja» de esa prenda. Un segundo Escape cierra la hoja, y el foco vuelve a «Revisar».

## Graves

Ninguno.

## Medias

Ninguna.

## Leves

Ninguna del cambio.

## Decidido a propósito

1. **«almacén del Taller», no «stock».** La ficha pedía «stock». Producción ya le dice así al lugar: el botón que cierra la orden dice «Guardar en el
   almacén del Taller» (`lib/guias/pantallas/produccion.ts:1030`). Está anotado en la ficha (`docs/milimetro/fallas-del-taller.md`, 2026-12-07).
2. **Una lectura que falla se dice con `tono="info" chico`, como el resto de Producción.** No va en rojo, porque lo demás de la pantalla sigue al día.
3. **Dos hojas apiladas.** La confirmación es un segundo `<Modal>` con `focoEnLaHoja`. Al cerrarse, el foco vuelve a quien la abrió. Si la prenda
   se resolvió, va a la prenda de al lado; si era la última, a la ×. `<Modal>` no tiene disparador, así que la hoja lo pide con `alCerrarEnfocar`
   (heredado 3).
4. **«Dar de baja» en cada prenda es `btn-peligro`** (la gota con letra roja de «Lo peligroso»). En la confirmación, la acción es negra y lleva
   `<AvisoNoSeDeshace />`. En oscuro, la letra roja de la lista pasa AA (5.09 a 5.29:1). APCA pide una segunda mirada (Lc −51), y la pieza la
   vigila `lib/vidrio-contraste.test.ts`.
5. **El aviso es la pieza `<Aviso>` de la ronda 5 de `/unificar` (ADR-0358):**
   - El ícono se dibuja una vez en 520 ms. El medidor lo marca por pasar de 500 ms y por animar `stroke-dasharray`.
   - El título tiene 1 px de margen fuera de la escala (`vacio-aviso-buscador.css:105`).
   - «Revisar» va a 13 px, en el color del tono y subrayado (`:109-113`). En oscuro da 4.94:1, que pasa AA, y APCA pide una segunda mirada (Lc −60).
   - Quieto, nada se mueve.
6. **El foco de «Nota» es el halo de la caja que se enciende** (ADR-0351, act. 2026-11-05), no el anillo de 2 px. El medidor lo deja «a ojo»,
   y se miró en claro y en oscuro: el borde pasa a tinta plena y el halo se ve.

## Heredado (no lo cambia esta actividad)

1. **La chapa «Admin · queda a tu nombre»** (`apps/web/components/ComboResponsable.tsx:125-127`) sale en toda hoja que guarda, con una cuenta de
   líder. Separa con «·» (ADR-0716). En oscuro, sobre el vidrio de la hoja, el medidor la da «no concluyente»: de 4.34 a 5.35:1 contra un
   mínimo de 4.5, a 13 px. Queda como tarea aparte.
2. **Dos `:hover` fuera de `@media (hover: hover)`** en piezas globales (`.barra-t:hover .barra-t-globo`, `.parecidas-punto:hover::after`).
   Ya estaban en la auditoría de la actividad 4.
3. **`<Modal>` no devuelve el foco solo.** No tiene disparador, así que, sin `alCerrarEnfocar`, el foco cae en la página entera al cerrar
   (`apps/web/components/ui/Modal.tsx:41-44` y `:321-330`). Esta pieza lo pasa. De unos 340 archivos con `<Modal`, solo 64 lo pasan.
   Queda como tarea aparte, y es una pieza que viaja a Dynamic.

## Sin medir

- **`/color` a 375 px:** la tabla de la skill no lo pide, y los colores son los mismos tokens que a 1440. A 375, y justo al abrir una hoja, el medidor
  contó todos los textos como «tapados» aunque nada los tapaba (`elementFromPoint` devolvía el propio texto). En escritorio se repitió con la hoja
  ya quieta y midió normal.
- **El aviso de éxito con las animaciones apagadas:** no sale nunca. Es el hallazgo 2 del `/chaos` de esta pieza y vale para todo el ERP (tarea aparte).
  Con las animaciones encendidas sale.
- **`/graficos`:** no aplica, porque no hay gráficos.
- **El celular real:** la emulación no ve el teclado abierto ni Safari de iPhone.

## Después: la baja dice cuánto se pierde (decisión 42, mismo día)

Felipe pidió que la confirmación de «Dar de baja» diga la cifra a quien ve costos. Cambia una sola línea: «Sale del Taller como pérdida de
S/ 23.76.» (la cifra de esa prenda en la base local). Medido en la confirmación abierta:

| Medidor | 1440 claro | 375 claro |
|---|---|---|
| `/textos` | sin fallas: el monto no se parte de su «S/», sin formato raro, 8 palabras | — |
| `/tipografia` | 16 px, un renglón | 16 px, un renglón: 300 de 325 px (con S/ 1,234.50 serían 319; con S/ 12,345.50, 328, y salta entera) |
| `/color` | sin cambio: el mismo `text-secundario` sobre la misma hoja, ya medido arriba (0 fallan, en claro y en oscuro) | — |

«Se arregló» sigue diciendo «Vuelve al almacén del Taller, lista para enviar.». Se abrió y se cerró con Cancelar: la base quedó igual a su
foto (370 tablas). Graves, medias y leves del cambio: ninguna.
