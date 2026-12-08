# Auditoría al milímetro — Recibir ▸ «Llegó sin aviso»: la hoja Sin aviso, «¿Esta prenda ya existe?», Crear la prenda, Repartir, Llevar al stock y Etiquetas (`/recibir`, `/recibir/envio/[id]`, `/etiquetas-de-precio`) · 2026-12-07 · `claude/modulo-recibir-mercaderia-c0e6df` sobre `3b465ae13`, sin commit

Medido: 1440×900 claro quieto (la página del envío, «Sin aviso», «¿Esta prenda ya existe?», los tres pasos de Crear la prenda, Repartir, Cambiar, Llevar al stock y Etiquetas, con y sin rótulo) · 1440 oscuro (Cambiar) · 375×812 claro con puntero grueso («¿Esta prenda ya existe?», Precio y Llevar al stock) · Llevar al stock vivo · el medidor de oficio de `/formidable` a 1440, 1024 y 375. Servidor: `http://localhost:3010`, base local con el seed, cuenta de líder.
Después de los arreglos, verificado otra vez con Playwright a 1440 en claro y en oscuro y a 375 en claro; «Solo llevar» y «Corregir 1» se probaron en la base local, que quedó idéntica a la foto `chaos-origen`. `tema:auditar` (paso aparte): 0 hallazgos solo en oscuro en `/recibir`, en 6 escenarios de recepción y en las 6 hojas sin escenario.
Resumen: **0 graves · 0 medias · 0 leves abiertas del cambio** · 5 medias y 2 leves corregidas en el camino · 5 decididos a propósito · 5 heredados, abajo.

## Graves
Ninguno.

## Medias (las cinco, corregidas en la rama)
1. «Todo listo.» al pie de «¿Llegó algo sin aviso?» — `PieGuia` de `components/recepcion-conteo/LlegoSinAviso.tsx` — medido: la frase bajo los campos con todo lleno — regla «Poco texto a la vista», punto 5 (`pantallas.md`: lo normal no se escribe) — [Repo] — va a /textos. **Corregida:** `listo={null}`. Después: la hoja termina en «Cancelar» y «Empezar a contar», en claro y en oscuro.
2. «Todo listo.» al pie de «Llevar al stock» — las dos `PieGuia` de `components/recepcion-conteo/LlevarAlStock.tsx` — la misma regla — [Repo] — va a /textos. **Corregida** igual. Después: «Cancelar», «Solo llevar» y «Llevar e imprimir», sin la frase.
3. «¿Llegó algo sin aviso?» guarda y no tenía salida a la vista: «Empezar a contar» quedaba a 29 px del borde izquierdo y a 345 del derecho — `LlegoSinAviso.tsx` — regla `unificar.md`, «Cancelar y el pie de una hoja» y «Las hojas» — [Repo] — va a /milimetro. **Corregida:** `pie-acciones pie-hoja-fijo` con «Cancelar» (fantasma) antes del principal. Después: `justify-content: flex-end`; «Cancelar» 672–769 px y «Empezar a contar» 777–979, que es el borde de la caja de contenido del pie (461–979). «Cancelar» cierra la hoja.
4. La flecha «Volver» de «Crear la prenda» se estiraba de borde a borde bajo 640 px — `app/estilos/pie-acciones.css`: la regla del celular trataba todo `.mr-auto` como lo que borra (`order: 1; flex-basis: 100%`) — regla `unificar.md`, «Anterior y siguiente de un paso a paso» (la flecha redonda) — [Repo] — va a /espacio. **Corregida** con `:not([data-pieza="volver"])`. Después, a 375: la flecha mide 34×34 a la izquierda (x 25), y «Cancelar» y «Seguir» se reparten la fila en mitades de 138×44. El archivo no es de `vidrio/` ni de `components/ui/`: no viaja a Dynamic.
5. En «Llevar al stock», la prenda negra sin foto salía sobre arena: `<SinFoto>` sin `colorHex` — `LlevarAlStock.tsx` — ADR-0333 (la prenda sin foto es el ícono de su categoría sobre su color) — [Repo] — va a /color. **Corregida:** el color sale del primero de la ficha (`hexDeLaFicha`). Después: `rgb(45, 44, 47)` en claro y en oscuro.

## Leves
Corregidas:
1. «Todavía ninguno. Búscalo por su nombre o tócalo en la carta de abajo.» a 13 px y en café — `components/alta-producto/ElegirColores.tsx:151` — regla «La letra de lectura» (`unificar.md`, ADR-0691: nunca baja de 14) y ADR-0694 (el café no es texto) — [Repo] — va a /tipografia. **Corregida:** `text-detalle text-secundario`. Después: 14 px, a 1440 y a 375. **La pieza la comparten siete hojas:** Nuevo producto, Agregar colores, Nueva tela, Nuevo avío, Agregar color, Agregar color al modelo y Crear la prenda de Recibir.
2. «Reparte las 1» — `cuadreDeTallas` (`lib/recepcion-tallas-reglas.ts`) y `TarjetaDeTallas.tsx` — [Práctica] — va a /textos. En la misma familia salieron «Repartidas las 1», «1 de … ya están en el stock» y «Salen del almacén … para repartirlas». **Corregidas:** `reparteLas()`, con su prueba, y el singular en la placa, en la hoja de éxito y en «Corregir». Se verificaron con «Solo llevar» y «Corregir 1» en la base local.

## Decidido a propósito
- «Blusa Prueba Galeria» y «Quitar Blusa Prueba Galeria» como «Mayúscula De Título» (/textos): es el nombre de la prenda, un dato.
- «Prueba Foto Dos CMS-0051 Azul zafiro, Coral» en dos líneas (/textos, botón en dos): es la tarjeta de la galería de «¿Esta prenda ya existe?» (la cara 3A que eligió Felipe), no la palabra de un botón.
- «S/79.90» sin espacio (/textos, monto): es la etiqueta que se imprime, papel.
- Espacio fuera de la escala de 4 px: 52 valores en la página del envío (33 dentro de piezas decididas) y 45 en Etiquetas (9 dentro de piezas decididas). Los ejemplos que da el medidor son de `rc-*` (Recibir «B», diseño propio, ADR-0575), de `nota-cayla` y, en Etiquetas, del papel impreso (`etiqueta-precio`, `etq-*`).
- Los textos «tapados» y «fuera de vista» de /color: son los que quedan detrás del velo de la hoja o bajo el pliegue.

## Heredado (de antes de la rama; este PR no lo cambia)
- «Se imprimen N etiquetas de 40,1 × 62 mm.» a 13 px, al pie de la tabla de Etiquetas: es `TABLA.pie` (`components/ui/Tabla.tsx:65`, `text-xs text-taupe`), la pieza de todas las tablas — va a /tipografia o /unificar. Vive en `components/ui/`: un cambio ahí se mira en Dynamic.
- «Entró el 7 dic. (Felipe Alvarez). Corregir 3» a 13 px y en café, al pie de la fila «Ya en stock»: el tamaño y el color salen de `.rc-stock-pie` (`app/estilos/vidrio/recibir-mesa.css:575`), que esta rama no tocó; solo acortó la frase — va a /tipografia.
- 24 textos en café escritos en `recibir-mesa.css` (`color: var(--color-taupe)`). ADR-0694 pide pasarlos a `--color-secundario` al tocar el archivo, y esta rama le sumó 3 líneas (la galería de a cuatro). El cambio oscurece el texto secundario de todo Recibir, Contar incluido: espera a que Felipe lo vea.
- El riel del `<Interruptor>` apagado a 1,11:1 contra la hoja («Todo es de un solo proveedor» y el de Etiquetas): es la pieza decidida (`unificar.md`, «Casillas e interruptores»), y el medidor mide el riel y no la perilla — va a /color.
- «Camisas y Blusas · Sin marca» en la cabecera de la placa, con interlineado 1,35 y el «·» entre datos (regla S10; Recibir todavía no está en la lista de `sin-punto-medio.test.ts`) — va a /tipografia y /textos.

## Sin medir
- La hoja de éxito de «Llevar al stock» y la de «Corregir» se revisaron con Playwright (texto, captura y que «Cancelar» no corrige), no con los medidores del set: piden guardar.
- /movimiento, solo en «Llevar al stock»; las demás hojas, quietas.
- «Llevar e imprimir» con la impresora real.
