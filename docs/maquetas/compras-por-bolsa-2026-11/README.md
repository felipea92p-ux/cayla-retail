# Compras por bolsa (maqueta, 2026-11-27)

**Pedido de Felipe:** «está siendo un poco tedioso para compras registrar todo, y en recibir mercadería lo están haciendo sin aviso». Y
después: «como todo llega en un fardo, a veces identificar qué bolsa pertenece a qué proveedor es complicado; también conocer el precio de
venta es otro problema, y el costo». Eligió mirar el camino A («cada bolsa lleva su código») en maqueta antes de aprobarlo.

**Estado:** solo la maqueta (`index.html`, se abre en el navegador; botón «Claro / oscuro» arriba). No hay código ni migración. Espera el
OK de Felipe.

## Lo que se midió (producción, solo lectura, 2026-11-27; las cifras quedan en la conversación, el repo es público)

- Compras registra en tandas, días después de pagar, para ponerse al día.
- La mercadería llega antes que el registro: la tienda abre casi todo «sin aviso» y ya anota proveedor y costo por su cuenta.
- Después alguien une a mano cada papel con lo recibido (`compra_papel_llegadas`, ADR-0636).
- «Mandar a la tienda» (`mandar_compras_a_tienda`) es un paso aparte que también queda pendiente.

## La propuesta (en la maqueta)

1. **Compras, al pagar (celular):** foto del ticket, marca, el total del ticket, si se paga ahora o después (con «Ahora», lo pagado viene igual al total y se puede cambiar; abajo dice cuánto queda pendiente de pagarle a ese proveedor, que pasa a «Por pagar» como hoy), cuántas prendas, tienda, tipo de papel y el número del
   sticker pegado en la bolsa. Una bolsa, una tienda. No se escribe nada por prenda ni el precio de venta; la serie y el número del papel
   salen de la foto después.
   **Varias tiendas (Felipe 2026-11-28):** «¿A qué tienda va?» acepta una o varias. Con varias aparece «¿Cuánto va a cada tienda?»:
   prendas, monto (se reparte solo por prendas y se corrige si el ticket trae precios distintos) y el sticker de cada bolsa; la suma tiene
   que dar el ticket. Sale una bolsa por tienda, cada una con su parte; el papel y el pago son uno solo.
2. **La tienda ya la ve:** al guardar, la bolsa aparece en Recibir como «Por salir».
3. **Un solo fardo al final del día (Felipe 2026-11-28):** Compras cierra las compras del día con «Mandar el fardo»; todas las bolsas
   van juntas, con el número de guía si lo hay, y pasan a «En camino». Si se olvida, la tienda igual sabe qué viene.
4. **Recibir mercadería casi igual (Felipe 2026-11-28: «no quiero que con el cambio se confundan»):** la maqueta muestra capturas
   reales de la pantalla de hoy (ERP en local, datos de prueba, 1024 px) con un interruptor «Hoy / Con las bolsas». Cambian solo tres
   cosas: (1) el fardo aparece en la lista como una fila más, con su «Recibir», antes de llegar; (2) en el contador, una franja con las
   bolsas del fardo: se toca la que se cuenta y lo contado queda de su proveedor («0412 Kero 22 de 24»), en vez de elegir el proveedor a
   ciegas; (3) en cada modelo, quien cuenta escribe el costo mirando «Ver el ticket» (viene con el promedio de la bolsa y dice cuánto falta repartir). El conteo, las categorías, los precios, cerrar, las
   etiquetas y «Nos debe» no cambian.
   (4) Al cerrar la bolsa, la misma «Revisa y cierra» de hoy compara lo contado con lo que dice la bolsa (22 de 24) y pregunta qué pasó
   con las que faltan: «No vino del proveedor» (queda en «Nos debe» con lo que sobró del ticket), «Se perdió en el camino», «Vino en otra
   bolsa» u «Otro».
   **Prueba ciega (2026-11-28, dos rondas, compradora y colaboradora simuladas):** la primera trabó en el fardo de AQP, el pago parcial, la
   deuda y capturas que se contradecían; la segunda, en el costo con faltantes y dónde decir lo que falta. Todo corregido en la maqueta.
5. **Ticket repartido entre tiendas:** cada tienda recibe su bolsa con su parte (prendas y lo que costaron) y quien cuenta escribe el costo de cada modelo mirando el ticket; lo que costó su bolsa le dice cuánto debe sumar.
6. **Sin aviso:** la hoja de hoy se queda igual, para una bolsa sin sticker.

Referencias conocidas: «agregar un gasto» de las apps de rendición de gastos (la foto primero) para Compras; «Recibir un traslado» de
Shopify y la etiqueta de caja de un almacén para la tienda.

## Lo que decide Felipe

1. **El número de la bolsa:** sticker numerado (recomendado) o escrito con plumón.
2. **Costo de cada modelo — decidido (Felipe 2026-11-28): lo escribe la tienda al contar,** mirando la foto del ticket. Compras solo
   apunta el total. Viene lleno con el promedio de la bolsa, dice cuánto falta repartir y, al cerrar, avisa si los costos no suman el
   ticket. Medido: más de la mitad de los tickets traen prendas a precios distintos, así que el promedio solo no basta.
3. **Si un día hay bolsas para dos tiendas:** un fardo por tienda (recomendado) o un solo fardo que TRU reparte con un traslado.
4. **Ajustes al dibujo.**
