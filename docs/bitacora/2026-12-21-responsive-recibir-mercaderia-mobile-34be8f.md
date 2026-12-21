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
pasa el modelo con lo contado a esa línea. La foto de la placa y la de «Cómo es» se tocan para verse en grande.
**6)** Bajo 520 px de hoja, la tabla de tallas pasa a una tarjeta por color, con el nombre entero y las tallas en dos columnas, sin
desplazarse de lado (`tablaEnTarjetas`). Cada − y + vibra y la casilla destella: verde al sumar y tinta al restar. El + y el − del dial y
«+5/+10» también vibran. **7)** Auditoría: la cabeza de cada categoría de la lista va en dos líneas (antes «Pol… 8 contadas · …»). Las
píldoras de la portada son una fila que se desliza. El estado repetido sobre la tarjeta del paso se esconde en el teléfono. Dos hojas
sin bajada ganan aire bajo el título, y «¿Pasó algo?» tiene botones a su medida. **8)** Los avisos de los envíos a medias de la portada
pasaron a botones chicos con el número y la flecha, sin frase.
Por qué así: casi todo era de diseño, no de datos. El aire lo ponía `PaginaEstable`, pensado para el mouse. La tabla se cortaba porque el
nombre del color se comía el ancho. Editar la marca o la categoría es pasar el modelo a otra línea del envío: lo hace la base en una
transacción (`mover_modelo_al_contar`, ver la entrada siguiente).
Felipe se lleva: probado en local a 375 px y a 1440 px, con el envío sin aviso ENV-001252. No se probó en un teléfono real, así que el
teclado, la vibración y la cámara o galería quedan por mirar ahí; el iPhone no vibra. Las pruebas de `lib/` pasan, con la huella de las
guías `recibir` y `recibir.envio.id` aceptada. `components/ui/PaginaEstable.tsx` es pieza compartida: con Dynamic, queda como tarea allá si
se quiere lo mismo.

## 2026-12-21 (Recibir en el teléfono: las 5 revisiones en paralelo y la función que mueve un modelo)
Qué hice: corrí en paralelo `/milimetro`, `/formidable`, `/chaos`, `tema:auditar` y `guias:recorrer` sobre Recibir a 375 y 1440 px, y
`focus` y `sugerir` sobre lo cambiado. El caos encontró lo grave: «Editar» pasaba un modelo a otra marca o categoría con dos guardados sueltos.
Un corte en medio lo perdía (8 → 5 contadas), un reintento lo contaba dos veces (8 → 11), y dos toques creaban dos líneas. Felipe eligió una
función en la base: `retail.mover_modelo_al_contar` (20261221224000) llama a `guardar_conteo_envio` en el destino y en el origen, en UNA
transacción. Elige el destino ella misma y, si se pide dos veces, responde `ya_estaba` sin escribir. Respeta lo contado sin modelo del
destino, y compara nombres sin espacios de más ni caracteres invisibles (`fn_clave_de_modelo`; la pantalla, igual en `normaliza`). Lo
prueba `pnpm pruebas:mover-modelo-al-contar` (12 casos, entre ellos «si la segunda escritura falla, la primera no queda»). La pantalla
no mueve mientras algo contado espera su guardado, y «Guardar» frena el doble toque con una ref. También arreglé:
- el error de hidratación de las filas que se deslizan (`suppressHydrationWarning`);
- «Editar» y «Es nueva» abrían el teclado solos en el teléfono;
- las opciones de «Ya la tenemos» medían 43 px;
- el latido del número usa ahora `--ease-cayla`;
- «Dejar para después» va en el pie solo en el teléfono;
- la isla tapaba lo enfocado con teclado (`scroll-padding-bottom`, WCAG 2.4.11);
- el ancla de la guía `recepcion.tallas` estaba repetida en el texto de carga;
- el paso «editar» de la guía va ahora después de la foto.
Por qué así: con dos guardados sueltos, un envío podía quedar con prendas perdidas o contadas dos veces, un estado imposible (principio 2).
Eso se corrige en la base, no en la pantalla. Llamar a `guardar_conteo_envio` dentro de la función mantiene sus reglas en un solo lugar.
Felipe se lleva: la función está en la base local y en su prueba, NO en producción: pegarla espera su OK (una parte, sin tablas ni
políticas). Las propuestas de `/formidable` que no apliqué: «¿Qué llegó?» que pregunte primero «¿ya la venden o es nueva?», la prenda más
arriba en el teléfono y el lápiz junto al nombre. Informes: `docs/milimetro/auditorias/2026-12-21-recibir-envio-telefono.md` y
`docs/formidable/recibir-envio-telefono.md`; el del caos, solo en local (`.chaos/informes/`).

## 2026-12-21 (Recibir en el teléfono: los detalles que no esperaban a Felipe)
Qué hice: arreglé lo que las revisiones dejaron y no pedía una decisión. Los blancos chicos con el dedo:
- el «⋯» redondo responde en 44 px, como «Volver» (`MenuAcciones`);
- los tachos de la lista: su regla de 44 px estaba escrita ANTES que la de base, que la pisaba (medían 28 y 32);
- la × de cada talla y «¿Llegó algo dañado?».
Los textos:
- «Contó Felipe» con el primer nombre;
- en la galería de a tres, la marca y el código en su línea;
- el resumen de la categoría en una sola línea;
- un texto largo sin espacios en el vacío de «Ya la tenemos» se parte y no desborda.
Además, el punto «Negro» en oscuro lleva el filo de la galería, y los dos pasos de la guía de `/recibir` que se saltaban a 375 px tienen su
versión del celular, anclada a la primera tarjeta.
Por qué así: casi todo era orden de reglas en el CSS, no medidas: tres veces una regla de teléfono quedó antes de su regla de base. Lo
compruebo midiendo en el navegador, no leyendo el CSS.
Felipe se lleva: lo medido a 375 px (tachos y × de 44, «⋯» de 44, cabecera en dos líneas, galería, vacío) y a 1440 sin cambios. Quedan para
él: «No se puede deshacer» + «Deshacer», la hoja de tallas sin «Listo», las tres propuestas de formidable y pegar la función en producción.
`MenuAcciones` es pieza que mira Dynamic: queda como tarea allá.
