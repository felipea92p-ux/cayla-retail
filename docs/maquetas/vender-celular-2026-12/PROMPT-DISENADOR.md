# Prompt para el diseñador: Punto de venta de CAYLA

Copia todo lo que está debajo de la línea. Adjunta las imágenes de `capturas/`.

---

Eres diseñador de producto. Vas a rediseñar el **Punto de venta** de CAYLA, una marca peruana de ropa con tiendas en Trujillo, Arequipa y Lima. Es
el sistema interno con el que el equipo de tienda cobra. No es la tienda online: el cliente final nunca ve esta pantalla.

Diseña primero el **celular (375 px de ancho)** y después la **computadora (1440 px)**. No quites funciones: puedes moverlas, agruparlas o cambiarles
el peso, pero todo lo que aparece aquí tiene que seguir siendo posible.

## 1. Quién la usa y cómo

- **Asesora, en el piso, con su celular.** De pie, con una mano y con un cliente delante. Escanea etiquetas y arma el ticket. Puede cobrar ella o
  mandar el ticket a la caja.
- **Quien está en la caja, con una computadora.** Usa pistola lectora, teclado y ticketera. Cobra lo suyo y lo que llega del piso.
- **Líder de equipo.** Además cierra la caja y ve otros módulos.

Nadie recibe capacitación: la pantalla se tiene que entender en 5 segundos. Lo que más importa es la velocidad y no equivocarse con el dinero.

## 2. El problema de hoy

En el celular, antes de poder escanear hay cuatro botones sueltos («Apartados», «Separé una dañada», «Más», «Va a la caja») y la venta del día. Ocupan
varias filas y compiten con lo principal. Hay dos botones negros («Escanear QR» y «Prenda sin registrar»), y debajo de «Ver catálogo» queda media
pantalla vacía.

**Lo que ya pidió el dueño:** que «Apartados», «Separé una dañada» y «Va a la caja» pasen adentro de «Más», y una mejor distribución.

## 3. El flujo principal

1. Abrir la caja (una vez al día).
2. Agregar prendas: escanear, buscar o elegir del catálogo.
3. Revisar el ticket: cantidades, cliente, bolsa, descuento, cupón.
4. Elegir quién atiende.
5. Cobrar: medio de pago y comprobante.
6. Entregar el vuelto y la boleta. Empieza otra venta.

Una venta simple debería sentirse como: escanear, ver ticket, cobrar, confirmar.

**Desvíos que ocurren a diario:** el cliente va a buscar otra prenda (ticket en espera), no hay su talla, la etiqueta no se lee, paga con dos medios, o se
va el internet.

**Otras formas de empezar un ticket:** abrir uno que mandaron del piso, retomar uno en espera, cobrar una proforma (cotización) o repetir una venta desde
el Historial.

## 4. Las pantallas

Las imágenes adjuntas son la pantalla de hoy, con datos de ejemplo. Cada archivo lleva el código de su pantalla (por ejemplo, `A3-venta-vacia`).
Muestran qué hay, no cómo tiene que verse. Las más altas (B6, C2, C7, D1c, D1d, D3 y E5) están
estiradas para mostrar más contenido: en el celular se desplazan. De A5 no hay imagen, y de E5 está solo el paso 1.

### A. Entrada

**A1. Caja cerrada.** Una persiana con un cartel «Cerrado» tapa el área de trabajo. Dice «Abre la caja para empezar a vender», datos del último cierre
y un solo botón: «Abrir caja». Con la caja cerrada no se vende ni se aparta.

**A2. Abrir caja (hoja).** Dice cuánto debería haber en el cajón. Dos opciones: «Conté y hay S/ X» o «Hay otro monto». Si no coincide, pide el
monto y qué pasó. También pide el responsable.

**A3. Pantalla de venta, ticket vacío.** Contiene:
- La sede y lo vendido hoy. Tocar la cifra abre las ventas del día.
- Los accesos: Apartados, Separé una dañada, Más e Impresión.
- **En el celular:** «Escanear QR», una lupa para buscar por nombre, «Prenda sin registrar» y «Ver catálogo» (empieza cerrado).
- **En la computadora:** un buscador que también recibe la pistola, «Prenda sin registrar» y el catálogo siempre abierto.

**A4. Pantalla de venta, con prendas.** En el celular aparece abajo una barra oscura con el número de prendas, el total y «Ver ticket». También sale si solo
hay tickets en espera. «Apartados» pasa a «Apartar» con el número de prendas y se lleva el ticket. En la computadora el ticket está siempre a la derecha.

**A5. Avisos que pueden aparecer arriba.** Diseña cómo conviven sin empujar todo hacia abajo:
- Ventas guardadas sin internet, que suben solas.
- Una venta guardada que no pudo subir, con «Descartar» y su confirmación.
- La prenda pedida a otra tienda llegó o no llegó, con «Avisar por WhatsApp» o «Avisar que no llegó».
- Se está cobrando una proforma, con «Soltar». Si venció, hay que confirmar que se cobra al precio de entonces.

### B. Agregar prendas

**B1. Cámara (pantalla completa, celular).** Visor para el QR, cerrar y linterna. Arriba, un interruptor de dos modos:
- **Al ticket:** cada lectura agrega la prenda. Abajo está la lista «Escaneadas», con cantidad, precio y quitar, y el total con «Ver ticket».
- **Existencias:** solo consulta. Muestra cuántas hay de cada color y talla, en el piso y en el almacén. No toca el ticket.

Estados: abriendo la cámara; agregada; ya está en el ticket («¿Sumar otra?», con opción de poner la cantidad); está en el almacén (con
«Agregar»); agotada; apartada para otro cliente; ya no hay más; sin precio; no encontrada; sin permiso de cámara; sin cámara.

**B2. Catálogo.** Interruptor «Solo con stock», que dice cuántos colores escondió; categorías en chips; y tarjetas de prenda. Cada tarjeta tiene foto,
nombre, precio, colores en puntos y tallas. Tocar una talla la agrega. Estados: con stock, solo en almacén, apartada, sin stock, máximo
alcanzado, sin foto, sin resultados.

**B3. Todo de la prenda (hoja).** Foto y precio. Una fila por color con todas sus tallas y cuántas hay. Tocar una talla la agrega y la hoja sigue abierta. Si
no hay su talla:
- Dice qué otra tienda la tiene y ofrece «Pedir y apartar para este cliente».
- «Anotar que no había», para que Compras lo sepa.

**B4. Pedir y apartar para el cliente (hoja).** Talla, tienda a la que se pide, nombres, apellidos, celular (opcional), nota (opcional) y quién atiende.
Explica qué pasa después: la otra tienda la aparta, viaja en el próximo envío y el sistema avisa cuando llega.

**B5. «¿La tienes en la mano?» (hoja).** Sale cuando el sistema cree que la prenda está en el almacén. Al confirmar, entra al ticket y queda
registrado que bajó al piso.

**B6. Prenda sin registrar (hoja larga).** Para la prenda que no se puede escanear. En orden:
1. Por qué se anota a mano: la pistola no la lee, no tiene etiqueta, el sistema dice que no hay, había cola, otro motivo.
2. Categoría, talla y color.
3. «¿Es alguna de estas?»: prendas parecidas del catálogo. Tocar una la agrega como venta normal.
4. Descripción (se arma sola) y precio cobrado. Si el precio se sale de lo usual, pide confirmarlo.

Mientras se llena, una etiqueta de muestra se va armando. Termina en «Agregar al ticket».

**B7. Bolsas (hoja).** Lista de bolsas con precio y cuántas quedan. Un toque la agrega.

### C. El ticket

En el celular es una hoja que sube desde abajo; en la computadora, la columna derecha.

**C1. Ticket vacío.** Mensaje corto y, si hay, la lista «Del piso».

**C2. Ticket con prendas.**
- Arriba: «Agregar cliente» (opcional) y «Agregar bolsa».
- Cada prenda: foto (celular), nombre, color, talla, cantidad con − y +, importe, descuento y quitar. Puede llevar precio anterior tachado, aviso de poco
  stock o una promoción de grupo («lleva 1 más y se arma»).
- En una tienda que también vende una marca aliada, algunas prendas preguntan «¿De quién sale?». Sin responder no se puede cobrar.
- Nota de la venta (opcional).
- Pie: «Descuento», «Cupón», subtotal, IGV, **total**, quién atiende, «Mandar a la caja», «En espera» y **«Cobrar S/ X»**.

El botón Cobrar, cuando está apagado, siempre dice qué falta.

**C3. Cliente (hoja).** Se busca por documento, celular o nombre. Si no está: registrarlo, o seguir sin cliente. Con DNI, el nombre se completa solo.

**C4. Cliente elegido, dentro del ticket.** Nombre, documento y si es miembro del club. Si es miembro: cumpleaños, puntos y «Usar puntos». Si no lo
es: invitarlo a escanear el cartel del club.

**C5. Usar puntos (hoja).** Elegir cuántos puntos se cambian por un descuento, de 100 en 100, y ver cuántos le quedan.

**C6. Código de cupón (hoja).** Escribirlo o escanearlo. Estados: válido, no válido, sin conexión. Muestra los cupones que ya tiene el cliente.

**C7. Descuento.** Pasos: ¿a qué prendas?, ¿cuánto? (porcentaje o soles) y ¿por qué? (cumpleaños, desperfecto, liquidación, cerrar la venta, otro). Si pasa
del 15 %, pide además un argumento escrito. Muestra en cuánto quedaría.

**C8. En espera.** Dejar un ticket en espera es un toque, sin preguntar nada. La lista muestra nombre, hora, prendas y total. «Retomar» o descartar. Si hay uno abierto, al retomar otro el actual pasa a espera.

**C9. Del piso.** Tickets que mandaron las asesoras, con quién y hace cuánto. «Abrir» o descartar.

**C10. Descartar un ticket.** Confirmación: no se puede deshacer.

### D. Cobrar

**D1. Cobro.** Dos pasos en una sola vista. En el celular va dentro de la hoja del ticket; en la computadora, sobre el catálogo.

*Paso 1, Pago:* seis medios (efectivo, tarjeta, QR, Yape, Plin, transferencia). Tocar uno cobra todo con ese medio. Tocar dos reparte el monto. Según
el medio aparece:
- **Efectivo:** «¿Con cuánto paga?», con billetes sugeridos, «Exacto» y otro monto. Debajo, el **vuelto en grande**, o cuánto falta. El
  efectivo se redondea hacia abajo a S/ 0.10.
- **Tarjeta o QR:** si la tienda tiene dos máquinas, con cuál se cobró.
- **Yape, Plin o transferencia:** si hay prendas de una marca aliada, a qué número o cuenta se pagó.

*Paso 2, Comprobante:* boleta, factura o nota de venta. Ninguno viene marcado. Una tienda puede tener solo algunos. La factura exige RUC; en la boleta el
documento es opcional. Con boleta o factura se puede anotar un celular para enviarla por WhatsApp.

Termina en **«Confirmar cobro S/ X»**, que dice qué falta si está apagado. Estado: «Procesando…».

**D2. Aviso al cobrar.** El vuelto en grande, cómo va la boleta y «Nueva venta». Estados de la boleta:
- En este equipo: imprimiendo, impresa, no salió (con «Reintentar»).
- En la caja: enviando, impresa, sigue en cola, no se pudo mandar (con «Reintentar»).

**D3. Venta registrada (hoja con detalle).** Sale cuando hay algo más que hacer: enviar la boleta por WhatsApp, una venta sin internet o una venta sin
comprobante. Total, vuelto, número de comprobante, pagos, cliente, imprimir y «Nueva venta».

**D4. No sabemos si se cobró.** Se cortó la conexión al confirmar. No se puede cerrar. Ofrece «Revisar si se guardó» o «Volver a intentar», y pide no entregar
las prendas ni cobrar de nuevo. Es la pantalla más delicada: tiene que dar calma y ser clarísima.

### E. Lo que rodea a la venta

**E1. Más de la tienda (hoja).** Lo vendido hoy; accesos a Caja, Cambios, Devoluciones, Historial y Proformas; y «Cerrar caja». Aquí entran
Apartados, Separé una dañada e Impresión. Cada persona ve solo lo que su rol permite: diseña también la versión con pocos accesos.

**E2. Ventas de hoy (hoja).** Total, avance de la meta y lista de ventas. Enlaces al Historial y a Caja.

**E3. Impresión de este equipo (hoja).** En qué equipo sale la boleta y si se imprime sola al cobrar. Hoy el botón también avisa «1 tuya en
cola» cuando una boleta espera en la caja. Si se esconde en «Más», ese aviso tiene que verse desde afuera.

**E4. Tickets sin cobrar (hoja).** Sale antes de cerrar la caja si queda alguno. Los que están en espera se pierden al cerrar; los del piso, no.

**E5. Cerrar caja (hoja, 3 pasos).** Contar el efectivo (directo o por billetes) y ver si cuadra, sobra o falta. Decidir cuánto se traslada y a dónde (caja
fuerte, banco u otro), y cuánto queda para mañana. Resultado final.

**Pantallas vecinas, fuera de este encargo:** Apartados, Cambios, Devoluciones, Historial, Caja y Proformas. Solo diseña cómo se llega a ellas.

## 5. Reglas que no se rompen

- **Un solo botón principal por pantalla**, el negro. El resto va más suave.
- **El dinero se confirma siempre a mano.** Nada se cobra solo.
- **Botón apagado, motivo a la vista.** Nunca un botón gris sin explicación.
- **Se guía sin asustar.** El siguiente paso se marca con una línea oscura al costado y la palabra «Sigue». El rojo queda para errores, montos que
  se restan y acciones que no se deshacen.
- **La pantalla no salta** cuando llega una prenda o cambia una cantidad.
- **Botones de 44 px como mínimo** en el celular. Lo que más se usa, al alcance del pulgar.
- **Poco texto:** un nombre y, como mucho, una línea de 8 palabras. La ayuda va detrás de un «?».
- **Palabras:** «cliente», «miembro», «sede» o «tienda», «colaborador». Nunca «clienta», «socia», «empleado» ni «sucursal».
- **No separar datos con puntos medios («·»).** Usa columnas, líneas o frases.
- **Modo claro y oscuro.**

## 6. Estilo visual

El sistema ya tiene identidad; se mantiene. Cálido, sobrio, de boutique. Superficies de **vidrio claro** sobre un fondo crema, sin tarjetas de beige
plano.

- **Colores:** crema `#F5F0E8` (fondo), papel `#FBF8F2` (superficies), tinta `#1A1A18` (texto y botón principal), arena `#E8E0D0` (líneas), verde
  `#48603F` (hecho), ámbar `#74501A` (atención), rojo `#B8412D` (muy poco).
- **Letra:** EB Garamond para títulos y montos grandes; DM Sans para el resto. Tamaños hasta 21 px: 13, 14, 16, 18 y 21. Nada por debajo de 13.
- **Esquinas:** 6, 10, 14 y 22 px. Botones en píldora.
- **Montos:** «S/ 279.80», con las cifras alineadas en columna.
- **Movimiento:** corto (200 a 500 ms), solo como respuesta a algo que tocó la persona. Sin rebote y sin animaciones en bucle.

## 7. Qué entregar

1. **Dos propuestas de la pantalla de venta en celular** (A3 y A4), distintas en su distribución. Explica en dos líneas qué gana y qué pierde cada una.
2. **El flujo principal completo en celular**, con la que recomiendes: A3, B1, A4, C2, D1 y D2.
3. **«Más de la tienda» (E1)** con todos los accesos y con pocos.
4. **Los momentos difíciles:** sin internet (A5), no sabemos si se cobró (D4), prenda en el almacén (B5), pago con dos medios (D1), botón apagado con su
   motivo (C2).
5. **La computadora:** pantalla de venta con ticket y cobro (A3, C2 y D1).
6. Las demás hojas, en una segunda entrega y con las mismas piezas.

Trabaja con datos inventados: por ejemplo, 2 prendas y un total de S/ 279.80. Si algo del flujo no te queda claro, pregunta antes de inventarlo.
