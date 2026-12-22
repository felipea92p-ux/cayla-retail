## 2026-12-21 («Añadir foto» abre la cámara en el teléfono)

Qué hice: Felipe probó en su teléfono y «Añadir foto» de Recibir no abría la cámara: solo la galería. Ahora, con el dedo, el botón pregunta
«Tomar foto» (la cámara, directo) o «Elegir de la galería». Lo hace `BotonFoto` con `camaraOGaleria`, sobre el menú de siempre
(`<MenuAcciones cara>`), en «Añadir foto» y «Cambiar foto» de Recibir y en «Añadir fotos» de Fotos y colores. Con el mouse, el selector de
archivos de siempre. Con el dedo, cada opción de un menú mide 44 px (`tacto.css`).

Por qué así: sin `capture`, Chrome de Android abre el selector de fotos del sistema cuando solo se aceptan imágenes, y ese selector no trae
la cámara (el iPhone sí la ofrecía). Con `capture` solo se puede tomar una foto nueva, que era lo que Felipe no quería. Por eso hay dos
campos: uno con `capture="environment"` y otro sin él, y la persona elige.

Cómo se verificó: a 375 px con el dedo emulado, «Tomar foto» pide el campo con `capture="environment"` y «Elegir de la galería» el que no
lo tiene. Una foto entregada por la cámara llega al modelo y el botón pasa a «Cambiar foto». En la computadora, sin menú y sin campo de
cámara. `vitest lib`, tipos y lint en verde; huellas de las cinco guías que usan `BotonFoto`, aceptadas (solo cambió su armado interno).
Falta probarlo en un Android y un iPhone de verdad: el emulador no abre la cámara.

`/milimetro auditar` (informe `docs/milimetro/auditorias/2026-12-21-anadir-foto-camara-o-galeria.md`): 0 graves. Corregí dos leves: la cara del
menú lleva el «▾» de «Más ▾», y «Con el celular» mira el dedo como el menú (una tablet táctil ya no ve dos caminos a la cámara). Queda para
Felipe la media: `<MenuAcciones cara>` es una tercera cara del menú y su registro (`docs/unificar/accion.menu.md`) solo tiene dos.
