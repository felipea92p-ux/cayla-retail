# Recibir sin aviso: maquetas para elegir mirando (2026-12-07)

Lo que Felipe dictó recorriendo Recibir mercadería como usuario (`docs/backlog/2026-12-07-modulo-recibir-mercaderia-c0e6df.md`) y pidió ver
en maqueta antes de construir. Cinco piezas, cada una con dos o tres caras lado a lado. Se elige mirando; lo elegido se construye en
`apps/web` con las piezas del sistema.

**Cómo se abre:** `docs/maquetas/recibir-sin-aviso-2026-12/index.html` en el navegador (doble clic, o
`python3 -m http.server 8765 --directory docs/maquetas/recibir-sin-aviso-2026-12`). La barra de arriba cambia el tema (claro, oscuro) y la
vista: **Lado a lado** (achica cada cara para que entren juntas), **Tamaño real** (a su ancho de verdad) y **375 px** (la hoja sube desde
abajo, como en el celular). También por la dirección: `?tema=oscuro&vista=movil&costo=sin`.

Todo se toca: las fotos se ven en grande dentro de la misma hoja, «Elegir sin foto» abre la carta en el lugar, las prendas se eligen,
«Proponer precio» propone, «Cambiar» abre el costo y el precio.

## Las caras

| # | Pieza | A | B | C |
|---|---|---|---|---|
| 1 | Fotos y colores (Crear la prenda, paso 2; lo mismo va a Nuevo producto) | **Dos puertas al pie:** la lista hacia abajo y «Subir foto» y «Elegir sin foto» del mismo tamaño; sin foto abre la carta ahí | **Sin foto, abierta:** bajo la lista, «Sin foto \| Con foto»; arranca en sin foto con la carta a la vista | **La carta manda:** la carta siempre a la vista a la izquierda; la foto se suma a cada color en su fila |
| 1b | Agregar talla o color (hoja de repartir) | **Se abre debajo:** la tabla arriba y lo que se agrega bajo ella | **La hoja cambia de vista:** la misma hoja pasa a «Agregar talla o color» y la flecha vuelve a la tabla | — |
| 2 | Crear o asociar (tarjeta del modelo) | **Un botón en la fila:** «Crear o asociar», que abre primero las parecidas | **Dos caminos:** «Asociar a una que existe» y «Crear nueva» | **Las parecidas a la vista:** las primeras cuatro en la fila y «Ver las 12» |
| 3 | ¿Esta prenda ya existe? | **Galería:** tu foto junto al buscador y las prendas de a cuatro | **Lado a lado:** tu foto y la elegida en grande; abajo, todas en chico | **Lista:** una fila por prenda con sus colores y su precio, seis a la vista |
| 4 | Precio, compacto (Crear la prenda, paso 3) | **Dos cajas y sus ayudas:** costo y precio; bajo el precio, el sugerido y «Proponer precio» | **La ayuda dentro de la caja:** el sugerido dentro del campo y «Proponer» junto a su nombre | **Todo en una línea:** costo, precio, sugerido y «Proponer precio» en una fila |
| 5 | Llevar al stock | **Ficha con foto:** la foto a la izquierda, costo y precio a la derecha, lo que entra en filas | **Franja y tabla:** la ficha en una franja y lo que entra en una tabla de tallas por color | — |

En las cinco, lo que Felipe pidió y no cambia entre caras: el «sin foto» pesa lo mismo que la foto y nunca abre otra hoja; la búsqueda de
«¿Ya existe?» abre vacía y muestra los chalecos de esa categoría y marca (en el orden de `lib/recepcion-galeria-reglas.ts`); una sola forma de
crearla como nueva (el botón principal dice «Crear como nueva» y, al elegir una, «Sí, es esta»); el paso del precio sin la línea de margen,
sin «No sale en la web…» y sin «Todo listo…»; en «Llevar al stock» el costo y el precio ya vienen puestos, «Cambiar» los abre y recién ahí
aparece «¿Dónde vale?»; sin costo, la ficha lo dice con un chip («Sin costo»). Ningún dato se separa con «·».

## Lo que hay que saber al construir

- **Los datos son los del caso real** (Chaleco Camelia, Mia Rose, Chalecos, Tienda Lima, S M L, los cuatro colores, S/ 10.00, S/ 30.00,
  sugerido S/ 18.90). **Los otros doce chalecos, «Lucía C.» y la propuesta de S/ 29.90 son inventados** para la maqueta.
- **Las fotos son dibujos** (un chaleco en SVG con el color de la prenda): el repo es público y no lleva fotos reales. La prenda sin foto es
  `<SinFoto>`: el ícono de su categoría sobre su color.
- **5A pide la hoja `mediana` (576)**: hoy «Llevar al stock» es `angosta` (448) y la foto al costado no entra bien.
- **1b B cambia el título de la hoja** mientras se agrega; al volver, regresa a «Tallas y colores de Chaleco Camelia» (sin el «·» de hoy).
- **4 quita el `PieGuia` de «listo»**: la guía sigue diciendo qué falta, pero no escribe «Todo listo para crear la prenda».
- **En 4C la palabra «Sigue» se calla en escritorio** porque no cabe en la columna; el hilo queda. En el celular vuelve.
- Lo que Felipe pidió y no necesita maqueta (el costo que pasa a «Llevar al stock», la foto del conteo que llega a la prenda con la opción de
  la IA, imprimir las etiquetas de lo que ya entró y el interruptor «Imprimir rótulo de la prenda») se construye directo, sin esta página.
