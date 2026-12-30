# Recibir mercadería en tres toques

Maqueta navegable (29 de diciembre de 2026). Abre `recibir-tres-toques.html` (todo en un archivo) o `index.html` (los archivos sueltos, para editar); no necesita servidor ni guarda nada. La barra de arriba salta a cada momento, y cambia entre computadora y celular, claro y oscuro. En un teléfono esa barra sale del botón «Maqueta».

**Estado:** aprobada por Felipe el 29 de diciembre de 2026 («Hay que empezar a implementarlo», todo en un solo PR; ADR-0781).

## La idea

1. **¿Cuál es?** Foto, búsqueda o etiqueta. Si no está en el catálogo, «Es nueva» se crea ahí mismo.
2. **¿Cuántas?** Toca el «+» de la talla (suma 1, 6 o 12) o escribe el número. El total sale solo.
3. **Al stock.** El costo y el precio se escriben ahí mismo, con el último al lado. Un solo botón.

Cerrar es una pregunta: «¿La caja quedó vacía?». Los envíos que ya están completos se cierran juntos.

## Por qué aguanta mucho volumen

Botón «Mucho volumen» de la barra: 64 envíos abiertos, uno de 212 modelos y 2,142 prendas, y una blusa con 10 tallas.

- **Un campo, no una fila de botones:** categoría, marca, color, talla, persona, motivo y filtros se eligen en la misma lista con buscador; en la pantalla queda solo lo elegido.
- **La lista del envío no crece:** lo que falta va arriba, lo contado se junta por categoría y de 20 en 20.
- **El tablero crece solo con lo que llegó:** los demás colores del modelo esperan abajo, chicos; con más de 4 tallas toma todo el ancho y las tallas quedan fijas al bajar.
- **La portada muestra 12 envíos por vez** y junta en un botón los que ya están completos.

## El costo y el precio se escriben siempre

La caja sale vacía y lo último queda debajo: «La última vez S/ 26.00, el 3 de diciembre» y «Hoy se vende a S/ 59.90». Si no cambió, un toque: «Costó igual», «Queda igual». Sin los dos, no entra al stock, y el botón dice qué falta. Es la misma regla de `docs/milimetro/costo-de-antes-al-recibir.md` (otra rama), con una diferencia: allá el costo es opcional. Felipe decidió el 29 de diciembre de 2026 que en esta pantalla no: sin costo y precio no se puede llevar al stock.

Un costo muy lejos del último pregunta antes de seguir. Un precio distinto dice dónde vale. Si no todas cuestan igual, «Distinto por color o talla».

## Escribir la cantidad

Toca el número de la talla y escribe; Enter pasa a la siguiente y, al final, al costo. Vacía o contada, cada talla mide lo mismo y el «+» no se mueve, para poder tocarlo seguido.

## Todos los colores

«Todos», al final del campo: los 107 colores lisos registrados, en círculos por familia. Los combinados no salen en la carta (ADR-0649).

## Combinar colores (ADR-0643 y ADR-0649)

«Color» y ahí «Combinar»: primero el que más se ve, después de 1 a 3 que lo acompañan, sin abrir otra ventana. También se puede escribir «negro con crema» en el buscador. La mezcla es un solo color de la prenda, con su stock aparte.

**En el celular, dos caras a la vista: «Contar» y «Registradas».** Antes la lista quedaba detrás de la flecha de volver y nada lo decía. «Registradas» lleva cuántas prendas ya entraron al stock; ir y volver no cambia lo que se está contando. En un envío cerrado son «Resumen» y «Registradas».

**Lo contado a medias no se pierde.** Si se toca otra prenda, «Otra prenda» o se sale del envío, la que se estaba contando espera arriba de la lista, en «Contando», con sus cantidades, su costo y su precio. Con una así no se puede cerrar el envío: primero se lleva al stock o se quita.

**El botón dice «Sin aviso», como hoy** (Felipe, 29 de diciembre de 2026). Abre una hoja corta: quién cuenta y «Empezar a contar». Si hay una compra en camino, lo dice ahí mismo y se abre desde esa línea, para que no entre dos veces (ADR-0636); si no hay, no sale nada. Lo que Compras mandó se abre desde «En camino», en la portada, y se cuenta contra su lista. Se quitaron «Viene con factura» y «Es mercadería en consignación»: no se usan y confunden. La foto de la factura sigue en «⋯», «Papeles de la compra».

## Cada función de hoy y dónde quedó

La hoja «Todas las funciones» de la barra lleva a cada una.

**La prenda**

| Hoy | En la maqueta |
|---|---|
| Eliminar una prenda | «Quitar», arriba de la prenda, o en su «⋯» de la lista |
| Cambiar la foto | Toca la foto. Tomarla, de la galería o con el celular |
| Foto de cada color | Toca la foto del color |
| Quitar el fondo de la foto | En la misma hoja de la foto |
| Editar nombre, categoría y marca | El lápiz junto al nombre |
| Tejido y patrón | A la vista al crear, con su muestra y «Todos» (Felipe 2026-12-30; en la maqueta iban en «Más datos») |
| Temporada, etiquetas y detalle | «Más datos», al crear y al editar |
| Es otra prenda | Debajo del nombre |
| Anotar algo | «Nota», arriba de la prenda |
| Ver lo que anotó Compras | Debajo del nombre, si hubo aviso |
| Crear una prenda nueva | «Es nueva», y avisa si ya existe |
| Crear una marca o un proveedor | Se escribe en el buscador del campo |
| Igual que la anterior | Arriba de la prenda nueva |

**Contar**

| Hoy | En la maqueta |
|---|---|
| Escribir la cantidad | Toca el número de la talla y escríbelo |
| Agregar o quitar colores | «Color», con buscador, o la «×» de cada uno |
| Combinar colores | «Color» y ahí «Combinar», o escribe «negro con crema» |
| Ver todos los colores | «Todos», al final del campo o junto al buscador |
| Crear un color nuevo | Se escribe en el buscador de colores y eliges el tono |
| Agregar o quitar tallas | «Tallas», o la «×» de cada una |
| Llegó dañada, con o sin arreglo | «Dañada», en las tallas |
| Llegaron todas las avisadas | El visto de cada fila |
| No llegó nada | En el «⋯» de la fila |
| Poner en cero | En el «⋯» de la prenda |
| Dejar tallas o prenda para después | En el «⋯» de la prenda |
| Contar sin decir cuál es | Debajo de las parecidas |
| Contar entre varias personas | La fila dice quién la tiene |
| Buscar, filtrar y ordenar | Arriba de la lista. También por categoría |

**Costo, precio y etiquetas**

| Hoy | En la maqueta |
|---|---|
| Escribir el costo y el precio | Abajo, siempre a la vista, con el último al lado |
| Aviso de costo raro | Al escribir un costo muy distinto |
| Distinto por color o por talla | Junto al precio, o en el «⋯» de la prenda |
| Solo esta sede o todas | Al escribir un precio distinto |
| Llevar con o sin imprimir | El botón «Etiquetas» antes de llevar |
| Elegir cuántas etiquetas | En la prenda que ya entró |
| Corregir lo que ya entró | «Corregir», y dices qué quedó mal |
| Bajar al piso o ajustar stock | En el «⋯» de la prenda que ya entró |
| Dueño de la prenda | Igual que hoy: solo sale en sedes compartidas |

**El envío**

| Hoy | En la maqueta |
|---|---|
| Proveedor y guía, con motivo | «⋯» del envío |
| Papeles de la compra | «⋯» del envío |
| Recibir sin aviso | «Sin aviso», arriba en la portada |
| Abrir la compra en camino | En la portada, «En camino» |
| Etiquetar las prendas de BHKM (ADR-0751) | «Prendas de BHKM», arriba en la portada. Abre su pantalla de hoy, sin cambios |
| Aviso de un traslado que viene de otra sede | Igual que hoy: sale solo cuando viene uno |
| Envío a medias de otra sede (líder) | Igual que hoy: su botón sale solo cuando hay uno |
| Cancelar la recepción | «⋯» del envío, si nada entró al stock |
| Qué faltó y qué sobró | Al cerrar |
| Historial | «⋯» del envío |
| Lo pendiente de un envío cerrado | «Hacer ahora», al abrirlo |
| Reabrir | Al abrir uno cerrado |
| Filtrar envíos y ver todo lo recibido | En la portada |

## De dónde sale

Consulta de solo lectura a producción, Tienda Trujillo, 29 de diciembre de 2026: 18 envíos abiertos, 13 ya completos en el stock (2,663 prendas), 2 vacíos y 3 con algo pendiente (31 prendas). Lo habitual (mediana de 462 tandas) es 7 prendas en 5 combinaciones de color y talla, y 8.3 minutos por modelo.

## Qué es inventado

Marcas, personas, costos, precios, las fechas de la última compra, el envío en camino y qué prenda vino en cada envío. La búsqueda por foto, tomar la foto y «Quitar fondo» están simulados. «Bajar al piso» y «Ajustar stock» solo dicen adónde llevan. El dueño de la prenda no se dibujó: hoy solo sale en sedes compartidas y Trujillo no lo es. Las fotos ya eran públicas en `docs/maquetas/tienda-navidad-2026-12`.

## Lo que decide Felipe antes de construir

- Contar tocando tallas reemplaza al dial del total (revisa ADR-0645 y ADR-0699).
- Quién puede cerrar varios envíos juntos (ADR-0752 dejó abierto el cierre automático).
- Si vale la pena la búsqueda por foto con IA: cuesta por foto y necesita la llave de OpenAI (ADR-0659).
- Si desde Recibir se puede editar una prenda que ya está en el catálogo: hoy solo se edita lo creado al contar.
- Qué hacer con los dos envíos vacíos, ENV-000034 y ENV-000016.

## Archivos

`datos.js` (catálogo y envíos), `app.js` (pantallas), `funciones.js` (listas con buscador, menús, hojas y acciones), `estilos.css` (los colores y el vidrio del ERP), `armar.mjs` (vuelve a generar `recibir-tres-toques.html`, 1 MB, después de editar).
