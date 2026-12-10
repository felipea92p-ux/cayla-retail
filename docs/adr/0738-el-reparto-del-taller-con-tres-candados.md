# ADR-0738 — El reparto lo decide el Taller, con tres candados: el pedido de la sede, lo de más a prueba y la devolución hasta 90 días

- **Pegado en producción (2026-12-10):** todas las migraciones de este ADR ya están en producción (PR #2131): donde abajo dice «sin pegar», era antes de esa fecha. Se pegaron en orden de versión, cada una en su transacción, después de un ensayo en producción que terminó en excepción a propósito (383 de 383 huellas esperadas); al terminar, las mismas 383 coinciden.
- **Fecha:** 2026-12-08 · **Estado:** **decidido por Felipe (2026-12-08). El corte 7a (el pedido) está construido y probado en local:
  migración `20261208175000_oferta_del_taller_a_las_sedes.sql` y prueba `pnpm pruebas:oferta-del-taller`, sin pegar. La 7b-1 (cobrar contra
  el pedido) también: `20261208184000_venta_del_taller_contra_el_pedido.sql` y `pnpm pruebas:venta-contra-el-pedido`, sin pegar. La 7b-2 (cobrar lo a
  prueba al venderse) también: `20261208195000_lo_a_prueba_se_cobra_al_venderse.sql` y `pnpm pruebas:lo-a-prueba-se-cobra`, sin pegar. La 7c-1
  (la devolución en la base) también: `20261208205000_devolucion_al_taller.sql` y `pnpm pruebas:devolucion-al-taller`, sin pegar. La 7c-2 (la
  pantalla para devolver) también, en la web.** Es la actividad 7 de la opción A (ADR-0733).
- **Números reservados (ADR-0381):** ADR-0738 y las migraciones `20261208175000`, `20261208184000`, `20261208195000` y `20261208205000` (`pnpm reservar`, rama
  `claude/business-units-empresa-40d327`).
- **Cambia:** la decisión 8 de ADR-0730 («El sistema propone y Felipe aprueba a qué sede va lo del almacén del Taller y cuánto»). Desde aquí el
  reparto lo decide el Taller (Felipe, 2026-12-04, respuesta 2 del informe), y lo que el Taller cobra lo limitan las sedes con su pedido. La
  decisión 16 de ADR-0730 («el espacio en tienda lo pesa Felipe al aprobar el reparto») pasa a pesarlo la sede al confirmar su pedido.
- **Complementa:** ADR-0733 (el precio del Taller y la venta interna), ADR-0734 (la venta interna al recibir, decisión 20; la falla que vuelve al
  Taller, 3c; la cuarentena, 3d) y ADR-0730 (las reglas de reparto 9 a 14, que pasan a ser la propuesta del pedido).

## El problema

Si el Taller decide el reparto y cobra cuando la sede recibe (ADR-0734, decisión 20), puede fabricarse ingreso mandando prendas: nadie en una
sede aprueba nada, porque todas las colaboradoras usan las terminales con los mismos permisos (ADR-0730, decisión 16). Lo medido el
2026-12-08 en producción (solo lectura): nunca ha salido una prenda del Taller por un traslado (solo hay 3 traslados vacíos de prueba del
17-sep), en su almacén esperan 139 prendas de 3 modelos desde el 5-nov y no existe ningún «pedido de la sede al Taller».

El informe propuso tres candados, leyendo la NIIF 15 al revés (`docs/investigacion/2026-12-03-taller-unidad-de-negocio/`, §3): se cobra contra
un pedido, la sede puede devolver con reverso, y se cobra lo menor entre lo pedido y lo recibido conforme. Felipe eligió cómo es cada uno.

## Lo que decidió Felipe (2026-12-08)

**1. El pedido: el sistema propone y la sede confirma.**
- DECIDÍ: el sistema propone, por sede, cuánto de cada talla y color, con lo que vende cada sede (las reglas 9 a 14 de ADR-0730: la venta de la
  categoría, al menos 1 por talla y color, la reserva del Taller). Alguien de la sede lo confirma o lo baja desde el teléfono, y lo confirmado es
  el pedido. El Taller ve los pedidos y arma sus traslados contra ellos.
- DESCARTÉ: que un líder pida por las sedes (vuelve a pasar por Felipe lo que quiso soltar, y sin él las prendas siguen quietas) y que la sede
  arme su pedido sola (nadie en la tienda tiene el dato de lo que vende cada talla; sin propuesta, casi nunca se pediría).
- SE ROMPE SI quien confirma en la sede acepta todo lo propuesto sin mirar: el pedido vale lo que vale esa persona, porque en las sedes todos
  tienen los mismos permisos. El candado 3 (lo de más) y el 2 (la devolución) cubren el empuje; este no cubre el descuido.

**2. Lo que el Taller manda de más se queda a prueba y lo cobra cuando se vende.**
- DECIDÍ: al recibir, lo que pasa de lo pedido entra a la tienda y se vende como cualquier prenda, pero no es ingreso del Taller hasta que se
  vende. Así se cobra lo menor entre lo pedido y lo recibido conforme, sin mandar nada de vuelta.
- DESCARTÉ: que lo de más vuelva al Taller en el mismo traslado. Es más simple, pero cada error de conteo pagaría un pasaje de ida y vuelta.
- SE ROMPE SI no se lleva, por sede, qué prendas siguen «a prueba»: sin esa cuenta, lo de más se cobraría al recibir y el candado no existiría.
  **Felipe (2026-12-08): lo pagado se vende primero.** Una venta de esa talla y color en esa sede gasta primero las prendas ya pagadas al
  Taller; lo que está a prueba se le paga al Taller recién cuando ya no quedan pagadas. DESCARTÉ que lo a prueba se venda primero: el Taller
  cobraría antes por lo que mandó sin que se lo pidieran, que es justo lo que el candado quiere frenar.

**3. Una sede puede devolver lo que no vende hasta 90 días desde que llegó, y se le revierte al precio con que llegó.**
- DECIDÍ: dentro de 90 días desde que la sede recibió la caja, una devolución al Taller deshace el ingreso de esas prendas, al precio con que
  llegaron (como la falla de la 3c). Son 90 días por la misma vara con que Frescura mide una prenda (`DIAS_VARA_DEL_MES`): una temporada.
- DESCARTÉ: 30 días (con un modelo nuevo casi no se sabe todavía si se vende; la tienda cargaría el riesgo de lo que el Taller eligió fabricar) y
  sin plazo (el ingreso del Taller nunca quedaría firme).
- SE ROMPE SI una sede devuelve el día 89 lo que llegó en una temporada floja: el resultado de un mes del Taller baja hasta tres meses después.
  **Felipe (2026-12-08): después de los 90 días no se devuelve.** El ingreso del Taller queda firme y la prenda se liquida en la tienda
  (Frescura). Una falla de confección sigue volviendo siempre, por «Devolver al Taller» desde Dañadas (ADR-0734, 3c). DESCARTÉ que vuelva sin
  reverso (la tienda pierde lo que pagó y la prenda entra al Taller con el margen adentro) y que vuelva al costo del Taller (el Taller se queda
  con el margen de una prenda que nunca se vendió, y es un tercer precio que explicar).
  **Felipe (2026-12-08): una sola puerta de vuelta al Taller.** Una tienda ya no le manda al Taller una caja común: todo lo que vuelve pasa por
  la devolución de la 7c o por la falla de la 3c, y las dos revierten el ingreso. DESCARTÉ dejarla abierta: lo que vuelve por ahí entra al
  Taller a su costo de tienda, con el margen adentro y sin revertir nada (el hueco que la 3a dejó anotado), y el Taller se vería más
  rentable de lo que es. Lo que no hizo el Taller se manda a otra tienda.
  **Felipe (2026-12-08): lo a prueba vuelve primero.** Si una tienda tiene prendas que pidió (pagadas) y prendas a prueba de la misma talla y
  color, lo que devuelve sale primero de lo a prueba: eso solo se libera (no se cobra ni se resta), y recién lo que pasa de lo a prueba deshace
  la venta, al precio con que llegó. Es el espejo de «lo pagado se vende primero», y la falla que vuelve (3c) sigue la misma regla. DESCARTÉ
  tratar toda vuelta como una venta deshecha de la caja más nueva: con 5 pedidas y 10 a prueba, devolver 10 le quitaba al Taller la venta de
  las 5 pedidas hasta que la tienda vendiera las que se quedan (el total cuadraba al final, pero el mes del Taller salía más bajo).

## Cómo se construye: tres cortes

| Corte | Qué queda demostrable | Toca |
|---|---|---|
| 7a | El pedido: una sede ve la propuesta en el teléfono, la confirma o la baja, y el Taller la ve. Sin dinero todavía. | base (el pedido y sus líneas), web (propuesta y confirmación, 375 px primero) |
| 7b | El Taller manda contra el pedido; al recibir, cobra lo pedido y lo de más queda a prueba, que se cobra al venderse | base (la venta interna de la 3b cuenta contra el pedido; la cuenta «a prueba»), Estados financieros |
| 7c | La devolución hasta 90 días revierte el ingreso al precio con que llegó | base (el reverso, como la 3c), web (devolver desde la tienda) |

Cada corte se prueba de punta a punta en local antes del siguiente. Sus migraciones se pegan con las demás de la opción A, al final y en orden.

## El corte 7a, como quedó (2026-12-08)

**El pedido es el de siempre.** Lo que la tienda pide es un pedido de «Pedir a otra sede» (`separacion_pedidos`, ADR-0242 D-7), con el Taller
como origen: el Taller lo ve en «Te piden» de Traslados y lo envía con `enviar_pedido_a_otra_sede`, un traslado de siempre que desde la actividad
2 lleva el precio por línea. `pedir_a_otra_sede` aceptaba solo tiendas; ahora una tienda le pide también al Taller (un reemplazo anclado de una
línea). Lo único nuevo es la oferta: `ofertas_taller` (una por tienda y modelo) y sus líneas.
- DECIDÍ usar el pedido de siempre y guardar solo la oferta. DESCARTÉ una tabla de pedidos al Taller (dos listas de pedidos y dos formas de
  enviarlos: lo que ADR-0242 descartó) y calcular la oferta en vivo sin guardarla (el Taller no decidiría cuándo ofrecer, y un «No, gracias» no
  tendría dónde quedar).
- SE ROMPE SI una tienda le pide directo al Taller, sin oferta: es un pedido válido (lo que se quiere es que pida la tienda), pero puede comerse
  la reserva del 30 %. El Taller responde «No la tengo», como a cualquier pedido.

**Lo que hace la base.** `ofrecer_a_las_sedes` nunca ofrece más de lo libre (el stock del Taller menos lo apartado, lo ya pedido y lo ofrecido
sin respuesta a otras tiendas), bajo un candado por Taller y modelo que también toma la respuesta; ofrecer otra vez a una tienda retira su oferta
anterior; un modelo sin precio del Taller no se ofrece (no podría salir: actividad 2). `responder_oferta_taller` pide hasta lo ofrecido (y nace
el pedido) o, con todo en cero, cierra la oferta con «No, gracias». Las dos llevan token y firma.

**La propuesta** (`lib/reparto-taller-reglas.ts`, las reglas 9 a 13 de ADR-0730): alrededor del 30 % se queda en el Taller (hacia abajo); entra la
tienda que vende al menos el 10 % de la categoría en 30 días; al menos 1 por talla y color; el resto por la parte de cada una. Con menos de 10
ventas entre todas (la muestra mínima de ADR-0214) o una familia fuera de los motores, todas por igual: en la base local, una sola venta de
Lima mandaba las 180 prendas a Lima. Un empate se rota de talla en talla (si no, la prenda impar de cada talla iba siempre a la misma tienda:
94 contra 86). Una orden de reposición va entera a su tienda, sin reserva (decisión 7).

**Las pantallas.** En la página de la orden, «Repartir a las tiendas» (bajo el precio) muestra cómo respondió cada tienda y abre «Ofrecer a las
tiendas» («32 de la 28, 4 de la 30…», por color). La tienda ve el aviso «Lo que ofrece el Taller» en su Inicio y responde en
`/inventario/traslados/ofertas`, dentro de Traslados (no en la billetera de pases, que es de diseño propio): «Revisar y pedir» abre la tabla de
tallas ya escrita (con 4 tallas o más, la tarjeta por color de la 5b), y «Pedir N» o «No, gracias». La demo nunca ofrece ni pide: «ofrecer» entró
a los verbos que el piloto no toca.

**Cómo se verificó.** `pnpm pruebas:oferta-del-taller`, 16 casos (ofrecer, sus límites, retirar, el reintento, pedir, «No, gracias», pedir de
más, responder dos veces, permisos, la lectura, los estados imposibles y el pedido directo al Taller), con tres mutaciones que la atrapan (sin
el tope de lo libre, sin abrirle el pedido al Taller, sin el índice de una oferta viva). La suite vieja de «Pedir a otra sede» cambió un caso:
al Taller ahora sí. `lib/reparto-taller-reglas.test.ts` (15) e `inicio-avisos.test.ts` (el aviso). En el navegador, a 375 px: el Taller ofreció
el Pantalón Carla de la orden 17 (90 a Lima y 90 a Trujillo, 72 en el Taller), Trujillo bajó una talla y pidió 69, nació el pedido de 69 con
el Taller como origen y el Taller lo ve en «Te piden» con la nota «Oferta del Taller». El aviso del Inicio no se vio con la cuenta de Admin (su
Inicio es el Observatorio): lo cubre su prueba.

**SQL para producción (`20261208175000`).** Va después de la actividad 1 (`20261204154000`: el precio del Taller) y de la actividad 6. Una sola
parte: dos tablas nuevas, sus disparadores (`create or replace trigger`), funciones nuevas y dos reemplazos anclados, `pedir_a_otra_sede` y
`fn_fusion_productos_plan` (abajo); sin `alter` de tablas en uso, sin políticas, sin `drop trigger`. Se puede pegar dos veces. La consulta de
verificación de su cabecera devuelve `t | t | t | t`. Después: `pnpm datos:generar:produccion` y `pnpm datos:comparar`.

**Una oferta sin responder frena la fusión de su modelo (2026-12-08).** La batería completa lo pidió: toda tabla que apunta a un producto o
una talla dice qué le pasa al borrarlo o fusionarlo. Borrar no cambia: una oferta solo se arma con stock del Taller, que ya frena. Fusionar
el modelo ofrecido en otro dejaba a la tienda pidiendo tallas que ya no se venden: ahora frena, como una prenda pendiente de recibir, con
«Que la tienda la responda en su Inicio antes de fusionar»; una oferta respondida es historia y se queda con el duplicado. Caso F1 de
`pnpm pruebas:oferta-del-taller`.

## El corte 7b, diseñado (2026-12-08; sin construir)

Felipe eligió (2026-12-08) **«Entra igual, el cobro espera»**: lo de más entra a la tienda como cualquier prenda del Taller (mismo stock, mismo
costo de tienda); lo único que espera es el ingreso del Taller, como la NIIF 15 trata una venta con derecho a devolución (B20–B27). Y **lo pagado
se vende primero**. Se construye en dos cortes:

**7b-1. Cobrar contra el pedido al recibir.** Por cada prenda que una tienda recibe de una caja del Taller, lo que pidió esa tienda en esa caja
(el pedido de siempre, `separacion_pedidos.transferencia_id`) es venta ese día; lo de más (una caja sin pedido, o la prenda de más de ADR-0404)
queda a prueba. En el diario del Taller, por la parte a prueba: el precio va a una cuenta nueva de pasivo, **4697** «Lo que el Taller mandó a
prueba: se cobra al venderse», en vez de la 7019; y su costo, a una de activo, **2097** «Lo que le costó al Taller lo que está a prueba», en
vez de la 691. La tienda no cambia (201 contra 1699, por todo lo recibido). En CAYLA suma lo mismo: la tienda tiene la prenda a precio del
Taller, la 2097 a su costo, y la 4697 y el margen que se quita lo dejan en su costo. La actividad 4 quita del consolidado solo el margen que el
Taller ya ganó: al margen sin vender se le resta el de lo que sigue a prueba. El diario empieza a leer `separacion_pedidos`, así que lleva el
disparador de su foto (ADR-0633).
- SE ROMPE SI una caja del Taller se manda sin pedido «porque sí»: toda es a prueba y el Taller no cobra hasta que se venda. Es la regla
  (candado 1), pero cambia lo que esperan las pruebas de la 3b, la 3c, la 3d, la 4 y las líneas del Balance, que arman sus cajas sin pedido:
  se pasan a pedir primero, que es el camino real, y conservan lo que prueban.

**7b-2. Cobrar lo a prueba al venderse.** Con lo pagado primero, lo a prueba de una talla y color en una tienda pasa a venta el día en que el
stock de esa talla y color en esa tienda queda por debajo de lo que sigue a prueba (por una venta o por cualquier salida). Se calcula al leer,
sin tabla nueva: lo cobrado hasta un día es el mayor faltante de stock contra lo recibido a prueba hasta ese día, y se reparte entre las cajas en
el orden en que llegaron (precio y costo de cada una). Ese día, en el Taller: 4697 contra 7019 por el precio y 691 contra 2097 por el costo.

## La 7b-1, como quedó (2026-12-08)

Construida como se diseñó arriba, con dos correcciones que salieron al probarla. Migración `20261208184000_venta_del_taller_contra_el_pedido.sql`
y prueba `pnpm pruebas:venta-contra-el-pedido` (28 casos, dos mutantes), sin pegar.

**Cuánto llegó de más.** `fn_a_prueba_de(movimiento)`: de una entrada de una caja del Taller a una tienda, lo que pasa de lo que esa tienda
pidió en esa caja (`separacion_pedidos.transferencia_id`), de esa talla y color, contando primero lo que ya entró de la misma caja. La prenda
de más de ADR-0404 se cuenta siempre al final: entra en la misma transacción que la caja y es ella la que llegó de más. Sin pedido, toda la
entrada. El asiento de la venta interna (`fn_asientos_venta_interna`) parte cada entrada: lo pedido a la 7019 y la 691, como en la 3b; lo de
más, a la 4697 y la 2097. La tienda no cambia. Una entrada puede partirse (4 pedidas en una caja de 10: 7019 120 y 4697 180).

**Corrección 1: el Balance de CAYLA no muestra la 4697 ni la 2097.** El diseño decía «en CAYLA suma lo mismo», y el patrimonio sí, pero el
Balance general lista toda cuenta con saldo: una caja de 300 sin pedido le sumaba a CAYLA 300 de activo (la 2097 encima de la prenda que ya
está en la 201 de la tienda) y 300 de pasivo (una deuda con nadie).
- DECIDÍ: tratarlas como la 1699, cuentas del Taller con sus tiendas. En el Balance de CAYLA no se ven, y lo que la 4697 tiene de más que la
  2097 (el margen de lo a prueba, sacado de los propios saldos, así que cuadra al céntimo) sale de la mercadería en la línea «Margen del Taller
  en prendas sin vender», con el resto del margen. Para CAYLA la prenda a prueba es una más del Taller.
- DESCARTÉ: dejarlas a la vista. El patrimonio da igual, pero el activo y el pasivo crecen con cada caja sin pedido, y quien lee el Balance ve
  una deuda que CAYLA no tiene.
- SE ROMPE SI la actividad 4 se vuelve a pegar después de esta: no encuentra su línea del margen (esta la cambió) y agrega otra. Las pruebas lo
  evitan deshaciendo esta capa antes (`_deshacer_20261205152000.mjs`); en producción la 4 va antes y no se vuelve a pegar.

**Corrección 2: el margen sin vender puede quedar bajo cero.** El diseño restaba el margen a prueba con un piso en cero. Pero la tienda vende
lo a prueba a su costo (el precio del Taller), y hasta que la 7b-2 lo cobre, ese margen ya salió de su existencia y sigue en la 4697: con el
piso, CAYLA veía en su costo de ventas 4 × 30 en vez de 4 × 18. Sin piso, la cuenta es exacta también con el costo promedio: si la tienda
tiene 60 compradas y 10 a prueba y vende 60, el margen que se fue con ellas vuelve al costo de CAYLA. «Te quedó» y «De dónde sale» solo
muestran cuánto cambió en el período, nunca la cifra bajo cero.
- DECIDÍ: `fn_margen_sin_vender_al` = el margen de lo que las tiendas tienen − `fn_margen_a_prueba_al`, sin piso; y `fn_margen_a_prueba_al`
  redondea cada entrada como su asiento, para que sea al céntimo la 4697 menos la 2097.
- DESCARTÉ: el piso en cero (el mutante del caso 4 lo muestra: CAYLA vería 120 en vez de 72).
- SE ROMPE SI la 7b-1 se pega sin la 7b-2: el Taller nunca cobra lo a prueba que se vende. CAYLA sigue bien; la columna del Taller, no. Van en el
  mismo pegado.

**Lo que no hace.** No cobra lo a prueba al venderse (7b-2). La falla que vuelve de una prenda a prueba: hoy la vuelta resta de la 7019 (3c); con
la 7b-2, la salida de la tienda la cobra primero y la vuelta la resta, así que queda bien sin tocar la 3c. Un pedido para apartar anota la caja
igual que uno de reposición, pero no tiene caso propio en la prueba.

**SQL para producción (`20261208184000`).** Va después de la 3b, la 3c, la actividad 4 (`20261205152000`) y la 7a, y en el mismo pegado que la
7b-2. Una sola parte: dos cuentas, dos funciones nuevas, reemplazos anclados en `fn_asientos_venta_interna`, `fn_margen_sin_vender_al` y
`fn_balance_general`, y el disparador de la foto del diario en `separacion_pedidos` (`create or replace trigger`); sin `alter` de tablas en uso,
sin políticas, sin `drop trigger`. Se puede pegar dos veces. La consulta de verificación de su cabecera devuelve `t | t | t | t`. Después:
`pnpm datos:generar:produccion` y `pnpm datos:comparar`.

## La 7b-2, como quedó (2026-12-08)

Construida como se diseñó: migración `20261208195000_lo_a_prueba_se_cobra_al_venderse.sql` y prueba `pnpm pruebas:lo-a-prueba-se-cobra` (25
casos, dos mutantes), sin pegar.

**Lo cobrado.** `fn_a_prueba_cobrado(hasta)` recorre, solo para las tallas y colores que alguna vez llegaron a prueba a una tienda, todos sus
movimientos en esa tienda (entrada, salida, ajuste y traslado; en el mismo instante, lo que entra antes que lo que sale). Lo cobrado hasta cada
movimiento es el mayor faltante de stock contra lo recibido a prueba hasta ahí, y nunca baja. Cuando sube, la diferencia se reparte entre las
cajas a prueba en el orden en que llegaron, con el precio y el costo de cada una, redondeados por tramos: vendida toda una caja, su parte de la
4697 y de la 2097 queda en cero al céntimo. El asiento (`venta_a_prueba:<salida>`, dentro de `fn_asientos_venta_interna`) va el día de la salida,
en el Taller: 4697 contra 7019 por el precio y 691 contra 2097 por el costo. `fn_margen_a_prueba_al` deja de contar lo cobrado.

**Cómo se lee en los números.** Con 10 a prueba y 4 vendidas, el Taller vende 120 y le cuesta 72; «Venta interna» quita 120 de las ventas y
120 del costo; CAYLA ve el costo real, 4 × 18. Con 6 pedidas y 4 a prueba, vender 5 no cobra (salen las pagadas) y vender 3 más cobra 2. Tras
cobrar, una caja pedida que llega no descobra nada.

- DECIDÍ: calcularlo al leer, desde los movimientos, como lo a prueba y el diario.
- DESCARTÉ: anotar la conversión al vender. Sacan stock vender, cambiar, ajustar, trasladar, la merma y la falla: cada puerta tendría que
  acordarse.
- SE ROMPE SI el stock de una tienda deja de ser la suma de sus movimientos (una escritura directa en `stock`): lo cobrado saldría de un stock
  que no es el real.

**Números (Jeff Dean).** Al 2026-12-08 producción no tiene ninguna entrada de una caja del Taller por Traslados: lo del Taller entró por Recibir
como «CAYLA SAC» hasta la actividad 6. Con el ritmo de noviembre (unas 140 prendas de 3 modelos al mes, en cajas por talla y color), serían
a lo sumo unas 100 entradas al mes. La cuenta recorre todas en cada lectura del diario y del margen. **Medido** en una base local con 300 cajas
sin pedido de 2 prendas y 300 salidas (unos 3 meses a ese ritmo): lo cobrado tarda 143 ms, el margen a prueba 289 ms (130 ms sin la 7b-2) y el
Estado de resultados del mes 651 ms (453 ms sin la 7b-2). Crece con las entradas: a ese ritmo, al año sumaría unos 2 segundos al Estado de
resultados. **Cuando el Estado de resultados de un mes pase de un segundo**, lo a prueba y lo cobrado se guardan por entrada en una tabla
(escrita por un disparador al recibir y al sacar stock, como la foto del diario), y las dos funciones la leen en vez de recorrer la historia.

**Lo que no hace.** No devuelve (7c): una salida de vuelta al Taller también cobra, como cualquier salida, y la vuelta de una falla lo resta
(3c), igual que con lo pagado. Mandar de una tienda a otra también cobra: la tienda que la recibe la tiene como prenda de traslado, no a prueba.

**SQL para producción (`20261208195000`).** Va justo después de la 7b-1 (`20261208184000`), en el mismo pegado. Una sola parte: una función
nueva y reemplazos anclados en `fn_margen_a_prueba_al` y `fn_asientos_venta_interna`; sin `alter` de tablas en uso, sin políticas, sin `drop
trigger`. Se puede pegar dos veces. La consulta de verificación de su cabecera devuelve `t | t`. Después: `pnpm datos:generar:produccion` y
`pnpm datos:comparar`.

## La 7c-1, como quedó (2026-12-08)

La devolución en la base, con lo que Felipe decidió al construirla (arriba, en el candado 3): hasta 90 días, después no; una sola puerta; lo a
prueba vuelve primero. Migración `20261208205000_devolucion_al_taller.sql` y prueba `pnpm pruebas:devolucion-al-taller` (43 casos en 11 bloques),
sin pegar. La pantalla es la 7c-2.

**Cómo vuelve.** `devolver_al_taller` arma la caja de siempre (`iniciar_traslado`, sale del almacén de la tienda) con la nota «Devolución: …», y
cada línea dice qué entradas deshace en `vueltas_al_taller`, la tabla de la falla (3c), que ahora guarda su motivo (falla o devolución). El
reparto (`fn_vuelta_reparto`) toma primero lo a prueba que sigue sin cobrar y después lo pagado, cada uno de la caja más nueva a la más vieja,
y la devolución solo mira lo que llegó en los últimos 90 días (`fn_devolucion_al_taller_desde`, contados en Lima desde el día en que la tienda
recibió). La falla usa el mismo reparto, sin plazo. Al recibir, el diario parte la vuelta: lo a prueba solo se libera (en el Taller, 4697
contra 1699 y 201 contra 2097) y lo pagado deshace la venta (7019 y 691, como la 3c). La tienda, igual que en la 3c.

**Lo que guarda cada fila.** `a_prueba`: cuánto de lo suyo estaba a prueba sin cobrar al crear la vuelta. Lo pone la red
(`vuelta_al_taller_valida`), bajo el candado de la variante, como `costo_tienda`; quien escribe la fila no lo elige.
- DECIDÍ: decidirlo al crear la vuelta.
- DESCARTÉ: decidirlo al recibir. Mientras la caja viaja la tienda sigue vendiendo, y lo cobrado (7b-2) cobraría lo a prueba que va en la caja.
- SE ROMPE SI una caja de vuelta llega con menos: lo a prueba que no llegó se cobra el día del cierre (es merma de la tienda) a los precios de
  la cola de lo a prueba, que pueden no ser los de la caja que se perdió. La 4697 queda en cero igual.

**Lo cobrado entiende la vuelta.** En `fn_a_prueba_cobrado` (y su versión por prenda y tienda, sin la línea que se está escribiendo: `fn_a_prueba_cobrado_de`), los
movimientos en la tienda de una línea de una caja al Taller no cuentan sueltos: cuenta su salida entera, que libera lo a prueba que lleva, y, si
la caja se cierra con menos, lo a prueba que no llegó vuelve a la fila ese día y se cobra. Una caja anulada no cuenta: salió y volvió.

**Una sola puerta.** `caja_al_taller_con_su_vuelta`, una regla diferida en `transferencia_items`: al terminar la operación, cada línea de una caja
de una tienda a un Taller tiene que deshacer exactamente lo que lleva. La caja común se frena con su frase.
- DECIDÍ: cerrarla en la base.
- DESCARTÉ: solo quitar el Taller del destino en la web, porque `iniciar_traslado` se puede llamar directo.
- SE ROMPE SI una función nueva arma una caja de una tienda al Taller sin sus filas de vuelta: se frena entera.

**Lo que la tienda puede devolver** (`fn_por_devolver_al_taller`, para la 7c-2): por prenda, lo que hay en el almacén, cuánto se puede devolver,
cuánto de eso está a prueba y la fecha y la cantidad de las primeras que vencen.

**Cómo se verifica.** `pnpm pruebas:devolucion-al-taller`, 43 casos:
- lo pagado (la lista, la caja, la puerta, el diario al recibir, el stock del Taller);
- lo a prueba primero, también cuando la caja a prueba es la más vieja;
- el plazo (91 días no, 90 sí);
- la puerta;
- la caja anulada;
- la caja que llega con menos;
- el mismo intento, otra sede y las frases;
- la red;
- la falla a prueba;
- los permisos y la migración pegada dos veces y otra vez encima de la 7b-2.

Cuatro mutantes, cada uno solo, salen en rojo: el reparto sin lo a prueba primero (3 casos), la salida que no libera (3), la red que no pone
`a_prueba` (15) y lo que no llegó sin cobrar (4).

**La lista completa de pruebas de Postgres:** 554 de 560 en verde. Las 6 en rojo son del entorno:
- las 5 de antes de la 7c;
- `campana-reglas`, porque una prueba de carrera dejó guardada en dos bases la sede «ZZ Tickets carrera» y Campañas cuenta 3 tiendas (en una
  base sin ella, pasa).

Antes de esa corrida, `pruebas:una-sola-firma` encontró dos funciones con dos firmas: las versiones nuevas de lo cobrado y del reparto ahora
tienen nombre propio (`fn_a_prueba_cobrado_de`, `fn_vuelta_reparto_desde`).

**Lo que no hace.** La pantalla (7c-2). No devuelve lo que no llegó del Taller con precio: va a otra tienda.

**SQL para producción (`20261208205000`).**
1. **El orden.** Va justo después de la 7b-2 (`20261208195000`), en el mismo pegado.
2. **Una sola parte.**
   - Dos columnas en `vueltas_al_taller` (tabla de la 3c, que llega vacía en el mismo pegado).
   - Funciones nuevas y funciones de la 3c y la 7b-2 reescritas.
   - Un disparador de restricción diferido en `transferencia_items`. Se crea solo si falta: no admite `or replace`, y nunca va `drop trigger`.
   - Reemplazos anclados en `fn_asientos_venta_interna` y `fn_margen_a_prueba_al`.
   - Sin políticas. Se puede pegar dos veces.
3. **Si después se vuelve a pegar la 3c o la 7b-2**, se vuelve a pegar esta.
4. **Después:** `pnpm datos:generar:produccion` y `pnpm datos:comparar`.

## La 7c-2, como quedó (2026-12-08)

La pantalla, en la web; la base es la de la 7c-1.
- **«Devolver al Taller»** (`/inventario/traslados/devolver`): un botón en la cabecera de Traslados, solo en una tienda, lleva a la lista de lo
  que se puede devolver, un bloque por modelo («Puedes devolver 7 prendas, hasta el 08/03»). «Devolver» abre la hoja con la matriz de tallas y
  colores (la de «Lo que ofrece el Taller»): en gris, lo que se puede en cada una; se escribe cuántas vuelven, se elige quién y sale la caja,
  que se abre en su pase. Lo a prueba primero lo decide la base, no la persona.
- **Una sola puerta, también en la web:** «Nuevo traslado» de una tienda ya no ofrece el Taller como destino (`destinosDeUnaCaja`).
- **El estado de resultados** llama al grupo de la vuelta «Lo que las tiendas le devolvieron al Taller» (antes, «Fallas que volvieron al
  Taller»): desde la 7c también lleva lo que no se vendió.
- DECIDÍ: una caja por modelo, como el Taller ofrece un modelo por oferta (Brooks: la tienda aprende una sola forma de responderle al Taller).
- DESCARTÉ: una sola hoja con todos los modelos. Es una tabla larga en una terminal, y un error en una prenda frenaría la caja entera.
- SE ROMPE SI una tienda quiere devolver muchos modelos a la vez: arma una caja por modelo.

**Cómo se verifica.**
- `lib/devolucion-taller-reglas.test.ts`, 10 casos: leer la lista, los textos, lo que se manda, un modelo por caja y la puerta en el destino.
- La web: 1,019 archivos de pruebas, los tipos, el estilo y Knip, sin errores. Las guías nuevas y sus huellas están al día.
- En el navegador, con la base local: Trujillo recibió 4 Pantalón Carla pedidos (talla 34) y 3 de más (talla 28). La lista dijo 7, hasta el
  08/03, y la hoja mostró 3 y 4 en gris. Devolvió 3 de la 28 y 1 de la 34: salió la caja Nº 23, con la 28 a prueba y la 34 pagada. Al
  recibirla, el Taller liberó 144 de la 4697 y 49.08 de la 2097, y restó 48 de la 7019 y 16.36 de la 691. «Nuevo traslado» desde Trujillo
  ofrece solo Lima.

