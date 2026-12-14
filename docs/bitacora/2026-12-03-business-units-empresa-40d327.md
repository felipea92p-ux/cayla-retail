## 2026-12-03 (El Taller como unidad de negocio: ya le vende a las tiendas, pero sin ingreso)
Qué hice: investigué qué es una unidad de negocio (centros de costo, ingreso, utilidad e inversión), cómo se fija y cuándo se reconoce un precio interno, qué pide la norma peruana (NIC 2, art. 20 de la LIR, PCGE, guía de remisión entre establecimientos) y cómo costea un taller de confección. También medí en producción, solo lectura, cómo el ERP trata hoy al Taller. Informe en `docs/investigacion/2026-12-03-taller-unidad-de-negocio/reports/El Taller como unidad de negocio.md`. La primera versión partía de una premisa equivocada sacada de P-01 y D-31 («el Taller no fija precio ni compra su tela»). Felipe la corrigió el mismo día y el informe se rehízo.
Por qué así: el Taller fija el precio de sus prendas, elige qué fabricar, compra sus insumos y define su plantilla, así que es un centro de utilidad de verdad. Ya le vende a las tiendas: en noviembre entraron 299 prendas por Recibir mercadería con el proveedor «CAYLA SAC», y su precio se volvió el costo. Pero la fila del Taller no registra ese ingreso y sí gasta su planilla, así que el consolidado cuenta dos veces la confección de esas prendas, unos S/ 4,400 en noviembre (acotado, no medido).
Felipe se lleva: lo que falta no es inventar un ingreso, sino completar una venta que ya existe a medias. Eso es registrar el ingreso al recibir en la sede, tener una sola puerta para la prenda del Taller (hoy son dos: Producción y Recibir) y quitar del consolidado el margen de lo que sigue sin venderse en tiendas. La opción A espera su respuesta y la del contador. No se construyó nada.

## 2026-12-04 (Felipe respondió las 13 preguntas del Taller)
Qué hice: le pasé a Felipe las 13 preguntas del informe en tandas y anoté sus respuestas en la §8 del informe y en el backlog. Lo sensible de SUNAT (qué locales están declarados como anexos) quedó fuera de este repo público.
Por qué así: cada respuesta cambia lo que se construye. El Taller decide también el reparto, sus máquinas y su local, así que es un centro de inversión, y la decisión 8 de ADR-0730 («Felipe aprueba el reparto») queda vieja. Las 299 prendas de «CAYLA SAC» no pasaron por una orden porque registrarla es tedioso y la gente del Taller trabaja desde el teléfono sin conocer el sistema.
Felipe se lleva: dos pedidos nuevos para cuando se construya la opción A: que el sistema le proponga el precio de cada prenda terminada (con lo gastado en la orden y el promedio de prendas parecidas) y que todo el Taller funcione primero a 375 px y con pocas palabras. Siguen pendientes elegir A, registrar el alquiler de octubre y noviembre (S/ 4,200) y la reunión con el contador.

## 2026-12-04 (Opción A, actividad 1: el precio del Taller por modelo, con sugerido)
Qué hice: Felipe aprobó la opción A con sus 9 actividades y las reglas del dinero (gasto fijo repartido en un mes normal, margen inicial de 10 %,
el Taller cambia el precio cuando quiera con su porqué, y lo fija todo el que usa Producción). Construí la actividad 1. La base gana una tabla de
precios del Taller que solo agrega filas, los parámetros del Taller (mes normal, margen y alias) y tres funciones. La página de la orden gana la
tarjeta «Precio del Taller» y una hoja que sugiere el precio y se abre sola al guardar un lote en el almacén. ADR-0733.
Por qué así: el precio del Taller hoy solo existe cuando una tienda lo anota al recibir, sin historia y sin orden. Guardarlo por modelo, con quién,
cuándo, desde qué orden y con qué sugerido, es la base de las actividades 2 a 4 (el traslado con precio, el ingreso del Taller y el consolidado sin
margen de más). La hoja es de un solo campo, porque la gente del Taller la usa desde el teléfono y sin conocer el sistema.
Felipe se lleva: probado en local (42 casos en Postgres, con la carrera de dos personas a la vez; 30 en la web; la pantalla a 375 px y en oscuro).
El SQL se pega con el de las otras actividades, al final y en orden (Felipe 2026-12-04), y antes de fusionar: la web sin la base diría «No pude
leer el precio» en cada orden terminada; la base sin la web no molesta.

## 2026-12-04 (Opción A, actividad 2: lo que sale del Taller lleva su precio y su costo real)
Qué hice: cada línea de un traslado que sale del Taller hacia una tienda, de un modelo que el Taller cosió, guarda ahora el precio vigente del
Taller y el costo real de esas prendas. Sin precio, la caja no sale: el formulario lo avisa en la línea y «Poner precio» abre la hoja de la
actividad 1 sin salir del traslado. El reverso del pase dice cuánto vale la caja al precio del Taller y, a quien ve los costos del Taller,
cuánto le costó. Migración `20261204175000`, ADR-0733 (decisiones 8 a 12).
Por qué así: Felipe eligió «Se frena y lo pone ahí» y «Promedio de sus órdenes». El precio se congela en la línea porque es lo que la tienda
recibe, y la actividad 3 va a contar el ingreso del Taller con ese precio. El costo real es el mismo que el ERP lleva para esa prenda (el
promedio ponderado de ADR-0067, sin las órdenes revertidas), así que el pase, el margen de la tienda y el consolidado usan una sola cifra.
Felipe se lleva: probado en local (33 casos en Postgres, 37 con la carrera; las pruebas de traslados de antes siguen en verde; toda la web en
verde; la pantalla a 1440 px, a 375 px y en oscuro). Al pegar esta migración, los 3 modelos que el Taller cosió y hoy tiene en su almacén
(139 prendas, medido en producción el 2026-12-04) no salen hasta tener precio: se les pone desde la página de su orden.

## 2026-12-04 (Opción A, actividad 3a: el Taller y la tienda, cada uno con su costo)
Qué hice: una prenda tiene ahora dos costos. Lo que está en el Taller vale lo que le costaron sus órdenes, en un libro propio que solo agrega
filas; lo que está en una tienda, su costo de tienda de siempre. El cierre de una orden promedia en el costo del Taller y una compra en el de
tienda, sin mezclarse. Una caja que cruza entre los dos entra a su destino con lo que costaba al salir, así que el valor total no cambia.
Existencias, el balance, el conteo, las pérdidas, el diario y el estado de resultados valen cada sede a su costo. Migración `20261204202000`,
ADR-0734 (cambia ADR-0067 y la decisión 10 de ADR-0733).
Por qué así: Felipe eligió «Dos costos». Con uno solo, 60 casacas compradas a S/ 64 en Lima y 20 cosidas a S/ 18 pasaban a costar S/ 52.50 en
todas partes, y en la 3b el precio del Taller se habría mezclado con el costo de sus propias órdenes. El costo del Taller se separa solo cuando
el de tienda cambia (al pegar no se copia nada), y los meses pasados no cambian.
Felipe se lleva: probado en local (41 casos y 5 mutaciones; 13 pruebas de antes ajustadas; la lista completa sin rojos nuevos; en el navegador,
una compra de 10 faldas en Lima ya no cambia lo que vale el Taller). Antes de pegar hay que integrar el PR #2098, que reescribe la misma
reversión del cierre (ADR-0734, «Choque con el PR #2098»). La web no cambia.

## 2026-12-04 (Opción A, actividad 3b: el Taller cobra su precio cuando una tienda recibe su caja)
Qué hice: cuando una tienda recibe una caja del Taller con precio, la prenda entra a su costo a ese precio, como una compra. El diario asienta la
venta del Taller y lo que le costó, y la entrada en la tienda, el día en que recibe y por lo que llegó. Una columna nueva del estado de
resultados, «Venta interna», resta esa venta en CAYLA, porque CAYLA no se vende a sí misma. En la web, Estados financieros, el Resumen,
Escenarios y «A dónde va la plata» suman bien la columna nueva, y se corrigieron las frases que decían «el Taller no vende». Migración
`20261204224000`, ADR-0734 (decisiones 13 a 20).
Por qué así: Felipe eligió «Dos costos»: lo que está en una tienda vale al precio del Taller. Cada sede cuadra sola con una cuenta puente (1699),
así el Taller tiene por fin su venta y su costo, y CAYLA no cambia sus ventas. La venta va a una cuenta de gestión (7019) y no a la 7012, que
queda para cuando el Taller le venda a alguien de afuera.
Felipe se lleva: probado en local (27 casos en Postgres y 4 mutaciones; la lista completa sin rojos nuevos; toda la web en verde). En el navegador, Trujillo recibió una caja de 4 blusas a S/ 32: el Taller vendió S/ 128 que le
costaron S/ 86, «Venta interna» los restó y el Resumen del Taller pregunta «¿Cuánto te deja el Taller?». La 3b no se pega sola, va con la actividad 4:
sin ella CAYLA gana de más el margen de lo que las tiendas no vendieron (S/ 42 en esa caja), y la renta del año lo contaría. Una falla que vuelve al
Taller todavía no revierte la venta: es la 3c.

## 2026-12-04 (Opción A, actividad 3c: una falla vuelve al Taller y le resta lo que cobró)
Qué hice: en Dañadas, una prenda que llegó del Taller con precio tiene ahora «Devolver al Taller». La saca de la cuarentena de la tienda y la
manda al Taller en una caja propia, marcada «Falla» en Traslados, con la falla en su nota. El Taller la cuenta a ciegas, como toda caja, y al
recibirla el diario le resta la venta y su costo por lo que llegó. La prenda vuelve al Taller a lo que le costó, y si la caja se anula, vuelve a
Dañadas. Migración `20261205003000`, ADR-0734 (decisiones 21 a 28).
Por qué así: Felipe eligió «Devolver al Taller». Una caja común no servía: no lleva precio, cruza al costo de tienda y el Taller contaba el viaje
dos veces. La vuelta deshace primero la caja más nueva (lo que queda en la tienda es lo último que llegó), sin restar nunca más prendas de una caja
de las que trajo. La tienda la da de baja a lo que valía en ella al salir, un dato que se congela en ese momento.
Felipe se lleva: probado en local (56 casos en Postgres, 14 mutaciones y una carrera con dos sesiones; tres pruebas de antes aprendieron la 3c; toda
la web en verde). En el navegador, Trujillo devolvió 1 blusa de S/ 32: el Taller la recibió y sus ventas de diciembre bajaron de 128 a 96. Queda
una decisión suya: en el Taller, la prenda con falla entra a su stock sin nada que la distinga de una buena (backlog).

## 2026-12-05 (Opción A, antes de la actividad 4: las líneas del Balance)
Qué hice: la cuenta de prendas que tiene CAYLA a una fecha, en cada tienda y viajando, sale ahora de una sola función, por prenda y sede. El
Balance la lee y la valoriza igual que antes: ninguna cifra cambia, a ninguna fecha. La cuenta acepta una lista de prendas, que es lo que
pedirá la actividad 4. Migración `20261205151000`, ADR-0734 (decisiones 29 y 30).
Por qué así: la 4 quita del consolidado el margen del Taller en lo que las tiendas no vendieron, y para eso necesita esa misma cuenta, por
prenda. Copiarla dejaba dos cuentas de lo mismo, y el próximo cambio de regla (como cuando entró CLAURE) habría arreglado solo una. La lista
salió de medir producción: contar todas las prendas al 1 de octubre toma 8.7 s, casi todo en preguntar si cada movimiento es de CLAURE. Con 30
prendas toma 86 ms.
Felipe se lleva: probado en local (19 casos y 4 mutaciones: el Balance da lo mismo antes y después a cuatro fechas; 2 casos nuevos con lo de
CLAURE; cinco pruebas de antes aprendieron la nueva capa; la lista completa sin rojos nuevos). La web no cambia. Se pega con la 3c y la 4, en
la misma ventana. El Balance a una fecha pasada ya tarda esos 8.7 s hoy, desde antes de este cambio: va como tarea aparte.

## 2026-12-07 (Opción A, actividad 4: el consolidado quita el margen del Taller en prendas sin vender)
Qué hice: CAYLA ya no cuenta como ganancia el margen que el Taller cobra por prendas que las tiendas todavía no venden. Cuando una caja con
precio entra a una tienda, la base anota cuánto de su costo es margen del Taller y lo promedia igual que el costo. En Estados financieros,
«Venta interna» resta ese margen; en el Balance, una línea dentro de «Mercadería y telas» lo quita; en Patrimonio, la ganancia del mes lo
descuenta. El diario y los libros de cada sede no cambian. Migración `20261205152000`, ADR-0734 (decisiones 31 a 34).
Por qué así: desde la 3b, una tienda que recibe 10 prendas a S/ 30 que al Taller le costaron 18 las tiene a 30, y el Taller ya ganó 120 sin que
CAYLA venda nada: sumando las columnas, CAYLA se ganaba plata vendiéndose a sí misma. El margen se anota al recibir, y no se calcula al leer,
porque el promedio del costo lo mezcla con lo que ya había y después no se puede separar. En la web, «Venta interna» cierra la cuenta de CAYLA
pero no es una sede: no entra a la frase «ninguna sede pierde».
Felipe se lleva: probado en local (31 casos en Postgres, con mutaciones; las pruebas de antes que tocaban el consolidado lo aprendieron; la lista
completa sin rojos nuevos; toda la web en verde). En el navegador, con 20 prendas cosidas a 18, 10 enviadas a Lima a 30 y 4 vendidas a 150,
«Venta interna» deja −72, el margen de las 6 que Lima no vendió, y CAYLA queda en sus ventas menos el costo real. Auditoría al milímetro sin
hallazgos del cambio. Se pega con la 3b, en la misma ventana, después de publicar la web.

## 2026-12-07 (Opción A, actividad 3d: la cuarentena del Taller)
Qué hice: la prenda que una tienda devuelve al Taller por falla ya no entra a su almacén como una buena. Entra a la cuarentena del Taller, un
lugar de su almacén que nace con la primera falla, con una fila por prenda. Nada la saca de ahí (ni una caja, ni una venta, ni un ajuste) hasta
que alguien de Producción la marca «Se arregló» (vuelve al almacén del Taller con el mismo costo) o «Dar de baja» (sale como dañada que se botó,
y la pérdida es del Taller, a lo que le costó). En Producción ▸ Órdenes, un aviso que solo aparece cuando hay algo que decidir abre la hoja
«Prendas con falla»: la prenda, la tienda, la caja y lo que dijo la tienda. Migración `20261207171000`, ADR-0734 (decisiones 35 a 41).
Por qué así: desde la 3c la falla vuelve al Taller y le resta la venta, pero entraba a su stock y la próxima caja podía llevarla otra vez a una
tienda, con precio nuevo, sin que nadie la hubiera arreglado. La cuarentena es un lugar y no una marca en la prenda porque el stock por lugar ya
existe: lo que está ahí no está en el almacén, y un solo candado en los movimientos frena todo lo que la saque sin pasar por una de las dos
respuestas, venga de la pantalla que venga.
Felipe se lleva: probado en local (46 casos en Postgres y 12 mutaciones; dos sesiones a la vez sobre la misma prenda dejan una sola salida; la
lista completa, 547 pruebas, encontró dos huecos que se cerraron; las pruebas de la lógica de la pantalla). En el navegador, a 1440 y a 375 px:
auditoría al milímetro sin hallazgos del cambio, la guía interactiva al día y el caos con la semilla 734 (22 ataques resistidos, ningún estado
imposible). El caos encontró que el mismo «Se arregló», llegado dos veces a la vez, decía «ya se resolvió» en vez de lo ya hecho (la base
quedaba bien). Felipe pidió arreglarlo y quedó el mismo día: la base mira la marca con la prenda ya tomada, como la 3c, y la confirmación
manda un solo pedido. También pidió que «Dar de baja» diga cuánto pierde el Taller a quien ve costos: dice «Sale del Taller como pérdida de
S/ 18.00.», la misma cifra que la baja anota, y la ve quien ya ve los costos de la orden, que es quien ve esta lista (decisión 42). Se pega
en la misma ventana que la 3c, que no va sin ella.
Y pasó por `/formidable` (`docs/formidable/produccion-ordenes-fallas.md`): leyes 8,1 y oficio 9. Una prueba ciega en el celular, sin
el repo, la terminó en 3 toques (el mínimo) y sin errores. Encontró dos cosas. La primera: no vio que se guardó, porque con las
animaciones apagadas, lo de fábrica, el aviso de éxito se borra antes de verse cuando la base responde rápido y la pantalla se refresca.
Es de una pieza de todo el ERP y va en su propia sesión. La segunda: dos prendas iguales de la misma caja salen en dos filas idénticas con
«1 de 2» y «2 de 2», y no supo cuál elegir. Juntarlas en una fila espera el OK de Felipe.

## 2026-12-07 (Opción A, 3d: lo que Felipe eligió después de /formidable)
Qué hice: dos de las tres cosas que Felipe eligió. Las prendas que se verían idénticas van en una fila que dice «2 iguales», y sus botones
resuelven una. Y «Dar de baja» anota a dónde va la prenda: remate, por kilo, donación o destrucción, los mismos cuatro destinos que las segundas
de una orden. La donación pide para quién y la destrucción, el acta o quién la vio (ADR-0734, decisión 43). La tercera, que la baja se frene si
el costo cambió mientras la hoja estaba abierta, es lo que sigue.
Por qué así: una prenda que no se arregla y una segunda que sale fallada de una orden terminan en el mismo lugar, así que se dicen igual y piden
lo mismo. El destino vive en la fila de la prenda, cuidado por tres reglas de la tabla, y no en un motivo de movimiento nuevo: la pérdida es la
misma vaya a donde vaya, y un motivo nuevo lo tendrían que aprender Pérdidas, el Kardex y el diario.
Felipe se lleva: 49 casos en Postgres, con dos mutaciones nuevas que se ponen en rojo, y las pruebas de la pantalla. A 375 px, una baja «Por
kilo» dejó en la base el destino, la nota sin espacios de más, y el movimiento y la actividad que lo dicen; sin destino, el botón no manda nada y
dice qué falta. Lo que se cobre en un remate o por kilo no entra por aquí, igual que en las segundas.

## 2026-12-07 (Opción A, 3d: la baja se frena si la pérdida cambió desde que se mostró)
Qué hice: la tercera cosa que Felipe eligió («Baja con el costo visto», ADR-0734, decisión 44). La confirmación de «Dar de baja» manda la cifra
que mostró, y la base la compara al céntimo con lo que la prenda le cuesta ahora al Taller, con el candado del costo de la prenda tomado. Si
cambió, no anota nada y dice la nueva: «La pérdida cambió a S/ 26.01 mientras mirabas. Revísala y vuelve a confirmar.». La hoja se queda
abierta con el destino y la nota, y su línea pasa sola a la cifra nueva.
Por qué así: la persona dijo sí a una cifra, y anotar otra sin preguntar es decidir por ella. Anotar la cifra vista tampoco sirve, porque el
costo de una prenda en el Taller es uno solo y el stock quedaría valorizado distinto de lo que salió. Frenar y mostrar la nueva es lo único que
deja la pérdida anotada igual a la confirmada. El candado es el mismo que toman el cierre de una orden, una compra y un traslado: mientras la baja
lo tiene, nadie cambia la cifra que comprobó.
Felipe se lleva: 57 casos en Postgres y cinco mutaciones nuevas que se ponen en rojo. En el navegador, a 375 px, se cerró una tanda de esa prenda
con la hoja abierta: la base frenó la baja sin mover nada, la hoja dijo S/ 26.01 y al confirmar otra vez quedó anotada a S/ 26.01, por kilo. Si
la página ya se había puesto al día sola (mira cada 10 s si cambió el catálogo), la cifra nueva aparece antes de confirmar y no hay freno.
Queda una ventana de milisegundos que no es de esta pantalla: el diario valoriza cada salida del Taller por la hora en que empezó.

### 2026-12-07 — Traer `main` a la rama: los dos costos entran a la puerta de ADR-0735

Qué hice: junté la rama con `main` antes de la 5a, que reescribe «Llevar al stock» y `main` acababa de cambiar. Siete archivos chocaban y se
resolvieron a mano. El choque de fondo era otro: `main` llevó «devolver el costo de una entrada» a una sola puerta (ADR-0735, ya en producción) y
mi 3a reescribía la del cierre por su cuenta. La regla de los dos costos pasó a esa puerta en una migración nueva, `20261207234000`, y la 3a ya no
toca el cierre. Deshacer una tanda que entró al Taller ahora devuelve el costo del Taller. La prueba de Dañadas de `main` encontró además que el
aviso de la 3c traía su propia traducción de estados: ahora usa la de la base.
Por qué así: en producción la 3a se pega después de ADR-0735 y habría pisado su puerta con una función que escribe el costo por fuera (el candado
nuevo de `main` la rechaza); en local corría al revés y la puerta quedaba con un solo costo. Con la regla en una migración que va después de las
dos, los dos órdenes dan lo mismo: lo comprobé armando una base en cada orden, 11,405 objetos iguales.
Felipe se lleva: una migración más para pegar, enseguida de la 3a. Las pruebas del CI en local: 548 de 554, y las seis en rojo son del entorno
salvo la de Dañadas, ya arreglada. La prueba de deshacer una tanda suma dos casos del Taller, y con la puerta vieja salen en rojo.

### 2026-12-07 — 5a-1: una orden sin tela anotada entra al almacén con costo estimado

Qué hice: la hoja «Guardar en el almacén» de una orden sin tela anotada ya no frena. La base estima el costo por prenda con lo que el Taller ya
cosió (del mismo modelo; si no, de su categoría; si no, de todo el Taller), la hoja lo muestra con de dónde sale, y «Guardar con costo estimado» la
guarda a esa cifra: entra al stock, al libro del Taller y al diario. La orden queda «costo por completar» en una tabla propia, que solo se completa
o se revierte. Si la cifra cambió mientras se miraba, no guarda y dice la nueva.
Por qué así: la orden 6 (156 pantalones) llevaba tres semanas fuera del almacén y la única salida era que un líder firmara un costo casi cero, que
habría entrado al promedio de la prenda en todas las sedes. El estimado lo calcula la base, no la pantalla, y solo cuenta órdenes con su costo
completo: si contara las estimadas, cada una bajaría a la siguiente.
Felipe se lleva: 14 casos en Postgres con tres mutaciones que se ponen en rojo, y la hoja probada a 375 y 1440 px: el freno cuando la cifra cambia,
y una orden de 156 guardada a S/ 12.72 con el diario en S/ 1,984.32. En producción, la 6 saldría a S/ 10.90 y la 7 a S/ 16.70, sin que salte el
costo atípico. Falta la 5a-2: anotar la tela después y asentar la diferencia en el Taller ese mes.

### 2026-12-08 — 5a-2: completar el costo de una orden que entró estimada

Qué hice: una orden «costo por completar» muestra el aviso con «Completar el costo». La hoja pide la tela y los metros que se usaron, valora la
tela por sus lotes mientras se escribe y muestra el costo real, a cuánto entraron las prendas y la diferencia. Al confirmar, todo de una vez: la
tela sale del estante, la orden queda con su costo real y la diferencia va al costo del Taller ese día (cuenta 6919, en su propia línea dentro de
«Mercadería» en Estados financieros). Una orden completada no se revierte.
Por qué así: Felipe eligió una hoja nueva y la diferencia en una línea propia del costo del Taller. La tela se anota con la misma función que
«¿Cuánto quedó en el estante?» y la línea se lee aparte, sin cambiar lo que devuelve el Estado de resultados, que leen cuatro funciones más.
Felipe se lleva: 22 casos en Postgres (8 nuevos) con dos mutaciones, la hoja probada a 375 px con una orden de 156 (S/ 12.72 estimado, S/ 13.65
real, S/ 145.68 al Taller en diciembre) y la línea «Ajuste del costo estimado» en Estados financieros. Lo que no hace: no revaloriza las prendas ya
vendidas; si la tela se anota meses después, ese mes carga la diferencia entera.

### 2026-12-08 — 5b: la orden desde el teléfono

Qué hice: en el paso que toca, «Terminé las 156» anota de un toque todo lo que falta y el aviso trae «Deshacer»; «Por talla» abre la hoja de
siempre. En el teléfono, la tabla de tallas de esa hoja pierde «Total», sus cajas suben a 44 de alto y, con 4 tallas o más, cada color es una
tarjeta; y la cabecera de la orden junta «Cambiar cantidades», «Datos», el tipo y «Anular orden» en «Más».
Por qué así: Felipe eligió las tres recomendadas. El toque es la misma escritura y el mismo aviso de la hoja (una sola pieza para los dos), así
que no decide nada nuevo; cuando la hoja tendría algo que preguntar (la tela del corte) o falta quién firma, el botón abre la hoja.
Felipe se lleva: 5 pasos en 5 toques en vez de 10, probado a 375 px contra la base (dos toques seguidos anotaron una sola vez; «Deshacer» dejó el
neto en 0), la tabla sin deslizar de lado, y la guía que nunca toca el botón que anota. Lo que no hace: el paso que toca sigue bajo la primera
pantalla del celular (958 px en 812): lo empuja la ruta vertical.

### 2026-12-08 — Actividad 6: una sola puerta

Qué hice: Recibir ya no acepta el proveedor del Taller («CAYLA SAC»), por ninguna de sus puertas: «Llegó mercadería», los envíos, «Sin aviso»
y el alta de Nuevo producto con llegada. El candado está en la base, en la tabla donde entra cada recepción, y lee el alias de los parámetros
del Taller. «CAYLA SAC» queda archivado, así que sale de las listas, y las tres puertas dicen que lo del Taller llega por Traslados.
Por qué así: Felipe eligió cerrarlo para todo y sin excepción. Un solo candado en la tabla cubre las seis funciones que crean una recepción y
la que se escriba mañana; archivarlo usa los filtros que ya existían.
Felipe se lleva: 10 casos en Postgres con tres mutaciones, la hoja «Sin aviso» probada sin «CAYLA SAC» en la lista, y el hallazgo de que el
7-dic entraron 14 chompas del Taller por la puerta vieja. Lo que no hace: no corrige las 299 ni las 14, ni el proveedor de los 55 modelos que
lo llevan.

### 2026-12-08 — 7a: el Taller ofrece y la tienda pide

Qué hice: en la página de una orden guardada, el Taller ofrece a las tiendas lo que el lote dejó en su almacén; el sistema propone cuánto le
toca a cada una con lo que vende de esa categoría, y guarda alrededor del 30 % en el Taller. Cada tienda lo ve en su Inicio y, desde el
teléfono, pide entero, menos o nada. Lo que pide es un pedido de los de siempre, con el Taller como origen, que el Taller ve en «Te piden» y
manda por Traslados.
Por qué así: Felipe eligió «el sistema propone, la sede confirma». Ya existía la forma de pedir prendas entre sedes y su ADR había descartado una
segunda lista de pedidos; así que solo la oferta es nueva, y lo pedido usa lo de siempre.
Felipe se lleva: 16 casos en Postgres con tres mutaciones, 15 de la propuesta, y la prueba en el navegador a 375 px: el Pantalón Carla ofrecido
90 y 90, Trujillo pidió 69 y el Taller lo ve. Lo que no hace: no cobra nada todavía (7b) ni devuelve (7c).

### 2026-12-08 — 7b-1: el Taller cobra lo que la tienda pidió

Qué hice: al recibir una caja del Taller, lo que la tienda pidió en esa caja es venta del Taller ese día, como antes; lo que llegó de más (una
caja sin pedido, o la prenda de más) entra a la tienda igual, pero el Taller no lo cobra todavía: su precio y su costo esperan en dos cuentas
propias hasta que la prenda se venda. En los números de CAYLA no cambia nada.
Por qué así: Felipe eligió «entra igual, el cobro espera» y «lo pagado primero». Si el Taller cobrara todo lo que manda, podría fabricarse
ingreso mandando prendas que nadie pidió.
Felipe se lleva: 28 casos en Postgres con dos mutantes, y las 25 suites del Taller y de Finanzas en verde. Al probarla corregí dos cosas de mi
propio diseño: el Balance de CAYLA mostraba esas dos cuentas como una deuda que CAYLA no tiene, y un piso en cero hacía que CAYLA viera el costo
de la tienda cuando la tienda vende lo que está a prueba. Lo que no hace: no cobra lo a prueba al venderse (7b-2).

### 2026-12-08 — Dos rojos de la 5a-2 que el CI habría visto

Qué hice: cuatro de mis seis bases de prueba no tenían la 5a (`20261208001000` y `20261208140000`), así que dos pruebas pasaban sin verla.
Con las bases al día salieron dos rojos de la 5a-2: el diario lee de la orden su Taller y su número sin que la foto del diario lo vigile, y
volver a pegar la migración del conteo deja colgando la línea del costo estimado. Arreglé los dos: la foto se vence si cambia el Taller o el
número de una orden (no con cada avance), y deshacer la venta interna saca esa línea antes y la vuelve a poner al final.
Por qué así: con cada «Terminé» de una orden de otro mes, un disparador en toda la orden marcaría ese mes como vencido sin que su diario cambie.
Felipe se lleva: las seis bases tienen las mismas funciones y columnas (comparadas por huella) y la batería del Taller y de Finanzas, en verde.

### 2026-12-08 — La batería completa: una oferta sin responder frena fusionar su modelo

Qué hice: corrí las 558 pruebas de Postgres con las bases ya iguales. Dos rojos eran de la 7a: las tablas de la oferta apuntan a un producto y
a una talla sin decir qué les pasa al borrarlo o fusionarlo. Borrar no cambia (una oferta solo existe con stock del Taller, que ya frena); una
oferta sin responder ahora frena fusionar su modelo en otro, como una prenda pendiente de recibir.
Por qué así: fusionado, la tienda pediría tallas que ya no se venden.
Felipe se lleva: 551 de 558 en verde; los otros cinco son de este Postgres de prueba (sin `auth`, `vault` ni `pg_stat_statements`, y otro orden
alfabético) y no tocan nada de la rama.

### 2026-12-08 — 7b-2: lo que estaba a prueba se cobra cuando se vende

Qué hice: el día en que una tienda vende algo que el Taller le mandó a prueba, el Taller lo cobra. Como la tienda vende primero lo que pagó, lo
a prueba se cobra recién cuando el stock de esa talla y color baja de lo que sigue a prueba; si hay varias cajas, primero la que llegó antes,
cada una a su precio.
Por qué así: Felipe eligió «lo pagado primero». Se calcula leyendo los movimientos, sin que ninguna pantalla tenga que acordarse: vender, cambiar,
ajustar o trasladar, todas sacan stock igual.
Felipe se lleva: 25 casos en Postgres con dos mutantes y las 30 suites del Taller y de Finanzas en verde. Producción todavía no tiene ninguna
caja del Taller recibida por Traslados: esto empieza de cero cuando se pegue. Lo que no hace: la devolución (7c).

### 2026-12-08 — 7c-1: una tienda le devuelve al Taller lo que no vende (la base)

Qué hice: una tienda puede devolverle al Taller, hasta 90 días desde que le llegaron, prendas que le mandó con precio. Vuelve primero lo que
estaba a prueba (solo se libera, el Taller no lo había cobrado) y después lo pagado (se le resta la venta al precio con que llegó, como la
falla). La caja común de una tienda al Taller ya no se puede armar: todo lo que vuelve pasa por aquí o por la falla.
Por qué así: Felipe decidió hoy los tres puntos: después de 90 días no se devuelve, una sola puerta y lo a prueba primero (también en una
falla). Lo a prueba de cada caja de vuelta se anota al armarla, porque la tienda sigue vendiendo mientras viaja.
Felipe se lleva: 43 casos en Postgres y cuatro mutantes que la prueba ve. Falta la pantalla para devolver (7c-2).

### 2026-12-08 — 7c-2: la pantalla para devolver al Taller

Qué hice: en Traslados, una tienda tiene ahora «Devolver al Taller». Ve por modelo cuánto puede devolver y hasta cuándo, escribe cuántas
vuelven por talla y color, y sale la caja. «Nuevo traslado» ya no deja elegir el Taller como destino desde una tienda.
Por qué así: es la misma forma que «Lo que ofrece el Taller», así la tienda aprende una sola manera de tratar con el Taller; y la puerta
cerrada se ve en la pantalla, no solo como un error de la base.
Felipe se lleva: probado en el navegador con la base local. Trujillo devolvió 4 Pantalón Carla (3 a prueba y 1 pedida) y el diario del Taller
liberó las 3 y restó la venta de 1. Falta el ritual de la pantalla (milímetro, formidable, caos) antes del PR.

### 2026-12-08 — 7c-2: las revisiones de la pantalla para devolver

Qué hice: pasé la pantalla por milímetro, formidable, la guía de foco, las sugerencias, la guía interactiva y chaos, y arreglé lo que salió:
reintentar después de perder la respuesta ya no da un error falso, después de devolver la caja aparece al instante en Traslados, y el número
gris de la matriz dice que es cuántas puedes devolver.
Por qué así: Felipe eligió arreglar los tres. El primero podía llevar a una tienda a devolver dos veces la misma prenda: la base estaba bien,
pero la pantalla le decía que no se había guardado.
Felipe se lleva: 0 graves en milímetro; formidable 7,9 en leyes y 9 en oficio, con la prueba ciega completada; chaos con 13 ataques que
resistieron y los 2 hallazgos cerrados. Falta probarla con una persona de una tienda.


### 2026-12-08 — El CI del PR #2131: el seed se quedó sin a quién comprarle

Qué hice: le di al seed una marca que se compra de verdad («Lana Viva», de Textiles Andina SAC), y las siete pruebas de Compras y de
Marcas que usaban a «CAYLA SAC» ahora le compran a ella, con prendas que arma cada prueba y deshace al terminar (`_prendas_de_compra.mjs`).
Por qué así: en una base nueva, la actividad 6 archiva «CAYLA SAC», el alias del Taller, y era el único proveedor del seed con prendas. 31
pruebas le compraban o le sumaban marcas a un proveedor archivado. En las bases locales no se vio porque nunca tuvieron la fila del alias.
Felipe se lleva: la regla de la actividad 6 no se ablandó; lo que cambió es el mundo de prueba, que ahora tiene a quién comprarle. Las
prendas no van al seed: probé con dos chompas y se cayó la prueba que cuenta las diez de CAYLA («Lima tiene 5 de 10»).

### 2026-12-08 — 8a: cuánto rinde el Taller

Qué hice: el Balance de cada sede cuenta lo que el Taller tiene metido fuera de sus prendas (la tela y los avíos del estante, las órdenes a medio
hacer y lo que está a prueba en las tiendas) y le calcula su rinde con la misma cuenta que a una tienda. Antes decía «sin medir».
Por qué así: Felipe eligió «todo lo suyo» (ADR-0739). Si solo contaran las máquinas y las prendas, comprar tela de más no bajaría el rinde.
Felipe se lleva: en la base de prueba la tabla cuadra al céntimo (27,028.77 de mercadería, −10,424.43 invertido); con lo invertido negativo, la
pantalla dice «Debe más de lo que tiene: no hay rinde que medir» en vez de «Lo invertido rinde».

### 2026-12-08 — 8b: el equilibrio del Taller en el Resumen

Qué hice: el Resumen del Taller dice cuánto tiene que venderles a las tiendas para pagar su mes, cómo cambiaron sus ventas contra el mes pasado y,
si gana, «Te deja» en vez de «Cuesta». Sus ventas se rotulan «sin IGV», que es lo que son.
Por qué así: desde la 3b el Taller vende; el Resumen lo seguía tratando como un gasto que «todavía no se calcula».
Felipe se lleva: en la base de prueba la tarjeta del Taller dice «Vendiste S/ 192, sin IGV» y «lo que les vende a las tiendas no deja margen:
revisa el precio del Taller», que es cierto ahí (vendió 192 y perdió 19.12).

### 2026-12-08 — 8c: una sola tienda le llega al Taller en «¿Y si…?»

Qué hice: si en el simulador del Flujo una sola tienda vende más o cierra, el Taller se mueve con la parte de esa tienda en lo que él le entregó
ese mes (una lectura nueva del diario, `fn_entregas_del_taller`). Antes solo «todas las tiendas» le llegaba.
Por qué así: lo entregado sale del mismo asiento que la venta del Taller; partir lo cobrado por tienda pedía una segunda regla.
Felipe se lleva: si TRU se llevó el 75 % de lo del Taller y vende 10 % más, el Taller vende 7,5 % más. Sin la lectura en producción, el simulador
sigue como antes.

### 2026-12-08 — 8d: corregir el precio sugerido del Taller

Qué hice: «Precio sugerido», en la cabecera de Producción ▸ Órdenes, abre una hoja para cambiar las prendas de un mes normal y el margen con que
arranca el precio que el sistema le propone al Taller. Cada cambio queda en la historia de Configuración.
Por qué así: el margen de arranque (10 %) no se podía cambiar desde ninguna parte, y el mes normal solo al poner el precio de una orden.
Felipe se lleva: en la base de prueba, guardar 700 y 12 dejó dos filas en la historia y cinco toques seguidos dejaron un solo cambio. Falta
pasarla por `/chaos` completo y `/formidable`.

### 2026-12-08 — 9: el Taller ve sus ventas en el teléfono

Qué hice: Producción ▸ Ventas muestra, mes a mes, lo que el Taller ya cobró a las tiendas, lo que sigue a prueba, si eso alcanza para su mes y,
por tienda, lo entregado, lo devuelto, lo cobrado y lo que sigue a prueba. Sin sus gastos uno por uno ni la planilla.
Por qué así: Felipe eligió «ventas y cobros» (ADR-0739). La gente del Taller solo tiene Producción, así que la lectura es propia, con ese permiso.
Felipe se lleva: en la base de prueba, diciembre dice S/ 192 cobrados y S/ 144 a prueba en Trujillo; a 375 px se lee entera. Falta probarla con
alguien del Taller.

### 2026-12-10 — `/chaos` de «Precio sugerido» y las 20 migraciones en producción

Qué hice: ataqué la hoja «Precio sugerido» (21 ataques, ninguno dejó un estado imposible), arreglé en la migración el único hallazgo de la base (un margen de 99.995 daba un error crudo) y pegué las 20 migraciones del PR en producción, una por una, después de ensayarlas allá juntas.
Por qué así: lo que se arregla en la migración antes de pegarla cuesta una línea; después cuesta una migración nueva. El ensayo en producción compara cada objeto con lo que dejó el CI, así que lo pegado es lo probado.
Felipe se lleva: producción tiene las 383 piezas del Taller como unidad de negocio, idénticas a las del CI; desde hoy lo del Taller ya no entra por «CAYLA SAC» (hay que avisar a las tiendas y al Taller) y la primera caja del Taller pedirá su precio.

### 2026-12-10 (tarde) — `/chaos` de las hojas de 1, 2, 5, 6 y 7a, y lo que se subsanó

Qué hice: ataqué las cinco hojas que guardan de esas actividades (78 ataques, ninguno dejó un estado imposible) y arreglé en la pantalla todo lo que se arreglaba ahí: las hojas ya no se cierran mientras guardan, el precio del Taller reintenta con lo escrito, «Precio sugerido» no pisa a otra persona y la oferta dice lo que quedó.
Por qué así: lo de la base que quedó (errores crudos que solo salen mandando directo a la base) pide una migración nueva y otro pegado; no se guarda nada mal mientras tanto, así que va aparte.
Felipe se lleva: dos decisiones (un precio bajo el costo de la tela y reactivar «CAYLA SAC») y una migración chica para los errores crudos.


### 2026-12-13 — La prueba de Propietarios arma sus propias prendas

Qué hice: al traer `main`, `pruebas:propietarios` (llegó con #2136) falló en el CI: elegía al proveedor con más prendas, que en la semilla es «CAYLA SAC», y esta rama lo archiva. Ahora usa `_prendas_de_compra.mjs`, como las otras cuatro pruebas de compras. Verificada con los dos órdenes de armado (semilla antes y después de las migraciones nuevas).
Por qué así: filtrar por proveedor activo no bastaba, porque ningún proveedor activo de la semilla tiene prendas.
Felipe se lleva: en producción no cambia nada; es solo una prueba. `seed.sql` no se pega nunca en producción.

### 2026-12-14 (00:40) — Una prueba de ventas sin conexión que solo fallaba de madrugada

Qué hice: `pruebas:venta-sin-conexion-oferta` se puso roja en la tanda 5 a las 00:27 de Lima. Simulaba el cobro como «ahora menos 2 horas», que entre las 00:00 y las 02:00 es ayer, cuando la oferta de la prueba no regía. Ahora ese momento nunca pasa de la medianoche de hoy. 10 de 10 dentro de la ventana que fallaba.
Por qué así: la venta está bien evaluada con la oferta del momento en que se cobró; lo que estaba mal era el momento que armaba la prueba.
Felipe se lleva: no es del Taller; en `main` habría trabado cualquier PR subido entre las 12 y las 2 de la mañana.
