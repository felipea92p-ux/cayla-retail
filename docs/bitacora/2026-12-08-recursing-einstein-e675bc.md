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
