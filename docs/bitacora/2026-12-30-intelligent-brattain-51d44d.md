# 2026-12-30 — Recibir: la categoría de «En el stock» se vuelve a encoger

- **Qué pasaba:** en la lista del envío, una categoría de «En el stock» no se cerraba mientras se mirara una prenda suya (Felipe, con Tops abierta y Top Brat al lado): la fila quedaba abierta a la fuerza y el toque en la cabecera no hacía nada.
- **Qué se hizo:** mirar una prenda abre su categoría una vez (`categoriaDeLoQueSeMira`, `lib/recepcion-lista-reglas.ts`) y después se cierra como cualquier otra (`ParteEnElStock`, `components/recepcion-conteo/mesa/PartesDeLaLista.tsx`). Vale igual para el envío ya cerrado, que usa la misma pieza.
- **Cómo se verificó:** prueba nueva en `lib/recepcion-lista-reglas.test.ts` y recorrido en el navegador con datos inventados: abrir Tops, mirar Top Brat, encoger, volver a abrir, y lo mismo con Faldas.
