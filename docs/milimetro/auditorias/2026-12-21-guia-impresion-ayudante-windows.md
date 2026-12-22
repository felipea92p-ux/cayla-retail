# Auditoría al milímetro — Guía de impresión ▸ Windows, paso «Instala el ayudante de etiquetas» — 2026-12-21, rama `claude/estacion-etiquetas-pestana-visible`

Medido en local (`localhost:3011`, base local) con los medidores de `/milimetro`, `/espacio`, `/tipografia`, `/color` y `/textos`, sobre la
hoja «Guía de impresión de etiquetas» abierta en la pestaña Windows, paso 3 de 7, a 1440 px en claro y en oscuro. Lo que cambia la estación
(que la web use el ayudante de Windows) no dibuja nada nuevo: la insignia y los botones son los de la auditoría
`2026-12-21-cola-de-etiquetas-al-almacen.md`.
Resumen: 0 graves y 0 medias; 2 leves, las dos copiadas del paso de la Mac, que ya estaba así.

## Piezas (el árbol de `/milimetro`)
- El paso nuevo es el espejo del de la Mac («Instala el ayudante de etiquetas (una vez por Mac)»): la ventana dibujada con sus marcas
  numeradas, la línea en `vd-gota-chica` con `<BotonCopiar forma="icono" que="la línea">`, la salida del instalador y la lista de acciones
  con sus números. El «Por qué» y el «Ojo» van en sus cajas de siempre.
- Los pasos 4 a 6 solo cambian su título («Sin el ayudante: …»), y el diagnóstico corre un número.

## Medido
- **Estados (`/milimetro`):** 0 apagados sin motivo, 0 controles sin nombre, 0 selecciones que no se ven, 0 errores, 0 esperas escritas a mano.
- **Espacio:** 0 valores fuera de la escala, 0 blancos bajo 24 px, 0 grupos con la proximidad rota, 0 radios invertidos.
- **Contraste:** 0 textos que fallan, en claro y en oscuro (39 textos medidos en oscuro); 0 controles que fallan.

## Graves
Ninguna.

## Medias
Ninguna.

## Leves
1. El pie de la ventana dibujada («Así se ve PowerShell con la línea pegada…») y la caja «Ojo» van a 13 px, bajo los 14 de lectura, y el pie
   pasa de 80 caracteres por línea a 1440. Es la misma pieza del paso de la Mac, que ya estaba así; se corrige en las dos a la vez. `[Práctica]`
2. La dirección de la línea de PowerShell se parte a media palabra (`break-all`), como la de Terminal en la Mac. Es a propósito: una línea
   que se copia no lleva guiones de corte. `[Práctica]`

## Revisado y descartado
- «Instalando el ayudante de etiquetas CAYLA...» con tres puntos y no «…»: es lo que escribe el instalador de verdad (solo ASCII, por
  PowerShell 5.1); la guía lo muestra tal cual.
- Los títulos de los pasos cortados en la tira de arriba: la tira muestra «Paso N» y el comienzo del título, y el título entero está en
  el paso. Es la pieza de siempre.
- «S/179.90»: la etiqueta de muestra de la pantalla de atrás, el papel tal como sale impreso.
- Dos `:hover` fuera de `@media (hover: hover)`: globales y de antes; `hover-con-mouse` pasa.

## No medido
- La guía a 375 px: Etiquetas de precio se usa en la computadora del almacén, y el paso es para Windows de escritorio.
- Que la línea copiada funcione en PowerShell de Windows: lo cubre la prueba del ayudante con PowerShell 7 y queda para la PC del almacén.
