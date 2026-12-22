## 2026-12-21 (El chip de estado se lee en oscuro sobre cualquier vidrio)
Qué hice: medí en el ERP local, en oscuro, cada `<Chip>` con lente de color sobre las superficies de vidrio, de tres maneras: un recorrido de
110 pantallas y 107 escenarios con hojas, cajones y listas con píxeles reales, el peor caso compuesto por receta (como `lib/vidrio-contraste.test.ts`) y una lámina con las piezas reales. Pasaba sobre
la página, pero no sobre el vidrio: tabla 4,29, hoja 4,40, fila abierta 3,38, tarjeta dentro de una hoja 3,71, tarjeta Serena con el mouse encima 2,97.
Por qué así: en oscuro el vidrio es más claro que la página y la lente del chip no trae base propia (el tono al 22 % sobre lo que haya debajo), así que
el fondo de la letra sube. El medidor de `/color` no ve el desenfoque, así que además de componer las puntas se leyeron los píxeles de la captura.
Felipe se lleva: eligió mirando la opción A, la lente sobre la página: en oscuro el chip se tiñe sobre la crema al 85 %, como en claro sobre su
vidrio. Medido otra vez en las mismas pantallas y hojas: de 26 lugares que no llegaban a 4,5:1 (el peor, 3,38) a ninguno (el peor, 5,04), y el claro
igual. Lo vigila `lib/vidrio-contraste.test.ts`. Informe y lámina en `docs/milimetro/auditorias/2026-12-21-chip-en-oscuro-sobre-vidrio.md`; en Dynamic
queda como tarea (cambiar su chip igual).
