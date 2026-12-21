# Auditoría al milímetro — Imprimir en el almacén desde el celular (Etiquetas, Rótulos y la estación) — 2026-12-21, rama `claude/objective-blackwell-5746ef`

Medido en local (`localhost:3011`, cuenta de prueba, base local) con los medidores de `/milimetro`, `/espacio`, `/tipografia`, `/color`,
`/movimiento` y `/textos`. Las vistas: Etiquetas de precio y Rótulos de anaquel a 375 px en claro, con el modo «Imprimir en el almacén»
prendido y el pedido ya en la cola; la insignia de la estación («Imprime las etiquetas del piso») sobre Existencias a 1440 px, en claro y en
oscuro, quieto y con movimiento. El foco se midió con la tecla Tab de verdad.
Resumen: 0 graves, 1 media abierta (contraste de la insignia flotante, la misma de la estación de boletas) y 2 leves de antes del cambio.

## Piezas (el árbol de `/milimetro`)
- El botón del celular es `<BotonImprimir>` (`accion.imprimir`): «Imprimir 6 en el almacén», con el texto entero para el lector. Mientras
  manda, `cargando` («Imprimiendo…» con su hilo), sin cambiar de ancho.
- El estado del pedido es `<Chip>` (`estado`) en el `pie` de `<EncabezadoPagina>`: «3 etiquetas en la cola del almacén», «Impresas en el
  almacén»; si falla, el ámbar con «Reintentar» (`btn-enlace`).
- El interruptor «Imprimir en el almacén» es `<Interruptor>` en su fila, dentro de la `vd-placa` de las opciones (`casilla`).
- La insignia de la estación es la de la estación de boletas (`EstacionActiva.tsx`), copiada tal cual: `<Chip>` sobre el vidrio de lo que
  flota (`--vidrio-flota-fondo` + `--vidrio-flota-filtro`), abajo al centro, sin recibir clics.
- Nada nuevo en `vidrio/` ni en `components/ui/`: no cambia el diseño de Dynamic.

## Medido
- **Estados (`/milimetro`)**: 0 apagados sin motivo, 0 cargando que se pueda pulsar, 0 selecciones que no se ven, 0 errores sin su campo,
  0 controles sin nombre, 0 bucles.
- **Foco**: 17 controles medidos con Tab en Etiquetas a 375 px: 0 sin anillo, 0 con el anillo flojo y 0 tapados.
- **Contraste (`/color`)**: 0 textos que fallan de 123 en Existencias con la estación encendida (claro). La insignia sale «no concluyente»
  (ver la media).
- **Movimiento**: quieto, 0 animaciones. Con movimiento, 14 en Existencias, ninguna de la estación ni de sus piezas.
- **Letra**: las cifras van en `tabular-nums`; lo único de 13 px son las insignias (`<Chip>`, el escalón de las insignias).

## Graves
Ninguna.

## Medias
1. **La insignia flotante de la estación baja de 4,5:1 según lo que pase por detrás.** Es vidrio sobre la pantalla que tenga abierta la
   computadora del almacén. Medido de punta a punta del degradado de la insignia: en claro va de 3,2 (con una tarjeta oscura detrás) a 5,8,
   y sobre el fondo de siempre da 5,1 (pasa). En oscuro va de 3,1 a 5,3, y sobre el fondo de siempre da 4,3 (no llega por poco). Es la
   misma pieza y la misma medida que la insignia de la estación de boletas (`components/impresion/EstacionActiva.tsx:126`), que ya está en
   producción: se arregla en las dos a la vez (un fondo más tapado para lo que flota con letra chica, o el tono `tinta`), nunca en una sola.
   Abierta. `[WCAG 1.4.3]`

## Leves
1. Rótulos, a 375 px: el enlace «guía de impresión» dentro de la nota mide 22 px de alto (bajo 44 con el dedo). Es de antes del cambio, y
   la nota sigue valiendo con el modo del almacén (el papel es el mismo). `[Práctica]`
2. Etiquetas, a 375 px: el tacho de cada prenda (`etq-tacho`) mide 36 × 36. Es de antes del cambio. `[Práctica]`

## Revisado y descartado
- «Imprimiendo…» como espera escrita a mano: es la palabra escondida de `<Boton cargando>`, que guarda el ancho del botón.
- «S/179.90» con el formato de un monto: es la etiqueta de muestra, el papel tal como sale impreso.
- «Quitar Casaca Luciana» en mayúscula de título: es el nombre de la prenda.
- Dos `:hover` fuera de `@media (hover: hover)` (`.barra-t`, `.parecidas-punto`): son globales, de antes, y `hover-con-mouse` pasa.
- Valores fuera de la escala de espacio: dentro de piezas decididas y en la vista previa del papel.
- «Salen 2 rótulos · unos 8 cm de papel», a 13 px y con «·»: es el pie de la tira de Rótulos, de antes del cambio.

## No medido
- La hoja «Ya están en el stock» de Recibir con el modo del almacén: se probó el envío de punta a punta (ENV-001254), pero los medidores no
  corrieron sobre ella. Lo nuevo ahí es el texto del botón y un aviso del sistema.
- La estación con el ayudante de Mac viendo la Brother: en esta máquina no hay Brother. Tampoco Windows con `--kiosk-printing`.
- La impresión real en papel (62 × 40,1 mm): queda en el backlog de la rama.
