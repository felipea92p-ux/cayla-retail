# 2026-12-08 — Recibir: la ficha del modelo ya no se aprieta y «Acaba de entrar al stock» flota

- **QUÉ HICE:** en Recibir ▸ Contar, el nombre de un modelo nuevo («Blusa Mar») y sus datos (categoría, proveedor, marca) vuelven a leerse en una línea; «Cambiar
  foto», «Con el celular» y «Quitar fondo» pasaron a su propio renglón bajo la foto. El aviso «Acaba de entrar al stock» ya no empuja la prenda hacia abajo: flota
  al pie del contador mientras lo de atrás corre, y tiene su × para guardarlo («Corregir» sigue en la fila «En stock» de su categoría).
- **POR QUÉ ASÍ:** la columna derecha de la cabeza no se encogía (`flex: none`) y, desde que se le sumaron las acciones de la foto, medía ~590 px de los ~700 de la
  placa: al nombre le quedaban ~90 px y se partía palabra por palabra. No era un problema de carga (por eso seguía igual al recargar), sino de reparto del ancho:
  el renglón aparte solo se activaba con la placa bajo 620 px, un número pensado cuando a la derecha había un lápiz. Ahora la cabeza se parte en renglones sola si
  el nombre no tiene 12rem, sin número fijo. El aviso iba en el flujo, arriba de la placa: cada color que sumaba lo bajaba todo.
- **QUÉ SE ROMPERÍA SIN ESTO:** la persona que recibe no lee el nombre de lo que está contando ni de quién es, y el contador se le corre hacia abajo cada vez que
  lleva algo al stock.

Verificado en un andamio con la placa real (datos inventados) a 1440, 1280 y 375 px: el nombre mide 481 px y una línea; al bajar del todo, el aviso queda justo
bajo el último bloque (no tapa nada); la × lo cierra.

## Actualización: «Acaba de entrar al stock» pasa a ser un aviso de esquina (Felipe, mismo día: «muy invasivo»)

- **QUÉ HICE:** la franja fija al pie del contador se quitó. Al cerrar la hoja «N de X ya están en el stock», sale el aviso de siempre, arriba a la derecha:
  «Acaba de entrar al stock», con «10 de Crop Manga Corta Cuello V, en 7 colores» y su botón «Corregir». Se va solo a los 7 s, que es la regla de un aviso
  con botón (ADR-0146). Si la hoja ya avisó lo de las etiquetas («Imprimir de nuevo»), no sale otro encima.
- **POR QUÉ ASÍ:** con cada talla y color en una pastilla, la franja ocupaba un tercio del panel y se quedaba ahí. El aviso de esquina es la pieza decidida
  para «listo, se guardó» (`avisar.exito`): no se dibuja otra. El texto lo arma `avisoDeLaTanda` (`lib/recepcion-correccion-reglas.ts`), con su prueba.
  «Corregir» lee lo último de la pantalla por refs, así que no abre una tanda vieja.
- **QUÉ SE ROMPERÍA SIN ESTO:** cada vez que llevas algo al stock, un tercio del contador queda tapado hasta que lo cierras a mano.
- **Lo que se pierde:** pasados los 7 s, «Corregir» ya no está a un toque. Sigue en la fila «En stock» de su categoría.
