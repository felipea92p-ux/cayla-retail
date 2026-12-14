# Vender: que buscar filtre las tarjetas (maqueta, 2026-12-14)

Se abre `index.html`. **Aprobada por Felipe el 2026-12-14 y construida (ADR-0744).**

**La propuesta:** al escribir en el buscador no sale la lista; las tarjetas se quedan solo con lo que coincide.

- Busca en todo, también lo sin stock (queda al final y apagado), igual que la lista de hoy. «Solo con stock» se apaga mientras se busca.
- La tarjeta abre en el color que coincide con lo escrito.
- Sin stock aquí y con stock en otra sede: la tarjeta lo dice («4 en LIM»).
- Enter con el código de una etiqueta agrega la prenda (como hoy). Enter con un texto a medias solo agrega si queda una sola talla vendible.

**Lo que quedó por decidir, ya decidido:** el Enter a medias agrega solo si queda una talla que se cobra, y Vender encuentra las palabras en
cualquier orden («blusa cereza»).

**Cómo está hecha:** las tarjetas, las filas de «Como hoy» y los estilos se copiaron del componente real dibujado en local
(`PuntoDeVentaCatalogo` + `TarjetaPrenda`). Las cinco primeras prendas y sus fotos salen de la captura de Felipe; el resto es de ejemplo.
El ticket de la derecha no se dibuja. En el celular no está el botón de la cámara.
