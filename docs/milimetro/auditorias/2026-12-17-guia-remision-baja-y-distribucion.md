# Auditoría al milímetro — La hoja de la guía, dar de baja y la guía impresa sin espacio perdido · 2026-12-17 · rama `claude/guia-remision-baja-y-distribucion`

Medido: la hoja «Emitir guía de remisión» (paso «Cómo viaja», con «Camioneta o camión»), la hoja «Dar de baja» y `/inventario/traslados/guias/[id]/imprimir`,
en local con la cuenta de Felipe, a 1440 × 900 y a 375 × 812; el PDF de «Imprimir la guía», generado con el motor de impresión de Chrome.
Resumen: 0 graves · 0 medias · 2 leves abiertas; 3 corregidas en el camino.

![La hoja, a 1440 px](capturas/2026-12-17-guia-baja-hoja-escritorio.png)
![La hoja, a 375 px](capturas/2026-12-17-guia-baja-hoja-celular.png)
![Dar de baja](capturas/2026-12-17-guia-baja-hoja-baja.png)
![Imprimir la guía](capturas/2026-12-17-guia-baja-imprimir.png)

## Piezas (el árbol de `/milimetro`)
- Las opciones son `TarjetasOpcion` (un `radiogroup`): 56 px de alto, el ícono de 20 px en un círculo de 32 (`vd-lente`), el nombre a 16 px en dos
  líneas como mucho y su línea a 14; la elegida, borde de tinta y su ✓ en el canto del círculo. Tres anchos con nombre: `chico` (sedes),
  `medio` (placas, personas, días: de a dos también en el celular) y `ancho` (empresas y cómo viaja: una por fila en el celular).
- El pie de la hoja es `pie-hoja-fijo` con `PieAcciones`: la flecha `<Volver>` y `<PieGuia>` a la izquierda, Cancelar y el botón principal a la
  derecha, en una fila desde 640 px.
- «Dar de baja» es `<Boton peso="peligro">` y su hoja termina en `<AvisoNoSeDeshace />` con el botón negro («Lo peligroso», ADR-0358).
- El papel sigue siendo papel (`.papel-fijo`, mm y pt); su página nombrada es `guia-remision`.

## Medido
- **«Cómo viaja» entero en una pantalla de 900 px**, sin desplazarse, con empresa, con auto o moto y con camioneta; antes, con camioneta, la hoja se
  bajaba y la mitad derecha de «En qué vehículo» y «Quién maneja» quedaba vacía.
- **El pie**: 80 px a 1440, en una fila; antes iban en filas aparte lo que sigue y los botones (con la flecha, tres a 375 px).
- **La hoja con empresa de transporte**: 730 px de alto a 1440 × 900, sin desplazarse (`scrollHeight` = `clientHeight`).
- **El PDF**: una hoja A4 (595 × 842 pt) con el contenido a 57 pt de cada borde (20 mm); antes, a 34 pt (12 mm) de los lados.
- **La pantalla de imprimir**: la hoja A4 entera a 0,59 de su tamaño (469 × 664 px a 1440 × 900), sin desplazarse; antes, a tamaño real dentro de
  un marco con relleno, con el aviso del QR de lado a lado: había que bajar para ver la mitad de abajo.

## Graves
Ninguna.

## Medias
Ninguna.

## Leves
1. A 375 px, la línea de una tarjeta `medio` se corta con «…» cuando es larga («DNI 47101979» en «Juan Gonzales»): el número entero está en la hoja
   de revisión. `[Práctica]`
2. «Empresa de transporte» parte en dos líneas en su tarjeta a 1440 px: la fila de tres crece a 64 px. Se lee entera. `[Práctica]`

Corregidas:
1. «Tienda Trujillo» partía en dos líneas y sobraba la derecha con tarjetas de 8,5 rem: `chico` pasó a 12 rem desde 640 px.
2. El círculo del ícono de 36 px dejaba «Otro vehículo» en dos líneas en media hoja: 32 px y 10 px de separación.
3. Antes de medirse, la hoja de imprimir no ocupaba lugar y la columna de al lado saltaba al aparecer: ahora reserva el lugar de una A4.

## No medido
`tema:auditar` (contraste medido en claro y en oscuro) de las tres piezas, y la impresión en una impresora de la tienda.
