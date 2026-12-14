# ADR-0744 · El buscador de Vender filtra las tarjetas

- **Fecha:** 2026-12-14 · **Estado:** construido y probado en local, sin migración. La web no está publicada.
- **Decide:** Felipe, 2026-12-14: preguntó por qué buscar abría una lista y no filtraba las tarjetas, vio la maqueta
  (`docs/maquetas/vender-buscador-tarjetas-2026-12/`) y dijo «constrúyela».
- **Toca:** ADR-0323 (una tarjeta por prenda), D-40 (piso y almacén), el hallazgo 7 del spike del Punto de venta (lo vendible primero).

## El problema

En Vender había dos maneras de mirar el catálogo que no se hablaban: las tarjetas (con categoría y «Solo con stock») y, al escribir, una lista
de 6 filas encima. Lo escrito no filtraba las tarjetas, la lista cortaba en 6 y una fila era un color y una talla, no una prenda. Además «blusa
cereza» no encontraba nada: pedía el texto seguido, y entre el nombre y el color va la talla.

## Lo que se decide

DECIDÍ:
1. **Escribir filtra las tarjetas; la lista se va.** Sale una tarjeta por prenda con todos sus colores y tallas, y abre en el color que coincide.
2. **La búsqueda mira todo:** todas las categorías y también lo que aquí no tiene stock (al final, con la foto apagada: lo que dice tiene que leerse). «Solo con stock» se apaga mientras
   se busca, y la línea de arriba lo dice: «5 prendas, con y sin stock». Un chip tocado durante la búsqueda la angosta; al borrar vuelve lo de antes.
3. **Orden:** lo que se cobra aquí, lo que está en el almacén de esta sede y lo que no hay; dentro de cada grupo, por nombre.
4. **Sin stock aquí, la tarjeta dice dónde hay:** «4 en LIM y 2 en AQP». Con lo que queda apartado, el pie dice «Apartada», no «Sin stock».
5. **El Enter:** con el código de una etiqueta agrega esa prenda, como siempre. Con texto a medias agrega solo si queda una sola talla que se
   puede cobrar; si quedan varias, no adivina: «Toca la talla que vas a vender», y lo escrito se queda.
6. **Palabras en cualquier orden, solo en Vender:** cada palabra tiene que empezar una palabra de la prenda, y la que es una talla del catálogo
   tiene que ser la talla («alana m» no trae lo marfil). Se suma a la regla de siempre (`filtrarPrendasV2`), que no cambia para las otras pantallas.

DESCARTÉ:
- **Dejar la lista y además filtrar:** dos respuestas a la misma pregunta en la misma pantalla.
- **Respetar «Solo con stock» al buscar:** una prenda sin stock buscada diría «no encontramos», cuando existe y se puede pedir a otra sede.
- **Que el Enter a medias tome la primera:** con las tarjetas no hay fila resaltada, y entraría una prenda que nadie eligió.
- **Cambiar `filtrarPrendasV2` para todos:** Apartados, Llegadas y Proformas la usan con sus propias pruebas.

SE ROMPE SI:
- La grilla se calcula con el texto de cada tecla y no con `useDeferredValue`: con el catálogo de TRU el campo se atrasaría y la pistola también.
- Lo escrito se queda tras una lectura de la pistola: `usePistola` toma solo la ráfaga, y la pantalla vacía el campo en `alLeer`.
- La hoja «Todo de la prenda» se busca entre las tarjetas visibles: al agregar se borra lo escrito y la hoja se cerraría sola. Se abre con
  `desdeBusqueda` y se arma del catálogo entero.

## Dónde vive

- Reglas: `apps/web/lib/vender-buscador-reglas.ts` (`buscarVendiblePrimero`, `prendasDeLaBusqueda`, `accionDelEnter`) y su prueba.
- Pantalla: `components/PuntoDeVenta.tsx`, `components/PuntoDeVentaCatalogo.tsx`, `components/punto-de-venta/TarjetaPrenda.tsx`.
- Guía: el paso «Lo que encontró» de `lib/guias/pantallas/vender.ts` ahora enciende la grilla.
