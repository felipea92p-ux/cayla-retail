## 2026-12-21 (Recibir en el teléfono: las 7 observaciones de Felipe con capturas)

Qué hice: Felipe recorrió Recibir en su teléfono y mandó capturas con 7 cosas, y una más al final. **1)** En el teléfono, Recibir y sus hojas
ya no dejan aire al fondo cuando algo se acorta (`<SinReservaEnCelular>` en su layout, `sinReservaPorZona`). En la computadora `PaginaEstable`
sigue reservando como siempre (ADR-0185). **2)** En «Ya la tenemos», las dos opciones van sin su frase y el buscador ya no abre el teclado
solo. Al tocarlo, el buscador sube al borde y el pie se aparta mientras se escribe; la galería va de a tres. **3)** El botón dice «Añadir
foto» y no lleva `capture`, así que el celular ofrece la cámara o la galería; lo mismo en «Cambiar foto» y en «Añadir fotos» de Fotos y
colores, que ya no dice «arrástralas». «Con el celular» se esconde en el teléfono. El dial queda centrado porque el paso abierto usa todo
el ancho. «Siguiente» es chico y va en la fila de la pista. **4)** «Crear la prenda» muestra su nombre junto al número, el botón ocupa todo
el ancho, y la flecha y «Dejar para después» van en una sola fila. Lo hecho («Contaste 1») baja a una segunda línea en vez de cortarse.
**5)** El lápiz abre «Editar» con el nombre, la descripción, la categoría y la marca (con «+ Marca nueva»). Cambiar la categoría o la marca
pasa el modelo con lo contado a esa línea (`moverModeloNuevo`). La foto de la placa y la de «Cómo es» se tocan para verse en grande.
**6)** Bajo 520 px de hoja, la tabla de tallas pasa a una tarjeta por color, con el nombre entero y las tallas en dos columnas, sin
desplazarse de lado (`tablaEnTarjetas`). Cada − y + vibra y la casilla destella: verde al sumar y tinta al restar. El + y el − del dial y
«+5/+10» también vibran. **7)** Auditoría: la cabeza de cada categoría de la lista va en dos líneas (antes «Pol… 8 contadas · …»). Las
píldoras de la portada son una fila que se desliza. El estado repetido sobre la tarjeta del paso se esconde en el teléfono. Dos hojas
sin bajada ganan aire bajo el título, y «¿Pasó algo?» tiene botones a su medida. **8)** Los avisos de los envíos a medias de la portada
pasaron a botones chicos con el número y la flecha, sin frase.
Por qué así: casi todo era de diseño, no de datos. El aire lo ponía `PaginaEstable`, pensado para el mouse. La tabla se cortaba porque el
nombre del color se comía el ancho. Editar la marca o la categoría es pasar el modelo a otra línea del envío. Por eso primero entra a la
otra y después sale de la suya: un corte en medio lo deja repetido y a la vista, nunca perdido. `onAgregar` guarda la suma de lo separado,
y para todo lo de antes (modelos en 0) eso sigue siendo 0.
Felipe se lleva: probado en local a 375 px y a 1440 px, con el envío sin aviso ENV-001252. No se probó en un teléfono real, así que el
teclado, la vibración y la cámara o galería quedan por mirar ahí; el iPhone no vibra. Las pruebas de `lib/` pasan, con la huella de las
guías `recibir` y `recibir.envio.id` aceptada. Quedan sin correr `/milimetro`, `/formidable`, `/chaos`, `tema:auditar` y
`guias:recorrer`. `components/ui/PaginaEstable.tsx` es pieza compartida: con Dynamic, queda como tarea allá si se quiere lo mismo.
